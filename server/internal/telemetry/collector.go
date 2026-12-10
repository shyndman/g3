// Package telemetry tracks live transfer throughput, operation rates, active
// transfers, and flushes persistent daily rollups to the store.
package telemetry

import (
	"context"
	"log"
	"sync"
	"sync/atomic"
	"time"

	"g3/internal/store"
)

// LiveWindowSeconds is the rolling window kept in memory for the live chart.
const LiveWindowSeconds = 60

// subscriberBuffer bounds queued ticks per SSE client so slow consumers drop
// ticks instead of stalling the broadcast loop.
const subscriberBuffer = 8

// rateWindowSeconds is the trailing window averaged for smoothed rate readouts.
const rateWindowSeconds = 5

// DailyRecorder persists aggregated daily traffic deltas.
type DailyRecorder interface {
	AddDailyStats(date string, d store.TrafficTotals) error
}

// LivePoint is a single 1-second telemetry bucket.
type LivePoint struct {
	Timestamp int64 `json:"timestamp"`
	BytesIn   int64 `json:"bytesIn"`
	BytesOut  int64 `json:"bytesOut"`
	Reads     int64 `json:"reads"`
	Writes    int64 `json:"writes"`
	Deletes   int64 `json:"deletes"`
	Errors    int64 `json:"errors"`
}

// LiveTick is broadcast once per second to connected dashboard SSE clients.
type LiveTick struct {
	Point           LivePoint `json:"point"`
	ActiveUploads   int64     `json:"activeUploads"`
	ActiveDownloads int64     `json:"activeDownloads"`
	UptimeSeconds   int64     `json:"uptimeSeconds"`
	BytesInPerSec   float64   `json:"bytesInPerSec"`
	BytesOutPerSec  float64   `json:"bytesOutPerSec"`
	OpsPerSec       float64   `json:"opsPerSec"`
}

// LiveSnapshot is the full in-memory telemetry state for initial page loads.
type LiveSnapshot struct {
	Series          []LivePoint `json:"series"`
	ActiveUploads   int64       `json:"activeUploads"`
	ActiveDownloads int64       `json:"activeDownloads"`
	UptimeSeconds   int64       `json:"uptimeSeconds"`
	BytesInPerSec   float64     `json:"bytesInPerSec"`
	BytesOutPerSec  float64     `json:"bytesOutPerSec"`
	OpsPerSec       float64     `json:"opsPerSec"`
}

// Collector aggregates live 1-second buckets in a ring buffer, tracks in-flight
// transfers, flushes daily totals to SQLite, and broadcasts ticks to SSE clients.
type Collector struct {
	recorder  DailyRecorder
	startedAt time.Time
	nowFn     func() time.Time

	activeUploads   atomic.Int64
	activeDownloads atomic.Int64

	mu          sync.Mutex
	ring        [LiveWindowSeconds]LivePoint
	pendingDate string
	pending     store.TrafficTotals

	subMu sync.Mutex
	subs  map[chan LiveTick]struct{}
}

// New creates a Collector backed by recorder (which may be nil in tests).
func New(recorder DailyRecorder) *Collector {
	return &Collector{
		recorder:  recorder,
		startedAt: time.Now(),
		nowFn:     time.Now,
		subs:      make(map[chan LiveTick]struct{}),
	}
}

// Start runs the 1-second flush and SSE broadcast loop until ctx is cancelled.
func (c *Collector) Start(ctx context.Context) {
	log.Printf("[telemetry] starting 1s collector loop (window=%ds)", LiveWindowSeconds)
	ticker := time.NewTicker(time.Second)

	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				c.Flush()
				log.Printf("[telemetry] collector loop stopped and flushed pending stats")
				return
			case <-ticker.C:
				c.Flush()
				c.broadcast()
			}
		}
	}()
}

// BeginUpload increments the active upload gauge and returns a release closure.
func (c *Collector) BeginUpload() func() {
	return beginGauge(&c.activeUploads)
}

// BeginDownload increments the active download gauge and returns a release closure.
func (c *Collector) BeginDownload() func() {
	return beginGauge(&c.activeDownloads)
}

func beginGauge(gauge *atomic.Int64) func() {
	gauge.Add(1)
	var once sync.Once
	return func() {
		once.Do(func() { gauge.Add(-1) })
	}
}

// RecordBytesIn records streamed upload bytes into the current second and daily delta.
func (c *Collector) RecordBytesIn(n int64) {
	if n <= 0 {
		return
	}
	c.mutate(func(slot *LivePoint, pending *store.TrafficTotals) {
		slot.BytesIn += n
		pending.BytesIn += n
	})
}

// RecordBytesOut records streamed download bytes into the current second and daily delta.
func (c *Collector) RecordBytesOut(n int64) {
	if n <= 0 {
		return
	}
	c.mutate(func(slot *LivePoint, pending *store.TrafficTotals) {
		slot.BytesOut += n
		pending.BytesOut += n
	})
}

// RecordRead increments the read operation counter.
func (c *Collector) RecordRead() {
	c.mutate(func(slot *LivePoint, pending *store.TrafficTotals) {
		slot.Reads++
		pending.Gets++
	})
}

// RecordWrite increments the write operation counter.
func (c *Collector) RecordWrite() {
	c.mutate(func(slot *LivePoint, pending *store.TrafficTotals) {
		slot.Writes++
		pending.Puts++
	})
}

// RecordDelete increments the delete operation counter.
func (c *Collector) RecordDelete() {
	c.mutate(func(slot *LivePoint, pending *store.TrafficTotals) {
		slot.Deletes++
		pending.Deletes++
	})
}

// RecordError increments the error counter.
func (c *Collector) RecordError() {
	c.mutate(func(slot *LivePoint, pending *store.TrafficTotals) {
		slot.Errors++
		pending.Errors++
	})
}

func (c *Collector) mutate(fn func(slot *LivePoint, pending *store.TrafficTotals)) {
	now := c.nowFn().UTC()
	sec := now.Unix()
	date := now.Format("2006-01-02")

	var rolloverDate string
	var rolloverDelta store.TrafficTotals

	c.mu.Lock()
	idx := sec % LiveWindowSeconds
	if c.ring[idx].Timestamp != sec {
		c.ring[idx] = LivePoint{Timestamp: sec}
	}
	if c.pendingDate != "" && c.pendingDate != date && c.pending != (store.TrafficTotals{}) {
		rolloverDate = c.pendingDate
		rolloverDelta = c.pending
		c.pending = store.TrafficTotals{}
	}
	c.pendingDate = date
	fn(&c.ring[idx], &c.pending)
	c.mu.Unlock()

	if rolloverDate != "" && c.recorder != nil {
		_ = c.recorder.AddDailyStats(rolloverDate, rolloverDelta)
	}
}

// Flush persists any buffered daily stats delta to the backing store.
func (c *Collector) Flush() {
	c.mu.Lock()
	date := c.pendingDate
	delta := c.pending
	c.pending = store.TrafficTotals{}
	c.mu.Unlock()

	if date == "" || delta == (store.TrafficTotals{}) || c.recorder == nil {
		return
	}

	if err := c.recorder.AddDailyStats(date, delta); err != nil {
		// Re-queue so transient DB busy errors do not lose counters.
		c.mu.Lock()
		if c.pendingDate == "" || c.pendingDate == date {
			c.pendingDate = date
			c.pending.BytesIn += delta.BytesIn
			c.pending.BytesOut += delta.BytesOut
			c.pending.Puts += delta.Puts
			c.pending.Gets += delta.Gets
			c.pending.Deletes += delta.Deletes
			c.pending.Errors += delta.Errors
		}
		c.mu.Unlock()
	}
}

// Snapshot returns the full 60-second rolling series and current smoothed rates.
func (c *Collector) Snapshot() LiveSnapshot {
	now := c.nowFn().UTC()
	nowSec := now.Unix()
	series := make([]LivePoint, LiveWindowSeconds)

	c.mu.Lock()
	for i := 0; i < LiveWindowSeconds; i++ {
		ts := nowSec - int64(LiveWindowSeconds-1-i)
		slot := c.ring[ts%LiveWindowSeconds]
		if slot.Timestamp == ts {
			series[i] = slot
		} else {
			series[i] = LivePoint{Timestamp: ts}
		}
	}
	c.mu.Unlock()

	inRate, outRate, opsRate := trailingRates(series)

	return LiveSnapshot{
		Series:          series,
		ActiveUploads:   c.activeUploads.Load(),
		ActiveDownloads: c.activeDownloads.Load(),
		UptimeSeconds:   max(0, int64(now.Sub(c.startedAt).Seconds())),
		BytesInPerSec:   inRate,
		BytesOutPerSec:  outRate,
		OpsPerSec:       opsRate,
	}
}

// Subscribe registers a listener for 1-second LiveTick updates.
func (c *Collector) Subscribe() (<-chan LiveTick, func()) {
	ch := make(chan LiveTick, subscriberBuffer)

	c.subMu.Lock()
	c.subs[ch] = struct{}{}
	count := len(c.subs)
	c.subMu.Unlock()

	log.Printf("[telemetry] SSE subscriber connected (active=%d)", count)

	unsub := func() {
		c.subMu.Lock()
		if _, ok := c.subs[ch]; ok {
			delete(c.subs, ch)
			close(ch)
		}
		remaining := len(c.subs)
		c.subMu.Unlock()
		log.Printf("[telemetry] SSE subscriber disconnected (active=%d)", remaining)
	}

	return ch, unsub
}

func (c *Collector) broadcast() {
	c.subMu.Lock()
	if len(c.subs) == 0 {
		c.subMu.Unlock()
		return
	}
	c.subMu.Unlock()

	snap := c.Snapshot()
	// Use the previous completed second (index len-2) so the emitted point is
	// settled rather than partially accumulated mid-second.
	point := snap.Series[len(snap.Series)-2]
	tick := LiveTick{
		Point:           point,
		ActiveUploads:   snap.ActiveUploads,
		ActiveDownloads: snap.ActiveDownloads,
		UptimeSeconds:   snap.UptimeSeconds,
		BytesInPerSec:   snap.BytesInPerSec,
		BytesOutPerSec:  snap.BytesOutPerSec,
		OpsPerSec:       snap.OpsPerSec,
	}

	c.subMu.Lock()
	for ch := range c.subs {
		select {
		case ch <- tick:
		default:
			// Drop tick for stalled subscriber rather than blocking others.
		}
	}
	c.subMu.Unlock()
}

func trailingRates(series []LivePoint) (bytesIn, bytesOut, ops float64) {
	if len(series) < 2 {
		return 0, 0, 0
	}

	// Average over the last `rateWindowSeconds` completed seconds (excluding the
	// currently accumulating tail slot) for stable rate numbers.
	end := len(series) - 1
	start := max(0, end-rateWindowSeconds)
	count := float64(end - start)
	if count <= 0 {
		return 0, 0, 0
	}

	var sumIn, sumOut, sumOps int64
	for i := start; i < end; i++ {
		p := series[i]
		sumIn += p.BytesIn
		sumOut += p.BytesOut
		sumOps += p.Reads + p.Writes + p.Deletes + p.Errors
	}

	return float64(sumIn) / count, float64(sumOut) / count, float64(sumOps) / count
}

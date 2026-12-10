package telemetry

import (
	"testing"
	"time"

	"g3/internal/store"
)

type stubRecorder struct {
	recorded map[string]store.TrafficTotals
}

func (r *stubRecorder) AddDailyStats(date string, d store.TrafficTotals) error {
	if r.recorded == nil {
		r.recorded = map[string]store.TrafficTotals{}
	}
	cur := r.recorded[date]
	cur.BytesIn += d.BytesIn
	cur.BytesOut += d.BytesOut
	cur.Puts += d.Puts
	cur.Gets += d.Gets
	cur.Deletes += d.Deletes
	cur.Errors += d.Errors
	r.recorded[date] = cur
	return nil
}

func TestCollectorRingAndFlush(t *testing.T) {
	rec := &stubRecorder{}
	c := New(rec)

	base := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)
	now := base
	c.nowFn = func() time.Time { return now }

	doneUp := c.BeginUpload()
	c.RecordBytesIn(500)
	c.RecordWrite()

	now = base.Add(time.Second)
	c.RecordBytesOut(1000)
	c.RecordRead()
	c.RecordDelete()
	c.RecordError()

	// Advance 1s so both previous points are completed for rate calculation.
	now = base.Add(2 * time.Second)
	snap := c.Snapshot()

	if len(snap.Series) != LiveWindowSeconds {
		t.Fatalf("series length = %d, want %d", len(snap.Series), LiveWindowSeconds)
	}
	if snap.ActiveUploads != 1 {
		t.Errorf("activeUploads = %d, want 1", snap.ActiveUploads)
	}
	doneUp()
	if c.Snapshot().ActiveUploads != 0 {
		t.Errorf("activeUploads after release = %d, want 0", c.Snapshot().ActiveUploads)
	}

	// Trailing 5-second average: 500 bytes in / 5 = 100, 1000 bytes out / 5 = 200.
	if snap.BytesInPerSec != 100 {
		t.Errorf("bytesInPerSec = %v, want 100", snap.BytesInPerSec)
	}
	if snap.BytesOutPerSec != 200 {
		t.Errorf("bytesOutPerSec = %v, want 200", snap.BytesOutPerSec)
	}

	c.Flush()
	got := rec.recorded["2026-12-09"]
	if got.BytesIn != 500 || got.BytesOut != 1000 || got.Puts != 1 || got.Gets != 1 || got.Deletes != 1 || got.Errors != 1 {
		t.Errorf("flushed daily stats = %+v", got)
	}
}

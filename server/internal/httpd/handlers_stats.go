package httpd

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"

	"g3/internal/store"
	"g3/internal/telemetry"
)

const dailyHistoryWindowDays = 30

// dashboardStatsDTO is the full snapshot returned by GET /api/stats.
// Top-level storage totals stay backward-compatible with the original payload.
type dashboardStatsDTO struct {
	Buckets              int                      `json:"buckets"`
	Objects              int                      `json:"objects"`
	TotalSize            int64                    `json:"totalSize"`
	Accounts             int                      `json:"accounts"`
	ConnectedAccounts    int                      `json:"connectedAccounts"`
	PoolUsage            int64                    `json:"poolUsage"`
	PoolLimit            int64                    `json:"poolLimit"`
	UptimeSeconds        int64                    `json:"uptimeSeconds"`
	ActiveUploads        int64                    `json:"activeUploads"`
	ActiveDownloads      int64                    `json:"activeDownloads"`
	BytesInPerSec        float64                  `json:"bytesInPerSec"`
	BytesOutPerSec       float64                  `json:"bytesOutPerSec"`
	OpsPerSec            float64                  `json:"opsPerSec"`
	Today                store.TrafficTotals      `json:"today"`
	AllTime              store.TrafficTotals      `json:"allTime"`
	LiveSeries           []telemetry.LivePoint    `json:"liveSeries"`
	Daily                []store.DailyStat        `json:"daily"`
	BucketBreakdown      []store.BucketStat       `json:"bucketBreakdown"`
	AccountBreakdown     []store.DriveAccountStat `json:"accountBreakdown"`
	ContentTypeBreakdown []store.ContentTypeStat  `json:"contentTypeBreakdown"`
}

// streamTickDTO is pushed once per second over GET /api/stats/stream.
type streamTickDTO struct {
	Point           telemetry.LivePoint `json:"point"`
	ActiveUploads   int64               `json:"activeUploads"`
	ActiveDownloads int64               `json:"activeDownloads"`
	UptimeSeconds   int64               `json:"uptimeSeconds"`
	BytesInPerSec   float64             `json:"bytesInPerSec"`
	BytesOutPerSec  float64             `json:"bytesOutPerSec"`
	OpsPerSec       float64             `json:"opsPerSec"`
	Buckets         int                 `json:"buckets"`
	Objects         int                 `json:"objects"`
	TotalSize       int64               `json:"totalSize"`
	Today           store.TrafficTotals `json:"today"`
	AllTime         store.TrafficTotals `json:"allTime"`
}

func (a *api) getStats(w http.ResponseWriter, r *http.Request) {
	if a.authorize(w, r, "storage.read") == nil {
		return
	}

	// Flush pending in-memory deltas so today/all-time SQLite totals are fresh.
	a.engine.Telemetry().Flush()

	st, err := a.store.Stats()
	if err != nil {
		log.Printf("[stats] failed to load core stats: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load stats")
		return
	}

	daily, err := a.store.DailyStatsRange(dailyHistoryWindowDays)
	if err != nil {
		log.Printf("[stats] failed to load daily stats: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load daily stats")
		return
	}

	allTime, err := a.store.AllTimeStats()
	if err != nil {
		log.Printf("[stats] failed to load all-time stats: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load all-time stats")
		return
	}

	buckets, err := a.store.BucketStats()
	if err != nil {
		log.Printf("[stats] failed to load bucket breakdown: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load bucket stats")
		return
	}

	accounts, err := a.store.DriveAccountStats()
	if err != nil {
		log.Printf("[stats] failed to load account breakdown: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load account stats")
		return
	}

	contentTypes, err := a.store.ContentTypeStats()
	if err != nil {
		log.Printf("[stats] failed to load content type breakdown: %v", err)
		writeError(w, http.StatusInternalServerError, "could not load content type stats")
		return
	}

	live := a.engine.Telemetry().Snapshot()
	var today store.TrafficTotals
	if len(daily) > 0 {
		today = daily[len(daily)-1].TrafficTotals
	}

	writeJSON(w, http.StatusOK, dashboardStatsDTO{
		Buckets:              st.Buckets,
		Objects:              st.Objects,
		TotalSize:            st.TotalSize,
		Accounts:             st.Accounts,
		ConnectedAccounts:    st.ConnectedAccounts,
		PoolUsage:            st.PoolUsage,
		PoolLimit:            st.PoolLimit,
		UptimeSeconds:        live.UptimeSeconds,
		ActiveUploads:        live.ActiveUploads,
		ActiveDownloads:      live.ActiveDownloads,
		BytesInPerSec:        live.BytesInPerSec,
		BytesOutPerSec:       live.BytesOutPerSec,
		OpsPerSec:            live.OpsPerSec,
		Today:                today,
		AllTime:              allTime,
		LiveSeries:           live.Series,
		Daily:                daily,
		BucketBreakdown:      buckets,
		AccountBreakdown:     accounts,
		ContentTypeBreakdown: contentTypes,
	})
}

func (a *api) streamStats(w http.ResponseWriter, r *http.Request) {
	if a.authorize(w, r, "storage.read") == nil {
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		writeError(w, http.StatusInternalServerError, "streaming unsupported")
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	ticks, unsub := a.engine.Telemetry().Subscribe()
	defer unsub()

	ctx := r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case tick, open := <-ticks:
			if !open {
				return
			}
			payload := a.enrichTick(tick)
			raw, err := json.Marshal(payload)
			if err != nil {
				continue
			}
			if _, err := fmt.Fprintf(w, "event: tick\ndata: %s\n\n", raw); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func (a *api) enrichTick(tick telemetry.LiveTick) streamTickDTO {
	dto := streamTickDTO{
		Point:           tick.Point,
		ActiveUploads:   tick.ActiveUploads,
		ActiveDownloads: tick.ActiveDownloads,
		UptimeSeconds:   tick.UptimeSeconds,
		BytesInPerSec:   tick.BytesInPerSec,
		BytesOutPerSec:  tick.BytesOutPerSec,
		OpsPerSec:       tick.OpsPerSec,
	}

	if st, err := a.store.Stats(); err == nil {
		dto.Buckets = st.Buckets
		dto.Objects = st.Objects
		dto.TotalSize = st.TotalSize
	}
	if daily, err := a.store.DailyStatsRange(1); err == nil && len(daily) > 0 {
		dto.Today = daily[0].TrafficTotals
	}
	if allTime, err := a.store.AllTimeStats(); err == nil {
		dto.AllTime = allTime
	}

	return dto
}

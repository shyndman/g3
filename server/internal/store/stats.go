package store

import (
	"fmt"
	"log"
	"strings"
	"time"
)

// Stats is an at-a-glance summary of the G3 deployment for the dashboard.
type Stats struct {
	Buckets           int   `json:"buckets"`
	Objects           int   `json:"objects"`
	TotalSize         int64 `json:"totalSize"`
	Accounts          int   `json:"accounts"`
	ConnectedAccounts int   `json:"connectedAccounts"`
	PoolUsage         int64 `json:"poolUsage"`
	PoolLimit         int64 `json:"poolLimit"`
}

// TrafficTotals aggregates transfer bytes and operation counts over a window.
type TrafficTotals struct {
	BytesIn  int64 `json:"bytesIn"`
	BytesOut int64 `json:"bytesOut"`
	Puts     int64 `json:"puts"`
	Gets     int64 `json:"gets"`
	Deletes  int64 `json:"deletes"`
	Errors   int64 `json:"errors"`
}

// DailyStat is one UTC calendar day's traffic rollup.
type DailyStat struct {
	Date string `json:"date"`
	TrafficTotals
}

// BucketStat summarizes object count and stored bytes for a single bucket.
type BucketStat struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Objects int    `json:"objects"`
	Size    int64  `json:"size"`
}

// DriveAccountStat summarizes capacity and daily upload quota for a Drive account.
type DriveAccountStat struct {
	ID           string `json:"id"`
	Email        string `json:"email"`
	Status       string `json:"status"`
	StorageUsage int64  `json:"storageUsage"`
	StorageLimit int64  `json:"storageLimit"`
	G3Usage      int64  `json:"g3Usage"`
	DailyBytes   int64  `json:"dailyBytes"`
	DailyLimit   int64  `json:"dailyLimit"`
}

// ContentTypeStat groups stored objects into a human-friendly media category.
type ContentTypeStat struct {
	Category string `json:"category"`
	Objects  int    `json:"objects"`
	Size     int64  `json:"size"`
}

// Stats computes the dashboard summary in one pass per table.
func (s *Store) Stats() (*Stats, error) {
	var st Stats

	if err := s.DB.QueryRow(`SELECT COUNT(*) FROM buckets`).Scan(&st.Buckets); err != nil {
		return nil, err
	}

	if err := s.DB.QueryRow(
		`SELECT COUNT(*), COALESCE(SUM(size), 0) FROM objects`).
		Scan(&st.Objects, &st.TotalSize); err != nil {
		return nil, err
	}

	if err := s.DB.QueryRow(
		`SELECT COUNT(*),
		        COALESCE(SUM(CASE WHEN status='connected' THEN 1 ELSE 0 END), 0),
		        COALESCE(SUM(storage_usage), 0),
		        COALESCE(SUM(storage_limit), 0)
		 FROM drive_accounts`).
		Scan(&st.Accounts, &st.ConnectedAccounts, &st.PoolUsage, &st.PoolLimit); err != nil {
		return nil, err
	}

	return &st, nil
}

// AddDailyStats atomically increments a UTC day's traffic and operation counters.
func (s *Store) AddDailyStats(date string, d TrafficTotals) error {
	if d == (TrafficTotals{}) {
		return nil
	}

	_, err := s.DB.Exec(
		`INSERT INTO daily_stats (date, bytes_in, bytes_out, puts, gets, deletes, errors)
		 VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(date) DO UPDATE SET
		   bytes_in  = bytes_in  + excluded.bytes_in,
		   bytes_out = bytes_out + excluded.bytes_out,
		   puts      = puts      + excluded.puts,
		   gets      = gets      + excluded.gets,
		   deletes   = deletes   + excluded.deletes,
		   errors    = errors    + excluded.errors`,
		date, d.BytesIn, d.BytesOut, d.Puts, d.Gets, d.Deletes, d.Errors,
	)
	if err != nil {
		log.Printf("[store] failed to record daily stats for %s: %v", date, err)
		return fmt.Errorf("record daily stats: %w", err)
	}

	return nil
}

// DailyStatsRange returns the last `days` UTC calendar days (inclusive of today),
// zero-filling any day with no recorded activity.
func (s *Store) DailyStatsRange(days int) ([]DailyStat, error) {
	if days < 1 {
		days = 1
	}

	now := time.Now().UTC()
	start := now.AddDate(0, 0, -(days - 1))
	startStr := start.Format("2006-01-02")

	rows, err := s.DB.Query(
		`SELECT date, bytes_in, bytes_out, puts, gets, deletes, errors
		 FROM daily_stats
		 WHERE date >= ?
		 ORDER BY date ASC`,
		startStr,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	byDate := make(map[string]TrafficTotals, days)
	for rows.Next() {
		var date string
		var t TrafficTotals
		if err := rows.Scan(&date, &t.BytesIn, &t.BytesOut, &t.Puts, &t.Gets, &t.Deletes, &t.Errors); err != nil {
			return nil, err
		}
		byDate[date] = t
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	out := make([]DailyStat, 0, days)
	for i := 0; i < days; i++ {
		d := start.AddDate(0, 0, i).Format("2006-01-02")
		out = append(out, DailyStat{Date: d, TrafficTotals: byDate[d]})
	}

	return out, nil
}

// AllTimeStats returns the cumulative traffic and operation counters across all days.
func (s *Store) AllTimeStats() (TrafficTotals, error) {
	var t TrafficTotals

	err := s.DB.QueryRow(
		`SELECT COALESCE(SUM(bytes_in), 0),
		        COALESCE(SUM(bytes_out), 0),
		        COALESCE(SUM(puts), 0),
		        COALESCE(SUM(gets), 0),
		        COALESCE(SUM(deletes), 0),
		        COALESCE(SUM(errors), 0)
		 FROM daily_stats`,
	).Scan(&t.BytesIn, &t.BytesOut, &t.Puts, &t.Gets, &t.Deletes, &t.Errors)

	return t, err
}

// BucketStats returns per-bucket object count and total stored bytes, largest first.
func (s *Store) BucketStats() ([]BucketStat, error) {
	rows, err := s.DB.Query(
		`SELECT b.id, b.name, COUNT(o.id), COALESCE(SUM(o.size), 0)
		 FROM buckets b
		 LEFT JOIN objects o ON o.bucket_id = b.id
		 GROUP BY b.id, b.name
		 ORDER BY COALESCE(SUM(o.size), 0) DESC, COUNT(o.id) DESC, b.name ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []BucketStat{}
	for rows.Next() {
		var bs BucketStat
		if err := rows.Scan(&bs.ID, &bs.Name, &bs.Objects, &bs.Size); err != nil {
			return nil, err
		}
		out = append(out, bs)
	}

	return out, rows.Err()
}

// DriveAccountStats returns per-account storage capacity, G3-owned bytes, and
// today's upload usage toward Google Drive's 750 GB daily cap.
func (s *Store) DriveAccountStats() ([]DriveAccountStat, error) {
	accounts, err := s.ListDriveAccounts()
	if err != nil {
		return nil, err
	}

	g3Usage, err := s.UsageByAccount(SkipUnreadableManifests)
	if err != nil {
		return nil, err
	}

	today := time.Now().UTC().Format("2006-01-02")
	out := make([]DriveAccountStat, 0, len(accounts))
	for _, a := range accounts {
		daily := int64(0)
		if a.DailyDate.Valid && a.DailyDate.String == today {
			daily = a.DailyBytes
		}
		out = append(out, DriveAccountStat{
			ID:           a.ID,
			Email:        a.Email,
			Status:       a.Status,
			StorageUsage: a.StorageUsage,
			StorageLimit: a.StorageLimit,
			G3Usage:      g3Usage[a.ID],
			DailyBytes:   daily,
			DailyLimit:   DailyUploadLimit,
		})
	}

	return out, nil
}

// ContentTypeStats groups objects into high-level media categories by MIME type.
func (s *Store) ContentTypeStats() ([]ContentTypeStat, error) {
	rows, err := s.DB.Query(
		`SELECT content_type, COUNT(*), COALESCE(SUM(size), 0)
		 FROM objects
		 GROUP BY content_type`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	grouped := map[string]*ContentTypeStat{}
	for rows.Next() {
		var ct string
		var count int
		var size int64
		if err := rows.Scan(&ct, &count, &size); err != nil {
			return nil, err
		}

		cat := classifyContentType(ct)
		entry, ok := grouped[cat]
		if !ok {
			entry = &ContentTypeStat{Category: cat}
			grouped[cat] = entry
		}
		entry.Objects += count
		entry.Size += size
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	out := make([]ContentTypeStat, 0, len(grouped))
	for _, entry := range grouped {
		out = append(out, *entry)
	}

	// Sort largest category first for deterministic chart rendering.
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && out[j].Size > out[j-1].Size; j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}

	return out, nil
}

func classifyContentType(ct string) string {
	lower := strings.ToLower(strings.TrimSpace(ct))
	if semi := strings.IndexByte(lower, ';'); semi >= 0 {
		lower = strings.TrimSpace(lower[:semi])
	}

	switch {
	case strings.HasPrefix(lower, "image/"):
		return "Images"
	case strings.HasPrefix(lower, "video/"):
		return "Video"
	case strings.HasPrefix(lower, "audio/"):
		return "Audio"
	case lower == "application/pdf" ||
		strings.Contains(lower, "word") ||
		strings.Contains(lower, "spreadsheet") ||
		strings.Contains(lower, "presentation") ||
		strings.Contains(lower, "document"):
		return "Documents"
	case strings.Contains(lower, "zip") ||
		strings.Contains(lower, "tar") ||
		strings.Contains(lower, "gzip") ||
		strings.Contains(lower, "7z") ||
		strings.Contains(lower, "rar") ||
		strings.Contains(lower, "zstd"):
		return "Archives"
	case strings.HasPrefix(lower, "text/") ||
		lower == "application/json" ||
		lower == "application/xml" ||
		lower == "application/javascript":
		return "Code & Data"
	default:
		return "Other"
	}
}

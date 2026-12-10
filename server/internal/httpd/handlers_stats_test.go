package httpd

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"g3/internal/auth"
	"g3/internal/config"
	"g3/internal/s3"
	"g3/internal/store"
)

func createAdminCookie(t *testing.T, st *store.Store) *http.Cookie {
	t.Helper()
	user, err := st.UserByEmail("admin@g3.local")
	if err != nil {
		t.Fatal(err)
	}
	rawToken, tokenHash := auth.NewSessionToken()
	if err := st.CreateSession(user.ID, tokenHash, "test", "127.0.0.1", time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	return &http.Cookie{Name: sessionCookie, Value: rawToken}
}

func TestGetStatsReturnsRichSnapshot(t *testing.T) {
	st, err := store.Open(t.TempDir(), "admin@g3.local", "secret-pass-123")
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	accID, err := st.UpsertDriveAccount("pool@example.com", "unused", "folder-1", 10_000, 2_500)
	if err != nil {
		t.Fatal(err)
	}
	bucketID, err := st.CreateBucket("photos")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.PutObject(store.ObjectWrite{
		BucketID: bucketID, Key: "cat.jpg", Size: 1024, ContentType: "image/jpeg",
		AccountID: accID, DriveFileID: "drive-1",
	}); err != nil {
		t.Fatal(err)
	}

	engine := s3.New(st, nil, nil)
	engine.Telemetry().RecordBytesIn(2048)
	engine.Telemetry().RecordWrite()
	engine.Telemetry().RecordBytesOut(512)
	engine.Telemetry().RecordRead()

	panel, err := New(config.Config{}, st, nil, nil, engine)
	if err != nil {
		t.Fatal(err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/stats", nil)
	req.AddCookie(createAdminCookie(t, st))
	rec := httptest.NewRecorder()
	panel.Handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/stats status = %d, body = %s", rec.Code, rec.Body.String())
	}

	var got dashboardStatsDTO
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}

	if got.Buckets != 1 || got.Objects != 1 || got.TotalSize != 1024 {
		t.Errorf("core totals = (%d, %d, %d), want (1, 1, 1024)", got.Buckets, got.Objects, got.TotalSize)
	}
	if got.Today.BytesIn != 2048 || got.Today.BytesOut != 512 || got.Today.Puts != 1 || got.Today.Gets != 1 {
		t.Errorf("today totals = %+v", got.Today)
	}
	if got.AllTime.BytesIn != 2048 || got.AllTime.Puts != 1 {
		t.Errorf("allTime totals = %+v", got.AllTime)
	}
	if len(got.Daily) != dailyHistoryWindowDays {
		t.Errorf("daily len = %d, want %d", len(got.Daily), dailyHistoryWindowDays)
	}
	if len(got.LiveSeries) != 60 {
		t.Errorf("liveSeries len = %d, want 60", len(got.LiveSeries))
	}
	if len(got.BucketBreakdown) != 1 || got.BucketBreakdown[0].Name != "photos" {
		t.Errorf("bucketBreakdown = %+v", got.BucketBreakdown)
	}
	if len(got.AccountBreakdown) != 1 || got.AccountBreakdown[0].G3Usage != 1024 {
		t.Errorf("accountBreakdown = %+v", got.AccountBreakdown)
	}
	if len(got.ContentTypeBreakdown) != 1 || got.ContentTypeBreakdown[0].Category != "Images" {
		t.Errorf("contentTypeBreakdown = %+v", got.ContentTypeBreakdown)
	}
}

func TestStreamStatsEmitsSSETick(t *testing.T) {
	st, err := store.Open(t.TempDir(), "admin@g3.local", "secret-pass-123")
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	engine := s3.New(st, nil, nil)
	collectorCtx, stopCollector := context.WithCancel(context.Background())
	defer stopCollector()
	engine.Telemetry().Start(collectorCtx)

	panel, err := New(config.Config{}, st, nil, nil, engine)
	if err != nil {
		t.Fatal(err)
	}

	reqCtx, cancelReq := context.WithTimeout(context.Background(), 1500*time.Millisecond)
	defer cancelReq()
	req := httptest.NewRequest(http.MethodGet, "/api/stats/stream", nil).WithContext(reqCtx)
	req.AddCookie(createAdminCookie(t, st))
	rec := httptest.NewRecorder()
	panel.Handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/stats/stream status = %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		t.Errorf("Content-Type = %q, want text/event-stream", ct)
	}
	if !strings.Contains(rec.Body.String(), "event: tick\n") {
		t.Errorf("expected SSE tick event in body, got %q", rec.Body.String())
	}
}

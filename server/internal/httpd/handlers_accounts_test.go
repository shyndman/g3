package httpd

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"g3/internal/auth"
	"g3/internal/config"
	"g3/internal/crypto"
	"g3/internal/drive"
	"g3/internal/store"
)

type accountsTestEnv struct {
	api        *api
	store      *store.Store
	accID      string
	sessionTok string
	revoked    *string
	revokeHits *int
}

func setupAccountsTestEnv(t *testing.T) accountsTestEnv {
	t.Helper()

	var revokedToken string
	var revokeHits int
	revokeSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		revokeHits++
		_ = r.ParseForm()
		revokedToken = r.PostForm.Get("token")
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(revokeSrv.Close)

	dir := t.TempDir()
	st, err := store.Open(dir, "admin@g3.local", "secret-pass-123")
	if err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	key, err := crypto.LoadOrCreateKey("", dir)
	if err != nil {
		t.Fatalf("LoadOrCreateKey: %v", err)
	}
	cph, err := crypto.New(key)
	if err != nil {
		t.Fatalf("crypto.New: %v", err)
	}

	encToken, err := cph.Encrypt("google-refresh-xyz")
	if err != nil {
		t.Fatalf("Encrypt: %v", err)
	}
	accID, err := st.UpsertDriveAccount("drive@example.com", encToken, "folder-1", 1000, 100)
	if err != nil {
		t.Fatalf("UpsertDriveAccount: %v", err)
	}

	user, err := st.UserByEmail("admin@g3.local")
	if err != nil {
		t.Fatalf("UserByEmail: %v", err)
	}
	tok, hash := auth.NewSessionToken()
	if err := st.CreateSession(user.ID, hash, "test", "127.0.0.1", time.Now().Add(time.Hour)); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}

	mgr := drive.New("cid", "csec", "http://localhost/cb")
	mgr.SetRevokeEndpoint(revokeSrv.URL)

	a := &api{store: st, cfg: config.Config{DevMode: true}, cipher: cph, drive: mgr}
	return accountsTestEnv{
		api:        a,
		store:      st,
		accID:      accID,
		sessionTok: tok,
		revoked:    &revokedToken,
		revokeHits: &revokeHits,
	}
}

func TestDeleteDriveAccountRevokesTokenAndDeletesRow(t *testing.T) {
	env := setupAccountsTestEnv(t)

	req := httptest.NewRequest(http.MethodDelete, "/api/accounts/"+env.accID, nil)
	req.SetPathValue("id", env.accID)
	req.AddCookie(&http.Cookie{Name: sessionCookie, Value: env.sessionTok})
	rec := httptest.NewRecorder()

	env.api.deleteDriveAccount(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if *env.revoked != "google-refresh-xyz" {
		t.Fatalf("expected revoked token google-refresh-xyz, got %q", *env.revoked)
	}
	if _, err := env.store.DriveAccountByID(env.accID); err == nil {
		t.Fatal("expected Drive account row to be deleted")
	}
}

func TestDeleteDriveAccountBlockedWhenObjectsExist(t *testing.T) {
	cases := []struct {
		name  string
		seed  func(t *testing.T, st *store.Store, bucketID, accID string)
		want  int
	}{
		{
			name: "zero-byte single-part object",
			seed: func(t *testing.T, st *store.Store, bucketID, accID string) {
				if err := st.PutObject(store.ObjectWrite{
					BucketID: bucketID, Key: "empty.txt", Size: 0, ETag: "d41d8cd98f00b204e9800998ecf8427e",
					ContentType: "text/plain", AccountID: accID, DriveFileID: "file-zero",
				}); err != nil {
					t.Fatalf("PutObject: %v", err)
				}
			},
			want: http.StatusConflict,
		},
		{
			name: "completed multipart manifest",
			seed: func(t *testing.T, st *store.Store, bucketID, accID string) {
				manifest := fmt.Sprintf(`[{"a":%q,"f":"part-1","s":1024,"e":"abc"}]`, accID)
				if err := st.PutObject(store.ObjectWrite{
					BucketID: bucketID, Key: "big.bin", Size: 1024, ETag: "abc-1",
					ContentType: "application/octet-stream", PartsJSON: manifest,
				}); err != nil {
					t.Fatalf("PutObject multipart: %v", err)
				}
			},
			want: http.StatusConflict,
		},
		{
			name: "staged multipart part",
			seed: func(t *testing.T, st *store.Store, bucketID, accID string) {
				uploadID, err := st.CreateMultipart(bucketID, "inflight.bin", "application/octet-stream", "")
				if err != nil {
					t.Fatalf("CreateMultipart: %v", err)
				}
				if err := st.PutPart(uploadID, 1, accID, "staged-1", 512, "etag-1"); err != nil {
					t.Fatalf("PutPart: %v", err)
				}
			},
			want: http.StatusConflict,
		},
		{
			name: "unreadable manifest fails closed",
			seed: func(t *testing.T, st *store.Store, bucketID, _ string) {
				if err := st.PutObject(store.ObjectWrite{
					BucketID: bucketID, Key: "corrupt.bin", Size: 10, ETag: "bad",
					ContentType: "application/octet-stream", PartsJSON: "{not-json",
				}); err != nil {
					t.Fatalf("PutObject corrupt: %v", err)
				}
			},
			want: http.StatusInternalServerError,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := setupAccountsTestEnv(t)
			bucketID, err := env.store.CreateBucket("test-bucket")
			if err != nil {
				t.Fatalf("CreateBucket: %v", err)
			}
			tc.seed(t, env.store, bucketID, env.accID)

			req := httptest.NewRequest(http.MethodDelete, "/api/accounts/"+env.accID, nil)
			req.SetPathValue("id", env.accID)
			req.AddCookie(&http.Cookie{Name: sessionCookie, Value: env.sessionTok})
			rec := httptest.NewRecorder()

			env.api.deleteDriveAccount(rec, req)

			if rec.Code != tc.want {
				t.Fatalf("expected status %d, got %d: %s", tc.want, rec.Code, rec.Body.String())
			}
			if *env.revokeHits != 0 {
				t.Fatalf("expected token revocation to be skipped, got %d calls", *env.revokeHits)
			}
			if _, err := env.store.DriveAccountByID(env.accID); err != nil {
				t.Fatalf("expected Drive account row to remain intact: %v", err)
			}
		})
	}
}

func TestListAccountsIncludesBackingCount(t *testing.T) {
	env := setupAccountsTestEnv(t)
	bucketID, err := env.store.CreateBucket("b1")
	if err != nil {
		t.Fatalf("CreateBucket: %v", err)
	}
	if err := env.store.PutObject(store.ObjectWrite{
		BucketID: bucketID, Key: "zero.txt", Size: 0, ETag: "e1",
		ContentType: "text/plain", AccountID: env.accID, DriveFileID: "f1",
	}); err != nil {
		t.Fatalf("PutObject: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/accounts", nil)
	req.AddCookie(&http.Cookie{Name: sessionCookie, Value: env.sessionTok})
	rec := httptest.NewRecorder()

	env.api.listAccounts(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var got []accountDTO
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("unmarshal accounts: %v", err)
	}
	if len(got) != 1 || got[0].BackingCount != 1 || got[0].G3Usage != 0 {
		t.Fatalf("expected 1 account with backingCount=1 and g3Usage=0, got %+v", got)
	}
}

func TestConnectAccountUsesLoginHintForAccountID(t *testing.T) {
	env := setupAccountsTestEnv(t)

	req := httptest.NewRequest(http.MethodGet, "/api/accounts/connect?accountId="+env.accID, nil)
	req.AddCookie(&http.Cookie{Name: sessionCookie, Value: env.sessionTok})
	rec := httptest.NewRecorder()

	env.api.connectAccount(rec, req)

	if rec.Code != http.StatusFound {
		t.Fatalf("expected 302, got %d: %s", rec.Code, rec.Body.String())
	}
	loc, err := url.Parse(rec.Header().Get("Location"))
	if err != nil {
		t.Fatalf("parse redirect Location: %v", err)
	}
	if got := loc.Query().Get("login_hint"); got != "drive@example.com" {
		t.Fatalf("expected login_hint=drive@example.com, got %q", got)
	}

	missing := httptest.NewRequest(http.MethodGet, "/api/accounts/connect?accountId=does-not-exist", nil)
	missing.AddCookie(&http.Cookie{Name: sessionCookie, Value: env.sessionTok})
	missingRec := httptest.NewRecorder()

	env.api.connectAccount(missingRec, missing)
	if missingRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown accountId, got %d", missingRec.Code)
	}
}

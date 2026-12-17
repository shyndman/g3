package drive

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"golang.org/x/oauth2"
	"google.golang.org/api/googleapi"
)

func TestDescribeErrorFormatsOAuthAndGoogleAPIErrors(t *testing.T) {
	if got := DescribeError(nil); got != "<nil>" {
		t.Fatalf("expected <nil>, got %q", got)
	}

	rerr := &oauth2.RetrieveError{
		Response:         &http.Response{StatusCode: http.StatusBadRequest},
		ErrorCode:        "invalid_grant",
		ErrorDescription: "Token has been expired or revoked.",
		Body:             []byte("{\n  \"error\": \"invalid_grant\"\n}"),
	}
	for name, err := range map[string]struct {
		err      error
		wantType string
	}{
		"direct oauth2":  {err: rerr, wantType: `type=*oauth2.RetrieveError`},
		"wrapped oauth2": {err: fmt.Errorf("drive download: %w", rerr), wantType: `type=*fmt.wrapError`},
	} {
		got := DescribeError(err.err)
		for _, want := range []string{
			err.wantType,
			`oauth2_status=400`,
			`oauth2_code="invalid_grant"`,
			`oauth2_desc="Token has been expired or revoked."`,
			`oauth2_body="{ \"error\": \"invalid_grant\" }"`,
		} {
			if !strings.Contains(got, want) {
				t.Fatalf("%s: DescribeError missing %q in %q", name, want, got)
			}
		}
	}

	gerr := &googleapi.Error{
		Code:    http.StatusUnauthorized,
		Message: "Invalid Credentials",
		Errors:  []googleapi.ErrorItem{{Reason: "authError", Message: "Invalid Credentials"}},
		Body:    strings.Repeat("x", maxLoggedBodyBytes+50),
	}
	for name, err := range map[string]struct {
		err      error
		wantType string
	}{
		"direct googleapi":  {err: gerr, wantType: `type=*googleapi.Error`},
		"wrapped googleapi": {err: fmt.Errorf("drive upload: %w", gerr), wantType: `type=*fmt.wrapError`},
	} {
		got := DescribeError(err.err)
		for _, want := range []string{
			err.wantType,
			`http_status=401`,
			`reasons="authError"`,
			`api_message="Invalid Credentials"`,
			`api_body="`,
			`..."`,
		} {
			if !strings.Contains(got, want) {
				t.Fatalf("%s: DescribeError missing %q in %q", name, want, got)
			}
		}
	}

	gotPlain := DescribeError(errors.New("connection reset"))
	if !strings.Contains(gotPlain, `type=*errors.errorString`) || !strings.Contains(gotPlain, `err="connection reset"`) {
		t.Fatalf("unexpected plain DescribeError: %q", gotPlain)
	}
}

func TestAuthURLIncludesOptionalLoginHint(t *testing.T) {
	mgr := New("cid", "csec", "http://localhost/cb")

	plain, err := url.Parse(mgr.AuthURL("state-1", ""))
	if err != nil {
		t.Fatalf("parse plain AuthURL: %v", err)
	}
	if got := plain.Query().Get("login_hint"); got != "" {
		t.Fatalf("expected no login_hint, got %q", got)
	}
	if got := plain.Query().Get("access_type"); got != "offline" {
		t.Fatalf("expected access_type=offline, got %q", got)
	}

	hinted, err := url.Parse(mgr.AuthURL("state-2", "drive@example.com"))
	if err != nil {
		t.Fatalf("parse hinted AuthURL: %v", err)
	}
	if got := hinted.Query().Get("login_hint"); got != "drive@example.com" {
		t.Fatalf("expected login_hint=drive@example.com, got %q", got)
	}
}

func TestRevokePostsTokenForm(t *testing.T) {
	var gotMethod, gotContentType, gotToken string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotMethod = r.Method
		gotContentType = r.Header.Get("Content-Type")
		_ = r.ParseForm()
		gotToken = r.PostForm.Get("token")
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	mgr := New("cid", "csec", "http://localhost/cb")
	mgr.SetRevokeEndpoint(srv.URL)

	if err := mgr.Revoke(context.Background(), "refresh-tok-123"); err != nil {
		t.Fatalf("Revoke: %v", err)
	}
	if gotMethod != http.MethodPost {
		t.Fatalf("expected POST, got %s", gotMethod)
	}
	if gotContentType != "application/x-www-form-urlencoded" {
		t.Fatalf("expected form content-type, got %q", gotContentType)
	}
	if gotToken != "refresh-tok-123" {
		t.Fatalf("expected token refresh-tok-123, got %q", gotToken)
	}
}

func TestRevokeReturnsErrorOnNon200(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer srv.Close()

	mgr := New("cid", "csec", "http://localhost/cb")
	mgr.SetRevokeEndpoint(srv.URL)

	if err := mgr.Revoke(context.Background(), "already-revoked"); err == nil {
		t.Fatal("expected error on 400 status")
	}
}

package httpapi_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alexedwards/scs/v2"

	"github.com/google/uuid"

	"github.com/enesoglu/receipt-tracker/internal/auth"
	"github.com/enesoglu/receipt-tracker/internal/config"
	"github.com/enesoglu/receipt-tracker/internal/db/dbtest"
	"github.com/enesoglu/receipt-tracker/internal/httpapi"
	"github.com/enesoglu/receipt-tracker/internal/testutil"
	"github.com/enesoglu/receipt-tracker/internal/web"
)

func TestHandler_ServesHealthAndSPA(t *testing.T) {
	spa, err := web.New(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	server := httpapi.New(":0", slog.New(slog.NewJSONHandler(io.Discard, nil)), spa, nil, nil, nil, httpapi.Ingestion{}, nil, nil, nil, nil, nil, nil)
	tests := []struct {
		path, accept, body string
		status             int
	}{
		{"/healthz", "", `{"status":"ok","database":"ok","drive":"not_required"}`, http.StatusOK},
		{"/livez", "", `{"status":"ok"}`, http.StatusOK},
		{"/", "text/html", "Receipt tracker", http.StatusOK},
		{"/receipts/unknown", "text/html", "Receipt tracker", http.StatusOK},
		{"/missing.js", "text/html", "404", http.StatusNotFound},
		{"/api/missing", "text/html", "404", http.StatusNotFound},
		{"/auth/missing", "text/html", "404", http.StatusNotFound},
		{"/oauth/missing", "text/html", "404", http.StatusNotFound},
		{"/mcp", "text/html", "404", http.StatusNotFound},
		{"/.well-known/missing", "text/html", "404", http.StatusNotFound},
	}
	for _, tt := range tests {
		t.Run(tt.path, func(t *testing.T) {
			request := httptest.NewRequestWithContext(context.Background(), http.MethodGet, tt.path, nil)
			request.Header.Set("Accept", tt.accept)
			response := httptest.NewRecorder()
			server.Handler().ServeHTTP(response, request)
			if response.Code != tt.status || !strings.Contains(response.Body.String(), tt.body) {
				t.Fatalf("got %d %q, want %d containing %q", response.Code, response.Body.String(), tt.status, tt.body)
			}
		})
	}
}

func TestHandler_SetsSecurityHeadersOnEveryResponse(t *testing.T) {
	spa := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, "<!doctype html><title>Synthetic application</title>")
	})
	mcp := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, "{}")
	})
	server := httpapi.New(":0", slog.New(slog.NewJSONHandler(io.Discard, nil)), spa, nil, nil, nil, httpapi.Ingestion{}, nil, nil, nil, nil, mcp, nil)
	appCSP := "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
	workerCSP := "default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
	for _, path := range []string{"/", "/receipts", "/livez", "/healthz", "/api/v1/me", "/auth/missing", "/oauth/missing", "/.well-known/missing", "/mcp", "/assets/index-test.js", "/vendor/jscanify-1.4.3.js", "/scanner-worker.js"} {
		t.Run(path, func(t *testing.T) {
			response := httptest.NewRecorder()
			server.Handler().ServeHTTP(response, httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, nil))
			wantCSP := appCSP
			if path == "/scanner-worker.js" {
				wantCSP = workerCSP
			}
			for name, want := range map[string]string{
				"X-Content-Type-Options":  "nosniff",
				"X-Frame-Options":         "DENY",
				"Referrer-Policy":         "no-referrer",
				"Content-Security-Policy": wantCSP,
			} {
				if got := response.Header().Get(name); got != want {
					t.Errorf("%s = %q, want %q", name, got, want)
				}
			}
			if response.Header().Get("Access-Control-Allow-Origin") != "" {
				t.Fatal("security headers enabled cross-origin data access")
			}
		})
	}
}

type authenticatedServer struct {
	server *httpapi.Server
	cookie *http.Cookie
}

func (s authenticatedServer) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.AddCookie(s.cookie)
		s.server.Handler().ServeHTTP(w, r)
	})
}

func newTestServer(t *testing.T) authenticatedServer {
	t.Helper()
	pool := dbtest.New(t)
	cfg := config.Config{Environment: config.EnvDev, AllowedEmails: []string{"transport@example.com"}, DevLoginEmail: "transport@example.com"}
	users := auth.New(pool, cfg, nil, time.Now)
	sessions, stop := auth.NewSessions(pool, false)
	t.Cleanup(stop)
	user := testutil.NewUser(t, users)
	request := testutil.Request(t, sessions, user.ID, http.MethodGet, "/", nil)
	return authenticatedServer{server: httpapi.New(":0", slog.New(slog.NewJSONHandler(io.Discard, nil)), http.NotFoundHandler(), users, sessions, nil, httpapi.Ingestion{}, nil, nil, nil, nil, nil, nil), cookie: request.Cookies()[0]}
}

// decodeProblem reads a problem document strictly: an unknown member means
// the response and the contract have drifted apart.
func decodeProblem(t *testing.T, response *httptest.ResponseRecorder) httpapi.Problem {
	t.Helper()
	if got := response.Header().Get("Content-Type"); got != "application/problem+json" {
		t.Fatalf("Content-Type = %q, want application/problem+json; body: %s", got, response.Body.String())
	}
	var problem httpapi.Problem
	decoder := json.NewDecoder(response.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&problem); err != nil {
		t.Fatalf("decode problem: %v", err)
	}
	if problem.Type != "about:blank" || problem.Status != response.Code || problem.Title != http.StatusText(response.Code) {
		t.Fatalf("malformed problem for status %d: %+v", response.Code, problem)
	}
	if problem.RequestId == nil || *problem.RequestId == "" || *problem.RequestId != response.Header().Get("X-Request-Id") {
		t.Fatalf("problem request id %v does not match the X-Request-Id header %q", problem.RequestId, response.Header().Get("X-Request-Id"))
	}
	return problem
}

func TestHandler_AnswersUnknownAPIPathsWithProblems(t *testing.T) {
	server := newTestServer(t)
	for _, path := range []string{"/api", "/api/", "/api/missing", "/api/v2/receipts"} {
		t.Run(path, func(t *testing.T) {
			request := httptest.NewRequestWithContext(context.Background(), http.MethodGet, path, nil)
			response := httptest.NewRecorder()
			server.Handler().ServeHTTP(response, request)
			if response.Code != http.StatusNotFound {
				t.Fatalf("status = %d, want 404", response.Code)
			}
			decodeProblem(t, response)
		})
	}
}

func TestHandler_ProtectsTheAPIAgainstCrossOriginAndOversizedRequests(t *testing.T) {
	server := newTestServer(t)

	t.Run("cross-site state change", func(t *testing.T) {
		request := httptest.NewRequestWithContext(context.Background(), http.MethodPost, "/api/v1/categories", strings.NewReader(`{"name":"Dairy"}`))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Sec-Fetch-Site", "cross-site")
		response := httptest.NewRecorder()
		server.Handler().ServeHTTP(response, request)
		if response.Code != http.StatusForbidden {
			t.Fatalf("status = %d, want 403", response.Code)
		}
		if problem := decodeProblem(t, response); problem.Code == nil || *problem.Code != "cross_origin" {
			t.Errorf("problem code = %v, want cross_origin", problem.Code)
		}
	})

	t.Run("body over the limit", func(t *testing.T) {
		request := httptest.NewRequestWithContext(context.Background(), http.MethodPut, "/api/v1/settings", strings.NewReader(strings.Repeat("x", 1<<20+1)))
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		server.Handler().ServeHTTP(response, request)
		if response.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("status = %d, want 413", response.Code)
		}
		decodeProblem(t, response)
	})
}

func TestHandler_GivesEveryRequestItsOwnID(t *testing.T) {
	server := newTestServer(t)
	seen := map[string]bool{}
	for range 3 {
		request := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/livez", nil)
		// A client cannot choose the id that ends up in the log.
		request.Header.Set("X-Request-Id", "chosen-by-the-client")
		response := httptest.NewRecorder()
		server.Handler().ServeHTTP(response, request)
		id := response.Header().Get("X-Request-Id")
		if _, err := uuid.Parse(id); err != nil {
			t.Fatalf("X-Request-Id = %q, want a UUID", id)
		}
		if seen[id] {
			t.Fatalf("request id %q was used twice", id)
		}
		seen[id] = true
	}
}

func TestServe_StopsOnCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	server := httpapi.New(":0", slog.New(slog.NewJSONHandler(io.Discard, nil)), http.NotFoundHandler(), nil, nil, nil, httpapi.Ingestion{}, nil, nil, nil, nil, nil, nil)
	done := make(chan error, 1)
	go func() { done <- server.Serve(ctx, listener) }()
	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("server did not stop")
	}
}

// failingSessionStore makes every Save (Commit) fail, so scs invokes ErrorFunc.
type failingSessionStore struct{}

func (failingSessionStore) Delete(string) error { return nil }
func (failingSessionStore) Find(string) ([]byte, bool, error) {
	return nil, false, nil
}

func (failingSessionStore) Commit(string, []byte, time.Time) error {
	return errors.New("session store down")
}

func (failingSessionStore) DeleteCtx(context.Context, string) error { return nil }
func (failingSessionStore) FindCtx(context.Context, string) ([]byte, bool, error) {
	return nil, false, nil
}

func (failingSessionStore) CommitCtx(context.Context, string, []byte, time.Time) error {
	return errors.New("session store down")
}

func TestHandler_SessionStorageErrorOnCanceledRequestIsNot500(t *testing.T) {
	sessions := scs.New()
	sessions.Store = failingSessionStore{}
	var logs strings.Builder
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	spa := http.HandlerFunc(func(_ http.ResponseWriter, _ *http.Request) {})
	server := httpapi.New(":0", logger, spa, nil, sessions, nil, httpapi.Ingestion{}, nil, nil, nil, nil, nil, nil)
	_ = server

	// Live request context: a genuine store error is reported as 500 and
	// logged once with its cause, but the response stays generic.
	liveRec := httptest.NewRecorder()
	liveReq := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/", nil)
	sessions.ErrorFunc(liveRec, liveReq, errors.New("session store down"))
	if liveRec.Code != http.StatusInternalServerError {
		t.Fatalf("live context: status = %d, want 500; body: %s", liveRec.Code, liveRec.Body)
	}
	if strings.Contains(liveRec.Body.String(), "session store down") {
		t.Fatalf("live context: response exposes the cause: %s", liveRec.Body)
	}
	if count := strings.Count(logs.String(), "session store down"); count != 1 {
		t.Fatalf("live context: cause logged %d times, want 1; logs: %s", count, logs.String())
	}

	// Canceled request context: no 500 is written.
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	canceledRec := httptest.NewRecorder()
	canceledReq := httptest.NewRequestWithContext(ctx, http.MethodGet, "/", nil)
	sessions.ErrorFunc(canceledRec, canceledReq, errors.New("session store down"))
	if canceledRec.Code == http.StatusInternalServerError {
		t.Fatalf("canceled context: got 500, want non-500; body: %s", canceledRec.Body)
	}
}

package auth

import (
	"context"
	"crypto/sha256"
	"errors"
	"testing"
	"time"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
	"github.com/enesoglu/receipt-tracker/internal/config"
)

type pendingProvider struct{}

func (pendingProvider) AuthorizationURL(state, _, _ string) string { return state }
func (pendingProvider) Exchange(context.Context, string, string) (Identity, error) {
	return Identity{}, apperr.Invalid
}

func TestLogin_FullStoreDropsTheOldestAttemptAndExpiredSlotsAreReused(t *testing.T) {
	now := time.Date(2026, 11, 14, 12, 0, 0, 0, time.UTC)
	service := New(nil, config.Config{}, pendingProvider{}, func() time.Time { return now })
	waiting := func(login Login) bool {
		// The fake provider's URL is the state itself.
		_, found := service.pending[sha256.Sum256([]byte(login.URL))]
		return found
	}
	var logins []Login
	for range maxPendingLogins + 1 {
		login, err := service.BeginLogin()
		if err != nil {
			t.Fatalf("sign-in %d refused: %v", len(logins)+1, err)
		}
		logins = append(logins, login)
		now = now.Add(time.Millisecond)
	}
	if len(service.pending) != maxPendingLogins {
		t.Errorf("retained %d pending logins, want %d", len(service.pending), maxPendingLogins)
	}
	if waiting(logins[0]) {
		t.Error("the oldest sign-in was kept in a full store")
	}
	if !waiting(logins[1]) || !waiting(logins[maxPendingLogins]) {
		t.Error("a sign-in other than the oldest was dropped")
	}
	now = now.Add(LoginLifetime)
	if _, err := service.BeginLogin(); err != nil {
		t.Fatalf("expired capacity was not reclaimed: %v", err)
	}
	if len(service.pending) != 1 {
		t.Errorf("retained %d pending logins, want 1", len(service.pending))
	}
}

func TestLogin_MissingGoogleConfigurationFailsClosed(t *testing.T) {
	service := New(nil, config.Config{}, nil, time.Now)
	if _, err := service.BeginLogin(); !errors.Is(err, apperr.Unavailable) {
		t.Fatalf("unconfigured provider: %v", err)
	}
	if _, err := service.CompleteLogin(t.Context(), "unknown", "binding", "code", ""); !errors.Is(err, apperr.Invalid) {
		t.Fatalf("unconfigured callback: %v", err)
	}
}

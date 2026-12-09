package oauthserver_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/enesoglu/receipt-tracker/internal/oauthserver"
)

// deadlineDB ends the caller's context partway through a transaction: right
// after it begins, or as its commit is called.
type deadlineDB struct {
	*pgxpool.Pool
	cancel   context.CancelFunc
	atCommit bool
}

func (d deadlineDB) Begin(ctx context.Context) (pgx.Tx, error) {
	tx, err := d.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if d.atCommit {
		return cancelOnCommit{Tx: tx, cancel: d.cancel}, nil
	}
	d.cancel()
	return tx, nil
}

type cancelOnCommit struct {
	pgx.Tx
	cancel context.CancelFunc
}

func (t cancelOnCommit) Commit(ctx context.Context) error {
	t.cancel()
	return t.Tx.Commit(ctx)
}

func TestOAuth_RefreshPastDeadlineBeforeCommitStaysRetryable(t *testing.T) {
	f := setup(t)
	client := f.register(t)
	tokens := f.token(t, codeRequest(client, f.code(t, client, f.cookie)))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	late := oauthserver.New(deadlineDB{Pool: f.pool, cancel: cancel}, f.users, base, func() time.Time { return f.now })
	_, err := late.Exchange(ctx, oauthserver.Exchange{GrantType: "refresh_token", ClientID: client, RefreshToken: tokens.RefreshToken, Resource: base + "/mcp"})
	var protocol *oauthserver.Error
	if err == nil || errors.As(err, &protocol) {
		t.Fatalf("exchange past its deadline = %v, want a server failure", err)
	}
	// The client sees server_error and retries with the same refresh token:
	// it was never consumed, so the retry succeeds and the grant survives.
	retried := f.token(t, refreshRequest(client, tokens.RefreshToken))
	for _, raw := range []string{tokens.AccessToken, retried.AccessToken} {
		if _, err := f.oauth.VerifyAccess(t.Context(), raw); err != nil {
			t.Fatalf("retry after a deadline revoked the grant: %v", err)
		}
	}
	f.token(t, refreshRequest(client, retried.RefreshToken))
}

func TestOAuth_RefreshCommitOutlivesRequestDeadline(t *testing.T) {
	f := setup(t)
	client := f.register(t)
	tokens := f.token(t, codeRequest(client, f.code(t, client, f.cookie)))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	late := oauthserver.New(deadlineDB{Pool: f.pool, cancel: cancel, atCommit: true}, f.users, base, func() time.Time { return f.now })
	rotated, err := late.Exchange(ctx, oauthserver.Exchange{GrantType: "refresh_token", ClientID: client, RefreshToken: tokens.RefreshToken, Resource: base + "/mcp"})
	if err != nil {
		t.Fatalf("commit cut short by the request deadline: %v", err)
	}
	if _, err := f.oauth.VerifyAccess(t.Context(), rotated.AccessToken); err != nil {
		t.Fatal(err)
	}
	// The reply matches what landed: the old refresh token is consumed and
	// the rotated one carries the grant forward.
	f.token(t, refreshRequest(client, rotated.RefreshToken))
	replay := f.request(t, "POST", "/oauth/token", refreshRequest(client, tokens.RefreshToken).Encode(), "application/x-www-form-urlencoded", nil)
	status(t, replay, 400)
	if !strings.Contains(replay.Body.String(), `"invalid_grant"`) {
		t.Fatal("reused refresh token was not treated as replay")
	}
}

package db_test

import (
	"os"
	"testing"

	"github.com/google/go-cmp/cmp"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/enesoglu/receipt-tracker/internal/db/dbtest"
)

// TestMigration00221_RedirectsFlagsLeftBehindByMerges stores match questions
// that offer products merged away before the migration, one of them twice,
// and checks that open questions offer the surviving product once while
// resolved questions and other users' questions stay as they were.
func TestMigration00221_RedirectsFlagsLeftBehindByMerges(t *testing.T) {
	pool := dbtest.NewEmpty(t)
	ctx := t.Context()
	provider, err := goose.NewProvider(goose.DialectPostgres, stdlib.OpenDBFromPool(pool), os.DirFS("migrations"), goose.WithSlog(discardLogger()))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = provider.Close() })
	if _, err := provider.UpTo(ctx, 220); err != nil {
		t.Fatalf("migrate to 220: %v", err)
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	const (
		alice   = "00000000-0000-7000-8000-000000000001"
		bob     = "00000000-0000-7000-8000-000000000002"
		kept    = "00000000-0000-7000-8000-000000000011"
		first   = "00000000-0000-7000-8000-000000000012" // merged into second
		second  = "00000000-0000-7000-8000-000000000013" // later merged into kept
		receipt = "00000000-0000-7000-8000-000000000021"
		foreign = "00000000-0000-7000-8000-000000000022"
	)
	exec(`INSERT INTO users (id, google_sub, email) VALUES ($1, 'a', 'alice@example.com'), ($2, 'b', 'bob@example.com')`, alice, bob)
	exec(`INSERT INTO products (id, user_id, canonical_name, size_value, size_unit) VALUES ($1, $2, 'Ayran', 1.5, 'l')`, kept, alice)
	exec(`INSERT INTO receipts (id, user_id, title, currency) VALUES ($1, $2, 'Synthetic receipt', 'TRY'), ($3, $4, 'Synthetic receipt', 'TRY')`, receipt, alice, foreign, bob)
	merged := `INSERT INTO audit_events (user_id, entity, entity_id, action, detail, created_at)
		VALUES ($1, 'product', $2, 'merged_into', jsonb_build_object('target', jsonb_build_object('id', $3::text)), $4::timestamptz)`
	exec(merged, alice, second, kept, "2026-12-02T00:00:00Z")
	exec(merged, alice, first, second, "2026-12-01T00:00:00Z")

	old := func(id string) string {
		return `{"productId": "` + id + `", "canonicalName": "Old", "sizeValue": null, "sizeUnit": null, "score": 0.7}`
	}
	current := `{"productId": "` + kept + `", "canonicalName": "Ayran", "sizeValue": "1.5", "sizeUnit": "l", "score": 0.7}`
	question := func(candidates string) string {
		return `{"reason": "similar_name", "candidates": [` + candidates + `]}`
	}
	conflict := func(code, name string) string {
		return `{"code": "123", "codeProduct": ` + code + `, "nameProduct": ` + name + `}`
	}
	cases := []struct {
		name, user, receipt, kind, detail, want string
		resolved                                bool
	}{
		{name: "merged twice", user: alice, receipt: receipt, kind: "uncertain_match", detail: question(old(first)), want: question(current)},
		{name: "offered both", user: alice, receipt: receipt, kind: "uncertain_match", detail: question(old(second) + "," + old(kept)), want: question(current)},
		{name: "code conflict", user: alice, receipt: receipt, kind: "code_conflict", detail: conflict(old(first), old(second)), want: conflict(current, current)},
		{name: "resolved", user: alice, receipt: receipt, kind: "uncertain_match", detail: question(old(first)), want: question(old(first)), resolved: true},
		{name: "other user", user: bob, receipt: foreign, kind: "uncertain_match", detail: question(old(first)), want: question(old(first))},
	}
	ids := make([]string, len(cases))
	for i, tc := range cases {
		if err := pool.QueryRow(ctx, `INSERT INTO review_flags (user_id, receipt_id, kind, detail, resolved_at, resolution)
			VALUES ($1, $2, $3, $4::jsonb, CASE WHEN $5 THEN now() END, CASE WHEN $5 THEN 'same_product' END) RETURNING id::text`,
			tc.user, tc.receipt, tc.kind, tc.detail, tc.resolved).Scan(&ids[i]); err != nil {
			t.Fatal(err)
		}
	}

	if _, err := provider.UpTo(ctx, 221); err != nil {
		t.Fatalf("migrate to 221: %v", err)
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rows, err := pool.Query(ctx, `SELECT detail::text, $2::jsonb::text FROM review_flags WHERE id = $1`, ids[i], tc.want)
			if err != nil {
				t.Fatal(err)
			}
			row, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[struct{ Got, Want string }])
			if err != nil {
				t.Fatal(err)
			}
			if diff := cmp.Diff(row.Want, row.Got); diff != "" {
				t.Errorf("detail (-want +got):\n%s", diff)
			}
		})
	}
}

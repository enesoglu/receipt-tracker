// Package paging holds the page limit and the opaque next-page cursor that
// every list shares.
package paging

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/enesoglu/receipt-tracker/internal/apperr"
)

const (
	version      = 1
	defaultLimit = 50
	maxLimit     = 100
	maxCursor    = 512
)

// Cursor is where the next page of a list starts: after the row with these
// sort keys. A list sets only the keys it sorts by. Scope, from [Scope],
// binds the cursor to the list, user and filters it was issued for, so it
// cannot be replayed with others.
type Cursor struct {
	Version   int        `json:"v"`
	Scope     string     `json:"s"`
	ID        uuid.UUID  `json:"i"`
	Date      *time.Time `json:"d,omitempty"`
	Created   time.Time  `json:"t,omitzero"`
	Secondary *time.Time `json:"u,omitempty"`
	Name      string     `json:"n,omitempty"`
}

// Limit returns the page size for a requested limit, where 0 means the default.
func Limit(limit int) (int32, error) {
	if limit == 0 {
		return defaultLimit, nil
	}
	if limit < 1 || limit > maxLimit {
		return 0, LimitError()
	}
	return int32(limit), nil
}

// LimitError reports a limit outside the allowed range. The API boundary
// needs it for an explicit 0, which [Limit] cannot tell from an absent one.
func LimitError() error {
	return apperr.New(apperr.Invalid, "limit must be between 1 and 100").WithField("limit", "must be between 1 and 100")
}

// Scope hashes the kind of a list, its user and its filters.
func Scope(kind string, userID uuid.UUID, filters any) string {
	raw, _ := json.Marshal(struct {
		Kind    string
		UserID  uuid.UUID
		Filters any
	}{kind, userID, filters})
	sum := sha256.Sum256(raw)
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

// Encode returns the cursor as the opaque text clients send back.
func (c Cursor) Encode() string {
	c.Version = version
	raw, _ := json.Marshal(c)
	return base64.RawURLEncoding.EncodeToString(raw)
}

// Decode reads a cursor and refuses one that was not issued for scope.
func Decode(value, scope string) (Cursor, error) {
	if len(value) > maxCursor {
		return Cursor{}, CursorError()
	}
	raw, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		return Cursor{}, CursorError()
	}
	var c Cursor
	if json.Unmarshal(raw, &c) != nil || c.Version != version || c.Scope != scope || c.ID == uuid.Nil || strings.ContainsRune(c.Name, 0) {
		return Cursor{}, CursorError()
	}
	return c, nil
}

// CursorError reports a cursor that does not belong to the list. A list that
// needs a sort key the cursor lacks returns it too.
func CursorError() error {
	return apperr.New(apperr.Invalid, "invalid cursor for these filters").WithField("cursor", "is not a cursor of this list")
}

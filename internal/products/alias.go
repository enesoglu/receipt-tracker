package products

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
)

// RemoveAlias forgets one name of a product, such as a wrong reading, so
// that matching no longer links it there. Lines already linked stay linked
// and no rejection is recorded: the name may be learned again. The last
// name may go too, which leaves the product to be found by its codes. An
// audit event records the removed name.
func (s *Service) RemoveAlias(ctx context.Context, userID, productID, aliasID uuid.UUID) (Detail, error) {
	var after Detail
	err := s.transaction(ctx, func(q *sqlc.Queries) error {
		if _, err := q.LockProduct(ctx, sqlc.LockProductParams{UserID: userID, ProductID: productID}); err != nil {
			return err
		}
		removed, err := q.DeleteProductAlias(ctx, sqlc.DeleteProductAliasParams{UserID: userID, ProductID: productID, AliasID: aliasID})
		if err != nil {
			return fmt.Errorf("delete alias: %w", err)
		}
		now := s.now().UTC()
		if err := q.TouchProduct(ctx, sqlc.TouchProductParams{UserID: userID, ProductID: productID, Now: now}); err != nil {
			return fmt.Errorf("touch product: %w", err)
		}
		if err := audit(ctx, q, userID, productID, "alias_removed", now, map[string]any{"alias": auditAliases([]Alias{{ProductAlias: removed}})[0]}); err != nil {
			return err
		}
		after, err = loadDetail(ctx, q, userID, productID)
		return err
	})
	return after, err
}

-- +goose Up

-- A merge now points the open match questions that offered the deleted
-- product at the product that was kept. Questions left behind by earlier
-- merges still offer a product that no longer exists, and choosing it
-- fails, so the redirect is replayed here from the audit log: oldest merge
-- first, so that a product merged again ends at its last target. A target
-- that is itself gone has no name to copy; its own later merge sets it.
-- +goose StatementBegin
DO $$
DECLARE
    merge record;
BEGIN
    FOR merge IN
        SELECT e.user_id, e.entity_id::text AS source_id,
               jsonb_build_object('productId', e.detail->'target'->>'id')
               || CASE WHEN p.id IS NULL THEN '{}'::jsonb
                       ELSE jsonb_build_object('canonicalName', p.canonical_name,
                                               'sizeValue', trim_scale(p.size_value)::text, 'sizeUnit', p.size_unit) END AS fields
        FROM audit_events e
        LEFT JOIN products p ON p.user_id = e.user_id AND p.id::text = e.detail->'target'->>'id'
        WHERE e.entity = 'product' AND e.action = 'merged_into' AND e.detail->'target'->>'id' IS NOT NULL
        ORDER BY e.created_at, e.id
    LOOP
        UPDATE review_flags f
        SET detail = jsonb_set(f.detail, '{candidates}', (
            SELECT jsonb_agg(o.candidate ORDER BY o.position)
            FROM (
                SELECT DISTINCT ON (m.candidate->>'productId') m.candidate, m.position
                FROM (
                    SELECT CASE WHEN c.value->>'productId' = merge.source_id THEN c.value || merge.fields ELSE c.value END AS candidate,
                           c.position
                    FROM jsonb_array_elements(f.detail->'candidates') WITH ORDINALITY AS c(value, position)
                ) m
                ORDER BY m.candidate->>'productId', m.position
            ) o
        ))
        WHERE f.user_id = merge.user_id AND f.resolved_at IS NULL AND f.kind = 'uncertain_match'
          AND f.detail->'candidates' @> jsonb_build_array(jsonb_build_object('productId', merge.source_id));

        UPDATE review_flags f
        SET detail = jsonb_set(f.detail, '{codeProduct}', (f.detail->'codeProduct') || merge.fields)
        WHERE f.user_id = merge.user_id AND f.resolved_at IS NULL AND f.kind = 'code_conflict'
          AND f.detail->'codeProduct'->>'productId' = merge.source_id;

        UPDATE review_flags f
        SET detail = jsonb_set(f.detail, '{nameProduct}', (f.detail->'nameProduct') || merge.fields)
        WHERE f.user_id = merge.user_id AND f.resolved_at IS NULL AND f.kind = 'code_conflict'
          AND f.detail->'nameProduct'->>'productId' = merge.source_id;
    END LOOP;
END
$$;
-- +goose StatementEnd

-- +goose Down

-- Only data changed, and the deleted products cannot be offered again.
SELECT 1;

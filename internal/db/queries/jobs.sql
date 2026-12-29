-- name: EnqueueJob :one
INSERT INTO jobs (kind, payload, run_after, created_at, updated_at)
VALUES (@kind, @payload, @run_after, clock_timestamp(), clock_timestamp())
RETURNING id;

-- ClaimJob takes the oldest runnable job and marks it running in one
-- statement. Suggestion jobs come after every runnable extraction: they
-- share the single worker and can each hold it for the LLM timeout, which
-- must not keep new uploads waiting. SKIP LOCKED lets a second claimer pass
-- over a row that is being claimed instead of waiting for it. The attempt is
-- counted when the job is claimed, so a crash during the run still uses one
-- attempt. The strictly increasing updated_at identifies this claim even
-- when a postponement gives back the attempt or the clock moves backwards.
-- name: ClaimJob :one
UPDATE jobs SET status = 'running', attempts = attempts + 1,
                updated_at = GREATEST(@now::timestamptz, updated_at + interval '1 microsecond')
WHERE id = (
    SELECT j.id FROM jobs j
    WHERE j.status = 'queued' AND j.run_after <= @now
    ORDER BY (j.kind = 'suggest_lines'), j.created_at, j.id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
RETURNING *;

-- RecordClaimOutcome settles only the claim identified by claimed_at. A
-- postponed job keeps its last error and gets its attempt back.
-- name: RecordClaimOutcome :execrows
UPDATE jobs SET status = @status,
                run_after = CASE WHEN @status = 'queued' THEN @run_after::timestamptz ELSE run_after END,
                last_error = CASE WHEN @postponed::boolean THEN last_error ELSE sqlc.narg(last_error)::text END,
                attempts = CASE WHEN @postponed::boolean THEN GREATEST(attempts - 1, 0) ELSE attempts END,
                updated_at = GREATEST(@now::timestamptz, updated_at)
WHERE id = @id AND status = 'running' AND updated_at = @claimed_at;

-- CompleteJob sets up a succeeded job for suggestion status tests.
-- name: CompleteJob :execrows
UPDATE jobs SET status = 'succeeded', last_error = NULL, updated_at = GREATEST(@now::timestamptz, updated_at)
WHERE id = @id AND status = 'running';

-- RetryJob sets up a queued job with an error for suggestion status tests.
-- name: RetryJob :execrows
UPDATE jobs SET status = 'queued', run_after = @run_after, last_error = @last_error,
                updated_at = GREATEST(@now::timestamptz, updated_at)
WHERE id = @id AND status = 'running';

-- FailJob sets up a failed job for suggestion status tests.
-- name: FailJob :execrows
UPDATE jobs SET status = 'failed', last_error = @last_error, updated_at = GREATEST(@now::timestamptz, updated_at)
WHERE id = @id AND status = 'running';

-- RecoverRunningJobs requeues the jobs a previous process left running. It
-- runs at startup, before the worker claims anything, and assumes a single
-- worker process (ARCHITECTURE §1).
-- name: RecoverRunningJobs :execrows
UPDATE jobs SET status = 'queued', run_after = @now, updated_at = GREATEST(@now::timestamptz, updated_at)
WHERE status = 'running';

-- name: GetJob :one
SELECT * FROM jobs WHERE id = @id;

-- The work queue: enqueue, claim the oldest runnable job with
-- FOR UPDATE SKIP LOCKED, and record success, retry or failure.
--
-- Tables: jobs. The table belongs to the instance, not to a user, so these
-- queries take no user_id.
--
-- Rules: every query on a user-owned table filters by user_id; query names
-- are unique across all files; run `task generate` after editing.
--
-- Add queries above this description: sqlc copies the comment that precedes
-- a file's first query into that query's Go documentation.

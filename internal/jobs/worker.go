package jobs

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
)

// Options tunes a [Worker]. Zero fields take the defaults.
type Options struct {
	// PollInterval is how long an idle worker waits before it looks for
	// work again, unless [Worker.Notify] wakes it earlier. Default 2 s.
	PollInterval time.Duration
	// JobTimeout bounds one attempt of one job. Default 15 minutes.
	JobTimeout time.Duration
	// Backoff returns the wait before the next attempt after attempt
	// number attempt (1-based) failed. Default 1 minute doubled per
	// attempt, at most 1 hour.
	Backoff func(attempt int) time.Duration
}

// maxErrorLength bounds the stored error text of a job.
const maxErrorLength = 1000

// outcomeTimeout bounds each attempt to record a job's outcome.
const outcomeTimeout = 10 * time.Second

// Worker processes jobs one at a time. Create it with [New], register a
// handler per kind, then call [Worker.Run] from one goroutine.
type Worker struct {
	db             sqlc.DBTX
	queries        *sqlc.Queries
	logger         *slog.Logger
	now            func() time.Time
	opts           Options
	handlers       map[string]Handler
	wake           chan struct{}
	pendingOutcome *sqlc.RecordClaimOutcomeParams
}

// New returns a worker that reads the queue through db and takes the time
// from now.
func New(db sqlc.DBTX, logger *slog.Logger, now func() time.Time, opts Options) *Worker {
	if opts.PollInterval <= 0 {
		opts.PollInterval = 2 * time.Second
	}
	if opts.JobTimeout <= 0 {
		opts.JobTimeout = 15 * time.Minute
	}
	if opts.Backoff == nil {
		opts.Backoff = defaultBackoff
	}
	return &Worker{
		db: db, queries: sqlc.New(db), logger: logger, now: now, opts: opts,
		handlers: map[string]Handler{}, wake: make(chan struct{}, 1),
	}
}

func defaultBackoff(attempt int) time.Duration {
	wait := time.Minute
	for range attempt - 1 {
		wait *= 2
		if wait >= time.Hour {
			return time.Hour
		}
	}
	return wait
}

// Register sets the handler of kind. Call it before Run.
func (w *Worker) Register(kind string, handler Handler) {
	w.handlers[kind] = handler
}

// Notify wakes an idle worker so that a job enqueued just now starts
// without waiting for the next poll. It never blocks.
func (w *Worker) Notify() {
	select {
	case w.wake <- struct{}{}:
	default:
	}
}

// Recover requeues the jobs that were running when the previous process
// stopped. Run calls it before it claims anything.
func (w *Worker) Recover(ctx context.Context) (int64, error) {
	count, err := w.queries.RecoverRunningJobs(ctx, w.now().UTC())
	if err != nil {
		return 0, fmt.Errorf("recover running jobs: %w", err)
	}
	if count > 0 {
		w.logger.Warn("requeued interrupted jobs", "count", count)
	}
	return count, nil
}

// Run recovers interrupted jobs, then processes jobs until ctx is canceled.
// Cancellation lets the current job finish and record its outcome first.
func (w *Worker) Run(ctx context.Context) error {
	if _, err := w.Recover(ctx); err != nil {
		return err
	}
	w.logger.Info("job worker started")
	for {
		processed, err := w.ProcessNext(ctx)
		if err != nil && ctx.Err() == nil {
			w.logger.Error("process job", "error", err)
		}
		if ctx.Err() != nil {
			w.logger.Info("job worker stopped")
			return nil
		}
		if processed && err == nil {
			continue
		}
		timer := time.NewTimer(w.opts.PollInterval)
		select {
		case <-ctx.Done():
		case <-w.wake:
		case <-timer.C:
		}
		timer.Stop()
	}
}

// ProcessNext retries any outstanding outcome before claiming the oldest
// runnable job, running it and recording its outcome. It reports whether
// it claimed a job. Cancellation stops new claims and outstanding writes,
// while a newly claimed job can finish and try to record its outcome.
func (w *Worker) ProcessNext(ctx context.Context) (bool, error) {
	if err := ctx.Err(); err != nil {
		return false, nil //nolint:nilerr // Shutting down is not a failure.
	}
	if w.pendingOutcome != nil {
		if err := w.flushOutcome(ctx); err != nil {
			return false, err
		}
	}
	row, err := w.queries.ClaimJob(ctx, w.now().UTC())
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("claim job: %w", err)
	}
	// The claimed job finishes even when the worker is told to stop.
	jobCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), w.opts.JobTimeout)
	defer cancel()
	return true, w.run(jobCtx, row)
}

func (w *Worker) run(ctx context.Context, row sqlc.Job) error {
	job := Job{ID: row.ID, Kind: row.Kind, Payload: row.Payload, Attempt: int(row.Attempts)}
	if row.LastError != nil {
		job.LastError = *row.LastError
	}
	jobLog := w.logger.With("job_id", job.ID, "kind", job.Kind, "attempt", job.Attempt)
	handler, ok := w.handlers[job.Kind]
	if !ok {
		const cause = "no handler for this kind"
		jobLog.Error("job failed", "error", cause)
		return w.record(ctx, row, sqlc.RecordClaimOutcomeParams{Status: "failed", LastError: text(cause)})
	}
	if job.Attempt > MaxAttempts {
		// The previous attempt stopped the process, or giving up failed.
		cause := job.LastError
		if cause == "" {
			cause = "the job was interrupted too often"
		}
		return w.giveUp(ctx, jobLog, handler, row, job, cause)
	}

	err := w.handle(ctx, handler, job)
	var postpone *postponeError
	switch {
	case err == nil:
		return w.record(ctx, row, sqlc.RecordClaimOutcomeParams{Status: "succeeded"})
	case errors.As(err, &postpone):
		jobLog.Info("job postponed", "run_after", postpone.at)
		return w.record(ctx, row, sqlc.RecordClaimOutcomeParams{Status: "queued", RunAfter: postpone.at, Postponed: true})
	case IsPermanent(err) || job.Attempt >= MaxAttempts:
		// The handler may have used the whole job timeout.
		outcomeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), outcomeTimeout)
		defer cancel()
		return w.giveUp(outcomeCtx, jobLog, handler, row, job, err.Error())
	default:
		runAfter := w.now().UTC().Add(w.opts.Backoff(job.Attempt))
		jobLog.Warn("job attempt failed", "error", err, "run_after", runAfter)
		return w.record(ctx, row, sqlc.RecordClaimOutcomeParams{Status: "queued", RunAfter: runAfter, LastError: text(err.Error())})
	}
}

// handle runs the handler and turns a panic into an error, so one bad job
// cannot stop the worker.
func (w *Worker) handle(ctx context.Context, handler Handler, job Job) (err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			err = fmt.Errorf("job handler panicked: %v", recovered)
		}
	}()
	return handler.Handle(ctx, job)
}

// giveUp records that the job will not run again. After a handler ran, ctx
// is the outcome context, so GiveUp and the write survive a job timeout.
func (w *Worker) giveUp(ctx context.Context, jobLog *slog.Logger, handler Handler, row sqlc.Job, job Job, cause string) error {
	if err := handler.GiveUp(ctx, job, cause); err != nil {
		// Keep the job so that giving up is tried again; the next claim
		// goes straight here because its attempts are used up.
		runAfter := w.now().UTC().Add(w.opts.Backoff(job.Attempt))
		if recordErr := w.record(ctx, row, sqlc.RecordClaimOutcomeParams{Status: "queued", RunAfter: runAfter, LastError: text(cause)}); recordErr != nil {
			return errors.Join(fmt.Errorf("give up job: %w", err), recordErr)
		}
		return fmt.Errorf("give up job: %w", err)
	}
	jobLog.Error("job failed", "error", cause)
	return w.record(ctx, row, sqlc.RecordClaimOutcomeParams{Status: "failed", LastError: text(cause)})
}

// record keeps the outcome until a write confirms this claim is settled.
func (w *Worker) record(ctx context.Context, claim sqlc.Job, outcome sqlc.RecordClaimOutcomeParams) error {
	outcome.ID = claim.ID
	outcome.ClaimedAt = claim.UpdatedAt
	outcome.Now = w.now().UTC()
	w.pendingOutcome = &outcome
	// Give the first write its own deadline, even during shutdown.
	return w.flushOutcome(context.WithoutCancel(ctx))
}

func (w *Worker) flushOutcome(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, outcomeTimeout)
	defer cancel()
	if _, err := w.queries.RecordClaimOutcome(ctx, *w.pendingOutcome); err != nil {
		return fmt.Errorf("record job outcome: %w", err)
	}
	// Zero rows also settles the write: it already committed, or the claim
	// was recovered, replaced or deleted. The SQL guard covers each case.
	w.pendingOutcome = nil
	return nil
}

// text returns s, cut to the stored length, as a nullable column value.
func text(s string) *string {
	if len(s) > maxErrorLength {
		s = s[:maxErrorLength]
		// The cut may split a character, which Postgres would refuse.
		for !utf8.ValidString(s) {
			s = s[:len(s)-1]
		}
	}
	return &s
}

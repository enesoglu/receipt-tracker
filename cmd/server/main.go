// Command server starts the receipt tracker application.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"golang.org/x/oauth2"

	"github.com/enesoglu/receipt-tracker/internal/auth"
	"github.com/enesoglu/receipt-tracker/internal/backup"
	backupdrive "github.com/enesoglu/receipt-tracker/internal/backup/drive"
	backuplocal "github.com/enesoglu/receipt-tracker/internal/backup/local"
	"github.com/enesoglu/receipt-tracker/internal/chains"
	"github.com/enesoglu/receipt-tracker/internal/config"
	"github.com/enesoglu/receipt-tracker/internal/db"
	"github.com/enesoglu/receipt-tracker/internal/db/sqlc"
	"github.com/enesoglu/receipt-tracker/internal/extract"
	"github.com/enesoglu/receipt-tracker/internal/extract/azure"
	"github.com/enesoglu/receipt-tracker/internal/extract/fake"
	"github.com/enesoglu/receipt-tracker/internal/httpapi"
	"github.com/enesoglu/receipt-tracker/internal/ingest"
	"github.com/enesoglu/receipt-tracker/internal/jobs"
	"github.com/enesoglu/receipt-tracker/internal/mcpserver"
	"github.com/enesoglu/receipt-tracker/internal/oauthserver"
	"github.com/enesoglu/receipt-tracker/internal/products"
	"github.com/enesoglu/receipt-tracker/internal/receipts"
	"github.com/enesoglu/receipt-tracker/internal/reports"
	"github.com/enesoglu/receipt-tracker/internal/storage/backend"
	"github.com/enesoglu/receipt-tracker/internal/storage/drive"
	"github.com/enesoglu/receipt-tracker/internal/stores"
	"github.com/enesoglu/receipt-tracker/internal/suggestions"
	"github.com/enesoglu/receipt-tracker/internal/suggestions/llm"
	"github.com/enesoglu/receipt-tracker/internal/web"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("run server", "error", err)
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	cfg, err := config.New(ctx)
	if err != nil {
		return fmt.Errorf("load configuration: %w", err)
	}
	pool, err := db.Open(ctx, cfg.DatabaseURL.Reveal())
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool, logger); err != nil {
		return fmt.Errorf("migrate database: %w", err)
	}
	spa, err := web.New(ctx)
	if err != nil {
		return fmt.Errorf("load web application: %w", err)
	}
	var provider auth.IdentityProvider
	if cfg.Google.Configured() {
		provider = auth.NewOIDC(ctx, "https://accounts.google.com", "https://www.googleapis.com/oauth2/v3/certs", oauth2.Config{
			ClientID: cfg.Google.ClientID, ClientSecret: cfg.Google.ClientSecret.Reveal(), RedirectURL: cfg.BaseURL + "/auth/google/callback",
			//nolint:gosec // Google OAuth endpoint URLs are public configuration.
			Endpoint: oauth2.Endpoint{AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token"},
		}, time.Now)
	}
	users := auth.New(pool, cfg, provider, time.Now)
	sessions, stopSessions := auth.NewSessions(pool, cfg.Environment == config.EnvProd)
	defer stopSessions()
	oauth := oauthserver.New(pool, users, cfg.BaseURL, time.Now)
	oauthHandler, err := oauthserver.NewHandler(oauth, sessions, cfg.TrustedProxies, logger)
	if err != nil {
		return fmt.Errorf("initialize OAuth handler: %w", err)
	}
	driveStorage, err := drive.New(sqlc.New(pool), users, drive.Options{Config: cfg, Logger: logger, OAuth: oauth2.Config{
		ClientID: cfg.Google.ClientID, ClientSecret: cfg.Google.ClientSecret.Reveal(), RedirectURL: cfg.BaseURL + "/api/v1/storage/drive/callback",
		//nolint:gosec // Google OAuth endpoint URLs are public configuration.
		Endpoint: oauth2.Endpoint{AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token"},
	}}, time.Now)
	if err != nil {
		return fmt.Errorf("initialize Drive storage: %w", err)
	}
	var destination backup.Destination
	switch cfg.Backup.Destination {
	case config.BackupDrive:
		destination = backupdrive.New(driveStorage)
	case config.BackupLocal:
		local, err := backuplocal.New(ctx, cfg.Backup.LocalDir)
		if err != nil {
			return fmt.Errorf("open backup destination: %w", err)
		}
		defer func() {
			if err := local.Close(); err != nil {
				logger.Error("close backup destination", "error", err)
			}
		}()
		destination = local
	}
	var backups *backup.Service
	if destination != nil {
		backups = backup.New(destination, backup.NewPostgresLock(pool, logger), logger, time.Now, backup.Options{DatabaseURL: cfg.DatabaseURL.Reveal(), HeartbeatURL: cfg.Backup.HeartbeatURL.Reveal()})
	}
	storeService := stores.New(pool, time.Now)
	// One-off commands run beside the live server, so they return before
	// any job handler is registered or goroutine is started: a second
	// worker would requeue the server's running job and claim jobs itself.
	// The identity backfill needs the receipt service's parsers, so it is
	// dispatched after that construction, still before the worker starts.
	if len(os.Args) > 1 && os.Args[1] != "backfill-identity" {
		switch os.Args[1] {
		case "oauth":
			return oauth.CLI(ctx, os.Args[2:], os.Stdout)
		case "backup":
			return backup.CLI(ctx, os.Args[2:], backups, destination, backup.NewRestorer(destination, backup.NewPostgresTarget(), cfg.DatabaseURL.Reveal()), os.Stdout)
		case "backfill-stores":
			summary, err := storeService.Backfill(ctx, chains.All())
			if err != nil {
				return fmt.Errorf("backfill stores: %w", err)
			}
			logger.Info("stores backfill complete", "scanned", summary.Scanned, "moved", summary.Moved, "skipped", summary.Skipped)
			return nil
		}
		return driveStorage.Probe(ctx, os.Args[1:], os.Stdout)
	}
	images, err := backend.New(ctx, cfg.Storage, driveStorage)
	if err != nil {
		return fmt.Errorf("open image storage: %w", err)
	}
	defer func() {
		if err := images.Close(); err != nil {
			logger.Error("close image storage", "error", err)
		}
	}()
	worker := jobs.New(pool, logger, time.Now, jobs.Options{})
	usage := extract.NewUsage(pool, string(cfg.Extraction.Extractor), cfg.Extraction.MonthlyPages, time.Now)
	var extractor extract.Extractor = fake.New(usage)
	if cfg.Extraction.Extractor == config.ExtractorAzure {
		extractor, err = azure.New(azure.Options{
			Endpoint: cfg.Extraction.AzureEndpoint, Key: cfg.Extraction.AzureKey.Reveal(), Meter: usage, Logger: logger,
		})
		if err != nil {
			return fmt.Errorf("configure extraction: %w", err)
		}
	}
	receiptOptions := receipts.Options{Images: images, Parsers: map[string]receipts.ResultParser{extract.ProviderAzure: &azure.Client{}, extract.ProviderFake: fake.New(nil)}}
	receiptOptions.Logger = logger
	if cfg.LLM.Configured() {
		// The suggestion endpoint is optional: without it the feature is
		// off for everyone, no enroller is wired and no job runs.
		client, err := llm.New(llm.Options{Protocol: llm.Protocol(cfg.LLM.Protocol), BaseURL: cfg.LLM.BaseURL, Model: cfg.LLM.Model, APIKey: cfg.LLM.APIKey.Reveal(), Timeout: cfg.LLM.Timeout})
		if err != nil {
			return fmt.Errorf("configure llm suggestions: %w", err)
		}
		receiptOptions.Enroller = suggestions.NewSettingsEnroller(pool, logger)
		// Handlers are registered before the worker starts reading them.
		worker.Register(jobs.KindSuggestLines, suggestions.NewJob(pool, suggestions.NewSuggester(client), cfg.LLM.Model, cfg.LLM.Timeout, logger, time.Now))
	}
	receiptService := receipts.New(pool, time.Now, receiptOptions)
	if len(os.Args) > 1 && os.Args[1] == "backfill-identity" {
		summary, err := receiptService.BackfillIdentity(ctx)
		if err != nil {
			return fmt.Errorf("backfill identity: %w", err)
		}
		logger.Info("identity backfill complete", "scanned", summary.Scanned, "filled", summary.Filled, "skipped", summary.Skipped)
		return nil
	}
	// Handlers are registered before the worker starts reading them.
	worker.Register(jobs.KindExtractReceipt, extract.NewJob(pool, images, extractor, usage, receiptService, logger, time.Now))
	driveDone := make(chan struct{})
	go func() { defer close(driveDone); driveStorage.Run(ctx) }()
	backupDone := make(chan struct{})
	if backups == nil {
		logger.Warn("database backups disabled")
		close(backupDone)
	} else {
		go func() {
			defer close(backupDone)
			backups.Schedule(ctx, cfg.Backup.Schedule.Hour, cfg.Backup.Schedule.Minute)
		}()
	}
	workerDone := make(chan error, 1)
	go func() {
		err := worker.Run(ctx)
		if err != nil {
			// Without a worker nothing is extracted, so the server stops too.
			stop()
		}
		workerDone <- err
	}()
	uploads := ingest.New(pool, images, string(cfg.Storage.Backend), ingest.NewHEICConverter(logger), worker, logger, time.Now)
	productService := products.New(pool, time.Now)
	reportService := reports.New(pool)
	mcp := mcpserver.New(oauth, receiptService, productService, storeService, reportService, cfg.BaseURL, cfg.MCPBrowserOrigins, logger, mcpserver.Options{})
	serveErr := httpapi.New(cfg.ListenAddr, logger, spa, users, sessions, driveStorage, httpapi.Ingestion{Uploads: uploads, Usage: usage}, reportService, productService, storeService, oauthHandler, mcp, receiptService).Run(ctx)
	// The worker finishes its current job before the pool is closed.
	stop()
	workerErr := <-workerDone
	<-backupDone
	<-driveDone
	return errors.Join(serveErr, workerErr)
}

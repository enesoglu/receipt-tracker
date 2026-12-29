import { useQueryClient } from '@tanstack/react-query';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { queryKeys } from '../../api/query-keys';
import {
  usePipeline,
  type PipelineItem,
  type PipelinePage,
} from '../../api/pipeline';
import { useUsage } from '../../api/settings';
import type { UploadItem } from '../../api/upload-queue';
import type { BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatPercent } from '../../components/ui/format';
import { Progress } from '../../components/ui/Progress';
import { Spinner } from '../../components/ui/Spinner';
import { ReceiptThumbnail } from './ReceiptThumbnail';
import {
  formatByteSize,
  MAX_BATCH_FILES,
  UPLOAD_FILE_ACCEPT,
  validateUploadFile,
} from './upload-validation';
import { useUploadQueue, type UploadProgress } from './use-upload-queue';
import './upload-page.css';

const POLL_INTERVAL_MS = 2000;

// The scanner carries OpenCV.js, megabytes of engine: its chunk is
// fetched only when the overlay opens, never with the upload screen.
const ScannerOverlay = lazy(() =>
  import('../scanner/ScannerOverlay').then((module) => ({
    default: module.ScannerOverlay,
  })),
);

/** One row of the upload list: either a queued file or a rejected selection. */
interface UploadRow {
  key: string;
  fileName: string;
  sizeBytes: number | undefined;
  label: string;
  variant: BadgeVariant;
  detail: string | null;
  /** Upload percent while the file is being sent; null otherwise. */
  percent: number | null;
  receiptId: string | null;
  linkLabel: string | null;
}

/** A file rejected client-side; it never enters the durable queue. */
interface RejectedFile {
  localId: string;
  fileName: string;
  sizeBytes?: number;
  errorMessage: string;
}

function percentOf(progress: UploadProgress | undefined): number | null {
  if (!progress || progress.total <= 0) return null;
  return Math.min(100, Math.round((progress.uploaded / progress.total) * 100));
}

/** Merges one queued item with its server-side pipeline stage. */
function describeQueueItem(
  item: UploadItem,
  stages: ReadonlyMap<string, PipelineItem | null>,
  progress: ReadonlyMap<string, UploadProgress>,
): UploadRow {
  const base = {
    key: item.id,
    fileName: item.fileName,
    sizeBytes: item.sizeBytes,
  };
  if (item.state === 'uploading') {
    const sent = progress.get(item.id);
    const percent = percentOf(sent);
    return {
      ...base,
      label: 'Uploading',
      variant: 'accent',
      detail:
        sent && percent !== null
          ? `Uploading, ${formatPercent(percent)}`
          : 'Sending photo to the server...',
      percent,
      receiptId: null,
      linkLabel: null,
    };
  }
  if (item.state === 'pending') {
    return {
      ...base,
      label: 'Waiting',
      variant: 'neutral',
      detail: item.error ?? 'Waiting for its turn to upload.',
      percent: null,
      receiptId: null,
      linkLabel: null,
    };
  }
  if (item.state === 'needs_signin') {
    return {
      ...base,
      label: 'Sign in required',
      variant: 'warning',
      detail:
        item.error ??
        'Your session expired; sign in again to finish this upload.',
      percent: null,
      receiptId: null,
      linkLabel: null,
    };
  }
  if (item.state === 'failed') {
    return {
      ...base,
      label: 'Failed',
      variant: 'danger',
      detail: item.error ?? 'The photo could not be uploaded.',
      percent: null,
      receiptId: null,
      linkLabel: null,
    };
  }
  // Done: the file reached the server; show where its receipt stands.
  if (item.outcome === 'duplicate' && item.receiptId) {
    return {
      ...base,
      label: 'Open the first one',
      variant: 'neutral',
      detail: 'This receipt is already here',
      percent: null,
      receiptId: item.receiptId,
      linkLabel: 'View existing receipt',
    };
  }
  const stage = item.receiptId ? stages.get(item.receiptId) : undefined;
  if (!stage) {
    return {
      ...base,
      label: stage === null ? 'Deleted' : 'Uploaded',
      variant: 'neutral',
      detail: null,
      percent: null,
      receiptId: null,
      linkLabel: null,
    };
  }
  switch (stage.stage) {
    case 'queued':
      return {
        ...base,
        label: 'Queued',
        variant: 'neutral',
        detail: stage.queuePosition
          ? `Position ${stage.queuePosition} in the extraction queue.`
          : 'Waiting for extraction.',
        percent: null,
        receiptId: item.receiptId,
        linkLabel: null,
      };
    case 'extracting':
      return {
        ...base,
        label: 'Reading the receipt image',
        variant: 'accent',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        linkLabel: null,
      };
    case 'matching':
      return {
        ...base,
        label: 'Reading the items',
        variant: 'accent',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        linkLabel: null,
      };
    case 'waiting_quota':
      return {
        ...base,
        label: 'Waiting for quota',
        variant: 'warning',
        detail: 'Monthly extraction allowance reached; queued for next month.',
        percent: null,
        receiptId: item.receiptId,
        linkLabel: null,
      };
    case 'needs_review':
      return {
        ...base,
        label: 'Ready to check',
        variant: 'warning',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        linkLabel: 'View receipt',
      };
    case 'ready':
      return {
        ...base,
        label: 'Ready',
        variant: 'success',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        linkLabel: 'View receipt',
      };
    case 'failed':
      return {
        ...base,
        label: 'Failed',
        variant: 'danger',
        detail: stage.failureReason ?? 'Extraction failed.',
        percent: null,
        receiptId: item.receiptId,
        linkLabel: null,
      };
  }
}

/** Receipt photo upload screen: a durable queue with per-file progress and
 * server-derived pipeline stages, polled every 2 s while anything runs. */
export function UploadPage({
  firstReceipt = false,
}: {
  firstReceipt?: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevStagesActiveRef = useRef(false);

  const [isDragActive, setIsDragActive] = useState(false);
  const [batchLimitError, setBatchLimitError] = useState<string | null>(null);
  const [rejectedFiles, setRejectedFiles] = useState<RejectedFile[]>(
    () =>
      (location.state as { rejectedFiles?: RejectedFile[] } | null)
        ?.rejectedFiles ?? [],
  );
  const nextLocalSeqRef = useRef(rejectedFiles.length + 1);
  const [isSelecting, setIsSelecting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const selectingRef = useRef(false);

  const usageQuery = useUsage();
  const { items, progress, enqueue, enqueueScan, clearSettled } =
    useUploadQueue();

  const hasPendingUploads = items.some(
    (item) => item.state === 'pending' || item.state === 'uploading',
  );
  const isBusy = isSelecting || hasPendingUploads;

  // Receipts whose stage the screen follows: files the queue landed. The
  // pipeline endpoint accepts at most 100 ids, so older receipts fall out of
  // this window; sending more would fail the request outright.
  const trackedIds = useMemo(() => {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of items) {
      if (
        item.state === 'done' &&
        item.outcome !== 'duplicate' &&
        item.receiptId &&
        !seen.has(item.receiptId)
      ) {
        seen.add(item.receiptId);
        ids.push(item.receiptId);
      }
    }
    return ids.slice(-100);
  }, [items]);

  const hasUnsettledStages = useCallback(
    (page: PipelinePage | undefined) => {
      if (trackedIds.length === 0) return false;
      const byId = new Map(
        (page?.items ?? []).map((entry) => [entry.receiptId, entry]),
      );
      return trackedIds.some((id) => {
        const stage = byId.get(id)?.stage;
        // A receipt the response does not report cannot be assumed queued:
        // treating it as such keeps the poller running forever.
        if (stage === undefined) return false;
        return (
          stage === 'queued' || stage === 'extracting' || stage === 'matching'
        );
      });
    },
    [trackedIds],
  );

  const pipelineQuery = usePipeline(
    { ids: trackedIds },
    {
      enabled: trackedIds.length > 0,
      refetchInterval: (data, isError) => {
        if (isError) return false;
        return hasUnsettledStages(data) ? POLL_INTERVAL_MS : false;
      },
    },
  );

  const stageById = useMemo(() => {
    const map = new Map<string, PipelineItem | null>();
    if (pipelineQuery.data) {
      // Only a requested ID omitted from a response is known to be gone.
      for (const id of trackedIds) map.set(id, null);
      for (const entry of pipelineQuery.data.items) {
        map.set(entry.receiptId, entry);
      }
    }
    return map;
  }, [pipelineQuery.data, trackedIds]);

  const stagesActive = useMemo(
    () => !pipelineQuery.isError && hasUnsettledStages(pipelineQuery.data),
    [hasUnsettledStages, pipelineQuery.data, pipelineQuery.isError],
  );

  // When the last tracked receipt settles, the usage counter and the
  // review list may have changed behind the caches.
  useEffect(() => {
    if (prevStagesActiveRef.current && !stagesActive) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.settings.usage,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.reviewFlags.all,
      });
    }
    prevStagesActiveRef.current = stagesActive;
  }, [stagesActive, queryClient]);

  function handleSelectedFiles(fileList: FileList | null) {
    if (selectingRef.current || hasPendingUploads) return;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    if (files.length > MAX_BATCH_FILES) {
      setBatchLimitError(
        `You can upload at most ${MAX_BATCH_FILES} files in one selection (${files.length} chosen).`,
      );
      return;
    }

    setBatchLimitError(null);

    const rejected: RejectedFile[] = [];
    const valid: File[] = [];
    for (const file of files) {
      const errorMessage = validateUploadFile(file);
      if (errorMessage) {
        rejected.push({
          localId: `rejected-${nextLocalSeqRef.current++}`,
          fileName: file.name,
          sizeBytes: file.size,
          errorMessage,
        });
      } else {
        valid.push(file);
      }
    }
    if (rejected.length > 0) {
      setRejectedFiles((current) => [...rejected, ...current]);
    }
    if (valid.length > 0) {
      selectingRef.current = true;
      setIsSelecting(true);
      void enqueue(valid).finally(() => {
        selectingRef.current = false;
        setIsSelecting(false);
      });
      if (firstReceipt) {
        void navigate('/upload', {
          state: { rejectedFiles: [...rejected, ...rejectedFiles] },
        });
      }
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    handleSelectedFiles(event.target.files);
    event.target.value = '';
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isDragActive) setIsDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragActive(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragActive(false);
    handleSelectedFiles(event.dataTransfer.files);
  }

  function handleClearSettled() {
    setRejectedFiles([]);
    void clearSettled();
  }

  function renderUsage() {
    if (usageQuery.isPending) {
      return (
        <Spinner size="sm" showLabel label="Loading extraction usage..." />
      );
    }

    if (usageQuery.isError) {
      return (
        <ErrorState
          title="Could not load extraction usage"
          message={getErrorMessage(usageQuery.error)}
          onRetry={() => {
            void usageQuery.refetch();
          }}
        />
      );
    }

    const usage = usageQuery.data;
    const pagesLeft = Math.max(0, usage.pagesLimit - usage.pagesUsed);
    return (
      <div className="text-small text-quiet">
        <p>
          {pagesLeft} {pagesLeft === 1 ? 'page' : 'pages'} left this month
        </p>
        <p>
          {usage.pagesUsed} of {usage.pagesLimit} pages used this month
        </p>
        <p>{usage.provider === 'fake' ? 'Fake extractor' : 'Azure OCR'}</p>
        {pagesLeft === 0 ? (
          <p>Quota reached. New uploads wait until next month.</p>
        ) : null}
      </div>
    );
  }

  const rejectedRows: UploadRow[] = rejectedFiles.map((entry) => ({
    key: entry.localId,
    fileName: entry.fileName,
    sizeBytes: entry.sizeBytes,
    label: 'Failed',
    variant: 'danger',
    detail: entry.errorMessage,
    percent: null,
    receiptId: null,
    linkLabel: null,
  }));

  const queueRows = items.map((item) =>
    describeQueueItem(item, stageById, progress),
  );
  const rows = [...rejectedRows, ...queueRows];
  const needsSignin = items.some((item) => item.state === 'needs_signin');
  const readingIndex = items.findIndex((item) => {
    const stage = item.receiptId
      ? stageById.get(item.receiptId)?.stage
      : undefined;
    return stage === 'extracting' || stage === 'matching';
  });
  const showFirstReceipt = firstReceipt && rows.length === 0;
  const canClear =
    rejectedRows.length > 0 ||
    items.some((item) => item.state === 'done' || item.state === 'failed');

  return (
    <div
      className={`upload-page flex flex-col ${firstReceipt ? 'upload-page-from-list' : 'upload-page-standalone'} ${showFirstReceipt ? 'upload-page-first' : ''}`}
    >
      {!firstReceipt ? (
        <Link
          to="/receipts"
          className="flex min-h-11 w-fit items-center gap-2 lg:hidden"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 18 18"
            className="size-4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m11 2-7 7 7 7" />
          </svg>
          Receipts
        </Link>
      ) : null}
      <header>
        {showFirstReceipt ? (
          <div
            aria-hidden="true"
            className="receipt-mark mb-7 h-55 w-44 bg-line"
          />
        ) : null}
        <h1 className="upload-heading font-extrabold tracking-headline">
          {showFirstReceipt ? (
            'Add your first receipt'
          ) : readingIndex < 0 ? (
            'Add receipts'
          ) : (
            <>
              <span className="hidden lg:inline">Add receipts</span>
              <span className="lg:hidden">
                {`Reading ${readingIndex + 1} of ${items.length}`}
              </span>
            </>
          )}
        </h1>
        {showFirstReceipt ? (
          <p className="mt-5 max-w-80 text-nav text-quiet">
            Take a photo. The store, items and total are read for you.
          </p>
        ) : rows.length > 0 ? (
          <p className="mt-2 text-quiet lg:hidden">
            You can close this page. It continues by itself.
          </p>
        ) : null}
      </header>

      <div className="upload-usage">{renderUsage()}</div>

      <div
        role="region"
        aria-label="Receipt photo drop area"
        aria-disabled={isBusy}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`upload-drop lg:rounded-dialog lg:border-2 lg:border-dashed ${isDragActive ? 'lg:border-accent' : 'lg:border-edge'}`}
      >
        {!showFirstReceipt ? (
          <>
            <h2 className="hidden text-title font-extrabold tracking-headline lg:block">
              Drop photos here
            </h2>
            <p className="text-quiet lg:mt-1">
              JPEG, PNG or HEIC, up to 15 MB each, {MAX_BATCH_FILES} at a time
            </p>
          </>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={UPLOAD_FILE_ACCEPT}
          aria-label="Choose receipt photos"
          tabIndex={-1}
          className="sr-only"
          disabled={isBusy}
          onChange={handleInputChange}
        />
        <div className="upload-actions">
          <Button
            variant="secondary"
            className="h-15 lg:h-13 lg:w-47.5 lg:border-transparent lg:bg-accent lg:font-bold lg:text-on-accent lg:focus-visible:outline-on-accent lg:focus-visible:outline-offset-0"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            Choose photos
          </Button>
          <Button
            className="h-15 lg:h-13 lg:w-37.5 lg:border-ink lg:bg-paper lg:font-semibold lg:text-ink lg:focus-visible:outline-ink lg:focus-visible:outline-offset-2"
            disabled={isBusy}
            onClick={() => setScannerOpen(true)}
          >
            Use camera
          </Button>
        </div>
      </div>
      <p className="text-small text-quiet lg:mt-3">
        Photos are stored on this device before sending, so an interrupted
        upload continues where it left off.
      </p>

      {batchLimitError ? (
        <ErrorState title="Selection size limit" message={batchLimitError} />
      ) : null}

      {needsSignin ? (
        <ErrorState
          title="Sign in required"
          message="Your session expired. Sign in again and the queued photos are sent."
        />
      ) : null}

      {pipelineQuery.isError ? (
        <ErrorState
          title="Could not refresh extraction progress"
          message={getErrorMessage(pipelineQuery.error)}
          onRetry={() => {
            void pipelineQuery.refetch();
          }}
        />
      ) : null}

      {rows.length > 0 ? (
        <section aria-label="Upload status" className="upload-queue">
          <h2 className="sr-only lg:not-sr-only lg:text-heading lg:font-bold">
            {rows.length} {rows.length === 1 ? 'photo' : 'photos'}
          </h2>
          <p className="mb-6 hidden text-quiet lg:block">
            You can close this page. Uploads continue when you come back.
          </p>
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((row) => {
              const content = (
                <>
                  <ReceiptThumbnail />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <p className="min-w-0 wrap-break-word font-bold lg:text-nav lg:font-semibold">
                        {row.fileName}
                      </p>
                      {row.sizeBytes !== undefined ? (
                        <span className="text-small text-quiet tabular-nums">
                          {formatByteSize(row.sizeBytes)}
                        </span>
                      ) : null}
                    </div>
                    {row.detail ? (
                      <p
                        className={`text-small ${row.variant === 'danger' ? 'text-error' : 'text-quiet'}`}
                      >
                        {row.linkLabel === 'View existing receipt' ? (
                          <>
                            <span className="lg:hidden">
                              Already here, open the first one
                            </span>
                            <span className="hidden lg:inline">
                              {row.detail}
                            </span>
                          </>
                        ) : (
                          row.detail
                        )}
                      </p>
                    ) : null}
                  </div>
                  <div
                    className={`upload-row-status ${row.variant === 'danger' ? 'text-error' : ''}`}
                  >
                    {row.percent !== null ? (
                      <Progress
                        label={`Upload progress for ${row.fileName}`}
                        value={row.percent}
                      />
                    ) : (
                      <span
                        className={`items-center gap-3 ${row.linkLabel === 'View existing receipt' ? 'hidden font-semibold lg:inline-flex' : 'inline-flex'}`}
                      >
                        {row.variant === 'accent' ? (
                          <span
                            aria-hidden="true"
                            className="size-3 shrink-0 rounded-full bg-accent-text"
                          />
                        ) : row.linkLabel === 'View receipt' ? (
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 16 16"
                            className="size-4"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                          >
                            <path d="m2 8 4 4 8-9" />
                          </svg>
                        ) : null}
                        {row.label}
                      </span>
                    )}
                  </div>
                  {row.linkLabel ? (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="hidden size-4 justify-self-end text-quiet lg:block"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                    >
                      <path d="m6 2 6 6-6 6" />
                    </svg>
                  ) : null}
                </>
              );
              return (
                <li key={row.key}>
                  {row.receiptId && row.linkLabel ? (
                    <Link
                      to={`/receipts/${row.receiptId}`}
                      aria-label={`${row.linkLabel}: ${row.fileName}`}
                      className="upload-row hover:text-quiet focus-visible:outline-offset-0"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div className="upload-row">{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : !showFirstReceipt ? (
        <p className="upload-queue text-quiet">No files uploaded yet</p>
      ) : null}

      {canClear ? (
        <footer className="upload-usage">
          <Button variant="ghost" size="sm" onClick={handleClearSettled}>
            Clear list
          </Button>
        </footer>
      ) : null}

      {scannerOpen ? (
        <Suspense
          fallback={
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Loading the scanner"
              className="fixed inset-0 z-50 flex items-center justify-center bg-canvas p-4"
            >
              <Spinner showLabel label="Loading the scanner" />
            </div>
          }
        >
          <ScannerOverlay
            onClose={() => setScannerOpen(false)}
            onEnqueuePhoto={(photo) => {
              void enqueue([photo]);
              if (firstReceipt)
                void navigate('/upload', { state: { rejectedFiles } });
            }}
            onEnqueueScan={(photo, scan) => {
              void enqueueScan(photo, scan);
              if (firstReceipt)
                void navigate('/upload', { state: { rejectedFiles } });
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

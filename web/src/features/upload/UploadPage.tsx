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
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { getErrorMessage } from '../../api/errors';
import { queryKeys } from '../../api/query-keys';
import {
  usePipeline,
  type PipelineItem,
  type PipelinePage,
} from '../../api/pipeline';
import { useUsage } from '../../api/settings';
import { uploadMessages } from '../../api/upload-messages';
import type { UploadItem } from '../../api/upload-queue';
import type { BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatPercent } from '../../components/ui/format';
import { Progress } from '../../components/ui/Progress';
import { Spinner } from '../../components/ui/Spinner';
import { i18n } from '../../i18n/i18n';
import { ReceiptThumbnail } from './ReceiptThumbnail';
import {
  formatByteSize,
  MAX_BATCH_FILES,
  UPLOAD_FILE_ACCEPT,
  validateUploadFile,
  type UploadProblem,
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
  /** Which receipt the row opens, when there is one to open. */
  link: 'receipt' | 'existing' | null;
}

/** A file rejected client-side; it never enters the durable queue. */
interface RejectedFile {
  localId: string;
  fileName: string;
  sizeBytes?: number;
  problem: UploadProblem | 'general';
}

function readRejectedFiles(state: unknown): RejectedFile[] {
  if (
    !state ||
    typeof state !== 'object' ||
    !('rejectedFiles' in state) ||
    !Array.isArray(state.rejectedFiles)
  ) {
    return [];
  }

  return state.rejectedFiles.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const { localId, fileName, sizeBytes, problem } = entry as Record<
      string,
      unknown
    >;
    if (typeof localId !== 'string' || typeof fileName !== 'string') return [];

    return [
      {
        localId,
        fileName,
        sizeBytes:
          typeof sizeBytes === 'number' &&
          Number.isFinite(sizeBytes) &&
          sizeBytes >= 0
            ? sizeBytes
            : undefined,
        problem:
          problem === 'type' || problem === 'empty' || problem === 'tooLarge'
            ? problem
            : 'general',
      },
    ];
  });
}

/** Translates the reasons the queue writes itself; the server's own words stay. */
function describeError(error: string): string {
  const keys = Object.keys(uploadMessages) as (keyof typeof uploadMessages)[];
  const known = keys.find((key) => uploadMessages[key] === error);
  return known ? i18n.t(`upload.errors.${known}`) : error;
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
      label: i18n.t('upload.row.uploading'),
      variant: 'accent',
      detail:
        sent && percent !== null
          ? i18n.t('upload.row.uploadingPercent', {
              percent: formatPercent(percent),
            })
          : i18n.t('upload.row.sending'),
      percent,
      receiptId: null,
      link: null,
    };
  }
  if (item.state === 'pending') {
    return {
      ...base,
      label: i18n.t('upload.row.waiting'),
      variant: 'neutral',
      detail: item.error
        ? describeError(item.error)
        : i18n.t('upload.row.waitingTurn'),
      percent: null,
      receiptId: null,
      link: null,
    };
  }
  if (item.state === 'needs_signin') {
    return {
      ...base,
      label: i18n.t('upload.signIn'),
      variant: 'warning',
      detail: item.error
        ? describeError(item.error)
        : i18n.t('upload.row.signInAgain'),
      percent: null,
      receiptId: null,
      link: null,
    };
  }
  if (item.state === 'failed') {
    return {
      ...base,
      label: i18n.t('upload.row.failed'),
      variant: 'danger',
      detail: describeError(item.error ?? uploadMessages.notUploaded),
      percent: null,
      receiptId: null,
      link: null,
    };
  }
  // Done: the file reached the server; show where its receipt stands.
  if (item.outcome === 'duplicate' && item.receiptId) {
    return {
      ...base,
      label: i18n.t('upload.row.openFirst'),
      variant: 'neutral',
      detail: i18n.t('upload.row.duplicate'),
      percent: null,
      receiptId: item.receiptId,
      link: 'existing',
    };
  }
  const stage = item.receiptId ? stages.get(item.receiptId) : undefined;
  if (!stage) {
    return {
      ...base,
      label:
        stage === null
          ? i18n.t('upload.row.deleted')
          : i18n.t('upload.row.uploaded'),
      variant: 'neutral',
      detail: null,
      percent: null,
      receiptId: null,
      link: null,
    };
  }
  switch (stage.stage) {
    case 'queued':
      return {
        ...base,
        label: i18n.t('upload.row.queued'),
        variant: 'neutral',
        detail: stage.queuePosition
          ? i18n.t('upload.row.queuePosition', {
              position: stage.queuePosition,
            })
          : i18n.t('upload.row.waitingExtraction'),
        percent: null,
        receiptId: item.receiptId,
        link: null,
      };
    case 'extracting':
      return {
        ...base,
        label: i18n.t('upload.row.extracting'),
        variant: 'accent',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        link: null,
      };
    case 'matching':
      return {
        ...base,
        label: i18n.t('upload.row.matching'),
        variant: 'accent',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        link: null,
      };
    case 'waiting_quota':
      return {
        ...base,
        label: i18n.t('upload.row.waitingQuota'),
        variant: 'warning',
        detail: i18n.t('upload.row.quotaReached'),
        percent: null,
        receiptId: item.receiptId,
        link: null,
      };
    case 'needs_review':
      return {
        ...base,
        label: i18n.t('upload.row.toCheck'),
        variant: 'warning',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        link: 'receipt',
      };
    case 'ready':
      return {
        ...base,
        label: i18n.t('upload.row.ready'),
        variant: 'success',
        detail: null,
        percent: null,
        receiptId: item.receiptId,
        link: 'receipt',
      };
    case 'failed':
      return {
        ...base,
        label: i18n.t('upload.row.failed'),
        variant: 'danger',
        detail: stage.failureReason ?? i18n.t('upload.row.extractionFailed'),
        percent: null,
        receiptId: item.receiptId,
        link: null,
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
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevStagesActiveRef = useRef(false);

  const [isDragActive, setIsDragActive] = useState(false);
  const [batchLimitError, setBatchLimitError] = useState<string | null>(null);
  const [rejectedFiles, setRejectedFiles] = useState<RejectedFile[]>(() =>
    readRejectedFiles(location.state),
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
        t('upload.tooManyFiles', {
          max: MAX_BATCH_FILES,
          chosen: files.length,
        }),
      );
      return;
    }

    setBatchLimitError(null);

    const rejected: RejectedFile[] = [];
    const valid: File[] = [];
    for (const file of files) {
      const problem = validateUploadFile(file);
      if (problem) {
        rejected.push({
          localId: `rejected-${nextLocalSeqRef.current++}`,
          fileName: file.name,
          sizeBytes: file.size,
          problem,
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
      return <Spinner size="sm" showLabel label={t('upload.usage.loading')} />;
    }

    if (usageQuery.isError) {
      return (
        <ErrorState
          title={t('upload.usage.failed')}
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
        <p>{t('upload.usage.left', { count: pagesLeft })}</p>
        <p>
          {t('upload.usage.used', {
            used: usage.pagesUsed,
            limit: usage.pagesLimit,
          })}
        </p>
        <p>
          {usage.provider === 'fake'
            ? t('upload.usage.fake')
            : t('upload.usage.azure')}
        </p>
        {pagesLeft === 0 ? <p>{t('upload.usage.reached')}</p> : null}
      </div>
    );
  }

  const rejectedRows: UploadRow[] = rejectedFiles.map((entry) => ({
    key: entry.localId,
    fileName: entry.fileName,
    sizeBytes: entry.sizeBytes,
    label: i18n.t('upload.row.failed'),
    variant: 'danger',
    detail: t(`upload.rejected.${entry.problem}`),
    percent: null,
    receiptId: null,
    link: null,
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
          {t('receipts.title')}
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
            t('upload.firstTitle')
          ) : readingIndex < 0 ? (
            t('upload.title')
          ) : (
            <>
              <span className="hidden lg:inline">{t('upload.title')}</span>
              <span className="lg:hidden">
                {t('upload.reading', {
                  index: readingIndex + 1,
                  total: items.length,
                })}
              </span>
            </>
          )}
        </h1>
        {showFirstReceipt ? (
          <p className="mt-5 max-w-80 text-nav text-quiet">
            {t('upload.firstDescription')}
          </p>
        ) : rows.length > 0 ? (
          <p className="mt-2 text-quiet lg:hidden">{t('upload.closeShort')}</p>
        ) : null}
      </header>

      <div className="upload-usage">{renderUsage()}</div>

      <div
        role="region"
        aria-label={t('upload.drop.label')}
        aria-disabled={isBusy}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`upload-drop lg:rounded-dialog lg:border-2 lg:border-dashed ${isDragActive ? 'lg:border-accent' : 'lg:border-edge'}`}
      >
        {!showFirstReceipt ? (
          <>
            <h2 className="hidden text-title font-extrabold tracking-headline lg:block">
              {t('upload.drop.title')}
            </h2>
            <p className="text-quiet lg:mt-1">
              {t('upload.drop.limits', { max: MAX_BATCH_FILES })}
            </p>
          </>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={UPLOAD_FILE_ACCEPT}
          aria-label={t('upload.drop.input')}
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
            {t('upload.drop.choose')}
          </Button>
          <Button
            className="h-15 lg:h-13 lg:w-37.5 lg:border-ink lg:bg-paper lg:font-semibold lg:text-ink lg:focus-visible:outline-ink lg:focus-visible:outline-offset-2"
            disabled={isBusy}
            onClick={() => setScannerOpen(true)}
          >
            {t('upload.drop.camera')}
          </Button>
        </div>
      </div>
      <p className="text-small text-quiet lg:mt-3">{t('upload.drop.note')}</p>

      {batchLimitError ? (
        <ErrorState
          title={t('upload.selectionLimit')}
          message={batchLimitError}
        />
      ) : null}

      {needsSignin ? (
        <ErrorState
          title={t('upload.signIn')}
          message={t('upload.signInDescription')}
        />
      ) : null}

      {pipelineQuery.isError ? (
        <ErrorState
          title={t('upload.progressFailed')}
          message={getErrorMessage(pipelineQuery.error)}
          onRetry={() => {
            void pipelineQuery.refetch();
          }}
        />
      ) : null}

      {rows.length > 0 ? (
        <section aria-label={t('upload.status')} className="upload-queue">
          <h2 className="sr-only lg:not-sr-only lg:text-heading lg:font-bold">
            {t('upload.photos', { count: rows.length })}
          </h2>
          <p className="mb-6 hidden text-quiet lg:block">{t('upload.close')}</p>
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
                        {row.link === 'existing' ? (
                          <>
                            <span className="lg:hidden">
                              {t('upload.row.duplicateShort')}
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
                        label={t('upload.row.progress', { name: row.fileName })}
                        value={row.percent}
                      />
                    ) : (
                      <span
                        className={`items-center gap-3 ${row.link === 'existing' ? 'hidden font-semibold lg:inline-flex' : 'inline-flex'}`}
                      >
                        {row.variant === 'accent' ? (
                          <span
                            aria-hidden="true"
                            className="size-3 shrink-0 rounded-full bg-accent-text"
                          />
                        ) : row.link === 'receipt' ? (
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
                  {row.link ? (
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
                  {row.receiptId && row.link ? (
                    <Link
                      to={`/receipts/${row.receiptId}`}
                      aria-label={t(
                        row.link === 'existing'
                          ? 'upload.row.viewExisting'
                          : 'upload.row.view',
                        { name: row.fileName },
                      )}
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
        <p className="upload-queue text-quiet">{t('upload.none')}</p>
      ) : null}

      {canClear ? (
        <footer className="upload-usage">
          <Button variant="ghost" size="sm" onClick={handleClearSettled}>
            {t('upload.clear')}
          </Button>
        </footer>
      ) : null}

      {scannerOpen ? (
        <Suspense
          fallback={
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('upload.loadingScanner')}
              className="fixed inset-0 z-50 flex items-center justify-center bg-canvas p-4"
            >
              <Spinner showLabel label={t('upload.loadingScanner')} />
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

import { ApiError } from './client';
import type { components } from './schema.gen';
import { uploadMessages } from './upload-messages';

export type UploadResponse = components['schemas']['UploadResponse'];
export type UploadResult = components['schemas']['UploadResult'];

/*
 * One file per request: each photo is sent on its own so progress and
 * failure are per file. An upload may also carry the untouched photo a
 * file was made from, as one `original` part — the contract allows it
 * beside exactly one file. The senders below stay typed against the
 * same contract operation (same path, same `files` field, same response
 * schema) and live in `api/` so no component builds a request itself.
 */

/** The upload operation of the contract, with the versioned base path. */
const uploadUrl = '/api/v1/receipts';

/** What one uploaded file reports back: one entry of an UploadResponse. */
export interface UploadFileOutcome {
  outcome: components['schemas']['UploadOutcome'];
  receiptId: string | null;
  error: components['schemas']['UploadError'] | null;
}

/** Options for the single-file upload senders. */
export interface UploadFileOptions {
  /**
   * The account this file was queued for. Sent as the expected-owner
   * header, which the server compares with the signed-in user: an upload
   * that lands on another account's session is refused instead of
   * saved into it. Absent makes no claim about the owner.
   */
  ownerId?: string;
  /**
   * The untouched photo the file was made from, sent as the `original`
   * part beside it. The contract allows it in a request whose only
   * `files` part is the file being sent.
   */
  original?: File;
  /** Called with the bytes sent so far and the total bytes of this file. */
  onProgress?: (uploaded: number, total: number) => void;
  /** Aborts the upload; the promise rejects with an ApiError. */
  signal?: AbortSignal;
}

/** Reads the one result the server owes for one uploaded file. */
function singleResult(body: unknown): UploadFileOutcome {
  const results = (body as UploadResponse | null)?.results;
  const result = results?.[0];
  if (!result) {
    throw new ApiError({
      type: 'about:blank',
      title: uploadMessages.noResult,
      status: 0,
    });
  }
  return {
    outcome: result.outcome,
    receiptId: result.receiptId ?? null,
    error: result.error ?? null,
  };
}

/** Turns a non-2xx response body into the one error shape the app handles. */
function uploadProblem(status: number, body: unknown): ApiError {
  const candidate = body as Partial<components['schemas']['Problem']> | null;
  if (
    candidate &&
    typeof candidate.status === 'number' &&
    typeof candidate.title === 'string' &&
    typeof candidate.type === 'string'
  ) {
    return new ApiError(candidate as components['schemas']['Problem']);
  }
  return new ApiError({
    type: 'about:blank',
    title: status > 0 ? uploadMessages.failed : uploadMessages.unreachable,
    status,
  });
}

/**
 * Uploads one file with XMLHttpRequest — the only browser API whose upload
 * events report real progress. This is the one deliberate request outside
 * the generated client: it stays typed (same path, same `files` field,
 * same `UploadResponse` schema) and lives here in `api/` so no component
 * ever builds a request itself.
 */
export function uploadReceiptFile(
  file: File,
  options: UploadFileOptions = {},
): Promise<UploadFileOutcome> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('files', file);
    if (options.original) {
      form.append('original', options.original);
    }

    const request = new XMLHttpRequest();
    request.open('POST', uploadUrl);
    if (options.ownerId) {
      request.setRequestHeader('X-Expected-Owner', options.ownerId);
    }
    request.responseType = 'json';
    request.upload.onprogress = (event) => {
      options.onProgress?.(event.loaded, event.total || file.size);
    };
    request.onload = () => {
      const body = request.responseType === 'json' ? request.response : null;
      if (request.status >= 200 && request.status < 300) {
        try {
          resolve(singleResult(body));
        } catch (error) {
          reject(error);
        }
        return;
      }
      reject(uploadProblem(request.status, body));
    };
    request.onerror = () => reject(uploadProblem(0, null));
    request.onabort = () =>
      reject(
        new ApiError({
          type: 'about:blank',
          title: uploadMessages.canceled,
          status: 0,
        }),
      );
    const signal = options.signal;
    if (signal) {
      if (signal.aborted) {
        request.abort();
      } else {
        signal.addEventListener('abort', () => request.abort(), {
          once: true,
        });
      }
    }
    request.send(form);
  });
}

/**
 * Uploads one file with fetch, for the service worker, which has no
 * XMLHttpRequest and no generated-client runtime. Same path, same field
 * and the same response parsing as the XHR sender; the credentials option
 * is spelled out because the worker's requests carry the session cookie.
 */
export async function uploadReceiptFileWithFetch(
  file: File,
  options: UploadFileOptions = {},
): Promise<UploadFileOutcome> {
  const form = new FormData();
  form.append('files', file);
  if (options.original) {
    form.append('original', options.original);
  }
  // The fetch ban exists to keep components on the generated client; this
  // api-layer sender is the deliberate exception the worker needs.
  // eslint-disable-next-line no-restricted-globals
  const response = await fetch(uploadUrl, {
    method: 'POST',
    body: form,
    credentials: 'same-origin',
    headers: options.ownerId
      ? { 'X-Expected-Owner': options.ownerId }
      : undefined,
    signal: options.signal,
  }).catch((error: unknown) => {
    // A connection failure rejects with the browser's own English words.
    throw error instanceof TypeError ? uploadProblem(0, null) : error;
  });
  const body: unknown = await response.json().catch(() => null as unknown);
  if (!response.ok) {
    throw uploadProblem(response.status, body);
  }
  return singleResult(body);
}

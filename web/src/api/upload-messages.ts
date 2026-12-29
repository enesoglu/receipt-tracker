/**
 * Why an upload stopped, when the server did not say. The queue stores these
 * as text, and the service worker writes them without knowing the page's
 * language, so they stay English here and the upload screen translates them.
 */
export const uploadMessages = {
  failed: 'The upload failed.',
  unreachable: 'The server could not be reached.',
  canceled: 'The upload was canceled.',
  noResult: 'The upload response named no result for this file.',
  notUploaded: 'The photo could not be uploaded.',
  rejected: 'The file was rejected by the server.',
  deviceFull:
    'This device is out of storage: the photo will upload now but will not survive a reload.',
} as const;

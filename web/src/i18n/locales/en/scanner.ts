/** Texts of the receipt scanner. */
export const scanner = {
  title: 'Scan a receipt',
  opening: 'Opening the scanner',
  loadingEngine: 'Loading the scanning engine…',
  cameraTitle: 'Camera unavailable',
  cameraDescription:
    "The camera could not be opened. Check the browser's camera permission, or upload the plain photo instead.",
  engineTitle: 'Scanner engine unavailable',
  engineDescription:
    'The scanning engine could not be loaded. Upload the plain photo instead.',
  aim: 'Hold the receipt flat and fill the frame. The outline marks the detected paper.',
  captureFailed: 'Capture failed',
  captureFailedDescription: 'The photo could not be captured. Try again.',
  capture: 'Capture',
  handles: 'Captured photo with corner handles',
  corners: {
    topLeft: 'Top left corner',
    topRight: 'Top right corner',
    bottomRight: 'Bottom right corner',
    bottomLeft: 'Bottom left corner',
  },
  drag: "Drag the handles onto the receipt's corners.",
  scanFailed: 'Scan failed',
  scanFailedDescription:
    'The scan could not be created. Adjust the corners and retry.',
  autoCorners: 'Auto corners',
  wholePhoto: 'Use whole photo',
  retake: 'Retake',
  confirm: 'Confirm',
  check: 'Check the scan before uploading',
  blurry: 'The scan may be blurry.',
  dark: 'The scan may be too dark.',
  uploadAnyway: 'Upload anyway',
} as const;

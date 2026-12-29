import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { scanFileName } from '../../api/upload-queue';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { ErrorState } from '../../components/ui/ErrorState';
import { Spinner } from '../../components/ui/Spinner';
import { browserScanAnalyzer, type ScanAnalyzer } from './analyze';
import { defaultQuad, scanDimensions, type Quad } from './corners';
import { deviceCamera, type CameraSource, type PhotoCapture } from './camera';
import { encodeJpeg, SCAN_JPEG_QUALITY } from './encode';
import { detectQuad, loadScanEngine, type ScanEngine } from './engine';
import { LIVE_SAMPLE_INTERVAL_MS, sampleGuideQuad } from './guide';
import type { ScanWarnings } from './quality';

/** One screen's phases: opening, aiming, adjusting, the quality
 * warning, and the two ways opening can fail. */
type Phase =
  | 'loading'
  | 'live'
  | 'adjust'
  | 'warn'
  | 'camera-denied'
  | 'engine-unavailable';

/** The names of the handles, in the quad's canonical corner order. */
const CORNERS = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const;

export interface ScannerOverlayProps {
  /** Abandons the scan and returns to the upload screen. */
  onClose: () => void;
  /** Uploads the plain photo, without a scan. */
  onEnqueuePhoto: (photo: File) => void;
  /** Uploads the warped scan together with the photo it was made
   * from. */
  onEnqueueScan: (photo: File, scan: File) => void;
  /** Where the camera comes from: the default opens the device
   * camera; tests pass a fake. */
  openCamera?: (video: HTMLVideoElement) => CameraSource;
  /** How the engine loads: the default loads both scripts lazily;
   * tests pass a fake. */
  loadEngine?: () => Promise<ScanEngine>;
  /** How the scan's quality is judged: the default reads the
   * browser's pixels; tests pass a fake. */
  analyzeScan?: ScanAnalyzer;
}

/** Draws one value onto a bounded range. */
function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/**
 * The scanner's full-screen overlay: the camera's live view with a
 * silent paper guide, then the captured photo with four draggable
 * corner handles, then the warped scan on its way to the queue —
 * always alongside the untouched photo it was made from. A blurred
 * or dark scan is shown first, with Retake and Upload anyway: the
 * warning advises, it never blocks.
 */
export function ScannerOverlay({
  onClose,
  onEnqueuePhoto,
  onEnqueueScan,
  openCamera = deviceCamera,
  loadEngine = loadScanEngine,
  analyzeScan = browserScanAnalyzer,
}: ScannerOverlayProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const warnMountRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<CameraSource | null>(null);
  const engineRef = useRef<ScanEngine | null>(null);
  const dragRef = useRef<{ corner: number; rect: DOMRect } | null>(null);

  const [phase, setPhase] = useState<Phase>('loading');
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [guide, setGuide] = useState<Quad | null>(null);
  const [photo, setPhoto] = useState<PhotoCapture | null>(null);
  const [corners, setCorners] = useState<Quad | null>(null);
  const [warned, setWarned] = useState<{
    canvas: HTMLCanvasElement;
    warnings: ScanWarnings;
  } | null>(null);
  const [failure, setFailure] = useState<'capture' | 'scan' | null>(null);
  const [working, setWorking] = useState(false);

  // The camera opens once per overlay: the stream keeps running under
  // the adjust view, so Retake is instant and close-on-unmount is the
  // only teardown.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const camera = openCamera(video);
    cameraRef.current = camera;
    let cancelled = false;
    const cameraOpen = camera.open();
    const engineLoad = loadEngine();
    void (async () => {
      let cameraFailed = false;
      try {
        await cameraOpen;
        if (!cancelled) {
          setFrame({
            width: video.videoWidth,
            height: video.videoHeight,
          });
        }
      } catch {
        cameraFailed = true;
        if (!cancelled) {
          camera.close();
          setPhase('camera-denied');
        }
      }
      try {
        const engine = await engineLoad;
        if (!cancelled && !cameraFailed) {
          engineRef.current = engine;
          setPhase('live');
        }
      } catch {
        // Both may fail: the camera's message stays, since without a
        // camera no scan can happen either way.
        if (!cancelled && !cameraFailed) {
          camera.close();
          setPhase('engine-unavailable');
        }
      }
    })();
    return () => {
      cancelled = true;
      camera.close();
      if (engineRef.current) {
        engineRef.current.terminate();
        engineRef.current = null;
      }
    };
  }, [openCamera, loadEngine]);

  // The live guide samples at most twice per second; globalThis
  // carries the browser's timers and is what tests fake.
  useEffect(() => {
    if (phase !== 'live') return;
    const video = videoRef.current;
    const engine = engineRef.current;
    if (!video || !engine) return;
    const id = globalThis.setInterval(() => {
      void sampleGuideQuad(engine, video).then((quad) => {
        setGuide(quad);
      });
    }, LIVE_SAMPLE_INTERVAL_MS);
    return () => {
      globalThis.clearInterval(id);
      setGuide(null);
    };
  }, [phase]);

  // The captured canvas is appended imperatively: it is the scanner's
  // own DOM node, never React-managed, and the handles position
  // themselves over it.
  useEffect(() => {
    if (phase !== 'adjust' || !photo) return;
    const mount = mountRef.current;
    if (!mount) return;
    mount.replaceChildren(photo.canvas);
  }, [phase, photo]);

  // The warped scan is mounted the same way in the warning view: the
  // user judges the exact pixels the queue would receive.
  useEffect(() => {
    if (phase !== 'warn' || !warned) return;
    const mount = warnMountRef.current;
    if (!mount) return;
    mount.replaceChildren(warned.canvas);
  }, [phase, warned]);

  const handleCapture = useCallback(async () => {
    const camera = cameraRef.current;
    const engine = engineRef.current;
    if (!camera || !engine || working) return;
    setWorking(true);
    setFailure(null);
    try {
      const shot = await camera.snapshot();
      // The canvas arrives at its captured size and is styled here,
      // once, in the handler that receives it — the element is the
      // scanner's own object, never React-managed.
      shot.canvas.className = 'block h-auto w-full';
      setPhoto(shot);
      const detection = await engine.detect(shot.canvas);
      setCorners(detectQuad(detection) ?? defaultQuad(shot.canvas));
      setGuide(null);
      setPhase('adjust');
    } catch {
      // The frame could not be captured or encoded: stay in the live
      // view, where trying again is the only sensible move.
      setFailure('capture');
    } finally {
      setWorking(false);
    }
  }, [working]);

  const handleAutoCorners = useCallback(async () => {
    const engine = engineRef.current;
    const shot = photo;
    if (!engine || !shot) return;
    const found = detectQuad(await engine.detect(shot.canvas));
    // A detection miss keeps the handles where they are: silently,
    // the way the live guide treats one.
    if (found) {
      setCorners(found);
    }
  }, [photo]);

  const startDrag = useCallback(
    (corner: number) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      const box = boxRef.current;
      const shot = photo;
      if (!box || !shot) return;
      event.preventDefault();
      dragRef.current = { corner, rect: box.getBoundingClientRect() };
    },
    [photo],
  );

  const dragTo = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const shot = photo;
      if (!drag || !shot) return;
      if (drag.rect.width === 0 || drag.rect.height === 0) return;
      const x = clamp(
        ((event.clientX - drag.rect.left) / drag.rect.width) *
          shot.canvas.width,
        0,
        shot.canvas.width,
      );
      const y = clamp(
        ((event.clientY - drag.rect.top) / drag.rect.height) *
          shot.canvas.height,
        0,
        shot.canvas.height,
      );
      setCorners((current) => {
        if (!current) return current;
        const next: Quad = [...current];
        next[drag.corner] = { x, y };
        return next;
      });
    },
    [photo],
  );

  const endDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

  const handleRetake = useCallback(() => {
    setPhoto(null);
    setCorners(null);
    setWarned(null);
    setFailure(null);
    setPhase('live');
  }, []);

  const handleWholePhoto = useCallback(() => {
    const shot = photo;
    if (!shot) return;
    onEnqueuePhoto(shot.photo);
    onClose();
  }, [photo, onEnqueuePhoto, onClose]);

  const handleConfirm = useCallback(async () => {
    const engine = engineRef.current;
    const shot = photo;
    const chosen = corners;
    if (!engine || !shot || !chosen || working) return;
    setWorking(true);
    setFailure(null);
    try {
      const size = scanDimensions(chosen, shot.canvas);
      const scanCanvas = await engine.extractPaper(
        shot.canvas,
        chosen,
        size.width,
        size.height,
      );
      // Styled once where it is made, the same way the photo canvas
      // is: the element is the scanner's own object.
      scanCanvas.className = 'block h-auto w-full';
      const warnings = analyzeScan.analyze(scanCanvas);
      if (warnings.blurry || warnings.dark) {
        // Advice before the queue: the scan is held, shown, and
        // judged by the user, never discarded on its own.
        setWarned({ canvas: scanCanvas, warnings });
        setPhase('warn');
        return;
      }
      const scan = await encodeJpeg(
        scanCanvas,
        SCAN_JPEG_QUALITY,
        scanFileName(new Date()),
      );
      onEnqueueScan(shot.photo, scan);
      onClose();
    } catch {
      setFailure('scan');
    } finally {
      setWorking(false);
    }
  }, [photo, corners, working, analyzeScan, onEnqueueScan, onClose]);

  const handleUploadAnyway = useCallback(async () => {
    const shot = photo;
    const result = warned;
    if (!shot || !result || working) return;
    setWorking(true);
    setFailure(null);
    try {
      const scan = await encodeJpeg(
        result.canvas,
        SCAN_JPEG_QUALITY,
        scanFileName(new Date()),
      );
      onEnqueueScan(shot.photo, scan);
      onClose();
    } catch {
      // Encoding failed after all: back to the handles, where the
      // corners can be fixed or the shot retaken.
      setWarned(null);
      setPhase('adjust');
      setFailure('scan');
    } finally {
      setWorking(false);
    }
  }, [photo, warned, working, onEnqueueScan, onClose]);

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('scanner.title')}
      variant="fullscreen"
    >
      <div className="mx-auto flex w-full max-w-content flex-col gap-4">
        {phase === 'loading' ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <Spinner showLabel label={t('scanner.opening')} />
            <p className="text-small text-muted">
              {t('scanner.loadingEngine')}
            </p>
          </div>
        ) : null}

        {phase === 'camera-denied' ? (
          <ErrorState
            title={t('scanner.cameraTitle')}
            message={t('scanner.cameraDescription')}
          />
        ) : null}

        {phase === 'engine-unavailable' ? (
          <ErrorState
            title={t('scanner.engineTitle')}
            message={t('scanner.engineDescription')}
          />
        ) : null}

        <div className="relative w-full">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            aria-hidden="true"
            className={`block h-auto w-full bg-camera ${
              phase === 'live' ? '' : 'hidden'
            }`}
          />
          {phase === 'live' && guide && frame
            ? renderOutline(guide, frame.width, frame.height)
            : null}
        </div>

        {phase === 'live' ? (
          <div className="flex flex-col gap-3">
            <p className="text-small text-muted">{t('scanner.aim')}</p>
            {failure ? (
              <ErrorState
                title={t('scanner.captureFailed')}
                message={t(
                  failure === 'scan'
                    ? 'scanner.scanFailedDescription'
                    : 'scanner.captureFailedDescription',
                )}
              />
            ) : null}
            <div className="flex items-center justify-center">
              <Button
                variant="primary"
                className="h-15 w-full sm:w-auto"
                loading={working}
                onClick={() => void handleCapture()}
              >
                {t('scanner.capture')}
              </Button>
            </div>
          </div>
        ) : null}

        {phase === 'adjust' && photo && corners ? (
          <div className="flex flex-col gap-3">
            <div
              ref={boxRef}
              role="img"
              aria-label={t('scanner.handles')}
              className="relative w-full touch-none"
              onPointerMove={dragTo}
              onPointerUp={endDrag}
              onPointerLeave={endDrag}
            >
              <div ref={mountRef} className="w-full" />
              {renderOutline(corners, photo.canvas.width, photo.canvas.height)}
              {corners.map((point, index) => (
                <button
                  key={CORNERS[index]}
                  type="button"
                  aria-label={t(`scanner.corners.${CORNERS[index]}`)}
                  onPointerDown={startDrag(index)}
                  className="absolute grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full before:size-4 before:rounded-full before:border-2 before:border-accent before:bg-document"
                  style={{
                    left: `${(point.x / photo.canvas.width) * 100}%`,
                    top: `${(point.y / photo.canvas.height) * 100}%`,
                  }}
                />
              ))}
            </div>
            <p className="text-small text-muted">{t('scanner.drag')}</p>
            {failure ? (
              <ErrorState
                title={t('scanner.scanFailed')}
                message={t(
                  failure === 'scan'
                    ? 'scanner.scanFailedDescription'
                    : 'scanner.captureFailedDescription',
                )}
              />
            ) : null}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" onClick={handleAutoCorners}>
                {t('scanner.autoCorners')}
              </Button>
              <Button variant="secondary" onClick={handleWholePhoto}>
                {t('scanner.wholePhoto')}
              </Button>
              <Button variant="secondary" onClick={handleRetake}>
                {t('scanner.retake')}
              </Button>
              <Button
                variant="primary"
                loading={working}
                onClick={() => void handleConfirm()}
              >
                {t('scanner.confirm')}
              </Button>
            </div>
          </div>
        ) : null}

        {phase === 'warn' && warned && photo ? (
          <div className="flex flex-col gap-3">
            <div ref={warnMountRef} className="relative w-full" />
            <div
              role="alert"
              className="flex flex-col gap-1 border-y border-line py-4"
            >
              <h3 className="text-body font-bold text-ink">
                {t('scanner.check')}
              </h3>
              <p className="text-small text-ink">
                {[
                  warned.warnings.blurry ? t('scanner.blurry') : '',
                  warned.warnings.dark ? t('scanner.dark') : '',
                ]
                  .filter((sentence) => sentence !== '')
                  .join(' ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" onClick={handleRetake}>
                {t('scanner.retake')}
              </Button>
              <Button
                variant="primary"
                loading={working}
                onClick={() => void handleUploadAnyway()}
              >
                {t('scanner.uploadAnyway')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** The static outline of one quad, in its own pixel space. */
function renderOutline(quad: Quad, width: number, height: number) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <polygon
        points={quad.map((point) => `${point.x},${point.y}`).join(' ')}
        className="fill-none stroke-accent stroke-2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

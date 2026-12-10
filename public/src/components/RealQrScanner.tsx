import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ImagePlus, RefreshCw, ShieldCheck, X } from 'lucide-react';

interface RealQrScannerProps {
  onScan: (decodedText: string) => void;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
  paused?: boolean;
  compact?: boolean;
  darkSurface?: boolean;
}

export const RealQrScanner: React.FC<RealQrScannerProps> = ({
  onScan,
  onClose,
  title = 'Live Mess QR Scanner',
  subtitle = 'Point camera at Daily Counter QR, Member Pass, Tiffin Parcel, or Receipt QR.',
  paused = false,
  compact = false,
  darkSurface = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [status, setStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState('');
  const [engineLabel, setEngineLabel] = useState('jsQR Live Vision');
  const [lastScannedPreview, setLastScannedPreview] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const emitScan = useCallback((rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    const now = Date.now();
    if (lastScanRef.current.value === trimmed && now - lastScanRef.current.at < 2400) {
      return;
    }
    lastScanRef.current = { value: trimmed, at: now };
    setLastScannedPreview(trimmed.slice(0, 64));
    onScanRef.current(trimmed);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let detector: { detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>> } | null = null;

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const BD = (window as unknown as {
          BarcodeDetector: new (opts: { formats: string[] }) => {
            detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector;
        detector = new BD({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }

    const startCamera = async () => {
      stopCamera();
      setStatus('starting');
      setErrorMsg('');

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorMsg('Camera access requires HTTPS or a supported browser. You can upload a QR photo below.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatus('active');
        setEngineLabel(detector ? 'Dual Hardware + jsQR' : 'jsQR Live Frame Decoder');

        let lastFrameMs = 0;
        const scanFrame = async (ts: number) => {
          if (cancelled) return;
          if (!paused && videoRef.current && videoRef.current.readyState >= 2 && ts - lastFrameMs >= 160) {
            lastFrameMs = ts;
            const video = videoRef.current;

            if (detector) {
              try {
                const hits = await detector.detect(video);
                const hit = hits.find((h) => Boolean(h.rawValue?.trim()));
                if (hit?.rawValue) {
                  emitScan(hit.rawValue);
                }
              } catch {
                // fallback silently to jsQR below
              }
            }

            if (video.videoWidth > 0 && video.videoHeight > 0) {
              const canvas = canvasRef.current || document.createElement('canvas');
              canvasRef.current = canvas;
              const maxSide = 720;
              const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
              const w = Math.max(160, Math.round(video.videoWidth * scale));
              const h = Math.max(160, Math.round(video.videoHeight * scale));
              if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, w, h);
                const imgData = ctx.getImageData(0, 0, w, h);
                const code = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'attemptBoth',
                });
                if (code?.data) {
                  emitScan(code.data);
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame((nextTs) => {
            void scanFrame(nextTs);
          });
        };

        rafRef.current = requestAnimationFrame((ts) => {
          void scanFrame(ts);
        });
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          const msg = err instanceof Error ? err.message : 'Unable to start camera.';
          setErrorMsg(
            msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')
              ? 'Camera permission denied. Allow camera access or scan a QR photo from your gallery.'
              : `${msg} You can still scan a QR image directly below.`
          );
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [emitScan, facingMode, paused, stopCamera]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.max(100, Math.round(img.width * scale));
        canvas.height = Math.max(100, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setErrorMsg('Could not decode selected image.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!decoded?.data) {
          setErrorMsg('No valid QR code found in the uploaded image. Try a clearer crop.');
          return;
        }
        emitScan(decoded.data);
      };
      img.onerror = () => setErrorMsg('Could not read uploaded image file.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      className={`rounded-2xl border p-4 shadow-sm ${
        darkSurface
          ? 'bg-slate-900 border-slate-800 text-slate-100'
          : 'bg-white border-emerald-200/80 text-slate-900'
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Camera className="w-4 h-4" />
            </span>
            <div>
              <h4 className="text-sm font-bold leading-tight">{title}</h4>
              <p className={`text-[11px] mt-0.5 ${darkSurface ? 'text-slate-400' : 'text-slate-500'}`}>
                {subtitle}
              </p>
            </div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors ${
              darkSurface
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 text-slate-500 hover:bg-slate-100'
            }`}
            aria-label="Close scanner"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div
        className={`relative overflow-hidden rounded-2xl bg-slate-950 border border-slate-800 ${
          compact ? 'aspect-[4/3]' : 'aspect-video'
        }`}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
        />

        {/* Framing Reticle */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-44 h-44 sm:w-52 sm:h-52 relative">
            <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
            <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
            <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
            <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />
          </div>
        </div>

        {/* Engine Pill */}
        <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-950/80 backdrop-blur px-2.5 py-1 text-[11px] font-semibold text-emerald-300 border border-emerald-500/30">
          <ShieldCheck className="w-3.5 h-3.5" />
          {paused ? 'Processing scan...' : status === 'active' ? engineLabel : status === 'starting' ? 'Starting camera...' : 'Camera offline'}
        </div>

        {status === 'error' && (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-5 text-center text-white">
            <Camera className="w-8 h-8 text-amber-400 mb-2" />
            <p className="text-xs font-medium text-slate-200 max-w-xs">{errorMsg}</p>
          </div>
        )}
      </div>

      {errorMsg && status !== 'error' && (
        <div
          role="alert"
          className="mt-2 flex items-start justify-between gap-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-200"
        >
          <span className="flex-1 min-w-0 leading-relaxed">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="inline-flex h-5 w-5 items-center justify-center rounded-md text-current opacity-65 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
            aria-label="Dismiss error"
            title="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {lastScannedPreview && (
        <div
          className={`mt-2.5 rounded-xl px-3 py-2 text-[11px] font-mono truncate border ${
            darkSurface
              ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          Last read: {lastScannedPreview}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
            darkSurface
              ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {facingMode === 'environment' ? 'Rear Camera' : 'Front Camera'}
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl text-xs font-bold bg-[#1B5E3A] text-white hover:bg-[#154b2e] transition-colors"
        >
          <ImagePlus className="w-4 h-4" />
          Scan QR Photo / Screenshot
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />
      </div>
    </div>
  );
};

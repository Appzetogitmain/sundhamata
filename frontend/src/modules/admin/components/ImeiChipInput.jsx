import { useEffect, useRef, useState } from 'react';
import { Camera, Plus, X } from 'lucide-react';

const IMEI_REGEX = /\d{15}/g;
const EXACT_IMEI = /^\d{15}$/;

const extractImeis = (raw) => {
  const matches = String(raw ?? '').match(IMEI_REGEX);
  if (matches) return matches;
  return String(raw ?? '')
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
};

const UNSUPPORTED_BARCODE_MSG =
  'Camera barcode scanning is not supported on this browser. Open this page in Chrome (Android or Desktop) or use a USB barcode scanner / paste IMEIs.';

const BarcodeScannerModal = ({ label, maxQty, currentCount, onDetected, onClose }) => {
  const videoRef = useRef(null);
  const hasBarcodeApi = typeof window !== 'undefined' && 'BarcodeDetector' in window;
  const [status, setStatus] = useState(() => (hasBarcodeApi ? 'Starting camera...' : ''));
  const [error, setError] = useState(() => (hasBarcodeApi ? '' : UNSUPPORTED_BARCODE_MSG));
  const [lastScanned, setLastScanned] = useState('');
  const cooldownRef = useRef(new Map());
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!hasBarcodeApi) return undefined;

    let active = true;
    let stream = null;
    let rafId = null;
    let detector = null;

    const start = async () => {
      try {
        detector = new window.BarcodeDetector({
          formats: ['code_128', 'code_39', 'ean_13', 'itf', 'qr_code', 'codabar'],
        });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatus('Point camera at the IMEI barcode on the phone box');

        const scanFrame = async () => {
          if (!active || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const codes = await detector.detect(videoRef.current);
              const now = Date.now();
              for (const code of codes) {
                const digits = String(code.rawValue ?? '').match(/\d{15}/g) ?? [];
                for (const imei of digits) {
                  const lastTime = cooldownRef.current.get(imei) ?? 0;
                  if (now - lastTime < 2200) continue;
                  cooldownRef.current.set(imei, now);
                  navigator.vibrate?.(50);
                  setLastScanned(imei);
                  onDetectedRef.current(imei);
                }
              }
            } catch {
              // Ignore single-frame detection errors
            }
          }
          rafId = requestAnimationFrame(scanFrame);
        };
        rafId = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (!active) return;
        setError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access and try again.'
            : err?.message || 'Could not start camera scanner.'
        );
        setStatus('');
      }
    };

    start();

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [hasBarcodeApi]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-950/75 p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-stone-900">Scan IMEI Barcode</h3>
            <p className="text-[11px] text-stone-500">
              {label ? `${label} · ` : ''}
              Scanned {currentCount} / {maxQty}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {error ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
              {error}
            </div>
          ) : (
            <div className="relative rounded-xl overflow-hidden bg-stone-900 aspect-video">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-16 border-2 border-emerald-400/90 rounded-lg pointer-events-none" />
            </div>
          )}

          {status && <p className="text-center text-stone-600">{status}</p>}
          {lastScanned && (
            <p className="text-center text-emerald-700 font-mono text-[11px] bg-emerald-50 border border-emerald-200 rounded-lg py-1.5">
              Added: {lastScanned}
            </p>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-lg bg-stone-900 text-white font-semibold hover:bg-stone-800 cursor-pointer"
          >
            Done Scanning
          </button>
        </div>
      </div>
    </div>
  );
};

export const ImeiChipInput = ({
  imeis = [],
  maxQty = 1,
  label = '',
  otherLineImeis = [],
  onChange,
  helperText = 'Optional — scan with camera/USB gun, paste multiple, or leave blank for FIFO costing.',
}) => {
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const qtyLimit = Math.max(0, Number(maxQty) || 0);

  const addMany = (raw) => {
    setMsg('');
    const tokens = extractImeis(raw);
    if (!tokens.length) return;
    const next = [...imeis];
    const existingSet = new Set([...imeis, ...otherLineImeis]);
    const issues = [];

    for (const token of tokens) {
      if (!EXACT_IMEI.test(token)) {
        issues.push(`"${token}" is not 15 digits`);
        continue;
      }
      if (existingSet.has(token)) {
        issues.push(`Duplicate IMEI ${token}`);
        continue;
      }
      if (qtyLimit > 0 && next.length >= qtyLimit) {
        issues.push(`Already at qty limit (${qtyLimit})`);
        break;
      }
      existingSet.add(token);
      next.push(token);
    }

    if (next.length !== imeis.length) {
      onChange(next);
    }
    if (issues.length) {
      setMsg(issues[0]);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (draft.trim()) {
        addMany(draft);
        setDraft('');
      }
    } else if (e.key === 'Backspace' && !draft && imeis.length > 0) {
      onChange(imeis.slice(0, -1));
    }
  };

  const handlePaste = (e) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && (pasted.includes('\n') || pasted.includes(',') || pasted.includes(' ') || pasted.length >= 15)) {
      e.preventDefault();
      addMany(pasted);
      setDraft('');
    }
  };

  const handleScanDetected = (imei) => {
    addMany(imei);
  };

  const removeOne = (imei) => {
    onChange(imeis.filter((v) => v !== imei));
    setMsg('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-[11px] font-medium text-stone-600">
          IMEI Numbers{' '}
          <span className="font-normal text-stone-400">
            ({imeis.length} / {qtyLimit || 0} entered)
          </span>
        </label>
        <div className="flex items-center gap-2">
          {imeis.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setMsg('');
              }}
              className="text-[11px] text-stone-500 hover:text-rose-600 cursor-pointer"
            >
              Clear all
            </button>
          )}
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            disabled={qtyLimit > 0 && imeis.length >= qtyLimit}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-brand-200 bg-brand-50 text-brand-700 text-[11px] font-semibold hover:bg-brand-100 cursor-pointer disabled:opacity-40"
          >
            <Camera className="w-3 h-3" /> Scan Barcode
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (msg) setMsg('');
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="Type or scan 15-digit IMEI and press Enter (or paste multiple)..."
          className="flex-1 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs text-stone-900 font-mono focus:outline-hidden focus:border-brand-600 shadow-2xs"
        />
        <button
          type="button"
          onClick={() => {
            if (draft.trim()) {
              addMany(draft);
              setDraft('');
            }
          }}
          className="px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 cursor-pointer inline-flex items-center gap-1 text-xs font-medium shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </div>

      {msg && <p className="text-[11px] text-rose-600">{msg}</p>}

      {imeis.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {imeis.map((imei) => (
            <span
              key={imei}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-stone-200 text-[11px] font-mono text-stone-800 shadow-2xs"
            >
              {imei}
              <button
                type="button"
                onClick={() => removeOne(imei)}
                className="text-stone-400 hover:text-rose-600 cursor-pointer"
                title="Remove IMEI"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[10.5px] text-stone-400">{helperText}</p>
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          label={label}
          maxQty={qtyLimit}
          currentCount={imeis.length}
          onDetected={handleScanDetected}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
};

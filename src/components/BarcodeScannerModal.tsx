import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Keyboard,
  Loader2,
  Package,
  RefreshCw,
  ScanBarcode,
  SwitchCamera,
  X,
} from 'lucide-react';
import { validateBarcode } from '../lib/barcodeLogic';
import { formatQuantity } from '../lib/inventoryLogic';
import { lookupBarcodeProduct } from '../services/openFoodFactsService';
import type { BarcodeLookupResult, BarcodePrefillDraft } from '../types/barcode';
import type { InventoryItem } from '../types/inventory';

interface BarcodeScannerModalProps {
  open: boolean;
  inventoryItems: InventoryItem[];
  onClose: () => void;
  onConfirmDraft: (draft: BarcodePrefillDraft) => void;
}

type ScannerMode = 'camera' | 'manual';

interface NativeDetectedBarcode {
  rawValue?: string;
}

interface NativeBarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

const NATIVE_DESIRED_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];

function getNativeBarcodeDetector(): NativeBarcodeDetectorConstructor | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
    .BarcodeDetector;
  return typeof candidate === 'function' ? candidate : null;
}

function getCameraErrorMessage(error: unknown): string {
  const errName = error instanceof DOMException ? error.name : '';
  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
    return 'Camera access was blocked. Allow camera permission in your browser settings, or enter the barcode manually.';
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return 'No camera was detected on this device. You can type or paste the barcode number instead.';
  }
  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return 'Camera is currently in use by another app. Close the other app and retry, or enter the barcode manually.';
  }
  if (errName === 'SecurityError') {
    return 'Camera access requires a secure HTTPS connection. Enter the barcode manually instead.';
  }
  return 'Could not start the camera on this device. You can still look up any product by typing its barcode.';
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  inventoryItems,
  onClose,
  onConfirmDraft,
}) => {
  const supportsCameraApi =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

  const [mode, setMode] = useState<ScannerMode>(supportsCameraApi ? 'camera' : 'manual');
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'starting' | 'scanning' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(undefined);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [cameraSessionKey, setCameraSessionKey] = useState(0);

  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const [lookingUpCode, setLookingUpCode] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<BarcodeLookupResult | null>(null);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingControlsRef = useRef<IScannerControls | null>(null);
  const nativeTimerRef = useRef<number | null>(null);
  const captureLockRef = useRef(false);
  const lookupRequestIdRef = useRef(0);
  const inventoryItemsRef = useRef<InventoryItem[]>(inventoryItems);

  useEffect(() => {
    inventoryItemsRef.current = inventoryItems;
  }, [inventoryItems]);

  const stopCamera = useCallback(() => {
    if (nativeTimerRef.current !== null) {
      window.clearTimeout(nativeTimerRef.current);
      nativeTimerRef.current = null;
    }
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // Ignore teardown errors
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchEnabled(false);
  }, []);

  const performLookup = useCallback(
    async (rawCode: string) => {
      const validation = validateBarcode(rawCode);
      if (!validation.valid) {
        setManualError(validation.error ?? 'Invalid barcode.');
        captureLockRef.current = false;
        return;
      }

      const requestId = ++lookupRequestIdRef.current;

      stopCamera();
      setManualError(null);
      setImageLoadFailed(false);
      setLookupResult(null);
      setLookingUpCode(validation.normalized);

      try {
        const result = await lookupBarcodeProduct(
          validation.normalized,
          inventoryItemsRef.current
        );
        if (requestId !== lookupRequestIdRef.current) return;
        setLookupResult(result);
      } catch (error) {
        if (requestId !== lookupRequestIdRef.current) return;
        setManualError(
          error instanceof Error ? error.message : 'Unable to look up that barcode.'
        );
        captureLockRef.current = false;
      } finally {
        if (requestId === lookupRequestIdRef.current) {
          setLookingUpCode(null);
        }
      }
    },
    [stopCamera]
  );

  // Reset modal state on open/close
  useEffect(() => {
    lookupRequestIdRef.current += 1;

    if (!open) {
      stopCamera();
      captureLockRef.current = false;
      setLookupResult(null);
      setLookingUpCode(null);
      setManualCode('');
      setManualError(null);
      setCameraError(null);
      setCameraStatus('idle');
      setImageLoadFailed(false);
      return;
    }

    captureLockRef.current = false;
    setLookupResult(null);
    setLookingUpCode(null);
    setManualError(null);
    setCameraError(null);
    setMode(supportsCameraApi ? 'camera' : 'manual');

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, stopCamera, supportsCameraApi, onClose]);

  // Start/stop camera scanning lifecycle
  useEffect(() => {
    if (!open || mode !== 'camera' || lookupResult || lookingUpCode) {
      stopCamera();
      return;
    }

    if (!supportsCameraApi) {
      setCameraStatus('error');
      setCameraError('This browser does not support camera access. Enter the barcode manually.');
      return;
    }

    let cancelled = false;
    captureLockRef.current = false;

    const startScanning = async () => {
      setCameraStatus('starting');
      setCameraError(null);

      try {
        const videoConstraints: MediaTrackConstraints = selectedDeviceId
          ? {
              deviceId: { exact: selectedDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const capabilities = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(capabilities.torch));
        }

        if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            if (!cancelled) {
              setCameraDevices(devices.filter((d) => d.kind === 'videoinput'));
            }
          } catch {
            // Non-fatal: camera switcher simply stays hidden
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play();

        if (cancelled) {
          stopCamera();
          return;
        }

        setCameraStatus('scanning');

        const handleDetectedCode = (detectedRaw: string) => {
          if (cancelled || captureLockRef.current) return;
          const check = validateBarcode(detectedRaw);
          if (!check.valid) return;

          captureLockRef.current = true;
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
              navigator.vibrate(45);
            } catch {
              // Ignore vibration errors
            }
          }
          setManualCode(check.normalized);
          void performLookup(check.normalized);
        };

        // Prefer native hardware-accelerated BarcodeDetector on Android Chrome
        const NativeDetector = getNativeBarcodeDetector();
        let nativeDetector: NativeBarcodeDetectorInstance | null = null;
        if (NativeDetector) {
          try {
            const supported = NativeDetector.getSupportedFormats
              ? await NativeDetector.getSupportedFormats()
              : NATIVE_DESIRED_FORMATS;
            const matchingFormats = NATIVE_DESIRED_FORMATS.filter((fmt) =>
              supported.includes(fmt)
            );
            if (matchingFormats.length > 0) {
              nativeDetector = new NativeDetector({ formats: matchingFormats });
            }
          } catch {
            nativeDetector = null;
          }
        }

        if (nativeDetector && !cancelled) {
          const detector = nativeDetector;
          const pollFrame = async () => {
            if (cancelled || captureLockRef.current || !videoRef.current) return;
            try {
              if (videoRef.current.readyState >= 2) {
                const barcodes = await detector.detect(videoRef.current);
                const match = barcodes.find((b) => Boolean(b.rawValue));
                if (match?.rawValue) {
                  handleDetectedCode(match.rawValue);
                  return;
                }
              }
            } catch {
              // Ignore transient frame decode errors
            }
            if (!cancelled && !captureLockRef.current) {
              nativeTimerRef.current = window.setTimeout(() => {
                void pollFrame();
              }, 160);
            }
          };
          void pollFrame();
          return;
        }

        // Cross-browser fallback via @zxing/browser
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints, {
          delayBetweenScanAttempts: 180,
          delayBetweenScanSuccess: 500,
        });

        const controls = await reader.decodeFromStream(stream, videoEl, (result) => {
          if (result) {
            handleDetectedCode(result.getText());
          }
        });

        if (cancelled) {
          controls.stop();
          return;
        }

        zxingControlsRef.current = controls;
      } catch (error) {
        if (!cancelled) {
          stopCamera();
          setCameraStatus('error');
          setCameraError(getCameraErrorMessage(error));
        }
      }
    };

    void startScanning();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [
    open,
    mode,
    lookupResult,
    lookingUpCode,
    selectedDeviceId,
    cameraSessionKey,
    supportsCameraApi,
    performLookup,
    stopCamera,
  ]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const nextState = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchEnabled(nextState);
    } catch {
      setTorchSupported(false);
      setTorchEnabled(false);
    }
  };

  const handleSwitchCamera = () => {
    if (cameraDevices.length < 2) return;
    const currentTrackDeviceId =
      selectedDeviceId ?? streamRef.current?.getVideoTracks()[0]?.getSettings().deviceId;
    const currentIndex = cameraDevices.findIndex((d) => d.deviceId === currentTrackDeviceId);
    const nextDevice = cameraDevices[(currentIndex + 1) % cameraDevices.length];
    if (nextDevice) {
      setSelectedDeviceId(nextDevice.deviceId);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(manualCode);
  };

  const handleScanAnother = () => {
    lookupRequestIdRef.current += 1;
    captureLockRef.current = false;
    setLookupResult(null);
    setLookingUpCode(null);
    setManualError(null);
    setImageLoadFailed(false);
    if (mode === 'manual') {
      setManualCode('');
    } else {
      setCameraSessionKey((k) => k + 1);
    }
  };

  const handleConfirm = () => {
    if (!lookupResult) return;
    stopCamera();
    onConfirmDraft(lookupResult.draft);
  };

  if (!open) return null;

  const showResultView = Boolean(lookupResult);
  const showLoadingView = Boolean(lookingUpCode);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B23]/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] border border-[#173D30]/15 p-5 sm:p-6 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#173D30]/15 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="barcode-scanner-title"
              className="font-serif text-xl font-semibold text-[#102B23]"
            >
              Scan Barcode
            </h2>
            <p className="mt-0.5 text-xs text-[#102B23]/65">
              Scan a grocery package or enter its barcode to prefill your batch before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close barcode scanner"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#102B23]/65 hover:bg-[#173D30]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher (hidden while showing a resolved product card) */}
        {!showResultView && !showLoadingView && (
          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-[#F5F0E6] p-1">
            <button
              type="button"
              onClick={() => {
                setManualError(null);
                setMode('camera');
              }}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                mode === 'camera'
                  ? 'bg-[#173D30] text-[#FFFDF7] shadow-xs'
                  : 'text-[#102B23]/75 hover:text-[#102B23]'
              }`}
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              Camera Scan
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setManualError(null);
                setMode('manual');
              }}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                mode === 'manual'
                  ? 'bg-[#173D30] text-[#FFFDF7] shadow-xs'
                  : 'text-[#102B23]/75 hover:text-[#102B23]'
              }`}
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              Enter Code
            </button>
          </div>
        )}

        {/* Active View: Lookup Spinner */}
        {showLoadingView && (
          <div className="mt-6 rounded-2xl border border-[#173D30]/12 bg-[#F5F0E6]/60 p-8 text-center">
            <Loader2
              className="mx-auto h-8 w-8 animate-spin text-[#173D30]"
              aria-hidden="true"
            />
            <p className="mt-3 font-serif text-lg font-semibold text-[#102B23]">
              Looking up product...
            </p>
            <p className="mt-1 font-mono text-xs text-[#102B23]/70 tabular-nums">
              {lookingUpCode}
            </p>
            <p className="mt-1 text-xs text-[#102B23]/60">
              Checking Open Food Facts and household inventory
            </p>
          </div>
        )}

        {/* Active View: Lookup Result & Confirmation Preview */}
        {!showLoadingView && showResultView && lookupResult && (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-[#173D30]/15 bg-[#F5F0E6]/60 p-4">
              <div className="flex items-start gap-3.5">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#173D30]/12 bg-[#FFFDF7] flex items-center justify-center">
                  {lookupResult.draft.imageUrl && !imageLoadFailed ? (
                    <img
                      src={lookupResult.draft.imageUrl}
                      alt={lookupResult.draft.productName || 'Scanned grocery item'}
                      referrerPolicy="no-referrer"
                      onError={() => setImageLoadFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Package className="h-7 w-7 text-[#173D30]/45" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#173D30]">
                    {lookupResult.source === 'open_food_facts'
                      ? 'Matched via Open Food Facts'
                      : lookupResult.source === 'household_inventory'
                      ? 'Matched from household inventory'
                      : 'Product not found in Open Food Facts'}
                  </p>

                  <h3 className="mt-0.5 font-serif text-lg font-semibold text-[#102B23] break-words">
                    {lookupResult.draft.productName || 'Unrecognized Barcode'}
                  </h3>

                  <p className="mt-1 text-xs text-[#102B23]/70">
                    {lookupResult.draft.brand && (
                      <>
                        <span>{lookupResult.draft.brand}</span>
                        <span aria-hidden="true"> · </span>
                      </>
                    )}
                    <span className="font-medium text-[#102B23] tabular-nums">
                      {formatQuantity(lookupResult.draft.quantity, lookupResult.draft.unit)}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{lookupResult.draft.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {lookupResult.draft.storageLocation === 'Pantry / Cupboard'
                        ? 'Pantry'
                        : lookupResult.draft.storageLocation}
                    </span>
                  </p>

                  <p className="mt-1.5 font-mono text-xs text-[#102B23]/55 tabular-nums">
                    Barcode: {lookupResult.barcode}
                  </p>
                </div>
              </div>
            </div>

            {lookupResult.warning && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-[#C6A46A]/40 bg-[#C6A46A]/15 px-3.5 py-2.5 text-xs text-[#102B23]"
              >
                <AlertCircle className="w-4 h-4 text-[#9E7835] shrink-0 mt-0.5" />
                <span>{lookupResult.warning}</span>
              </div>
            )}

            {lookupResult.existingMatches.length > 0 && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#173D30]/18 bg-[#A5B6A1]/20 px-3.5 py-2.5 text-xs text-[#102B23]">
                <CheckCircle2 className="w-4 h-4 text-[#173D30] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Already tracked in your kitchen:</span>{' '}
                  {lookupResult.existingMatches.length}{' '}
                  {lookupResult.existingMatches.length === 1 ? 'batch' : 'batches'} (latest:{' '}
                  {formatQuantity(
                    lookupResult.existingMatches[0].quantity,
                    lookupResult.existingMatches[0].unit
                  )}{' '}
                  in{' '}
                  {lookupResult.existingMatches[0].storageLocation === 'Pantry / Cupboard'
                    ? 'Pantry'
                    : lookupResult.existingMatches[0].storageLocation}
                  ). Confirming below adds a separate batch so expiration dates stay accurate.
                </div>
              </div>
            )}

            {lookupResult.source === 'not_found' && (
              <p className="text-xs text-[#102B23]/70 leading-relaxed">
                This barcode is not yet listed in Open Food Facts. You can still attach barcode{' '}
                <span className="font-mono">{lookupResult.barcode}</span> and enter the ingredient
                details manually — MMM will recognize it next time you scan it.
              </p>
            )}

            <div className="pt-1 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={handleScanAnother}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#173D30]/20 px-4 py-2.5 text-sm font-medium text-[#102B23] hover:bg-[#F5F0E6] transition-colors"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Scan Another
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
              >
                <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                {lookupResult.source === 'not_found'
                  ? 'Add Manually with Barcode'
                  : 'Review & Add Batch'}
              </button>
            </div>
          </div>
        )}

        {/* Active View: Camera Scanner */}
        {!showLoadingView && !showResultView && mode === 'camera' && (
          <div className="mt-4 space-y-3.5">
            {cameraStatus === 'error' ? (
              <div className="rounded-2xl border border-[#C47C62]/30 bg-[#C47C62]/10 p-5 text-center space-y-3.5">
                <AlertCircle className="mx-auto h-7 w-7 text-[#C47C62]" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-serif text-base font-semibold text-[#102B23]">
                    Camera unavailable
                  </p>
                  <p className="text-xs text-[#102B23]/75 leading-relaxed">{cameraError}</p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setCameraSessionKey((k) => k + 1)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-4 py-2 text-sm font-medium text-[#173D30] hover:bg-[#F5F0E6] transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    Retry Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('manual')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-4 py-2 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
                  >
                    <Keyboard className="w-4 h-4" aria-hidden="true" />
                    Enter Barcode Manually
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#102B23] border border-[#173D30]/20">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="h-full w-full object-cover"
                  />

                  {/* Viewfinder Reticle Overlay */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                    <div className="relative h-36 w-full max-w-[270px]">
                      <span className="absolute top-0 left-0 h-6 w-6 rounded-tl-lg border-t-[3px] border-l-[3px] border-[#FFFDF7]" />
                      <span className="absolute top-0 right-0 h-6 w-6 rounded-tr-lg border-t-[3px] border-r-[3px] border-[#FFFDF7]" />
                      <span className="absolute bottom-0 left-0 h-6 w-6 rounded-bl-lg border-b-[3px] border-l-[3px] border-[#FFFDF7]" />
                      <span className="absolute bottom-0 right-0 h-6 w-6 rounded-br-lg border-b-[3px] border-r-[3px] border-[#FFFDF7]" />
                      <span className="absolute inset-x-3 top-1/2 h-[2px] -translate-y-1/2 bg-[#C6A46A]/85" />
                    </div>
                  </div>

                  {/* Starting overlay */}
                  {cameraStatus === 'starting' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#102B23]/75 text-[#FFFDF7]">
                      <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
                      <p className="mt-2 text-xs font-medium">Starting rear camera...</p>
                    </div>
                  )}

                  {/* Top-right hardware controls (Torch & Switch Camera) */}
                  {cameraStatus === 'scanning' && (torchSupported || cameraDevices.length > 1) && (
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-2">
                      {torchSupported && (
                        <button
                          type="button"
                          onClick={() => void handleToggleTorch()}
                          aria-label={torchEnabled ? 'Turn off flashlight' : 'Turn on flashlight'}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#102B23]/70 text-[#FFFDF7] hover:bg-[#102B23]/90 backdrop-blur-xs transition-colors"
                        >
                          {torchEnabled ? (
                            <FlashlightOff className="w-5 h-5" />
                          ) : (
                            <Flashlight className="w-5 h-5" />
                          )}
                        </button>
                      )}
                      {cameraDevices.length > 1 && (
                        <button
                          type="button"
                          onClick={handleSwitchCamera}
                          aria-label="Switch camera"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#102B23]/70 text-[#FFFDF7] hover:bg-[#102B23]/90 backdrop-blur-xs transition-colors"
                        >
                          <SwitchCamera className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-center text-xs text-[#102B23]/70">
                  Center the EAN / UPC barcode inside the frame. Nothing is saved until you confirm.
                </p>
              </>
            )}
          </div>
        )}

        {/* Active View: Manual Barcode Entry */}
        {!showLoadingView && !showResultView && mode === 'manual' && (
          <form onSubmit={handleManualSubmit} className="mt-4 space-y-4">
            {manualError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl bg-[#C47C62]/12 border border-[#C47C62]/30 px-3.5 py-2.5 text-sm text-[#102B23]"
              >
                <AlertCircle className="w-4 h-4 text-[#C47C62] shrink-0 mt-0.5" />
                <span>{manualError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="manual-barcode-input"
                className="block text-sm font-medium text-[#102B23]"
              >
                Barcode number (EAN / UPC)
              </label>
              <input
                id="manual-barcode-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={64}
                placeholder="e.g. 8076800195057"
                value={manualCode}
                onChange={(e) => {
                  setManualCode(e.target.value);
                  if (manualError) setManualError(null);
                }}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#173D30]/20 bg-[#FFFDF7] px-3.5 py-2 font-mono text-sm tabular-nums text-[#102B23] placeholder:font-sans placeholder:text-[#102B23]/40 focus:border-[#173D30] focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-[#102B23]/60">
                Useful on desktop, in low light, or when a barcode label is wrinkled.
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
                className="min-h-[44px] rounded-xl border border-[#173D30]/20 px-4 py-2.5 text-sm font-medium text-[#102B23] hover:bg-[#F5F0E6] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#173D30] px-5 py-2.5 text-sm font-semibold text-[#FFFDF7] hover:bg-[#102B23] transition-colors"
              >
                <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                Look Up Product
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

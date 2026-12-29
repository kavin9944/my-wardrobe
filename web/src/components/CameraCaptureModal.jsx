import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Image as ImageIcon, RotateCcw, SwitchCamera, X } from 'lucide-react';
import {
  SIMPLE_CATEGORY_OPTIONS,
  SIMPLE_FABRIC_OPTIONS,
  getDefaultStyleAndFormality,
  normalizeColorName,
  normalizeSimpleCategory,
  normalizeSimpleFabric,
} from '@shared/styles.js';
import { api } from '../lib/api.js';
import { processGarmentImage } from '../lib/cutout.js';
import { ColorField } from './ColorField.jsx';

function fallbackPieceName(color, category) {
  const cLabel = color ? color.charAt(0).toUpperCase() + color.slice(1) : 'New';
  const catWord = category === 'bottom' ? 'pant' : 'shirt';
  return `${cLabel} ${catWord}`;
}

export function CameraCaptureModal({
  open,
  mode = 'add', // 'add' | 'replace'
  profileId = '',
  garmentName = '',
  profileStyles = [],
  onClose,
  onSaveNew,
  onSaveReplace,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeCameraRef = useRef(null);
  const galleryRef = useRef(null);
  const analysisSeqRef = useRef(0);
  const touchedRef = useRef({ color: false, name: false, category: false, fabric: false });

  const [facingMode, setFacingMode] = useState('environment');
  const [cameraState, setCameraState] = useState('idle'); // 'idle' | 'starting' | 'live' | 'fallback'
  const [fallbackReason, setFallbackReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [addedCount, setAddedCount] = useState(0);
  const [flash, setFlash] = useState(false);
  const [aiDetecting, setAiDetecting] = useState(false);
  const [aiStatus, setAiStatus] = useState({ text: '', tone: 'muted' });

  // Captured photo state
  const [capturedFile, setCapturedFile] = useState(null);
  const [cutoutResult, setCutoutResult] = useState(null);
  const [originalResult, setOriginalResult] = useState(null);
  const [useCutout, setUseCutout] = useState(true);

  // Quick edit metadata (colour editable in both add & replace modes)
  const [meta, setMeta] = useState({
    name: '',
    category: 'top',
    color: 'navy',
    secondaryColor: '',
    fabric: 'Cotton',
  });

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetCapture = useCallback(() => {
    analysisSeqRef.current += 1;
    touchedRef.current = { color: false, name: false, category: false, fabric: false };
    setCapturedFile(null);
    setCutoutResult(null);
    setOriginalResult(null);
    setUseCutout(true);
    setError('');
    setAiDetecting(false);
    setAiStatus({ text: '', tone: 'muted' });
    setMeta({ name: '', category: 'top', color: 'navy', secondaryColor: '', fabric: 'Cotton' });
  }, []);

  const startLiveCamera = useCallback(async (preferredFacing) => {
    stopStream();
    setError('');

    const hasMediaDevices = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
    const isSecure = typeof window !== 'undefined' && Boolean(window.isSecureContext);

    if (!isSecure) {
      setCameraState('fallback');
      setFallbackReason('http');
      return;
    }
    if (!hasMediaDevices) {
      setCameraState('fallback');
      setFallbackReason('unsupported');
      return;
    }

    setCameraState('starting');
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 1280 },
            height: { ideal: 1600 },
          },
          audio: false,
        });
      } catch {
        // Retry with minimal constraints if ideal facingMode/dimensions fail
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      setCameraState('live');
      setFallbackReason('');
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      stopStream();
      setCameraState('fallback');
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setFallbackReason('denied');
      } else {
        setFallbackReason('unavailable');
      }
    }
  }, [stopStream]);

  // Attach stream when video mounts after switching to live state
  useEffect(() => {
    if (open && cameraState === 'live' && videoRef.current && streamRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [open, cameraState]);

  useEffect(() => {
    if (!open) {
      stopStream();
      setCameraState('idle');
      setAddedCount(0);
      resetCapture();
      return;
    }
    if (!capturedFile) {
      startLiveCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedFile, startLiveCamera, stopStream, resetCapture]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const runGeminiDetection = useCallback(
    async (imageDataUrl, { forceApply = false } = {}) => {
      if (!profileId || !imageDataUrl) return;
      const seq = analysisSeqRef.current + 1;
      analysisSeqRef.current = seq;
      setAiDetecting(true);
      setAiStatus({ text: 'Identifying colour with Gemini...', tone: 'muted' });
      try {
        const res = await api.analyzeGarmentPhoto(profileId, { imageDataUrl });
        if (analysisSeqRef.current !== seq) return;
        if (res?.aiUsed && res?.detection?.color) {
          const det = res.detection;
          setMeta((prev) => ({
            ...prev,
            color: forceApply || !touchedRef.current.color ? det.color : prev.color,
            secondaryColor: det.secondaryColor ?? prev.secondaryColor,
            category:
              det.category && (forceApply || !touchedRef.current.category)
                ? normalizeSimpleCategory(det.category)
                : prev.category,
            fabric:
              normalizeSimpleFabric(det.fabric) && (forceApply || !touchedRef.current.fabric)
                ? normalizeSimpleFabric(det.fabric)
                : prev.fabric,
            name:
              det.suggestedName && (forceApply || (!touchedRef.current.name && !prev.name.trim()))
                ? det.suggestedName
                : prev.name,
          }));
          if (forceApply) {
            touchedRef.current = { color: false, name: false, category: false, fabric: false };
          }
          setAiStatus({
            text: `Detected by Gemini (${res.model || 'gemini'}) — edit anytime`,
            tone: 'ok',
          });
        } else if (res?.reason === 'not_connected') {
          setAiStatus({
            text: 'Local colour estimate. Connect Gemini in You → Your AI for AI colour detection.',
            tone: 'muted',
          });
        } else {
          setAiStatus({
            text: res?.error || 'Could not reach Gemini — kept local colour estimate. You can edit it above.',
            tone: 'error',
          });
        }
      } catch (err) {
        if (analysisSeqRef.current !== seq) return;
        setAiStatus({
          text: err?.message || 'Gemini colour check failed — edit colour manually.',
          tone: 'error',
        });
      } finally {
        if (analysisSeqRef.current === seq) setAiDetecting(false);
      }
    },
    [profileId]
  );

  const ingestFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      setError('Please pick a photo image file.');
      return;
    }
    stopStream();
    touchedRef.current = { color: false, name: false, category: false, fabric: false };
    setProcessing(true);
    setError('');
    setAiStatus({ text: '', tone: 'muted' });
    try {
      const [withCutout, withoutCutout] = await Promise.all([
        processGarmentImage(file, { skipCutout: false }),
        processGarmentImage(file, { skipCutout: true }),
      ]);
      setCapturedFile(file);
      setCutoutResult(withCutout);
      setOriginalResult(withoutCutout);
      setUseCutout(Boolean(withCutout.cutoutApplied));
      const cleanRawName = file.name && !/^camera-/i.test(file.name) ? withCutout.suggestedName : '';
      setMeta({
        name: cleanRawName,
        category: normalizeSimpleCategory(withCutout.suggestedCategory),
        color: withCutout.detectedColor || 'navy',
        secondaryColor: withCutout.detectedSecondaryColor || '',
        fabric: normalizeSimpleFabric(withCutout.suggestedFabric) || 'Cotton',
      });
      setProcessing(false);
      // Send un-cutout resized photo to Gemini for accurate true-fabric color identification
      if (profileId) {
        runGeminiDetection(withoutCutout.dataUrl);
      }
    } catch (err) {
      setProcessing(false);
      setError(err?.message || 'Could not process that photo.');
      startLiveCamera(facingMode);
    }
  };

  const handleShutter = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    setFlash(true);
    setTimeout(() => setFlash(false), 180);

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Could not capture frame. Try again.');
          return;
        }
        const file = new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
        ingestFile(file);
      },
      'image/jpeg',
      0.92
    );
  };

  const activeResult = useCutout ? cutoutResult : originalResult;

  const handleCommit = async (takeAnother = false) => {
    if (!activeResult?.dataUrl) return;
    setSaving(true);
    setError('');
    try {
      const cleanColor = normalizeColorName(meta.color) || 'navy';
      const cleanSecondary = normalizeColorName(meta.secondaryColor);
      if (mode === 'replace') {
        await onSaveReplace(activeResult.dataUrl, {
          color: cleanColor,
          secondaryColor: cleanSecondary,
        });
        onClose();
        return;
      }

      const finalName = meta.name.trim() || fallbackPieceName(cleanColor, meta.category);
      const rule = getDefaultStyleAndFormality(meta.category, meta.fabric);
      await onSaveNew({
        name: finalName,
        category: meta.category,
        color: cleanColor,
        secondaryColor: cleanSecondary,
        imageDataUrl: activeResult.dataUrl,
        styleTags: rule.styleTags,
        formality: rule.formality,
        fabric: meta.fabric || 'Cotton',
      });

      if (takeAnother) {
        setAddedCount((c) => c + 1);
        resetCapture();
      } else {
        onClose();
      }
    } catch (err) {
      setError(err?.message || 'Could not save photo.');
    } finally {
      setSaving(false);
    }
  };

  const fallbackCopy = {
    http: 'Your phone browser blocks live camera previews on plain HTTP. Tap below to open your phone camera app directly — photos come right back here.',
    denied: 'Camera access was blocked in this browser. You can still use your phone camera app below or enable camera permissions.',
    unsupported: 'This browser does not support an in-app camera preview. Use your phone camera app below instead.',
    unavailable: 'No live camera was found on this device right now. Use your camera app or pick a saved photo below.',
  }[fallbackReason] || 'Use your phone camera or choose a saved photo.';

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#1b2e44]/60 p-0 sm:p-5"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'replace' ? 'Take garment photo' : 'Take photo to add clothes'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[100dvh] sm:h-auto sm:max-h-[92vh] w-full sm:max-w-[520px] flex-col overflow-y-auto bg-[#eeecea] sm:border sm:border-[#1b2e44]/20 shadow-2xl"
      >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#1b2e44]/12">
              <div>
                <h2 className="font-display text-[30px] leading-none text-[#1b2e44]">
                  {mode === 'replace' ? 'Update photo' : 'Take photo'}
                </h2>
                <p className="text-[12px] text-[#4f5d6d] mt-1">
                  {mode === 'replace'
                    ? garmentName || 'Snap a fresh picture for this piece'
                    : addedCount > 0
                      ? `Added ${addedCount} piece${addedCount === 1 ? '' : 's'} in this session`
                      : 'One piece, laid flat or on a hanger'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close camera"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#1b2e44] hover:bg-[#1b2e44]/5 rounded-[2px] cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Hidden phone camera & gallery inputs (work over HTTP and HTTPS) */}
            <input
              ref={nativeCameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) ingestFile(file);
              }}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) ingestFile(file);
              }}
            />

            <div className="flex-1 px-5 py-4 space-y-3">
              {error && (
                <p className="border border-[#8f2d26]/30 bg-white px-3 py-2 text-[13px] text-[#8f2d26]" role="alert">
                  {error}
                </p>
              )}

              {/* Processing state */}
              {processing && (
                <div className="flex flex-col items-center justify-center gap-3 py-16 bg-[#f4f2ee] border border-[#1b2e44]/10">
                  <Camera size={24} className="text-[#1b2e44] animate-pulse" />
                  <p className="text-[14px] text-[#4f5d6d]">Preparing photo &amp; checking background...</p>
                </div>
              )}

              {/* Preview & quick-tag state */}
              {!processing && capturedFile && activeResult && (
                <div className="space-y-3">
                  <div className="relative flex h-[210px] sm:h-[224px] w-full items-center justify-center bg-[#f4f2ee] border border-[#1b2e44]/12 p-3 overflow-hidden">
                    <img
                      src={activeResult.dataUrl}
                      alt="Captured garment preview"
                      className={`max-h-full max-w-full object-contain ${useCutout ? 'garment-cutout' : ''}`}
                    />
                  </div>

                  {cutoutResult?.cutoutApplied && (
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="text-[#4f5d6d]">Plain background removed</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          className="ed-chip min-h-[36px] text-[13px]"
                          data-active={useCutout}
                          onClick={() => setUseCutout(true)}
                        >
                          Cutout
                        </button>
                        <button
                          type="button"
                          className="ed-chip min-h-[36px] text-[13px]"
                          data-active={!useCutout}
                          onClick={() => setUseCutout(false)}
                        >
                          Original
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 border-t border-[#1b2e44]/12 pt-3">
                    <ColorField
                      id="cam-col"
                      label="Colour (editable)"
                      value={meta.color}
                      onChange={(val) => {
                        touchedRef.current.color = true;
                        setMeta((prev) => ({ ...prev, color: val }));
                      }}
                      onDetect={
                        profileId && originalResult?.dataUrl
                          ? () => runGeminiDetection(originalResult.dataUrl, { forceApply: true })
                          : undefined
                      }
                      detecting={aiDetecting}
                      detectLabel={aiStatus.tone === 'ok' ? 'Re-detect' : 'Detect with Gemini'}
                      statusText={aiStatus.text}
                      statusTone={aiStatus.tone}
                    />

                    {mode === 'add' && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="cam-name" className="block text-[12px] text-[#4f5d6d] mb-1">
                              Piece name (optional)
                            </label>
                            <input
                              id="cam-name"
                              className="ed-input"
                              value={meta.name}
                              onChange={(e) => {
                                touchedRef.current.name = true;
                                setMeta({ ...meta, name: e.target.value });
                              }}
                              placeholder={fallbackPieceName(meta.color, meta.category)}
                            />
                          </div>
                          <div>
                            <label htmlFor="cam-cat" className="block text-[12px] text-[#4f5d6d] mb-1">Category</label>
                            <select
                              id="cam-cat"
                              className="ed-input"
                              value={meta.category}
                              onChange={(e) => {
                                touchedRef.current.category = true;
                                setMeta({ ...meta, category: e.target.value });
                              }}
                            >
                              {SIMPLE_CATEGORY_OPTIONS.map((c) => (
                                <option key={c.value} value={c.value}>{c.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[12px] text-[#4f5d6d]">Fabric</span>
                            <span className="text-[12px] text-[#4f5d6d]">
                              Style:{' '}
                              <strong className="font-medium text-[#1b2e44]">
                                {getDefaultStyleAndFormality(meta.category, meta.fabric).label}
                              </strong>
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {SIMPLE_FABRIC_OPTIONS.map((fab) => (
                              <button
                                key={fab}
                                type="button"
                                className="ed-chip min-h-[36px] text-[13px]"
                                data-active={meta.fabric === fab}
                                onClick={() => {
                                  touchedRef.current.fabric = true;
                                  setMeta((prev) => ({
                                    ...prev,
                                    fabric: fab,
                                  }));
                                }}
                              >
                                {fab}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={saving}
                      className="btn-primary w-full"
                      onClick={() => handleCommit(false)}
                    >
                      {saving
                        ? 'Saving...'
                        : mode === 'replace'
                          ? 'Save photo'
                          : 'Save piece'}
                    </button>
                    <div className="flex gap-2.5">
                      {mode === 'add' && (
                        <button
                          type="button"
                          disabled={saving}
                          className="btn-secondary flex-1"
                          onClick={() => handleCommit(true)}
                        >
                          Save &amp; take another
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        className="btn-secondary flex-1"
                        onClick={resetCapture}
                      >
                        <RotateCcw size={15} />
                        Retake
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Live camera viewfinder state */}
              {!processing && !capturedFile && (cameraState === 'live' || cameraState === 'starting') && (
                <div className="space-y-4">
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#1b2e44]">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
                    />
                    {flash && <div className="absolute inset-0 bg-white/80 pointer-events-none" />}

                    {/* Subtle garment framing corners */}
                    <div className="pointer-events-none absolute inset-6" aria-hidden="true">
                      <span className="absolute top-0 left-0 h-6 w-6 border-t-2 border-l-2 border-[#eeecea]/85" />
                      <span className="absolute top-0 right-0 h-6 w-6 border-t-2 border-r-2 border-[#eeecea]/85" />
                      <span className="absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2 border-[#eeecea]/85" />
                      <span className="absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2 border-[#eeecea]/85" />
                    </div>

                    {cameraState === 'starting' && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#1b2e44]/75 text-[14px] text-[#eeecea]">
                        Starting camera...
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 px-2">
                    <button
                      type="button"
                      className="btn-secondary min-h-[44px] px-3.5 text-[13px]"
                      onClick={() => galleryRef.current?.click()}
                    >
                      <ImageIcon size={16} />
                      Gallery
                    </button>

                    <button
                      type="button"
                      onClick={handleShutter}
                      disabled={cameraState !== 'live'}
                      aria-label="Capture photo"
                      className="flex h-[64px] w-[64px] items-center justify-center rounded-full border-2 border-[#1b2e44] bg-transparent p-1 transition-transform active:scale-95 disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1b2e44] focus-visible:outline-offset-2"
                    >
                      <span className="h-full w-full rounded-full bg-[#1b2e44]" />
                    </button>

                    <button
                      type="button"
                      className="btn-secondary min-h-[44px] px-3.5 text-[13px]"
                      onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                      aria-label="Switch camera"
                    >
                      <SwitchCamera size={16} />
                      Flip
                    </button>
                  </div>

                  <p className="text-center text-[12px] text-[#4f5d6d]">
                    Frame one piece against a plain light wall or sheet for automatic cutout.
                  </p>
                </div>
              )}

              {/* Plain-HTTP / permission fallback using native phone camera app */}
              {!processing && !capturedFile && cameraState === 'fallback' && (
                <div className="space-y-5 bg-[#f4f2ee] border border-[#1b2e44]/12 p-6">
                  <div className="flex items-start gap-3">
                    <Camera size={22} className="shrink-0 text-[#1b2e44] mt-0.5" />
                    <div className="space-y-1.5">
                      <h3 className="font-display text-[26px] leading-tight text-[#1b2e44]">
                        Use your phone camera
                      </h3>
                      <p className="text-[14px] text-[#4f5d6d] leading-relaxed">
                        {fallbackCopy}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      className="btn-primary w-full"
                      onClick={() => nativeCameraRef.current?.click()}
                    >
                      <Camera size={17} />
                      Open phone camera
                    </button>
                    <button
                      type="button"
                      className="btn-secondary w-full"
                      onClick={() => galleryRef.current?.click()}
                    >
                      <ImageIcon size={17} />
                      Choose from gallery
                    </button>
                    {fallbackReason !== 'http' && (
                      <button
                        type="button"
                        className="ed-link self-center text-[13px]"
                        onClick={() => startLiveCamera(facingMode)}
                      >
                        Try live camera again
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
    document.body
  );
}

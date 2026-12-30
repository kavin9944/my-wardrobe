import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Camera, CheckCircle2, RotateCcw, Send, SwitchCamera, Video } from 'lucide-react';
import {
  SIMPLE_CATEGORY_OPTIONS,
  SIMPLE_FABRIC_OPTIONS,
  SIMPLE_SHOE_STYLE_OPTIONS,
  displayCategoryLabel,
  getDefaultStyleAndFormality,
  normalizeColorName,
  normalizeSimpleCategory,
  normalizeSimpleFabric,
  resolveColorHex,
} from '@shared/styles.js';
import { api } from '../lib/api.js';
import { processGarmentImage } from '../lib/cutout.js';
import { ColorField } from '../components/ColorField.jsx';

export function CapturePage() {
  const { token } = useParams();
  const nativeCameraRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const analysisSeqRef = useRef(0);
  const touchedRef = useRef({ color: false, category: false, name: false, fabric: false });

  const [sessionState, setSessionState] = useState('loading'); // 'loading' | 'ready' | 'closed' | 'error'
  const [profileName, setProfileName] = useState('');
  const [geminiConnected, setGeminiConnected] = useState(false);
  const [closedMsg, setClosedMsg] = useState('');
  const [photoCount, setPhotoCount] = useState(0);
  const [uploadedItems, setUploadedItems] = useState([]);

  // Viewfinder (optional — only when HTTPS/localhost secure context allows getUserMedia)
  const canUseLiveViewfinder =
    typeof window !== 'undefined' &&
    Boolean(window.isSecureContext) &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const [liveOpen, setLiveOpen] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');

  // Capture & upload pipeline state
  const [processing, setProcessing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [aiDetecting, setAiDetecting] = useState(false);
  const [aiStatus, setAiStatus] = useState({ text: '', tone: 'muted' });

  const [capturedFile, setCapturedFile] = useState(null);
  const [cutoutResult, setCutoutResult] = useState(null);
  const [originalResult, setOriginalResult] = useState(null);
  const [useCutout, setUseCutout] = useState(true);
  const [meta, setMeta] = useState({
    name: '',
    category: 'top',
    color: 'navy',
    secondaryColor: '',
    fabric: 'Cotton',
    shoeStyle: 'Formal',
  });

  const stopLiveStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .getCaptureStatus(token)
      .then((res) => {
        if (cancelled) return;
        setProfileName(res.profileName || 'your');
        setPhotoCount(res.photoCount || 0);
        setGeminiConnected(Boolean(res.geminiConnected));
        setSessionState('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setClosedMsg(err?.message || 'This camera link is invalid or expired.');
        setSessionState('closed');
      });
    return () => {
      cancelled = true;
      stopLiveStream();
    };
  }, [token, stopLiveStream]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const startViewfinder = async (preferredFacing = facingMode) => {
    stopLiveStream();
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: preferredFacing }, width: { ideal: 1280 }, height: { ideal: 1600 } },
        audio: false,
      });
      streamRef.current = stream;
      setLiveOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      stopLiveStream();
      setLiveOpen(false);
      setError('Live viewfinder was blocked — use "Snap photo with rear camera" below.');
    }
  };

  useEffect(() => {
    if (liveOpen && videoRef.current && streamRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [liveOpen]);

  const runGeminiAnalyze = useCallback(
    async (imageDataUrl, { forceApply = false } = {}) => {
      if (!token || !imageDataUrl) return;
      const seq = analysisSeqRef.current + 1;
      analysisSeqRef.current = seq;
      setAiDetecting(true);
      setAiStatus({ text: 'Identifying colour with Gemini...', tone: 'muted' });
      try {
        const res = await api.analyzeCapturePhoto(token, imageDataUrl);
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
            touchedRef.current = { color: false, category: false, name: false, fabric: false };
          }
          setAiStatus({ text: `Detected by Gemini — edit anytime`, tone: 'ok' });
        } else if (res?.reason === 'not_connected') {
          setAiStatus({ text: 'Local colour estimate — edit anytime', tone: 'muted' });
        } else {
          setAiStatus({ text: res?.error || 'Could not reach Gemini — edit colour manually.', tone: 'error' });
        }
      } catch (err) {
        if (analysisSeqRef.current !== seq) return;
        if (err?.status === 401 || err?.status === 403) {
          setClosedMsg(err.message);
          setSessionState('closed');
          return;
        }
        setAiStatus({ text: err?.message || 'Colour check failed — edit manually.', tone: 'error' });
      } finally {
        if (analysisSeqRef.current === seq) setAiDetecting(false);
      }
    },
    [token]
  );

  const resetPreview = () => {
    analysisSeqRef.current += 1;
    touchedRef.current = { color: false, category: false, name: false, fabric: false };
    setCapturedFile(null);
    setCutoutResult(null);
    setOriginalResult(null);
    setUseCutout(true);
    setAiDetecting(false);
    setAiStatus({ text: '', tone: 'muted' });
    setError('');
    setMeta({ name: '', category: 'top', color: 'navy', secondaryColor: '', fabric: 'Cotton' });
  };

  const handleFilePicked = async (file) => {
    if (!file || !file.type.startsWith('image/')) {
      setError('Please capture or choose a valid image.');
      return;
    }
    stopLiveStream();
    setLiveOpen(false);
    setProcessing(true);
    setError('');
    touchedRef.current = { color: false, category: false, name: false, fabric: false };
    try {
      // Downscale large phone photos to max 1600px on canvas + run cutout & rich color detection
      const [withCutout, withoutCutout] = await Promise.all([
        processGarmentImage(file, { skipCutout: false, maxDim: 1600 }),
        processGarmentImage(file, { skipCutout: true, maxDim: 1600 }),
      ]);
      setCapturedFile(file);
      setCutoutResult(withCutout);
      setOriginalResult(withoutCutout);
      setUseCutout(Boolean(withCutout.cutoutApplied));
      setMeta({
        name: '',
        category: normalizeSimpleCategory(withCutout.suggestedCategory),
        color: withCutout.detectedColor || 'navy',
        secondaryColor: withCutout.detectedSecondaryColor || '',
        fabric: normalizeSimpleFabric(withCutout.suggestedFabric) || 'Cotton',
      });
      setProcessing(false);
      if (geminiConnected) {
        runGeminiAnalyze(withoutCutout.dataUrl);
      } else {
        setAiStatus({ text: 'Local colour estimate — edit anytime', tone: 'muted' });
      }
    } catch (err) {
      setProcessing(false);
      setError(err?.message || 'Could not process that photo.');
    }
  };

  const handleViewfinderSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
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
        if (!blob) return;
        handleFilePicked(new File([blob], `phone-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9
    );
  };

  const activeResult = useCutout ? cutoutResult : originalResult;

  const handleSend = async () => {
    if (!activeResult?.dataUrl) return;
    setSending(true);
    setError('');
    try {
      const cleanColor = normalizeColorName(meta.color) || 'navy';
      const isShoes = meta.category === 'shoes';
      const res = await api.uploadCapturePhoto(token, {
        imageDataUrl: activeResult.dataUrl,
        name: meta.name.trim() || undefined,
        category: meta.category,
        color: cleanColor,
        secondaryColor: normalizeColorName(meta.secondaryColor) || undefined,
        fabric: isShoes ? null : (meta.fabric || null),
        shoeStyle: isShoes ? meta.shoeStyle : undefined,
      });
      setPhotoCount(res.photoCount || uploadedItems.length + 1);
      setUploadedItems((prev) => [res.garment, ...prev]);
      setToast(`Sent ${res.garment.name} to desktop`);
      resetPreview();
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        setClosedMsg(err.message);
        setSessionState('closed');
        return;
      }
      setError(err?.message || 'Could not send photo. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleDisconnect = async () => {
    stopLiveStream();
    try {
      await api.disconnectCapturePhone(token);
    } catch {
      // ignore
    }
    setClosedMsg('You disconnected this phone camera link.');
    setSessionState('closed');
  };

  if (sessionState === 'loading') {
    return (
      <div className="min-h-screen bg-[#eeecea] flex items-center justify-center px-6 text-[#1b2e44]">
        <p className="font-display text-[32px] animate-pulse">Connecting to My Wardrobe…</p>
      </div>
    );
  }

  if (sessionState === 'closed') {
    return (
      <div className="min-h-screen bg-[#eeecea] flex items-center justify-center px-6 py-12 text-[#1b2e44]">
        <div className="w-full max-w-[420px] bg-[#f4f2ee] border border-[#1b2e44]/14 p-7 text-center space-y-3">
          <Camera size={28} className="mx-auto text-[#4f5d6d]" />
          <h1 className="font-display text-[34px] leading-tight text-[#1b2e44]">Link ended</h1>
          <p className="text-[14px] text-[#4f5d6d] leading-relaxed">
            {closedMsg || 'This camera link has expired. Scan a new QR code on your computer.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#eeecea] text-[#1b2e44] flex flex-col">
      {/* Compact mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3.5 bg-[#eeecea] border-b border-[#1b2e44]/12">
        <div className="min-w-0">
          <p className="text-[11px] font-mono-meta uppercase tracking-wide text-[#4f5d6d]">
            My Wardrobe · Phone camera
          </p>
          <p className="text-[15px] font-medium text-[#1b2e44] truncate">
            Adding to {profileName}&apos;s closet
          </p>
        </div>
        <button
          type="button"
          onClick={handleDisconnect}
          className="btn-secondary min-h-[38px] px-3 text-[13px] text-[#8f2d26] border-[#8f2d26]/30 shrink-0"
        >
          Disconnect
        </button>
      </header>

      <main className="flex-1 w-full max-w-[480px] mx-auto px-4 py-5 space-y-5">
        {toast && (
          <div
            role="status"
            className="flex items-center gap-2 bg-[#1b2e44] text-[#eeecea] px-3.5 py-2.5 text-[13px] rounded-[2px]"
          >
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {error && (
          <p role="alert" className="bg-white border border-[#8f2d26]/30 px-3.5 py-2.5 text-[13px] text-[#8f2d26]">
            {error}
          </p>
        )}

        {/* Hidden native rear camera input (works reliably over HTTP LAN & HTTPS) */}
        <input
          ref={nativeCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) handleFilePicked(file);
          }}
        />

        {processing ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 bg-[#f4f2ee] border border-[#1b2e44]/12">
            <Camera size={26} className="text-[#1b2e44] animate-pulse" />
            <p className="text-[14px] text-[#4f5d6d]">Compressing &amp; cutting out background…</p>
          </div>
        ) : capturedFile && activeResult ? (
          /* Preview & quick edit -> Send to Desktop & Snap Next */
          <div className="space-y-4">
            <div className="flex h-[250px] w-full items-center justify-center bg-[#f4f2ee] border border-[#1b2e44]/12 p-4">
              <img
                src={activeResult.dataUrl}
                alt="Garment preview"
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

            <div className="space-y-3 bg-[#f4f2ee] border border-[#1b2e44]/12 p-4">
              <ColorField
                id="mob-col"
                label="Colour (editable)"
                value={meta.color}
                onChange={(val) => {
                  touchedRef.current.color = true;
                  setMeta((prev) => ({ ...prev, color: val }));
                }}
                onDetect={
                  geminiConnected && originalResult?.dataUrl
                    ? () => runGeminiAnalyze(originalResult.dataUrl, { forceApply: true })
                    : undefined
                }
                detecting={aiDetecting}
                detectLabel={aiStatus.tone === 'ok' ? 'Re-detect' : 'Detect with Gemini'}
                statusText={aiStatus.text}
                statusTone={aiStatus.tone}
              />

              <div>
                <span className="block text-[12px] text-[#4f5d6d] mb-1.5">Category</span>
                <div className="flex flex-wrap gap-1.5">
                  {SIMPLE_CATEGORY_OPTIONS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className="ed-chip min-h-[36px] text-[13px]"
                      data-active={meta.category === c.value}
                      onClick={() => {
                        touchedRef.current.category = true;
                        setMeta((prev) => ({ ...prev, category: c.value }));
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="mob-name" className="block text-[12px] text-[#4f5d6d] mb-1">
                  Name (optional)
                </label>
                <input
                  id="mob-name"
                  className="ed-input"
                  value={meta.name}
                  onChange={(e) => {
                    touchedRef.current.name = true;
                    setMeta((prev) => ({ ...prev, name: e.target.value }));
                  }}
                  placeholder={`e.g. ${meta.color ? meta.color.charAt(0).toUpperCase() + meta.color.slice(1) : 'New'} ${displayCategoryLabel(meta.category).toLowerCase()}`}
                />
              </div>

              <div>
                {meta.category === 'shoes' ? (
                  <>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[12px] text-[#4f5d6d]">Style</span>
                      <span className="text-[12px] text-[#4f5d6d]">
                        Paired with:{' '}
                        <strong className="font-medium text-[#1b2e44]">
                          {meta.shoeStyle === 'Casual' ? 'Jean / Casual outfits' : 'Cotton / Formal outfits'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {SIMPLE_SHOE_STYLE_OPTIONS.map((st) => (
                        <button
                          key={st}
                          type="button"
                          className="ed-chip min-h-[34px] text-[12.5px]"
                          data-active={meta.shoeStyle === st}
                          onClick={() => setMeta((prev) => ({ ...prev, shoeStyle: st }))}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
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
                          className="ed-chip min-h-[34px] text-[12.5px]"
                          data-active={meta.fabric === fab}
                          onClick={() => {
                            touchedRef.current.fabric = true;
                            setMeta((prev) => ({ ...prev, fabric: fab }));
                          }}
                        >
                          {fab}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={sending}
                onClick={handleSend}
                className="btn-primary w-full min-h-[52px] text-[15px]"
              >
                <Send size={17} />
                {sending ? 'Sending to desktop…' : 'Send to Desktop & Snap Next'}
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={resetPreview}
                className="btn-secondary w-full min-h-[44px]"
              >
                <RotateCcw size={15} />
                Retake photo
              </button>
            </div>
          </div>
        ) : liveOpen ? (
          /* Optional live viewfinder (HTTPS/localhost only) */
          <div className="space-y-4">
            <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#1b2e44]">
              <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-6" aria-hidden="true">
                <span className="absolute top-0 left-0 h-6 w-6 border-t-2 border-l-2 border-[#eeecea]/85" />
                <span className="absolute top-0 right-0 h-6 w-6 border-t-2 border-r-2 border-[#eeecea]/85" />
                <span className="absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2 border-[#eeecea]/85" />
                <span className="absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2 border-[#eeecea]/85" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 px-2">
              <button
                type="button"
                className="btn-secondary min-h-[44px] px-3 text-[13px]"
                onClick={() => {
                  stopLiveStream();
                  setLiveOpen(false);
                }}
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleViewfinderSnap}
                aria-label="Capture garment photo"
                className="flex h-[64px] w-[64px] items-center justify-center rounded-full border-2 border-[#1b2e44] p-1 cursor-pointer active:scale-95"
              >
                <span className="h-full w-full rounded-full bg-[#1b2e44]" />
              </button>
              <button
                type="button"
                className="btn-secondary min-h-[44px] px-3 text-[13px]"
                onClick={() => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  startViewfinder(next);
                }}
              >
                <SwitchCamera size={16} />
                Flip
              </button>
            </div>
          </div>
        ) : (
          /* Ready-to-snap primary view */
          <div className="space-y-4">
            <div className="bg-[#f4f2ee] border border-[#1b2e44]/12 p-6 text-center space-y-4">
              <Camera size={34} className="mx-auto text-[#1b2e44]" />
              <div className="space-y-1">
                <h1 className="font-display text-[36px] leading-none text-[#1b2e44]">
                  Snap your clothes
                </h1>
                <p className="text-[14px] text-[#4f5d6d]">
                  One piece per photo on a plain light wall or bedsheet. Items appear live on your computer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => nativeCameraRef.current?.click()}
                className="btn-primary w-full min-h-[56px] text-[16px]"
              >
                <Camera size={20} />
                Snap photo with rear camera
              </button>
              {canUseLiveViewfinder && (
                <button
                  type="button"
                  onClick={() => startViewfinder('environment')}
                  className="btn-secondary w-full min-h-[46px] text-[14px]"
                >
                  <Video size={17} />
                  Live viewfinder
                </button>
              )}
            </div>
          </div>
        )}

        {/* Compact uploaded session list */}
        {(photoCount > 0 || uploadedItems.length > 0) && (
          <section className="border-t border-[#1b2e44]/12 pt-4 space-y-2.5">
            <p className="text-[12px] font-medium text-[#4f5d6d]">
              Uploaded in this session: {photoCount} item{photoCount === 1 ? '' : 's'}
            </p>
            <div className="space-y-2">
              {uploadedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 bg-[#f4f2ee] border border-[#1b2e44]/10 p-2.5"
                >
                  <div className="h-[46px] w-[42px] shrink-0 bg-white border border-[#1b2e44]/10 flex items-center justify-center p-1">
                    {item.imagePath && (
                      <img src={item.imagePath} alt={item.name} className="max-h-full max-w-full object-contain" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium text-[#1b2e44] truncate">{item.name}</p>
                    <div className="flex items-center gap-1.5 text-[12px] text-[#4f5d6d] capitalize">
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-[#1b2e44]/20 shrink-0"
                        style={{ backgroundColor: resolveColorHex(item.color) }}
                        aria-hidden="true"
                      />
                      <span>{[item.color, displayCategoryLabel(item.category)].filter(Boolean).join(' · ')}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

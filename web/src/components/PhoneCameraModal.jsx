import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Check, Copy, RefreshCw, Smartphone, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { displayCategoryLabel, displayFabricLabel, resolveColorHex } from '@shared/styles.js';
import { GarmentThumb } from './GarmentCard.jsx';

function formatRemaining(expiresAt) {
  if (!expiresAt) return '20:00';
  const diffSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PhoneCameraModal({
  open,
  profile,
  onClose,
  onGarmentAdded,
  onEditGarment,
  onToast,
}) {
  const [session, setSession] = useState(null);
  const [selectedUrl, setSelectedUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [status, setStatus] = useState('creating'); // 'creating' | 'waiting' | 'connected' | 'closed' | 'error'
  const [closedReason, setClosedReason] = useState('');
  const [incoming, setIncoming] = useState([]);
  const [remaining, setRemaining] = useState('20:00');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const sessionIdRef = useRef(null);
  const eventSourceRef = useRef(null);

  const cleanupStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  const revokeCurrentSession = useCallback(async () => {
    const sid = sessionIdRef.current;
    sessionIdRef.current = null;
    cleanupStream();
    if (!sid) return;
    try {
      await api.closeCaptureSession(sid);
    } catch {
      // ignore if already revoked/expired
    }
  }, [cleanupStream]);

  const startNewSession = useCallback(async () => {
    if (!profile?.id) return;
    cleanupStream();
    if (sessionIdRef.current) {
      const oldId = sessionIdRef.current;
      sessionIdRef.current = null;
      api.closeCaptureSession(oldId).catch(() => {});
    }

    setStatus('creating');
    setClosedReason('');
    setError('');
    setQrDataUrl('');
    setCopied(false);

    try {
      const created = await api.createCaptureSession(profile.id);
      sessionIdRef.current = created.sessionId;
      setSession(created);
      setSelectedUrl(created.recommendedUrl);
      setRemaining(formatRemaining(created.expiresAt));
      setStatus('waiting');

      const es = new EventSource(`/api/capture-sessions/${encodeURIComponent(created.sessionId)}/events`, {
        withCredentials: true,
      });
      eventSourceRef.current = es;

      es.addEventListener('ready', (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.status && data.status !== 'active') {
            setStatus('closed');
            setClosedReason(data.status);
          } else if (data.connectedAt) {
            setStatus('connected');
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener('phone_connected', () => {
        setStatus((prev) => (prev === 'closed' ? prev : 'connected'));
      });

      es.addEventListener('garment_added', (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data?.garment) {
            setStatus('connected');
            setIncoming((prev) => {
              if (prev.some((g) => g.id === data.garment.id)) return prev;
              return [data.garment, ...prev];
            });
            onGarmentAdded?.(data.garment);
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener('session_closed', (ev) => {
        let reason = 'revoked';
        try {
          const data = JSON.parse(ev.data);
          reason = data.reason || reason;
        } catch {
          // ignore
        }
        setStatus('closed');
        setClosedReason(reason);
        sessionIdRef.current = null;
        cleanupStream();
      });

      es.onerror = () => {
        // EventSource auto-reconnects on transient hiccups; keep quiet unless closed
      };
    } catch (err) {
      setStatus('error');
      setError(err?.message || 'Could not start phone camera session.');
    }
  }, [profile?.id, cleanupStream, onGarmentAdded]);

  // Start a session whenever opened; clean up on close/unmount
  useEffect(() => {
    if (!open) {
      cleanupStream();
      if (sessionIdRef.current) {
        const sid = sessionIdRef.current;
        sessionIdRef.current = null;
        api.closeCaptureSession(sid).catch(() => {});
      }
      setSession(null);
      setSelectedUrl('');
      setQrDataUrl('');
      setIncoming([]);
      setStatus('creating');
      setError('');
      setClosedReason('');
      return undefined;
    }
    startNewSession();
    return () => {
      cleanupStream();
    };
  }, [open, profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Generate local QR code whenever selected URL changes (no external API calls)
  useEffect(() => {
    if (!selectedUrl) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(selectedUrl, {
      margin: 1,
      width: 260,
      errorCorrectionLevel: 'M',
      color: { dark: '#1b2e44', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUrl]);

  // Expiry countdown timer
  useEffect(() => {
    if (!open || !session?.expiresAt || status === 'closed') return undefined;
    const tick = () => setRemaining(formatRemaining(session.expiresAt));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [open, session?.expiresAt, status]);

  // Close on Escape
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleCopy = async () => {
    if (!selectedUrl) return;
    try {
      await navigator.clipboard.writeText(selectedUrl);
      setCopied(true);
      onToast?.('Copied camera link');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast?.('Select the link below to copy it');
    }
  };

  const handleDisconnect = async () => {
    await revokeCurrentSession();
    setStatus('closed');
    setClosedReason('revoked_by_desktop');
    onToast?.('Phone camera disconnected');
  };

  if (!open || typeof document === 'undefined') return null;

  const badgeText = (() => {
    if (status === 'creating') return 'Starting secure camera link…';
    if (status === 'error') return 'Could not start session';
    if (status === 'closed') {
      if (closedReason === 'disconnected_by_phone') return 'Disconnected from phone';
      if (closedReason === 'expired') return 'Link expired';
      return 'Session disconnected';
    }
    if (incoming.length > 0) {
      return `${incoming.length} item${incoming.length === 1 ? '' : 's'} added`;
    }
    if (status === 'connected') return 'Phone connected';
    return 'Waiting for phone to scan…';
  })();

  const dotColor =
    status === 'connected'
      ? 'bg-[#2a6f4b]'
      : status === 'closed' || status === 'error'
        ? 'bg-[#8f2d26]'
        : 'bg-[#c99a2e]';

  const lanUrls = session?.lanUrls || [];

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1b2e44]/55 p-3 sm:p-5"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Use phone camera"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-[540px] flex-col overflow-y-auto bg-[#eeecea] border border-[#1b2e44]/20 shadow-2xl"
      >
        <div className="flex items-start justify-between px-6 py-4 border-b border-[#1b2e44]/12">
          <div>
            <h2 className="font-display text-[32px] leading-none text-[#1b2e44]">
              Use phone camera
            </h2>
            <p className="text-[13px] text-[#4f5d6d] mt-1">
              Scan with your phone to add clothes straight into {profile?.name || 'your'}&apos;s closet.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close phone camera modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#1b2e44] hover:bg-[#1b2e44]/5 rounded-[2px] cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* Status bar */}
          <div className="flex items-center justify-between gap-3 bg-[#f4f2ee] border border-[#1b2e44]/12 px-3.5 py-2.5 text-[13px]">
            <span className="inline-flex items-center gap-2 font-medium text-[#1b2e44]" aria-live="polite">
              <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} aria-hidden="true" />
              {badgeText}
            </span>
            {status !== 'closed' && status !== 'error' && session && (
              <span className="font-mono-meta text-[12px] text-[#4f5d6d]">
                Expires in {remaining}
              </span>
            )}
          </div>

          {error && (
            <p className="border border-[#8f2d26]/30 bg-white px-3 py-2 text-[13px] text-[#8f2d26]" role="alert">
              {error}
            </p>
          )}

          {/* QR Code & controls */}
          {status !== 'closed' ? (
            <div className="flex flex-col items-center gap-3">
              <div className="flex h-[240px] w-[240px] items-center justify-center bg-white border border-[#1b2e44]/15 p-3">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR code to open My Wardrobe camera on your phone"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Smartphone size={28} className="text-[#4f5d6d] animate-pulse" />
                )}
              </div>

              <p className="text-[12.5px] text-[#4f5d6d] text-center">
                Keep your phone and computer on the same Wi-Fi network.
              </p>

              {/* Copyable URL */}
              {selectedUrl && (
                <div className="flex w-full items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={selectedUrl}
                    aria-label="Phone camera link"
                    onFocus={(e) => e.target.select()}
                    className="ed-input font-mono-meta text-[12px] min-h-[40px] bg-[#f4f2ee]"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="btn-secondary min-h-[40px] px-3 text-[13px] shrink-0"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}

              {/* Expandable LAN IP Switcher when multiple network interfaces exist */}
              {lanUrls.length > 1 && (
                <details className="w-full text-[12.5px] text-[#4f5d6d]">
                  <summary className="cursor-pointer select-none hover:text-[#1b2e44] py-1">
                    QR not opening on phone? Switch network address ({lanUrls.length} detected)
                  </summary>
                  <select
                    aria-label="Select local network address"
                    className="ed-input mt-1.5 min-h-[38px] text-[13px]"
                    value={selectedUrl}
                    onChange={(e) => setSelectedUrl(e.target.value)}
                  >
                    {lanUrls.map((entry) => (
                      <option key={entry.url} value={entry.url}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </details>
              )}
            </div>
          ) : (
            <div className="border border-[#1b2e44]/14 bg-[#f4f2ee] p-5 text-center space-y-2">
              <p className="font-display text-[24px] text-[#1b2e44]">Camera link closed</p>
              <p className="text-[13px] text-[#4f5d6d]">
                The previous phone link is revoked and can no longer upload photos.
              </p>
            </div>
          )}

          {/* Live incoming strip */}
          {incoming.length > 0 && (
            <div className="border-t border-[#1b2e44]/12 pt-4 space-y-2.5">
              <p className="text-[12px] font-medium text-[#1b2e44]">
                Added from phone ({incoming.length})
              </p>
              <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                {incoming.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 bg-[#f4f2ee] border border-[#1b2e44]/10 p-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-[52px] w-[46px] shrink-0 bg-white border border-[#1b2e44]/10 flex items-center justify-center p-1">
                        <GarmentThumb garment={g} className="h-full w-full" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-[#1b2e44] truncate">{g.name}</p>
                        <div className="flex items-center gap-1.5 text-[12px] text-[#4f5d6d] capitalize">
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-[#1b2e44]/20 shrink-0"
                            style={{ backgroundColor: resolveColorHex(g.color) }}
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {[g.color, displayCategoryLabel(g.category), displayFabricLabel(g.fabric)].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ed-link text-[12.5px] shrink-0"
                      onClick={() => onEditGarment?.(g)}
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1b2e44]/12 pt-4">
            <button
              type="button"
              onClick={startNewSession}
              disabled={status === 'creating'}
              className="btn-secondary min-h-[40px] px-4 text-[13px]"
            >
              <RefreshCw size={14} />
              New QR
            </button>
            <div className="flex items-center gap-3">
              {status !== 'closed' && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="text-[13px] text-[#8f2d26] hover:underline px-2 py-1.5 cursor-pointer"
                >
                  Disconnect
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="btn-primary min-h-[40px] px-4 text-[13px]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Layers, Lock, RefreshCw, Sun, ThermometerSnowflake, Umbrella } from 'lucide-react';
import { displayCategoryLabel, displayFabricLabel, displayShoeStyle, resolveColorHex } from '@shared/styles.js';
import { api } from '../lib/api.js';
import { GarmentThumb } from '../components/GarmentCard.jsx';

function formatPrettyDate(isoDate) {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T12:00:00Z`);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function TomorrowPieceCard({ garment, slotLabel }) {
  const isShoe = garment.category === 'shoes';
  const badge = isShoe ? displayShoeStyle(garment) : (displayFabricLabel(garment.fabric) || 'Cotton');
  const category = displayCategoryLabel(garment.category);
  return (
    <article className="bg-[#f4f2ee] border border-[#1b2e44]/12 p-5 flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between text-[12px] text-[#4f5d6d]">
        <span className="font-mono-meta uppercase tracking-wide">{slotLabel}</span>
        <span className="rounded-[2px] border border-[#1b2e44]/18 bg-[#eeecea] px-2 py-0.5 font-medium text-[#1b2e44]">
          {badge}
        </span>
      </div>

      <div className="flex h-[220px] sm:h-[250px] w-full items-center justify-center p-2">
        <GarmentThumb garment={garment} className="h-full w-full" />
      </div>

      <div className="border-t border-[#1b2e44]/10 pt-3">
        <h2 className="font-display text-[26px] leading-tight text-[#1b2e44]">
          {garment.name}
        </h2>
        <div className="mt-1 flex items-center gap-2 text-[13px] text-[#4f5d6d] capitalize">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full border border-[#1b2e44]/25 shrink-0"
            style={{ backgroundColor: resolveColorHex(garment.color) }}
          />
          <span>{[garment.color, badge, category].filter(Boolean).join(' · ')}</span>
        </div>
      </div>
    </article>
  );
}

export function TomorrowPage({ profile, onToast }) {
  const navigate = useNavigate();
  const [tomorrow, setTomorrow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadTomorrow = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getTomorrow(profile.id);
      setTomorrow(res.tomorrow);
    } catch (err) {
      setError(err?.message || 'Could not load tomorrow’s outfit.');
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    loadTomorrow();
  }, [loadTomorrow]);

  const handleShuffle = async () => {
    if (!profile?.id) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.shuffleTomorrow(profile.id);
      setTomorrow(res.tomorrow);
      onToast?.('Picked another outfit for tomorrow');
    } catch (err) {
      setError(err?.message || 'Could not pick another outfit.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (!profile?.id || !tomorrow?.garmentIds?.length) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.saveTomorrow(profile.id, { garmentIds: tomorrow.garmentIds });
      setTomorrow(res.tomorrow);
      onToast?.('Saved for tomorrow');
    } catch (err) {
      setError(err?.message || 'Could not save tomorrow’s outfit.');
    } finally {
      setBusy(false);
    }
  };

  const isSaved = tomorrow?.status === 'saved';
  const hasPair = Boolean(tomorrow?.shirt && tomorrow?.pant);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono-meta text-[12px] uppercase tracking-wide text-[#4f5d6d] mb-1">
            Tomorrow{tomorrow?.date ? ` · ${formatPrettyDate(tomorrow.date)}` : ''}
          </p>
          <h1 className="font-display text-[56px] md:text-[64px] leading-none text-[#1b2e44]">
            {tomorrow?.weekday || 'Tomorrow'},{' '}
            <span className="italic font-normal">{isSaved ? 'locked' : 'ready'}</span>
          </h1>
          {tomorrow?.rationale && (
            <p className="mt-3 text-[14.5px] text-[#4f5d6d] max-w-[54ch]">
              {tomorrow.rationale}
            </p>
          )}
          {tomorrow?.isHoliday && (
            <p className="mt-2 inline-flex w-fit rounded-[2px] border border-[#1b2e44]/20 bg-[#f4f2ee] px-2.5 py-1 text-[12px] font-medium text-[#1b2e44]">
              Sunday holiday — skipped in Calendar auto-fill.
            </p>
          )}
          {Array.isArray(tomorrow?.essentials) && tomorrow.essentials.length > 0 && (
            <div className="mt-3 max-w-[54ch] border border-[#1b2e44]/14 bg-[#f4f2ee] p-3 space-y-1.5" aria-label="Weather extras for tomorrow">
              <p className="font-mono-meta text-[11px] uppercase tracking-wide text-[#4f5d6d]">
                Weather extras{tomorrow.essentials.some((e) => e.ai) ? ' · AI' : ''}
              </p>
              <ul className="space-y-1">
                {tomorrow.essentials.map((extra, idx) => {
                  const Icon =
                    extra.kind === 'umbrella'
                      ? Umbrella
                      : extra.kind === 'sweater'
                        ? ThermometerSnowflake
                        : extra.kind === 'sun'
                          ? Sun
                          : Layers;
                  return (
                    <li key={`${extra.item}-${idx}`} className="flex items-start gap-2 text-[13px] text-[#1b2e44]">
                      <Icon size={14} className="shrink-0 mt-0.5 text-[#1b2e44]" />
                      <span>
                        <strong className="font-medium">{extra.item}</strong>
                        {extra.reason ? <span className="text-[#4f5d6d]"> — {extra.reason}</span> : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {hasPair && (
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`rounded-[2px] px-2.5 py-1 text-[12px] font-medium border ${
                tomorrow.styleLabel === 'Casual'
                  ? 'bg-[#e3e0da] text-[#1b2e44] border-[#1b2e44]/20'
                  : 'bg-[#1b2e44] text-[#eeecea] border-[#1b2e44]'
              }`}
            >
              {tomorrow.styleLabel}
            </span>
            {isSaved && (
              <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#1b2e44]/25 bg-[#f7f6f3] px-2.5 py-1 text-[12px] font-medium text-[#1b2e44]">
                <Lock size={12} />
                Saved
              </span>
            )}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="border border-[#8f2d26]/30 bg-white px-4 py-2.5 text-[13px] text-[#8f2d26]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 animate-pulse">
          <div className="h-[340px] bg-[#e3e0da]" />
          <div className="h-[340px] bg-[#e3e0da]" />
        </div>
      ) : !hasPair ? (
        <div className="border border-dashed border-[#1b2e44]/25 bg-[#f4f2ee] p-10 text-center space-y-4">
          <p className="font-display text-[32px] text-[#1b2e44]">Need a clean shirt &amp; pant</p>
          <p className="text-[14px] text-[#4f5d6d] max-w-[44ch] mx-auto">
            {tomorrow?.rationale || 'Add at least one clean Cotton shirt and one clean Cotton or Jean pant in your Closet.'}
          </p>
          <button type="button" className="btn-primary" onClick={() => navigate('/app/closet')}>
            Open Closet
          </button>
        </div>
      ) : (
        <>
          <div className={`grid grid-cols-1 gap-6 ${tomorrow?.shoe ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            <TomorrowPieceCard garment={tomorrow.shirt} slotLabel={tomorrow.shirt?.category === 'tshirt' ? 'T-Shirt' : 'Shirt'} />
            <TomorrowPieceCard garment={tomorrow.pant} slotLabel="Pant" />
            {tomorrow.shoe && <TomorrowPieceCard garment={tomorrow.shoe} slotLabel="Shoes" />}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleSave}
              className="btn-primary min-h-[44px]"
            >
              {isSaved ? <Check size={16} /> : <Lock size={15} />}
              {isSaved ? 'Saved for tomorrow' : 'Save for tomorrow'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleShuffle}
              className="btn-secondary min-h-[44px]"
            >
              <RefreshCw size={15} className={busy ? 'animate-spin' : ''} />
              Shuffle / Try another
            </button>
          </div>

          <p className="text-[12.5px] text-[#4f5d6d]">
            Picked from Clean &amp; ready items only, avoiding Today&apos;s exact shirt and pant pairing.
          </p>
        </>
      )}
    </div>
  );
}

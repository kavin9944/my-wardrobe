import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CloudRain, Layers, Sun, ThermometerSnowflake, Umbrella } from 'lucide-react';
import { api } from '../lib/api.js';
import { GarmentThumb } from '../components/GarmentCard.jsx';
import { WalkingCompanion } from '../components/MascotAvatars.jsx';
import { ConfettiCelebration } from '../components/ConfettiCelebration.jsx';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function TodayPage({ profile, onToast }) {
  const navigate = useNavigate();
  const [outfit, setOutfit] = useState(null);
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [error, setError] = useState('');

  const weekday = WEEKDAYS[new Date().getDay()];
  const isSunday = new Date().getDay() === 0;
  const isSorted = outfit?.status === 'worn';
  const essentials = weather?.essentials || outfit?.weather?.essentials || [];

  const loadToday = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getToday(profile.id);
      setOutfit(res.outfit);
      setWeather(res.weather);
    } catch (err) {
      setError(err.message || 'Could not load today’s outfit.');
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  const handleWear = async () => {
    setBusy(true);
    try {
      const res = await api.wearToday(profile.id);
      setOutfit(res.outfit);
      setCelebrate(true);
      onToast?.('Saved');
    } catch (err) {
      onToast?.(err.message || 'Could not update outfit');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    setBusy(true);
    try {
      const res = await api.undoToday(profile.id);
      setOutfit(res.outfit);
      onToast?.('Reverted to suggestion');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    setBusy(true);
    try {
      const res = await api.regenerateToday(profile.id);
      setOutfit(res.outfit);
      setWeather(res.weather);
    } catch (err) {
      onToast?.(err.message || 'Add more pieces in Closet');
    } finally {
      setBusy(false);
    }
  };

  const handlePin = async (gid) => {
    try {
      const res = await api.togglePin(profile.id, gid);
      setOutfit(res.outfit);
      const isNowPinned = res.outfit.pinnedIds.includes(gid);
      onToast?.(isNowPinned ? 'Piece kept for next shuffle' : 'Piece unpinned');
    } catch {
      onToast?.('Could not pin piece');
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-12 gap-10 py-6 animate-pulse">
        <div className="md:col-span-5 space-y-4">
          <div className="h-16 w-48 bg-[#e3e0da]" />
          <div className="h-16 w-40 bg-[#e3e0da]" />
          <div className="h-5 w-64 bg-[#e3e0da]" />
          <div className="h-11 w-32 bg-[#e3e0da]" />
        </div>
        <div className="md:col-span-7 grid grid-cols-2 gap-4">
          <div className="h-56 bg-[#e3e0da]" />
          <div className="h-56 bg-[#e3e0da]" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-12">
        <h1 className="font-display text-[52px] text-[#1b2e44] mb-3">{weekday}, dressed</h1>
        <p className="text-[#8f2d26] mb-4">{error}</p>
        <button type="button" className="btn-primary" onClick={loadToday}>Try again</button>
      </div>
    );
  }

  const garments = outfit?.garments || [];
  const pinnedIds = outfit?.pinnedIds || [];

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-start md:min-h-[calc(100vh-140px)]">
        {/* Left editorial column matching detail_monday_dressed.png */}
        <section className="md:col-span-5 flex flex-col">
          <h1 className="font-display text-[56px] md:text-[76px] leading-[0.95] text-[#1b2e44] mb-4 md:mb-5">
            {weekday},<br />{isSorted ? 'sorted' : 'dressed'}
          </h1>

          <div className="text-[14px] leading-relaxed text-[#4f5d6d] space-y-2 max-w-[40ch]">
            <p className="text-[#1b2e44]">
              {weather?.summary || outfit?.weather?.summary || 'Mild weather today.'}
            </p>

            {/* Compact Morning · Afternoon · Evening hourly split strip */}
            {weather?.day_splits ? (
              <div
                className="grid grid-cols-3 border border-[#1b2e44]/14 bg-[#f4f2ee] divide-x divide-[#1b2e44]/12 my-2"
                aria-label="Morning to evening forecast"
              >
                {[
                  { key: 'morning', data: weather.day_splits.morning, badge: weather.morningRain ? 'Rain' : null, tone: 'navy' },
                  { key: 'afternoon', data: weather.day_splits.afternoon, badge: weather.hotAfternoon ? 'Hot peak' : null, tone: 'warm' },
                  { key: 'evening', data: weather.day_splits.evening, badge: weather.eveningCommuteRain ? 'Commute rain' : null, tone: 'navy' },
                ]
                  .filter((slot) => slot.data)
                  .map(({ key, data, badge, tone }) => (
                    <div key={key} className="px-2.5 py-2 flex flex-col gap-0.5">
                      <span className="text-[11px] text-[#4f5d6d] leading-tight">
                        {data.label} · {data.time}
                      </span>
                      <span className="text-[16px] font-medium text-[#1b2e44] tabular-nums leading-tight">
                        {data.temp}°C
                      </span>
                      <span className="text-[11px] text-[#4f5d6d] leading-tight truncate" title={data.condition}>
                        {data.rainChance > 0 ? `${data.rainChance}% rain` : data.condition}
                      </span>
                      {badge && (
                        <span
                          className={`mt-0.5 inline-flex w-fit rounded-[2px] px-1.5 py-0.5 text-[10px] font-medium leading-none ${
                            tone === 'warm'
                              ? 'bg-[#c45b39]/15 text-[#8f381c]'
                              : 'bg-[#1b2e44] text-[#eeecea]'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </div>
                  ))}
              </div>
            ) : (
              <p className="text-[12px] text-[#4f5d6d] border border-[#1b2e44]/12 bg-[#f4f2ee] px-3 py-2 my-2">
                Hourly forecast unavailable — showing a seasonal estimate.
              </p>
            )}
            {(weather?.stale || weather?.live === false) && weather?.day_splits && (
              <p className="text-[11px] text-[#8f381c]">
                Showing cached forecast — live weather update timed out.
              </p>
            )}

            <p>{outfit?.rationale}</p>
            {isSunday && (
              <p className="inline-flex w-fit rounded-[2px] border border-[#1b2e44]/20 bg-[#f4f2ee] px-2.5 py-1 text-[12px] font-medium text-[#1b2e44]">
                Sunday holiday — relaxed day, no formal outfit required.
              </p>
            )}
            {essentials.length > 0 && (
              <div className="mt-2 border border-[#1b2e44]/14 bg-[#f4f2ee] p-3 space-y-2" aria-label="Weather extras">
                <p className="font-mono-meta text-[11px] uppercase tracking-wide text-[#4f5d6d]">
                  Weather extras{essentials.some((e) => e.ai) ? ' · AI' : ''}
                </p>
                <ul className="space-y-1.5">
                  {essentials.map((extra, idx) => {
                    const Icon =
                      extra.kind === 'umbrella'
                        ? Umbrella
                        : extra.kind === 'sweater'
                          ? ThermometerSnowflake
                          : extra.kind === 'sun'
                            ? Sun
                            : extra.kind === 'rain'
                              ? CloudRain
                              : Layers;
                    return (
                      <li key={`${extra.item}-${idx}`} className="flex items-start gap-2 text-[13px] text-[#1b2e44]">
                        <Icon size={15} className="shrink-0 mt-0.5 text-[#1b2e44]" />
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
            {outfit?.missingItems?.length > 0 && (
              <p className="text-[#4f5d6d]">
                Still missing: {outfit.missingItems.join(', ')}.
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {!isSorted ? (
              <>
                <button
                  type="button"
                  className="btn-primary min-h-[40px] px-5 text-[14px]"
                  onClick={handleWear}
                  disabled={busy || garments.length === 0}
                >
                  Wear this
                </button>
                <button
                  type="button"
                  className="btn-secondary min-h-[40px] px-4 text-[14px]"
                  onClick={handleRegenerate}
                  disabled={busy || garments.length === 0}
                >
                  Another outfit
                </button>
              </>
            ) : (
              <div className="flex items-center gap-4 text-[14px]">
                <span className="text-[#4f5d6d]">Wearing this today</span>
                <button type="button" className="ed-link text-[14px]" onClick={handleUndo} disabled={busy}>
                  Undo
                </button>
              </div>
            )}
          </div>

          {!isSorted && garments.length > 0 && (
            <p className="mt-5 text-[13px] text-[#4f5d6d]">Tap a piece to keep it:</p>
          )}

          {/* Bottom-left playful walking companion waving "Hi!" above the divider */}
          <div className="hidden md:block mt-12 pt-2">
            <WalkingCompanion size={62} />
          </div>
        </section>

        {/* Right asymmetric floating garment cutout collage */}
        <section className="md:col-span-7 md:pt-8" aria-label="Recommended outfit pieces">
          {garments.length === 0 ? (
            <div className="border border-dashed border-[#1b2e44]/25 bg-[#f4f2ee] p-10 text-center">
              <p className="font-display text-[32px] text-[#1b2e44] mb-2">Your rack is empty</p>
              <p className="text-[14px] text-[#4f5d6d] mb-5">
                Add a few clothes in Closet and My Wardrobe will assemble your first daily outfit.
              </p>
              <button type="button" className="btn-primary" onClick={() => navigate('/app/closet')}>
                Add clothes
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-6 items-center">
              {/* Left primary slot */}
              <div className="flex flex-col gap-6 items-center">
                {garments[0] && (
                  <motion.button
                    key={garments[0].id}
                    type="button"
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3 }}
                    onClick={() => handlePin(garments[0].id)}
                    className={`group relative w-full h-[220px] md:h-[260px] flex items-center justify-center p-3 cursor-pointer transition-colors rounded-[2px] ${
                      pinnedIds.includes(garments[0].id) ? 'bg-[#e3e0da]/90 ring-1 ring-[#1b2e44]/40' : 'hover:bg-[#e3e0da]/40'
                    }`}
                    title="Tap to keep or release this piece"
                    aria-pressed={pinnedIds.includes(garments[0].id)}
                  >
                    <GarmentThumb
                      garment={garments[0]}
                      pinned={pinnedIds.includes(garments[0].id)}
                      className="h-full w-full"
                    />
                    <span className="sr-only">{garments[0].name}</span>
                  </motion.button>
                )}

                {garments[3] && (
                  <motion.button
                    key={garments[3].id}
                    type="button"
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.12 }}
                    onClick={() => handlePin(garments[3].id)}
                    className={`group relative w-full h-[150px] md:h-[180px] flex items-center justify-center p-3 cursor-pointer rounded-[2px] ${
                      pinnedIds.includes(garments[3].id) ? 'bg-[#e3e0da]/90 ring-1 ring-[#1b2e44]/40' : 'hover:bg-[#e3e0da]/40'
                    }`}
                    aria-pressed={pinnedIds.includes(garments[3].id)}
                  >
                    <GarmentThumb
                      garment={garments[3]}
                      pinned={pinnedIds.includes(garments[3].id)}
                      className="h-full w-full"
                    />
                  </motion.button>
                )}
              </div>

              {/* Right staggered pair */}
              <div className="flex flex-col gap-6 items-center md:-mt-10">
                {garments[1] && (
                  <motion.button
                    key={garments[1].id}
                    type="button"
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.06 }}
                    onClick={() => handlePin(garments[1].id)}
                    className={`group relative w-full h-[210px] md:h-[250px] flex items-center justify-center p-3 cursor-pointer rounded-[2px] ${
                      pinnedIds.includes(garments[1].id) ? 'bg-[#e3e0da]/90 ring-1 ring-[#1b2e44]/40' : 'hover:bg-[#e3e0da]/40'
                    }`}
                    aria-pressed={pinnedIds.includes(garments[1].id)}
                  >
                    <GarmentThumb
                      garment={garments[1]}
                      pinned={pinnedIds.includes(garments[1].id)}
                      className="h-full w-full"
                    />
                  </motion.button>
                )}

                {garments[2] && (
                  <motion.button
                    key={garments[2].id}
                    type="button"
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.1 }}
                    onClick={() => handlePin(garments[2].id)}
                    className={`group relative w-full h-[220px] md:h-[260px] flex items-center justify-center p-3 cursor-pointer rounded-[2px] ${
                      pinnedIds.includes(garments[2].id) ? 'bg-[#e3e0da]/90 ring-1 ring-[#1b2e44]/40' : 'hover:bg-[#e3e0da]/40'
                    }`}
                    aria-pressed={pinnedIds.includes(garments[2].id)}
                  >
                    <GarmentThumb
                      garment={garments[2]}
                      pinned={pinnedIds.includes(garments[2].id)}
                      className="h-full w-full"
                    />
                  </motion.button>
                )}
              </div>
            </div>
          )}

          {/* Subtle garment legend underneath collage for clarity */}
          {garments.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#4f5d6d] border-t border-[#1b2e44]/10 pt-3">
              {garments.map((g) => (
                <span key={g.id} className={pinnedIds.includes(g.id) ? 'text-[#1b2e44] font-medium' : ''}>
                  {g.name}{pinnedIds.includes(g.id) ? ' (kept)' : ''}
                </span>
              ))}
            </div>
          )}

          {/* Mobile playful walking companion after the outfit collage */}
          <div className="md:hidden mt-8 pt-2">
            <WalkingCompanion size={56} />
          </div>
        </section>
      </div>

      <ConfettiCelebration show={celebrate} onDone={() => setCelebrate(false)} />
    </>
  );
}

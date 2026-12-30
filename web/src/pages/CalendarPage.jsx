import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, RefreshCw, Sparkles, Unlock } from 'lucide-react';
import {
  displayCategoryLabel,
  displayFabricLabel,
  displayShoeStyle,
  getLocalDateStr,
  resolveColorHex,
} from '@shared/styles.js';
import { api } from '../lib/api.js';
import { GarmentThumb } from '../components/GarmentCard.jsx';

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function addDays(dateStr, offset) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + offset);
  return getLocalDateStr(d);
}

function getMonthRange(anchorDateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchorDateStr);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
  d.setDate(1);
  const startDow = d.getDay();
  const gridStart = new Date(d);
  gridStart.setDate(d.getDate() - startDow);
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const totalCells = Math.ceil((startDow + daysInMonth) / 7) * 7;
  return {
    start: getLocalDateStr(gridStart),
    days: Math.min(42, Math.max(28, totalCells)),
    month: d.getMonth() + 1,
    year: d.getFullYear(),
    label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
  };
}

function formatLongDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return dateStr;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
}

function pieceBadge(garment) {
  if (!garment) return '';
  if (garment.category === 'shoes') return displayShoeStyle(garment);
  if (garment.category === 'tshirt') return 'T-Shirt';
  return displayFabricLabel(garment.fabric) || 'Cotton';
}

export function CalendarPage({ profile, onToast }) {
  const todayStr = useMemo(() => getLocalDateStr(), []);
  const [view, setView] = useState('week'); // 'week' | 'month'
  const [anchorDate, setAnchorDate] = useState(todayStr);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [days, setDays] = useState([]);
  const [aiMeta, setAiMeta] = useState({ connected: false, model: null });
  const [loading, setLoading] = useState(true);
  const [filling, setFilling] = useState(false);
  const [busyDay, setBusyDay] = useState('');
  const [error, setError] = useState('');

  const range = useMemo(() => {
    if (view === 'month') return getMonthRange(anchorDate);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchorDate);
    const dt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
    return {
      start: anchorDate,
      days: 7,
      month: dt.getMonth() + 1,
      year: dt.getFullYear(),
      label: `Week of ${dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
    };
  }, [view, anchorDate]);

  const loadPlan = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getCalendarPlan(profile.id, range.start, range.days);
      const list = res.days || [];
      setDays(list);
      setAiMeta({ connected: Boolean(res.aiConnected), model: res.aiModel || null });
      if (list.length > 0 && !list.some((d) => d.date === selectedDate)) {
        setSelectedDate(list.find((d) => d.isToday)?.date || list[0].date);
      }
    } catch (err) {
      setError(err?.message || 'Could not load outfit calendar.');
    } finally {
      setLoading(false);
    }
  }, [profile?.id, range.start, range.days]);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  const shiftRange = (direction) => {
    if (view === 'month') {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchorDate);
      const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
      d.setMonth(d.getMonth() + direction);
      setAnchorDate(getLocalDateStr(d));
    } else {
      setAnchorDate((prev) => addDays(prev, direction * 7));
    }
  };

  const handleAutoFill = async () => {
    if (!profile?.id) return;
    setFilling(true);
    setError('');
    try {
      const fillStart = view === 'month' && range.start < todayStr ? todayStr : range.start;
      const fillDays = view === 'month'
        ? Math.max(7, Math.min(35, days.filter((d) => d.date >= fillStart).length || 14))
        : 7;
      const res = await api.autoFillCalendarPlan(profile.id, {
        start: fillStart,
        days: fillDays,
        overwriteSaved: false,
      });
      await loadPlan();
      onToast?.(
        res.aiUsed
          ? `Planned ${res.filledCount} day${res.filledCount === 1 ? '' : 's'} with Gemini (${res.aiModel || 'gemini'})`
          : `Planned ${res.filledCount} day${res.filledCount === 1 ? '' : 's'} from your closet`
      );
    } catch (err) {
      setError(err?.message || 'Could not auto-fill calendar.');
    } finally {
      setFilling(false);
    }
  };

  const handleShuffleDay = async (dateStr) => {
    if (!profile?.id) return;
    setBusyDay(dateStr);
    setError('');
    try {
      const res = await api.shuffleCalendarDay(profile.id, dateStr);
      setDays((prev) => prev.map((d) => (d.date === dateStr ? res.day : d)));
      onToast?.(`Picked a new outfit for ${res.day.shortWeekday} ${res.day.dayNum}`);
    } catch (err) {
      setError(err?.message || 'Could not shuffle this day.');
    } finally {
      setBusyDay('');
    }
  };

  const handleToggleLock = async (day) => {
    if (!profile?.id || !day?.garmentIds?.length) return;
    setBusyDay(day.date);
    setError('');
    try {
      const nextLocked = day.status !== 'saved';
      const res = await api.saveCalendarDay(profile.id, day.date, nextLocked);
      setDays((prev) => prev.map((d) => (d.date === day.date ? res.day : d)));
      onToast?.(nextLocked ? `Locked in ${day.shortWeekday} ${day.dayNum}` : `Unlocked ${day.shortWeekday} ${day.dayNum}`);
    } catch (err) {
      setError(err?.message || 'Could not update lock state.');
    } finally {
      setBusyDay('');
    }
  };

  const activeDay = days.find((d) => d.date === selectedDate) || days[0] || null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono-meta text-[12px] uppercase tracking-wide text-[#4f5d6d] mb-1">
            {range.label}
            {aiMeta.connected ? ` · Gemini ready` : ''}
          </p>
          <h1 className="font-display text-[56px] md:text-[64px] leading-none text-[#1b2e44]">
            Calendar
          </h1>
          <p className="mt-2 text-[14px] text-[#4f5d6d] max-w-[52ch]">
            Tap any date to inspect, lock in, or shuffle. Rules apply automatically: Formal Mon–Wed, Jeans Thu, Navy Polo Fri, Burgundy Polo Sat, Holiday Sun.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex border border-[#1b2e44]/20 bg-[#f4f2ee] p-0.5 rounded-[4px]" role="tablist" aria-label="Calendar range">
            {['week', 'month'].map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={view === mode}
                onClick={() => setView(mode)}
                className={`px-3 py-1.5 text-[13px] rounded-[2px] capitalize cursor-pointer transition-colors ${
                  view === mode
                    ? 'bg-[#1b2e44] text-[#eeecea] font-medium'
                    : 'text-[#4f5d6d] hover:text-[#1b2e44]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center border border-[#1b2e44]/20 bg-[#f4f2ee] rounded-[4px]">
            <button
              type="button"
              onClick={() => shiftRange(-1)}
              aria-label="Previous"
              className="p-2 text-[#1b2e44] hover:bg-[#1b2e44]/5 cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => { setAnchorDate(todayStr); setSelectedDate(todayStr); }}
              className="px-2.5 text-[12px] font-medium text-[#1b2e44] hover:bg-[#1b2e44]/5 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftRange(1)}
              aria-label="Next"
              className="p-2 text-[#1b2e44] hover:bg-[#1b2e44]/5 cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            type="button"
            onClick={handleAutoFill}
            disabled={filling}
            className="btn-primary min-h-[38px] px-4 text-[13.5px]"
          >
            <Sparkles size={15} />
            {filling ? 'Planning...' : 'Auto-fill with AI'}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="border border-[#8f2d26]/30 bg-white px-4 py-2.5 text-[13px] text-[#8f2d26]">
          {error}
        </p>
      )}

      {/* Week or Month Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3 animate-pulse">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-[136px] bg-[#e3e0da]" />
          ))}
        </div>
      ) : view === 'week' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3">
          {days.map((day) => {
            const isSel = activeDay?.date === day.date;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setSelectedDate(day.date)}
                className={`text-left p-3 flex flex-col justify-between gap-2 min-h-[150px] border transition-all cursor-pointer ${
                  isSel
                    ? 'bg-white border-[#1b2e44] shadow-sm'
                    : day.isToday
                      ? 'bg-[#f7f6f3] border-[#1b2e44]/40 hover:border-[#1b2e44]'
                      : 'bg-[#f4f2ee] border-[#1b2e44]/12 hover:border-[#1b2e44]/35'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <span className="block font-mono-meta text-[11px] uppercase text-[#4f5d6d]">
                      {day.shortWeekday}
                    </span>
                    <span className="font-display text-[26px] leading-none text-[#1b2e44]">
                      {day.dayNum}
                    </span>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {day.status === 'saved' && <Lock size={12} className="text-[#1b2e44]" aria-label="Locked" />}
                    {day.status === 'worn' && (
                      <span className="text-[10px] font-medium bg-[#1b2e44] text-[#eeecea] px-1.5 py-0.5 rounded-[2px]">
                        Worn
                      </span>
                    )}
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-[2px] ${
                        day.isCasualDay
                          ? 'bg-[#e3e0da] text-[#1b2e44]'
                          : 'bg-[#1b2e44]/10 text-[#1b2e44]'
                      }`}
                    >
                      {day.styleLabel}
                    </span>
                  </div>
                </div>

                {day.garments.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1 h-[38px]">
                      {day.garments.slice(0, 3).map((g) => (
                        <div key={g.id} className="flex-1 h-full bg-[#eeecea] p-0.5 flex items-center justify-center">
                          <GarmentThumb garment={g} className="h-full w-full" />
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#4f5d6d] truncate">
                      {day.top?.name || 'Outfit planned'}
                    </p>
                  </div>
                ) : day.isHoliday ? (
                  <p className="text-[11px] text-[#4f5d6d]/80 italic">Holiday — skipped</p>
                ) : (
                  <p className="text-[11px] text-[#4f5d6d]/80 italic">Not planned yet</p>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-7 gap-1.5 text-center font-mono-meta text-[11px] uppercase text-[#4f5d6d]">
            {WEEKDAY_HEADERS.map((h) => (
              <div key={h} className="py-1">{h}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {days.map((day) => {
              const isSel = activeDay?.date === day.date;
              const inMonth = day.month === range.month;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`text-left p-1.5 sm:p-2 min-h-[68px] sm:min-h-[82px] border flex flex-col justify-between transition-colors cursor-pointer ${
                    isSel
                      ? 'bg-white border-[#1b2e44]'
                      : day.isToday
                        ? 'bg-[#f7f6f3] border-[#1b2e44]/40'
                        : inMonth
                          ? 'bg-[#f4f2ee] border-[#1b2e44]/12 hover:border-[#1b2e44]/35'
                          : 'bg-[#eeecea]/60 border-[#1b2e44]/8 opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-[12px] font-medium tabular-nums ${day.isToday ? 'text-[#1b2e44] font-semibold' : 'text-[#4f5d6d]'}`}>
                      {day.dayNum}
                    </span>
                    {day.status === 'saved' && <Lock size={10} className="text-[#1b2e44]" />}
                  </div>

                  {day.garments.length > 0 ? (
                    <div className="space-y-1">
                      <div className="flex items-center gap-0.5">
                        {day.garments.slice(0, 3).map((g) => (
                          <span
                            key={g.id}
                            aria-hidden="true"
                            className="h-2.5 w-2.5 rounded-full border border-[#1b2e44]/25 shrink-0"
                            style={{ backgroundColor: resolveColorHex(g.color) }}
                            title={g.name}
                          />
                        ))}
                      </div>
                      <p className="hidden sm:block text-[10.5px] text-[#1b2e44] truncate leading-tight">
                        {day.top?.name}
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px] text-[#4f5d6d]/60">—</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Day Detail Panel */}
      {activeDay && (
        <section className="border-t border-[#1b2e44]/14 pt-6 space-y-5" aria-label={`Outfit plan for ${activeDay.date}`}>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="font-mono-meta text-[11.5px] uppercase tracking-wide text-[#4f5d6d]">
                {activeDay.isToday ? 'Today · ' : ''}{activeDay.styleLabel} day
                {activeDay.status === 'saved' ? ' · Locked' : activeDay.status === 'worn' ? ' · Worn' : ''}
              </p>
              <h2 className="font-display text-[36px] leading-none text-[#1b2e44] mt-1">
                {formatLongDate(activeDay.date)}
              </h2>
              {activeDay.rationale && (
                <p className="mt-2 text-[14px] text-[#4f5d6d] max-w-[58ch]">{activeDay.rationale}</p>
              )}
            </div>

            {!activeDay.isHoliday && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyDay === activeDay.date || activeDay.garmentIds.length === 0 || activeDay.status === 'worn'}
                  onClick={() => handleToggleLock(activeDay)}
                  className="btn-primary min-h-[40px] px-4 text-[13.5px]"
                >
                  {activeDay.status === 'saved' ? <Unlock size={14} /> : <Lock size={14} />}
                  {activeDay.status === 'saved' ? 'Unlock day' : 'Lock in outfit'}
                </button>
                <button
                  type="button"
                  disabled={busyDay === activeDay.date || activeDay.status === 'worn'}
                  onClick={() => handleShuffleDay(activeDay.date)}
                  className="btn-secondary min-h-[40px] px-4 text-[13.5px]"
                >
                  <RefreshCw size={14} className={busyDay === activeDay.date ? 'animate-spin' : ''} />
                  Shuffle this day
                </button>
              </div>
            )}
          </div>

          {activeDay.isHoliday ? (
            <div className="border border-dashed border-[#2b6b4f]/30 bg-[#f4f2ee] p-8 text-center">
              <p className="text-[15px] font-medium text-[#2b6b4f]">
                Sunday Holiday — relaxed day
              </p>
              <p className="text-[13.5px] text-[#4f5d6d] mt-1">
                Sundays are skipped automatically during weekly auto-fill. Wear whatever feels comfortable.
              </p>
            </div>
          ) : activeDay.garments.length === 0 ? (
            <div className="border border-dashed border-[#1b2e44]/22 bg-[#f4f2ee] p-8 text-center">
              <p className="text-[14px] text-[#4f5d6d] mb-3">
                No outfit planned for this day yet.
              </p>
              <button
                type="button"
                onClick={() => handleShuffleDay(activeDay.date)}
                disabled={busyDay === activeDay.date}
                className="btn-secondary text-[13.5px]"
              >
                Pick an outfit for {activeDay.shortWeekday}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {activeDay.garments.map((g) => (
                <article key={g.id} className="bg-[#f4f2ee] border border-[#1b2e44]/12 p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between text-[11.5px] text-[#4f5d6d]">
                    <span className="font-mono-meta uppercase">{displayCategoryLabel(g.category)}</span>
                    <span className="px-2 py-0.5 border border-[#1b2e44]/16 bg-[#eeecea] rounded-[2px] text-[#1b2e44] font-medium">
                      {pieceBadge(g)}
                    </span>
                  </div>
                  <div className="h-[170px] w-full flex items-center justify-center p-1">
                    <GarmentThumb garment={g} className="h-full w-full" />
                  </div>
                  <div className="border-t border-[#1b2e44]/10 pt-2.5">
                    <h3 className="font-display text-[22px] leading-tight text-[#1b2e44]">{g.name}</h3>
                    <div className="mt-1 flex items-center gap-2 text-[12.5px] text-[#4f5d6d] capitalize">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full border border-[#1b2e44]/25 shrink-0"
                        style={{ backgroundColor: resolveColorHex(g.color) }}
                      />
                      <span>{[g.color, pieceBadge(g)].filter(Boolean).join(' · ')}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

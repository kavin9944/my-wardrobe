import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';

const TABS = [
  { to: '/app', label: 'Today', end: true },
  { to: '/app/tomorrow', label: 'Tomorrow' },
  { to: '/app/calendar', label: 'Calendar' },
  { to: '/app/closet', label: 'Closet' },
  { to: '/app/you', label: 'You' },
];

function getActiveIndex(pathname = '') {
  if (pathname.startsWith('/app/tomorrow')) return 1;
  if (pathname.startsWith('/app/calendar')) return 2;
  if (pathname.startsWith('/app/closet')) return 3;
  if (pathname.startsWith('/app/you')) return 4;
  return 0;
}

export function AppShell({ profile, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const trackRef = useRef(null);
  const dragStateRef = useRef({ active: false, dragged: false, startX: 0, pointerId: null });
  const stretchTimerRef = useRef(null);

  const activeIndex = getActiveIndex(location.pathname);
  const [dragPos, setDragPos] = useState(null); // float 0..2 while dragging horizontally
  const [isGliding, setIsGliding] = useState(false);

  // Brief subtle liquid stretch when switching tabs by click/route
  const prevIndexRef = useRef(activeIndex);
  useEffect(() => {
    if (prevIndexRef.current !== activeIndex) {
      prevIndexRef.current = activeIndex;
      setIsGliding(true);
      clearTimeout(stretchTimerRef.current);
      stretchTimerRef.current = setTimeout(() => setIsGliding(false), 320);
    }
    return () => clearTimeout(stretchTimerRef.current);
  }, [activeIndex]);

  const computePosFromClientX = (clientX) => {
    const track = trackRef.current;
    if (!track) return activeIndex;
    const rect = track.getBoundingClientRect();
    const slotWidth = rect.width / TABS.length;
    if (slotWidth <= 0) return activeIndex;
    const raw = (clientX - rect.left) / slotWidth - 0.5;
    // Slight rubber-band overshoot at the ends for a fluid liquid feel
    if (raw < 0) return raw * 0.2;
    if (raw > TABS.length - 1) return TABS.length - 1 + (raw - (TABS.length - 1)) * 0.2;
    return raw;
  };

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      dragged: false,
      startX: e.clientX,
      pointerId: e.pointerId,
    };
  };

  const handlePointerMove = (e) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    if (!st.dragged && Math.abs(e.clientX - st.startX) > 6) {
      st.dragged = true;
      try {
        trackRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
    }
    if (st.dragged) {
      setDragPos(computePosFromClientX(e.clientX));
    }
  };

  const finishDrag = (e) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const wasDragged = st.dragged;
    dragStateRef.current = { active: false, dragged: false, startX: 0, pointerId: null };

    if (wasDragged) {
      try {
        trackRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const pos = computePosFromClientX(e.clientX);
      const clampedIdx = Math.max(0, Math.min(TABS.length - 1, Math.round(pos)));
      setDragPos(null);
      if (clampedIdx !== activeIndex) {
        navigate(TABS[clampedIdx].to);
      }
    }
  };

  const bubblePos = dragPos !== null ? dragPos : activeIndex;
  const visualHighlightedIndex = Math.max(0, Math.min(TABS.length - 1, Math.round(bubblePos)));
  const scaleTransform =
    dragPos !== null
      ? 'scaleX(1.06) scaleY(1.03)'
      : isGliding
        ? 'scaleX(1.05) scaleY(0.96)'
        : 'scaleX(1) scaleY(1)';

  return (
    <div className="min-h-screen bg-[#eeecea] text-[#1b2e44] pb-[112px]">
      {/* Subtle top-right profile name link matching the reel */}
      <header className="w-full max-w-[1040px] mx-auto px-6 md:px-10 pt-4 pb-1 flex items-center justify-between">
        <Link
          to="/"
          className="text-[13px] font-medium tracking-tight text-[#4f5d6d] hover:text-[#1b2e44] transition-colors"
        >
          My Wardrobe
        </Link>
        {profile && (
          <Link
            to="/profiles"
            className="text-[13px] text-[#4f5d6d] hover:text-[#1b2e44] border-b border-transparent hover:border-[#1b2e44]/40 pb-0.5 transition-colors"
            title="Switch household profile"
          >
            {profile.name}
          </Link>
        )}
      </header>

      <main className="w-full max-w-[1040px] mx-auto px-6 md:px-10 pt-6 pb-12">
        {children}
      </main>

      {/* Floating iOS-style Liquid Glass bottom navigation bar */}
      <nav
        aria-label="Primary workspace navigation"
        className="liquid-glass-nav fixed bottom-[max(18px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 rounded-[8px] p-[4px] w-[min(calc(100vw-20px),440px)] select-none"
        style={{ touchAction: 'pan-y' }}
      >
        <div
          ref={trackRef}
          className="relative grid grid-cols-5 items-stretch h-[46px]"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          {/* Persistent sliding translucent liquid highlight */}
          <span
            aria-hidden="true"
            data-dragging={dragPos !== null}
            className="liquid-glass-pill pointer-events-none absolute top-0 bottom-0 left-0 rounded-[4px]"
            style={{
              width: `${100 / TABS.length}%`,
              transform: `translate3d(${bubblePos * 100}%, 0, 0) ${scaleTransform}`,
            }}
          />

          {TABS.map((tab, idx) => {
            const isHighlighted = visualHighlightedIndex === idx;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                draggable={false}
                onClick={(e) => {
                  // Prevent accidental click navigation when releasing a horizontal drag gesture
                  if (dragStateRef.current.dragged) e.preventDefault();
                }}
                className={`relative z-10 flex items-center justify-center rounded-[4px] text-[12.5px] sm:text-[13px] tracking-[-0.01em] transition-all duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#1b2e44] focus-visible:outline-offset-2 ${
                  isHighlighted
                    ? 'font-semibold text-[#111827]'
                    : 'font-medium text-[#5f6875] hover:text-[#111827]'
                }`}
              >
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

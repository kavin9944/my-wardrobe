import React from 'react';

// Companion characters (warm ink & garment tones).
export function CompanionA({ pose = 'wave', size = 120, className = '' }) {
  const isJump = pose === 'jump';
  const height = Math.round(size * (275 / 158));
  return (
    <img
      src="/images/companion-a.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      width={size}
      height={height}
      style={{ width: `${size}px`, height: 'auto' }}
      className={`object-contain select-none pointer-events-none ${isJump ? '-translate-y-2 transition-transform' : 'companion-static-wave'} ${className}`}
    />
  );
}

// Playful looping companion that waves "Hi!", walks across the hairline divider, waves again, and walks back.
export function WalkingCompanion({ size = 62, className = '' }) {
  const height = Math.round(size * (275 / 158));
  return (
    <div
      className={`companion-lane relative w-full overflow-visible border-b border-[#1b2e44]/12 select-none pointer-events-none ${className}`}
      style={{ height: `${height + 16}px`, '--companion-w': `${size}px` }}
      aria-hidden="true"
    >
      <div className="companion-mover absolute bottom-0 left-0" style={{ width: `${size}px` }}>
        {/* Speech bubble when waving on the right side (opens inward toward left so it never clips) */}
        <span
          className="companion-hi-right absolute right-full top-1 mr-1.5 whitespace-nowrap rounded-[4px] border border-[#1b2e44] bg-[#f7f6f3] px-2 py-0.5 text-[11.5px] font-medium leading-tight text-[#1b2e44] shadow-xs"
        >
          Hi!
          <span
            aria-hidden="true"
            className="absolute -right-[4px] bottom-[5px] h-[6px] w-[6px] rotate-45 border-r border-t border-[#1b2e44] bg-[#f7f6f3]"
          />
        </span>

        {/* Speech bubble when waving on the left side (opens inward toward right so it never clips) */}
        <span
          className="companion-hi-left absolute left-full top-1 ml-1.5 whitespace-nowrap rounded-[4px] border border-[#1b2e44] bg-[#f7f6f3] px-2 py-0.5 text-[11.5px] font-medium leading-tight text-[#1b2e44] shadow-xs"
        >
          Hi!
          <span
            aria-hidden="true"
            className="absolute -left-[4px] bottom-[5px] h-[6px] w-[6px] rotate-45 border-l border-b border-[#1b2e44] bg-[#f7f6f3]"
          />
        </span>

        <div className="companion-bob">
          <div className="companion-wave-rock">
            <img
              src="/images/companion-a.png"
              alt=""
              draggable={false}
              width={size}
              height={height}
              style={{ width: `${size}px`, height: 'auto' }}
              className="block object-contain"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CompanionB({ pose = 'wave', size = 120, className = '' }) {
  const isJump = pose === 'jump';
  return (
    <svg
      width={size}
      height={size * 1.32}
      viewBox="0 0 120 158"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <ellipse cx="60" cy="149" rx={isJump ? 24 : 30} ry="5" fill="#1b2e44" opacity="0.1" />
      <g transform={isJump ? 'translate(0, -14)' : undefined}>
        {/* Hair back */}
        <path d="M34 38 C32 18 88 18 86 38 C90 54 84 62 79 62 L41 62 C36 62 30 54 34 38 Z" fill="#1b2e44" />
        {/* Teal highlight streak */}
        <path d="M72 24 C78 30 82 40 80 54" stroke="#5b8e8d" strokeWidth="3.2" strokeLinecap="round" />
        {/* Denim legs */}
        <path
          d={isJump ? 'M47 104 L36 134 L48 136 L57 107' : 'M47 104 L44 140 L57 140 L59 106'}
          fill="#4a6fa5"
          stroke="#1b2e44"
          strokeWidth="1.8"
        />
        <path
          d={isJump ? 'M73 104 L84 134 L72 136 L63 107' : 'M73 104 L76 140 L63 140 L61 106'}
          fill="#4a6fa5"
          stroke="#1b2e44"
          strokeWidth="1.8"
        />
        {/* White sneakers */}
        <rect x={isJump ? 30 : 40} y={isJump ? 131 : 138} width="18" height="8" rx="3" fill="#ffffff" stroke="#1b2e44" strokeWidth="1.8" />
        <rect x={isJump ? 72 : 62} y={isJump ? 131 : 138} width="18" height="8" rx="3" fill="#ffffff" stroke="#1b2e44" strokeWidth="1.8" />
        {/* Terracotta sweater / hoodie */}
        <path d="M37 66 C37 61 44 58 60 58 C76 58 83 61 83 66 L85 106 L35 106 Z" fill="#c96e4b" stroke="#1b2e44" strokeWidth="2" />
        <path d="M51 60 L60 72 L69 60" stroke="#1b2e44" strokeWidth="1.6" fill="none" />
        {/* Arms */}
        {isJump ? (
          <>
            <path d="M38 66 L20 35" stroke="#c96e4b" strokeWidth="12" strokeLinecap="round" />
            <circle cx="19" cy="31" r="6" fill="#dfad83" stroke="#1b2e44" strokeWidth="1.8" />
            <path d="M82 66 L100 35" stroke="#c96e4b" strokeWidth="12" strokeLinecap="round" />
            <circle cx="101" cy="31" r="6" fill="#dfad83" stroke="#1b2e44" strokeWidth="1.8" />
          </>
        ) : (
          <>
            <path d="M38 68 L28 91" stroke="#c96e4b" strokeWidth="12" strokeLinecap="round" />
            <circle cx="29" cy="94" r="5.5" fill="#dfad83" stroke="#1b2e44" strokeWidth="1.8" />
            <path d="M82 68 L98 48" stroke="#c96e4b" strokeWidth="12" strokeLinecap="round" />
            <circle cx="99" cy="45" r="6" fill="#dfad83" stroke="#1b2e44" strokeWidth="1.8" />
          </>
        )}
        {/* Head */}
        <circle cx="60" cy="39" r="20" fill="#dfad83" stroke="#1b2e44" strokeWidth="2" />
        {/* Bangs */}
        <path d="M40 34 C44 20 76 20 80 34 C72 28 54 27 40 34 Z" fill="#1b2e44" />
        {/* Eyes & smile */}
        <circle cx="52" cy="39" r="2.2" fill="#1b2e44" />
        <circle cx="68" cy="39" r="2.2" fill="#1b2e44" />
        <path d="M53 47 Q60 53 67 47" stroke="#1b2e44" strokeWidth="2" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}

export function CompanionPair({ pose = 'wave', size = 104, speechLeft, speechRight }) {
  return (
    <div className="flex items-end justify-center gap-6 select-none">
      <div className="relative flex flex-col items-center">
        {speechLeft && (
          <div className="mb-1.5 rounded-[4px] border border-[#1b2e44]/30 bg-white px-2.5 py-1 text-[12px] text-[#1b2e44] shadow-xs">
            {speechLeft}
          </div>
        )}
        <CompanionA pose={pose} size={size} />
      </div>
      <div className="relative flex flex-col items-center">
        {speechRight && (
          <div className="mb-1.5 rounded-[4px] border border-[#1b2e44]/30 bg-white px-2.5 py-1 text-[12px] text-[#1b2e44] shadow-xs">
            {speechRight}
          </div>
        )}
        <CompanionB pose={pose} size={size} />
      </div>
    </div>
  );
}

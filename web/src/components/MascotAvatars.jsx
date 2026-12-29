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

export function CompanionPair({ pose = 'wave', size = 104, speechLeft, speechRight }) {
  const speech = speechLeft || speechRight;
  return (
    <div className="flex items-end justify-center select-none">
      <div className="relative flex flex-col items-center">
        {speech && (
          <div className="mb-1.5 rounded-[4px] border border-[#1b2e44]/30 bg-white px-2.5 py-1 text-[12px] text-[#1b2e44] shadow-xs">
            {speech}
          </div>
        )}
        <CompanionA pose={pose} size={size} />
      </div>
    </div>
  );
}

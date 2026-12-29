import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { resolveColorHex } from '@shared/styles.js';

function FallbackGarmentShape({ category = 'top', color = 'navy' }) {
  const fill = resolveColorHex(color);
  const stroke = fill === '#f4f2ee' || fill === '#e6dfd0' || fill === '#eeeae0' || fill === '#f0ead8' ? '#1b2e44' : 'rgba(27,46,68,0.28)';

  if (category === 'bottom') {
    return (
      <svg viewBox="0 0 120 150" className="w-full h-full max-h-[160px]" aria-hidden="true">
        <path d="M28 14 H92 L98 138 H66 L60 56 L54 138 H22 Z" fill={fill} stroke={stroke} strokeWidth="2" />
        <line x1="28" y1="26" x2="92" y2="26" stroke={stroke} strokeWidth="1.5" />
      </svg>
    );
  }
  if (category === 'shoes') {
    return (
      <svg viewBox="0 0 150 90" className="w-full h-full max-h-[110px]" aria-hidden="true">
        <path d="M18 62 L32 28 L58 32 L78 48 L128 52 C136 53 138 66 130 68 H20 Z" fill={fill} stroke={stroke} strokeWidth="2" />
        <rect x="18" y="64" width="114" height="8" rx="2" fill="#f7f6f3" stroke="#1b2e44" strokeWidth="1.5" />
      </svg>
    );
  }
  if (category === 'accessory') {
    return (
      <svg viewBox="0 0 120 120" className="w-full h-full max-h-[130px]" aria-hidden="true">
        <path d="M40 42 C40 16 80 16 80 42" fill="none" stroke="#1b2e44" strokeWidth="5" />
        <rect x="22" y="42" width="76" height="62" rx="3" fill={fill} stroke={stroke} strokeWidth="2" />
      </svg>
    );
  }
  // top / outer / traditional
  return (
    <svg viewBox="0 0 140 140" className="w-full h-full max-h-[160px]" aria-hidden="true">
      <path
        d={
          category === 'traditional'
            ? 'M42 16 L18 42 L34 56 L42 48 V126 H98 V48 L106 56 L122 42 L98 16 H82 C82 26 58 26 58 16 Z'
            : 'M42 18 L14 44 L32 62 L44 50 V118 H96 V50 L108 62 L126 44 L98 18 H82 C82 28 58 28 58 18 Z'
        }
        fill={fill}
        stroke={stroke}
        strokeWidth="2"
      />
      {(category === 'outer' || category === 'traditional') && (
        <line x1="70" y1="26" x2="70" y2={category === 'traditional' ? 66 : 118} stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
      )}
    </svg>
  );
}

export function GarmentThumb({ garment, className = '', imgClassName = '', showBadge = false, pinned = false }) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className={`relative flex items-center justify-center ${className}`}>
      {garment?.imagePath && !imgError ? (
        <img
          src={garment.imagePath}
          alt={garment.name || 'Garment'}
          onError={() => setImgError(true)}
          className={`garment-cutout max-h-full max-w-full object-contain select-none ${imgClassName}`}
          loading="lazy"
        />
      ) : (
        <div className="garment-cutout flex h-full w-full items-center justify-center p-2">
          <FallbackGarmentShape category={garment?.category} color={garment?.color} />
        </div>
      )}
      {pinned && (
        <span
          className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-[2px] bg-[#1b2e44] px-2 py-0.5 text-[11px] font-medium text-[#eeecea] shadow-sm"
          aria-label="Kept piece"
        >
          <Lock size={11} />
          Kept
        </span>
      )}
      {showBadge && garment?.status === 'laundry' && (
        <span className="absolute top-2 left-2 rounded-[2px] bg-[#e3e0da] border border-[#1b2e44]/20 px-2 py-0.5 text-[11px] font-medium text-[#1b2e44]">
          Laundry
        </span>
      )}
    </div>
  );
}

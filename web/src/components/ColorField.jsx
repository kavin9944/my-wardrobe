import React from 'react';
import { Sparkles } from 'lucide-react';
import { COMMON_COLORS, resolveColorHex } from '@shared/styles.js';

export function ColorField({
  id,
  label = 'Colour',
  value = '',
  onChange,
  onDetect,
  detecting = false,
  detectLabel = 'Detect with Gemini',
  statusText = '',
  statusTone = 'muted', // 'muted' | 'ok' | 'error'
  placeholder = 'e.g. Sage green, burgundy, navy...',
  labelClassName = 'text-[12px] text-[#4f5d6d]',
}) {
  const listId = `${id}-options`;
  const swatchHex = resolveColorHex(value);
  const statusColor =
    statusTone === 'error'
      ? 'text-[#8f2d26]'
      : statusTone === 'ok'
        ? 'text-[#1b2e44]'
        : 'text-[#4f5d6d]';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className={`block ${labelClassName}`}>
          {label}
        </label>
        {onDetect && (
          <button
            type="button"
            onClick={onDetect}
            disabled={detecting}
            className="ed-link text-[12px] leading-none disabled:opacity-50"
          >
            <Sparkles size={12} />
            {detecting ? 'Detecting...' : detectLabel}
          </button>
        )}
      </div>

      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 rounded-full border border-[#1b2e44]/25"
          style={{ backgroundColor: swatchHex }}
        />
        <input
          id={id}
          type="text"
          list={listId}
          maxLength={30}
          className="ed-input pl-9 capitalize"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
        />
        <datalist id={listId}>
          {COMMON_COLORS.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>

      {statusText && (
        <p className={`mt-1 text-[11.5px] leading-snug ${statusColor}`} aria-live="polite">
          {statusText}
        </p>
      )}
    </div>
  );
}

import React, { useId } from 'react';

/**
 * FloodRescue mark — a live water porthole.
 *
 * Three tide bands drift at different speeds behind a glass disc, the whole
 * water body bobs gently, and the front crest carries a bright waterline, so
 * the mark reads as moving water rather than a flat icon. Painted entirely in
 * currentColor at different opacities, which keeps it legible on the teal,
 * blue, gold and dark brand tiles.
 */

// One period is 20 units. Each path starts at -20 and spans 60 units, so
// shifting it by exactly -20 loops seamlessly.
const band = (crest) => `M-20 0 q 5 ${-crest} 10 0 t 10 0 t 10 0 t 10 0 t 10 0 t 10 0 V 60 H -20 Z`;

const WAVE_BACK = band(3.4);
const WAVE_MID = band(5.2);
const WAVE_FRONT = band(6.6);

export default function BrandMark({ size = 20, className = '' }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `fr-water-${uid}`;
  const depthId = `fr-depth-${uid}`;
  const glassId = `fr-glass-${uid}`;

  return (
    <svg
      className={`brand-glyph${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="20" cy="20" r="14.6" />
        </clipPath>
        <linearGradient id={depthId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.42" />
          <stop offset="0.55" stopColor="currentColor" stopOpacity="0.62" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.8" />
        </linearGradient>
        <radialGradient id={glassId} cx="0.28" cy="0.16" r="0.85">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.26" />
          <stop offset="0.55" stopColor="currentColor" stopOpacity="0.06" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {/* damp glass interior */}
        <circle cx="20" cy="20" r="14.6" fill="currentColor" opacity="0.13" />

        <g className="brand-water">
          {/* faint far band, shallowest */}
          <g transform="translate(0 17.2)">
            <g className="brand-wave">
              <path d={WAVE_BACK} fill="currentColor" opacity="0.16" />
            </g>
          </g>

          {/* middle band */}
          <g transform="translate(0 20.4)">
            <g className="brand-wave brand-wave-mid">
              <path d={WAVE_MID} fill="currentColor" opacity="0.26" />
            </g>
          </g>

          {/* front band with a specular waterline */}
          <g transform="translate(0 23.4)">
            <g className="brand-wave brand-wave-front">
              <path d={WAVE_FRONT} fill={`url(#${depthId})`} />
              <path
                d={WAVE_FRONT}
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.72"
                strokeWidth="0.9"
              />
            </g>
          </g>
        </g>

        {/* wet sheen across the glass */}
        <rect x="0" y="0" width="40" height="40" fill={`url(#${glassId})`} />
        <g className="brand-glint">
          <ellipse
            cx="12.8"
            cy="11.6"
            rx="6.6"
            ry="3.4"
            fill="currentColor"
            opacity="0.34"
            transform="rotate(-26 12.8 11.6)"
          />
        </g>
      </g>

      {/* rim, slightly lighter on top so the disc reads as glass */}
      <circle cx="20" cy="20" r="14.6" stroke="currentColor" strokeWidth="2.2" strokeOpacity="0.55" />
      <path
        d="M6.28 15.01 A14.6 14.6 0 0 1 33.72 15.01"
        stroke="currentColor"
        strokeOpacity="0.95"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

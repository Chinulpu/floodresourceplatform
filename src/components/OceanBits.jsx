import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, MapPin } from 'lucide-react';
import { watchInView } from './viewport';

/**
 * Fades a section in whenever it enters the viewport — scrolling down or back
 * up — so the page keeps its sense of depth in both directions. It only resets
 * once the block has left the viewport completely, which avoids flicker along
 * the top edge. Purely presentational: content is always in the DOM, so it
 * stays accessible and printable.
 */
export function Reveal({ children, delay = 0, as: Tag = 'div', className = '' }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    // Toggles both ways: the block re-arms once it is fully out of view, so the
    // page keeps its depth on the way back up instead of going flat.
    return watchInView(node, setVisible);
  }, []);

  return (
    <Tag
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </Tag>
  );
}

export function PublicLoader({ label = 'Loading live data…' }) {
  return (
    <div className="public-loading" role="status">
      <span className="orbit" />
      <span>{label}</span>
    </div>
  );
}

export function PublicError({ message, onRetry }) {
  return (
    <div className="public-error" role="alert">
      <AlertTriangle size={16} />
      <span style={{ flex: 1 }}>{message || 'Live data could not be loaded.'}</span>
      {onRetry && (
        <button type="button" className="o-btn o-btn-ghost o-btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

const SEVERITY_COLORS = {
  Critical: '#ff6f61',
  High: '#ffb454',
  Medium: '#f2d16b',
  Low: '#4ff0c0',
};

export function PriorityDot({ severity }) {
  return (
    <i
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: SEVERITY_COLORS[severity] || '#8fb0c6',
      }}
    />
  );
}

export function severityColor(severity) {
  return SEVERITY_COLORS[severity] || '#8fb0c6';
}

export function StageLabel({ stage }) {
  const tone = stage === 'Resolved' ? 'stage-resolved' : stage === 'Rejected' ? 'stage-rejected' : '';
  return <span className={`track-stage-label ${tone}`}>{stage}</span>;
}

export function SectionHead({ eyebrow, title, description, actions, align = 'left' }) {
  return (
    <div
      className="section-intro"
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: 20,
        flexWrap: 'wrap',
        textAlign: align,
      }}
    >
      <div>
        {eyebrow && <span className="pub-eyebrow">{eyebrow}</span>}
        <h2 className="pub-title">{title}</h2>
        {description && <p className="pub-lede">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function CoordinateBadge({ latitude, longitude }) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5 }}>
      <MapPin size={12} />
      {lat.toFixed(4)}, {lng.toFixed(4)}
    </span>
  );
}

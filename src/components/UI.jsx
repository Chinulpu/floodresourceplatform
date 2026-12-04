import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Moon,
  Sun,
  X,
  Waves,
} from 'lucide-react';
import { severityTone, statusTone, missionTone, relativeTime } from '../utils';
import BrandMark from './BrandMark';

export function ThemeToggle() {
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('floodgrid-theme') || 'light'; } catch { return 'light'; }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem('floodgrid-theme', theme); } catch {}
  }, [theme]);

  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
      aria-label={`Switch to ${theme === 'dark' ? 'day' : 'night'} theme`}
      title={`Switch to ${theme === 'dark' ? 'day' : 'night'} theme`}
    >
      {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

export function Brand({ compact = false, light = false }) {
  return (
    <div className={`brand ${compact ? 'brand-compact' : ''} ${light ? 'brand-light' : ''}`}>
      <span className="brand-mark">
        <BrandMark size={compact ? 18 : 21} />
      </span>
      {!compact && (
        <span className="brand-word">
          Flood<span>Rescue</span>
        </span>
      )}
    </div>
  );
}

export function SeverityPill({ severity, size = 'md' }) {
  return (
    <span className={`pill severity-pill tone-${severityTone(severity)} size-${size}`}>
      <span className="pill-dot" />
      {severity}
    </span>
  );
}

export function StatusPill({ status, size = 'md' }) {
  return <span className={`pill status-pill tone-${statusTone(status)} size-${size}`}>{status}</span>;
}

export function MissionPill({ status, size = 'md' }) {
  return <span className={`pill status-pill tone-${missionTone(status)} size-${size}`}>{status}</span>;
}

export function DemoBadge({ label = 'DEMO DATA' }) {
  return <span className="demo-badge">{label}</span>;
}

export function Spinner({ size = 20, label }) {
  return (
    <span className="spinner-wrap" role="status">
      <Loader2 size={size} className="spin" />
      {label && <span>{label}</span>}
    </span>
  );
}

export function PageLoader({ label = 'Loading operations data' }) {
  return (
    <div className="page-loader">
      <div className="loader-orbit">
        <span />
      </div>
      <p>{label}</p>
    </div>
  );
}

export function ErrorState({ message = 'Something went wrong.', onRetry, dark = false }) {
  return (
    <div className={`error-state ${dark ? 'dark' : ''}`}>
      <AlertTriangle size={26} />
      <div>
        <strong>Unable to load</strong>
        <p>{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon = Waves, title, description, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={24} />
      </span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions, children }) {
  return (
    <header className="page-header">
      <div className="page-header-copy">
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {children}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

export function SectionHeading({ title, description, actions, icon: Icon }) {
  return (
    <div className="section-heading">
      <div>
        <h2>
          {Icon && <Icon size={17} />}
          {title}
        </h2>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function StatCard({ label, value, detail, icon: Icon, tone = 'default', trend, onClick, className = '' }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`stat-card stat-${tone} ${className}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className="stat-icon">
            <Icon size={18} />
          </span>
        )}
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-bottom">
        {detail && <span>{detail}</span>}
        {trend && <span className="stat-trend">{trend}</span>}
      </div>
    </Tag>
  );
}

export function ProgressBar({ value, total, tone = 'teal', label, showValue = true }) {
  const percentage = total ? Math.max(0, Math.min(100, Math.round((value / total) * 100))) : 0;
  return (
    <div className="progress-block">
      {(label || showValue) && (
        <div className="progress-label">
          <span>{label}</span>
          {showValue && <strong>{percentage}%</strong>}
        </div>
      )}
      <div className="progress-track">
        <span className={`progress-fill fill-${tone}`} style={{ width: `${percentage}%` }} />
      </div>
    </div>
  );
}

export function ScoreRing({ score, size = 66, label, band }) {
  const radius = (size - 10) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = Math.max(0, Math.min(100, Number(score) || 0));
  const offset = circumference - (value / 100) * circumference;
  return (
    <div className="score-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={radius} className="score-track" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className={`score-fill band-${String(band || '').toLowerCase()}`}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="score-number">{Math.round(value)}</span>
      {label && <span className="score-caption">{label}</span>}
    </div>
  );
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md', className = '' }) {
  useEffect(() => {
    if (!open) return undefined;
    const handler = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', handler);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.classList.remove('modal-open');
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <div className={`modal-card modal-${size} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            {title && <h2>{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer, wide = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const handler = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', handler);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.classList.remove('modal-open');
    };
  }, [open, onClose]);

  return (
    <>
      <div className={`drawer-scrim ${open ? 'is-open' : ''}`} onClick={onClose} />
      <aside className={`drawer ${open ? 'is-open' : ''} ${wide ? 'drawer-wide' : ''}`} aria-hidden={!open}>
        <div className="drawer-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close panel">
            <X size={18} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-footer">{footer}</div>}
      </aside>
    </>
  );
}

export function CopyButton({ value, label = 'Copy' }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" className="copy-btn" onClick={copy}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function ActivityFeed({ items = [], dark = false }) {
  return (
    <ol className={`activity-feed ${dark ? 'activity-dark' : ''}`}>
      {items.map((item, index) => (
        <li key={item.id || index}>
          <span className={`activity-dot ${item.tone || ''}`}>
            {item.complete ? <Check size={11} /> : null}
          </span>
          <div>
            <strong>{item.title}</strong>
            {item.description && <p>{item.description}</p>}
            <span>{relativeTime(item.time)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function InlineStat({ label, value, tone, icon: Icon }) {
  return (
    <div className={`inline-stat ${tone ? `inline-${tone}` : ''}`}>
      {Icon && <Icon size={15} />}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function SuccessMark() {
  return (
    <span className="success-mark">
      <CheckCircle2 size={28} />
    </span>
  );
}

export function TextLink({ href, children, external = false }) {
  if (external) {
    return (
      <a className="text-link" href={href} target="_blank" rel="noreferrer">
        {children} <ArrowUpRight size={13} />
      </a>
    );
  }
  return (
    <a className="text-link" href={href}>
      {children} <ArrowUpRight size={13} />
    </a>
  );
}

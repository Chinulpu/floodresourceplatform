import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  MapPin,
  Radio,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { api } from '../../api';
import { PublicError, PublicLoader, Reveal, SectionHead } from '../../components/OceanBits';
import { formatDateTime } from '../../utils';

const LEVELS = ['All', 'Severe', 'Warning', 'Watch'];

const LEVEL_COPY = {
  Severe: { label: 'Severe', note: 'Act now', icon: Siren },
  Warning: { label: 'Warning', note: 'Prepare to move', icon: AlertTriangle },
  Watch: { label: 'Watch', note: 'Stay ready', icon: BellRing },
};

function AlertCard({ alert }) {
  const meta = LEVEL_COPY[alert.level] || LEVEL_COPY.Watch;
  const Icon = meta.icon;
  return (
    <article className={`relief-alert level-${alert.level.toLowerCase()}`}>
      <div className="relief-alert-head">
        <span className="relief-alert-badge">
          <Icon size={14} /> {meta.label}
        </span>
        <span className="relief-alert-time">
          <Clock size={12} /> issued {formatDateTime(alert.startsAt)}
        </span>
      </div>
      <h3>{alert.title}</h3>
      <p className="relief-alert-region">
        <MapPin size={12} /> {alert.region}
      </p>
      <p>{alert.message}</p>
      {alert.action && (
        <div className="relief-alert-action">
          <ShieldCheck size={14} />
          <span>{alert.action}</span>
        </div>
      )}
      <div className="relief-alert-foot">
        <span>{alert.source || 'State Disaster Management Authority'}</span>
        <span className="demo-note">DEMO DATA</span>
      </div>
    </article>
  );
}

export default function AlertsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [level, setLevel] = useState('All');

  const load = () => {
    setError('');
    api('/public/alerts')
      .then(setData)
      .catch((err) => setError(err.message));
  };

  useEffect(load, []);

  const alerts = data?.alerts || [];
  const filtered = useMemo(
    () => (level === 'All' ? alerts : alerts.filter((alert) => alert.level === level)),
    [alerts, level],
  );
  const severe = alerts.filter((alert) => alert.level === 'Severe').length;

  return (
    <>
      <section className="page-hero alert-page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Early warning</span>
          <h1>Alerts &amp; warnings</h1>
          <p>
            District-level flood warnings, the action to take and where to go. Warnings are issued by
            the state disaster authority; this page is a demonstration feed.
          </p>
          <div className="alert-page-stats">
            <span><Radio size={13} /> {alerts.length} active alerts</span>
            <span><Siren size={13} /> {severe} severe</span>
            <span><Clock size={13} /> Updated {data ? formatDateTime(data.generatedAt) : '…'}</span>
          </div>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 36 }}>
        <div className="pub-container">
          <SectionHead
            eyebrow="Live feed"
            title="What is happening right now"
            description="Filter by level. Severe means act immediately; Warning means prepare to move; Watch means stay ready."
          />

          <div className="filter-row" role="tablist" aria-label="Alert level">
            {LEVELS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={level === item}
                className={`filter-chip ${level === item ? 'is-active' : ''}`}
                onClick={() => setLevel(item)}
              >
                {item}
                {item !== 'All' && <b>{alerts.filter((alert) => alert.level === item).length}</b>}
              </button>
            ))}
          </div>

          {error && <PublicError message={error} onRetry={load} />}
          {!data && !error && <PublicLoader label="Loading the alert feed…" />}

          {data && !filtered.length && (
            <div className="public-empty">
              <CheckCircle2 size={26} />
              <strong>No {level.toLowerCase()} alerts</strong>
              <span>New warnings appear here as soon as the authority issues them.</span>
            </div>
          )}

          <div className="relief-alert-grid">
            {filtered.map((alert, index) => (
              <Reveal key={alert.id} delay={index * 60}>
                <AlertCard alert={alert} />
              </Reveal>
            ))}
          </div>

          <div className="alert-actions-row">
            <div className="panel alert-help-panel">
              <h3>In immediate danger?</h3>
              <p>
                Warnings are information. If water is entering your home or someone is injured, submit
                an SOS — it reaches the operator queue immediately and does not need an account.
              </p>
              <div className="alert-help-actions">
                <Link to="/#report" className="o-btn o-btn-primary">
                  <Siren size={15} /> Report an emergency
                </Link>
                <a href="tel:112" className="o-btn o-btn-ghost">
                  Call 112
                </a>
              </div>
            </div>
            <div className="panel alert-help-panel">
              <h3>Not in danger yet?</h3>
              <p>
                Check the nearest relief camp, keep your documents and medicines packed, and tell
                someone where you are going.
              </p>
              <div className="alert-help-actions">
                <Link to="/shelters" className="o-btn o-btn-soft">
                  Find a shelter <ArrowRight size={14} />
                </Link>
                <Link to="/prepare" className="o-btn o-btn-ghost">
                  Prepare checklist
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BellRing,
  CheckCircle2,
  ChevronRight,
  Compass,
  LifeBuoy,
  Network,
  Radio,
  Route,
  ShieldCheck,
  Siren,
  Sparkles,
  Users,
  Waves,
} from 'lucide-react';
import { api } from '../api';
import { Brand, DemoBadge, ProgressBar, ThemeToggle } from '../components/UI';
import { IndiaOverviewMap } from '../components/MapViews';
import { formatNumber, relativeTime } from '../utils';

const workflow = [
  {
    icon: Siren,
    step: '01',
    title: 'Citizen requests help',
    text: 'Location, people affected, emergency type and severity are captured with an optional SOS flag.',
  },
  {
    icon: Network,
    step: '02',
    title: 'Geography reveals demand',
    text: 'DBSCAN groups nearby requests using real Haversine distance, exposing high-density emergency zones.',
  },
  {
    icon: Sparkles,
    step: '03',
    title: 'Resources are prioritized',
    text: 'Severity, population, medical need, vulnerability, recency and proximity produce an explainable score.',
  },
  {
    icon: Route,
    step: '04',
    title: 'Operators approve and track',
    text: 'Teams, boats, vehicles and supplies are assigned only after human approval, then tracked to completion.',
  },
];

export default function Landing() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api('/public/overview')
      .then(setData)
      .catch(() => setError(true));
  }, []);

  const stats = data?.stats || {};
  const zones = data?.priorityZones || [];
  const maxScore = Math.max(1, ...zones.map((zone) => Number(zone.score) || 0));

  return (
    <div className="landing">
      <header className="landing-nav">
        <Link to="/"><Brand light /></Link>
        <nav>
          <a href="#how-it-works">How it works</a>
          <a href="#live-demand">Live demand</a>
          <a href="#portals">Portals</a>
        </nav>
        <div className="landing-nav-actions">
          <ThemeToggle />
          <Link to="/ops/login" className="btn btn-ghost-light btn-sm">Operator console</Link>
          <Link to="/portal/login" className="btn btn-primary btn-sm">Citizen portal <ArrowRight size={14} /></Link>
        </div>
      </header>

      <section className="hero">
        <div className="hero-grid-overlay" />
        <div className="hero-glow hero-glow-a" />
        <div className="hero-glow hero-glow-b" />
        <div className="hero-content">
          <div className="hero-copy">
            <div className="hero-kicker">
              <span className="live-badge"><span /> LIVE COORDINATION</span>
              <span>India monsoon response · National theatre</span>
            </div>
            <h1>
              Every rescue request.
              <br />
              <em>One coordinated response.</em>
            </h1>
            <p className="hero-lede">
              FloodGrid connects citizens in danger with incident commanders across India — clustering
              live rescue demand, ranking flood zones and optimising the deployment of teams, boats and supplies.
            </p>
            <div className="hero-ctas">
              <Link to="/portal" className="btn btn-emergency btn-lg">
                <LifeBuoy size={18} /> Need rescue? Start here
              </Link>
              <Link to="/ops/login" className="btn btn-dark-outline btn-lg">
                Open command centre <ArrowRight size={16} />
              </Link>
            </div>
            <div className="hero-trust">
              <span><ShieldCheck size={15} /> Verified operator workflow</span>
              <span><CheckCircle2 size={15} /> Human approval required</span>
              <span><Radio size={15} /> Live status updates</span>
            </div>
          </div>

          <div className="hero-signal-card">
            <div className="signal-card-top">
              <div>
                <span className="signal-eyebrow"><Activity size={14} /> Operational demand signal</span>
                <strong>Rescue priority queue</strong>
              </div>
              <DemoBadge />
            </div>
            <IndiaOverviewMap zones={zones} height={186} />
            <div className="signal-zones">
              {zones.length ? zones.slice(0, 3).map((zone) => (
                <div className="signal-zone" key={zone.id || zone.clusterCode}>
                  <div className="signal-zone-main">
                    <strong>{zone.name}</strong>
                    <span>{zone.requestCount} requests · {formatNumber(zone.totalPeople)} people</span>
                  </div>
                  <div className="signal-zone-score">
                    <span style={{ width: `${(Number(zone.score) / maxScore) * 100}%` }} />
                    <b>{Number(zone.score).toFixed(1)}</b>
                  </div>
                </div>
              )) : (
                <div className="signal-empty">{error ? 'Demand signal unavailable.' : 'Loading live demand…'}</div>
              )}
            </div>
            <div className="signal-footer">
              <span><span className="status-light" /> DBSCAN clustering active</span>
              <span>{data ? relativeTime(data.generatedAt) : '—'}</span>
            </div>
          </div>
        </div>

        <div className="hero-stats">
          <div><span>Open requests</span><strong>{data ? formatNumber(stats.openRequests) : '—'}</strong><small>Across the flood theatre</small></div>
          <div><span>People awaiting help</span><strong>{data ? formatNumber(stats.peopleAwaiting) : '—'}</strong><small>{data ? `${stats.criticalOpen} critical emergencies` : 'Live operational data'}</small></div>
          <div><span>Demand clusters</span><strong>{data ? formatNumber(stats.clusters) : '—'}</strong><small>Geospatial hot spots</small></div>
          <div><span>Active missions</span><strong>{data ? formatNumber(stats.activeMissions) : '—'}</strong><small>{data ? `${stats.teamsAvailable} teams ready` : 'Rescue coordination'}</small></div>
        </div>
      </section>

      <section className="landing-section how-section" id="how-it-works">
        <div className="section-intro">
          <span className="eyebrow">The response chain</span>
          <h2>From a citizen's call for help to a completed rescue.</h2>
          <p>
            Every step is connected to the live database and designed around real emergency operations,
            not simulated screens.
          </p>
        </div>
        <div className="workflow-grid">
          {workflow.map(({ icon: Icon, step, title, text }, index) => (
            <div className="workflow-card" key={step}>
              <span className="workflow-step">{step}</span>
              <span className="workflow-icon"><Icon size={21} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              {index < workflow.length - 1 && <ChevronRight className="workflow-arrow" size={18} />}
            </div>
          ))}
        </div>
      </section>

      <section className="landing-section live-section" id="live-demand">
        <div className="live-copy">
          <span className="eyebrow">Live demand picture</span>
          <h2>Operators see the flood as a system, not a queue.</h2>
          <p>
            Nearby requests become operational zones. Each zone carries its population, critical load,
            required boats and medical supplies, assigned resources and unmet demand.
          </p>
          <ul className="feature-list">
            <li><Compass size={17} /><span><strong>Real geography.</strong> Haversine distance determines what is truly nearby.</span></li>
            <li><Network size={17} /><span><strong>Explainable priorities.</strong> Seven weighted factors rank every zone.</span></li>
            <li><Users size={17} /><span><strong>Capacity-aware deployment.</strong> Team skills, availability and capacity are validated.</span></li>
            <li><BellRing size={17} /><span><strong>Citizens stay informed.</strong> Each request keeps its own ID and tracking timeline.</span></li>
          </ul>
          <Link to="/ops/login" className="btn btn-primary">Explore the command centre <ArrowRight size={16} /></Link>
        </div>
        <div className="live-zones-panel">
          <div className="live-zones-head">
            <div><span className="live-dot" /> Priority zones</div>
            <span>{data ? `${zones.length} highest-ranked` : 'Loading'}</span>
          </div>
          {zones.map((zone, index) => (
            <div className="zone-row" key={zone.id || zone.clusterCode}>
              <span className={`zone-rank rank-${index + 1}`}>{String(index + 1).padStart(2, '0')}</span>
              <div className="zone-row-body">
                <div><strong>{zone.name}</strong><span>{zone.clusterCode}</span></div>
                <div className="zone-meta">
                  <span>{zone.requestCount} requests</span>
                  <span>{formatNumber(zone.totalPeople)} people</span>
                  <span className={zone.criticalCount > 0 ? 'critical-text' : ''}>{zone.criticalCount} critical</span>
                </div>
                <ProgressBar value={zone.score} total={100} tone={Number(zone.score) >= 65 ? 'amber' : 'teal'} showValue={false} />
              </div>
              <b className="zone-score">{Number(zone.score || 0).toFixed(1)}</b>
            </div>
          ))}
          {!zones.length && <div className="zones-loading">{error ? 'Could not load demand zones.' : 'Reading database…'}</div>}
          <div className="live-zones-foot">
            <span><Radio size={13} /> Updates as new requests arrive</span>
            <Link to="/ops/map">Open live map <ArrowRight size={13} /></Link>
          </div>
        </div>
      </section>

      <section className="landing-section portals-section" id="portals">
        <div className="section-intro centered">
          <span className="eyebrow">Two connected experiences</span>
          <h2>Built for the person in danger and the team responding.</h2>
        </div>
        <div className="portal-cards">
          <div className="portal-card citizen-card">
            <span className="portal-card-icon"><LifeBuoy size={24} /></span>
            <span className="eyebrow">Citizen portal</span>
            <h3>Request help. Know what happens next.</h3>
            <p>Register, submit an SOS or rescue request, mark vulnerable people and follow your rescue live.</p>
            <ul>
              <li><CheckCircle2 size={15} /> Map or GPS location</li>
              <li><CheckCircle2 size={15} /> Minimal emergency form</li>
              <li><CheckCircle2 size={15} /> Unique request ID and timeline</li>
              <li><CheckCircle2 size={15} /> Operator notifications</li>
            </ul>
            <div className="portal-card-actions">
              <Link to="/portal/register" className="btn btn-primary">Create citizen account</Link>
              <Link to="/portal/login" className="text-link">Sign in <ArrowRight size={14} /></Link>
            </div>
          </div>
          <div className="portal-card operator-card-landing">
            <span className="portal-card-icon"><Radio size={24} /></span>
            <span className="eyebrow light">Operator command</span>
            <h3>See demand. Deploy with reason.</h3>
            <p>Cluster requests, select zones, generate optimization plans and track every mission to completion.</p>
            <ul>
              <li><CheckCircle2 size={15} /> Live demand map and heat layer</li>
              <li><CheckCircle2 size={15} /> DBSCAN radius configuration</li>
              <li><CheckCircle2 size={15} /> Team and supply validation</li>
              <li><CheckCircle2 size={15} /> Mission-level rescue tracking</li>
            </ul>
            <div className="portal-card-actions">
              <Link to="/ops/login" className="btn btn-primary">Open command centre</Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-main">
          <div>
            <Brand light />
            <p>Flood rescue coordination and resource optimization platform.</p>
          </div>
          <div className="footer-links">
            <div><strong>Citizens</strong><Link to="/portal">Citizen portal</Link><Link to="/portal/new">Request rescue</Link></div>
            <div><strong>Operations</strong><Link to="/ops/login">Command centre</Link><Link to="/ops/map">Demand map</Link></div>
            <div><strong>Emergency</strong><span>National emergency: 112</span><span>Disaster helpline: 1078</span></div>
          </div>
        </div>
        <div className="landing-footer-bottom">
          <span>© {new Date().getFullYear()} FloodGrid · Demonstration system</span>
          <span>All seeded information is labelled DEMO DATA · India monsoon flood scenario</span>
        </div>
      </footer>
    </div>
  );
}

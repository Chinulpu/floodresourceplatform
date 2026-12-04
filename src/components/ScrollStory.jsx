import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  MapPin,
  Network,
  Radio,
  Route,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { formatNumber } from '../utils';
import { watchInView } from './viewport';

const STEPS = [
  {
    key: 'see',
    icon: Radio,
    kicker: 'Live picture',
    title: 'Every call on one map',
    text:
      'Requests, shelters, teams and missions share a single picture, so nobody works from a stale whiteboard. Layers, filters and geospatial clustering come standard.',
    to: '/live-map',
    cta: 'Open the live map',
  },
  {
    key: 'decide',
    icon: Network,
    kicker: 'Explainable priority',
    title: 'Priority you can defend',
    text:
      'A transparent score weighs severity, people at risk, waiting time and distance — the same inputs every time, itemised line by line for the operator.',
    to: '/analytics',
    cta: 'See how scoring works',
  },
  {
    key: 'deploy',
    icon: Truck,
    kicker: 'Human approval',
    title: 'The nearest capable team',
    text:
      'Nearby calls are clustered into one zone, then boats, vehicles and medical stock are matched against capacity and distance. Nothing moves until a human approves it.',
    to: '/ops/login',
    cta: 'Enter the command centre',
  },
];

function SeePanel() {
  return (
    <>
      <div className="story-panel-head">
        <span className="story-tag"><Radio size={12} /> Interface preview</span>
        <span className="story-sector"><MapPin size={12} /> Sector 4 · Guwahati</span>
      </div>
      <div className="story-map" aria-hidden="true">
        <span className="story-map-grid" />
        <span className="story-cluster" />
        <i className="story-pin pin-a"><MapPin size={11} /></i>
        <i className="story-pin pin-b"><MapPin size={11} /></i>
        <i className="story-pin pin-c"><MapPin size={11} /></i>
        <i className="story-pin is-team pin-d"><Truck size={11} /></i>
        <div className="story-float">
          <strong>Roof rescue · 4 people</strong>
          <span>Critical priority · team assigned</span>
        </div>
      </div>
      <dl className="story-metrics">
        <div><dt>Requests</dt><dd>18</dd></div>
        <div><dt>Zones</dt><dd>3</dd></div>
        <div><dt>Teams</dt><dd>6</dd></div>
      </dl>
    </>
  );
}

function DecidePanel() {
  return (
    <>
      <div className="story-panel-head">
        <span className="story-tag"><Network size={12} /> Interface preview</span>
        <span className="story-sector">Ranked zones</span>
      </div>
      <ul className="story-ranks">
        {[
          { name: 'Sector 4 · riverside ward', people: 42, score: 92, tone: 'critical' },
          { name: 'Sector 2 · market colony', people: 26, score: 74, tone: 'high' },
          { name: 'Sector 7 · school shelter', people: 11, score: 48, tone: 'medium' },
        ].map((zone) => (
          <li key={zone.name}>
            <div className="story-rank-top">
              <strong>{zone.name}</strong>
              <b>{zone.score}</b>
            </div>
            <span className="story-rank-bar">
              <i className={`tone-${zone.tone}`} style={{ width: `${zone.score}%` }} />
            </span>
            <span className="story-rank-meta">{zone.people} people · waiting time weighted</span>
          </li>
        ))}
      </ul>
      <p className="story-panel-note">Every score shows its inputs — no black box.</p>
    </>
  );
}

function DeployPanel() {
  return (
    <>
      <div className="story-panel-head">
        <span className="story-tag"><ShieldCheck size={12} /> Interface preview</span>
        <span className="story-sector">Recommendation</span>
      </div>
      <div className="story-mission">
        <div className="story-mission-top">
          <span className="story-team-icon"><Truck size={16} /></span>
          <div>
            <strong>Boat 04 · Rescue team</strong>
            <span>8 seats · medical trained · 1.4 km</span>
          </div>
          <span className="story-badge">Proposed</span>
        </div>
        <span className="story-route" aria-hidden="true">
          <i className="story-route-line" />
          <i className="story-route-dot from" />
          <i className="story-route-dot to" />
        </span>
        <div className="story-mission-foot">
          <span><Route size={12} /> 6 min ETA</span>
          <span><BellRing size={12} /> Notified</span>
        </div>
      </div>
      <ul className="story-supplies">
        <li>Oral rehydration kits</li>
        <li>Blankets</li>
        <li>First-aid box</li>
      </ul>
      <p className="story-panel-note">Approve, edit or reject — the operator decides.</p>
    </>
  );
}

const PANELS = [SeePanel, DecidePanel, DeployPanel];

/**
 * Apple-style pinned showcase: the visual column stays in place while the
 * copy scrolls past it, and the panel in view is the one shown. Falls back to
 * a plain stacked layout on small screens and with reduced motion.
 */
export default function ScrollStory() {
  const wrapRef = useRef(null);
  const [active, setActive] = useState(0);

  // The panel follows whichever step sits at the middle of the viewport. Reading
  // the scroll position directly (once per frame, three rects) is cheaper and far
  // more predictable than firing from IntersectionObserver callbacks.
  useEffect(() => {
    const root = wrapRef.current;
    if (!root) return undefined;
    const nodes = Array.from(root.querySelectorAll('[data-story-step]'));
    if (!nodes.length) return undefined;

    let last = 0;
    const update = () => {
      const mid = window.innerHeight * 0.5;
      let next = 0;
      let best = Infinity;
      nodes.forEach((node, index) => {
        const rect = node.getBoundingClientRect();
        const centre = rect.top + rect.height / 2;
        const coversMiddle = rect.top <= mid && rect.bottom >= mid;
        const distance = Math.abs(centre - mid) + (coversMiddle ? 0 : 1e6);
        if (distance < best) {
          best = distance;
          next = index;
        }
      });
      setActive(next);
    };
    const onScroll = () => {
      const now = performance.now();
      if (now - last < 60) return;
      last = now;
      update();
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div className="story" ref={wrapRef}>
      <div className="story-intro">
        <span className="pub-eyebrow">Inside the console</span>
        <h2 className="pub-title">From a cry for help to a boat in the water</h2>
        <p className="pub-lede">
          Three moves, one screen. Scroll to walk the same path an operator takes during a live
          response.
        </p>
      </div>

      <div className="story-layout">
        <div className="story-stage">
          <div className="story-stage-inner">
            <span className="story-rail" aria-hidden="true">
              <i style={{ transform: `scaleY(${(active + 1) / STEPS.length})` }} />
            </span>
            {PANELS.map((Panel, index) => (
              <div
                key={STEPS[index].key}
                className={`story-panel ${index === active ? 'is-active' : ''}`}
                aria-hidden={index !== active}
              >
                <Panel />
              </div>
            ))}
            <span className="story-stage-foot">Sample layout for illustration</span>
          </div>
        </div>

        <div className="story-steps">
          {STEPS.map(({ icon: Icon, key, kicker, title, text, to, cta }, index) => {
            const Panel = PANELS[index];
            return (
            <div
              key={key}
              data-story-step={index}
              className={`story-step ${index === active ? 'is-active' : ''}`}
            >
              {/* Narrow screens have no pinned column, so each step carries its own visual. */}
              <div className="story-step-visual" aria-hidden="true">
                <div className="story-panel is-active">
                  <Panel />
                </div>
              </div>
              <span className="story-step-num">0{index + 1}</span>
              <span className="story-step-icon"><Icon size={18} /></span>
              <span className="story-step-kicker">{kicker}</span>
              <h3>{title}</h3>
              <p>{text}</p>
              <Link to={to} className="story-step-link">
                {cta} <ArrowRight size={14} />
              </Link>
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Words rise into place one after another as the block enters the viewport. */
export function WordReveal({ eyebrow, text, sub }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    return watchInView(node, setSeen);
  }, []);

  const words = text.split(' ');

  return (
    <div ref={ref} className={`word-reveal ${seen ? 'is-seen' : ''}`}>
      {eyebrow && <span className="pub-eyebrow">{eyebrow}</span>}
      <h2 aria-label={text}>
        {words.map((word, index) => (
          <span
            className="word"
            key={`${word}-${index}`}
            aria-hidden="true"
            style={{ transitionDelay: `${index * 42}ms` }}
          >
            {word}
          </span>
        ))}
      </h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}

/** Counts a live statistic up when it scrolls into view. */
export function CountUp({ value, duration = 1300 }) {
  const target = Number(value);
  const ref = useRef(null);
  const [shown, setShown] = useState(Number.isFinite(target) ? 0 : null);

  useEffect(() => {
    if (!Number.isFinite(target)) return undefined;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setShown(target);
      return undefined;
    }
    const node = ref.current;
    if (!node) return undefined;
    let frame = 0;
    let started = 0;
    let stop = () => {};
    const tick = (now) => {
      if (!started) started = now;
      const progress = Math.min(1, (now - started) / duration);
      setShown(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };
    stop = watchInView(node, (inView) => {
      if (!inView) return;
      stop();
      // Frames are paused while the tab is hidden, so show the real figure
      // instead of leaving the counter parked at zero.
      const canFrame =
        typeof window.requestAnimationFrame === 'function' && document.visibilityState !== 'hidden';
      if (canFrame) frame = window.requestAnimationFrame(tick);
      else setShown(target);
    });
    return () => {
      stop();
      window.cancelAnimationFrame(frame);
    };
  }, [target, duration]);

  return <span ref={ref}>{formatNumber(shown == null ? target : shown)}</span>;
}

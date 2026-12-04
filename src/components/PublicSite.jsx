import React, { useEffect, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router-dom';
import { ArrowUp, Bell, LifeBuoy, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/alerts', label: 'Alerts' },
  { to: '/shelters', label: 'Shelters' },
  { to: '/track', label: 'Track' },
  { to: '/live-map', label: 'Live Map' },
  { to: '/prepare', label: 'Prepare' },
  { to: '/about', label: 'About' },
];

export function PublicBrand({ light = true }) {
  return (
    <Link to="/" className="pub-brand" aria-label="FloodRescue home">
      <span className="pub-brand-mark">
        <BrandMark size={24} />
      </span>
      <span className="pub-brand-text">
        <strong>FloodRescue</strong>
        <span>Rescue. Restore. Rebuild.</span>
      </span>
    </Link>
  );
}

function PublicNav() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // The bar tightens once the page starts moving. Reading scrollY inside a
  // rAF keeps it off the scroll thread, and setting the same value is a no-op.
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      setScrolled(window.scrollY > 14);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const portalPath = user?.kind === 'operator' ? '/ops' : '/portal';
  const portalLabel = user?.kind === 'operator' ? 'Command Centre' : 'My Portal';
  const alertPath = user?.kind === 'operator'
    ? '/ops/requests'
    : user?.kind === 'citizen'
      ? '/portal/notifications'
      : '/track';

  return (
    <header className={`pub-nav ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="pub-nav-inner">
        <PublicBrand />
        <nav className="pub-links" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? 'is-active' : '')}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="pub-actions">
          <Link to="/#report" className="o-btn o-btn-primary o-btn-sm pub-help-btn">
            <LifeBuoy size={14} /> Get help
          </Link>
          <Link to={alertPath} className="pub-bell" aria-label="Emergency alerts">
            <Bell size={17} />
            <b />
          </Link>
          {user ? (
            <>
              <Link to={portalPath} className="o-btn o-btn-soft o-btn-sm pub-portal">
                {user.kind === 'operator' ? <ShieldCheck size={14} /> : <LifeBuoy size={14} />}
                {portalLabel}
              </Link>
              <button
                type="button"
                className="pub-bell"
                title="Sign out"
                aria-label="Sign out"
                onClick={() => logout().then(() => navigate('/'))}
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <>
              <Link
                to="/ops/login"
                className="o-btn o-btn-ghost o-btn-sm pub-operator"
                title="Operator command centre"
              >
                <ShieldCheck size={14} /> Operator
              </Link>
              <Link to="/login" className="o-btn o-btn-ghost o-btn-sm pub-signin">
                Sign in
              </Link>
            </>
          )}
          <button
            type="button"
            className="pub-menu-btn"
            aria-label="Toggle navigation"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="pub-mobile-menu">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? 'is-active' : '')}
            >
              {item.label}
            </NavLink>
          ))}
          {user ? (
            <>
              <Link to={portalPath}>{portalLabel}</Link>
              <button
                type="button"
                className="pub-mobile-signout"
                onClick={() => logout().then(() => navigate('/'))}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="o-btn o-btn-primary o-btn-sm">
                Sign in
              </Link>
              <Link to="/ops/login">Operator console</Link>
            </>
          )}
        </div>
      )}
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="pub-footer">
      <div className="pub-container">
        <div className="pub-footer-grid">
          <div className="pub-footer-brand">
            <PublicBrand />
            <p>
              A flood rescue resource optimization platform connecting citizens in danger with the
              teams, boats, medical support and supplies that can reach them.
            </p>
            <div className="pub-socials">
              <a href="https://github.com" target="_blank" rel="noreferrer">GitHub</a>
              <a href="https://linkedin.com" target="_blank" rel="noreferrer">LinkedIn</a>
              <a href="https://youtube.com" target="_blank" rel="noreferrer">YouTube</a>
              <a href="https://www.openstreetmap.org" target="_blank" rel="noreferrer">OpenStreetMap</a>
            </div>
          </div>

          <div className="pub-footer-col">
            <h4>Platform</h4>
            <Link to="/">Home</Link>
            <Link to="/alerts">Alerts &amp; warnings</Link>
            <Link to="/shelters">Shelter finder</Link>
            <Link to="/prepare">Preparedness</Link>
            <Link to="/track">Track Request</Link>
            <Link to="/live-map">Live Map</Link>
          </div>

          <div className="pub-footer-col">
            <h4>Operations</h4>
            <Link to="/safe">I&apos;m safe check-in</Link>
            <Link to="/resources">Relief Resources</Link>
            <Link to="/analytics">Analytics</Link>
            <Link to="/about">About the Platform</Link>
            <Link to="/login">Citizen Login</Link>
            <Link to="/ops/login">Operator Console</Link>
          </div>

          <div className="pub-footer-col">
            <h4>Emergency</h4>
            <div className="pub-footer-emergency">
              <strong>National emergency · 112</strong>
              <span>Disaster helpline · 1078</span>
              <span>Ambulance · 108</span>
            </div>
            <span>Flood control room · 16163</span>
            <span>Coordination desk · ops@floodrescue.gov</span>
          </div>
        </div>

        <div className="pub-footer-bottom">
          <span>© {new Date().getFullYear()} FloodRescue · Rescue. Restore. Rebuild.</span>
          <span>
            Demonstration platform · operational records are labeled DEMO DATA · Map data ©
            OpenStreetMap contributors
          </span>
        </div>
      </div>
    </footer>
  );
}

/**
 * Keeps in-page anchors working across routes (the "Get help" button points at
 * `/#report` from every page) and returns to the top on a new page — while
 * leaving the browser's own scroll restoration alone when going back.
 */
function ScrollManager() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (hash) {
      const id = decodeURIComponent(hash.slice(1));
      const target = document.getElementById(id);
      if (!target) return undefined;
      // One frame lets a freshly mounted page finish layout before scrolling.
      const frame = window.requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return () => window.cancelAnimationFrame(frame);
    }
    if (navigationType !== 'POP') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
    return undefined;
  }, [pathname, hash, navigationType]);

  return null;
}

/**
 * Thin gradient bar that fills as the page is read. Purely decorative, and it
 * writes to the DOM directly so scrolling never re-renders the page inside it.
 */
function ScrollProgress() {
  const barRef = useRef(null);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const bar = barRef.current;
      if (!bar) return;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = scrollable > 0 ? window.scrollY / scrollable : 0;
      bar.style.transform = `scaleX(${Math.min(1, Math.max(0, ratio))})`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="pub-scroll-progress" aria-hidden="true">
      <span ref={barRef} />
    </div>
  );
}

/**
 * Always-reachable shortcuts in the corner: the emergency form, the operator
 * door, and a lift back to the top once the page has been read a little.
 */
function QuickDock() {
  const { user } = useAuth();
  const [lifted, setLifted] = useState(false);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      setLifted(window.scrollY > 760);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const operatorHref = user?.kind === 'operator' ? '/ops' : user?.kind === 'citizen' ? '/portal' : '/ops/login';
  const operatorLabel = user?.kind === 'operator' ? 'Command centre' : user?.kind === 'citizen' ? 'My portal' : 'Operator';

  return (
    <div className={`quick-dock ${lifted ? 'is-visible' : ''}`}>
      <Link to="/#report" className="quick-dock-btn quick-dock-primary">
        <LifeBuoy size={15} />
        <span className="quick-dock-label">Get help</span>
      </Link>
      <Link to={operatorHref} className="quick-dock-btn">
        <ShieldCheck size={15} />
        <span className="quick-dock-label">{operatorLabel}</span>
      </Link>
      <button
        type="button"
        className="quick-dock-btn quick-dock-top"
        aria-label="Back to top"
        title="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <ArrowUp size={16} />
      </button>
    </div>
  );
}

export default function PublicLayout() {
  return (
    <div className="public-site">
      <ScrollProgress />
      <ScrollManager />
      <PublicNav />
      <Outlet />
      <QuickDock />
      <PublicFooter />
    </div>
  );
}

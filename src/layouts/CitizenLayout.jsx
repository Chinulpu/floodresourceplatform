import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ClipboardList,
  Home,
  LifeBuoy,
  LogOut,
  Menu,
  ShieldAlert,
  Siren,
  UserRound,
  X,
} from 'lucide-react';
import { api, subscribeEvents } from '../api';
import { useAuth } from '../context/AuthContext';
import { Brand, Modal, ThemeToggle } from '../components/UI';

const navItems = [
  { to: '/portal', label: 'Home', icon: Home, end: true },
  { to: '/portal/my-requests', label: 'My requests', icon: ClipboardList },
  { to: '/portal/notifications', label: 'Notifications', icon: Bell },
];

export default function CitizenLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [summary, setSummary] = useState(null);
  const [sosOpen, setSosOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => {
      api('/citizen/summary')
        .then((data) => active && setSummary(data))
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 20000);
    const unsubscribe = subscribeEvents((event) => {
      if (event === 'notification') load();
    });
    return () => {
      active = false;
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [location.pathname]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const confirmSos = () => {
    setSosOpen(false);
    navigate('/portal/new?sos=1');
  };

  return (
    <div className="citizen-shell">
      <header className="citizen-header">
        <div className="citizen-header-inner">
          <Link to="/portal" className="citizen-brand-link" aria-label="FloodGrid citizen portal">
            <Brand />
            <span className="portal-badge">Citizen portal</span>
          </Link>

          <nav className="citizen-nav" aria-label="Citizen portal navigation">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}>
                <Icon size={16} />
                <span>{label}</span>
                {label === 'Notifications' && summary?.unreadNotifications > 0 && (
                  <b className="nav-count">{summary.unreadNotifications}</b>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="citizen-actions">
            <ThemeToggle />
            <button className="sos-header-btn" onClick={() => setSosOpen(true)}>
              <Siren size={17} />
              SOS
            </button>
            <div className="citizen-user">
              <span className="avatar avatar-citizen">{user?.name?.charAt(0) || 'C'}</span>
              <span className="citizen-user-copy">
                <strong>{user?.name}</strong>
                <small>Citizen account</small>
              </span>
            </div>
            <button className="icon-btn icon-btn-light" onClick={() => logout().then(() => navigate('/portal/login'))} title="Log out">
              <LogOut size={17} />
            </button>
            <button className="icon-btn icon-btn-light mobile-only" onClick={() => setMenuOpen((open) => !open)} aria-label="Toggle menu">
              {menuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="citizen-mobile-menu">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}>
                <Icon size={17} /> {label}
              </NavLink>
            ))}
            <Link to="/portal/new">
              <LifeBuoy size={17} /> Request rescue
            </Link>
            <button onClick={() => setSosOpen(true)}>
              <Siren size={17} /> Emergency SOS
            </button>
          </div>
        )}
      </header>

      <main className="citizen-main">
        <Outlet context={{ summary, refreshSummary: () => api('/citizen/summary').then(setSummary) }} />
      </main>

      <footer className="citizen-footer">
        <div>
          <Brand compact />
          <span>FloodGrid · India flood response demonstration</span>
        </div>
        <div>
          <span className="demo-badge">DEMO DATA</span>
          <span>Emergency services: 999 · For life-threatening danger, call immediately</span>
        </div>
      </footer>

      <button className="floating-sos" onClick={() => setSosOpen(true)} aria-label="Emergency SOS">
        <Siren size={21} />
        <span>SOS</span>
      </button>

      <Modal
        open={sosOpen}
        onClose={() => setSosOpen(false)}
        title="Send an emergency SOS?"
        description="This will start an urgent rescue request. Only use this if you or someone nearby is in immediate danger."
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setSosOpen(false)}>Cancel</button>
            <button className="btn btn-emergency" onClick={confirmSos}>
              <ShieldAlert size={17} /> Confirm SOS
            </button>
          </>
        }
      >
        <div className="sos-confirm-panel">
          <span className="sos-confirm-icon"><Siren size={26} /></span>
          <div>
            <h3>What happens next</h3>
            <ul>
              <li>Your request is flagged as an SOS and appears at the top of the operator queue.</li>
              <li>You will still confirm your location and emergency details on the next screen.</li>
              <li>Keep your phone reachable. Operators may call your contact number.</li>
            </ul>
          </div>
        </div>
        <p className="modal-assurance"><UserRound size={15} /> No unnecessary information is required during an emergency.</p>
      </Modal>
    </div>
  );
}

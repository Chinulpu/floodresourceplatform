import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  ClipboardList,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Map,
  Menu,
  Network,
  Package,
  Radio,
  Route,
  Sparkles,
  X,
} from 'lucide-react';
import { api, subscribeEvents } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Brand, ThemeToggle } from '../components/UI';

const groups = [
  {
    label: 'Operations',
    items: [
      { to: '/ops', label: 'Command overview', icon: LayoutDashboard, end: true },
      { to: '/ops/map', label: 'Rescue demand map', icon: Map },
      { to: '/ops/requests', label: 'Rescue requests', icon: ClipboardList },
      { to: '/ops/clusters', label: 'Clusters & zones', icon: Network },
    ],
  },
  {
    label: 'Response',
    items: [
      { to: '/ops/optimize', label: 'Deployment optimizer', icon: Sparkles },
      { to: '/ops/missions', label: 'Rescue missions', icon: Route },
      { to: '/ops/resources', label: 'Resources & shelters', icon: Package },
    ],
  },
];

export default function OperatorLayout() {
  const { user, logout } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [clock, setClock] = useState(new Date());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pending, setPending] = useState(0);
  const [operatorNotifications, setOperatorNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const loadOperatorNotifications = useCallback(() => {
    api('/operator/notifications')
      .then((data) => {
        setOperatorNotifications(data.notifications || []);
        setUnreadNotifications(data.unreadCount || 0);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const load = () => {
      api('/operator/dashboard')
        .then((data) => active && setPending(data.stats.pendingRecommendations))
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [location.pathname]);

  useEffect(() => {
    loadOperatorNotifications();
    const unsubscribe = subscribeEvents((event, data) => {
      if (event === 'notification') loadOperatorNotifications();
      if (event === 'activity') {
        if (data?.type === 'new_request') {
          push(`New ${data.isSos ? 'SOS ' : ''}rescue request ${data.requestCode} received.`, data.isSos ? 'error' : 'info', {
            title: data.isSos ? 'Emergency SOS received' : 'New rescue request',
          });
        }
        window.dispatchEvent(new CustomEvent('rescue:activity', { detail: data }));
      }
    });
    return unsubscribe;
  }, [loadOperatorNotifications, push]);

  const openNotification = async (notification) => {
    setNotificationsOpen(false);
    if (!notification.isRead) {
      try {
        await api(`/operator/notifications/${notification.id}/read`, { method: 'PATCH' });
        loadOperatorNotifications();
      } catch (error) {
        push(error.message, 'error');
      }
    }
    navigate(notification.requestId ? `/ops/requests?request=${notification.requestId}` : '/ops/requests');
  };

  const markAllNotificationsRead = async () => {
    try {
      await api('/operator/notifications/read-all', { method: 'POST' });
      loadOperatorNotifications();
    } catch (error) {
      push(error.message, 'error');
    }
  };

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <div className="ops-shell">
      <aside className={`ops-sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="ops-sidebar-head">
          <Link to="/ops" className="ops-brand-link">
            <Brand />
          </Link>
          <button className="icon-btn mobile-only" onClick={() => setSidebarOpen(false)}>
            <X size={18} />
          </button>
          <div className="ops-theatre">
            <span className="live-dot" />
            India flood theatre
            <small>Incident command · National theatre</small>
          </div>
        </div>

        <nav className="ops-nav">
          {groups.map((group) => (
            <div className="ops-nav-group" key={group.label}>
              <span>{group.label}</span>
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end}>
                  <Icon size={17} />
                  <span>{label}</span>
                  {label === 'Deployment optimizer' && pending > 0 && <b className="nav-count">{pending}</b>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="ops-sidebar-foot">
          <div className="algo-status">
            <Network size={17} />
            <div>
              <strong>DBSCAN engine</strong>
              <span><span className="status-light" /> Haversine distance</span>
            </div>
          </div>
          <div className="operator-card">
            <span className="avatar avatar-ops">{user?.name?.charAt(0) || 'O'}</span>
            <div>
              <strong>{user?.name}</strong>
              <span>{user?.role}</span>
            </div>
            <button
              className="icon-btn"
              title="Sign out"
              onClick={() => logout().then(() => navigate('/ops/login'))}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="ops-workspace">
        <header className="ops-topbar">
          <div className="ops-topbar-left">
            <button className="icon-btn mobile-only" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
              <Menu size={19} />
            </button>
            <span className="ops-section-label">
              <Radio size={14} /> Flood rescue coordination
            </span>
            <span className="topbar-divider" />
            <span className="ops-clock">
              {clock.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' })} ·{' '}
              {clock.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST
            </span>
          </div>
          <div className="ops-topbar-right">
            <ThemeToggle />
            <span className="live-badge"><span /> LIVE</span>
            <div className="operator-notification-wrap">
              <button
                type="button"
                className="icon-btn topbar-bell"
                title="Operator notifications"
                aria-label={`Operator notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ''}`}
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((open) => !open)}
              >
                <Bell size={17} />
                {unreadNotifications > 0 && <span className="topbar-notification-count">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}
              </button>
              {notificationsOpen && (
                <div className="operator-notification-popover">
                  <div className="operator-notification-head">
                    <div><strong>Notifications</strong><span>{unreadNotifications} unread</span></div>
                    {unreadNotifications > 0 && <button type="button" onClick={markAllNotificationsRead}>Mark all read</button>}
                  </div>
                  <div className="operator-notification-list">
                    {operatorNotifications.length ? operatorNotifications.map((notification) => (
                      <button
                        type="button"
                        key={notification.id}
                        className={`operator-notification-row ${notification.isRead ? '' : 'is-unread'}`}
                        onClick={() => openNotification(notification)}
                      >
                        <span className="operator-notification-icon"><Bell size={15} /></span>
                        <span><strong>{notification.title}</strong><small>{notification.message}</small><time>{new Date(notification.createdAt).toLocaleString()}</time></span>
                      </button>
                    )) : <p className="operator-notification-empty">No notifications yet.</p>}
                  </div>
                </div>
              )}
            </div>
            <Link to="/portal" className="portal-link">
              <LifeBuoy size={15} /> Citizen portal
            </Link>
            <span className="avatar avatar-ops small">{user?.name?.charAt(0)}</span>
          </div>
        </header>

        <div className="ops-scroll">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

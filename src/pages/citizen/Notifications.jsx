import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Inbox,
  LifeBuoy,
  RefreshCw,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { api, subscribeEvents } from '../../api';
import { useToast } from '../../context/ToastContext';
import { EmptyState, PageLoader } from '../../components/UI';
import { formatDateTime, relativeTime } from '../../utils';

function noticeTone(notice) {
  if (/sos|critical|emergency/i.test(notice.title)) return 'siren';
  if (/assigned|mission|rescue/i.test(notice.title)) return 'rescue';
  if (/verified|received/i.test(notice.title)) return 'verified';
  return 'info';
}

export default function Notifications() {
  const [notifications, setNotifications] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const { push } = useToast();
  const navigate = useNavigate();

  const load = () => {
    api('/citizen/notifications')
      .then((response) => setNotifications(response.notifications))
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 20000);
    const unsubscribe = subscribeEvents((event) => {
      if (event === 'notification') load();
    });
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, []);

  const markRead = async (notification, navigateAfter = false) => {
    if (!notification.isRead) {
      await api(`/citizen/notifications/${notification.id}/read`, { method: 'POST' }).catch(() => {});
      setNotifications((current) =>
        current.map((item) => (item.id === notification.id ? { ...item, isRead: true } : item)),
      );
    }
    if (navigateAfter && notification.requestCode) {
      navigate(`/portal/requests/${notification.requestCode}`);
    }
  };

  const markAll = async () => {
    try {
      await api('/citizen/notifications/read-all', { method: 'POST' });
      setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
      push('All notifications marked as read.');
    } catch (err) {
      push(err.message, 'error');
    }
  };

  if (error) return <div className="citizen-container"><EmptyState title="Could not load notifications" description={error} /></div>;
  if (!notifications) return <PageLoader label="Loading your updates" />;

  const unread = notifications.filter((item) => !item.isRead).length;
  const filtered = filter === 'unread' ? notifications.filter((item) => !item.isRead) : notifications;

  return (
    <div className="citizen-container citizen-page">
      <div className="citizen-page-header">
        <div>
          <span className="eyebrow">Operator updates</span>
          <h1>Notifications</h1>
          <p>Verification, team assignment and rescue progress updates for your requests.</p>
        </div>
        <div className="header-action-group">
          <button className="btn btn-secondary" onClick={load}><RefreshCw size={15} /> Refresh</button>
          {unread > 0 && <button className="btn btn-primary" onClick={markAll}><CheckCheck size={16} /> Mark all read</button>}
        </div>
      </div>

      <div className="notification-summary">
        <div><Bell size={19} /><span>Unread updates</span><strong>{unread}</strong></div>
        <div><Inbox size={19} /><span>Total updates</span><strong>{notifications.length}</strong></div>
        <div className="notification-summary-note"><ShieldCheck size={17} /> Updates are generated when operators verify, assign or progress your rescue.</div>
      </div>

      <div className="citizen-toolbar notifications-toolbar">
        <div className="citizen-tabs">
          <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All updates <span>{notifications.length}</span></button>
          <button className={filter === 'unread' ? 'active' : ''} onClick={() => setFilter('unread')}>Unread <span>{unread}</span></button>
        </div>
      </div>

      {filtered.length ? (
        <div className="notification-list">
          {filtered.map((notice) => (
            <article
              key={notice.id}
              className={`notification-item ${notice.isRead ? '' : 'is-unread'}`}
              onClick={() => markRead(notice, Boolean(notice.requestCode))}
            >
              <span className={`notification-icon notice-${noticeTone(notice)}`}>
                {noticeTone(notice) === 'siren' ? <Siren size={18} /> : noticeTone(notice) === 'verified' ? <CheckCircle2 size={18} /> : <Bell size={18} />}
              </span>
              <div className="notification-copy">
                <div>
                  <strong>{notice.title}</strong>
                  {!notice.isRead && <span className="unread-dot" />}
                  {notice.requestCode && <span className="mono-code small">{notice.requestCode}</span>}
                </div>
                <p>{notice.message}</p>
                <span className="notification-time" title={formatDateTime(notice.createdAt)}>{relativeTime(notice.createdAt)}</span>
              </div>
              {notice.requestCode ? <ChevronRight size={18} className="notification-arrow" /> : null}
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={LifeBuoy}
          title={filter === 'unread' ? 'No unread updates' : 'No notifications yet'}
          description="Operator updates about your rescue requests will appear here."
          action={<Link to="/portal" className="btn btn-secondary">Back to portal</Link>}
        />
      )}
    </div>
  );
}

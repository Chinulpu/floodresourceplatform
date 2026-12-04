import React, { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock,
  HeartPulse,
  LifeBuoy,
  MapPin,
  Phone,
  Plus,
  ShieldCheck,
  Siren,
  UserRound,
  Users,
  Waves,
} from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { DemoBadge, EmptyState, PageLoader, SeverityPill, StatusPill } from '../../components/UI';
import { TYPE_SHORT, citizenStepIndex, formatNumber, relativeTime, statusTone } from '../../utils';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function CitizenRequestRow({ request }) {
  return (
    <Link to={`/portal/requests/${request.requestCode}`} className="citizen-request-row">
      <div className={`request-row-rail tone-${statusTone(request.status)}`} />
      <div className="request-row-main">
        <div className="request-row-top">
          <span className="mono-code">{request.requestCode}</span>
          <StatusPill status={request.status} size="sm" />
          {request.isDemo && <DemoBadge />}
        </div>
        <strong>{TYPE_SHORT[request.emergencyType] || request.emergencyType}</strong>
        <span className="request-row-meta"><MapPin size={13} /> {request.locationLabel} · {formatNumber(request.peopleCount)} people</span>
      </div>
      <div className="request-row-side">
        <SeverityPill severity={request.severity} size="sm" />
        <span>{relativeTime(request.createdAt)}</span>
        <ChevronRight size={16} />
      </div>
    </Link>
  );
}

export default function PortalHome() {
  const { user } = useAuth();
  const { summary, refreshSummary } = useOutletContext();
  const [requests, setRequests] = useState(null);
  const [notices, setNotices] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api('/citizen/requests'), api('/citizen/notifications')])
      .then(([requestsResponse, noticesResponse]) => {
        if (!active) return;
        setRequests(requestsResponse.requests);
        setNotices(noticesResponse.notifications.slice(0, 3));
      })
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, []);

  if (!requests) {
    if (error) return <div className="citizen-container"><EmptyState title="Unable to load your portal" description={error} /></div>;
    return <PageLoader label="Loading your rescue dashboard" />;
  }

  const active = requests.filter((request) => !['Rescued', 'Closed', 'Rejected'].includes(request.status));
  const latest = active[0] || requests[0];
  const step = latest ? citizenStepIndex(latest, latest.missionCode ? { status: latest.missionStatus } : null) : 0;
  const unread = summary?.unreadNotifications || 0;

  return (
    <div className="citizen-container portal-home">
      <section className="citizen-hero">
        <div className="citizen-hero-copy">
          <span className="eyebrow">Citizen portal · India flood response</span>
          <h1>{greeting()}, {user?.name?.split(' ')[0]}.</h1>
          <p>
            {active.length
              ? 'Your rescue request is in the response system. Follow its progress below and keep your phone reachable.'
              : 'If you or someone nearby is in danger, send a rescue request now. Operators are coordinating teams across the India flood theatre.'}
          </p>
          <div className="citizen-hero-actions">
            <Link to="/portal/new" className="btn btn-primary btn-lg">
              <Plus size={18} /> Request rescue
            </Link>
            <Link to="/portal/new?sos=1" className="btn btn-emergency-outline btn-lg">
              <Siren size={18} /> Emergency SOS
            </Link>
          </div>
        </div>
        <div className="portal-safety-card">
          <div className="safety-card-icon"><LifeBuoy size={25} /></div>
          <div>
            <span className="eyebrow">While you wait</span>
            <h3>Stay visible. Stay reachable.</h3>
            <ul>
              <li>Move to the highest safe point if water is rising.</li>
              <li>Keep your phone charged and answer operator calls.</li>
              <li>Do not enter moving floodwater on foot or by vehicle.</li>
            </ul>
            <a href="tel:999" className="text-link"><Phone size={13} /> Immediate danger? Call 999</a>
          </div>
        </div>
      </section>

      <section className="citizen-stat-strip">
        <div><span><Waves size={16} /> Active</span><strong>{formatNumber(summary?.activeRequests ?? active.length)}</strong></div>
        <div><span><Users size={16} /> People included</span><strong>{formatNumber(summary?.peopleInRequests ?? 0)}</strong></div>
        <div><span><Bell size={16} /> Unread updates</span><strong>{formatNumber(unread)}</strong></div>
      </section>

      <div className="portal-home-grid">
        <div className="portal-main-column">
          {latest && (
            <section className="active-request-card">
              <div className="active-request-top">
                <div>
                  <span className="eyebrow">Latest rescue request</span>
                  <div className="active-request-title">
                    <h2>{TYPE_SHORT[latest.emergencyType] || latest.emergencyType}</h2>
                    <SeverityPill severity={latest.severity} />
                  </div>
                  <div className="active-request-meta">
                    <span className="mono-code">{latest.requestCode}</span>
                    <span><MapPin size={13} /> {latest.locationLabel}</span>
                    <span><Clock size={13} /> {relativeTime(latest.createdAt)}</span>
                  </div>
                </div>
                <StatusPill status={latest.status} />
              </div>

              {latest.status === 'Rejected' ? (
                <div className="rejected-strip">
                  <AlertTriangle size={17} /> This request was rejected. Call emergency services if you are still in danger.
                </div>
              ) : (
                <div className="citizen-timeline">
                  {['Submitted', 'Verified', 'Team assigned', 'Approaching', 'In progress', 'Rescued', 'Closed'].map((label, index) => (
                    <div className={`citizen-step ${index <= step ? 'is-complete' : ''} ${index === step ? 'is-current' : ''}`} key={label}>
                      <span className="step-dot">{index < step ? <CheckCircle2 size={13} /> : index + 1}</span>
                      <span className="step-label">{label}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="active-request-bottom">
                <div className="active-request-details">
                  <span><UserRound size={14} /> {formatNumber(latest.peopleCount)} people requiring rescue</span>
                  {latest.clusterName && <span><ShieldCheck size={14} /> Grouped in {latest.clusterCode}</span>}
                  {latest.teamName && <span><Users size={14} /> {latest.teamName}</span>}
                </div>
                <Link to={`/portal/requests/${latest.requestCode}`} className="btn btn-secondary">
                  Track request <ArrowRight size={15} />
                </Link>
              </div>
            </section>
          )}

          <section className="citizen-panel">
            <div className="panel-heading">
              <div><h2>Your rescue requests</h2><p>Every request keeps its own ID and tracking history.</p></div>
              <Link to="/portal/my-requests" className="text-link">View all <ArrowRight size={14} /></Link>
            </div>
            {requests.length ? (
              <div className="citizen-request-list">
                {requests.slice(0, 4).map((request) => <CitizenRequestRow key={request.id} request={request} />)}
              </div>
            ) : (
              <EmptyState
                icon={LifeBuoy}
                title="No rescue requests yet"
                description="When you submit a request, its status and operator updates will appear here."
                action={<Link to="/portal/new" className="btn btn-primary">Request rescue</Link>}
              />
            )}
          </section>
        </div>

        <aside className="portal-side-column">
          <section className="citizen-panel notices-panel">
            <div className="panel-heading">
              <div><h2>Recent updates</h2><p>Notifications from emergency operators.</p></div>
              {unread > 0 && <span className="count-badge">{unread} new</span>}
            </div>
            {notices.length ? (
              <div className="mini-notice-list">
                {notices.map((notice) => (
                  <Link to="/portal/notifications" key={notice.id} className={`mini-notice ${notice.isRead ? '' : 'unread'}`}>
                    <span className={`notice-icon ${notice.isRead ? '' : 'active'}`}><Bell size={15} /></span>
                    <div><strong>{notice.title}</strong><p>{notice.message}</p><span>{relativeTime(notice.createdAt)}</span></div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted-copy">No notifications yet.</p>
            )}
            <Link to="/portal/notifications" className="panel-footer-link">Open all notifications <ArrowRight size={14} /></Link>
          </section>

          <section className="citizen-panel help-panel">
            <span className="eyebrow">Emergency guidance</span>
            <h2>What to tell operators</h2>
            <div className="guidance-list">
              <div><span>1</span><p><strong>Exact location</strong>Use the map or GPS. Add a landmark if you can.</p></div>
              <div><span>2</span><p><strong>Who needs help</strong>Count everyone, including children and elderly people.</p></div>
              <div><span>3</span><p><strong>Urgency</strong>Select Critical for immediate danger to life.</p></div>
            </div>
            <div className="helpline-card">
              <Phone size={18} />
              <div><span>National emergency</span><strong>999</strong></div>
              <div><span>Flood control room</span><strong>16163</strong></div>
            </div>
          </section>

          <section className="citizen-panel sos-side-card">
            <Siren size={23} />
            <div><span className="eyebrow">Immediate danger</span><h3>Send an emergency SOS</h3><p>A confirmed SOS is flagged instantly for operators.</p></div>
            <Link to="/portal/new?sos=1" className="btn btn-emergency btn-sm">Start SOS</Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

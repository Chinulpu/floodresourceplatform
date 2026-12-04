import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  HeartPulse,
  LifeBuoy,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShieldCheck,
  Siren,
  Truck,
  UserRound,
  Users,
  Waves,
} from 'lucide-react';
import { api, subscribeEvents } from '../../api';
import { MiniLocationMap } from '../../components/MapViews';
import {
  CopyButton,
  DemoBadge,
  EmptyState,
  PageLoader,
  ProgressBar,
  SeverityPill,
  StatusPill,
  MissionPill,
} from '../../components/UI';
import {
  CITIZEN_STEPS,
  TYPE_SHORT,
  citizenStepIndex,
  formatDateTime,
  formatNumber,
  relativeTime,
} from '../../utils';

const VULN_LABELS = {
  needsChildren: 'Children',
  needsElderly: 'Elderly people',
  needsPregnant: 'Pregnant women',
  needsDisability: 'People with disabilities',
};

export default function CitizenRequestDetail() {
  const { code } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  const load = (quiet = false) => {
    if (!quiet) setLoading(true);
    api(`/citizen/requests/${code}`)
      .then((response) => {
        setData(response);
        setLastUpdated(new Date());
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(() => load(true), 20000);
    const unsubscribe = subscribeEvents((event) => {
      if (event === 'notification') load(true);
    });
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [code]);

  if (error) {
    return (
      <div className="citizen-container citizen-page">
        <EmptyState
          icon={LifeBuoy}
          title="Request not found"
          description={error}
          action={<Link to="/portal/my-requests" className="btn btn-primary">Back to my requests</Link>}
        />
      </div>
    );
  }
  if (!data) return <PageLoader label="Loading rescue tracking" />;

  const { request, mission, history, notifications, cluster } = data;
  const step = citizenStepIndex(request, mission);
  const vulnerabilities = Object.entries(VULN_LABELS).filter(([key]) => request[key]);
  const latestUpdate = notifications?.[0] || history?.[history.length - 1];
  const rejected = request.status === 'Rejected';

  return (
    <div className="citizen-container citizen-page request-detail-page">
      <div className="request-detail-breadcrumb">
        <Link to="/portal/my-requests" className="back-link"><ArrowLeft size={15} /> My requests</Link>
        <span>/</span>
        <span>{request.requestCode}</span>
      </div>

      <header className="tracking-header">
        <div className="tracking-header-main">
          <div className="tracking-title-row">
            <span className="mono-code large">{request.requestCode}</span>
            {request.priority === 'Urgent' && <span className="sos-tag">SOS</span>}
            <StatusPill status={request.status} />
            {request.isDemo && <DemoBadge />}
          </div>
          <h1>{TYPE_SHORT[request.emergencyType] || request.emergencyType}</h1>
          <div className="tracking-submeta">
            <span><MapPin size={14} /> {request.locationLabel}</span>
            <span><Clock size={14} /> Submitted {formatDateTime(request.createdAt)}</span>
            <span><Users size={14} /> {formatNumber(request.peopleCount)} people</span>
            <SeverityPill severity={request.severity} size="sm" />
          </div>
        </div>
        <div className="tracking-header-actions">
          <span className="last-updated">Updated {relativeTime(lastUpdated)}</span>
          <button className="btn btn-secondary" onClick={() => load()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </header>

      {rejected && (
        <div className="request-rejected-banner">
          <AlertTriangle size={21} />
          <div><strong>This request was rejected by operations</strong><p>If you are still in danger, call <a href="tel:999">999</a> or submit a new request with updated information.</p></div>
        </div>
      )}

      {!rejected && (
        <section className="tracking-timeline-card">
          <div className="timeline-card-head">
            <div>
              <span className="eyebrow">Live rescue progress</span>
              <h2>{step === 0 ? 'Request received' : step >= 5 ? 'You have been marked safe' : 'Your rescue is being coordinated'}</h2>
            </div>
            {mission && <MissionPill status={mission.status} />}
          </div>

          <div className="citizen-progress-track">
            {CITIZEN_STEPS.map((item, index) => (
              <div key={item.key} className={`progress-step ${index <= step ? 'complete' : ''} ${index === step ? 'current' : ''}`}>
                <div className="progress-step-line" />
                <span className="progress-step-dot">
                  {index < step ? <Check size={13} /> : index === step ? <span className="pulse-dot" /> : index + 1}
                </span>
                <strong>{item.label}</strong>
                <small>{item.caption}</small>
              </div>
            ))}
          </div>

          {latestUpdate && (
            <div className="latest-update-strip">
              <Bell size={16} />
              <div>
                <strong>{latestUpdate.title}</strong>
                <p>{latestUpdate.message}</p>
              </div>
              <span>{relativeTime(latestUpdate.createdAt)}</span>
            </div>
          )}
        </section>
      )}

      <div className="request-detail-grid">
        <div className="request-detail-main">
          <section className="citizen-panel">
            <div className="panel-heading">
              <div><h2>Emergency information</h2><p>Details shared with the rescue coordination team.</p></div>
              <SeverityPill severity={request.severity} />
            </div>
            <div className="detail-data-grid">
              <div><span>Emergency type</span><strong>{request.emergencyType}</strong></div>
              <div><span>People requiring rescue</span><strong>{formatNumber(request.peopleCount)}</strong></div>
              <div><span>Status</span><StatusPill status={request.status} size="sm" /></div>
              <div><span>Submitted</span><strong>{formatDateTime(request.createdAt)}</strong></div>
              <div className="span-2"><span>Location</span><strong>{request.locationLabel}</strong></div>
              {request.addressDetails && <div className="span-2"><span>Address / landmark</span><strong>{request.addressDetails}</strong></div>}
              {request.details && <div className="span-2"><span>Additional details</span><p className="detail-copy">{request.details}</p></div>}
            </div>
            <div className="vulnerability-summary">
              <span>Assistance requirements</span>
              <div>
                {vulnerabilities.length ? vulnerabilities.map(([, label]) => <b key={label}><UserRound size={13} /> {label}</b>) : <small>None reported</small>}
              </div>
            </div>
            {request.imagePath && (
              <div className="citizen-image-block">
                <span>Supporting image</span>
                <a href={request.imagePath} target="_blank" rel="noreferrer">
                  <img src={request.imagePath} alt="Citizen supporting upload" />
                  <span><ExternalLink size={14} /> Open full image</span>
                </a>
              </div>
            )}
          </section>

          <section className="citizen-panel">
            <div className="panel-heading">
              <div><h2>Operator updates</h2><p>Every status change and update for this request.</p></div>
              <span className="count-badge">{notifications.length}</span>
            </div>
            {notifications.length ? (
              <div className="request-update-feed">
                {notifications.map((notice, index) => (
                  <div className="request-update-item" key={notice.id}>
                    <span className={`update-dot ${index === 0 ? 'current' : ''}`}><Bell size={13} /></span>
                    <div>
                      <strong>{notice.title}</strong>
                      <p>{notice.message}</p>
                      <span>{formatDateTime(notice.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted-copy">No operator updates yet.</p>
            )}
          </section>

          <section className="citizen-panel">
            <div className="panel-heading">
              <div><h2>Request history</h2><p>System and operator status audit trail.</p></div>
            </div>
            <div className="history-compact">
              {history.map((item) => (
                <div key={item.id}>
                  <span className="history-dot" />
                  <div><strong>{item.status}</strong><p>{item.note}</p><span>{formatDateTime(item.createdAt)} · {item.changedBy || item.changedByType}</span></div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="request-detail-side">
          {mission ? (
            <section className="rescue-team-card">
              <div className="team-card-top">
                <span className="eyebrow">Assigned rescue team</span>
                <MissionPill status={mission.status} size="sm" />
              </div>
              <div className="team-identity">
                <span className="team-avatar"><ShieldCheck size={24} /></span>
                <div><h2>{mission.teamName}</h2><span>{mission.teamCode} · {mission.teamContact}</span></div>
              </div>
              <div className="team-vehicle-row">
                <Truck size={18} />
                <div><span>Vehicle / boat</span><strong>{mission.vehicleName || 'To be confirmed'}</strong><small>{mission.vehicleType || 'Rescue transport'}</small></div>
              </div>
              <div className="mission-progress-block">
                <div><span>People rescued</span><strong>{formatNumber(mission.peopleRescued)} / {formatNumber(mission.targetPeople)}</strong></div>
                <ProgressBar value={mission.peopleRescued} total={mission.targetPeople} tone="teal" showValue={false} />
                <small>{Math.max(0, mission.targetPeople - mission.peopleRescued)} people still awaiting rescue</small>
              </div>
              <a href={`tel:${mission.teamContact}`} className="btn btn-secondary btn-full"><Phone size={15} /> Call rescue team</a>
              <p className="team-safety-note"><CheckCircle2 size={14} /> Only call if there is a change to your emergency.</p>
            </section>
          ) : (
            <section className="citizen-panel awaiting-team-card">
              <span className="awaiting-icon"><LifeBuoy size={26} /></span>
              <h2>Awaiting team assignment</h2>
              <p>Your request is in the operator queue. A rescue team will appear here once assigned.</p>
              <div className="awaiting-steps">
                <span className="done"><Check size={12} /> Request received</span>
                <span className={request.status !== 'Submitted' ? 'done' : ''}><Check size={12} /> Operator verification</span>
                <span>Team allocation</span>
              </div>
            </section>
          )}

          <section className="citizen-panel">
            <div className="panel-heading compact">
              <div><h2>Your location</h2><p>{request.locationLabel}</p></div>
            </div>
            <MiniLocationMap latitude={request.latitude} longitude={request.longitude} height={190} label={request.requestCode} />
            <div className="coordinate-grid">
              <div><span>Latitude</span><strong>{Number(request.latitude).toFixed(6)}</strong></div>
              <div><span>Longitude</span><strong>{Number(request.longitude).toFixed(6)}</strong></div>
            </div>
            <CopyButton value={`${request.latitude}, ${request.longitude}`} label="Copy coordinates" />
          </section>

          {cluster && (
            <section className="citizen-panel cluster-summary-card">
              <span className="eyebrow">Operational group</span>
              <h2>{cluster.name}</h2>
              <div className="cluster-summary-stats">
                <div><span>Cluster</span><strong>{cluster.clusterCode}</strong></div>
                <div><span>Requests</span><strong>{cluster.requestCount}</strong></div>
                <div><span>People</span><strong>{formatNumber(cluster.totalPeople)}</strong></div>
              </div>
              <p><MapPin size={14} /> Your request keeps its own unique ID while being coordinated with nearby emergencies.</p>
            </section>
          )}

          <section className="citizen-panel side-help-panel">
            <Waves size={21} />
            <h3>Stay safe while you wait</h3>
            <ul>
              <li>Move to the highest safe floor or roof.</li>
              <li>Keep your phone on and conserve battery.</li>
              <li>Do not walk or drive through floodwater.</li>
              <li>Signal rescuers with a torch or bright cloth.</li>
            </ul>
            <a href="tel:999" className="btn btn-emergency-outline btn-sm"><Phone size={14} /> Call 999 if in immediate danger</a>
          </section>
        </aside>
      </div>
    </div>
  );
}

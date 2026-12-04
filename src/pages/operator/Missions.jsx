import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  ClipboardList,
  Clock,
  Filter,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Siren,
  Sparkles,
  Target,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import {
  DemoBadge,
  Drawer,
  EmptyState,
  ErrorState,
  MissionPill,
  Modal,
  PageHeader,
  PageLoader,
  ProgressBar,
  Spinner,
  StatCard,
  SeverityPill,
  StatusPill,
} from '../../components/UI';
import {
  MISSION_STATUS_ORDER,
  TYPE_SHORT,
  formatDateTime,
  formatNumber,
  missionTone,
  nextMissionStatuses,
  relativeTime,
} from '../../utils';

const FILTERS = [
  { key: 'active', label: 'Active missions' },
  { key: 'all', label: 'All missions' },
  { key: 'Completed', label: 'Completed' },
  { key: 'Cancelled', label: 'Cancelled' },
];

const LIFECYCLE = [
  { key: 'Approved', label: 'Approved', caption: 'Team committed' },
  { key: 'En Route', label: 'En route', caption: 'Crew travelling' },
  { key: 'On Scene', label: 'On scene', caption: 'Arrived at area' },
  { key: 'In Progress', label: 'In progress', caption: 'Evacuation underway' },
  { key: 'Completed', label: 'Completed', caption: 'Mission closed' },
];

function lifecycleIndex(status) {
  if (status === 'Cancelled') return -1;
  const index = LIFECYCLE.findIndex((item) => item.key === status);
  return index < 0 ? 0 : index;
}

export default function Missions() {
  const [missions, setMissions] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusNote, setStatusNote] = useState('');
  const [peopleRescued, setPeopleRescued] = useState('');
  const [updating, setUpdating] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const { push } = useToast();
  const navigate = useNavigate();

  const load = (quiet = false) => {
    api('/operator/missions')
      .then((response) => {
        setMissions(response.missions);
        setError('');
        if (!quiet) {
          const missionId = searchParams.get('mission');
          if (missionId) openMission(missionId, false);
        }
      })
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(() => load(true), 20000);
    const handler = () => load(true);
    window.addEventListener('rescue:activity', handler);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('rescue:activity', handler);
    };
  }, []);

  const openMission = (missionId, updateUrl = true) => {
    setDrawerOpen(true);
    setDetailLoading(true);
    if (updateUrl) setSearchParams({ mission: missionId });
    api(`/operator/missions/${missionId}`)
      .then(setDetail)
      .catch((err) => push(err.message, 'error'))
      .finally(() => setDetailLoading(false));
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setDetail(null);
    setSearchParams({});
  };

  const openStatusModal = (status) => {
    if (!detail) return;
    setStatusTarget(status);
    setStatusNote('');
    setPeopleRescued(status === 'Completed' ? String(detail.targetPeople) : '');
  };

  const updateStatus = async () => {
    if (!detail || !statusTarget) return;
    setUpdating(true);
    try {
      const body = { status: statusTarget };
      if (statusNote.trim()) body.note = statusNote.trim();
      if (statusTarget === 'Completed') body.peopleRescued = Number(peopleRescued);
      const response = await api(`/operator/missions/${detail.id}/status`, { method: 'PATCH', body });
      setDetail(response.mission);
      setStatusTarget(null);
      push(`Mission ${detail.missionCode} moved to ${detailNextLabel(statusTarget)}. Citizen tracking updates are live.`);
      load(true);
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setUpdating(false);
    }
  };

  const filtered = useMemo(() => {
    if (!missions) return [];
    return missions.filter((mission) => {
      const filterMatch =
        filter === 'all' ||
        (filter === 'active' && !['Completed', 'Cancelled'].includes(mission.status)) ||
        mission.status === filter;
      const term = search.toLowerCase();
      const searchMatch =
        !term ||
        mission.missionCode.toLowerCase().includes(term) ||
        mission.teamName.toLowerCase().includes(term) ||
        mission.clusterCode?.toLowerCase().includes(term) ||
        mission.clusterName?.toLowerCase().includes(term) ||
        mission.vehicleName?.toLowerCase().includes(term);
      return filterMatch && searchMatch;
    });
  }, [missions, filter, search]);

  if (error && !missions) {
    return (
      <div className="ops-page">
        <ErrorState message={error} onRetry={load} dark />
      </div>
    );
  }
  if (!missions) return <PageLoader label="Loading rescue missions" />;

  const active = missions.filter((mission) => !['Completed', 'Cancelled'].includes(mission.status));
  const completed = missions.filter((mission) => mission.status === 'Completed');
  const peopleRescuedTotal = completed.reduce((sum, mission) => sum + Number(mission.peopleRescued || 0), 0);
  const targetTotal = active.reduce((sum, mission) => sum + Number(mission.targetPeople || 0), 0);
  const activeRequests = active.reduce((sum, mission) => sum + Number(mission.requestCount || 0), 0);

  const nextStatuses = detail ? nextMissionStatuses(detail.status) : [];
  const detailStep = detail ? lifecycleIndex(detail.status) : -1;
  const detailCancelled = detail?.status === 'Cancelled';
  const detailLive = detail && !['Completed', 'Cancelled'].includes(detail.status);

  return (
    <div className="ops-page missions-page">
      <PageHeader
        eyebrow={<>Live response <span className="inline-sep">/</span> Mission control</>}
        title="Rescue missions"
        description="Track every operator-approved mission from team commitment through arrival, evacuation and completion. Citizens see each status change."
        actions={
          <>
            <button className="btn btn-dark-outline" onClick={() => load()}>
              <RefreshCw size={15} /> Refresh missions
            </button>
            <Link to="/ops/optimize" className="btn btn-primary">
              <Sparkles size={16} /> Plan a mission
            </Link>
          </>
        }
      >
        <div className="header-live-line">
          <span className="live-badge"><span /> LIVE OPERATIONS</span>
          <span>Status updates notify citizens in real time</span>
          <DemoBadge />
          <span>All missions are simulated</span>
        </div>
      </PageHeader>

      <section className="ops-stat-grid mission-stat-grid">
        <StatCard label="Active missions" value={formatNumber(active.length)} detail={`${formatNumber(activeRequests)} linked requests`} icon={Route} tone="teal" />
        <StatCard label="People in active operations" value={formatNumber(targetTotal)} detail="Mission target population" icon={Users} tone="coral" />
        <StatCard label="People rescued" value={formatNumber(peopleRescuedTotal)} detail={`${formatNumber(completed.length)} completed missions`} icon={ShieldCheck} tone="mint" />
        <StatCard label="Teams committed" value={formatNumber(new Set(active.map((mission) => mission.teamName)).size)} detail={`${missions.length} total missions`} icon={Target} tone="blue" />
      </section>

      <div className="mission-toolbar">
        <div className="citizen-tabs mission-tabs">
          {FILTERS.map((item) => {
            const count =
              item.key === 'all'
                ? missions.length
                : item.key === 'active'
                  ? active.length
                  : missions.filter((mission) => mission.status === item.key).length;
            return (
              <button key={item.key} className={filter === item.key ? 'active' : ''} onClick={() => setFilter(item.key)}>
                {item.label} <span>{count}</span>
              </button>
            );
          })}
        </div>
        <div className="ops-search mission-search">
          <Search size={15} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search mission, team, cluster or vehicle" />
          {search && <button onClick={() => setSearch('')}><X size={14} /></button>}
        </div>
      </div>

      {filtered.length ? (
        <div className="mission-grid">
          {filtered.map((mission) => {
            const step = lifecycleIndex(mission.status);
            const cancelled = mission.status === 'Cancelled';
            return (
              <button
                key={mission.id}
                className={`mission-card ${cancelled ? 'is-cancelled' : ''} ${mission.status === 'Completed' ? 'is-completed' : ''}`}
                onClick={() => openMission(mission.id)}
              >
                <div className="mission-card-head">
                  <div>
                    <span className="mono-code">{mission.missionCode}</span>
                    <h3>{mission.clusterName || 'Isolated emergency'}</h3>
                    <span className="mission-card-team"><ShieldCheck size={13} /> {mission.teamName}</span>
                  </div>
                  <MissionPill status={mission.status} />
                </div>

                <div className="mission-card-meta">
                  <span><MapPin size={13} /> {mission.clusterCode || 'Single request'}</span>
                  <span><Truck size={13} /> {mission.vehicleName || 'No vehicle'}</span>
                  <span><Clock size={13} /> {relativeTime(mission.createdAt)}</span>
                </div>

                <div className="mission-card-progress">
                  <div>
                    <span>Rescued</span>
                    <strong>{formatNumber(mission.peopleRescued)} / {formatNumber(mission.targetPeople)}</strong>
                  </div>
                  <ProgressBar value={mission.peopleRescued} total={mission.targetPeople} tone={mission.status === 'Completed' ? 'teal' : 'amber'} showValue={false} />
                </div>

                <div className="mission-card-foot">
                  <div className="mission-steps">
                    {LIFECYCLE.map((item, index) => (
                      <span key={item.key} className={`${index <= step ? 'done' : ''} ${index === step ? 'current' : ''} ${cancelled ? 'cancelled' : ''}`} title={item.label} />
                    ))}
                  </div>
                  <span>{formatNumber(mission.requestCount)} requests</span>
                  <ChevronRight size={16} />
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Route}
          title="No missions match this view"
          description="Approve a recommendation in the deployment optimizer or assign a team manually from the request queue."
          action={<Link to="/ops/optimize" className="btn btn-primary">Open optimizer</Link>}
        />
      )}

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={detail ? detail.missionCode : 'Loading mission'}
        subtitle={detail ? `${detail.teamName} · ${detail.clusterName || 'Isolated emergency'}` : 'Reading mission record…'}
        wide
        footer={
          detail && detailLive ? (
            <div className="mission-drawer-actions">
              <div>
                <span>Next mission step</span>
                <strong>{nextStatuses.filter((status) => status !== 'Cancelled').join(' or ') || 'No further step'}</strong>
              </div>
              <div>
                {nextStatuses.filter((status) => status !== 'Cancelled').map((status) => (
                  <button key={status} className="btn btn-primary btn-sm" onClick={() => openStatusModal(status)}>
                    Move to {status}
                  </button>
                ))}
                {nextStatuses.includes('Cancelled') && (
                  <button className="btn btn-danger btn-sm" onClick={() => openStatusModal('Cancelled')}>
                    Cancel mission
                  </button>
                )}
              </div>
            </div>
          ) : null
        }
      >
        {detailLoading || !detail ? (
          <div className="drawer-loading"><Spinner label="Loading mission detail" /></div>
        ) : (
          <div className="mission-detail">
            <div className="drawer-status-row">
              <MissionPill status={detail.status} />
              <span className={`mission-live-chip ${detailLive ? 'live' : ''}`}>
                <span /> {detailLive ? 'Active operation' : detail.status}
              </span>
              {detail.isDemo && <DemoBadge />}
            </div>

            <div className="mission-summary-banner">
              <div className="mission-summary-main">
                <span className="card-kicker"><Target size={13} /> Rescue target</span>
                <h2>{detail.clusterName || 'Isolated emergency'}</h2>
                <span className="mono-code">{detail.clusterCode || detail.missionCode}</span>
              </div>
              <div className="mission-summary-stats">
                <div><span>Target</span><strong>{formatNumber(detail.targetPeople)}</strong></div>
                <div><span>Rescued</span><strong>{formatNumber(detail.peopleRescued)}</strong></div>
                <div><span>Remaining</span><strong className={detail.remainingPeople > 0 ? 'critical-text' : ''}>{formatNumber(detail.remainingPeople)}</strong></div>
                <div><span>Progress</span><strong>{detail.progress}%</strong></div>
              </div>
              <ProgressBar value={detail.peopleRescued} total={detail.targetPeople} tone="teal" showValue={false} />
            </div>

            {!detailCancelled && (
              <div className="mission-lifecycle">
                {LIFECYCLE.map((item, index) => (
                  <div key={item.key} className={`mission-lifecycle-step ${index <= detailStep ? 'complete' : ''} ${index === detailStep ? 'current' : ''}`}>
                    <span className="mission-lifecycle-dot">{index < detailStep ? <Check size={11} /> : index + 1}</span>
                    <strong>{item.label}</strong>
                    <small>{item.caption}</small>
                  </div>
                ))}
              </div>
            )}

            {detailCancelled && (
              <div className="mission-cancelled-banner">
                <AlertTriangle size={18} />
                <div><strong>Mission cancelled</strong><p>Requests were returned to the operational queue. {detail.notes || ''}</p></div>
              </div>
            )}

            <div className="mission-detail-grid">
              <div className="mission-detail-block">
                <div className="cluster-resource-head"><span><ShieldCheck size={14} /> Assigned team</span><span>{detail.teamStatus}</span></div>
                <div className="mission-team-row">
                  <span className="team-avatar"><ShieldCheck size={22} /></span>
                  <div>
                    <strong>{detail.teamName}</strong>
                    <span>{detail.teamCode} · capacity {formatNumber(detail.teamCapacity)}</span>
                  </div>
                  <a href={`tel:${detail.teamContact}`} className="btn btn-secondary btn-sm"><Phone size={14} /> Call</a>
                </div>
                <div className="mission-vehicle-row">
                  <Truck size={18} />
                  <div><span>Vehicle / boat</span><strong>{detail.vehicleName || 'No vehicle assigned'}</strong><small>{detail.vehicleType || 'Transport pending'} {detail.vehicleCode ? `· ${detail.vehicleCode}` : ''}</small></div>
                </div>
              </div>

              <div className="mission-detail-block">
                <div className="cluster-resource-head"><span><Clock size={14} /> Mission record</span><span>{formatDateTime(detail.updatedAt)}</span></div>
                <div className="mission-fact-list">
                  <div><span>Created</span><strong>{formatDateTime(detail.createdAt)}</strong></div>
                  <div><span>Started</span><strong>{detail.startedAt ? formatDateTime(detail.startedAt) : 'Not started'}</strong></div>
                  <div><span>Completed</span><strong>{detail.completedAt ? formatDateTime(detail.completedAt) : 'Open'}</strong></div>
                  <div><span>Created by</span><strong>{detail.createdBy || 'Operator'}</strong></div>
                </div>
                {detail.notes && <p className="mission-notes">{detail.notes}</p>}
              </div>
            </div>

            <div className="mission-detail-block">
              <div className="cluster-resource-head"><span><Package size={14} /> Allocated resources</span><span>{detail.allocations.length} lines</span></div>
              {detail.allocations.length ? (
                <div className="mission-allocation-table">
                  {detail.allocations.map((allocation) => (
                    <div key={allocation.id}>
                      <span className={`resource-cat cat-${allocation.category}`} />
                      <div><strong>{allocation.resourceName}</strong><span>{allocation.centerName} · {allocation.unit}</span></div>
                      <b>{formatNumber(allocation.quantity)}</b>
                      <span className={`allocation-status ${allocation.status.toLowerCase()}`}>{allocation.status}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="muted-copy">No resource allocations were recorded for this mission.</p>}
            </div>

            <div className="mission-detail-block">
              <div className="cluster-resource-head"><span><ClipboardList size={14} /> Linked rescue requests</span><span>{detail.requests.length}</span></div>
              <div className="mission-request-list">
                {detail.requests.map((request) => (
                  <button key={request.id} onClick={() => navigate(`/ops/requests?request=${request.id}`)}>
                    <span className={`severity-swatch tone-${request.severity.toLowerCase()}`} />
                    <div>
                      <strong>{request.requestCode} · {TYPE_SHORT[request.emergencyType] || request.emergencyType}</strong>
                      <span>{request.citizenName} · {request.locationLabel} · {formatNumber(request.peopleCount)} people</span>
                    </div>
                    <SeverityPill severity={request.severity} size="xs" />
                    <StatusPill status={request.status} size="xs" />
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            </div>

            <div className="mission-detail-policy">
              <Activity size={15} />
              <p>
                Each status change writes to the mission record, updates the linked requests and sends a
                notification to every affected citizen. Completion releases the team and vehicle and marks
                allocations delivered.
              </p>
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={statusTarget ? `Move mission to ${statusTarget}` : 'Update mission'}
        description={
          statusTarget === 'Completed'
            ? 'Confirm how many people were rescued. Requests are marked Rescued only when the full target is reached.'
            : statusTarget === 'Cancelled'
              ? 'Cancelling returns all linked requests to the queue and releases the team, vehicle and allocated stock.'
              : 'This status change is visible to citizens tracking their requests.'
        }
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setStatusTarget(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={updateStatus} disabled={updating}>
              {updating ? <Spinner size={16} /> : <CheckCircle2 size={16} />} Confirm {statusTarget}
            </button>
          </>
        }
      >
        {detail && statusTarget && (
          <>
            <div className="status-update-summary">
              <div><span>Mission</span><strong>{detail.missionCode}</strong></div>
              <div><span>Team</span><strong>{detail.teamName}</strong></div>
              <div><span>Current</span><strong>{detail.status}</strong></div>
              <div><span>Next</span><strong>{statusTarget}</strong></div>
            </div>

            {statusTarget === 'Completed' && (
              <div className="people-rescued-field">
                <label className="field-label" htmlFor="people-rescued">People rescued <b>*</b></label>
                <input
                  id="people-rescued"
                  type="number"
                  min="0"
                  max={detail.targetPeople}
                  value={peopleRescued}
                  onChange={(event) => setPeopleRescued(event.target.value)}
                  className="ops-input"
                />
                <div className="people-rescued-hint">
                  <span>Target: {formatNumber(detail.targetPeople)}</span>
                  <span>{Number(peopleRescued) >= detail.targetPeople ? 'All requests will be marked Rescued.' : 'Partial completion keeps requests in progress.'}</span>
                </div>
              </div>
            )}

            <label className="field-label" htmlFor="mission-note">
              {statusTarget === 'Cancelled' ? 'Cancellation reason' : 'Note for the mission log'} <small>optional</small>
            </label>
            <textarea
              id="mission-note"
              className="ops-textarea"
              rows={3}
              maxLength={800}
              value={statusNote}
              onChange={(event) => setStatusNote(event.target.value)}
              placeholder={
                statusTarget === 'En Route'
                  ? 'Crew departed staging area at…'
                  : statusTarget === 'On Scene'
                    ? 'Team arrived and is assessing access…'
                    : statusTarget === 'Completed'
                      ? 'Evacuation completed, households confirmed clear…'
                      : 'Reason for cancelling this mission…'
              }
            />
          </>
        )}
      </Modal>
    </div>
  );
}

function detailNextLabel(status) {
  return status || '';
}

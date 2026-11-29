import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Filter,
  Layers3,
  MapPin,
  Merge,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import { MiniLocationMap } from '../../components/MapViews';
import {
  Drawer,
  EmptyState,
  ErrorState,
  MissionPill,
  Modal,
  PageHeader,
  PageLoader,
  SeverityPill,
  Spinner,
  StatusPill,
  CopyButton,
} from '../../components/UI';
import {
  EMERGENCY_TYPES,
  REQUEST_STATUSES,
  SEVERITIES,
  TYPE_SHORT,
  formatDateTime,
  formatNumber,
  formatSkills,
  relativeTime,
  statusTone,
} from '../../utils';

const TYPE_OPTIONS = [
  'Trapped in a building',
  'Medical emergency',
  'Flooded house',
  'Elderly or disabled person requiring assistance',
  'Family stranded',
  'Food and water shortage',
  'Other emergency',
];

const EMPTY_FILTERS = { q: '', status: 'all', severity: 'all', type: 'all', clusterId: '', priority: 'all' };

export default function Requests() {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    ...EMPTY_FILTERS,
    priority: searchParams.get('priority') || 'all',
  }));
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeName, setMergeName] = useState('');
  const [merging, setMerging] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [teams, setTeams] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState('');
  const [selectedVehicle, setSelectedVehicle] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [newStatus, setNewStatus] = useState('');
  const [newPriority, setNewPriority] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const { push } = useToast();

  const load = (currentFilters = filters) => {
    const params = new URLSearchParams();
    Object.entries(currentFilters).forEach(([key, value]) => {
      if (value && value !== 'all') params.set(key, value);
    });
    api(`/operator/requests?${params.toString()}`)
      .then((response) => {
        setRequests(response.requests);
        setError('');
      })
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 280);
    return () => window.clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    const handleActivity = (event) => {
      if (event.detail?.type === 'new_request') load(filters);
    };
    window.addEventListener('rescue:activity', handleActivity);
    return () => window.removeEventListener('rescue:activity', handleActivity);
  }, [filters]);

  useEffect(() => {
    const requestId = searchParams.get('request');
    const clusterId = searchParams.get('cluster');
    if (requestId) {
      loadDetail(requestId);
    } else if (clusterId) {
      setFilters((current) => ({ ...current, clusterId }));
    }
  }, []);

  const loadDetail = (id) => {
    setDetailLoading(true);
    setDrawerOpen(true);
    api(`/operator/requests/${id}`)
      .then((response) => {
        setDetail(response);
        setNewStatus(response.request.status);
        setNewPriority(response.request.priority);
        setStatusNote('');
      })
      .catch((err) => push(err.message, 'error'))
      .finally(() => setDetailLoading(false));
  };

  const openRequest = (request) => {
    loadDetail(request.id);
    setSearchParams({ request: request.id });
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setDetail(null);
    setSearchParams({});
  };

  const refreshAfterAction = () => {
    load();
    if (detail?.request?.id) loadDetail(detail.request.id);
  };

  const verifyRequest = async () => {
    if (!detail) return;
    setActionLoading(true);
    try {
      const response = await api(`/operator/requests/${detail.request.id}/verify`, { method: 'POST' });
      push(`Request ${response.request.requestCode} verified.`);
      refreshAfterAction();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const updateRequest = async () => {
    if (!detail) return;
    setActionLoading(true);
    try {
      const body = {};
      if (newStatus !== detail.request.status) body.status = newStatus;
      if (newPriority !== detail.request.priority) body.priority = newPriority;
      if (statusNote) body.note = statusNote;
      if (!Object.keys(body).length) {
        push('No changes to save.', 'info');
        return;
      }
      await api(`/operator/requests/${detail.request.id}`, { method: 'PATCH', body });
      push('Request updated and citizen notified.');
      refreshAfterAction();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const openAssign = async () => {
    setAssignOpen(true);
    if (!teams.length) {
      try {
        const response = await api('/operator/teams');
        setTeams(response.teams);
        setVehicles(response.vehicles);
      } catch (err) {
        push(err.message, 'error');
      }
    }
  };

  const assignTeam = async () => {
    if (!detail || !selectedTeam) {
      push('Choose an available rescue team.', 'error');
      return;
    }
    setAssigning(true);
    try {
      await api('/operator/missions/assign', {
        method: 'POST',
        body: {
          targetType: 'request',
          targetId: detail.request.id,
          teamId: selectedTeam,
          vehicleId: selectedVehicle || null,
          note: `Manual assignment for ${detail.request.requestCode}.`,
        },
      });
      push('Rescue team assigned. The citizen has been notified.');
      setAssignOpen(false);
      setSelectedTeam('');
      setSelectedVehicle('');
      refreshAfterAction();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setAssigning(false);
    }
  };

  const toggleSelected = (id) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const mergeRequests = async () => {
    setMerging(true);
    try {
      const response = await api('/operator/clusters/merge', {
        method: 'POST',
        body: { requestIds: [...selectedIds], name: mergeName || undefined },
      });
      push(`Requests merged into ${response.cluster.clusterCode} · ${response.cluster.name}.`);
      setMergeOpen(false);
      setSelectedIds(new Set());
      setMergeName('');
      load();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setMerging(false);
    }
  };

  const selectedRequests = useMemo(
    () => (requests || []).filter((request) => selectedIds.has(request.id)),
    [requests, selectedIds],
  );
  const mergeableSelected = selectedRequests.every(
    (request) => !['Assigned', 'Rescue In Progress', 'Rescued', 'Closed', 'Rejected'].includes(request.status),
  );

  if (error && !requests) return <div className="ops-page"><ErrorState message={error} onRetry={() => load()} dark /></div>;
  if (!requests) return <PageLoader label="Loading rescue request queue" />;

  const activeFilterCount = Object.entries(filters).filter(([key, value]) => key !== 'q' && value && value !== 'all').length;

  return (
    <div className="ops-page requests-page">
      <PageHeader
        eyebrow={<>Operations <span className="inline-sep">/</span> Request management</>}
        title="Rescue requests"
        description="Verify requests, change priority, assign teams and preserve each citizen's individual record."
        actions={
          <>
            <button className="btn btn-dark-outline" onClick={() => load()}><RefreshCw size={15} /> Refresh queue</button>
            <span className="queue-total"><ClipboardList size={15} /> {formatNumber(requests.length)} records</span>
          </>
        }
      >
        <div className="header-live-line">
          <span className="live-badge"><span /> LIVE QUEUE</span>
          <span>Search and filter across all citizen requests</span>
        </div>
      </PageHeader>

      <div className="request-summary-chips">
        <button className={!filters.status || filters.status === 'all' ? 'active' : ''} onClick={() => setFilters((current) => ({ ...current, status: 'all' }))}>
          <span>All requests</span><strong>{formatNumber(requests.length)}</strong>
        </button>
        <button className={filters.status === 'Submitted' ? 'active' : ''} onClick={() => setFilters((current) => ({ ...current, status: 'Submitted' }))}>
          <span>Awaiting verification</span><strong>{formatNumber(requests.filter((r) => r.status === 'Submitted').length)}</strong>
        </button>
        <button className={filters.severity === 'Critical' ? 'active' : ''} onClick={() => setFilters((current) => ({ ...current, severity: 'Critical', status: 'all' }))}>
          <span>Critical emergencies</span><strong className="critical-text">{formatNumber(requests.filter((r) => r.severity === 'Critical').length)}</strong>
        </button>
        <button className={filters.status === 'Rescue In Progress' ? 'active' : ''} onClick={() => setFilters((current) => ({ ...current, status: 'Rescue In Progress' }))}>
          <span>Rescue in progress</span><strong>{formatNumber(requests.filter((r) => r.status === 'Rescue In Progress').length)}</strong>
        </button>
        <button className={filters.priority === 'Urgent' ? 'active sos-filter-chip' : 'sos-filter-chip'} onClick={() => setFilters((current) => ({ ...current, priority: current.priority === 'Urgent' ? 'all' : 'Urgent', status: 'all' }))}>
          <span>SOS fast lane</span><strong>{formatNumber(requests.filter((r) => r.priority === 'Urgent' && !['Rescued', 'Closed', 'Rejected'].includes(r.status)).length)}</strong>
        </button>
      </div>

      <section className="ops-card requests-table-card">
        <div className="request-filter-bar">
          <div className="ops-search">
            <Search size={16} />
            <input
              value={filters.q}
              onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))}
              placeholder="Search request ID, citizen, location or phone"
            />
            {filters.q && <button onClick={() => setFilters((current) => ({ ...current, q: '' }))}><X size={14} /></button>}
          </div>
          <div className="filter-selects">
            <label><span>Status</span><select value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="all">All statuses</option>{REQUEST_STATUSES.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label><span>Severity</span><select value={filters.severity} onChange={(event) => setFilters((current) => ({ ...current, severity: event.target.value }))}><option value="all">All severities</option>{SEVERITIES.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label><span>Emergency</span><select value={filters.type} onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))}><option value="all">All types</option>{TYPE_OPTIONS.map((item) => <option key={item}>{item}</option>)}</select></label>
            {filters.clusterId && (
              <button className="active-filter-chip" onClick={() => setFilters((current) => ({ ...current, clusterId: '' }))}>
                <Layers3 size={13} /> Cluster filter <X size={12} />
              </button>
            )}
          </div>
          {activeFilterCount > 0 && (
            <button className="clear-filters" onClick={() => setFilters((current) => ({ ...EMPTY_FILTERS, q: current.q }))}>
              Clear {activeFilterCount} filter{activeFilterCount > 1 ? 's' : ''}
            </button>
          )}
        </div>

        {requests.length ? (
          <div className="requests-table-wrap">
            <table className="requests-table">
              <thead>
                <tr>
                  <th className="check-col"><span className="visually-hidden">Select</span></th>
                  <th>Request</th>
                  <th>Citizen</th>
                  <th>Emergency</th>
                  <th>Location</th>
                  <th>People</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Assigned team</th>
                  <th>Received</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => {
                  const mergeDisabled = ['Assigned', 'Rescue In Progress', 'Rescued', 'Closed', 'Rejected'].includes(request.status);
                  return (
                    <tr key={request.id} onClick={() => openRequest(request)} className={selectedIds.has(request.id) ? 'selected' : ''}>
                      <td className="check-col" onClick={(event) => event.stopPropagation()}>
                        <label className="ops-checkbox">
                          <input type="checkbox" checked={selectedIds.has(request.id)} disabled={mergeDisabled} onChange={() => toggleSelected(request.id)} />
                          <span><Check size={11} /></span>
                        </label>
                      </td>
                      <td>
                        <div className="table-request-code">
                          <b>{request.requestCode}</b>
                          <span>{request.priority === 'Urgent' && <i className="sos-mini">SOS</i>}</span>
                        </div>
                      </td>
                      <td><div className="table-cell-stack"><b>{request.citizenName}</b><span>{request.contactNumber}</span></div></td>
                      <td><div className="table-cell-stack"><b>{TYPE_SHORT[request.emergencyType] || request.emergencyType}</b><span>{formatNumber(request.peopleCount)} people</span></div></td>
                      <td><div className="table-location"><MapPin size={13} /><span>{request.locationLabel}</span></div></td>
                      <td><b className="people-cell">{formatNumber(request.peopleCount)}</b></td>
                      <td><SeverityPill severity={request.severity} size="sm" /></td>
                      <td><StatusPill status={request.status} size="sm" /></td>
                      <td>{request.assignedTeam ? <div className="assigned-team-cell"><ShieldCheck size={14} /><span>{request.assignedTeam}</span></div> : <span className="unassigned">Unassigned</span>}</td>
                      <td><div className="table-cell-stack time-stack"><b>{relativeTime(request.createdAt)}</b><span>{formatDateTime(request.createdAt)}</span></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Filter} title="No requests match these filters" description="Try clearing filters or searching for a different request." action={<button className="btn btn-secondary" onClick={() => setFilters(EMPTY_FILTERS)}>Clear all filters</button>} />
        )}

        <div className="table-footer">
          <span><Filter size={13} /> Showing {requests.length} matching requests</span>
          <span><AlertTriangle size={13} /> Priority changes notify the citizen's tracking page</span>
        </div>
      </section>

      {selectedIds.size > 0 && (
        <div className="merge-actions-bar">
          <div><Merge size={18} /><strong>{selectedIds.size} selected</strong><span>Merge related requests into an operational group while preserving each record.</span></div>
          <button className="btn btn-secondary btn-sm" onClick={() => setSelectedIds(new Set())}>Clear</button>
          <button className="btn btn-primary btn-sm" onClick={() => setMergeOpen(true)} disabled={!mergeableSelected}>
            <Merge size={15} /> Merge into cluster
          </button>
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={detail ? detail.request.requestCode : 'Loading request'}
        subtitle={detail ? `${detail.request.citizenName} · submitted ${relativeTime(detail.request.createdAt)}` : 'Reading database…'}
        wide
        footer={
          detail ? (
            <div className="drawer-action-row">
              {detail.request.status === 'Submitted' && (
                <button className="btn btn-primary" onClick={verifyRequest} disabled={actionLoading}>
                  <CheckCircle2 size={16} /> Verify request
                </button>
              )}
              {!detail.mission && !['Rescued', 'Closed', 'Rejected'].includes(detail.request.status) && (
                <button className="btn btn-secondary" onClick={openAssign}>
                  <ShieldCheck size={16} /> Assign team
                </button>
              )}
              <button className="btn btn-dark-outline" onClick={() => setSearchParams({ request: detail.request.id })}>
                Permalink
              </button>
            </div>
          ) : null
        }
      >
        {detailLoading || !detail ? (
          <div className="drawer-loading"><Spinner label="Loading request record" /></div>
        ) : (
          <div className="request-detail-drawer">
            <div className="drawer-status-row">
              <StatusPill status={detail.request.status} />
              <SeverityPill severity={detail.request.severity} />
              {detail.request.priority === 'Urgent' && <span className="sos-tag">SOS priority</span>}
            </div>

            {detail.cluster && (
              <div className="drawer-cluster-strip">
                <Layers3 size={16} />
                <div><span>Operational group</span><strong>{detail.cluster.clusterCode} · {detail.cluster.name}</strong></div>
              </div>
            )}

            <div className="drawer-section">
              <h3>Emergency details</h3>
              <div className="drawer-fact-grid">
                <div><span>Emergency type</span><strong>{detail.request.emergencyType}</strong></div>
                <div><span>People requiring rescue</span><strong>{formatNumber(detail.request.peopleCount)}</strong></div>
                <div><span>Priority</span><strong>{detail.request.priority}</strong></div>
                <div><span>Submitted</span><strong>{formatDateTime(detail.request.createdAt)}</strong></div>
                <div className="span-2"><span>Location</span><strong>{detail.request.locationLabel}</strong></div>
                {detail.request.addressDetails && <div className="span-2"><span>Address / landmark</span><strong>{detail.request.addressDetails}</strong></div>}
                <div className="span-2"><span>Coordinates</span><strong className="mono-value">{Number(detail.request.latitude).toFixed(6)}, {Number(detail.request.longitude).toFixed(6)}</strong></div>
                {detail.request.details && <div className="span-2"><span>Details</span><p>{detail.request.details}</p></div>}
              </div>
              <div className="drawer-vulnerabilities">
                {[
                  ['needsChildren', 'Children'],
                  ['needsElderly', 'Elderly'],
                  ['needsPregnant', 'Pregnant women'],
                  ['needsDisability', 'Disability assistance'],
                ].filter(([key]) => detail.request[key]).map(([, label]) => <span key={label}><UserRound size={12} /> {label}</span>)}
              </div>
              {detail.request.imagePath && (
                <a className="drawer-image-link" href={detail.request.imagePath} target="_blank" rel="noreferrer">
                  <img src={detail.request.imagePath} alt="Citizen supporting upload" />
                  <span>Open supporting image</span>
                </a>
              )}
            </div>

            <div className="drawer-section">
              <h3>Citizen contact</h3>
              <div className="citizen-contact-card">
                <span className="avatar avatar-ops">{detail.request.citizenName?.charAt(0)}</span>
                <div><strong>{detail.request.citizenName}</strong><span>{detail.request.citizenEmail}</span></div>
                <a href={`tel:${detail.request.contactNumber}`} className="btn btn-secondary btn-sm"><Phone size={14} /> {detail.request.contactNumber}</a>
              </div>
            </div>

            <div className="drawer-section">
              <h3>Location</h3>
              <MiniLocationMap latitude={detail.request.latitude} longitude={detail.request.longitude} height={200} label={detail.request.locationLabel} />
              <div className="drawer-map-actions">
                <CopyButton value={`${detail.request.latitude}, ${detail.request.longitude}`} label="Copy coordinates" />
                <a className="text-link" href={`https://www.openstreetmap.org/?mlat=${detail.request.latitude}&mlon=${detail.request.longitude}#map=16/${detail.request.latitude}/${detail.request.longitude}`} target="_blank" rel="noreferrer">Open in maps <ArrowRight size={13} /></a>
              </div>
            </div>

            {detail.mission && (
              <div className="drawer-section mission-drawer-card">
                <div className="drawer-section-head"><h3>Assigned rescue team</h3><MissionPill status={detail.mission.status} size="sm" /></div>
                <div className="drawer-mission-main">
                  <span className="team-avatar"><ShieldCheck size={22} /></span>
                  <div><strong>{detail.mission.teamName}</strong><span>{detail.mission.missionCode} · {detail.mission.vehicleName || 'Vehicle pending'}</span></div>
                </div>
                <div className="drawer-mission-stats">
                  <div><span>Target</span><strong>{formatNumber(detail.mission.targetPeople)}</strong></div>
                  <div><span>Rescued</span><strong>{formatNumber(detail.mission.peopleRescued)}</strong></div>
                  <div><span>Remaining</span><strong>{formatNumber(detail.mission.targetPeople - detail.mission.peopleRescued)}</strong></div>
                </div>
              </div>
            )}

            <div className="drawer-section">
              <h3>Operator actions</h3>
              <div className="operator-action-grid">
                <div>
                  <label className="field-label">Status</label>
                  <select className="ops-select" value={newStatus} onChange={(event) => setNewStatus(event.target.value)}>
                    {REQUEST_STATUSES.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </div>
                <div>
                  <label className="field-label">Priority</label>
                  <select className="ops-select" value={newPriority} onChange={(event) => setNewPriority(event.target.value)}>
                    {['Low', 'Normal', 'High', 'Urgent'].map((item) => <option key={item}>{item}</option>)}
                  </select>
                </div>
                <div className="span-2">
                  <label className="field-label">Note to tracking history <small>optional</small></label>
                  <input className="ops-input" value={statusNote} onChange={(event) => setStatusNote(event.target.value)} placeholder="Reason for the change or update for the citizen" />
                </div>
              </div>
              <button className="btn btn-primary btn-full" onClick={updateRequest} disabled={actionLoading}>
                {actionLoading ? <Spinner size={16} /> : <SlidersHorizontal size={15} />} Save request changes
              </button>
            </div>

            <div className="drawer-section">
              <h3>Request history</h3>
              <div className="drawer-history">
                {detail.history.map((item) => (
                  <div key={item.id}>
                    <span className={`history-dot tone-${statusTone(item.status)}`} />
                    <div>
                      <strong>{item.status}</strong>
                      <p>{item.note}</p>
                      <span>{formatDateTime(item.createdAt)} · {item.changedBy || item.changedByType}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="Merge requests into an operational group"
        description="Individual requests remain intact with their own IDs, histories and citizen records."
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setMergeOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={mergeRequests} disabled={merging || !mergeableSelected}>
              {merging ? <Spinner size={16} /> : <Merge size={16} />} Merge {selectedIds.size} requests
            </button>
          </>
        }
      >
        <div className="merge-preview-list">
          {selectedRequests.map((request) => (
            <div key={request.id}>
              <span className={`severity-swatch tone-${request.severity.toLowerCase()}`} />
              <div><strong>{request.requestCode} · {TYPE_SHORT[request.emergencyType]}</strong><span>{request.locationLabel} · {formatNumber(request.peopleCount)} people</span></div>
            </div>
          ))}
        </div>
        <label className="field-label">Operational group name <small>optional</small></label>
        <input className="ops-input" value={mergeName} onChange={(event) => setMergeName(event.target.value)} placeholder="Name this joint rescue operation" />
        {!mergeableSelected && <p className="form-inline-error"><AlertTriangle size={14} /> One or more selected requests are already assigned or closed.</p>}
      </Modal>

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign a rescue team"
        description="Team availability and capacity are validated before the mission is created."
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setAssignOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={assignTeam} disabled={assigning || !selectedTeam}>
              {assigning ? <Spinner size={16} /> : <ShieldCheck size={16} />} Assign team
            </button>
          </>
        }
      >
        <div className="assign-team-summary">
          <span className="mono-code">{detail?.request.requestCode}</span>
          <strong>{detail ? formatNumber(detail.request.peopleCount) : 0} people require rescue</strong>
          <span>{detail?.request.locationLabel}</span>
        </div>
        <label className="field-label">Available rescue team</label>
        <select className="ops-select" value={selectedTeam} onChange={(event) => { setSelectedTeam(event.target.value); setSelectedVehicle(''); }}>
          <option value="">Select a team</option>
          {teams.filter((team) => team.status === 'Available').map((team) => (
            <option value={team.id} key={team.id} disabled={detail && team.capacity < detail.request.peopleCount}>
              {team.name} · capacity {team.capacity} · {formatSkills(team.skills)}
            </option>
          ))}
        </select>
        <label className="field-label">Vehicle / boat <small>optional</small></label>
        <select className="ops-select" value={selectedVehicle} onChange={(event) => setSelectedVehicle(event.target.value)}>
          <option value="">No vehicle selected</option>
          {vehicles
            .filter((vehicle) => (!selectedTeam || vehicle.teamId === selectedTeam) && vehicle.status === 'Available')
            .map((vehicle) => <option value={vehicle.id} key={vehicle.id}>{vehicle.name} · {vehicle.type} · {vehicle.capacity} capacity</option>)}
        </select>
        {selectedTeam && detail && (
          <div className="assign-validation">
            <CheckCircle2 size={15} />
            <span>Team capacity satisfies this request. The mission will start in <b>Approved</b> status.</span>
          </div>
        )}
      </Modal>
    </div>
  );
}

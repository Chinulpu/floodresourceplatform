import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Crosshair,
  Gauge,
  Layers3,
  MapPin,
  Package,
  RefreshCw,
  Route,
  ShieldCheck,
  Sparkles,
  Target,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import {
  EmptyState,
  ErrorState,
  MissionPill,
  Modal,
  PageHeader,
  PageLoader,
  ScoreRing,
  Spinner,
  StatCard,
} from '../../components/UI';
import { clusterScoreBand, formatNumber, formatTime, relativeTime } from '../../utils';

const UNMET_TONES = {
  team: 'critical',
  capacity: 'critical',
  vehicle: 'high',
  resource: 'medium',
};

export default function Optimize() {
  const [recommendations, setRecommendations] = useState(null);
  const [clusters, setClusters] = useState([]);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [approvedMission, setApprovedMission] = useState(null);
  const [lastGenerated, setLastGenerated] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { push } = useToast();
  const navigate = useNavigate();
  const focusClusterId = searchParams.get('cluster');

  const load = () => {
    Promise.all([
      api('/operator/optimization/recommendations'),
      api('/operator/clusters'),
    ])
      .then(([recResponse, clusterResponse]) => {
        setRecommendations(recResponse.recommendations);
        setClusters(clusterResponse.clusters);
        setError('');
      })
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    const handler = () => load();
    window.addEventListener('rescue:activity', handler);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('rescue:activity', handler);
    };
  }, []);

  const generate = async () => {
    setGenerating(true);
    try {
      const response = await api('/operator/optimization/generate', { method: 'POST' });
      setRecommendations(response.recommendations);
      setLastGenerated(response.generatedAt);
      setApprovedMission(null);
      push(
        response.count
          ? `${response.count} deployment proposals generated. Nothing is assigned until you approve.`
          : 'No deployable demand found. Verify or cluster open requests first.',
        response.count ? 'success' : 'info',
      );
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const approve = async () => {
    if (!approveTarget) return;
    setActionLoading(true);
    try {
      const response = await api(`/operator/optimization/${approveTarget.id}/approve`, { method: 'POST' });
      setApprovedMission(response.mission);
      setApproveTarget(null);
      push(`${response.mission.missionCode} approved. Team, vehicle and supplies are now deployed.`);
      load();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const reject = async () => {
    if (!rejectTarget) return;
    setActionLoading(true);
    try {
      await api(`/operator/optimization/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: { reason: rejectReason || 'Rejected by operator after review.' },
      });
      setRejectTarget(null);
      setRejectReason('');
      push('Recommendation rejected. No resources were assigned.');
      load();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const allRecommendations = recommendations || [];
  const focused = focusClusterId
    ? allRecommendations.filter((rec) => rec.clusterId === focusClusterId)
    : allRecommendations;
  const visible = focused.length ? focused : allRecommendations;
  const focusedCluster = clusters.find((cluster) => cluster.id === focusClusterId);
  const approvable = allRecommendations.filter((rec) => rec.canApprove).length;
  const totalPeople = allRecommendations.reduce((sum, rec) => sum + Number(rec.predictedPeople || 0), 0);
  const totalUnmet = allRecommendations.reduce((sum, rec) => sum + (rec.unmet?.length || 0), 0);
  const reservedTeams = new Set(allRecommendations.map((rec) => rec.recommendedTeamId).filter(Boolean));
  const reservedVehicles = new Set(allRecommendations.map((rec) => rec.recommendedVehicleId).filter(Boolean));

  if (error && !recommendations) {
    return (
      <div className="ops-page">
        <ErrorState message={error} onRetry={load} dark />
      </div>
    );
  }
  if (!recommendations) return <PageLoader label="Loading deployment optimizer" />;

  return (
    <div className="ops-page optimize-page">
      <PageHeader
        eyebrow={<>Decision support <span className="inline-sep">/</span> Resource optimization</>}
        title="Deployment optimizer"
        description="Rank demand zones, validate team capacity and project resource stock. Every recommendation waits for operator approval — nothing is auto-assigned."
        actions={
          <>
            <button className="btn btn-dark-outline" onClick={load} disabled={generating}>
              <RefreshCw size={15} /> Refresh proposals
            </button>
            <button className="btn btn-primary" onClick={generate} disabled={generating}>
              {generating ? <Spinner size={16} /> : <Sparkles size={16} />}
              {generating ? 'Building plan…' : 'Generate deployment plan'}
            </button>
          </>
        }
      >
        <div className="header-live-line">
          <span className="live-badge"><span /> HUMAN APPROVAL REQUIRED</span>
          <span>Capacity, stock and availability are re-validated on approval</span>
        </div>
      </PageHeader>

      <section className="ops-stat-grid optimize-stat-grid">
        <StatCard label="Proposed missions" value={formatNumber(allRecommendations.length)} detail={`${formatNumber(approvable)} ready to approve`} icon={ClipboardCheck} tone="teal" />
        <StatCard label="People in plan" value={formatNumber(totalPeople)} detail="Across ranked recommendations" icon={Users} tone="coral" />
        <StatCard label="Distinct teams reserved" value={formatNumber(reservedTeams.size)} detail="No duplicated team allocations" icon={ShieldCheck} tone="blue" />
        <StatCard label="Vehicles reserved" value={formatNumber(reservedVehicles.size)} detail={`${formatNumber(totalUnmet)} unmet requirement lines`} icon={Truck} tone="amber" />
      </section>

      {focusClusterId && (
        <div className="optimize-focus-banner">
          <Target size={17} />
          <div>
            <strong>Focused on {focusedCluster?.name || 'selected demand zone'}</strong>
            <span>Showing proposals for this cluster only. Clear focus to review the whole theatre plan.</span>
          </div>
          <button className="btn btn-dark-outline btn-sm" onClick={() => setSearchParams({})}>
            <X size={14} /> Show all proposals
          </button>
        </div>
      )}

      {approvedMission && (
        <div className="optimize-approved-banner">
          <CheckCircle2 size={19} />
          <div>
            <strong>{approvedMission.missionCode} approved and deployed</strong>
            <span>{approvedMission.teamName} · {formatNumber(approvedMission.targetPeople)} people targeted · status {approvedMission.status}</span>
          </div>
          <button className="btn btn-dark-outline btn-sm" onClick={() => navigate(`/ops/missions?mission=${approvedMission.id}`)}>
            Open mission <ArrowRight size={14} />
          </button>
        </div>
      )}

      <div className="optimize-layout">
        <div className="optimize-main">
          <div className="optimize-list-head">
            <div>
              <span className="card-kicker"><Gauge size={13} /> Ranked deployment proposals</span>
              <h2>{visible.length} recommendation{visible.length === 1 ? '' : 's'}</h2>
            </div>
            <span className="muted-mini">
              {lastGenerated ? `Generated ${relativeTime(lastGenerated)}` : 'Current proposals from the database'}
            </span>
          </div>

          {visible.length ? (
            <div className="recommendation-list">
              {visible.map((rec) => {
                const isOpen = expanded === rec.id;
                const label = rec.clusterCode
                  ? `${rec.clusterCode} · ${rec.clusterName}`
                  : `${rec.requestCode} · ${rec.requestLocation}`;
                return (
                  <article className={`recommendation-card ${rec.canApprove ? '' : 'has-blockers'} ${isOpen ? 'is-open' : ''}`} key={rec.id}>
                    <div className="recommendation-top">
                      <span className={`recommendation-rank ${rec.rank <= 3 ? `rank-${rec.rank}` : ''}`}>{String(rec.rank).padStart(2, '0')}</span>
                      <ScoreRing score={rec.score} size={62} band={clusterScoreBand(rec.score)} />
                      <div className="recommendation-title">
                        <div className="recommendation-kicker">
                          <span className={`band-dot band-${String(clusterScoreBand(rec.score)).toLowerCase()}`} />
                          {rec.targetType === 'cluster' ? 'Demand cluster' : 'Isolated emergency'}
                          {rec.sosCount > 0 && <span className="sos-tag">SOS FAST TRACK</span>}
                          <span>·</span>
                          <span>{clusterScoreBand(rec.score)} priority</span>
                        </div>
                        <h3>{label}</h3>
                        <div className="recommendation-meta">
                          <span><Users size={13} /> {formatNumber(rec.predictedPeople)} people</span>
                          <span><MapPin size={13} /> {rec.centerName || 'No resource center'}</span>
                          <span>{rec.createdAt ? relativeTime(rec.createdAt) : 'proposal'}</span>
                        </div>
                      </div>
                      <div className="recommendation-status">
                        {rec.canApprove ? (
                          <span className="approval-ready"><CheckCircle2 size={14} /> Ready for approval</span>
                        ) : (
                          <span className="approval-blocked"><AlertTriangle size={14} /> Needs attention</span>
                        )}
                      </div>
                    </div>

                    <div className="recommendation-assets">
                      <div>
                        <span>Recommended team</span>
                        <strong><ShieldCheck size={14} /> {rec.teamName || 'No team available'}</strong>
                        <small>{rec.teamName ? `Capacity ${rec.teamCapacity} · ${rec.teamStatus}` : 'Free up team capacity to deploy'}</small>
                      </div>
                      <div>
                        <span>Vehicle / boat</span>
                        <strong><Truck size={14} /> {rec.vehicleName || 'No vehicle available'}</strong>
                        <small>{rec.vehicleType || 'Transport required'} {rec.vehicleStatus ? `· ${rec.vehicleStatus}` : ''}</small>
                      </div>
                      <div>
                        <span>Resource center</span>
                        <strong><Package size={14} /> {rec.centerName || 'No center available'}</strong>
                        <small>{rec.allocations?.length || 0} supply lines reserved</small>
                      </div>
                    </div>

                    <p className="recommendation-rationale">{rec.rationale}</p>

                    <div className="recommendation-actions">
                      <button className="recommendation-expand" onClick={() => setExpanded(isOpen ? null : rec.id)}>
                        {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        {isOpen ? 'Hide deployment detail' : 'Review resources and validation'}
                      </button>
                      <div>
                        <button className="btn btn-secondary btn-sm" onClick={() => { setRejectTarget(rec); setRejectReason(''); }}>
                          Reject
                        </button>
                        <button className="btn btn-primary btn-sm" onClick={() => setApproveTarget(rec)} disabled={!rec.canApprove}>
                          <Check size={14} /> Approve deployment
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="recommendation-detail">
                        <div className="recommendation-detail-grid">
                          <div>
                            <div className="cluster-resource-head"><span><Package size={14} /> Planned resource allocation</span><span>Quantity</span></div>
                            {rec.allocations?.length ? (
                              <div className="recommendation-allocation-table">
                                {rec.allocations.map((allocation) => (
                                  <div key={`${allocation.resourceId}-${allocation.category}`}>
                                    <span className={`resource-cat cat-${allocation.category}`} />
                                    <div><strong>{allocation.name}</strong><span>{allocation.centerName} · {allocation.unit}</span></div>
                                    <b>{formatNumber(allocation.quantity)}</b>
                                  </div>
                                ))}
                              </div>
                            ) : <p className="muted-copy">No resource lines are available for this demand.</p>}
                          </div>
                          <div>
                            <div className="cluster-resource-head"><span><AlertTriangle size={14} /> Validation & unmet demand</span><span>{rec.unmet?.length || 0} issues</span></div>
                            {rec.unmet?.length ? (
                              <div className="recommendation-unmet-list">
                                {rec.unmet.map((item, index) => (
                                  <div key={`${item.type}-${index}`} className={`unmet-line unmet-${UNMET_TONES[item.type] || 'medium'}`}>
                                    <span>{item.type}</span>
                                    <strong>{item.label}</strong>
                                    <small>
                                      Required {formatNumber(item.required)} · available {formatNumber(item.available)} · shortage <b>{formatNumber(item.shortage)}</b>
                                    </small>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="recommendation-valid">
                                <CheckCircle2 size={18} />
                                <div><strong>All checks passed</strong><span>Team capacity, vehicle availability and stock lines are sufficient for approval.</span></div>
                              </div>
                            )}
                            <div className="recommendation-checks">
                              <span className={rec.teamName && rec.teamCapacity >= rec.predictedPeople ? 'pass' : 'fail'}>
                                {rec.teamName && rec.teamCapacity >= rec.predictedPeople ? <Check size={12} /> : <X size={12} />}
                                Team capacity validation
                              </span>
                              <span className={rec.vehicleName ? 'pass' : 'fail'}>
                                {rec.vehicleName ? <Check size={12} /> : <X size={12} />}
                                Vehicle availability
                              </span>
                              <span className={!rec.unmet?.some((item) => item.type === 'resource' && item.available === 0) ? 'pass' : 'fail'}>
                                {!rec.unmet?.some((item) => item.type === 'resource' && item.available === 0) ? <Check size={12} /> : <X size={12} />}
                                Resource stock coverage
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="recommendation-policy">
                          <ShieldCheck size={15} />
                          <p>
                            Approval re-validates team availability, capacity and stock before creating a mission.
                            This proposal will not be assigned automatically.
                          </p>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={Sparkles}
              title={focusClusterId ? 'No proposal for this zone' : 'No deployment proposals yet'}
              description={
                focusClusterId
                  ? 'This zone may already have an active mission or no open requests. Generate a fresh plan or show all proposals.'
                  : 'Generate a plan from verified and clustered demand. The optimizer will rank zones and reserve distinct resources across the plan.'
              }
              action={
                focusClusterId ? (
                  <button className="btn btn-secondary" onClick={() => setSearchParams({})}>Show all proposals</button>
                ) : (
                  <button className="btn btn-primary" onClick={generate} disabled={generating}>
                    {generating ? <Spinner size={16} /> : <Sparkles size={16} />} Generate deployment plan
                  </button>
                )
              }
            />
          )}
        </div>

        <aside className="optimize-side">
          <section className="ops-card optimize-context-card">
            <div className="ops-card-head">
              <div><span className="card-kicker"><Target size={13} /> Demand context</span><h2>Priority zones</h2></div>
              <Link to="/ops/clusters" className="icon-link"><ArrowRight size={16} /></Link>
            </div>
            <div className="optimize-cluster-list">
              {clusters.slice(0, 5).map((cluster, index) => (
                <button key={cluster.id} onClick={() => setSearchParams({ cluster: cluster.id })}>
                  <span className={`zone-rank rank-${index + 1}`}>{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>{cluster.name}</strong>
                    <span>{cluster.requestCount} requests · {formatNumber(cluster.totalPeople)} people</span>
                    <div className="optimize-cluster-bar"><span style={{ width: `${Math.min(100, Number(cluster.score))}%` }} /></div>
                  </div>
                  <b>{Number(cluster.score).toFixed(1)}</b>
                </button>
              ))}
              {!clusters.length && <p className="muted-copy">Run clustering to populate demand zones.</p>}
            </div>
          </section>

          <section className="ops-card optimize-method-card">
            <span className="card-kicker"><Gauge size={13} /> How the optimizer decides</span>
            <h2>Explainable by design</h2>
            <div className="optimize-method-list">
              <div><span>01</span><p><strong>Priority score.</strong> Severity, critical mass, population, medical need, vulnerability, recency and team proximity.</p></div>
              <div><span>02</span><p><strong>Team selection.</strong> Capacity fit, skills, availability and travel distance to the demand centre.</p></div>
              <div><span>03</span><p><strong>Vehicle selection.</strong> Boats for trapped/flooded demand, ambulances for medical need, then capacity.</p></div>
              <div><span>04</span><p><strong>Stock projection.</strong> Distinct teams, vehicles and inventory are reserved across the ranked plan to avoid competing proposals.</p></div>
              <div><span>05</span><p><strong>Human approval.</strong> Operators see unmet demand and must explicitly approve before any mission is created.</p></div>
            </div>
            <div className="optimize-method-note">
              <ShieldCheck size={15} />
              <span>Capacity and stock are validated again at approval time.</span>
            </div>
          </section>
        </aside>
      </div>

      <Modal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Approve this deployment?"
        description="Approval creates a live mission and commits real database resources. Review the commitments below."
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setApproveTarget(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={approve} disabled={actionLoading}>
              {actionLoading ? <Spinner size={16} /> : <CheckCircle2 size={16} />} Approve and deploy
            </button>
          </>
        }
      >
        {approveTarget && (
          <>
            <div className="approve-summary">
              <div>
                <span>Target</span>
                <strong>{approveTarget.clusterCode ? `${approveTarget.clusterCode} · ${approveTarget.clusterName}` : approveTarget.requestCode}</strong>
              </div>
              <div><span>People</span><strong>{formatNumber(approveTarget.predictedPeople)}</strong></div>
              <div><span>Team</span><strong>{approveTarget.teamName}</strong></div>
              <div><span>Vehicle</span><strong>{approveTarget.vehicleName || 'None'}</strong></div>
              <div><span>Resource center</span><strong>{approveTarget.centerName || 'None'}</strong></div>
              <div><span>Supply lines</span><strong>{approveTarget.allocations?.length || 0}</strong></div>
            </div>
            <div className="approve-lock">
              <ShieldCheck size={18} />
              <div>
                <strong>This will commit resources</strong>
                <p>The team becomes assigned, the vehicle is marked in use, stock is deducted, and each request keeps its own ID and status history.</p>
              </div>
            </div>
            <ul className="approve-checklist">
              <li><Check size={13} /> Team capacity is validated against {formatNumber(approveTarget.predictedPeople)} people.</li>
              <li><Check size={13} /> Vehicle availability is checked at approval time.</li>
              <li><Check size={13} /> All stock quantities are checked against the resource center.</li>
              <li><Check size={13} /> No recommendation is ever auto-assigned.</li>
            </ul>
          </>
        )}
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject this recommendation?"
        description="The proposal will be removed from the plan. No team, vehicle or stock will be committed."
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setRejectTarget(null)}>Keep proposal</button>
            <button className="btn btn-danger" onClick={reject} disabled={actionLoading}>
              {actionLoading ? <Spinner size={16} /> : <X size={16} />} Reject proposal
            </button>
          </>
        }
      >
        <label className="field-label" htmlFor="reject-reason">Reason for rejection <small>optional</small></label>
        <textarea
          id="reject-reason"
          className="ops-textarea"
          rows={3}
          maxLength={500}
          value={rejectReason}
          onChange={(event) => setRejectReason(event.target.value)}
          placeholder="Add a reason for rejecting this proposal"
        />
        <p className="modal-assurance"><AlertTriangle size={14} /> Rejection is recorded against the proposal for audit.</p>
      </Modal>
    </div>
  );
}

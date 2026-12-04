import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Crosshair,
  Database,
  Layers3,
  MapPin,
  Network,
  Package,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Timer,
  Users,
} from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import {
  DemoBadge,
  EmptyState,
  ErrorState,
  MissionPill,
  PageHeader,
  PageLoader,
  ProgressBar,
  ScoreRing,
  SeverityPill,
  Spinner,
  StatCard,
} from '../../components/UI';
import {
  TYPE_SHORT,
  clusterScoreBand,
  formatDateTime,
  formatNumber,
  formatTime,
  relativeTime,
} from '../../utils';

const RESOURCE_LABELS = {
  medicalKits: 'Medical kits',
  waterPacks: 'Water packs',
  foodPacks: 'Food packs',
  blankets: 'Blankets',
};

const SCORE_FACTORS = [
  { key: 'severity', label: 'Severity', max: 25 },
  { key: 'criticalMass', label: 'Critical mass', max: 20 },
  { key: 'population', label: 'Population', max: 20 },
  { key: 'medical', label: 'Medical need', max: 10 },
  { key: 'vulnerability', label: 'Vulnerability', max: 5 },
  { key: 'recency', label: 'Recency', max: 10 },
  { key: 'proximity', label: 'Team proximity', max: 10 },
];

export default function Clusters() {
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [config, setConfig] = useState({ radiusKm: 1.2, minPoints: 3 });
  const [runResult, setRunResult] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { push } = useToast();
  const navigate = useNavigate();

  const load = () => {
    api('/operator/clusters')
      .then((response) => {
        setData(response);
        setError('');
        setSelectedId((current) => {
          if (current && response.clusters.some((cluster) => cluster.id === current)) return current;
          return response.clusters[0]?.id || null;
        });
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

  useEffect(() => {
    const clusterId = searchParams.get('cluster');
    if (clusterId) setSelectedId(clusterId);
  }, [searchParams]);

  const loadDetail = (clusterId) => {
    if (!clusterId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    api(`/operator/clusters/${clusterId}`)
      .then(setDetail)
      .catch((err) => push(err.message, 'error'))
      .finally(() => setDetailLoading(false));
  };

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId]);

  const selectCluster = (cluster) => {
    setSelectedId(cluster.id);
    setSearchParams({ cluster: cluster.id });
  };

  const runClustering = async () => {
    setRunning(true);
    try {
      const response = await api('/operator/clusters/run', {
        method: 'POST',
        body: { radiusKm: Number(config.radiusKm), minPoints: Number(config.minPoints) },
      });
      setRunResult(response);
      push(
        `DBSCAN complete: ${response.clusters.length} clusters, ${response.clusteredRequests} clustered, ${response.isolatedRequests} isolated.`,
      );
      load();
      if (response.clusters[0]) {
        setSelectedId(response.clusters[0].id);
        setSearchParams({ cluster: response.clusters[0].id });
      }
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const clusters = data?.clusters || [];
  const selectedCluster = clusters.find((cluster) => cluster.id === selectedId);
  const cluster = detail?.cluster || selectedCluster;
  const totalPeople = clusters.reduce((sum, item) => sum + Number(item.totalPeople || 0), 0);
  const totalRequests = clusters.reduce((sum, item) => sum + Number(item.requestCount || 0), 0);
  const criticalCount = clusters.reduce((sum, item) => sum + Number(item.criticalCount || 0), 0);
  const activeMissionCount = clusters.filter((item) => item.activeMission).length;
  const requestCountInDetail = detail?.requests?.length || 0;

  const scoreBreakdown = useMemo(() => cluster?.scoreBreakdown || {}, [cluster]);

  if (error && !data) {
    return (
      <div className="ops-page">
        <ErrorState message={error} onRetry={load} dark />
      </div>
    );
  }
  if (!data) return <PageLoader label="Loading demand clusters" />;

  return (
    <div className="ops-page clusters-page">
      <PageHeader
        eyebrow={<>Geospatial operations <span className="inline-sep">/</span> Demand zones</>}
        title="Clusters & priority zones"
        description="Real DBSCAN clustering over Haversine distance. Configure the radius, refresh zones and inspect the demand behind each priority score."
        actions={
          <>
            <button className="btn btn-dark-outline" onClick={load}>
              <RefreshCw size={15} /> Refresh zones
            </button>
            <Link to="/ops/optimize" className="btn btn-primary">
              <Sparkles size={16} /> Deployment optimizer
            </Link>
          </>
        }
      >
        <div className="header-live-line">
          <span className="live-badge"><span /> DBSCAN ENGINE</span>
          <span>Configurable radius and minimum points</span>
          <DemoBadge />
          <span>All operational data is simulated</span>
        </div>
      </PageHeader>

      <section className="ops-stat-grid cluster-stat-strip">
        <StatCard label="Demand clusters" value={formatNumber(clusters.length)} detail={`${formatNumber(totalRequests)} grouped requests`} icon={Network} tone="teal" />
        <StatCard label="People in clusters" value={formatNumber(totalPeople)} detail={`${formatNumber(criticalCount)} critical requests`} icon={Users} tone="coral" />
        <StatCard label="Isolated requests" value={formatNumber(data.isolatedCount)} detail="Not inside a demand zone" icon={Crosshair} tone="amber" />
        <StatCard label="Zones on mission" value={formatNumber(activeMissionCount)} detail={`${data.availableTeams} teams available`} icon={ShieldCheck} tone="blue" />
      </section>

      <section className="ops-card cluster-config-card">
        <div className="cluster-config-copy">
          <span className="card-kicker"><SlidersHorizontal size={13} /> Clustering configuration</span>
          <h2>Rebuild operational zones</h2>
          <p>
            Requests within the radius are grouped when at least the minimum number of neighbours is
            present. Isolated requests stay visible for individual deployment.
          </p>
          <span className="cluster-algo-pill">
            <Database size={13} /> DBSCAN · Haversine distance · real database
          </span>
        </div>
        <div className="cluster-config-form">
          <label>
            <span>Radius <b>{Number(config.radiusKm).toFixed(1)} km</b></span>
            <input
              type="range"
              min="0.2"
              max="10"
              step="0.1"
              value={config.radiusKm}
              onChange={(event) => setConfig((current) => ({ ...current, radiusKm: event.target.value }))}
            />
          </label>
          <label>
            <span>Minimum points</span>
            <input
              type="number"
              min="2"
              max="20"
              value={config.minPoints}
              onChange={(event) => setConfig((current) => ({ ...current, minPoints: event.target.value }))}
            />
          </label>
          <button className="btn btn-primary" onClick={runClustering} disabled={running}>
            {running ? <Spinner size={16} /> : <Play size={16} />}
            {running ? 'Running DBSCAN…' : 'Run clustering'}
          </button>
        </div>
      </section>

      {runResult && (
        <div className="cluster-run-result">
          <CheckCircle2 size={17} />
          <span>
            Last run: <b>{runResult.clusters.length}</b> clusters · <b>{runResult.clusteredRequests}</b> requests clustered ·
            <b> {runResult.isolatedRequests}</b> isolated · <b>{runResult.elapsedMs} ms</b> · {runResult.params.radiusKm} km / min {runResult.params.minPoints}
          </span>
          <span className="run-time"><Timer size={13} /> {formatTime(new Date().toISOString())}</span>
        </div>
      )}

      {clusters.length ? (
        <div className="cluster-workspace">
          <section className="ops-card cluster-list-card">
            <div className="ops-card-head">
              <div>
                <span className="card-kicker"><Target size={13} /> Ranked demand zones</span>
                <h2>Priority queue</h2>
              </div>
              <span className="muted-mini">{formatNumber(clusters.length)} zones</span>
            </div>
            <div className="cluster-card-list">
              {clusters.map((item, index) => (
                <button
                  key={item.id}
                  className={`cluster-card ${item.id === selectedId ? 'is-selected' : ''}`}
                  onClick={() => selectCluster(item)}
                >
                  <div className="cluster-card-rank">{String(index + 1).padStart(2, '0')}</div>
                  <div className="cluster-card-body">
                    <div className="cluster-card-top">
                      <div>
                        <span className="mono-code">{item.clusterCode}</span>
                        <strong>{item.name}</strong>
                      </div>
                      <ScoreRing score={item.score} size={52} band={clusterScoreBand(item.score)} />
                    </div>
                    <div className="cluster-card-meta">
                      <span><Layers3 size={13} /> {item.requestCount} requests</span>
                      <span><Users size={13} /> {formatNumber(item.totalPeople)} people</span>
                      <span className={item.criticalCount > 0 ? 'critical-text' : ''}>
                        <AlertTriangle size={13} /> {item.criticalCount} critical
                      </span>
                      {item.openRequests > 0 && <span className="cluster-open-pill">{item.openRequests} open</span>}
                    </div>
                    <div className="cluster-card-foot">
                      <span className={`cluster-method ${item.clusteringMethod === 'Manual merge' ? 'manual' : ''}`}>
                        {item.clusteringMethod || 'DBSCAN'}
                      </span>
                      {item.activeMission ? (
                        <MissionPill status={item.activeMission.status} size="xs" />
                      ) : item.nearestTeam ? (
                        <span className="cluster-nearest"><MapPin size={12} /> {item.nearestTeam.name} · {item.nearestTeam.distanceKm} km</span>
                      ) : (
                        <span className="cluster-nearest muted">No available team</span>
                      )}
                      <ChevronRight size={15} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="ops-card cluster-detail-card">
            {!cluster ? (
              <div className="cluster-detail-empty">
                <Target size={32} />
                <h3>Select a demand zone</h3>
                <p>Choose a zone from the priority queue to inspect requests and resource coverage.</p>
              </div>
            ) : (
              <>
                <div className="ops-card-head cluster-detail-head">
                  <div>
                    <span className="card-kicker"><Crosshair size={13} /> Operational demand zone</span>
                    <h2>{cluster.name}</h2>
                    <div className="cluster-detail-tags">
                      <span className="mono-code">{cluster.clusterCode}</span>
                      <span className={`cluster-method ${cluster.clusteringMethod === 'Manual merge' ? 'manual' : ''}`}>
                        {cluster.clusteringMethod || 'DBSCAN'}
                      </span>
                      {cluster.isDemo && <DemoBadge />}
                    </div>
                  </div>
                  <div className="cluster-detail-score">
                    <ScoreRing score={cluster.score} size={74} band={clusterScoreBand(cluster.score)} />
                    <span>{clusterScoreBand(cluster.score)} priority</span>
                  </div>
                </div>

                <div className="cluster-detail-body">
                  {detailLoading && (
                    <div className="inline-loading"><RefreshCw size={15} className="spin" /> Refreshing zone detail…</div>
                  )}

                  <div className="cluster-stat-grid detail-stat-grid">
                    <div><span><Layers3 size={13} /> Requests</span><strong>{formatNumber(cluster.requestCount)}</strong></div>
                    <div><span><Users size={13} /> People</span><strong>{formatNumber(cluster.totalPeople)}</strong></div>
                    <div><span><AlertTriangle size={13} /> Critical</span><strong className="critical-text">{formatNumber(cluster.criticalCount)}</strong></div>
                    <div><span><Activity size={13} /> Medical</span><strong>{formatNumber(cluster.medicalCount)}</strong></div>
                    <div><span><MapPin size={13} /> Radius</span><strong>{Number(cluster.radiusKm).toFixed(2)} km</strong></div>
                    <div><span><CheckCircle2 size={13} /> Avg severity</span><strong>{Number(cluster.avgSeverity).toFixed(1)} / 4</strong></div>
                  </div>

                  <div className="cluster-detail-columns">
                    <div className="cluster-detail-block">
                      <div className="cluster-resource-head"><span><Target size={14} /> Priority score factors</span><span>of 100</span></div>
                      <div className="score-factor-list">
                        {SCORE_FACTORS.map((factor) => {
                          const value = Number(scoreBreakdown[factor.key] || 0);
                          return (
                            <div className="score-factor" key={factor.key}>
                              <span>{factor.label}</span>
                              <div className="score-factor-track">
                                <span style={{ width: `${Math.min(100, (value / factor.max) * 100)}%` }} />
                              </div>
                              <strong>{value.toFixed(1)}<small>/{factor.max}</small></strong>
                            </div>
                          );
                        })}
                      </div>
                      <p className="cluster-rationale">
                        Priority combines average severity, critical mass, population, medical need,
                        vulnerability, request recency and the nearest available team distance.
                      </p>
                    </div>

                    <div className="cluster-detail-block">
                      <div className="cluster-resource-head"><span><Package size={14} /> Resource requirements</span><span>Required / assigned</span></div>
                      <div className="cluster-resource-list">
                        <ResourceLine label="Rescue boats" required={cluster.requiredResources?.boats || 0} assigned={(cluster.requiredResources?.boats || 0) - (cluster.unmetResources?.boats || 0)} />
                        <ResourceLine label="Rescue personnel" required={cluster.requiredResources?.personnel || 0} assigned={(cluster.requiredResources?.personnel || 0) - (cluster.unmetResources?.personnel || 0)} />
                        {Object.entries(RESOURCE_LABELS).map(([key, label]) => (
                          <ResourceLine
                            key={key}
                            label={label}
                            required={cluster.requiredResources?.[key] || 0}
                            assigned={(cluster.requiredResources?.[key] || 0) - (cluster.unmetResources?.[key] || 0)}
                          />
                        ))}
                      </div>

                      <div className="cluster-unmet-box">
                        <div><AlertTriangle size={15} /><strong>Unmet demand</strong></div>
                        <div className="unmet-chips">
                          {(cluster.unmetResources?.boats || 0) > 0 && <span>{cluster.unmetResources.boats} boats</span>}
                          {(cluster.unmetResources?.personnel || 0) > 0 && <span>{cluster.unmetResources.personnel} personnel</span>}
                          {Object.entries(RESOURCE_LABELS).map(([key, label]) =>
                            (cluster.unmetResources?.[key] || 0) > 0 ? (
                              <span key={key}>{formatNumber(cluster.unmetResources[key])} {label.toLowerCase()}</span>
                            ) : null,
                          )}
                          {!Object.values(cluster.unmetResources || {}).some((value) => value > 0) && (
                            <span className="met">Requirements covered</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {detail?.missions?.length > 0 && (
                    <div className="cluster-mission-strip">
                      <div className="cluster-resource-head"><span><ShieldCheck size={14} /> Mission history</span><span>{detail.missions.length} missions</span></div>
                      <div className="cluster-mission-list">
                        {detail.missions.slice(0, 4).map((mission) => (
                          <button key={mission.id} onClick={() => navigate(`/ops/missions?mission=${mission.id}`)}>
                            <span className="team-avatar small"><ShieldCheck size={16} /></span>
                            <div>
                              <strong>{mission.missionCode} · {mission.teamName}</strong>
                              <span>{formatNumber(mission.targetPeople)} target · {formatNumber(mission.peopleRescued)} rescued · {relativeTime(mission.createdAt)}</span>
                            </div>
                            <MissionPill status={mission.status} size="xs" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="cluster-detail-block">
                    <div className="cluster-resource-head">
                      <span><Users size={14} /> Requests in this zone</span>
                      <span>{requestCountInDetail} individual records</span>
                    </div>
                    <div className="cluster-request-table">
                      {detail?.requests?.length ? detail.requests.slice(0, 8).map((request) => (
                        <button key={request.id} onClick={() => navigate(`/ops/requests?request=${request.id}`)}>
                          <span className={`severity-swatch tone-${request.severity.toLowerCase()}`} />
                          <div className="cluster-request-copy">
                            <strong>{request.requestCode} · {TYPE_SHORT[request.emergencyType] || request.emergencyType}</strong>
                            <span>{request.locationLabel} · {formatNumber(request.peopleCount)} people · {request.status}</span>
                          </div>
                          <SeverityPill severity={request.severity} size="xs" />
                          <ChevronRight size={14} />
                        </button>
                      )) : <p className="muted-copy">No individual requests are currently linked to this zone.</p>}
                      {detail?.requests?.length > 8 && (
                        <button className="cluster-more-link" onClick={() => navigate(`/ops/requests?cluster=${cluster.id}`)}>
                          Open all {detail.requests.length} requests <ArrowRight size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="cluster-detail-footer">
                    <span><RefreshCw size={13} /> Updated {formatDateTime(cluster.updatedAt)}</span>
                    <div>
                      <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/ops/requests?cluster=${cluster.id}`)}>
                        <Layers3 size={14} /> View requests
                      </button>
                      <button className="btn btn-primary btn-sm" onClick={() => navigate(`/ops/optimize?cluster=${cluster.id}`)}>
                        <Sparkles size={14} /> Plan deployment
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <EmptyState
          icon={Network}
          title="No demand clusters yet"
          description="Run the DBSCAN engine to group verified and submitted rescue requests into operational zones."
          action={<button className="btn btn-primary" onClick={runClustering} disabled={running}><Play size={15} /> Run clustering</button>}
        />
      )}
    </div>
  );
}

function ResourceLine({ label, required, assigned }) {
  const safeRequired = Number(required) || 0;
  const safeAssigned = Math.max(0, Number(assigned) || 0);
  const percentage = safeRequired ? Math.min(100, (safeAssigned / safeRequired) * 100) : 100;
  return (
    <div className="resource-line">
      <span>{label}</span>
      <div className="resource-line-bar"><span style={{ width: `${percentage}%` }} className={percentage < 100 ? 'incomplete' : ''} /></div>
      <strong>{formatNumber(safeAssigned)} / {formatNumber(safeRequired)}</strong>
    </div>
  );
}

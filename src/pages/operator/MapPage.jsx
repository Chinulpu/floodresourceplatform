import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  Filter,
  Layers3,
  MapPin,
  Navigation,
  Package,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { DemandMap, MapKey } from '../../components/MapViews';
import {
  DemoBadge,
  EmptyState,
  ErrorState,
  MissionPill,
  PageLoader,
  ProgressBar,
  ScoreRing,
  SeverityPill,
  StatusPill,
} from '../../components/UI';
import {
  SEVERITY_ORDER,
  STATUS_ORDER,
  TYPE_SHORT,
  clusterScoreBand,
  formatNumber,
  formatTime,
  relativeTime,
} from '../../utils';

const LAYER_OPTIONS = [
  { key: 'requests', label: 'Individual requests', color: 'coral' },
  { key: 'clusters', label: 'Demand zones', color: 'amber' },
  { key: 'heatmap', label: 'Demand heatmap', color: 'blue' },
  { key: 'teams', label: 'Rescue teams', color: 'teal' },
  { key: 'centers', label: 'Relief depots', color: 'violet' },
  { key: 'shelters', label: 'Public shelters', color: 'mint' },
  { key: 'missions', label: 'Active missions', color: 'cyan' },
];

export default function MapPage() {
  const [mapData, setMapData] = useState(null);
  const [selectedCluster, setSelectedCluster] = useState(null);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [clusterDetail, setClusterDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [cursor, setCursor] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('all');
  const [status, setStatus] = useState('all');
  const [layers, setLayers] = useState({
    requests: true,
    clusters: true,
    heatmap: true,
    teams: true,
    centers: true,
    shelters: true,
    missions: true,
  });

  const load = () => {
    api('/operator/map-data')
      .then((response) => {
        setMapData(response);
        setError('');
      })
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const selectCluster = (cluster) => {
    setSelectedRequest(null);
    setSelectedCluster(cluster);
    setClusterDetail(null);
    setDetailLoading(true);
    setSearchParams({ cluster: cluster.id });
    api(`/operator/clusters/${cluster.id}`)
      .then(setClusterDetail)
      .catch((err) => setError(err.message))
      .finally(() => setDetailLoading(false));
  };

  const clearSelection = () => {
    setSelectedCluster(null);
    setClusterDetail(null);
    setSelectedRequest(null);
    setSearchParams({});
  };

  useEffect(() => {
    if (!mapData) return;
    const clusterId = searchParams.get('cluster');
    if (clusterId && (!selectedCluster || selectedCluster.id !== clusterId)) {
      const cluster = mapData.clusters.find((item) => item.id === clusterId);
      if (cluster) selectCluster(cluster);
    }
  }, [mapData]);

  const filteredRequests = useMemo(() => {
    if (!mapData) return [];
    return mapData.requests.filter((request) => {
      const severityMatch = severity === 'all' || request.severity === severity;
      const statusMatch = status === 'all' || request.status === status;
      const searchMatch =
        !search ||
        request.requestCode.toLowerCase().includes(search.toLowerCase()) ||
        request.locationLabel.toLowerCase().includes(search.toLowerCase()) ||
        request.citizenName.toLowerCase().includes(search.toLowerCase());
      return severityMatch && statusMatch && searchMatch;
    });
  }, [mapData, severity, status, search]);

  if (error && !mapData) return <div className="ops-page"><ErrorState message={error} onRetry={load} dark /></div>;
  if (!mapData) return <PageLoader label="Loading live rescue demand map" />;

  const openClusters = mapData.clusters.filter((cluster) => cluster.requestCount > 0);
  const criticalOpen = mapData.requests.filter((request) => request.severity === 'Critical' && !['Rescued', 'Closed', 'Rejected'].includes(request.status)).length;
  const detail = clusterDetail?.cluster;
  const clusterRequests = clusterDetail?.requests || [];
  const activeMission = clusterDetail?.missions?.find((mission) => !['Completed', 'Cancelled'].includes(mission.status));

  return (
    <div className="ops-page map-page">
      <div className="map-page-header">
        <div>
          <span className="eyebrow">Geospatial operations <span className="inline-sep">/</span> India theatre</span>
          <h1>India rescue demand map</h1>
          <p>Every open request, demand zone, rescue team and relief asset across India's flood theatre in one operating picture.</p>
        </div>
        <div className="map-header-actions">
          <span className="map-live-pill"><span className="live-dot" /> Live · {formatTime(mapData.generatedAt)}</span>
          <DemoBadge />
          <button className="btn btn-dark-outline" onClick={load}><RefreshCw size={15} /> Refresh</button>
          <Link to="/ops/optimize" className="btn btn-primary"><Sparkles size={16} /> Optimize deployment</Link>
        </div>
      </div>

      <div className="map-workspace">
        <aside className="map-control-panel">
          <div className="map-panel-heading"><Filter size={16} /><span>Map controls</span></div>
          <div className="map-search">
            <Search size={15} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search code, citizen, location" />
          </div>
          <div className="map-filter-row">
            <label>Severity</label>
            <select value={severity} onChange={(event) => setSeverity(event.target.value)}>
              <option value="all">All severities</option>
              {SEVERITY_ORDER.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <div className="map-filter-row">
            <label>Status</label>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="all">All statuses</option>
              {STATUS_ORDER.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>

          <div className="map-layer-list">
            <span className="map-panel-subheading"><Layers3 size={14} /> Layers</span>
            {LAYER_OPTIONS.map((layer) => (
              <label className="layer-toggle" key={layer.key}>
                <input
                  type="checkbox"
                  checked={layers[layer.key]}
                  onChange={() => setLayers((current) => ({ ...current, [layer.key]: !current[layer.key] }))}
                />
                <span className={`layer-color layer-${layer.color}`} />
                <span>{layer.label}</span>
              </label>
            ))}
          </div>

          <div className="map-zone-list">
            <div className="map-zone-list-head">
              <span className="map-panel-subheading"><Target size={14} /> Demand zones</span>
              <b>{openClusters.length}</b>
            </div>
            {openClusters.map((cluster) => (
              <button
                key={cluster.id}
                className={`map-zone-item ${selectedCluster?.id === cluster.id ? 'selected' : ''}`}
                onClick={() => selectCluster(cluster)}
              >
                <span className={`zone-dot band-${clusterScoreBand(cluster.score).toLowerCase()}`} />
                <div><strong>{cluster.name}</strong><span>{cluster.clusterCode} · {cluster.requestCount} requests</span></div>
                <b>{Math.round(cluster.score)}</b>
              </button>
            ))}
          </div>

          <div className="map-filter-summary">
            <span>{formatNumber(filteredRequests.length)} requests matching</span>
            <span className="critical-text">{criticalOpen} critical open</span>
          </div>
        </aside>

        <div className={`map-canvas-wrap${selectedCluster || selectedRequest ? ' has-detail' : ''}`}>
          <DemandMap
            requests={filteredRequests}
            clusters={mapData.clusters}
            teams={mapData.teams}
            centers={mapData.centers}
            shelters={mapData.shelters}
            missions={mapData.missions}
            layers={layers}
            selectedClusterId={selectedCluster?.id}
            focusCluster={selectedCluster}
            selectedSeverity="all"
            onSelectCluster={selectCluster}
            onSelectRequest={(request) => {
              setSelectedRequest(request);
              setSelectedCluster(null);
              setClusterDetail(null);
              setSearchParams({});
            }}
            height="100%"
            onCursorMove={setCursor}
            className="full-demand-map"
          />
          <div className="map-overlay-stats">
            <div><span>OPEN</span><strong>{formatNumber(mapData.requests.filter((r) => !['Rescued', 'Closed', 'Rejected'].includes(r.status)).length)}</strong></div>
            <div><span>CRITICAL</span><strong className="critical-text">{criticalOpen}</strong></div>
            <div><span>MISSIONS</span><strong>{mapData.missions.length}</strong></div>
          </div>
          <div className="map-readout">
            <span className="map-readout-mode">India · national view</span>
            <span className="map-readout-coords">
              {cursor
                ? `${cursor[0].toFixed(3)}° N · ${cursor[1].toFixed(3)}° E`
                : '22.900° N · 79.400° E'}
            </span>
          </div>
          <div className="map-legend-overlay"><MapKey /></div>
          {error && <div className="map-toast-error">{error}</div>}
        </div>

        {(selectedCluster || selectedRequest) && (
          <aside className="map-detail-panel">
            <div className="map-detail-head">
              <div>
                <span className="eyebrow">{selectedCluster ? 'Operational demand zone' : 'Individual request'}</span>
                <h2>{selectedCluster ? selectedCluster.name : selectedRequest.requestCode}</h2>
              </div>
              <button className="icon-btn" onClick={clearSelection}><X size={18} /></button>
            </div>

            {selectedRequest && (
              <div className="map-request-detail">
                <div className="map-request-tags">
                  <SeverityPill severity={selectedRequest.severity} />
                  <StatusPill status={selectedRequest.status} />
                  {selectedRequest.isDemo && <DemoBadge />}
                </div>
                <h3>{TYPE_SHORT[selectedRequest.emergencyType] || selectedRequest.emergencyType}</h3>
                <div className="map-request-facts">
                  <div><span>Citizen</span><strong>{selectedRequest.citizenName}</strong></div>
                  <div><span>Contact</span><strong>{selectedRequest.contactNumber}</strong></div>
                  <div><span>People</span><strong>{formatNumber(selectedRequest.peopleCount)}</strong></div>
                  <div><span>Received</span><strong>{relativeTime(selectedRequest.createdAt)}</strong></div>
                  <div className="span-2"><span>Location</span><strong>{selectedRequest.locationLabel}</strong></div>
                  <div className="span-2"><span>Coordinates</span><strong>{selectedRequest.latitude.toFixed(5)}, {selectedRequest.longitude.toFixed(5)}</strong></div>
                </div>
                {selectedRequest.details && <p className="map-request-details">{selectedRequest.details}</p>}
                {selectedRequest.assignedTeam && (
                  <div className="map-assigned-strip"><ShieldCheck size={16} /><div><span>Assigned team</span><strong>{selectedRequest.assignedTeam}</strong></div></div>
                )}
                <button className="btn btn-primary btn-full" onClick={() => navigate(`/ops/requests?request=${selectedRequest.id}`)}>
                  Open full request <ArrowRight size={15} />
                </button>
              </div>
            )}

            {selectedCluster && (
              <>
                <div className="cluster-detail-summary">
                  <ScoreRing score={detail?.score ?? selectedCluster.score} size={78} band={clusterScoreBand(detail?.score ?? selectedCluster.score)} />
                  <div className="cluster-summary-copy">
                    <span className="mono-code">{selectedCluster.clusterCode}</span>
                    <p>{selectedCluster.requestCount} requests · {formatNumber(selectedCluster.totalPeople)} affected people</p>
                    <div>
                      <SeverityPill severity={selectedCluster.maxSeverity || 'Medium'} size="sm" />
                      <span className="cluster-critical-count">{selectedCluster.criticalCount} critical</span>
                    </div>
                  </div>
                </div>

                {detailLoading && <div className="inline-loading"><RefreshCw size={15} className="spin" /> Loading cluster detail…</div>}

                {detail && (
                  <>
                    <div className="cluster-stat-grid">
                      <div><span>Requests</span><strong>{detail.requestCount}</strong></div>
                      <div><span>People</span><strong>{formatNumber(detail.totalPeople)}</strong></div>
                      <div><span>Critical</span><strong className="critical-text">{detail.criticalCount}</strong></div>
                      <div><span>Medical</span><strong>{detail.medicalCount}</strong></div>
                      <div><span>Avg severity</span><strong>{Number(detail.avgSeverity).toFixed(1)} / 4</strong></div>
                      <div><span>Radius</span><strong>{Number(detail.radiusKm).toFixed(2)} km</strong></div>
                    </div>

                    {activeMission && (
                      <div className="cluster-active-mission">
                        <div><span>Active mission</span><strong>{activeMission.teamName}</strong><small>{activeMission.missionCode} · {activeMission.status}</small></div>
                        <MissionPill status={activeMission.status} size="sm" />
                      </div>
                    )}

                    <div className="cluster-resource-section">
                      <div className="cluster-resource-head"><span><Package size={14} /> Resource requirements</span><span>Required / assigned</span></div>
                      <ResourceLine label="Rescue boats" required={detail.requiredResources.boats} assigned={detail.requiredResources.boats - detail.unmetResources.boats} />
                      <ResourceLine label="Rescue personnel" required={detail.requiredResources.personnel} assigned={detail.requiredResources.personnel - detail.unmetResources.personnel} />
                      <ResourceLine label="Medical kits" required={detail.requiredResources.medicalKits} assigned={detail.requiredResources.medicalKits - detail.unmetResources.medicalKits} />
                      <ResourceLine label="Water packs" required={detail.requiredResources.waterPacks} assigned={detail.requiredResources.waterPacks - detail.unmetResources.waterPacks} />
                      <ResourceLine label="Food packs" required={detail.requiredResources.foodPacks} assigned={detail.requiredResources.foodPacks - detail.unmetResources.foodPacks} />
                      <ResourceLine label="Blankets" required={detail.requiredResources.blankets} assigned={detail.requiredResources.blankets - detail.unmetResources.blankets} />
                    </div>

                    <div className="cluster-unmet-box">
                      <div><AlertTriangle size={15} /><strong>Unmet demand</strong></div>
                      <div className="unmet-chips">
                        {detail.unmetResources.boats > 0 && <span>{detail.unmetResources.boats} boats</span>}
                        {detail.unmetResources.personnel > 0 && <span>{detail.unmetResources.personnel} personnel</span>}
                        {detail.unmetResources.medicalKits > 0 && <span>{detail.unmetResources.medicalKits} medical kits</span>}
                        {detail.unmetResources.waterPacks > 0 && <span>{formatNumber(detail.unmetResources.waterPacks)} water packs</span>}
                        {detail.unmetResources.foodPacks > 0 && <span>{formatNumber(detail.unmetResources.foodPacks)} food packs</span>}
                        {detail.unmetResources.blankets > 0 && <span>{detail.unmetResources.blankets} blankets</span>}
                        {!Object.values(detail.unmetResources).some((value) => value > 0) && <span className="met">Requirements covered</span>}
                      </div>
                    </div>

                    <div className="cluster-request-list">
                      <div className="cluster-resource-head"><span><Users size={14} /> Requests in this zone</span><span>{clusterRequests.length}</span></div>
                      {clusterRequests.slice(0, 6).map((request) => (
                        <button key={request.id} onClick={() => navigate(`/ops/requests?request=${request.id}`)}>
                          <span className={`severity-swatch tone-${request.severity.toLowerCase()}`} />
                          <div><strong>{request.requestCode} · {TYPE_SHORT[request.emergencyType]}</strong><span>{formatNumber(request.peopleCount)} people · {request.status}</span></div>
                          <ChevronRight size={14} />
                        </button>
                      ))}
                      {clusterRequests.length > 6 && <span className="more-requests">+ {clusterRequests.length - 6} more requests</span>}
                    </div>

                    <div className="cluster-panel-actions">
                      <button className="btn btn-secondary" onClick={() => navigate(`/ops/requests?cluster=${selectedCluster.id}`)}>View requests</button>
                      <button className="btn btn-primary" onClick={() => navigate(`/ops/optimize?cluster=${selectedCluster.id}`)}>
                        <Sparkles size={15} /> Plan deployment
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

function ResourceLine({ label, required, assigned }) {
  const percentage = required ? Math.min(100, (Math.max(0, assigned) / required) * 100) : 100;
  return (
    <div className="resource-line">
      <span>{label}</span>
      <div className="resource-line-bar"><span style={{ width: `${percentage}%` }} /></div>
      <strong>{formatNumber(Math.max(0, assigned))} / {formatNumber(required)}</strong>
    </div>
  );
}

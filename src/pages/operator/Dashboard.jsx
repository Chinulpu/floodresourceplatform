import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  ClipboardList,
  Map as MapIcon,
  Network,
  Package,
  Radio,
  Route,
  ShieldCheck,
  Siren,
  Sparkles,
  Target,
  Users,
  Waves,
} from 'lucide-react';
import { api, subscribeEvents } from '../../api';
import { DemandMap, MapKey } from '../../components/MapViews';
import {
  ErrorState,
  MissionPill,
  PageHeader,
  PageLoader,
  ProgressBar,
  ScoreRing,
  SeverityPill,
  StatCard,
  StatusPill,
} from '../../components/UI';
import {
  SEVERITY_ORDER,
  clusterScoreBand,
  formatNumber,
  formatTime,
  relativeTime,
  TYPE_SHORT,
  formatSkills,
  statusTone,
} from '../../utils';

export default function Dashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [mapData, setMapData] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = () => {
    Promise.all([api('/operator/dashboard'), api('/operator/map-data')])
      .then(([dashboardResponse, mapResponse]) => {
        setDashboard(dashboardResponse);
        setMapData(mapResponse);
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

  if (error) return <div className="ops-page"><ErrorState message={error} onRetry={load} dark /></div>;
  if (!dashboard || !mapData) return <PageLoader label="Loading incident command overview" />;

  const { stats, clusters, recentRequests, recentMissions, activeSosRequests = [], teams, severityBreakdown, statusBreakdown } = dashboard;
  const activeMission = recentMissions.find((mission) => !['Completed', 'Cancelled'].includes(mission.status));
  const maxSeverity = Math.max(1, ...severityBreakdown.map((row) => row.count));
  const statusTotal = statusBreakdown.reduce((sum, row) => sum + row.count, 0) || 1;

  return (
    <div className="ops-page dashboard-page">
      <PageHeader
        eyebrow={<>India flood theatre <span className="inline-sep">/</span> Incident command</>}
        title="Command overview"
        description="Live rescue demand, operational zones and resource readiness across the flood theatre."
        actions={
          <>
            <Link to="/ops/map" className="btn btn-dark-outline"><MapIcon size={16} /> Open live map</Link>
            <Link to="/ops/optimize" className="btn btn-primary"><Sparkles size={16} /> Generate deployment plan</Link>
          </>
        }
      >
        <div className="header-live-line">
          <span className="live-badge"><span /> LIVE</span>
          <span>Last sync {formatTime(mapData.generatedAt)}</span>
          <span className="header-divider-dot" />
        </div>
      </PageHeader>

      <section className="ops-stat-grid">
        <StatCard label="Open rescue requests" value={formatNumber(stats.openRequests)} detail={`${stats.totalRequests} total requests`} icon={ClipboardList} tone="teal" />
        <StatCard label="People awaiting help" value={formatNumber(stats.peopleAwaiting)} detail={`${stats.criticalOpen} critical emergencies`} icon={Users} tone="coral" />
        <StatCard label="Demand clusters" value={formatNumber(stats.clusters)} detail={`${stats.unclusteredOpen} isolated emergencies`} icon={Network} tone="amber" />
        <StatCard label="Active missions" value={formatNumber(stats.activeMissions)} detail={`${stats.availableTeams} of ${stats.totalTeams} teams ready`} icon={Route} tone="blue" />
        <StatCard label="People rescued" value={formatNumber(stats.rescuedPeople)} detail="Confirmed mission completions" icon={ShieldCheck} tone="mint" />
        <StatCard label="Shelter occupancy" value={`${Math.round((stats.shelterOccupancy / stats.shelterCapacity) * 100)}%`} detail={`${formatNumber(stats.shelterOccupancy)} / ${formatNumber(stats.shelterCapacity)} places`} icon={Package} tone="violet" />
      </section>

      <section className="ops-card sos-fast-lane-card">
        <div className="ops-card-head">
          <div>
            <span className="card-kicker"><Siren size={13} /> Emergency response</span>
            <h2>SOS fast lane <span>{formatNumber(stats.sosPending || 0)} awaiting action</span></h2>
          </div>
          <Link to="/ops/requests?priority=Urgent" className="btn btn-emergency btn-sm">Open SOS queue <ArrowRight size={14} /></Link>
        </div>
        {activeSosRequests.length ? (
          <div className="sos-fast-lane-list">
            {activeSosRequests.map((request) => (
              <button key={request.id} onClick={() => navigate(`/ops/requests?request=${request.id}`)}>
                <span className="sos-fast-lane-icon"><Siren size={16} /></span>
                <span className="sos-fast-lane-detail"><strong>{request.requestCode} · {request.citizenName}</strong><small>{request.locationLabel} · {formatNumber(request.peopleCount)} people · {relativeTime(request.createdAt)}</small></span>
                <StatusPill status={request.status} size="sm" />
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        ) : <p className="sos-fast-lane-empty">No unassigned SOS requests right now. New SOS alerts will appear here.</p>}
      </section>

      <div className="dashboard-grid dashboard-grid-main">
        <section className="ops-card map-card">
          <div className="ops-card-head">
            <div>
              <span className="card-kicker"><Radio size={13} /> Live geographic demand</span>
              <h2>Rescue demand map</h2>
            </div>
            <div className="card-head-actions">
              <span className="map-count">{formatNumber(stats.openRequests)} open requests</span>
              <Link to="/ops/map" className="text-link">Full map <ArrowRight size={14} /></Link>
            </div>
          </div>
          <DemandMap
            requests={mapData.requests}
            clusters={mapData.clusters}
            teams={mapData.teams}
            centers={mapData.centers}
            shelters={mapData.shelters}
            missions={mapData.missions}
            height={390}
            layers={{ requests: true, clusters: true, heatmap: true, teams: true, centers: false, shelters: false, missions: true }}
            onSelectCluster={(cluster) => navigate(`/ops/map?cluster=${cluster.id}`)}
            onSelectRequest={(request) => navigate(`/ops/requests?request=${request.id}`)}
          />
          <div className="map-card-foot">
            <MapKey />
            <span><span className="status-light" /> Clustering engine online</span>
          </div>
        </section>

        <section className="ops-card priority-zone-card">
          <div className="ops-card-head">
            <div>
              <span className="card-kicker"><Target size={13} /> Decision support</span>
              <h2>Priority zones</h2>
            </div>
            <Link to="/ops/clusters" className="icon-link" title="Open clusters"><ArrowUpRight size={17} /></Link>
          </div>
          <div className="priority-zone-list">
            {clusters.map((cluster, index) => (
              <button
                key={cluster.id}
                className="priority-zone-row"
                onClick={() => navigate(`/ops/map?cluster=${cluster.id}`)}
              >
                <span className={`zone-rank rank-${index + 1}`}>{String(index + 1).padStart(2, '0')}</span>
                <div className="priority-zone-body">
                  <div className="priority-zone-title">
                    <strong>{cluster.name}</strong>
                    <span>{cluster.clusterCode} · {cluster.openRequests} open</span>
                  </div>
                  <div className="priority-zone-tags">
                    <span>{formatNumber(cluster.totalPeople)} people</span>
                    {cluster.criticalCount > 0 && <b className="critical-text">{cluster.criticalCount} critical</b>}
                    {cluster.activeMission && <MissionPill status={cluster.activeMission.status} size="xs" />}
                  </div>
                  <div className="priority-zone-bar">
                    <span style={{ width: `${cluster.score}%` }} />
                  </div>
                </div>
                <ScoreRing score={cluster.score} size={48} band={clusterScoreBand(cluster.score)} />
              </button>
            ))}
            {!clusters.length && <div className="ops-empty">Run clustering to create operational zones.</div>}
          </div>
          <div className="priority-zone-foot">
            <span><Network size={13} /> DBSCAN + Haversine priority model</span>
            <Link to="/ops/optimize" className="text-link">Plan <ArrowRight size={13} /></Link>
          </div>
        </section>
      </div>

      {activeMission && (
        <section className="active-mission-banner">
          <div className="mission-banner-left">
            <span className="mission-radar"><span /></span>
            <div>
              <span className="card-kicker"><Activity size={13} /> Live rescue operation</span>
              <h2>{activeMission.missionCode} · {activeMission.teamName}</h2>
              <p>{activeMission.clusterCode || 'Isolated emergency'} · Target {formatNumber(activeMission.targetPeople)} people</p>
            </div>
          </div>
          <div className="mission-banner-progress">
            <div><span>Rescued</span><strong>{formatNumber(activeMission.peopleRescued)} / {formatNumber(activeMission.targetPeople)}</strong></div>
            <ProgressBar value={activeMission.peopleRescued} total={activeMission.targetPeople} tone="teal" showValue={false} />
          </div>
          <MissionPill status={activeMission.status} />
          <Link to="/ops/missions" className="btn btn-dark-outline btn-sm">Open mission <ArrowRight size={14} /></Link>
        </section>
      )}

      <div className="dashboard-grid dashboard-grid-secondary">
        <section className="ops-card recent-requests-card">
          <div className="ops-card-head">
            <div><span className="card-kicker"><ClipboardList size={13} /> Intake queue</span><h2>Recent rescue requests</h2></div>
            <Link to="/ops/requests" className="text-link">View all <ArrowRight size={14} /></Link>
          </div>
          <div className="ops-table compact-table">
            <div className="ops-table-head">
              <span>Request</span><span>Emergency</span><span>People</span><span>Severity</span><span>Status</span><span>Received</span>
            </div>
            {recentRequests.map((request) => (
              <button className="ops-table-row" key={request.id} onClick={() => navigate(`/ops/requests?request=${request.id}`)}>
                <span className="cell-request"><b>{request.requestCode}</b><small>{request.locationLabel}</small></span>
                <span className="cell-type"><b>{TYPE_SHORT[request.emergencyType] || request.emergencyType}</b><small>{request.assignedTeam || 'Unassigned'}</small></span>
                <span>{formatNumber(request.peopleCount)}</span>
                <span><SeverityPill severity={request.severity} size="sm" /></span>
                <span><StatusPill status={request.status} size="sm" /></span>
                <span className="cell-time">{relativeTime(request.createdAt)}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="ops-card severity-card">
          <div className="ops-card-head">
            <div><span className="card-kicker"><AlertTriangle size={13} /> Demand profile</span><h2>Severity mix</h2></div>
            <span className="muted-mini">{formatNumber(stats.peopleAwaiting)} people open</span>
          </div>
          <div className="severity-bars">
            {SEVERITY_ORDER.map((severity) => {
              const row = severityBreakdown.find((item) => item.severity === severity);
              return (
                <div key={severity} className={`severity-bar-row tone-${severity.toLowerCase()}`}>
                  <div><span className={`severity-swatch tone-${severity.toLowerCase()}`} />{severity}<strong>{formatNumber(row?.count)}</strong></div>
                  <div className="severity-bar-track"><span style={{ width: `${((row?.count || 0) / maxSeverity) * 100}%` }} /></div>
                  <small>{formatNumber(row?.people)} people</small>
                </div>
              );
            })}
          </div>
          <div className="status-mix">
            <span className="card-kicker">Request status</span>
            <div className="status-mix-stack">
              {statusBreakdown
                .filter((row) => row.count > 0)
                .sort((a, b) => b.count - a.count)
                .map((row) => (
                  <span
                    key={row.status}
                    className={`status-segment tone-${statusTone(row.status)}`}
                    style={{ width: `${(row.count / statusTotal) * 100}%` }}
                    title={`${row.status}: ${row.count}`}
                  />
                ))}
            </div>
            <div className="status-mix-legend">
              {statusBreakdown
                .filter((row) => row.count > 0)
                .sort((a, b) => b.count - a.count)
                .slice(0, 4)
                .map((row) => (
                  <span key={row.status}><i className={`tone-${statusTone(row.status)}`} />{row.status} <b>{row.count}</b></span>
                ))}
            </div>
          </div>
        </section>

        <section className="ops-card team-readiness-card">
          <div className="ops-card-head">
            <div><span className="card-kicker"><ShieldCheck size={13} /> Deployment capacity</span><h2>Team readiness</h2></div>
            <Link to="/ops/resources" className="text-link">Resources <ArrowRight size={14} /></Link>
          </div>
          <div className="team-readiness-list">
            {teams.slice(0, 5).map((team) => (
              <div className="team-readiness-row" key={team.id}>
                <span className={`team-status-dot ${team.status === 'Available' ? 'available' : team.status === 'On Mission' ? 'mission' : ''}`} />
                <div><strong>{team.name}</strong><span>{formatSkills(team.skills)}</span></div>
                <span className="team-capacity">{team.capacity} cap.</span>
                <span className={`team-status-text ${team.status === 'Available' ? 'available' : ''}`}>{team.status}</span>
              </div>
            ))}
          </div>
          <div className="readiness-foot">
            <div><strong>{stats.availableTeams}</strong><span>ready now</span></div>
            <div><strong>{stats.totalTeams - stats.availableTeams}</strong><span>committed</span></div>
            <Link to="/ops/optimize" className="text-link">Optimize <ArrowRight size={13} /></Link>
          </div>
        </section>
      </div>
    </div>
  );
}

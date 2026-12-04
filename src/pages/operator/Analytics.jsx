import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Network,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Waves,
} from 'lucide-react';
import { api } from '../../api';
import { DemoBadge, ErrorState, PageHeader, PageLoader, StatCard } from '../../components/UI';
import {
  ClusterDemandChart,
  DemandTrendChart,
  PriorityChart,
  ResourceChart,
  StageDonut,
  StageLegend,
  TeamMissionChart,
  TypeDemandChart,
} from '../../components/ChartKit';
import { formatNumber, relativeTime } from '../../utils';

export default function OperatorAnalytics() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [days, setDays] = useState(14);

  const load = (window = days) => {
    setLoading(true);
    api(`/operator/analytics?days=${window}`)
      .then((response) => {
        setData(response);
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(days);
    // Reload only when the operator picks a different reporting window.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  if (error && !data) {
    return (
      <div className="ops-page">
        <ErrorState message={error} onRetry={() => load(days)} dark />
      </div>
    );
  }
  if (!data) return <PageLoader label="Aggregating operational analytics" />;

  const stats = data.stats;

  return (
    <div className="ops-page analytics-page">
      <PageHeader
        eyebrow={<>Insight <span className="inline-sep">/</span> Reporting</>}
        title="Analytics & reports"
        description="Demand, workflow, cluster and capacity analytics computed from the live rescue database."
        actions={
          <>
            <select
              className="ops-input"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              aria-label="Reporting window"
              style={{ width: 150 }}
            >
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
            </select>
            <button className="btn btn-dark-outline" onClick={() => load(days)} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
            </button>
            <DemoBadge />
          </>
        }
      >
        <div className="header-live-line">
          <span className="live-badge"><span /> REPORTING LIVE</span>
          <span>Generated {relativeTime(data.generatedAt)}</span>
          <span className="header-divider-dot" />
          <span>{formatNumber(stats.totalRequests)} requests in the dataset</span>
        </div>
      </PageHeader>

      <section className="ops-stat-grid">
        <StatCard label="Total requests" value={formatNumber(stats.totalRequests)} detail={`${formatNumber(stats.openRequests)} still open`} icon={Waves} tone="teal" />
        <StatCard label="Pending verification" value={formatNumber(stats.pendingRequests)} detail={`${formatNumber(stats.verifiedRequests)} verified & waiting`} icon={Clock} tone="amber" />
        <StatCard label="Resolved" value={formatNumber(stats.resolvedRequests)} detail={`${formatNumber(stats.peopleRescued)} people rescued`} icon={CheckCircle2} tone="mint" />
        <StatCard label="People affected" value={formatNumber(stats.peopleAffected)} detail={`${formatNumber(stats.assignedRequests)} assigned · ${formatNumber(stats.inProgressRequests)} in progress`} icon={Users} tone="blue" />
      </section>

      <section className="ops-stat-grid" style={{ marginTop: -6 }}>
        <StatCard label="Team utilization" value={`${stats.teamUtilization}%`} detail={`${formatNumber(stats.deployedTeams)} of ${formatNumber(stats.totalTeams)} deployed`} icon={ShieldCheck} tone="violet" />
        <StatCard label="Avg response" value={stats.avgResponseMinutes != null ? `${formatNumber(stats.avgResponseMinutes)} min` : '—'} detail="Submission to first assignment" icon={Activity} tone="teal" />
        <StatCard label="Relief stock" value={formatNumber(stats.availableResources)} detail={`${formatNumber(stats.lowStockLines)} lines below threshold`} icon={Package} tone={stats.lowStockLines ? 'coral' : 'mint'} />
        <StatCard label="Recommendations" value={formatNumber(data.pendingRecommendations)} detail={data.pendingRecommendations ? 'Awaiting operator approval' : 'No proposals waiting'} icon={Sparkles} tone={data.pendingRecommendations ? 'amber' : 'blue'} />
      </section>

      <div className="analytics-grid" style={{ marginTop: 0 }}>
        <div className="chart-card span-2">
          <div className="chart-head">
            <div>
              <h3>Rescue demand over time</h3>
              <p>New requests per day across the selected reporting window.</p>
            </div>
            <span className="panel-kicker"><Activity size={12} /> {data.windowDays} days</span>
          </div>
          <div className="chart-body tall">
            <DemandTrendChart data={data.demandOverTime} />
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <div><h3>Priority distribution</h3><p>All requests by reported severity.</p></div>
          </div>
          <div className="chart-body">
            <PriorityChart data={data.priorityDistribution} />
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <div><h3>Workflow stages</h3><p>Pending → Verified → Assigned → In Progress → Resolved.</p></div>
          </div>
          <div className="chart-body" style={{ height: 205 }}>
            <StageDonut data={data.stageDistribution} />
          </div>
          <StageLegend data={data.stageDistribution} />
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <div><h3>Cluster-wise demand</h3><p>Requests per DBSCAN zone.</p></div>
          </div>
          <div className="chart-body">
            <ClusterDemandChart data={data.clusterDemand} />
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <div><h3>Relief inventory</h3><p>Units held by supply category.</p></div>
          </div>
          <div className="chart-body">
            <ResourceChart data={data.resourceByCategory} />
          </div>
        </div>

        <div className="chart-card span-2">
          <div className="chart-head">
            <div><h3>Team utilization</h3><p>Missions per rescue team, with completed missions highlighted.</p></div>
          </div>
          <div className="chart-body">
            <TeamMissionChart data={data.teamUtilisation} />
          </div>
          <div className="chart-legend">
            <span><i style={{ background: '#6aa8ff' }} />All missions</span>
            <span><i style={{ background: '#2ee8c4' }} />Completed</span>
          </div>
        </div>

        <div className="chart-card span-2">
          <div className="chart-head">
            <div><h3>Emergency types</h3><p>Most common reported situations.</p></div>
          </div>
          <div className="chart-body">
            <TypeDemandChart data={data.typeDistribution} />
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <div><h3>Stock by relief centre</h3><p>Supply units per depot.</p></div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="analytics-table">
              <thead>
                <tr><th>Centre</th><th>Lines</th><th>Units</th></tr>
              </thead>
              <tbody>
                {data.centerStock.map((center) => (
                  <tr key={center.id}>
                    <td><b>{center.name}</b><br /><span style={{ fontSize: 9.5, color: '#82a2b8' }}>{center.centerCode}</span></td>
                    <td>{formatNumber(center.lines)}</td>
                    <td>{formatNumber(center.units)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <div><h3>Open demand by severity</h3><p>Severity mix of the active queue.</p></div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="analytics-table">
              <thead>
                <tr><th>Severity</th><th>Requests</th><th>People</th></tr>
              </thead>
              <tbody>
                {data.openBySeverity.length ? data.openBySeverity.map((row) => (
                  <tr key={row.severity}>
                    <td><b>{row.severity}</b></td>
                    <td>{formatNumber(row.count)}</td>
                    <td>{formatNumber(row.people)}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={3} style={{ color: '#82a2b8' }}>No open requests in the queue.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="resource-demo-note">
        <AlertTriangle size={14} /> Priority scores and recommendations are decision support, not a
        guaranteed real-world optimum. Charts read the same database rows used by the rescue workflow.
      </p>
    </div>
  );
}

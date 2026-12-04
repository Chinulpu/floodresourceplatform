import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HeartPulse,
  Network,
  Package,
  ShieldCheck,
  Users,
  Waves,
} from 'lucide-react';
import { api } from '../../api';
import { PublicError, PublicLoader } from '../../components/OceanBits';
import {
  ClusterDemandChart,
  DemandTrendChart,
  PriorityChart,
  ResourceChart,
  StageDonut,
  StageLegend,
  TypeDemandChart,
} from '../../components/ChartKit';
import { formatNumber, relativeTime } from '../../utils';

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    api('/public/analytics')
      .then(setData)
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  const stats = data?.stats || {};

  return (
    <>
      <section className="page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Operational insight</span>
          <h1>Rescue Analytics</h1>
          <p>
            Demand, response and relief capacity measured directly from the platform database. Every
            chart below is aggregated from stored rescue requests, missions and inventory rows.
          </p>
          <div className="page-hero-actions">
            <span className="live-chip"><i /> {data ? `Updated ${relativeTime(data.generatedAt)}` : 'Loading'}</span>
            {data?.demoMode && <span className="demo-note"><AlertTriangle size={10} /> Demonstration data</span>}
            <Link to="/ops/login" className="o-btn o-btn-ghost o-btn-sm">
              Operator analytics <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 32 }}>
        <div className="pub-container">
          {error && <PublicError message={error} onRetry={load} />}
          {!data && !error && <PublicLoader label="Aggregating rescue data…" />}

          {data && (
            <>
              <div className="analytics-stat-grid">
                <div className="analytics-stat">
                  <span><Waves size={12} /> Total requests</span>
                  <strong>{formatNumber(stats.totalRequests)}</strong>
                  <small>{formatNumber(stats.openRequests)} still open</small>
                </div>
                <div className="analytics-stat">
                  <span><Clock size={12} /> Pending requests</span>
                  <strong>{formatNumber(stats.pendingRequests)}</strong>
                  <small>{formatNumber(stats.verifiedRequests)} verified, awaiting assignment</small>
                </div>
                <div className="analytics-stat">
                  <span><CheckCircle2 size={12} /> Resolved requests</span>
                  <strong>{formatNumber(stats.resolvedRequests)}</strong>
                  <small>
                    {stats.totalRequests ? Math.round((stats.resolvedRequests / stats.totalRequests) * 100) : 0}% of all requests
                  </small>
                </div>
                <div className="analytics-stat">
                  <span><Users size={12} /> People affected</span>
                  <strong>{formatNumber(stats.peopleAffected)}</strong>
                  <small>{formatNumber(stats.peopleRescued)} reported rescued</small>
                </div>
                <div className="analytics-stat">
                  <span><Package size={12} /> Relief units in stock</span>
                  <strong>{formatNumber(stats.availableResources)}</strong>
                  <small>{formatNumber(stats.resourceLines)} inventory lines · {formatNumber(stats.lowStockLines)} low</small>
                </div>
                <div className="analytics-stat">
                  <span><ShieldCheck size={12} /> Team utilization</span>
                  <strong>{stats.totalTeams ? `${stats.teamUtilization}%` : '—'}</strong>
                  <small>{formatNumber(stats.deployedTeams)} of {formatNumber(stats.totalTeams)} teams deployed</small>
                </div>
                <div className="analytics-stat">
                  <span><HeartPulse size={12} /> Avg response</span>
                  <strong>{stats.avgResponseMinutes != null ? `${formatNumber(stats.avgResponseMinutes)}m` : '—'}</strong>
                  <small>Submission to team assignment</small>
                </div>
                <div className="analytics-stat">
                  <span><Network size={12} /> Demand clusters</span>
                  <strong>{formatNumber(stats.clusters)}</strong>
                  <small>{formatNumber(stats.activeMissions)} active missions</small>
                </div>
              </div>

              <div className="analytics-grid">
                <div className="chart-card span-2">
                  <div className="chart-head">
                    <div>
                      <h3>Rescue demand over time</h3>
                      <p>New rescue requests per day over the last {data.windowDays} days.</p>
                    </div>
                    <span className="panel-kicker"><Activity size={12} /> Requests / day</span>
                  </div>
                  <div className="chart-body tall">
                    <DemandTrendChart data={data.demandOverTime} />
                  </div>
                </div>

                <div className="chart-card">
                  <div className="chart-head">
                    <div>
                      <h3>Emergency priority</h3>
                      <p>Request count by reported severity.</p>
                    </div>
                  </div>
                  <div className="chart-body">
                    <PriorityChart data={data.priorityDistribution} />
                  </div>
                </div>

                <div className="chart-card">
                  <div className="chart-head">
                    <div>
                      <h3>Workflow stages</h3>
                      <p>Requests across the five rescue stages.</p>
                    </div>
                  </div>
                  <div className="chart-body" style={{ height: 205 }}>
                    <StageDonut data={data.stageDistribution} />
                  </div>
                  <StageLegend data={data.stageDistribution} />
                </div>

                <div className="chart-card">
                  <div className="chart-head">
                    <div>
                      <h3>Cluster-wise demand</h3>
                      <p>Open requests per DBSCAN demand zone.</p>
                    </div>
                  </div>
                  <div className="chart-body">
                    <ClusterDemandChart data={data.clusterDemand} />
                  </div>
                </div>

                <div className="chart-card">
                  <div className="chart-head">
                    <div>
                      <h3>Relief inventory</h3>
                      <p>Units available across all relief centres.</p>
                    </div>
                  </div>
                  <div className="chart-body">
                    <ResourceChart data={data.resourceByCategory} />
                  </div>
                </div>

                <div className="chart-card span-2">
                  <div className="chart-head">
                    <div>
                      <h3>Emergency types</h3>
                      <p>What citizens are reporting most often.</p>
                    </div>
                  </div>
                  <div className="chart-body">
                    <TypeDemandChart data={data.typeDistribution} />
                  </div>
                </div>

                <div className="chart-card span-2" style={{ paddingBottom: 20 }}>
                  <div className="chart-head">
                    <div>
                      <h3>Demand zone table</h3>
                      <p>Priority score is a weighted decision-support ranking, not a guarantee.</p>
                    </div>
                    <Link to="/live-map" className="o-link">Open map <ArrowRight size={13} /></Link>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="analytics-table">
                      <thead>
                        <tr>
                          <th>Cluster</th>
                          <th>Requests</th>
                          <th>People</th>
                          <th>Critical</th>
                          <th>Priority score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.clusterDemand.length ? (
                          data.clusterDemand.map((cluster) => (
                            <tr key={cluster.id}>
                              <td><b>{cluster.name}</b></td>
                              <td>{cluster.requestCount}</td>
                              <td>{formatNumber(cluster.people)}</td>
                              <td>{cluster.critical}</td>
                              <td>{cluster.score}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} style={{ color: '#8fb0c6' }}>
                              No clusters yet. Operators generate them with the DBSCAN clustering job.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}

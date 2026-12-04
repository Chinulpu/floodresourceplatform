import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Layers, MapPin, Network, Radio, ShieldCheck, Users } from 'lucide-react';
import { api } from '../../api';
import { DemandMap } from '../../components/MapViews';
import { PublicError, PublicLoader, PriorityDot, severityColor } from '../../components/OceanBits';
import { clusterScoreBand, formatNumber } from '../../utils';

const SEVERITY_FILTERS = ['all', 'Critical', 'High', 'Medium', 'Low'];

export default function LiveMapPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [severity, setSeverity] = useState('all');
  const [selectedCluster, setSelectedCluster] = useState(null);

  const load = () => {
    setError('');
    api('/public/map')
      .then(setData)
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  const requests = data?.requests || [];
  const clusters = useMemo(
    () => (data?.clusters || []).map((cluster) => ({ ...cluster, priorityBand: clusterScoreBand(cluster.score) })),
    [data],
  );
  const teams = data?.teams || [];

  const counts = useMemo(
    () =>
      requests.reduce(
        (accumulator, request) => {
          accumulator[request.severity] = (accumulator[request.severity] || 0) + 1;
          return accumulator;
        },
        { Critical: 0, High: 0, Medium: 0, Low: 0 },
      ),
    [requests],
  );

  const clusterRequests = selectedCluster
    ? requests
        .filter((request) => request.clusterId === selectedCluster.id)
        .sort((a, b) => Number(b.peopleCount) - Number(a.peopleCount))
    : [];

  return (
    <>
      <section className="page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Operational picture</span>
          <h1>Live Rescue Map</h1>
          <p>
            Every open rescue request plotted by priority, the DBSCAN demand clusters they belong to,
            and the rescue teams available across the flood theatre.
          </p>
          <div className="page-hero-actions">
            <Link to="/track" className="o-btn o-btn-primary">
              Track a request <ArrowRight size={15} />
            </Link>
            <Link to="/analytics" className="o-btn o-btn-ghost">
              View analytics
            </Link>
            {data?.demoMode && <span className="demo-note"><AlertTriangle size={10} /> Demonstration data</span>}
          </div>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 32 }}>
        <div className="pub-container">
          {error && <PublicError message={error} onRetry={load} />}

          {!data && !error && <PublicLoader label="Loading rescue map…" />}

          {data && (
            <div className="map-page-layout">
              <div className="map-canvas-card">
                <DemandMap
                  className="ocean-map"
                  requests={requests}
                  clusters={clusters}
                  teams={teams}
                  centers={data.centers || []}
                  shelters={data.shelters || []}
                  missions={data.missions || []}
                  selectedSeverity={severity}
                  onSelectCluster={setSelectedCluster}
                  selectedClusterId={selectedCluster?.id}
                  focusCluster={selectedCluster}
                  layers={{ requests: true, clusters: true, heatmap: false, teams: true, centers: false, shelters: true, missions: true }}
                  height={600}
                />
                <div className="map-filter-bar" role="group" aria-label="Filter requests by priority">
                  {SEVERITY_FILTERS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={severity === option ? 'is-active' : ''}
                      onClick={() => setSeverity(option)}
                    >
                      {option === 'all' ? `All requests · ${requests.length}` : `${option} · ${counts[option] || 0}`}
                    </button>
                  ))}
                </div>
                <div className="live-map-overlay">
                  <span className="map-legend-row"><i style={{ background: '#ff6f61' }} /> Critical</span>
                  <span className="map-legend-row"><i style={{ background: '#ffb454' }} /> High</span>
                  <span className="map-legend-row"><i style={{ background: '#f2d16b' }} /> Medium</span>
                  <span className="map-legend-row"><i style={{ background: '#4ff0c0' }} /> Low</span>
                  <span className="map-legend-row"><i style={{ background: 'transparent', border: '1px solid #7fd6ea' }} /> Request cluster</span>
                </div>
              </div>

              <aside className="map-side">
                <div className="panel">
                  <div className="panel-head">
                    <div>
                      <span className="panel-kicker"><Network size={12} /> Clusters</span>
                      <h2>Demand zones</h2>
                      <p>Click a zone to inspect it on the map.</p>
                    </div>
                    <span className="live-chip"><i /> Live</span>
                  </div>
                  {clusters.length ? (
                    <div className="cluster-mini-list">
                      {clusters.map((cluster) => (
                        <button
                          type="button"
                          key={cluster.id}
                          className={`cluster-mini ${selectedCluster?.id === cluster.id ? 'is-active' : ''}`}
                          onClick={() => setSelectedCluster(cluster)}
                        >
                          <div>
                            <strong>{cluster.name}</strong>
                            <span>
                              {cluster.requestCount} requests · {formatNumber(cluster.totalPeople)} people
                            </span>
                          </div>
                          <b>{Math.round(Number(cluster.score))}</b>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="muted-mini" style={{ fontSize: 12 }}>
                      No clusters have been generated yet. Operations run DBSCAN over verified requests.
                    </p>
                  )}
                </div>

                {selectedCluster && (
                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <span className="panel-kicker"><Layers size={12} /> Cluster detail</span>
                        <h2>{selectedCluster.name}</h2>
                        <p>
                          {selectedCluster.clusterCode} · score {Math.round(Number(selectedCluster.score))} ·{' '}
                          {selectedCluster.criticalCount} critical
                        </p>
                      </div>
                    </div>
                    <div className="cluster-mini-list" style={{ maxHeight: 210 }}>
                      {clusterRequests.length ? (
                        clusterRequests.map((request) => (
                          <div className="cluster-mini" key={request.id} style={{ cursor: 'default' }}>
                            <div>
                              <strong>{request.emergencyType}</strong>
                              <span style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                                <PriorityDot severity={request.severity} /> {request.peopleCount} people · {request.status}
                              </span>
                            </div>
                            <b>{request.severity}</b>
                          </div>
                        ))
                      ) : (
                        <p className="muted-mini" style={{ fontSize: 11.5 }}>No open requests are plotted for this zone.</p>
                      )}
                    </div>
                  </div>
                )}

                <div className="panel">
                  <div className="panel-head">
                    <div>
                      <span className="panel-kicker"><ShieldCheck size={12} /> Teams</span>
                      <h2>Rescue readiness</h2>
                      <p>Positions are team base locations.</p>
                    </div>
                  </div>
                  {teams.length ? (
                    <div className="team-mini-grid">
                      {teams.map((team) => (
                        <div className="team-mini" key={team.id}>
                          <strong>{team.name}</strong>
                          <span>
                            <i className={team.status === 'Available' ? '' : 'is-busy'} /> {team.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted-mini" style={{ fontSize: 12 }}>No rescue teams registered.</p>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
                    {SEVERITY_FILTERS.filter((option) => option !== 'all').map((option) => (
                      <span key={option} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: '#a8c4d4' }}>
                        <i style={{ width: 7, height: 7, borderRadius: '50%', background: severityColor(option) }} />
                        {counts[option]} {option.toLowerCase()}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-head">
                    <div>
                      <span className="panel-kicker"><MapPin size={12} /> Shelters</span>
                      <h2>Open shelters</h2>
                    </div>
                  </div>
                  <div className="cluster-mini-list" style={{ maxHeight: 190 }}>
                    {(data.shelters || []).map((shelter) => (
                      <div className="cluster-mini" key={shelter.id} style={{ cursor: 'default' }}>
                        <div>
                          <strong>{shelter.name}</strong>
                          <span>{formatNumber(shelter.occupancy)} / {formatNumber(shelter.capacity)} places used</span>
                        </div>
                        <b>{shelter.status}</b>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
          )}

          <p className="report-foot" style={{ marginTop: 16 }}>
            <Radio size={13} /> Locations are approximate demonstration records. Map tiles ©
            OpenStreetMap contributors. Clusters are recalculated by DBSCAN when operators run the
            clustering job.
          </p>
        </div>
      </section>
    </>
  );
}

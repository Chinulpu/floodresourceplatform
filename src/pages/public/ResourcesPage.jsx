import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Droplets,
  HeartPulse,
  Home,
  Package,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { api } from '../../api';
import { PublicError, PublicLoader } from '../../components/OceanBits';
import { formatNumber, pct, relativeTime } from '../../utils';

const CATEGORY_META = {
  medical: { label: 'Medical kits', icon: HeartPulse },
  water: { label: 'Drinking water', icon: Droplets },
  food: { label: 'Emergency food', icon: Package },
  blankets: { label: 'Thermal blankets', icon: Home },
  fuel: { label: 'Fuel', icon: Droplets },
  equipment: { label: 'Equipment', icon: Package },
};

function categoryMeta(category) {
  return CATEGORY_META[category] || { label: category || 'Supplies', icon: Package };
}

export default function ResourcesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    api('/public/resources')
      .then(setData)
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  const totals = data?.totals || {};
  const maxQuantity = Math.max(1, ...(data?.categoryTotals || []).map((row) => Number(row.quantity) || 0));
  const shelterUse = pct(totals.shelterOccupancy || 0, totals.shelterCapacity || 0);

  return (
    <>
      <section className="page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Relief capacity</span>
          <h1>Relief Resources</h1>
          <p>
            Boats, ambulances, medical kits, water, food and shelter capacity available to the rescue
            operation. Operators deduct stock only when a deployment is approved.
          </p>
          <div className="page-hero-actions">
            <span className="live-chip"><i /> {data ? `Updated ${relativeTime(data.generatedAt)}` : 'Loading resource levels'}</span>
            {data?.demoMode && <span className="demo-note"><AlertTriangle size={10} /> Demonstration inventory</span>}
            <Link to="/ops/login" className="o-btn o-btn-ghost o-btn-sm">
              Operator console <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 32 }}>
        <div className="pub-container">
          {error && <PublicError message={error} onRetry={load} />}
          {!data && !error && <PublicLoader label="Reading relief inventory…" />}

          {data && (
            <>
              <div className="resource-kpi-grid">
                <div className="resource-kpi">
                  <span><Package size={12} /> Supply units</span>
                  <strong>{formatNumber(totals.units)}</strong>
                  <small>{formatNumber(totals.lines)} lines across {formatNumber(totals.centers)} depots</small>
                </div>
                <div className="resource-kpi">
                  <span><ShieldCheck size={12} /> Rescue teams</span>
                  <strong>{formatNumber(totals.availableTeams)} / {formatNumber(totals.teams)}</strong>
                  <small>Available now</small>
                </div>
                <div className="resource-kpi">
                  <span><Building2 size={12} /> Shelter capacity</span>
                  <strong>{formatNumber(totals.shelterCapacity)}</strong>
                  <small>{shelterUse}% occupied · {formatNumber(totals.shelters)} shelters</small>
                </div>
                <div className="resource-kpi">
                  <span><AlertTriangle size={12} /> Low-stock lines</span>
                  <strong>{formatNumber(totals.lowStockLines)}</strong>
                  <small>At or below minimum threshold</small>
                </div>
              </div>

              <div className="resource-layout">
                <div className="panel">
                  <div className="panel-head">
                    <div>
                      <span className="panel-kicker"><Package size={12} /> Inventory</span>
                      <h2>Supplies by category</h2>
                      <p>Total units held across every relief centre.</p>
                    </div>
                  </div>
                  <div className="category-bars">
                    {data.categoryTotals.map((row) => {
                      const meta = categoryMeta(row.category);
                      const Icon = meta.icon;
                      return (
                        <div className="category-bar-row" key={row.category}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <Icon size={13} style={{ color: '#3fe0f5' }} /> {meta.label}
                          </span>
                          <div className="category-bar-track">
                            <span style={{ width: `${(Number(row.quantity) / maxQuantity) * 100}%` }} />
                          </div>
                          <b>{formatNumber(row.quantity)}</b>
                        </div>
                      );
                    })}
                    {!data.categoryTotals.length && (
                      <p className="muted-mini" style={{ fontSize: 12 }}>No inventory has been registered yet.</p>
                    )}
                  </div>

                  <div style={{ marginTop: 26 }}>
                    <div className="panel-head">
                      <div>
                        <span className="panel-kicker"><Truck size={12} /> Fleet</span>
                        <h2>Boats, ambulances &amp; vehicles</h2>
                      </div>
                    </div>
                    <div className="team-readiness-grid">
                      {data.vehicleTotals.map((row) => (
                        <div className="readiness-card" key={row.type}>
                          <strong>{row.type}</strong>
                          <span><CheckCircle2 size={11} /> {row.available} available</span>
                          <span style={{ color: '#8fb0c6' }}>{row.count} total</span>
                        </div>
                      ))}
                      {!data.vehicleTotals.length && (
                        <p className="muted-mini" style={{ fontSize: 12 }}>No vehicles registered.</p>
                      )}
                    </div>
                  </div>

                  <div style={{ marginTop: 26 }}>
                    <div className="panel-head">
                      <div>
                        <span className="panel-kicker"><ShieldCheck size={12} /> Teams</span>
                        <h2>Rescue team readiness</h2>
                      </div>
                    </div>
                    <div className="team-readiness-grid">
                      {data.teams.map((team) => (
                        <div className={`readiness-card ${team.status === 'Available' ? '' : 'busy'}`} key={team.id}>
                          <strong>{team.name}</strong>
                          <span style={{ color: team.status === 'Available' ? undefined : '#ffca7a' }}>
                            <i style={{ width: 6, height: 6, borderRadius: '50%', background: team.status === 'Available' ? '#4ff0c0' : '#ffca7a' }} />
                            {team.status}
                          </span>
                          <span style={{ color: '#8fb0c6' }}>
                            <Users size={10} /> capacity {formatNumber(team.capacity)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <span className="panel-kicker"><Building2 size={12} /> Logistics</span>
                        <h2>Relief centres</h2>
                        <p>Public depot names and stock volume.</p>
                      </div>
                    </div>
                    <div className="depot-list">
                      {data.centers.map((center) => (
                        <div className="depot-row" key={center.id}>
                          <div>
                            <strong>{center.name}</strong>
                            <span>{center.centerCode} · {center.lines} lines</span>
                          </div>
                          <b>{formatNumber(center.units)}</b>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="panel">
                    <div className="panel-head">
                      <div>
                        <span className="panel-kicker"><Home size={12} /> Shelter</span>
                        <h2>Shelter occupancy</h2>
                        <p>{shelterUse}% of registered capacity is in use.</p>
                      </div>
                    </div>
                    <div className="shelter-bars">
                      {data.shelters.map((shelter) => (
                        <div className="shelter-bar-row" key={shelter.id}>
                          <div>
                            <span style={{ color: '#d6ecf6', fontSize: 11 }}>{shelter.name}</span>
                            <span>{formatNumber(shelter.occupancy)} / {formatNumber(shelter.capacity)}</span>
                          </div>
                          <div className="category-bar-track">
                            <span style={{ width: `${pct(shelter.occupancy, shelter.capacity)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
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

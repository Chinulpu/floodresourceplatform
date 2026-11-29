import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Droplets,
  HeartPulse,
  Home,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import {
  ErrorState,
  PageHeader,
  PageLoader,
  ProgressBar,
  StatCard,
} from '../../components/UI';
import { formatNumber, formatSkills, pct, relativeTime } from '../../utils';

const CATEGORY_META = {
  medical: { label: 'Medical', icon: HeartPulse },
  water: { label: 'Water', icon: Droplets },
  food: { label: 'Food', icon: Package },
  blankets: { label: 'Blankets', icon: Home },
  fuel: { label: 'Fuel', icon: Droplets },
  equipment: { label: 'Equipment', icon: Package },
};

function categoryMeta(category) {
  return CATEGORY_META[category] || { label: category || 'Supplies', icon: Package };
}

function inventoryStatus(resource) {
  const quantity = Number(resource.quantity) || 0;
  const threshold = Number(resource.minThreshold) || 0;
  if (quantity <= threshold * 0.5) return { label: 'Critical stock', tone: 'critical', low: true };
  if (quantity <= threshold) return { label: 'Low stock', tone: 'high', low: true };
  return { label: 'In stock', tone: 'low', low: false };
}

function shelterTone(occupancy, capacity) {
  const percentage = pct(occupancy, capacity);
  if (percentage >= 90) return 'coral';
  if (percentage >= 75) return 'amber';
  return 'teal';
}

export default function Resources() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [teamSaving, setTeamSaving] = useState(false);
  const [shelterSaving, setShelterSaving] = useState(false);
  const [occupancySaving, setOccupancySaving] = useState({});
  const [occupancyValues, setOccupancyValues] = useState({});
  const [teamForm, setTeamForm] = useState({ name: '', capacity: '6', contact: '', baseLat: '', baseLng: '', skills: '' });
  const [shelterForm, setShelterForm] = useState({ name: '', address: '', capacity: '', occupancy: '0', latitude: '', longitude: '', contact: '' });
  const { push } = useToast();

  const load = () => {
    setLoading(true);
    api('/operator/resources')
      .then((response) => {
        setData(response);
        setOccupancyValues(Object.fromEntries(response.shelters.map((shelter) => [shelter.id, String(shelter.occupancy)])));
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const createTeam = async (event) => {
    event.preventDefault();
    setTeamSaving(true);
    try {
      await api('/operator/teams', { method: 'POST', body: teamForm });
      push('Rescue team created and marked available.');
      setTeamForm({ name: '', capacity: '6', contact: '', baseLat: '', baseLng: '', skills: '' });
      load();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setTeamSaving(false);
    }
  };

  const createShelter = async (event) => {
    event.preventDefault();
    setShelterSaving(true);
    try {
      await api('/operator/shelters', { method: 'POST', body: shelterForm });
      push('Shelter added and marked open.');
      setShelterForm({ name: '', address: '', capacity: '', occupancy: '0', latitude: '', longitude: '', contact: '' });
      load();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setShelterSaving(false);
    }
  };

  const updateOccupancy = async (event, shelterId) => {
    event.preventDefault();
    setOccupancySaving((current) => ({ ...current, [shelterId]: true }));
    try {
      await api(`/operator/shelters/${shelterId}`, { method: 'PATCH', body: { occupancy: occupancyValues[shelterId] } });
      push('Shelter occupancy updated.');
      load();
    } catch (err) {
      push(err.message, 'error');
    } finally {
      setOccupancySaving((current) => ({ ...current, [shelterId]: false }));
    }
  };

  const stats = useMemo(() => {
    if (!data) return null;
    const inventoryLines = data.centers.reduce((sum, center) => sum + center.resources.length, 0);
    const totalUnits = data.centers.reduce(
      (sum, center) => sum + center.resources.reduce((lineSum, item) => lineSum + Number(item.quantity || 0), 0),
      0,
    );
    const availableTeams = data.teams.filter((team) => team.status === 'Available').length;
    const vehicles = data.teams.reduce((sum, team) => sum + (team.vehicles?.length || 0), 0);
    const shelterCapacity = data.shelters.reduce((sum, shelter) => sum + Number(shelter.capacity || 0), 0);
    const shelterOccupancy = data.shelters.reduce((sum, shelter) => sum + Number(shelter.occupancy || 0), 0);
    return {
      inventoryLines,
      totalUnits,
      availableTeams,
      vehicles,
      shelterCapacity,
      shelterOccupancy,
      openShelters: data.shelters.filter((shelter) => shelter.status === 'Open').length,
      lowStock: data.lowStock.length,
    };
  }, [data]);

  if (error && !data) {
    return (
      <div className="ops-page">
        <ErrorState message={error} onRetry={load} dark />
      </div>
    );
  }
  if (!data) return <PageLoader label="Loading resources and shelters" />;

  return (
    <div className="ops-page resources-page">
      <PageHeader
        eyebrow={<>Response capacity <span className="inline-sep">/</span> Logistics</>}
        title="Resources & shelters"
        description="Live inventory across relief depots, rescue team readiness and public shelter capacity for the India flood theatre."
        actions={
          <>
            <button className="btn btn-dark-outline" onClick={load} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh logistics
            </button>
          </>
        }
      >
        <div className="header-live-line">
          <span className="live-badge"><span /> LOGISTICS LIVE</span>
          <span>Stock is deducted only when an operator approves a mission</span>
          <span className="header-divider-dot" />
          <span>Updated {relativeTime(new Date())}</span>
        </div>
      </PageHeader>

      <section className="ops-stat-grid">
        <StatCard
          label="Resource centers"
          value={formatNumber(data.centers.length)}
          detail={`${formatNumber(stats.inventoryLines)} inventory lines`}
          icon={Package}
          tone="teal"
        />
        <StatCard
          label="Rescue teams ready"
          value={`${formatNumber(stats.availableTeams)} / ${formatNumber(data.teams.length)}`}
          detail={`${formatNumber(stats.vehicles)} vehicles & boats`}
          icon={ShieldCheck}
          tone="blue"
        />
        <StatCard
          label="Shelter occupancy"
          value={`${pct(stats.shelterOccupancy, stats.shelterCapacity)}%`}
          detail={`${formatNumber(stats.shelterOccupancy)} / ${formatNumber(stats.shelterCapacity)} places`}
          icon={Building2}
          tone="violet"
        />
        <StatCard
          label="Stock alerts"
          value={formatNumber(stats.lowStock)}
          detail={stats.lowStock ? 'Lines at or below threshold' : 'All lines above threshold'}
          icon={AlertTriangle}
          tone={stats.lowStock ? 'coral' : 'mint'}
        />
      </section>

      {data.lowStock.length > 0 && (
        <section className="ops-card low-stock-panel">
          <div className="low-stock-head">
            <span className="low-stock-icon"><AlertTriangle size={18} /></span>
            <div>
              <span className="card-kicker">Inventory attention</span>
              <h2>{data.lowStock.length} stock line{data.lowStock.length === 1 ? '' : 's'} at or below minimum</h2>
            </div>
            <span className="muted-mini">Reorder before the next deployment wave</span>
          </div>
          <div className="low-stock-list">
            {data.lowStock.map((item) => (
              <div key={item.id}>
                <span className={`resource-cat cat-${item.category}`} />
                <div><strong>{item.name}</strong><span>{item.centerName}</span></div>
                <b>{formatNumber(item.quantity)} <small>{item.unit}</small></b>
                <span className="low-stock-min">min {formatNumber(item.minThreshold)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="resources-grid">
        <section className="ops-card resource-centers-card">
          <div className="ops-card-head">
            <div>
              <span className="card-kicker"><Package size={13} /> Relief inventory</span>
              <h2>Resource distribution centers</h2>
            </div>
            <span className="muted-mini">{formatNumber(stats.totalUnits)} total units</span>
          </div>

          <div className="resource-center-grid">
            {data.centers.map((center) => {
              const lowCount = center.resources.filter((item) => Number(item.quantity) <= Number(item.minThreshold)).length;
              return (
                <article className="resource-center-card" key={center.id}>
                  <div className="resource-center-head">
                    <div>
                      <span className="mono-code">{center.centerCode}</span>
                      <h3>{center.name}</h3>
                      <span className="resource-center-address"><MapPin size={13} /> {center.address}</span>
                    </div>
                    <span className={`center-status ${center.status === 'Operational' ? 'is-operational' : ''}`}>
                      <span /> {center.status}
                    </span>
                  </div>

                  <div className="resource-center-meta">
                    <span><Phone size={13} /> {center.contact}</span>
                    {lowCount > 0 ? (
                      <b className="critical-text">{lowCount} low-stock line{lowCount === 1 ? '' : 's'}</b>
                    ) : (
                      <b className="stock-ok"><CheckCircle2 size={13} /> Stock healthy</b>
                    )}
                  </div>

                  <div className="inventory-table">
                    <div className="inventory-head">
                      <span>Item</span><span>Stock</span><span>Minimum</span><span>Status</span>
                    </div>
                    {center.resources.map((resource) => {
                      const meta = categoryMeta(resource.category);
                      const Icon = meta.icon;
                      const status = inventoryStatus(resource);
                      return (
                        <div className={`inventory-line ${status.low ? 'is-low' : ''}`} key={resource.id}>
                          <div className="inventory-item">
                            <span className={`resource-cat cat-${resource.category}`}><Icon size={13} /></span>
                            <div><strong>{resource.name}</strong><span>{meta.label}</span></div>
                          </div>
                          <b>{formatNumber(resource.quantity)} <small>{resource.unit}</small></b>
                          <span className="inventory-min">{formatNumber(resource.minThreshold)}</span>
                          <span className={`inventory-status tone-${status.tone}`}>{status.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <aside className="resources-side">
          <section className="ops-card resource-category-card">
            <div className="ops-card-head">
              <div><span className="card-kicker"><Package size={13} /> Theatre totals</span><h2>Inventory by category</h2></div>
            </div>
            <div className="category-total-list">
              {data.categoryTotals.map((row) => {
                const meta = categoryMeta(row.category);
                const Icon = meta.icon;
                const max = Math.max(1, ...data.categoryTotals.map((item) => Number(item.quantity) || 0));
                return (
                  <div className="category-total-row" key={row.category}>
                    <span className={`resource-cat cat-${row.category}`}><Icon size={14} /></span>
                    <div>
                      <div><strong>{meta.label}</strong><span>{formatNumber(row.lines)} lines</span></div>
                      <div className="category-bar"><span style={{ width: `${((Number(row.quantity) || 0) / max) * 100}%` }} /></div>
                    </div>
                    <b>{formatNumber(row.quantity)}</b>
                    {Number(row.lowStockLines) > 0 && <small className="critical-text">{row.lowStockLines} low</small>}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="ops-card shelter-panel">
            <div className="ops-card-head">
              <div><span className="card-kicker"><Building2 size={13} /> Public safety</span><h2>Shelter capacity</h2></div>
              <span className="muted-mini">{stats.openShelters} open</span>
            </div>
            <div className="shelter-list">
              {data.shelters.length === 0 && <p className="muted-mini">No shelters added yet. Add a shelter below to track capacity.</p>}
              {data.shelters.map((shelter) => (
                <div className="shelter-row" key={shelter.id}>
                  <div className="shelter-row-top">
                    <div>
                      <strong>{shelter.name}</strong>
                      <span><MapPin size={12} /> {shelter.address}</span>
                    </div>
                    <span className={`shelter-status ${shelter.status === 'Open' ? 'is-open' : ''}`}>{shelter.status}</span>
                  </div>
                  <div className="shelter-capacity">
                    <div>
                      <span>{formatNumber(shelter.occupancy)} / {formatNumber(shelter.capacity)} occupied</span>
                      <strong>{pct(shelter.occupancy, shelter.capacity)}%</strong>
                    </div>
                    <ProgressBar
                      value={shelter.occupancy}
                      total={shelter.capacity}
                      tone={shelterTone(shelter.occupancy, shelter.capacity)}
                      showValue={false}
                    />
                  </div>
                  <div className="shelter-meta">
                    <span className="mono-code">{shelter.shelterCode}</span>
                    <a href={`tel:${shelter.contact}`}><Phone size={12} /> {shelter.contact}</a>
                  </div>
                  <form className="shelter-occupancy-form" onSubmit={(event) => updateOccupancy(event, shelter.id)}>
                    <label className="field-label">Update people sheltered
                      <input className="ops-input" type="number" min="0" max={shelter.capacity} required value={occupancyValues[shelter.id] ?? shelter.occupancy} onChange={(event) => setOccupancyValues((current) => ({ ...current, [shelter.id]: event.target.value }))} />
                    </label>
                    <button className="btn btn-dark-outline" type="submit" disabled={occupancySaving[shelter.id]}>{occupancySaving[shelter.id] ? 'Saving…' : 'Update'}</button>
                  </form>
                </div>
              ))}
            </div>
            <form className="team-create-form shelter-create-form" onSubmit={createShelter}>
              <label className="field-label">Shelter name<input className="ops-input" required minLength={2} maxLength={160} value={shelterForm.name} onChange={(event) => setShelterForm((current) => ({ ...current, name: event.target.value }))} placeholder="Enter the shelter name" /></label>
              <label className="field-label">Address<input className="ops-input" required minLength={3} maxLength={300} value={shelterForm.address} onChange={(event) => setShelterForm((current) => ({ ...current, address: event.target.value }))} placeholder="Street, city, district" /></label>
              <label className="field-label">Capacity<input className="ops-input" type="number" min="1" max="1000000" required value={shelterForm.capacity} onChange={(event) => setShelterForm((current) => ({ ...current, capacity: event.target.value }))} /></label>
              <label className="field-label">Currently sheltered<input className="ops-input" type="number" min="0" max={shelterForm.capacity || 1000000} required value={shelterForm.occupancy} onChange={(event) => setShelterForm((current) => ({ ...current, occupancy: event.target.value }))} /></label>
              <label className="field-label">Latitude<input className="ops-input" type="number" step="any" min="-90" max="90" required value={shelterForm.latitude} onChange={(event) => setShelterForm((current) => ({ ...current, latitude: event.target.value }))} placeholder="Enter latitude" /></label>
              <label className="field-label">Longitude<input className="ops-input" type="number" step="any" min="-180" max="180" required value={shelterForm.longitude} onChange={(event) => setShelterForm((current) => ({ ...current, longitude: event.target.value }))} placeholder="Enter longitude" /></label>
              <label className="field-label">Contact number<input className="ops-input" type="tel" maxLength="40" value={shelterForm.contact} onChange={(event) => setShelterForm((current) => ({ ...current, contact: event.target.value }))} placeholder="Optional" /></label>
              <div className="team-create-submit"><button className="btn btn-primary" type="submit" disabled={shelterSaving}>{shelterSaving ? 'Adding…' : 'Add shelter'}</button></div>
            </form>
          </section>
        </aside>
      </div>

      <section className="ops-card team-create-panel">
        <div className="ops-card-head">
          <div>
            <span className="card-kicker"><ShieldCheck size={13} /> Team setup</span>
            <h2>Create a rescue team</h2>
          </div>
          <span className="muted-mini">New teams start as Available</span>
        </div>
        <form className="team-create-form" onSubmit={createTeam}>
          <label className="field-label">Team name<input className="ops-input" required minLength={2} maxLength={120} value={teamForm.name} onChange={(event) => setTeamForm((current) => ({ ...current, name: event.target.value }))} placeholder="Enter the team name" /></label>
          <label className="field-label">People capacity<input className="ops-input" type="number" min="1" max="10000" required value={teamForm.capacity} onChange={(event) => setTeamForm((current) => ({ ...current, capacity: event.target.value }))} /></label>
          <label className="field-label">Contact number<input className="ops-input" type="tel" value={teamForm.contact} onChange={(event) => setTeamForm((current) => ({ ...current, contact: event.target.value }))} placeholder="Optional" /></label>
          <label className="field-label">Skills<input className="ops-input" value={teamForm.skills} onChange={(event) => setTeamForm((current) => ({ ...current, skills: event.target.value }))} placeholder="Boat rescue, first aid" /></label>
          <label className="field-label">Base latitude<input className="ops-input" type="number" step="any" min="-90" max="90" required value={teamForm.baseLat} onChange={(event) => setTeamForm((current) => ({ ...current, baseLat: event.target.value }))} placeholder="Enter latitude" /></label>
          <label className="field-label">Base longitude<input className="ops-input" type="number" step="any" min="-180" max="180" required value={teamForm.baseLng} onChange={(event) => setTeamForm((current) => ({ ...current, baseLng: event.target.value }))} placeholder="Enter longitude" /></label>
          <div className="team-create-submit"><button className="btn btn-primary" type="submit" disabled={teamSaving}>{teamSaving ? 'Creating…' : 'Create team'}</button></div>
        </form>
      </section>

      <section className="ops-card team-fleet-card">
        <div className="ops-card-head">
          <div>
            <span className="card-kicker"><ShieldCheck size={13} /> Deployment capacity</span>
            <h2>Rescue teams & fleet</h2>
          </div>
          <span className="muted-mini">
            {formatNumber(data.teams.length)} teams · {formatNumber(stats.vehicles)} vehicles
          </span>
        </div>

        <div className="team-fleet-grid">
          {data.teams.map((team) => (
            <article className="team-fleet-card-row" key={team.id}>
              <div className="team-fleet-head">
                <span className={`team-avatar ${team.status === 'Available' ? 'is-ready' : ''}`}>
                  <ShieldCheck size={20} />
                </span>
                <div>
                  <span className="mono-code">{team.teamCode}</span>
                  <h3>{team.name}</h3>
                  <span className="team-fleet-skills">{formatSkills(team.skills, 4)}</span>
                </div>
                <span className={`fleet-team-status ${team.status === 'Available' ? 'is-available' : 'is-committed'}`}>
                  <span /> {team.status}
                </span>
              </div>

              <div className="team-fleet-facts">
                <div><span>Capacity</span><strong>{formatNumber(team.capacity)} people</strong></div>
                <div><span>Members</span><strong>{formatNumber(team.members?.length || 0)} crew</strong></div>
                <div><span>Base</span><strong>{Number(team.baseLat).toFixed(3)}, {Number(team.baseLng).toFixed(3)}</strong></div>
                <div><span>Contact</span><strong>{team.contact}</strong></div>
              </div>

              <div className="team-fleet-vehicles">
                {team.vehicles?.length ? team.vehicles.map((vehicle) => (
                  <div className="fleet-vehicle" key={vehicle.id}>
                    <span className="fleet-vehicle-icon"><Truck size={16} /></span>
                    <div><strong>{vehicle.name}</strong><span>{vehicle.type} · {formatNumber(vehicle.capacity)} capacity · {vehicle.vehicleCode}</span></div>
                    <span className={`fleet-vehicle-status ${vehicle.status === 'Available' ? 'is-available' : 'is-committed'}`}>{vehicle.status}</span>
                  </div>
                )) : <div className="fleet-no-vehicle"><Truck size={15} /> No vehicle or boat assigned</div>}
              </div>

              {team.members?.length > 0 && (
                <div className="team-member-strip">
                  <Users size={13} />
                  {team.members.slice(0, 4).map((member) => (
                    <span key={member.id}>{member.name}<small>{member.role}</small></span>
                  ))}
                  {team.members.length > 4 && <span className="more-members">+{team.members.length - 4}</span>}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

    </div>
  );
}

import React, { useMemo, useState } from 'react';
import {
  Building2,
  Droplets,
  Home,
  Package,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Truck,
} from 'lucide-react';
import { api } from '../api';
import { useToast } from '../context/ToastContext';
import { formatNumber } from '../utils';

const CATEGORIES = [
  ['medical', 'Medical kits'],
  ['water', 'Drinking water'],
  ['food', 'Emergency food'],
  ['blankets', 'Thermal blankets'],
  ['fuel', 'Fuel'],
  ['equipment', 'Equipment'],
];

const VEHICLE_TYPES = ['Boat', 'Ambulance', 'Truck', 'Helicopter', 'Other'];
const TEAM_STATUSES = ['Available', 'Assigned', 'On Mission', 'Off Duty'];
const SHELTER_STATUSES = ['Open', 'Full', 'Closed'];

const TAB_META = [
  { key: 'inventory', label: 'Inventory', icon: Package },
  { key: 'fleet', label: 'Boats & vehicles', icon: Truck },
  { key: 'readiness', label: 'Teams & shelters', icon: ShieldCheck },
];

/**
 * Operator CRUD for relief inventory, boats/ambulances, team readiness and
 * shelter occupancy. Every action calls the API and then refreshes the parent
 * page, so the numbers on screen always come from the database.
 */
export default function InventoryManager({ data, onChanged }) {
  const { push } = useToast();
  const [tab, setTab] = useState('inventory');
  const [busy, setBusy] = useState('');
  const [centerFilter, setCenterFilter] = useState('all');

  const firstCenter = data.centers[0]?.id || '';
  const firstTeam = data.teams[0]?.id || '';

  const [newItem, setNewItem] = useState({
    centerId: firstCenter,
    name: '',
    category: 'medical',
    quantity: '100',
    unit: 'units',
    minThreshold: '10',
  });
  const [newVehicle, setNewVehicle] = useState({
    teamId: firstTeam,
    type: 'Boat',
    name: '',
    registration: '',
    capacity: '10',
  });
  const [quantityDrafts, setQuantityDrafts] = useState({});
  const [teamDrafts, setTeamDrafts] = useState({});
  const [shelterDrafts, setShelterDrafts] = useState({});

  const lines = useMemo(
    () =>
      data.centers.flatMap((center) =>
        center.resources.map((resource) => ({
          ...resource,
          centerName: center.name,
        })),
      ),
    [data.centers],
  );

  const visibleLines = centerFilter === 'all' ? lines : lines.filter((line) => line.centerId === centerFilter);

  const run = async (key, action, successMessage) => {
    setBusy(key);
    try {
      await action();
      push(successMessage);
      onChanged();
    } catch (error) {
      push(error.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const addResource = (event) => {
    event.preventDefault();
    if (!newItem.centerId) {
      push('Create a relief centre before adding inventory.', 'error');
      return;
    }
    run(
      'add-resource',
      () =>
        api('/operator/resources', {
          method: 'POST',
          body: {
            centerId: newItem.centerId,
            name: newItem.name,
            category: newItem.category,
            quantity: Number(newItem.quantity),
            unit: newItem.unit,
            minThreshold: Number(newItem.minThreshold),
          },
        }),
      'Inventory line added.',
    ).then(() => setNewItem((current) => ({ ...current, name: '', quantity: '100' })));
  };

  const saveQuantity = (resource) => {
    const draft = quantityDrafts[resource.id];
    const quantity = draft === undefined ? Number(resource.quantity) : Number(draft);
    if (!Number.isFinite(quantity) || quantity < 0) {
      push('Quantity must be a positive number.', 'error');
      return;
    }
    run(
      `qty-${resource.id}`,
      () => api(`/operator/resources/${resource.id}`, { method: 'PATCH', body: { quantity } }),
      `${resource.name} stock updated.`,
    );
  };

  const removeResource = (resource) => {
    if (!window.confirm(`Remove ${resource.name} from ${resource.centerName}?`)) return;
    run(
      `del-${resource.id}`,
      () => api(`/operator/resources/${resource.id}`, { method: 'DELETE' }),
      'Inventory line removed.',
    );
  };

  const addVehicle = (event) => {
    event.preventDefault();
    if (!newVehicle.teamId) {
      push('Create a rescue team before adding a vehicle.', 'error');
      return;
    }
    run(
      'add-vehicle',
      () =>
        api('/operator/vehicles', {
          method: 'POST',
          body: {
            teamId: newVehicle.teamId,
            type: newVehicle.type,
            name: newVehicle.name,
            registration: newVehicle.registration,
            capacity: Number(newVehicle.capacity),
            status: 'Available',
          },
        }),
      'Boat / vehicle added to the fleet.',
    ).then(() => setNewVehicle((current) => ({ ...current, name: '', registration: '' })));
  };

  const updateVehicleStatus = (vehicleId, status) =>
    run(
      `veh-${vehicleId}`,
      () => api(`/operator/vehicles/${vehicleId}`, { method: 'PATCH', body: { status } }),
      `Vehicle marked ${status}.`,
    );

  const removeVehicle = (vehicle) => {
    if (!window.confirm(`Remove ${vehicle.name} from the fleet?`)) return;
    run(
      `del-veh-${vehicle.id}`,
      () => api(`/operator/vehicles/${vehicle.id}`, { method: 'DELETE' }),
      'Vehicle removed from the fleet.',
    );
  };

  const saveTeam = (team) => {
    const draft = teamDrafts[team.id] || {};
    run(
      `team-${team.id}`,
      () =>
        api(`/operator/teams/${team.id}`, {
          method: 'PATCH',
          body: {
            status: draft.status ?? team.status,
            capacity: Number(draft.capacity ?? team.capacity),
          },
        }),
      `${team.name} readiness updated.`,
    );
  };

  const saveShelter = (shelter) => {
    const draft = shelterDrafts[shelter.id] || {};
    run(
      `shelter-${shelter.id}`,
      () =>
        api(`/operator/shelters/${shelter.id}`, {
          method: 'PATCH',
          body: {
            occupancy: Number(draft.occupancy ?? shelter.occupancy),
            status: draft.status ?? shelter.status,
          },
        }),
      `${shelter.name} updated.`,
    );
  };

  return (
    <section className="ops-card manage-panel">
      <div className="ops-card-head">
        <div>
          <span className="card-kicker"><Package size={13} /> Resource management</span>
          <h2>Manage inventory, fleet and readiness</h2>
          <p className="muted-mini">
            Add, edit and remove resources. Changes are persisted to MongoDB immediately.
          </p>
        </div>
        <div className="manage-tabs" role="tablist" aria-label="Resource management sections">
          {TAB_META.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`manage-tab ${tab === key ? 'is-active' : ''}`}
              onClick={() => setTab(key)}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'inventory' && (
        <>
          <form className="manage-add-grid" onSubmit={addResource}>
            <label className="field-label">
              Relief centre
              <select
                className="ops-input"
                value={newItem.centerId}
                onChange={(event) => setNewItem((current) => ({ ...current, centerId: event.target.value }))}
              >
                {data.centers.map((center) => (
                  <option key={center.id} value={center.id}>{center.name}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Item name
              <input
                className="ops-input"
                required
                minLength={2}
                value={newItem.name}
                onChange={(event) => setNewItem((current) => ({ ...current, name: event.target.value }))}
                placeholder="e.g. Rescue ropes"
              />
            </label>
            <label className="field-label">
              Category
              <select
                className="ops-input"
                value={newItem.category}
                onChange={(event) => setNewItem((current) => ({ ...current, category: event.target.value }))}
              >
                {CATEGORIES.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Quantity
              <input
                className="ops-input"
                type="number"
                min="0"
                required
                value={newItem.quantity}
                onChange={(event) => setNewItem((current) => ({ ...current, quantity: event.target.value }))}
              />
            </label>
            <label className="field-label">
              Unit
              <input
                className="ops-input"
                required
                value={newItem.unit}
                onChange={(event) => setNewItem((current) => ({ ...current, unit: event.target.value }))}
                placeholder="kits / packs / litres"
              />
            </label>
            <label className="field-label">
              Min threshold
              <input
                className="ops-input"
                type="number"
                min="0"
                value={newItem.minThreshold}
                onChange={(event) => setNewItem((current) => ({ ...current, minThreshold: event.target.value }))}
              />
            </label>
            <div className="manage-add-action">
              <button className="btn btn-primary" type="submit" disabled={busy === 'add-resource'}>
                <Plus size={15} /> Add line
              </button>
            </div>
          </form>

          <div className="manage-filter-row">
            <span className="muted-mini">{visibleLines.length} inventory lines</span>
            <select className="ops-input" value={centerFilter} onChange={(event) => setCenterFilter(event.target.value)} style={{ maxWidth: 260 }}>
              <option value="all">All relief centres</option>
              {data.centers.map((center) => (
                <option key={center.id} value={center.id}>{center.name}</option>
              ))}
            </select>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="manage-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Centre</th>
                  <th>Category</th>
                  <th>Quantity</th>
                  <th>Min</th>
                  <th>Update</th>
                </tr>
              </thead>
              <tbody>
                {visibleLines.map((resource) => (
                  <tr key={resource.id}>
                    <td><b>{resource.name}</b><br /><span className="muted-mini">{resource.unit}</span></td>
                    <td>{resource.centerName}</td>
                    <td style={{ textTransform: 'capitalize' }}>{resource.category}</td>
                    <td>
                      <input
                        className="ops-input manage-qty"
                        type="number"
                        min="0"
                        value={quantityDrafts[resource.id] ?? resource.quantity}
                        onChange={(event) =>
                          setQuantityDrafts((current) => ({ ...current, [resource.id]: event.target.value }))
                        }
                        aria-label={`Quantity of ${resource.name}`}
                      />
                    </td>
                    <td>{formatNumber(resource.minThreshold)}</td>
                    <td>
                      <div className="manage-row-actions">
                        <button
                          className="btn btn-dark-outline btn-sm"
                          onClick={() => saveQuantity(resource)}
                          disabled={busy === `qty-${resource.id}`}
                        >
                          <Save size={13} /> Save
                        </button>
                        <button
                          className="btn btn-dark-outline btn-sm manage-remove"
                          onClick={() => removeResource(resource)}
                          disabled={busy === `del-${resource.id}`}
                          title="Remove inventory line"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!visibleLines.length && (
                  <tr><td colSpan={6} style={{ color: '#82a2b8' }}>No inventory lines for this centre.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'fleet' && (
        <>
          <form className="manage-add-grid manage-add-grid-fleet" onSubmit={addVehicle}>
            <label className="field-label">
              Assigned team
              <select
                className="ops-input"
                value={newVehicle.teamId}
                onChange={(event) => setNewVehicle((current) => ({ ...current, teamId: event.target.value }))}
              >
                {data.teams.map((team) => (
                  <option key={team.id} value={team.id}>{team.name}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Type
              <select
                className="ops-input"
                value={newVehicle.type}
                onChange={(event) => setNewVehicle((current) => ({ ...current, type: event.target.value }))}
              >
                {VEHICLE_TYPES.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Name
              <input
                className="ops-input"
                required
                minLength={2}
                value={newVehicle.name}
                onChange={(event) => setNewVehicle((current) => ({ ...current, name: event.target.value }))}
                placeholder="e.g. Riverside Rescue Boat 2"
              />
            </label>
            <label className="field-label">
              Registration
              <input
                className="ops-input"
                value={newVehicle.registration}
                onChange={(event) => setNewVehicle((current) => ({ ...current, registration: event.target.value }))}
                placeholder="Optional"
              />
            </label>
            <label className="field-label">
              Capacity
              <input
                className="ops-input"
                type="number"
                min="1"
                required
                value={newVehicle.capacity}
                onChange={(event) => setNewVehicle((current) => ({ ...current, capacity: event.target.value }))}
              />
            </label>
            <div className="manage-add-action">
              <button className="btn btn-primary" type="submit" disabled={busy === 'add-vehicle'}>
                <Plus size={15} /> Add vehicle
              </button>
            </div>
          </form>

          <div className="manage-fleet-grid">
            {data.teams.map((team) => (
              <div className="manage-fleet-card" key={team.id}>
                <div className="manage-fleet-head">
                  <Truck size={16} />
                  <div>
                    <strong>{team.name}</strong>
                    <span className="muted-mini">{team.teamCode} · {team.vehicles?.length || 0} vehicles</span>
                  </div>
                </div>
                {team.vehicles?.length ? (
                  team.vehicles.map((vehicle) => (
                    <div className="manage-vehicle-row" key={vehicle.id}>
                      <div>
                        <strong>{vehicle.name}</strong>
                        <span className="muted-mini">{vehicle.type} · {vehicle.vehicleCode} · cap {formatNumber(vehicle.capacity)}</span>
                      </div>
                      <div className="manage-row-actions">
                        <select
                          className="ops-input manage-status"
                          value={vehicle.status}
                          onChange={(event) => updateVehicleStatus(vehicle.id, event.target.value)}
                          aria-label={`Status of ${vehicle.name}`}
                        >
                          <option value="Available">Available</option>
                          <option value="In Use">In Use</option>
                          <option value="Maintenance">Maintenance</option>
                        </select>
                        <button className="btn btn-dark-outline btn-sm manage-remove" onClick={() => removeVehicle(vehicle)} title="Remove vehicle">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="muted-mini" style={{ padding: '8px 0' }}>No boat or vehicle assigned.</p>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'readiness' && (
        <div className="manage-readiness-grid">
          <div>
            <h3 className="manage-subhead"><ShieldCheck size={14} /> Rescue team readiness</h3>
            <div className="manage-list">
              {data.teams.map((team) => (
                <div className="manage-readiness-row" key={team.id}>
                  <div>
                    <strong>{team.name}</strong>
                    <span className="muted-mini">{team.teamCode} · capacity {formatNumber(team.capacity)}</span>
                  </div>
                  <select
                    className="ops-input manage-status"
                    value={teamDrafts[team.id]?.status ?? team.status}
                    onChange={(event) =>
                      setTeamDrafts((current) => ({
                        ...current,
                        [team.id]: { ...current[team.id], status: event.target.value },
                      }))
                    }
                    aria-label={`Readiness of ${team.name}`}
                  >
                    {TEAM_STATUSES.map((status) => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                  <input
                    className="ops-input manage-qty"
                    type="number"
                    min="1"
                    value={teamDrafts[team.id]?.capacity ?? team.capacity}
                    onChange={(event) =>
                      setTeamDrafts((current) => ({
                        ...current,
                        [team.id]: { ...current[team.id], capacity: event.target.value },
                      }))
                    }
                    aria-label={`Capacity of ${team.name}`}
                  />
                  <button className="btn btn-dark-outline btn-sm" onClick={() => saveTeam(team)} disabled={busy === `team-${team.id}`}>
                    <Save size={13} /> Save
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="manage-subhead"><Home size={14} /> Shelter occupancy</h3>
            <div className="manage-list">
              {data.shelters.map((shelter) => (
                <div className="manage-readiness-row" key={shelter.id}>
                  <div>
                    <strong>{shelter.name}</strong>
                    <span className="muted-mini">{shelter.shelterCode} · capacity {formatNumber(shelter.capacity)}</span>
                  </div>
                  <select
                    className="ops-input manage-status"
                    value={shelterDrafts[shelter.id]?.status ?? shelter.status}
                    onChange={(event) =>
                      setShelterDrafts((current) => ({
                        ...current,
                        [shelter.id]: { ...current[shelter.id], status: event.target.value },
                      }))
                    }
                    aria-label={`Status of ${shelter.name}`}
                  >
                    {SHELTER_STATUSES.map((status) => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                  <input
                    className="ops-input manage-qty"
                    type="number"
                    min="0"
                    value={shelterDrafts[shelter.id]?.occupancy ?? shelter.occupancy}
                    onChange={(event) =>
                      setShelterDrafts((current) => ({
                        ...current,
                        [shelter.id]: { ...current[shelter.id], occupancy: event.target.value },
                      }))
                    }
                    aria-label={`Occupancy of ${shelter.name}`}
                  />
                  <button className="btn btn-dark-outline btn-sm" onClick={() => saveShelter(shelter)} disabled={busy === `shelter-${shelter.id}`}>
                    <Save size={13} /> Save
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

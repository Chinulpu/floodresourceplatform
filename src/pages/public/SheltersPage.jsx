import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  BedDouble,
  Compass,
  LocateFixed,
  MapPin,
  Phone,
  ShieldCheck,
  Tent,
} from 'lucide-react';
import { api } from '../../api';
import { PublicError, PublicLoader, Reveal, SectionHead } from '../../components/OceanBits';
import { MiniLocationMap } from '../../components/MapViews';
import { formatNumber } from '../../utils';

function distanceKm(a, b) {
  const toRad = (value) => (Number(value) * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function capacityTone(pct) {
  if (pct >= 95) return 'is-full';
  if (pct >= 75) return 'is-busy';
  return 'is-open';
}

export default function SheltersPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [position, setPosition] = useState(null);
  const [locating, setLocating] = useState(false);
  const [selected, setSelected] = useState(null);
  const [openOnly, setOpenOnly] = useState(true);

  const load = () => {
    setError('');
    api('/public/shelters')
      .then(setData)
      .catch((err) => setError(err.message));
  };

  useEffect(load, []);

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setPosition({ lat: result.coords.latitude, lng: result.coords.longitude });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const shelters = useMemo(() => {
    const rows = (data?.shelters || []).filter((shelter) => !openOnly || shelter.status === 'Open');
    return rows
      .map((shelter) => ({
        ...shelter,
        distance: position
          ? distanceKm(position, { lat: Number(shelter.latitude), lng: Number(shelter.longitude) })
          : null,
      }))
      .sort((a, b) => {
        if (a.distance != null && b.distance != null) return a.distance - b.distance;
        return a.name.localeCompare(b.name);
      });
  }, [data, openOnly, position]);

  const active = selected || shelters[0] || null;

  return (
    <>
      <section className="page-hero shelter-page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Relief camps</span>
          <h1>Find a shelter near you</h1>
          <p>
            Live occupancy from the relief-camp register. Occupancy is updated by camp coordinators;
            always follow instructions from local authorities on the ground.
          </p>
          <div className="alert-page-stats">
            <span><Tent size={13} /> {shelters.length} camps listed</span>
            <span><BedDouble size={13} /> {formatNumber(shelters.reduce((sum, s) => sum + s.available, 0))} places free</span>
            <span><ShieldCheck size={13} /> Open camps only</span>
          </div>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 36 }}>
        <div className="pub-container">
          <SectionHead
            eyebrow="Camp register"
            title="Shelters, capacity and directions"
            description="Use your location to sort by distance, then open the map pin for directions. Do not travel through moving water to reach a camp."
            actions={
              <div className="shelter-tools">
                <button type="button" className="o-btn o-btn-soft o-btn-sm" onClick={locate} disabled={locating}>
                  <LocateFixed size={14} /> {locating ? 'Locating…' : position ? 'Location set' : 'Use my location'}
                </button>
                <label className="toggle-line">
                  <input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.target.checked)} />
                  <span>Open camps only</span>
                </label>
              </div>
            }
          />

          {error && <PublicError message={error} onRetry={load} />}
          {!data && !error && <PublicLoader label="Loading relief camps…" />}

          {data && (
            <div className="shelter-layout">
              <div className="shelter-list">
                {shelters.map((shelter, index) => (
                  <Reveal key={shelter.id} delay={index * 45}>
                    <button
                      type="button"
                      className={`shelter-row ${active?.id === shelter.id ? 'is-active' : ''}`}
                      onClick={() => setSelected(shelter)}
                    >
                      <span className="shelter-row-icon"><Tent size={17} /></span>
                      <span className="shelter-row-main">
                        <strong>{shelter.name}</strong>
                        <small>
                          <MapPin size={11} /> {shelter.address || 'Address not recorded'}
                          {shelter.distance != null && <> · {shelter.distance.toFixed(1)} km away</>}
                        </small>
                        <span className="capacity-track">
                          <i
                            className={capacityTone(shelter.occupancyPct)}
                            style={{ width: `${Math.max(3, shelter.occupancyPct)}%` }}
                          />
                        </span>
                        <small className="capacity-copy">
                          {formatNumber(shelter.occupancy)} / {formatNumber(shelter.capacity)} places used ·{' '}
                          {formatNumber(shelter.available)} free
                        </small>
                      </span>
                      <span className={`shelter-status ${shelter.status === 'Open' ? 'is-open' : 'is-closed'}`}>
                        {shelter.status}
                      </span>
                    </button>
                  </Reveal>
                ))}
                {!shelters.length && (
                  <div className="public-empty">
                    <Tent size={24} />
                    <strong>No open camps in the register</strong>
                    <span>Try turning off “open camps only”.</span>
                  </div>
                )}
              </div>

              <aside className="panel shelter-detail">
                {active ? (
                  <>
                    <span className="panel-kicker"><Compass size={12} /> Selected camp</span>
                    <h2>{active.name}</h2>
                    <p className="shelter-detail-address"><MapPin size={12} /> {active.address}</p>
                    <div className="shelter-detail-grid">
                      <div><span>Capacity</span><strong>{formatNumber(active.capacity)}</strong></div>
                      <div><span>Occupied</span><strong>{formatNumber(active.occupancy)}</strong></div>
                      <div><span>Free</span><strong>{formatNumber(active.available)}</strong></div>
                      <div><span>Status</span><strong>{active.status}</strong></div>
                    </div>
                    <MiniLocationMap
                      latitude={Number(active.latitude)}
                      longitude={Number(active.longitude)}
                      height={210}
                      label={active.name}
                    />
                    <div className="shelter-detail-actions">
                      <a
                        className="o-btn o-btn-primary o-btn-sm"
                        href={`https://www.openstreetmap.org/directions?from=&to=${active.latitude}%2C${active.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Directions <ArrowUpRight size={14} />
                      </a>
                      {active.contact && (
                        <a className="o-btn o-btn-ghost o-btn-sm" href={`tel:${active.contact}`}>
                          <Phone size={14} /> Call camp
                        </a>
                      )}
                    </div>
                    <p className="shelter-note">
                      <AlertTriangle size={13} /> Occupancy can change within minutes. Call the camp
                      before travelling if the route is flooded.
                    </p>
                  </>
                ) : (
                  <div className="public-empty">
                    <MapPin size={24} />
                    <strong>Select a camp</strong>
                    <span>Pick a camp from the list to see the map and directions.</span>
                  </div>
                )}
              </aside>
            </div>
          )}

          <p className="report-foot" style={{ marginTop: 18 }}>
            <ShieldCheck size={13} /> Demonstration register · camp names, contacts and occupancy are
            seeded DEMO DATA. In a real evacuation follow official announcements.
          </p>

          <div className="shelter-cta">
            <div>
              <h3>Still trapped or unsure where to go?</h3>
              <p>Send an SOS with your location. Operators can direct a boat to you and guide you to the nearest open camp.</p>
            </div>
            <Link to="/#report" className="o-btn o-btn-primary">
              Report an emergency
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

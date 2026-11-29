import React, { useEffect, useMemo, useState } from 'react';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  ScaleControl,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { divIcon } from 'leaflet';
import { TYPE_SHORT, clusterScoreBand, formatNumber } from '../utils';

/* --------------------------------------------------------------------------
   India operating picture
   The command console is framed on the Republic of India; operational
   requests and response assets are loaded from the live service.
   -------------------------------------------------------------------------- */

export const INDIA_BOUNDS = [
  [6.6, 68.1],
  [35.7, 97.4],
];
export const INDIA_CENTER = [22.9, 79.4];
export const INDIA_VIEW = { bounds: INDIA_BOUNDS, options: { padding: [14, 14] } };

const TILES = {
  india: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  light: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  plain: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
};

const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Field-signal palette: oxidised red, monsoon amber, dust olive, river sage.
const SIGNAL = {
  Critical: '#d3644d',
  High: '#d59a4d',
  Medium: '#bda862',
  Low: '#7fa78f',
};
const signalFor = (value) => SIGNAL[value] || SIGNAL.Medium;

function useZoomLevel() {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({
    zoomend: () => setZoom(map.getZoom()),
  });
  return zoom;
}

/** Metres covered by one screen pixel at a given latitude and zoom. */
function metersPerPixel(latitude, zoom) {
  return (156543.03392 * Math.cos((Number(latitude || 0) * Math.PI) / 180)) / 2 ** zoom;
}

function MapAutoResize() {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 140);
    const container = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [map]);
  return null;
}

function CursorTracker({ onMove }) {
  useMapEvents({
    mousemove: (event) => onMove?.([event.latlng.lat, event.latlng.lng]),
    mouseout: () => onMove?.(null),
  });
  return null;
}

function FocusCluster({ cluster }) {
  const map = useMap();
  useEffect(() => {
    if (!cluster) return;
    const lat = Number(cluster.centerLat);
    const lng = Number(cluster.centerLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    // Keep the selected zone clear of the detail panel when it is docked right.
    const dockedPanel = map.getSize().x > 760;
    map.fitBounds(
      [
        [lat - 0.025, lng - 0.025],
        [lat + 0.025, lng + 0.025],
      ],
      {
        paddingTopLeft: [28, 28],
        paddingBottomRight: [dockedPanel ? 376 : 24, 24],
        maxZoom: 11,
      },
    );
  }, [map, cluster?.id]);
  return null;
}

function iconFor(kind, label) {
  return divIcon({
    className: `map-entity-icon map-${kind}`,
    html: `<span>${label}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

const TEAM_ICON = iconFor('team', 'T');
const HUB_ICON = iconFor('hub', 'H');
const SHELTER_ICON = iconFor('shelter', 'S');

// At national scale asset badges would pile up inside the same city, so the
// map shows small graded dots until the operator zooms into a theatre.
function assetDot(color) {
  return divIcon({
    className: 'asset-dot',
    html: `<span style="--dot:${color}"></span>`,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

const ASSET_DOT = {
  team: assetDot('#7fb59b'),
  hub: assetDot('#c9a063'),
  shelter: assetDot('#8aa9ba'),
};
const ASSET_BADGE_ZOOM = 7;

function clusterIcon(count, band, active) {
  return divIcon({
    className: 'cluster-pin',
    html: `<span class="cluster-pin-body${active ? ' is-active' : ''}" style="--pin:${signalFor(band)}"><b>${count}</b></span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function MapLayers({
  requests,
  clusters,
  teams,
  centers,
  shelters,
  missions,
  layers,
  onSelectCluster,
  onSelectRequest,
  onCursorMove,
  selectedClusterId,
  focusCluster,
}) {
  const zoom = useZoomLevel();
  const showRequestDetail = zoom >= 7;

  return (
    <>
      <MapAutoResize />
      <ScaleControl position="bottomright" imperial={false} maxWidth={90} />
      <FocusCluster cluster={focusCluster} />
      {onCursorMove && <CursorTracker onMove={onCursorMove} />}

      {layers.heatmap &&
        requests.map((request) => {
          const meters = metersPerPixel(request.latitude, zoom);
          return (
            <Circle
              key={`heat-${request.id}`}
              center={[request.latitude, request.longitude]}
              radius={Math.max(260 + Number(request.peopleCount || 1) * 26, meters * 7)}
              pathOptions={{
                color: signalFor(request.severity),
                fillColor: signalFor(request.severity),
                fillOpacity: 0.05,
                weight: 0,
                interactive: false,
              }}
            />
          );
        })}

      {layers.missions &&
        missions.map((mission) => {
          const team = teams.find((item) => item.id === mission.teamId);
          const cluster = clusters.find((item) => item.id === mission.clusterId);
          if (!team || !cluster) return null;
          return (
            <Polyline
              key={`mission-line-${mission.id}`}
              positions={[
                [team.baseLat, team.baseLng],
                [cluster.centerLat, cluster.centerLng],
              ]}
              pathOptions={{ color: '#d9b378', weight: 1.4, opacity: 0.6, dashArray: '3 7' }}
            />
          );
        })}

      {layers.clusters &&
        clusters.map((cluster) => {
          const band = cluster.priorityBand || cluster.severityBand || 'Medium';
          const color = signalFor(band);
          const selected = selectedClusterId === cluster.id;
          const meters = metersPerPixel(cluster.centerLat, zoom);
          const radius = Math.max(Number(cluster.radiusKm || 0.4) * 1000, meters * 18);
          return (
            <React.Fragment key={cluster.id}>
              <Circle
                center={[cluster.centerLat, cluster.centerLng]}
                radius={radius}
                pathOptions={{
                  color,
                  fillColor: color,
                  fillOpacity: selected ? 0.16 : 0.07,
                  weight: selected ? 1.6 : 1,
                  opacity: selected ? 0.95 : 0.55,
                  dashArray: selected ? undefined : '2 4',
                }}
                eventHandlers={{ click: () => onSelectCluster?.(cluster) }}
              />
              <Marker
                position={[cluster.centerLat, cluster.centerLng]}
                icon={clusterIcon(cluster.requestCount, band, selected)}
                zIndexOffset={selected ? 600 : 300}
                eventHandlers={{ click: () => onSelectCluster?.(cluster) }}
              >
                <Tooltip direction="top" offset={[0, -16]} opacity={1} className="map-tip">
                  <span className="tip-kicker">Demand zone · {cluster.clusterCode}</span>
                  <strong>{cluster.name}</strong>
                  <span className="tip-line">
                    {cluster.requestCount} requests · {formatNumber(cluster.totalPeople)} people
                  </span>
                  <span className="tip-line">
                    {cluster.criticalCount} critical · priority {Math.round(Number(cluster.score) || 0)}
                  </span>
                </Tooltip>
                {zoom >= 7 && (
                  <Tooltip
                    permanent
                    direction="right"
                    offset={[16, 0]}
                    opacity={1}
                    className="map-zone-label"
                  >
                    <b>{cluster.name}</b>
                    <i>{cluster.requestCount} open</i>
                  </Tooltip>
                )}
              </Marker>
            </React.Fragment>
          );
        })}

      {layers.requests &&
        requests.map((request) => {
          const color = signalFor(request.severity);
          const base = showRequestDetail ? 4 + Math.min(4, Number(request.peopleCount || 1) / 3) : 2.6;
          return (
            <CircleMarker
              key={request.id}
              center={[request.latitude, request.longitude]}
              radius={base}
              pathOptions={{
                color: '#0d1210',
                weight: showRequestDetail ? 1.2 : 0.8,
                fillColor: color,
                fillOpacity: 0.92,
              }}
              eventHandlers={{ click: () => onSelectRequest?.(request) }}
            >
              <Tooltip direction="top" offset={[0, -6]} opacity={1} className="map-tip">
                <span className="tip-kicker">
                  {request.requestCode} · {request.severity}
                </span>
                <strong>{TYPE_SHORT[request.emergencyType] || request.emergencyType}</strong>
                <span className="tip-line">
                  {formatNumber(request.peopleCount)} people · {request.status}
                </span>
                <span className="tip-line">{request.locationLabel}</span>
              </Tooltip>
            </CircleMarker>
          );
        })}

      {layers.teams &&
        teams.map((team) => (
          <Marker
            key={team.id}
            position={[team.baseLat, team.baseLng]}
            icon={zoom >= ASSET_BADGE_ZOOM ? TEAM_ICON : ASSET_DOT.team}
            zIndexOffset={200}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1} className="map-tip">
              <span className="tip-kicker">Rescue team</span>
              <strong>{team.name}</strong>
              <span className="tip-line">
                {team.status} · capacity {team.capacity}
              </span>
              <span className="tip-line">
                {team.vehicleName ? `Vehicle: ${team.vehicleName}` : 'No vehicle assigned'}
              </span>
            </Tooltip>
          </Marker>
        ))}

      {layers.centers &&
        centers.map((center) => (
          <Marker
            key={center.id}
            position={[center.latitude, center.longitude]}
            icon={zoom >= ASSET_BADGE_ZOOM ? HUB_ICON : ASSET_DOT.hub}
            zIndexOffset={150}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1} className="map-tip">
              <span className="tip-kicker">Relief depot</span>
              <strong>{center.name}</strong>
              <span className="tip-line">{center.address}</span>
            </Tooltip>
          </Marker>
        ))}

      {layers.shelters &&
        shelters.map((shelter) => (
          <Marker
            key={shelter.id}
            position={[shelter.latitude, shelter.longitude]}
            icon={zoom >= ASSET_BADGE_ZOOM ? SHELTER_ICON : ASSET_DOT.shelter}
            zIndexOffset={120}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1} className="map-tip">
              <span className="tip-kicker">Public shelter</span>
              <strong>{shelter.name}</strong>
              <span className="tip-line">
                {shelter.occupancy}/{shelter.capacity} occupied · {shelter.status}
              </span>
            </Tooltip>
          </Marker>
        ))}
    </>
  );
}

export function DemandMap({
  requests = [],
  clusters = [],
  teams = [],
  centers = [],
  shelters = [],
  missions = [],
  layers = {
    requests: true,
    clusters: true,
    heatmap: true,
    teams: true,
    centers: true,
    shelters: true,
    missions: true,
  },
  onSelectCluster,
  onSelectRequest,
  onCursorMove,
  selectedClusterId,
  focusCluster,
  selectedSeverity = 'all',
  height = 460,
  className = '',
}) {
  const [tileError, setTileError] = useState(false);
  const filteredRequests = useMemo(
    () =>
      selectedSeverity && selectedSeverity !== 'all'
        ? requests.filter((request) => request.severity === selectedSeverity)
        : requests,
    [requests, selectedSeverity],
  );

  return (
    <div className={`demand-map ${className}`} style={{ height }}>
      <MapContainer
        bounds={INDIA_BOUNDS}
        boundsOptions={{ padding: [12, 12] }}
        minZoom={4}
        maxZoom={14}
        maxBounds={[
          [2, 60],
          [40, 104],
        ]}
        maxBoundsViscosity={0.85}
        scrollWheelZoom
        zoomControl
        style={{ height: '100%', width: '100%' }}
      >
        <MapAutoResize />
        <TileLayer
          attribution={ATTRIBUTION}
          url={TILES.india}
          subdomains="abc"
          maxZoom={19}
          eventHandlers={{ tileerror: () => setTileError(true) }}
        />
        <MapLayers
          requests={filteredRequests}
          clusters={clusters}
          teams={teams}
          centers={centers}
          shelters={shelters}
          missions={missions}
          layers={layers}
          onSelectCluster={onSelectCluster}
          onSelectRequest={onSelectRequest}
          onCursorMove={onCursorMove}
          selectedClusterId={selectedClusterId}
          focusCluster={focusCluster}
        />
      </MapContainer>
      {tileError && (
        <div className="map-tile-error" role="status">
          Map tiles could not be reached. Check your internet connection and reload.
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------
   Landing: national picture
   -------------------------------------------------------------------------- */

export function IndiaOverviewMap({ zones = [], height = 186, className = '' }) {
  const points = zones
    .filter((zone) => Number.isFinite(Number(zone.centerLat)) && Number.isFinite(Number(zone.centerLng)))
    .slice(0, 5);

  return (
    <div className={`india-overview-map ${className}`} style={{ height }}>
      <MapContainer
        bounds={INDIA_BOUNDS}
        boundsOptions={{ padding: [10, 10] }}
        zoomControl={false}
        dragging={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        keyboard={false}
        style={{ height: '100%', width: '100%' }}
      >
        <MapAutoResize />
        <TileLayer attribution={ATTRIBUTION} url={TILES.plain} subdomains="abc" maxZoom={19} />
        {points.map((zone, index) => {
          const band = clusterScoreBand(zone.score);
          return (
            <CircleMarker
              key={zone.id || zone.clusterCode || index}
              center={[Number(zone.centerLat), Number(zone.centerLng)]}
              radius={4}
              pathOptions={{
                color: signalFor(band),
                weight: 1.5,
                fillColor: signalFor(band),
                fillOpacity: 0.9,
              }}
              interactive={false}
            >
              <Tooltip
                permanent
                direction={index % 2 === 0 ? 'right' : 'left'}
                offset={[8, 0]}
                opacity={1}
                className="india-zone-label"
              >
                {zone.name}
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
      <div className="india-overview-caption">
        <span className="india-overview-title">India · flood theatre</span>
        <span className="india-overview-credit">Basemap © OpenStreetMap · CARTO</span>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
   Pickers
   -------------------------------------------------------------------------- */

const pinIcon = divIcon({
  className: 'picker-pin',
  html: '<span><i></i></span>',
  iconSize: [36, 44],
  iconAnchor: [18, 42],
});

function PickerEvents({ onPick }) {
  useMapEvents({
    click(event) {
      onPick?.({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function RecenterMap({ position }) {
  const map = useMap();
  useEffect(() => {
    if (!position) return;
    map.flyTo([position.lat, position.lng], Math.max(map.getZoom(), 14), { duration: 0.8 });
  }, [map, position?.lat, position?.lng]);
  return null;
}

export function LocationPicker({ position, onChange, height = 300, className = '' }) {
  return (
    <div className={`location-picker ${className}`} style={{ height }}>
      <MapContainer
        bounds={INDIA_BOUNDS}
        boundsOptions={{ padding: [12, 12] }}
        minZoom={4}
        maxZoom={17}
        scrollWheelZoom
        style={{ height: '100%', width: '100%' }}
      >
        <MapAutoResize />
        <TileLayer attribution={ATTRIBUTION} url={TILES.light} subdomains="abc" maxZoom={19} />
        <PickerEvents onPick={onChange} />
        {position && <RecenterMap position={position} />}
        {position && (
          <Marker
            position={[position.lat, position.lng]}
            icon={pinIcon}
            draggable
            eventHandlers={{
              dragend(event) {
                const latlng = event.target.getLatLng();
                onChange?.({ lat: latlng.lat, lng: latlng.lng });
              },
            }}
          />
        )}
        {position && (
          <Circle
            center={[position.lat, position.lng]}
            radius={160}
            pathOptions={{ color: '#0d6b60', fillColor: '#0d6b60', fillOpacity: 0.1, weight: 1 }}
          />
        )}
      </MapContainer>
      {!position && (
        <div className="map-picker-empty">
          <span>Tap anywhere on the map to set your rescue location</span>
        </div>
      )}
    </div>
  );
}

export function MiniLocationMap({ latitude, longitude, height = 190, label }) {
  if (latitude == null || longitude == null) return null;
  return (
    <div className="mini-location-map" style={{ height }}>
      <MapContainer
        center={[latitude, longitude]}
        zoom={14}
        zoomControl={false}
        dragging={false}
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
      >
        <MapAutoResize />
        <TileLayer attribution={ATTRIBUTION} url={TILES.light} subdomains="abc" maxZoom={19} />
        <Circle
          center={[latitude, longitude]}
          radius={140}
          pathOptions={{ color: '#0d6b60', fillColor: '#0d6b60', fillOpacity: 0.16, weight: 1.2 }}
        />
        <CircleMarker
          center={[latitude, longitude]}
          radius={5}
          pathOptions={{ color: '#fffdf7', fillColor: '#0d6b60', fillOpacity: 1, weight: 2 }}
        >
          {label && <Tooltip permanent direction="top">{label}</Tooltip>}
        </CircleMarker>
      </MapContainer>
    </div>
  );
}

export function MapKey() {
  return (
    <div className="map-key">
      <div className="map-key-group">
        <span className="map-key-title">Severity</span>
        <span><i className="key-dot tone-critical" />Critical</span>
        <span><i className="key-dot tone-high" />High</span>
        <span><i className="key-dot tone-medium" />Medium</span>
        <span><i className="key-dot tone-low" />Low</span>
      </div>
      <div className="map-key-group">
        <span className="map-key-title">Assets</span>
        <span><i className="key-zone" />Demand zone</span>
        <span><i className="key-team">T</i>Team</span>
        <span><i className="key-hub">H</i>Depot</span>
        <span><i className="key-shelter">S</i>Shelter</span>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  HeartPulse,
  KeyRound,
  Layers,
  LifeBuoy,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Network,
  Phone,
  Radio,
  ShieldCheck,
  Siren,
  Sparkles,
  Tent,
  Truck,
  Users,
  Waves,
} from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { DemandMap } from '../../components/MapViews';
import { PublicError, PublicLoader, PriorityDot, Reveal, severityColor } from '../../components/OceanBits';
import ScrollStory, { CountUp, WordReveal } from '../../components/ScrollStory';
import { formatNumber, nearestAreaName, EMERGENCY_TYPES, clusterScoreBand, relativeTime } from '../../utils';

const DRAFT_KEY = 'floodrescue:report-draft';

const FEATURES = [
  { icon: Activity, title: 'Real-Time Alerts', text: 'Requests stream in live' },
  { icon: Network, title: 'Smart Clustering', text: 'DBSCAN demand zones' },
  { icon: Compass, title: 'Optimized Deployment', text: 'Capacity-aware plans' },
  { icon: ShieldCheck, title: 'Safer Communities', text: 'Coordinated response' },
];

const WHY = [
  {
    icon: MapIcon,
    title: 'Live Mapping',
    text: 'Track rescue requests in real time on an interactive OpenStreetMap picture of the flood theatre.',
  },
  {
    icon: Network,
    title: 'Intelligent Clustering',
    text: 'DBSCAN groups nearby requests using real Haversine distance, exposing high-density emergency zones.',
  },
  {
    icon: Truck,
    title: 'Resource Optimization',
    text: 'Teams, boats, ambulances and medical kits are recommended against capacity, distance and urgency.',
  },
  {
    icon: BellRing,
    title: 'Instant Notifications',
    text: 'Citizens receive live updates as their request is verified, assigned and completed.',
  },
];

const INITIATIVES = [
  {
    region: 'Assam',
    title: 'Brahmaputra Flood Relief',
    label: 'Guwahati · Majuli belt',
    image: '/images/initiative-assam.jpg',
    lat: 26.4,
    lng: 92.6,
    reach: 2.4,
  },
  {
    region: 'Bihar',
    title: 'Kosi Emergency Support',
    label: 'Patna · Kosi belt',
    image: '/images/initiative-bihar.jpg',
    lat: 25.75,
    lng: 86.0,
    reach: 1.6,
  },
  {
    region: 'Kerala',
    title: 'Backwater Rescue Mission',
    label: 'Kochi · Kuttanad',
    image: '/images/initiative-kerala.jpg',
    lat: 9.68,
    lng: 76.36,
    reach: 1.4,
  },
  {
    region: 'West Bengal',
    title: 'Sundarbans Relief Operations',
    label: 'Kolkata · Sundarbans',
    image: '/images/initiative-bengal.jpg',
    lat: 22.2,
    lng: 88.6,
    reach: 1.7,
  },
];

const PLATFORM_FEATURES = [
  {
    icon: Siren,
    title: 'Early-warning feed',
    text: 'Red, amber and clear advisories for every district, each carrying its source and issue time.',
    to: '/alerts',
    cta: 'Read alerts',
  },
  {
    icon: MapIcon,
    title: 'Live rescue map',
    text: 'Requests, clusters, teams, shelters and missions plotted on one OpenStreetMap picture.',
    to: '/live-map',
    cta: 'Open the map',
  },
  {
    icon: Tent,
    title: 'Shelter finder',
    text: 'Capacity and live occupancy side by side, so a camp is never recommended when it is full.',
    to: '/shelters',
    cta: 'Find shelter',
  },
  {
    icon: Activity,
    title: 'Operational analytics',
    text: 'Priority mix, response times and demand trend — counted from the register, never typed in.',
    to: '/analytics',
    cta: 'View analytics',
  },
  {
    icon: LifeBuoy,
    title: 'Request tracking',
    text: 'A request code and PIN follow a report from verification to completion, with no account.',
    to: '/track',
    cta: 'Track a request',
  },
  {
    icon: ShieldCheck,
    title: 'Operator console',
    text: 'Verify, cluster, optimise and approve deployments from one dark command centre.',
    to: '/ops/login',
    cta: 'Operator sign in',
  },
];

const FAQ = [
  {
    q: 'Do I need an account to ask for help?',
    a: 'No. The request form on the home page works without signing up: you send your location, how many people need help and what is happening, and the system returns a request code plus a 6-digit PIN. An account only adds a private history and operator updates in one place.',
  },
  {
    q: 'Is this a real emergency service?',
    a: 'No. FloodRescue is a demonstration platform built as an academic project. Rescue records, alerts, shelters and teams are labelled DEMO DATA and exist to show how coordination would work. In an actual flood, call 112 or the disaster helpline 1078.',
  },
  {
    q: 'How is priority decided?',
    a: 'Each request is scored on severity, the number of people at risk, how long it has waited, distance and recorded vulnerabilities such as children or injured people. The score is explainable line by line, and an operator can override it after verification.',
  },
  {
    q: 'Who actually approves a deployment?',
    a: 'A human operator always does. The optimizer only proposes a team, vehicle and supply plan within real capacity and stock; approval re-checks availability, creates the mission and deducts the inventory.',
  },
  {
    q: 'Where do operators sign in?',
    a: 'The command centre lives at /ops/login and is separate from citizen accounts. Demo credentials are listed in the access section above; real operator accounts are provisioned with npm run operator:create, never by self-registration.',
  },
  {
    q: 'What happens to the details I submit?',
    a: 'They are stored in the project database so operators can act on them, and your phone number is only visible to signed-in operators handling the request. Public pages show aggregate counts, not contact details.',
  },
];

const SEVERITY_WEIGHT = { Critical: 4, High: 3, Medium: 2, Low: 1 };

function inRegion(request, initiative) {
  const dLat = Number(request.latitude) - initiative.lat;
  const dLng = (Number(request.longitude) - initiative.lng) * Math.cos((initiative.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng) <= initiative.reach;
}

export default function Home() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState([]);
  const [overview, setOverview] = useState(null);
  const [mapData, setMapData] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedCluster, setSelectedCluster] = useState(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState('');

  const [form, setForm] = useState({
    citizenName: '',
    contactNumber: '',
    emergencyType: '',
    severity: '',
    peopleCount: '1',
    childrenCount: '0',
    elderlyCount: '0',
    locationLabel: '',
    addressDetails: '',
    latitude: '',
    longitude: '',
    details: '',
  });
  const [errors, setErrors] = useState([]);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);
  const [gpsState, setGpsState] = useState('idle');
  const [restored, setRestored] = useState(false);

  const loadAll = () => {
    setLoadError('');
    Promise.allSettled([
      api('/public/overview'),
      api('/public/map'),
      api('/public/analytics'),
      api('/public/alerts'),
    ]).then(([overviewResult, mapResult, analyticsResult, alertsResult]) => {
        if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value);
        if (mapResult.status === 'fulfilled') setMapData(mapResult.value);
        if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value);
        if (alertsResult.status === 'fulfilled') setAlerts(alertsResult.value.alerts || []);
        if (overviewResult.status === 'rejected' && mapResult.status === 'rejected') {
          setLoadError('Live rescue data is unavailable. Check that the API is running.');
        }
      },
    );
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!user) return;
    setForm((current) => ({
      ...current,
      citizenName: current.citizenName || user.name || '',
      contactNumber: current.contactNumber || user.phone || '',
    }));
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw);
      sessionStorage.removeItem(DRAFT_KEY);
      setForm((current) => ({ ...current, ...draft }));
      setRestored(true);
    } catch {
      /* an unreadable draft is simply ignored */
    }
  }, [user]);

  const requests = mapData?.requests || [];
  const clusters = useMemo(
    () => (mapData?.clusters || []).map((cluster) => ({ ...cluster, priorityBand: clusterScoreBand(cluster.score) })),
    [mapData],
  );
  const teams = mapData?.teams || [];
  const shelters = mapData?.shelters || [];
  const centers = mapData?.centers || [];
  const missions = mapData?.missions || [];

  const stats = analytics?.stats || overview?.stats || {};
  const priorityRows = analytics?.priorityDistribution || [];
  const countFor = (severity) => priorityRows.find((row) => row.severity === severity)?.count ?? 0;
  const resolvedPct = stats.totalRequests
    ? Math.round(((stats.resolvedRequests || 0) / stats.totalRequests) * 100)
    : 0;

  const topRequest = useMemo(() => {
    return [...requests]
      .sort((a, b) => (SEVERITY_WEIGHT[b.severity] || 0) - (SEVERITY_WEIGHT[a.severity] || 0) || b.peopleCount - a.peopleCount)
      .at(0);
  }, [requests]);

  const initiatives = useMemo(
    () =>
      INITIATIVES.map((initiative) => {
        const nearby = requests.filter((request) => inRegion(request, initiative));
        return {
          ...initiative,
          requests: nearby.length,
          people: nearby.reduce((sum, request) => sum + Number(request.peopleCount || 0), 0),
        };
      }),
    [requests],
  );

  const clusterRequests = selectedCluster
    ? requests.filter((request) => request.clusterId === selectedCluster.id)
    : [];

  const update = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    setErrors((current) => current.filter((error) => error !== key));
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsState('unsupported');
      return;
    }
    setGpsState('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setForm((current) => ({
          ...current,
          latitude: String(lat),
          longitude: String(lng),
          locationLabel: nearestAreaName(lat, lng),
        }));
        setErrors((current) => current.filter((error) => !['latitude', 'longitude', 'locationLabel'].includes(error)));
        setGpsState('success');
      },
      () => setGpsState('denied'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  };

  const validate = () => {
    const next = [];
    if (form.citizenName.trim().length < 2) next.push('citizenName');
    if (form.contactNumber.trim().length < 7) next.push('contactNumber');
    if (!form.emergencyType) next.push('emergencyType');
    if (!form.severity) next.push('severity');
    if (!form.peopleCount || Number(form.peopleCount) < 1) next.push('peopleCount');
    if (form.locationLabel.trim().length < 3) next.push('locationLabel');
    const lat = Number(form.latitude);
    const lng = Number(form.longitude);
    if (form.latitude === '' || !Number.isFinite(lat) || lat < -90 || lat > 90) next.push('latitude');
    if (form.longitude === '' || !Number.isFinite(lng) || lng < -180 || lng > 180) next.push('longitude');
    return next;
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    const nextErrors = validate();
    setErrors(nextErrors);
    if (nextErrors.length) {
      setFormError('Please complete the highlighted details before sending the request.');
      const node = document.getElementById('report');
      node?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (user?.kind === 'operator') {
      setFormError('You are signed in as an operator. Sign out of the command centre, or log the request from the operator queue.');
      return;
    }

    setSubmitting(true);
    try {
      const context = [];
      if (Number(form.childrenCount) > 0) context.push(`Children requiring assistance: ${form.childrenCount}.`);
      if (Number(form.elderlyCount) > 0) context.push(`Elderly or injured people: ${form.elderlyCount}.`);
      const details = [form.details.trim(), ...context].filter(Boolean).join(' ');

      const payload = {
        citizenName: form.citizenName.trim(),
        contactNumber: form.contactNumber.trim(),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        locationLabel: form.locationLabel.trim(),
        addressDetails: form.addressDetails.trim() || null,
        peopleCount: Number(form.peopleCount),
        emergencyType: form.emergencyType,
        severity: form.severity,
        details: details || null,
        needsChildren: Number(form.childrenCount) > 0,
        needsElderly: Number(form.elderlyCount) > 0,
        needsPregnant: false,
        needsDisability: false,
      };

      if (user?.kind === 'citizen') {
        const response = await api('/citizen/requests', {
          method: 'POST',
          body: { ...payload, isSos: form.severity === 'Critical' },
        });
        setSubmitted({ ...response.request, guest: false });
      } else {
        // No account required. The response carries a request code and a 6-digit
        // PIN so the report stays private but trackable.
        const response = await api('/public/sos', { method: 'POST', body: payload });
        setSubmitted({ ...response.request, guest: true });
      }
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        /* storage can be unavailable in private mode */
      }
      setRestored(false);
      loadAll();
      setForm((current) => ({
        ...current,
        emergencyType: '',
        severity: '',
        peopleCount: '1',
        childrenCount: '0',
        elderlyCount: '0',
        details: '',
      }));
      loadAll();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const reportAnother = () => {
    setSubmitted(null);
    setErrors([]);
    setFormError('');
    document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // One tap into the command centre with the seeded demo operator, so the
  // project can be demonstrated without typing credentials on stage.
  const enterDemoConsole = async () => {
    setDemoError('');
    setDemoLoading(true);
    try {
      await login('operator', 'ops@floodrescue.gov', 'demo1234');
      navigate('/ops');
    } catch (error) {
      setDemoError(error.message);
      setDemoLoading(false);
    }
  };

  const topAlert = alerts[0];
  const freePlaces = shelters.reduce(
    (sum, shelter) => sum + Math.max(0, Number(shelter.capacity || 0) - Number(shelter.occupancy || 0)),
    0,
  );

  return (
    <>
      <div className={`alert-strip ${topAlert ? `is-${topAlert.level.toLowerCase()}` : 'is-clear'}`}>
        <div className="pub-container alert-strip-inner">
          {topAlert ? (
            <>
              <span className="alert-strip-level">
                <Siren size={13} /> {topAlert.level}
              </span>
              <p>
                <strong>{topAlert.title.replace('DEMO DATA · ', '')}</strong>
                <span>{topAlert.region}</span>
              </p>
              <Link to="/alerts" className="alert-strip-link">
                All alerts <ArrowRight size={13} />
              </Link>
            </>
          ) : (
            <p><span className="alert-strip-level"><ShieldCheck size={13} /> Monitoring</span> No active warnings. Live data from the relief register.</p>
          )}
        </div>
      </div>

      <section className="hero" id="home">
        <div className="hero-photo" aria-hidden="true" />
        <div className="hero-shade" aria-hidden="true" />
        <div className="hero-caustics" aria-hidden="true" />
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="hero-kicker">Flood emergency response · no account needed</span>
            <h1>
              When the water rises, help is <span className="accent">one form away</span>.
            </h1>
            <p className="hero-lede">
              Report an emergency in about 30 seconds. Operators verify it, cluster nearby calls for
              help, and send the closest team, boat and medical kit — while you follow every update.
            </p>
            <div className="hero-ctas">
              <a href="#report" className="o-btn o-btn-primary o-btn-lg">
                <Siren size={17} /> Get help now <ArrowRight size={16} />
              </a>
              <Link to="/safe" className="o-btn o-btn-ghost o-btn-lg">
                <ShieldCheck size={16} /> I&apos;m safe
              </Link>
              <Link to="/shelters" className="o-btn o-btn-ghost o-btn-lg">
                <Tent size={16} /> Find shelter
              </Link>
            </div>
            <div className="hero-meta">
              <span><ShieldCheck size={14} /> No signup to report</span>
              <span><Radio size={14} /> Code + PIN tracking</span>
              <span><Clock size={14} /> {stats.totalRequests ? `${formatNumber(stats.totalRequests)} requests tracked` : 'Connecting to live data…'}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="hero-features">
        <div className="pub-container">
          <div className="hero-feature-strip glass">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div className="hero-feature" key={title}>
                <span className="hero-feature-icon"><Icon size={19} /></span>
                <div>
                  <strong>{title}</strong>
                  <span>{text}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <div className="ticker-group" key={copy}>
              {[
                'Rescue. Restore. Rebuild.',
                'No account needed to report',
                'Code + PIN tracking',
                'Operator-approved deployment',
                'One register, every screen',
                'OpenStreetMap operating picture',
              ].map((item) => (
                <span className="ticker-item" key={item}>
                  <i /> {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section className="statement-section" aria-label="Why FloodRescue exists">
        <div className="pub-container">
          <WordReveal
            eyebrow="A coordination layer for floods"
            text="Knowing the water is rising was never the hard part. Deciding who gets help first is."
            sub="FloodRescue turns scattered cries for help into a ranked, resourced and verifiable plan — and keeps every citizen in the loop while the response unfolds."
          />
        </div>
      </section>

      <section className="help-steps" aria-label="How to get help">
        <div className="pub-container help-steps-inner">
          {[
            { icon: Siren, title: 'Send one form', text: 'Name, phone, location, how many people. 30 seconds, no account.' },
            { icon: ShieldCheck, title: 'Get a code + PIN', text: 'Your request is private and trackable without ever signing up.' },
            { icon: Radio, title: 'Follow the rescue', text: 'Verification, assigned team, ETA and completion — live.' },
          ].map(({ icon: Icon, title, text }, index) => (
            <div className="help-step" key={title}>
              <span className="help-step-num">0{index + 1}</span>
              <span className="help-step-icon"><Icon size={17} /></span>
              <div>
                <strong>{title}</strong>
                <span>{text}</span>
              </div>
            </div>
          ))}
          <Link to="/track" className="help-step-link">
            Track an existing request <ArrowUpRight size={14} />
          </Link>
        </div>
      </section>

      <section className="pub-section report-section" id="report">
        <div className="pub-container">
          <div className="report-grid">
            <Reveal>
              <div className="glass report-card">
                {submitted ? (
                  <div className="report-success">
                    <span className="success-badge"><CheckCircle2 size={30} /></span>
                    <h3>Your rescue request is registered</h3>
                    <p>
                      Operators can now see your location and emergency details. Keep your phone
                      reachable and follow the tracking page for team updates.
                    </p>
                    <div className={`report-code ${submitted.accessPin ? 'report-code-pin' : ''}`}>
                      <span>{submitted.guest ? 'Request ID' : 'Unique request ID'}</span>
                      <strong>{submitted.requestCode}</strong>
                      {submitted.accessPin && (
                        <span className="pin-line">
                          Access PIN <b>{submitted.accessPin}</b>
                        </span>
                      )}
                    </div>
                    {submitted.guest && (
                      <p className="success-hint">
                        Write down the PIN — anyone with the ID and PIN can follow this request. You can
                        create an account later and link it to keep the full history.
                      </p>
                    )}
                    <div className="report-success-actions">
                      <Link
                        to={`/track?code=${encodeURIComponent(submitted.requestCode)}${submitted.accessPin ? `&pin=${submitted.accessPin}` : ''}`}
                        className="o-btn o-btn-primary"
                      >
                        Track my request <ArrowRight size={15} />
                      </Link>
                      <button type="button" className="o-btn o-btn-ghost" onClick={reportAnother}>
                        Submit another request
                      </button>
                    </div>
                    <p className="report-foot" style={{ justifyContent: 'center' }}>
                      <AlertTriangle size={13} /> If there is immediate danger to life, call 112 or 999 now.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="report-card-head">
                      <span className="report-card-icon"><LifeBuoy size={20} /></span>
                      <div>
                        <h2>Report a Rescue Request</h2>
                        <p>Share location and emergency details to get help immediately.</p>
                      </div>
                    </div>

                    {restored && (
                      <div className="o-form-alert" style={{ borderColor: 'rgba(46,232,196,.3)', background: 'rgba(46,232,196,.08)', color: '#9df7df' }}>
                        <CheckCircle2 size={15} />
                        <span>Your saved details have been restored. Review them and send the request.</span>
                      </div>
                    )}
                    {formError && (
                      <div className="o-form-alert">
                        <AlertTriangle size={15} />
                        <span>{formError}</span>
                      </div>
                    )}

                    <form onSubmit={submit} noValidate>
                      <div className="o-grid-2">
                        <label className="o-field">
                          <span className="o-label">Full name</span>
                          <span className="o-input-wrap">
                            <Users size={15} />
                            <input
                              className={`o-input ${errors.includes('citizenName') ? 'o-invalid' : ''}`}
                              value={form.citizenName}
                              onChange={update('citizenName')}
                              placeholder="Your full name"
                              autoComplete="name"
                              required
                            />
                          </span>
                          {errors.includes('citizenName') && <span className="o-error-text">Enter your name.</span>}
                        </label>
                        <label className="o-field">
                          <span className="o-label">Phone number</span>
                          <span className="o-input-wrap">
                            <Phone size={15} />
                            <input
                              className={`o-input ${errors.includes('contactNumber') ? 'o-invalid' : ''}`}
                              value={form.contactNumber}
                              onChange={update('contactNumber')}
                              placeholder="+91…"
                              inputMode="tel"
                              autoComplete="tel"
                              required
                            />
                          </span>
                          {errors.includes('contactNumber') && <span className="o-error-text">Enter a reachable number.</span>}
                        </label>
                      </div>

                      <div className="o-grid-2">
                        <label className="o-field">
                          <span className="o-label">Emergency type</span>
                          <select
                            className={`o-select ${errors.includes('emergencyType') ? 'o-invalid' : ''}`}
                            value={form.emergencyType}
                            onChange={update('emergencyType')}
                            required
                          >
                            <option value="">Select emergency type</option>
                            {EMERGENCY_TYPES.map((type) => (
                              <option key={type} value={type}>{type}</option>
                            ))}
                          </select>
                          {errors.includes('emergencyType') && <span className="o-error-text">Choose the situation.</span>}
                        </label>
                        <label className="o-field">
                          <span className="o-label">Urgency</span>
                          <select
                            className={`o-select ${errors.includes('severity') ? 'o-invalid' : ''}`}
                            value={form.severity}
                            onChange={update('severity')}
                            required
                          >
                            <option value="">Select priority</option>
                            <option value="Critical">Critical · immediate danger</option>
                            <option value="High">High · urgent and worsening</option>
                            <option value="Medium">Medium · needs timely help</option>
                            <option value="Low">Low · stable for now</option>
                          </select>
                          {errors.includes('severity') && <span className="o-error-text">Select a priority.</span>}
                        </label>
                      </div>

                      <div className="o-grid-2">
                        <label className="o-field">
                          <span className="o-label">People trapped</span>
                          <span className="o-input-wrap">
                            <Users size={15} />
                            <input
                              className={`o-input ${errors.includes('peopleCount') ? 'o-invalid' : ''}`}
                              type="number"
                              min="1"
                              max="500"
                              value={form.peopleCount}
                              onChange={update('peopleCount')}
                              required
                            />
                          </span>
                          {errors.includes('peopleCount') && <span className="o-error-text">At least one person.</span>}
                        </label>
                        <div className="o-grid-2">
                          <label className="o-field">
                            <span className="o-label">Children</span>
                            <input className="o-input" type="number" min="0" max="200" value={form.childrenCount} onChange={update('childrenCount')} />
                          </label>
                          <label className="o-field">
                            <span className="o-label">Elderly / injured</span>
                            <input className="o-input" type="number" min="0" max="200" value={form.elderlyCount} onChange={update('elderlyCount')} />
                          </label>
                        </div>
                      </div>

                      <label className="o-field">
                        <span className="o-label">Your location</span>
                        <span className="o-input-wrap">
                          <MapPin size={15} />
                          <input
                            className={`o-input ${errors.includes('locationLabel') ? 'o-invalid' : ''}`}
                            value={form.locationLabel}
                            onChange={update('locationLabel')}
                            placeholder="Area, landmark or village"
                            required
                          />
                        </span>
                        {errors.includes('locationLabel') && <span className="o-error-text">Add a recognisable location.</span>}
                      </label>

                      <div className="location-tools">
                        <button type="button" className="o-btn o-btn-soft o-btn-sm" onClick={useCurrentLocation} disabled={gpsState === 'locating'}>
                          {gpsState === 'locating' ? <Loader2 size={14} className="spin" /> : <LocateFixed size={14} />}
                          {gpsState === 'locating' ? 'Detecting…' : 'Use Current Location'}
                        </button>
                        {gpsState === 'success' && <span className="mini-note ok"><CheckCircle2 size={13} /> GPS captured</span>}
                        {gpsState === 'denied' && <span className="mini-note"><AlertTriangle size={13} /> GPS blocked — enter coordinates</span>}
                        {gpsState === 'unsupported' && <span className="mini-note"><AlertTriangle size={13} /> GPS unsupported — enter coordinates</span>}
                        {gpsState === 'idle' && <span className="mini-note">or enter latitude &amp; longitude below</span>}
                      </div>

                      <div className="o-grid-2">
                        <label className="o-field">
                          <span className="o-label">Latitude</span>
                          <input
                            className={`o-input ${errors.includes('latitude') ? 'o-invalid' : ''}`}
                            value={form.latitude}
                            onChange={update('latitude')}
                            placeholder="e.g. 26.1560"
                            inputMode="decimal"
                            required
                          />
                          {errors.includes('latitude') && <span className="o-error-text">Latitude between -90 and 90.</span>}
                        </label>
                        <label className="o-field">
                          <span className="o-label">Longitude</span>
                          <input
                            className={`o-input ${errors.includes('longitude') ? 'o-invalid' : ''}`}
                            value={form.longitude}
                            onChange={update('longitude')}
                            placeholder="e.g. 91.7350"
                            inputMode="decimal"
                            required
                          />
                          {errors.includes('longitude') && <span className="o-error-text">Longitude between -180 and 180.</span>}
                        </label>
                      </div>

                      <label className="o-field">
                        <span className="o-label">Address or landmark <small>optional</small></span>
                        <input className="o-input" value={form.addressDetails} onChange={update('addressDetails')} placeholder="House, street, floor, roof colour" />
                      </label>

                      <label className="o-field">
                        <span className="o-label">Describe the situation <small>optional</small></span>
                        <textarea
                          className="o-textarea"
                          rows={3}
                          maxLength={1200}
                          value={form.details}
                          onChange={update('details')}
                          placeholder="Water level, injuries, access route, anything that helps rescuers find you…"
                        />
                      </label>

                      <button type="submit" className="o-btn o-btn-primary o-btn-lg o-btn-block report-submit" disabled={submitting}>
                        {submitting ? <Loader2 size={17} className="spin" /> : <ArrowRight size={17} />}
                        {submitting ? 'Sending request…' : 'Send emergency request'}
                      </button>
                      <p className="report-foot">
                        <ShieldCheck size={13} />
                        {user?.kind === 'citizen'
                          ? 'Saved to your account, so the request stays in your history and notifications.'
                          : 'No account needed. You receive a request code and a 6-digit PIN to follow the rescue.'}
                      </p>
                    </form>
                  </>
                )}
              </div>
            </Reveal>

            <Reveal delay={90}>
              <div className="why-panel">
                <div className="globe-visual" aria-hidden="true">
                  <span className="globe-pin"><MapPin size={16} /></span>
                </div>
                <div className="why-panel-head">
                  <span className="why-panel-icon"><Sparkles size={20} /></span>
                  <div>
                    <h2>Why FloodRescue?</h2>
                    <p>Smarter response. Stronger communities.</p>
                  </div>
                </div>
                <div className="why-grid">
                  {WHY.map(({ icon: Icon, title, text }) => (
                    <div className="why-card" key={title}>
                      <span className="why-icon"><Icon size={18} /></span>
                      <h3>{title}</h3>
                      <p>{text}</p>
                    </div>
                  ))}
                </div>
                <div className="hero-meta" style={{ marginTop: 22 }}>
                  <span><Sparkles size={14} /> Explainable priority scoring</span>
                  <span><Layers size={14} /> Human approval required</span>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="pub-section flow-section" id="how-it-works">
        <div className="pub-container">
          <Reveal>
            <span className="pub-eyebrow">The response chain</span>
            <h2 className="pub-title">How help actually reaches you</h2>
            <p className="pub-lede" style={{ maxWidth: 660 }}>
              One report becomes a verified, clustered, resourced mission. Every step below is visible
              in the platform — nothing is dispatched without an operator approving it.
            </p>
          </Reveal>

          <div className="flow-timeline">
            {[
              { icon: Siren, title: 'You report', text: 'One short form. GPS or a landmark, how many people, what is happening.' },
              { icon: ShieldCheck, title: 'An operator verifies', text: 'Details and location are checked, priority is set, duplicates are merged.' },
              { icon: Network, title: 'Nearby calls are clustered', text: 'DBSCAN groups reports within a radius so a whole ward is treated as one zone.' },
              { icon: Truck, title: 'The nearest capable team is proposed', text: 'Boat, vehicle and medical stock are matched to the zone, then approved by a human.' },
              { icon: BellRing, title: 'You follow the rescue', text: 'Status, team name and expected response, with your request code and PIN.' },
            ].map(({ icon: Icon, title, text }, index) => (
              <Reveal key={title} delay={index * 70}>
                <div className="flow-step">
                  <span className="flow-node"><Icon size={17} /></span>
                  <span className="flow-index">Step {index + 1}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-section support-section">
        <div className="pub-container">
          <Reveal>
            <span className="pub-eyebrow">Before you need help</span>
            <h2 className="pub-title">Three things you can do right now</h2>
          </Reveal>
          <div className="support-grid">
            <Reveal delay={40}>
              <Link to="/safe" className="support-card">
                <span className="support-icon"><ShieldCheck size={19} /></span>
                <h3>Tell everyone you are safe</h3>
                <p>Record your status and get a reference code. It takes one minute and needs no account.</p>
                <span className="support-link">Check in <ArrowRight size={14} /></span>
              </Link>
            </Reveal>
            <Reveal delay={90}>
              <Link to="/shelters" className="support-card">
                <span className="support-icon"><Tent size={19} /></span>
                <h3>Find the nearest open camp</h3>
                <p>
                  {shelters.length
                    ? `${shelters.filter((shelter) => shelter.status === 'Open').length} open camps · ${formatNumber(freePlaces)} free places · live occupancy.`
                    : 'Live camp occupancy, capacity and directions.'}
                </p>
                <span className="support-link">Open shelter finder <ArrowRight size={14} /></span>
              </Link>
            </Reveal>
            <Reveal delay={140}>
              <Link to="/prepare" className="support-card">
                <span className="support-icon"><BookOpen size={19} /></span>
                <h3>Know what to do next</h3>
                <p>Before, during and after checklists, a 10-item go bag and the helplines to save offline.</p>
                <span className="support-link">Preparedness guide <ArrowRight size={14} /></span>
              </Link>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="pub-section" id="console">
        <div className="pub-container">
          <ScrollStory />
        </div>
      </section>

      <section className="pub-section" id="platform">
        <div className="pub-container">
          <Reveal>
            <span className="pub-eyebrow">The full toolkit</span>
            <h2 className="pub-title">One platform, every step of the response</h2>
            <p className="pub-lede" style={{ maxWidth: 660 }}>
              Warnings, shelter capacity, safe check-ins, live mapping, analytics and the operator
              console all read from the same register — so no two screens can disagree.
            </p>
          </Reveal>
          <div className="platform-grid">
            {PLATFORM_FEATURES.map(({ icon: Icon, title, text, to, cta }, index) => (
              <Reveal key={title} className="platform-cell" delay={index * 55}>
                <Link to={to} className="platform-card">
                  <span className="platform-card-icon"><Icon size={19} /></span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <span className="platform-card-go">
                    {cta} <ArrowUpRight size={13} />
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-section" id="initiatives">
        <div className="pub-container">
          <div className="initiatives-layout">
            <Reveal className="initiatives-copy">
              <span className="pub-eyebrow">Relief operations</span>
              <h2>Our Relief Initiatives</h2>
              <p>Working together for a safer tomorrow.</p>
              <p style={{ marginTop: 10 }}>
                Live intake from the flood-affected regions currently in the operating picture. Every
                figure below is counted from open rescue requests in the database.
              </p>
              <Link to="/live-map" className="o-btn o-btn-ghost o-btn-sm">
                Learn More <ArrowRight size={14} />
              </Link>
            </Reveal>

            <div className="initiative-grid">
              {initiatives.map((initiative, index) => (
                <Reveal key={initiative.region} delay={index * 70}>
                  <article className="initiative-card">
                    <div className="initiative-media">
                      <img src={initiative.image} alt={`Flood rescue operations in ${initiative.region}`} loading="lazy" />
                      <span className="initiative-tag"><Waves size={10} /> Demo data</span>
                    </div>
                    <div className="initiative-body">
                      <span className="initiative-loc"><MapPin size={11} /> {initiative.region}</span>
                      <h3>{initiative.title}</h3>
                      <p>{initiative.label}</p>
                      <div className="initiative-foot">
                        <div>
                          <b>{formatNumber(initiative.requests)}</b> open requests
                          <br />
                          <span>{formatNumber(initiative.people)} people awaiting help</span>
                        </div>
                        <Link to="/live-map" className="initiative-arrow" aria-label={`View ${initiative.region} on the live map`}>
                          <ArrowRight size={13} />
                        </Link>
                      </div>
                    </div>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="pub-section live-dashboard-section" id="live-dashboard">
        <div className="pub-container">
          <div className="live-layout">
            <Reveal className="live-copy">
              <div>
                <span className="pub-eyebrow">Live picture</span>
                <h2>Live Rescue Dashboard</h2>
                <p>Real-time insights into rescue operations and demand hotspots.</p>
              </div>
              <Link to="/live-map" className="o-btn o-btn-ghost o-btn-sm">
                View Full Dashboard <ArrowRight size={14} />
              </Link>
            </Reveal>

            <div className="live-map-card">
              <span className="live-map-topbar"><Radio size={11} /> Live rescue demand</span>
              {mapData ? (
                <DemandMap
                  className="ocean-map"
                  requests={requests}
                  clusters={clusters}
                  teams={teams}
                  centers={centers}
                  shelters={shelters}
                  missions={missions}
                  layers={{ requests: true, clusters: true, heatmap: true, teams: true, centers: false, shelters: true, missions: true }}
                  onSelectCluster={setSelectedCluster}
                  selectedClusterId={selectedCluster?.id}
                  focusCluster={selectedCluster}
                  height={456}
                />
              ) : (
                <div style={{ padding: 20 }}>
                  {loadError ? <PublicError message={loadError} onRetry={loadAll} /> : <PublicLoader label="Loading rescue map…" />}
                </div>
              )}
              <div className="live-map-overlay">
                <span className="map-legend-row"><i style={{ background: '#ff6f61' }} /> Critical request</span>
                <span className="map-legend-row"><i style={{ background: '#ffb454' }} /> High priority</span>
                <span className="map-legend-row"><i style={{ background: '#4ff0c0' }} /> Low priority</span>
                <span className="map-legend-row"><i style={{ background: '#c68bff' }} /> Rescue team</span>
                <span className="map-legend-row"><i style={{ background: 'transparent', border: '1px solid #7fd6ea' }} /> Request cluster</span>
              </div>
            </div>

            <div className="glass live-stats-card">
              <div className="live-stats-head">
                <h3>Live Statistics</h3>
                <span className="live-chip"><i /> Live</span>
              </div>
              <div className="live-stat-grid">
                <div className="live-stat">
                  <span><Waves size={12} /> Total requests</span>
                  <strong>{stats.totalRequests != null ? formatNumber(stats.totalRequests) : '—'}</strong>
                  <small>{stats.openRequests != null ? `${formatNumber(stats.openRequests)} still open` : 'Live database'}</small>
                </div>
                <div className="live-stat">
                  <span><CheckCircle2 size={12} /> Resolved</span>
                  <strong>{stats.totalRequests ? `${resolvedPct}%` : '—'}</strong>
                  <small>{stats.resolvedRequests != null ? `${formatNumber(stats.resolvedRequests)} requests resolved` : 'Rescue completed'}</small>
                </div>
                <div className="live-stat">
                  <span><ShieldCheck size={12} /> Rescue teams</span>
                  <strong>{stats.totalTeams != null ? formatNumber(stats.totalTeams) : '—'}</strong>
                  <small>{stats.availableTeams != null ? `${formatNumber(stats.availableTeams)} available now` : 'Standing by'}</small>
                </div>
                <div className="live-stat">
                  <span><Clock size={12} /> Avg response</span>
                  <strong>{stats.avgResponseMinutes != null ? `${formatNumber(stats.avgResponseMinutes)} min` : '—'}</strong>
                  <small>{stats.avgResponseMinutes != null ? 'Submission to assignment' : 'Awaiting assignments'}</small>
                </div>
              </div>

              <div className="priority-breakdown">
                {['Critical', 'High', 'Medium', 'Low'].map((severity) => (
                  <div className="priority-row" key={severity}>
                    <span><PriorityDot severity={severity} /> {severity} priority</span>
                    <b>{formatNumber(countFor(severity))}</b>
                  </div>
                ))}
              </div>

              {selectedCluster ? (
                <div className="live-top-request" style={{ borderColor: 'rgba(63,224,245,.3)', background: 'rgba(63,224,245,.06)' }}>
                  <span style={{ color: '#8ef2ff' }}><Network size={12} /> Selected cluster</span>
                  <strong>{selectedCluster.name}</strong>
                  <small>
                    {selectedCluster.requestCount} requests · {formatNumber(selectedCluster.totalPeople)} people ·{' '}
                    {selectedCluster.criticalCount} critical · score {Math.round(selectedCluster.score)}
                  </small>
                  <small>{clusterRequests.length} requests plotted in this zone</small>
                </div>
              ) : topRequest ? (
                <div className="live-top-request">
                  <span><Siren size={12} /> Highest priority request</span>
                  <strong>
                    {topRequest.emergencyType} · {topRequest.locationLabel}
                  </strong>
                  <small>
                    {formatNumber(topRequest.peopleCount)} people · {topRequest.severity} priority ·{' '}
                    {relativeTime(topRequest.createdAt)}
                  </small>
                </div>
              ) : null}

              <Link to="/track" className="o-btn o-btn-soft o-btn-sm" style={{ marginTop: 'auto' }}>
                <LifeBuoy size={14} /> Track a request
              </Link>
            </div>
          </div>
          <p className="report-foot" style={{ marginTop: 14 }}>
            <AlertTriangle size={13} /> All locations are demonstration records generated for this
            academic project. This dashboard is a decision-support view, not a live emergency service.
          </p>
        </div>
      </section>

      <section className="pub-section" id="access">
        <div className="pub-container">
          <Reveal>
            <span className="pub-eyebrow">Two doors, one register</span>
            <h2 className="pub-title">Sign in the way that fits you</h2>
            <p className="pub-lede" style={{ maxWidth: 700 }}>
              Citizens keep a private history of every request. Operators get the command centre.
              Anyone in danger can still send an SOS with no account at all.
            </p>
          </Reveal>

          <div className="access-grid">
            <Reveal delay={40}>
              <article className="access-card">
                <span className="access-icon"><LifeBuoy size={20} /></span>
                <span className="pub-eyebrow">For citizens</span>
                <h3>Your rescue, in one place</h3>
                <p>
                  One account keeps every report, operator message and status change together — with
                  email verification so an address cannot be faked.
                </p>
                <ul className="access-list">
                  <li><CheckCircle2 size={14} /> Track a request by code, or straight from your portal</li>
                  <li><CheckCircle2 size={14} /> Get told the moment a team is assigned</li>
                  <li><CheckCircle2 size={14} /> See the full history of what was reported</li>
                </ul>
                <div className="access-actions">
                  <Link to="/login" className="o-btn o-btn-primary">
                    Citizen sign in <ArrowRight size={15} />
                  </Link>
                  <Link to="/register" className="o-btn o-btn-ghost">Create account</Link>
                </div>
              </article>
            </Reveal>

            <Reveal delay={110}>
              <article className="access-card is-operator">
                <span className="access-icon"><ShieldCheck size={20} /></span>
                <span className="pub-eyebrow">For operators</span>
                <h3>The command centre</h3>
                <p>
                  Verify incoming requests, cluster demand with DBSCAN, rank the zones and approve
                  every deployment before anything moves.
                </p>
                <ul className="access-list">
                  <li><CheckCircle2 size={14} /> Request queue with verification and priority control</li>
                  <li><CheckCircle2 size={14} /> Resource optimizer behind a human approval gate</li>
                  <li><CheckCircle2 size={14} /> Missions, inventory, shelters and analytics</li>
                </ul>
                <div className="access-actions">
                  <Link to="/ops/login" className="o-btn o-btn-primary">
                    Operator sign in <ArrowUpRight size={15} />
                  </Link>
                  <button
                    type="button"
                    className="o-btn o-btn-ghost"
                    onClick={enterDemoConsole}
                    disabled={demoLoading}
                  >
                    {demoLoading ? <Loader2 size={15} className="spin" /> : <KeyRound size={15} />}
                    {demoLoading ? 'Opening…' : 'Open demo console'}
                  </button>
                </div>
                {demoError && (
                  <span className="access-demo" style={{ color: '#ffb4a2' }}>
                    <AlertTriangle size={13} /> {demoError}
                  </span>
                )}
                <span className="access-demo">
                  <KeyRound size={13} /> Demo operator · <code>ops@floodrescue.gov</code> ·
                  <code>demo1234</code>
                </span>
              </article>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="pub-section" id="faq">
        <div className="pub-container">
          <Reveal>
            <span className="pub-eyebrow">Questions</span>
            <h2 className="pub-title">Before you need it</h2>
            <p className="pub-lede" style={{ maxWidth: 620 }}>
              The short answers to what people ask first — including how priority, approval and
              privacy actually work.
            </p>
          </Reveal>
          <div className="faq-list">
            {FAQ.map((item) => (
              <details className="faq-item" key={item.q}>
                <summary>
                  {item.q}
                  <ChevronDown size={17} />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-section" id="community" style={{ paddingTop: 10 }}>
        <div className="pub-container">
          <Reveal>
            <div className="community-band">
              <div className="community-band-bg" aria-hidden="true" />
              <div className="community-inner">
                <div>
                  <h2>Together, We Can Save More Lives.</h2>
                  <p>Help. Support. Build a safer community.</p>
                </div>
                <Link to={user ? '/portal/new' : '/register'} className="o-btn o-btn-primary o-btn-lg">
                  Get Involved <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          </Reveal>
          <div className="analytics-stat-grid" style={{ marginTop: 26 }}>
            {[
              { icon: Users, label: 'People affected', value: stats.peopleAffected, note: 'Across all registered requests' },
              { icon: HeartPulse, label: 'People rescued', value: stats.peopleRescued, note: 'Reported by completed missions' },
              { icon: Network, label: 'Demand clusters', value: stats.clusters, note: 'DBSCAN geospatial zones' },
              { icon: MapPin, label: 'Open shelters', value: stats.openShelters, note: stats.shelterCapacity ? `${formatNumber(stats.shelterOccupancy || 0)} / ${formatNumber(stats.shelterCapacity)} places used` : 'Relief capacity' },
            ].map(({ icon: Icon, label, value, note }) => (
              <div className="analytics-stat" key={label}>
                <span><Icon size={12} /> {label}</span>
                <strong>{value != null ? <CountUp value={value} /> : '—'}</strong>
                <small>{note}</small>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

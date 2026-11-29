import React, { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Accessibility,
  AlertTriangle,
  ArrowLeft,
  Baby,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Copy,
  Droplets,
  HeartPulse,
  Home,
  LifeBuoy,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Phone,
  Plus,
  Send,
  Share2,
  Siren,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { LocationPicker } from '../../components/MapViews';
import { CopyButton } from '../../components/UI';
import { formatNumber, nearestAreaName } from '../../utils';

const TYPES = [
  { value: 'Trapped in a building', icon: Building2, label: 'Trapped in a building', hint: 'Cannot evacuate safely' },
  { value: 'Medical emergency', icon: HeartPulse, label: 'Medical emergency', hint: 'Urgent medical help' },
  { value: 'Flooded house', icon: Home, label: 'Flooded house', hint: 'Home is inundated' },
  { value: 'Elderly or disabled person requiring assistance', icon: Accessibility, label: 'Vulnerable person', hint: 'Elderly or disabled' },
  { value: 'Family stranded', icon: Users, label: 'Family stranded', hint: 'No safe route out' },
  { value: 'Food and water shortage', icon: Droplets, label: 'Food & water shortage', hint: 'Basic supplies needed' },
  { value: 'Other emergency', icon: CircleHelp, label: 'Other emergency', hint: 'Another urgent need' },
];

const SEVERITY_OPTIONS = [
  { value: 'Critical', label: 'Critical', hint: 'Immediate danger to life', tone: 'critical' },
  { value: 'High', label: 'High', hint: 'Urgent, deteriorating', tone: 'high' },
  { value: 'Medium', label: 'Medium', hint: 'Needs timely help', tone: 'medium' },
  { value: 'Low', label: 'Low', hint: 'Stable for now', tone: 'low' },
];

const VULNERABILITIES = [
  { key: 'needsChildren', icon: Baby, label: 'Children', hint: 'Infants or children present' },
  { key: 'needsElderly', icon: UserRound, label: 'Elderly people', hint: 'Older residents needing support' },
  { key: 'needsPregnant', icon: HeartPulse, label: 'Pregnant women', hint: 'Needs priority assistance' },
  { key: 'needsDisability', icon: Accessibility, label: 'People with disabilities', hint: 'Mobility or access needs' },
];

function SummaryLine({ icon: Icon, label, value }) {
  return (
    <div className="summary-line">
      <span><Icon size={15} /> {label}</span>
      <strong>{value || 'Not set'}</strong>
    </div>
  );
}

export default function NewRequest() {
  const { user } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSos = searchParams.get('sos') === '1';
  const fileRef = useRef(null);
  const [form, setForm] = useState({
    citizenName: user?.name || '',
    contactNumber: user?.phone || '',
    latitude: null,
    longitude: null,
    locationLabel: '',
    addressDetails: '',
    peopleCount: 1,
    emergencyType: '',
    severity: '',
    details: '',
    needsChildren: false,
    needsElderly: false,
    needsPregnant: false,
    needsDisability: false,
  });
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState('');
  const [gpsState, setGpsState] = useState('idle');
  const [errors, setErrors] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);

  const position = form.latitude != null ? { lat: form.latitude, lng: form.longitude } : null;
  const selectedType = TYPES.find((type) => type.value === form.emergencyType);
  const selectedSeverity = SEVERITY_OPTIONS.find((severity) => severity.value === form.severity);
  const TypeIcon = selectedType?.icon;

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const setLocation = ({ lat, lng }) => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    setForm((current) => ({
      ...current,
      latitude: roundedLat,
      longitude: roundedLng,
      locationLabel: nearestAreaName(roundedLat, roundedLng),
    }));
    setErrors((current) => current.filter((error) => error !== 'location'));
  };

  const useGps = () => {
    if (!navigator.geolocation) {
      setGpsState('unsupported');
      return;
    }
    setGpsState('locating');
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setLocation({ lat: result.coords.latitude, lng: result.coords.longitude });
        setGpsState('success');
      },
      () => setGpsState('denied'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  };

  const handleImage = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      push('Please choose an image file.', 'error');
      return;
    }
    setImage(file);
    setPreview(URL.createObjectURL(file));
  };

  const removeImage = () => {
    setImage(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const validate = () => {
    const nextErrors = [];
    if (!form.latitude || !form.longitude) nextErrors.push('location');
    if (!form.locationLabel.trim() || form.locationLabel.trim().length < 3) nextErrors.push('location-label');
    if (!form.contactNumber.trim() || form.contactNumber.trim().length < 7) nextErrors.push('contact');
    if (!form.citizenName.trim()) nextErrors.push('name');
    if (!form.emergencyType) nextErrors.push('type');
    if (!form.severity) nextErrors.push('severity');
    if (!form.peopleCount || Number(form.peopleCount) < 1) nextErrors.push('people');
    setErrors(nextErrors);
    if (nextErrors.length) {
      push('Please complete the highlighted emergency details.', 'error');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    }
    return true;
  };

  const submit = async () => {
    if (!validate()) return;
    setSubmitting(true);
    try {
      const body = new FormData();
      Object.entries({
        ...form,
        latitude: String(form.latitude),
        longitude: String(form.longitude),
        peopleCount: String(form.peopleCount),
        isSos: String(isSos),
        needsChildren: String(form.needsChildren),
        needsElderly: String(form.needsElderly),
        needsPregnant: String(form.needsPregnant),
        needsDisability: String(form.needsDisability),
      }).forEach(([key, value]) => body.append(key, value));
      if (image) body.append('image', image);
      const response = await api('/citizen/requests', { method: 'POST', body });
      setSubmitted(response.request);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      push(error.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const shareSos = async () => {
    if (!submitted) return;
    const mapUrl = `https://maps.google.com/?q=${submitted.latitude},${submitted.longitude}`;
    const trackingUrl = new URL(`/portal/requests/${submitted.requestCode}`, window.location.origin).toString();
    const message = [
      'Emergency SOS request sent through FloodGrid.',
      `Request ID: ${submitted.requestCode}`,
      `Location: ${submitted.locationLabel}${submitted.addressDetails ? `, ${submitted.addressDetails}` : ''}`,
      `Map: ${mapUrl}`,
      `Track request: ${trackingUrl}`,
    ].join('\n');

    try {
      if (navigator.share) {
        await navigator.share({ title: 'Emergency SOS details', text: message });
        return;
      }
      if (!navigator.clipboard?.writeText) throw new Error('Sharing is not available on this device.');
      await navigator.clipboard.writeText(message);
      push('SOS details copied. You can paste them into a message.', 'success');
    } catch (error) {
      if (error.name !== 'AbortError') push(error.message || 'Could not share SOS details.', 'error');
    }
  };

  if (submitted) {
    return (
      <div className="citizen-container citizen-page">
        <div className="submission-success">
          <div className="success-rings"><CheckCircle2 size={44} /></div>
          <span className="eyebrow">{isSos ? 'SOS request received' : 'Rescue request received'}</span>
          <h1>Your request is in the response system.</h1>
          <p>
            Operators can now see your location and emergency details. Keep your phone reachable and
            follow the tracking page for team updates.
          </p>
          <div className="success-request-code">
            <span>Unique request ID</span>
            <strong>{submitted.requestCode}</strong>
            <CopyButton value={submitted.requestCode} label="Copy ID" />
          </div>
          <div className="success-next">
            <div><span>1</span><p><strong>Verification</strong>An operator reviews your request.</p></div>
            <ChevronRight size={17} />
            <div><span>2</span><p><strong>Team assignment</strong>A rescue team is allocated.</p></div>
            <ChevronRight size={17} />
            <div><span>3</span><p><strong>Rescue tracking</strong>Follow progress live.</p></div>
          </div>
          <div className="success-actions">
            <Link to={`/portal/requests/${submitted.requestCode}`} className="btn btn-primary btn-lg">Track my rescue <ChevronRight size={17} /></Link>
            {isSos && <button type="button" className="btn btn-secondary btn-lg" onClick={shareSos}><Share2 size={17} /> Share SOS details</button>}
            <Link to="/portal" className="btn btn-secondary btn-lg">Back to portal</Link>
          </div>
          <p className="success-note"><AlertTriangle size={14} /> If you remain in immediate danger, contact your local emergency services.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="citizen-container citizen-page request-form-page">
      <div className="citizen-page-header form-page-header">
        <div>
          <Link to="/portal" className="back-link"><ArrowLeft size={15} /> Citizen portal</Link>
          <h1>{isSos ? 'Emergency SOS rescue request' : 'Request rescue'}</h1>
          <p>Give operators enough information to find you and send the right help. It takes about two minutes.</p>
        </div>
        <span className="secure-form-badge"><Check size={14} /> Secure & confidential</span>
      </div>

      {isSos && (
        <div className="sos-form-banner">
          <span><Siren size={21} /></span>
          <div><strong>SOS priority request</strong><p>This request will be flagged as urgent for the operator queue. Confirm your details below.</p></div>
        </div>
      )}

      {errors.length > 0 && (
        <div className="form-error-summary">
          <AlertTriangle size={18} />
          <div><strong>Some details need attention</strong><p>Check the highlighted fields before sending your request.</p></div>
        </div>
      )}

      <div className="request-form-layout">
        <div className="request-form-main">
          <section className={`form-section ${errors.includes('location') || errors.includes('location-label') ? 'has-error' : ''}`}>
            <div className="form-section-head">
              <span className="form-step">01</span>
              <div><h2>Where are you?</h2><p>Use GPS, tap the map, or enter a location manually.</p></div>
              <MapPin size={20} />
            </div>

            <div className="location-toolbar">
              <button type="button" className="btn btn-secondary" onClick={useGps} disabled={gpsState === 'locating'}>
                {gpsState === 'locating' ? <Loader2 size={16} className="spin" /> : <LocateFixed size={16} />}
                {gpsState === 'locating' ? 'Locating…' : 'Use my GPS location'}
              </button>
              <span>or tap the map to set your location</span>
              {gpsState === 'success' && <span className="gps-success"><Check size={13} /> GPS location captured</span>}
              {gpsState === 'denied' && <span className="gps-error"><AlertTriangle size={13} /> GPS unavailable — select manually</span>}
              {gpsState === 'unsupported' && <span className="gps-error"><AlertTriangle size={13} /> GPS not supported — select manually</span>}
            </div>

            <LocationPicker position={position} onChange={setLocation} height={320} />

            <div className="map-coordinate-row">
              <div><Navigation size={14} /><span>Latitude</span><strong>{form.latitude ?? 'Not selected'}</strong></div>
              <div><Navigation size={14} /><span>Longitude</span><strong>{form.longitude ?? 'Not selected'}</strong></div>
              {position && <span className="location-ready"><Check size={13} /> Location set</span>}
            </div>

            <div className="form-grid-2 form-space-top">
              <div>
                <label className="field-label" htmlFor="location-label">Location name / nearest landmark <b>*</b></label>
                <input
                  id="location-label"
                  className={`text-input ${errors.includes('location-label') ? 'input-error' : ''}`}
                  value={form.locationLabel}
                  onChange={update('locationLabel')}
                  placeholder="Enter your city or nearest landmark"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="address-details">Address or landmark <small>optional</small></label>
                <input
                  id="address-details"
                  className="text-input"
                  value={form.addressDetails}
                  onChange={update('addressDetails')}
                  placeholder="House, road, floor, nearby landmark"
                />
              </div>
            </div>
          </section>

          <section className={`form-section ${errors.includes('type') ? 'has-error' : ''}`}>
            <div className="form-section-head">
              <span className="form-step">02</span>
              <div><h2>What is the emergency?</h2><p>Select the situation that best matches your need.</p></div>
              {TypeIcon && <TypeIcon size={20} />}
            </div>
            <div className="emergency-type-grid">
              {TYPES.map(({ value, icon: Icon, label, hint }) => (
                <button
                  type="button"
                  key={value}
                  className={`emergency-type-card ${form.emergencyType === value ? 'selected' : ''}`}
                  onClick={() => setForm((current) => ({ ...current, emergencyType: value }))}
                >
                  <span className="type-card-icon"><Icon size={20} /></span>
                  <span><strong>{label}</strong><small>{hint}</small></span>
                  <span className="type-check">{form.emergencyType === value ? <Check size={13} /> : null}</span>
                </button>
              ))}
            </div>
          </section>

          <section className={`form-section ${errors.includes('severity') || errors.includes('people') ? 'has-error' : ''}`}>
            <div className="form-section-head">
              <span className="form-step">03</span>
              <div><h2>How urgent is it?</h2><p>Choose the current severity and how many people need rescue.</p></div>
              <AlertTriangle size={20} />
            </div>
            <div className="severity-options">
              {SEVERITY_OPTIONS.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className={`severity-option tone-${option.tone} ${form.severity === option.value ? 'selected' : ''}`}
                  onClick={() => setForm((current) => ({ ...current, severity: option.value }))}
                >
                  <span className="severity-option-dot" />
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </button>
              ))}
            </div>

            <div className="people-row">
              <div>
                <label className="field-label">Number of people requiring rescue <b>*</b></label>
                <p>Include everyone who needs evacuation or assistance.</p>
              </div>
              <div className="people-stepper">
                <button type="button" onClick={() => setForm((current) => ({ ...current, peopleCount: Math.max(1, Number(current.peopleCount) - 1) }))} aria-label="Decrease people">
                  <Minus size={16} />
                </button>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={form.peopleCount}
                  onChange={(event) => setForm((current) => ({ ...current, peopleCount: event.target.value }))}
                />
                <button type="button" onClick={() => setForm((current) => ({ ...current, peopleCount: Math.min(500, Number(current.peopleCount) + 1) }))} aria-label="Increase people">
                  <Plus size={16} />
                </button>
              </div>
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-head">
              <span className="form-step">04</span>
              <div><h2>Who needs extra assistance?</h2><p>Optional, but helps teams bring the right support.</p></div>
              <Users size={20} />
            </div>
            <div className="vulnerability-grid">
              {VULNERABILITIES.map(({ key, icon: Icon, label, hint }) => (
                <button
                  type="button"
                  key={key}
                  className={`vulnerability-card ${form[key] ? 'selected' : ''}`}
                  onClick={() => setForm((current) => ({ ...current, [key]: !current[key] }))}
                >
                  <span className="vuln-icon"><Icon size={19} /></span>
                  <span><strong>{label}</strong><small>{hint}</small></span>
                  <span className="checkbox-visual">{form[key] ? <Check size={12} /> : null}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-head">
              <span className="form-step">05</span>
              <div><h2>Contact & additional details</h2><p>Operators may call this number during the rescue.</p></div>
              <Phone size={20} />
            </div>
            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="citizen-name">Your name <b>*</b></label>
                <input id="citizen-name" className={`text-input ${errors.includes('name') ? 'input-error' : ''}`} value={form.citizenName} onChange={update('citizenName')} />
              </div>
              <div>
                <label className="field-label" htmlFor="contact-number">Contact number <b>*</b></label>
                <input id="contact-number" className={`text-input ${errors.includes('contact') ? 'input-error' : ''}`} value={form.contactNumber} onChange={update('contactNumber')} placeholder="+91…" />
              </div>
            </div>
            <div className="form-space-top">
              <label className="field-label" htmlFor="emergency-details">Emergency details <small>optional</small></label>
              <textarea
                id="emergency-details"
                className="text-area"
                rows={4}
                maxLength={2000}
                value={form.details}
                onChange={update('details')}
                placeholder="Water level, injuries, access route, roof colour, anything that helps rescuers find you…"
              />
              <span className="field-counter">{form.details.length}/2000</span>
            </div>

            <div className="upload-area">
              <div>
                <span className="upload-icon"><Camera size={20} /></span>
                <div><strong>Supporting image <small>optional</small></strong><p>A photo of the location or situation can help the team.</p></div>
              </div>
              {!preview ? (
                <>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>Choose image</button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => handleImage(event.target.files?.[0])} />
                </>
              ) : (
                <div className="image-preview">
                  <img src={preview} alt="Supporting upload preview" />
                  <button type="button" onClick={removeImage}><Trash2 size={14} /> Remove</button>
                </div>
              )}
            </div>
          </section>

          <div className="mobile-submit-card">
            <button className="btn btn-emergency btn-lg btn-full" onClick={submit} disabled={submitting}>
              {submitting ? <Loader2 size={18} className="spin" /> : <Send size={18} />}
              {submitting ? 'Sending…' : isSos ? 'Send SOS rescue request' : 'Send rescue request'}
            </button>
            <p><Check size={13} /> Your request is stored securely and visible to authorized operators.</p>
          </div>
        </div>

        <aside className="request-summary-column">
          <div className="request-summary-card">
            <div className="summary-head">
              <span className="eyebrow">Request summary</span>
              {isSos && <span className="sos-tag">SOS</span>}
              <h2>Confirm before sending</h2>
            </div>
            <div className="summary-body">
              <SummaryLine icon={MapPin} label="Location" value={form.locationLabel} />
              <SummaryLine icon={selectedType?.icon || LifeBuoy} label="Emergency" value={selectedType?.label} />
              <SummaryLine icon={AlertTriangle} label="Severity" value={selectedSeverity?.label} />
              <SummaryLine icon={Users} label="People" value={`${formatNumber(form.peopleCount)} requiring rescue`} />
              <SummaryLine icon={Phone} label="Contact" value={form.contactNumber} />
              <div className="summary-vulnerabilities">
                <span>Assistance needs</span>
                <div>
                  {VULNERABILITIES.filter((item) => form[item.key]).map((item) => <b key={item.key}>{item.label}</b>)}
                  {!VULNERABILITIES.some((item) => form[item.key]) && <small>None selected</small>}
                </div>
              </div>
            </div>
            <button className="btn btn-emergency btn-lg btn-full" onClick={submit} disabled={submitting}>
              {submitting ? <Loader2 size={18} className="spin" /> : <Send size={18} />}
              {submitting ? 'Sending…' : isSos ? 'Send SOS request' : 'Send rescue request'}
            </button>
            <p className="summary-secure"><Check size={13} /> Reviewed by authorized emergency operators only.</p>
          </div>
          <div className="summary-help-card">
            <LifeBuoy size={20} />
            <div><strong>Need help with this form?</strong><p>If you remain in immediate danger, contact your local emergency services.</p></div>
          </div>
        </aside>
      </div>

    </div>
  );
}


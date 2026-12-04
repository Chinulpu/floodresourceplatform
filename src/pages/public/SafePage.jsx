import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Home,
  Loader2,
  MapPin,
  Phone,
  ShieldCheck,
  Siren,
  UserRound,
} from 'lucide-react';
import { api } from '../../api';

const STATUS_OPTIONS = [
  { value: 'safe', label: 'I am safe', note: 'I am on higher ground with food and water.', icon: CheckCircle2 },
  { value: 'evacuating', label: 'I am evacuating', note: 'I am moving to a camp or a safer place.', icon: Home },
  { value: 'need_help', label: 'I need help', note: 'I am trapped, injured or running out of supplies.', icon: Siren },
];

export default function SafePage() {
  const [form, setForm] = useState({ fullName: '', phone: '', locationLabel: '', status: 'safe', note: '' });
  const [coords, setCoords] = useState(null);
  const [gpsState, setGpsState] = useState('idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const locate = () => {
    if (!navigator.geolocation) {
      setGpsState('unsupported');
      return;
    }
    setGpsState('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setGpsState('success');
      },
      () => setGpsState('denied'),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.fullName.trim().length < 2) {
      setError('Enter your name so rescuers can identify you.');
      return;
    }
    setSaving(true);
    try {
      const response = await api('/public/safe-checkin', {
        method: 'POST',
        body: {
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          locationLabel: form.locationLabel.trim() || null,
          status: form.status,
          note: form.note.trim() || null,
        },
      });
      setResult(response);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (result) {
    return (
      <section className="pub-section safe-page">
        <div className="pub-container safe-wrap">
          <div className="panel safe-success">
            <span className="success-badge"><CheckCircle2 size={30} /></span>
            <h1>Safety status recorded</h1>
            <p>{result.message}</p>
            <div className="report-code">
              <span>Safety reference</span>
              <strong>{result.reference}</strong>
            </div>
            <p className="safe-note">
              <ShieldCheck size={13} /> This is a demonstration record. It is not sent to your family or
              to a real control room.
            </p>
            <div className="safe-success-actions">
              <Link to="/#report" className="o-btn o-btn-primary">
                Report an emergency instead
              </Link>
              <button
                type="button"
                className="o-btn o-btn-ghost"
                onClick={() => {
                  setResult(null);
                  setForm({ fullName: '', phone: '', locationLabel: '', status: 'safe', note: '' });
                }}
              >
                Check in someone else
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="page-hero safe-page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Family reassurance</span>
          <h1>Tell everyone you are safe</h1>
          <p>
            One quick check-in while the network is still up. It creates a reference code you can share,
            and shows responders how many people in an area have already reached safety.
          </p>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 30 }}>
        <div className="pub-container safe-layout">
          <div className="panel safe-form-card">
            <h2>Your status</h2>
            {error && (
              <div className="o-form-alert">
                <AlertTriangle size={15} /> <span>{error}</span>
              </div>
            )}
            <form onSubmit={submit}>
              <div className="status-choice">
                {STATUS_OPTIONS.map(({ value, label, note, icon: Icon }) => (
                  <label key={value} className={`status-option ${form.status === value ? 'is-active' : ''}`}>
                    <input
                      type="radio"
                      name="status"
                      value={value}
                      checked={form.status === value}
                      onChange={update('status')}
                    />
                    <Icon size={17} />
                    <span>
                      <strong>{label}</strong>
                      <small>{note}</small>
                    </span>
                  </label>
                ))}
              </div>

              <div className="o-grid-2">
                <label className="o-field">
                  <span className="o-label">Full name</span>
                  <span className="o-input-wrap">
                    <UserRound size={15} />
                    <input className="o-input" value={form.fullName} onChange={update('fullName')} placeholder="Your name" required />
                  </span>
                </label>
                <label className="o-field">
                  <span className="o-label">Phone <small>optional</small></span>
                  <span className="o-input-wrap">
                    <Phone size={15} />
                    <input className="o-input" value={form.phone} onChange={update('phone')} placeholder="+91…" inputMode="tel" />
                  </span>
                </label>
              </div>

              <label className="o-field">
                <span className="o-label">Where are you? <small>area or landmark</small></span>
                <span className="o-input-wrap">
                  <MapPin size={15} />
                  <input className="o-input" value={form.locationLabel} onChange={update('locationLabel')} placeholder="Village, ward or camp name" />
                </span>
              </label>

              <div className="location-tools">
                <button type="button" className="o-btn o-btn-soft o-btn-sm" onClick={locate} disabled={gpsState === 'locating'}>
                  {gpsState === 'locating' ? <Loader2 size={14} className="spin" /> : <MapPin size={14} />}
                  {gpsState === 'locating' ? 'Detecting…' : coords ? 'GPS captured' : 'Add my GPS location'}
                </button>
                {gpsState === 'denied' && <span className="mini-note"><AlertTriangle size={13} /> GPS blocked — the area name is enough</span>}
                {gpsState === 'unsupported' && <span className="mini-note"><AlertTriangle size={13} /> GPS unsupported — the area name is enough</span>}
              </div>

              <label className="o-field">
                <span className="o-label">Note <small>optional</small></span>
                <textarea
                  className="o-textarea"
                  rows={3}
                  maxLength={500}
                  value={form.note}
                  onChange={update('note')}
                  placeholder="Who is with you, medicine needed, route you are taking…"
                />
              </label>

              <button type="submit" className="o-btn o-btn-primary o-btn-lg o-btn-block" disabled={saving}>
                {saving ? <Loader2 size={17} className="spin" /> : <ShieldCheck size={17} />}
                {saving ? 'Recording…' : 'Record my safety status'}
              </button>
            </form>
          </div>

          <aside className="safe-side">
            <div className="panel">
              <h3>When this is not enough</h3>
              <p>
                A safety check-in does not dispatch anyone. If you are trapped, injured, or water is
                still rising, send a rescue request with your location.
              </p>
              <Link to="/#report" className="o-btn o-btn-primary o-btn-sm">
                <Siren size={14} /> Report an emergency
              </Link>
            </div>
            <div className="panel">
              <h3>If the network is failing</h3>
              <ul className="safe-list">
                <li>Send one SMS with your name, village and number of people.</li>
                <li>Keep the phone on power-saving mode; one location share is enough.</li>
                <li>Move to the highest safe floor and signal with a torch or whistle.</li>
              </ul>
              <a href="tel:112" className="o-btn o-btn-ghost o-btn-sm">Call 112</a>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}

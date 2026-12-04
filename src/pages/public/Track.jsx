import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HeartPulse,
  LifeBuoy,
  MapPin,
  Network,
  Search,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { api } from '../../api';
import { PublicError, PublicLoader, StageLabel } from '../../components/OceanBits';
import { formatDateTime, formatNumber, relativeTime } from '../../utils';

const STAGES = ['Pending', 'Verified', 'Assigned', 'In Progress', 'Resolved'];

function stageIndex(stage) {
  const index = STAGES.indexOf(stage);
  return index === -1 ? -1 : index;
}

export default function Track() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [code, setCode] = useState(searchParams.get('code') || '');
  const [pin, setPin] = useState(searchParams.get('pin') || '');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [requiresPin, setRequiresPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const lookup = useCallback(async (value, pinValue) => {
    const trimmed = String(value || '').trim();
    const trimmedPin = String(pinValue || '').trim();
    if (!trimmed) {
      setError('Enter the request ID you received when the request was submitted.');
      return;
    }
    setLoading(true);
    setError('');
    setRequiresPin(false);
    setResult(null);
    setSearched(true);
    try {
      const query = trimmedPin ? `?pin=${encodeURIComponent(trimmedPin)}` : '';
      const response = await api(`/public/track/${encodeURIComponent(trimmed)}${query}`);
      setResult(response);
      setSearchParams(
        { code: response.request.requestCode, ...(trimmedPin ? { pin: trimmedPin } : {}) },
        { replace: true },
      );
    } catch (err) {
      if (err.status === 401 && err.payload?.requiresPin) {
        setRequiresPin(true);
        setError(err.message);
      } else {
        setError(err.status === 404 ? 'No rescue request was found with that ID. Check the ID and try again.' : err.message);
      }
    } finally {
      setLoading(false);
    }
  }, [setSearchParams]);

  useEffect(() => {
    const initial = searchParams.get('code');
    if (initial) lookup(initial, searchParams.get('pin') || '');
    // Only run for the initial query string; subsequent lookups are user driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (event) => {
    event.preventDefault();
    lookup(code, pin);
  };

  const request = result?.request;
  const index = request ? stageIndex(request.stage) : -1;
  const progress = index > 0 ? (index / (STAGES.length - 1)) * 100 : 0;

  return (
    <>
      <section className="page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Citizen tracking</span>
          <h1>Track a Rescue Request</h1>
          <p>
            Enter the unique request ID issued when the request was submitted to see its current
            stage, assigned rescue team and the full status history.
          </p>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 40 }}>
        <div className="pub-container">
          <div className="track-layout">
            <div className="panel track-form">
              <div className="panel-head">
                <div>
                  <span className="panel-kicker"><LifeBuoy size={12} /> Request lookup</span>
                  <h2>Request ID</h2>
                  <p>Format: FR-XXXXXXX, printed when the request was registered.</p>
                </div>
              </div>
              <form onSubmit={submit}>
                <label className="o-field">
                  <span className="o-label">Unique rescue request ID</span>
                  <span className="o-input-wrap">
                    <Search size={16} />
                    <input
                      className="o-input"
                      value={code}
                      onChange={(event) => setCode(event.target.value.toUpperCase())}
                      placeholder="FR-8K2M4QP"
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Unique rescue request ID"
                    />
                  </span>
                </label>
                <label className="o-field">
                  <span className="o-label">
                    Access PIN <small>{requiresPin ? 'required for requests made without an account' : 'only for guest requests'}</small>
                  </span>
                  <span className="o-input-wrap">
                    <ShieldCheck size={16} />
                    <input
                      className="o-input"
                      value={pin}
                      onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit PIN"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      aria-label="Six digit access PIN"
                    />
                  </span>
                </label>
                <button type="submit" className="o-btn o-btn-primary o-btn-block" disabled={loading}>
                  {loading ? 'Searching…' : 'Track Request'} {!loading && <ArrowRight size={16} />}
                </button>
              </form>
              <div className="track-example">
                <strong>Where do I find this?</strong>
                <br />
                The ID appears on the confirmation screen after submitting a request, in the citizen
                portal under “My requests”, and in every notification about the case. Signed-in
                citizens can also open their full request list.
              </div>
              <p className="auth-switch">
                Have an account? <Link to="/portal">Open the citizen portal</Link>
              </p>
              <p className="auth-switch">
                Reported without an account? <Link to="/register">Create one</Link> and link the request with its code and PIN.
              </p>
            </div>

            <div className="panel track-result">
              {loading && <PublicLoader label="Reading request status…" />}

              {!loading && error && (
                <>
                  <PublicError message={error} />
                  <div style={{ marginTop: 18 }}>
                    <p className="muted-mini" style={{ fontSize: 12 }}>
                      If you have lost your request ID, sign in to the citizen portal to see every
                      request associated with your account. For immediate danger call 112 or 999.
                    </p>
                    <Link to="/portal/login" className="o-btn o-btn-ghost o-btn-sm" style={{ marginTop: 12 }}>
                      Sign in to the citizen portal
                    </Link>
                  </div>
                </>
              )}

              {!loading && !error && !result && (
                <div className="public-empty">
                  <Search size={26} style={{ color: '#0a6ea6' }} />
                  <strong style={{ fontSize: 14 }}>Waiting for a request ID</strong>
                  <span>Tracking results appear here with the live status timeline.</span>
                </div>
              )}

              {!loading && result && (
                <>
                  {request.isGuest && (
                    <div className="guest-track-note">
                      <ShieldCheck size={15} />
                      <span>
                        This request was filed without an account. Create an account with the same phone
                        number and link it from <Link to="/portal/my-requests">My requests</Link> to keep the
                        full history.
                      </span>
                    </div>
                  )}

                  <div className="track-summary-head">
                    <div>
                      <span className="track-code">{request.requestCode}</span>
                      <h2>{request.emergencyType}</h2>
                      <p>
                        <MapPin size={12} style={{ verticalAlign: '-1px' }} /> {request.locationLabel} ·{' '}
                        reported {relativeTime(request.createdAt)}
                      </p>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                      <StageLabel stage={request.stage} />
                      {result.demoMode && <span className="demo-note">Demo data</span>}
                    </div>
                  </div>

                  {request.stage !== 'Rejected' ? (
                    <div className="track-stages" style={{ '--stage-progress': `${progress}%` }}>
                      {STAGES.map((stage, stagePosition) => (
                        <div
                          key={stage}
                          className={`track-stage ${stagePosition < index || (stagePosition === index && index === STAGES.length - 1) ? 'done' : ''} ${stagePosition === index ? 'current' : ''}`}
                        >
                          <span className="track-stage-dot">
                            {stagePosition < index ? <CheckCircle2 size={14} /> : stagePosition + 1}
                          </span>
                          <span>{stage}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="o-form-alert" style={{ marginTop: 18 }}>
                      <AlertTriangle size={16} />
                      <span>
                        This request was reviewed and could not be operationalized. If you are still in
                        danger, call 112 or 999 immediately.
                      </span>
                    </div>
                  )}

                  <div className="track-facts">
                    <div className="track-fact">
                      <span><Users size={11} /> People in request</span>
                      <strong>{formatNumber(request.peopleCount)} people</strong>
                    </div>
                    <div className="track-fact">
                      <span><AlertTriangle size={11} /> Reported priority</span>
                      <strong>{request.severity}</strong>
                    </div>
                    <div className="track-fact">
                      <span><MapPin size={11} /> Location</span>
                      <strong>{request.locationLabel}</strong>
                    </div>
                    <div className="track-fact">
                      <span><Clock size={11} /> Waiting since report</span>
                      <strong>
                        {request.waitingMinutes >= 60
                          ? `${Math.floor(request.waitingMinutes / 60)} h ${request.waitingMinutes % 60} min`
                          : `${request.waitingMinutes} min`}
                      </strong>
                    </div>
                    <div className="track-fact">
                      <span><Clock size={11} /> Expected response</span>
                      <strong>{request.expectedResponse || 'Awaiting verification'}</strong>
                    </div>
                    <div className="track-fact">
                      <span><Clock size={11} /> Last update</span>
                      <strong>{formatDateTime(request.updatedAt)}</strong>
                    </div>
                    <div className="track-fact">
                      <span><ShieldCheck size={11} /> Rescue team</span>
                      <strong>{request.teamName || 'Not assigned yet'}</strong>
                    </div>
                    <div className="track-fact">
                      <span><Truck size={11} /> Vehicle / boat</span>
                      <strong>{request.vehicleName || 'Awaiting deployment'}</strong>
                    </div>
                    <div className="track-fact">
                      <span><Network size={11} /> Demand cluster</span>
                      <strong>{request.clusterName || 'Not clustered yet'}</strong>
                    </div>
                    <div className="track-fact">
                      <span><HeartPulse size={11} /> People rescued</span>
                      <strong>{formatNumber(request.peopleRescued)} reported rescued</strong>
                    </div>
                  </div>

                  {result.mission && (
                    <div className="track-fact" style={{ marginTop: 12, borderColor: 'rgba(46,232,196,.28)' }}>
                      <span><Truck size={11} /> Mission status</span>
                      <strong>
                        {result.mission.missionCode} · {result.mission.status}
                        {result.mission.teamName ? ` · ${result.mission.teamName}` : ''}
                      </strong>
                    </div>
                  )}

                  <div className="track-history">
                    <h3>Status history</h3>
                    {result.history?.length ? (
                      <ol className="history-list">
                        {[...result.history].reverse().map((entry) => (
                          <li className="history-item" key={entry.id}>
                            <span className="history-dot" />
                            <div>
                              <strong>{entry.status}</strong>
                              {entry.note && <p>{entry.note}</p>}
                              <span>
                                {formatDateTime(entry.createdAt)} · by {entry.changedByType || 'System'}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="muted-mini" style={{ marginTop: 8 }}>No status changes recorded yet.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

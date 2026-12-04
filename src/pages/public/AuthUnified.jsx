import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api';
import { PublicBrand } from '../../components/PublicSite';

function useNextTarget() {
  const [params] = useSearchParams();
  const next = params.get('next') || '';
  return next.startsWith('/') && !next.startsWith('//') ? next : '';
}

function afterNavigate(next, fallback) {
  const target = next || fallback;
  window.setTimeout(() => {
    const hash = target.split('#')[1];
    if (hash) document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 120);
}

function AuthShell({ children }) {
  return (
    <div className="auth-page">
      <aside className="auth-visual">
        <PublicBrand />
        <div>
          <span className="pub-eyebrow">Emergency management system</span>
          <h1>Flood Rescue Resource Optimization Platform</h1>
          <p>
            Report emergencies, visualize rescue demand and help deploy teams and supplies where they
            are needed most.
          </p>
          <div className="auth-visual-stats">
            <div><strong>DBSCAN</strong><span>Demand clustering</span></div>
            <div><strong>Haversine</strong><span>Distance model</span></div>
            <div><strong>Human-led</strong><span>Deployment approval</span></div>
          </div>
        </div>
        <p className="auth-visual-foot">
          Decision support for flood response · Not a substitute for emergency dispatch · Call 112 in danger
        </p>
      </aside>
      <main className="auth-form-side">
        <div className="auth-card">
          <Link to="/" className="auth-back">
            <ArrowLeft size={14} /> Back to FloodRescue
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const next = useNextTarget();
  const [role, setRole] = useState('citizen');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    const target = user.kind === 'operator' ? '/ops' : next || '/portal';
    navigate(target, { replace: true });
    afterNavigate(next, '/portal');
    // Redirect only when the session becomes available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const fillDemo = (kind) => {
    setRole(kind);
    setEmail(kind === 'operator' ? 'ops@floodrescue.gov' : 'rohan@demo.local');
    setPassword('demo1234');
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const account = await login(role, email, password);
      const fallback = account.kind === 'operator' ? '/ops' : '/portal';
      const target = next || fallback;
      navigate(target, { replace: true });
      afterNavigate(next, fallback);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <span className="pub-eyebrow">Welcome back</span>
      <h2>Sign in to FloodRescue</h2>
      <p className="auth-sub">
        Citizens track rescue requests and receive updates. Operators manage the rescue response.
      </p>

      <div className="auth-tabs" role="tablist" aria-label="Account type">
        <button type="button" role="tab" aria-selected={role === 'citizen'} className={role === 'citizen' ? 'is-active' : ''} onClick={() => setRole('citizen')}>
          Citizen
        </button>
        <button type="button" role="tab" aria-selected={role === 'operator'} className={role === 'operator' ? 'is-active' : ''} onClick={() => setRole('operator')}>
          Operator
        </button>
      </div>

      {error && (
        <div className="o-form-alert">
          <AlertTriangle size={15} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={submit}>
        <label className="o-field">
          <span className="o-label">{role === 'operator' ? 'Operator email' : 'Email address'}</span>
          <span className="o-input-wrap">
            <Mail size={15} />
            <input
              className="o-input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={role === 'operator' ? 'name@floodrescue.gov' : 'you@example.com'}
              autoComplete="email"
              required
            />
          </span>
        </label>

        <label className="o-field">
          <span className="o-label">Password</span>
          <span className="o-input-wrap">
            <Lock size={15} />
            <input
              className="o-input"
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShow((value) => !value)}
              aria-label={show ? 'Hide password' : 'Show password'}
              style={{ position: 'absolute', right: 10, background: 'none', border: 0, color: '#5d7f93', display: 'flex' }}
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </span>
        </label>

        <button type="submit" className="o-btn o-btn-primary o-btn-lg o-btn-block" disabled={loading}>
          {loading ? 'Signing in…' : <>Sign in as {role} <ArrowRight size={16} /></>}
        </button>
      </form>

      {role === 'citizen' ? (
        <p className="auth-switch">
          New here? <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Create a citizen account</Link>
        </p>
      ) : (
        <p className="auth-switch">
          Operator accounts are provisioned by the coordination desk with{' '}
          <code style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }}>npm run operator:create</code>.
        </p>
      )}

      <div className="auth-demo-hint">
        <strong>DEMO ENVIRONMENT</strong>
        <div className="demo-access">
          <button type="button" className="demo-access-row" onClick={() => fillDemo('citizen')}>
            <span>Citizen</span>
            <code>rohan@demo.local</code>
            <b>demo1234</b>
          </button>
          <button type="button" className="demo-access-row" onClick={() => fillDemo('operator')}>
            <span>Operator</span>
            <code>ops@floodrescue.gov</code>
            <b>demo1234</b>
          </button>
        </div>
        <span className="demo-access-note">
          Tap a row to fill the form. Operators can also sign in at{' '}
          <Link to="/ops/login">/ops/login</Link>. Real accounts come from{' '}
          <code>npm run demo:seed</code> and{' '}
          <code>npm run operator:create</code>; every demonstration record is labelled DEMO DATA.
        </span>
      </div>

      <p className="auth-switch"><AlertTriangle size={13} style={{ verticalAlign: '-2px' }} /> If there is immediate danger to life, call 112 or 999 now.</p>
    </AuthShell>
  );
}

const OTP_LENGTH = 6;

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const next = useNextTarget();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [cells, setCells] = useState(() => Array(OTP_LENGTH).fill(''));
  const [showOtp, setShowOtp] = useState(false);
  const [demoCode, setDemoCode] = useState('');
  const [codeNote, setCodeNote] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [loading, setLoading] = useState(false);
  const digitRefs = useRef([]);

  const otp = cells.join('');

  useEffect(() => {
    if (!user) return;
    const target = user.kind === 'operator' ? '/ops' : next || '/portal';
    navigate(target, { replace: true });
    afterNavigate(next, '/portal');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const focusDigit = (index) => {
    const node = digitRefs.current[Math.max(0, Math.min(OTP_LENGTH - 1, index))];
    if (!node) return;
    node.focus();
    node.select();
  };

  const fillCode = (raw) => {
    const digits = String(raw || '').replace(/\D/g, '').slice(0, OTP_LENGTH).split('');
    setCells(Array.from({ length: OTP_LENGTH }, (_, index) => digits[index] || ''));
    focusDigit(digits.length >= OTP_LENGTH ? OTP_LENGTH - 1 : digits.length);
  };

  // Esc closes the code box; the page behind it stops scrolling while it is open.
  useEffect(() => {
    if (!showOtp) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setShowOtp(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => focusDigit(0), 80);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOtp]);

  // Every registration attempt asks the server for a code and opens the
  // verification box on top of the page, instead of an inline field.
  const requestCode = async ({ keepOpen = false } = {}) => {
    if (keepOpen) setModalError('');
    setCodeNote('');
    setDemoCode('');
    setSendingCode(true);
    try {
      const response = await api('/auth/otp/request', {
        method: 'POST',
        body: { email: form.email.trim() },
      });
      if (response.delivered) {
        setCodeNote(response.message || 'Verification code sent. Check the inbox and the spam folder.');
        fillCode('');
      } else {
        // No SMTP on this server: the code comes back so registration still works.
        setDemoCode(response.code || '');
        fillCode(response.code || '');
      }
      setShowOtp(true);
      return true;
    } catch (err) {
      if (keepOpen) setModalError(err.message);
      else setError(err.message);
      return false;
    } finally {
      setSendingCode(false);
    }
  };

  const startVerification = async (event) => {
    event.preventDefault();
    setError('');
    setModalError('');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) {
      setError('Enter a valid email address first.');
      return;
    }
    if (form.password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    await requestCode();
  };

  const verifyAndCreate = async () => {
    setModalError('');
    if (!/^\d{6}$/.test(otp)) {
      setModalError('Enter the 6-digit code from the email.');
      return;
    }
    setLoading(true);
    try {
      await register({ ...form, otp });
      const target = next || '/portal';
      navigate(target, { replace: true });
      afterNavigate(next, '/portal');
    } catch (err) {
      setModalError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDigit = (index, raw) => {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) {
      setCells((current) => {
        const nextCells = [...current];
        nextCells[index] = '';
        return nextCells;
      });
      return;
    }
    if (digits.length > 1) {
      fillCode(`${cells.slice(0, index).join('')}${digits}`);
      return;
    }
    setCells((current) => {
      const nextCells = [...current];
      nextCells[index] = digits;
      return nextCells;
    });
    if (index < OTP_LENGTH - 1) focusDigit(index + 1);
  };

  const handleDigitKey = (index, event) => {
    if (event.key === 'Backspace' && !cells[index] && index > 0) {
      event.preventDefault();
      setCells((current) => {
        const nextCells = [...current];
        nextCells[index - 1] = '';
        return nextCells;
      });
      focusDigit(index - 1);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusDigit(index - 1);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusDigit(index + 1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      verifyAndCreate();
    }
  };

  return (
    <AuthShell>
      <span className="pub-eyebrow">Citizen registration</span>
      <h2>Create your account</h2>
      <p className="auth-sub">
        One account to report an emergency, track every rescue request and receive operator updates.
      </p>

      {error && (
        <div className="o-form-alert">
          <AlertTriangle size={15} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={startVerification}>
        <label className="o-field">
          <span className="o-label">Full name</span>
          <span className="o-input-wrap">
            <UserRound size={15} />
            <input className="o-input" value={form.fullName} onChange={update('fullName')} placeholder="Your full name" autoComplete="name" required minLength={2} />
          </span>
        </label>

        <label className="o-field">
          <span className="o-label">Email address</span>
          <span className="o-input-wrap">
            <Mail size={15} />
            <input className="o-input" type="email" value={form.email} onChange={update('email')} placeholder="you@example.com" autoComplete="email" required />
          </span>
        </label>

        <label className="o-field">
          <span className="o-label">Phone number</span>
          <span className="o-input-wrap">
            <Phone size={15} />
            <input className="o-input" value={form.phone} onChange={update('phone')} placeholder="+91…" autoComplete="tel" required minLength={7} />
          </span>
        </label>

        <label className="o-field">
          <span className="o-label">Password</span>
          <span className="o-input-wrap">
            <Lock size={15} />
            <input
              className="o-input"
              type="password"
              value={form.password}
              onChange={update('password')}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              required
              minLength={8}
            />
          </span>
        </label>

        <p className="otp-hint">
          <Mail size={13} />
          <span>
            A 6-digit code is emailed to this address. It opens in a verification box, and the same
            code is accepted while it is still valid.
          </span>
        </p>

        <button type="submit" className="o-btn o-btn-primary o-btn-lg o-btn-block" disabled={loading || sendingCode}>
          {sendingCode ? 'Sending code…' : 'Create citizen account'} {!sendingCode && <ArrowRight size={16} />}
        </button>
      </form>

      <p className="auth-switch">
        Already registered? <Link to={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Sign in</Link>
      </p>
      <p className="auth-switch">
        <ShieldCheck size={13} style={{ verticalAlign: '-2px' }} /> Reporting an emergency? You do
        not need an account — use the SOS form on the home page.
      </p>
      <p className="auth-switch">
        <ShieldCheck size={13} style={{ verticalAlign: '-2px' }} /> Registration is not a rescue request.
        <CheckCircle2 size={13} style={{ verticalAlign: '-2px', marginLeft: 4 }} /> Submit the emergency form on the home page when you need help.
      </p>

      {showOtp && (
        <div
          className="otp-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowOtp(false);
          }}
        >
          <div className="otp-modal" role="dialog" aria-modal="true" aria-labelledby="otp-title">
            <div className="otp-modal-head">
              <span className="otp-modal-icon"><ShieldCheck size={18} /></span>
              <div>
                <h3 id="otp-title">Verify your email</h3>
                <p className="otp-modal-sub">
                  Enter the 6-digit code sent to <b>{form.email.trim()}</b>. If it is not there yet,
                  check the spam folder.
                </p>
              </div>
            </div>

            <div className="otp-digits">
              {cells.map((digit, index) => (
                <input
                  key={index}
                  ref={(node) => { digitRefs.current[index] = node; }}
                  className="otp-digit"
                  value={digit}
                  onChange={(event) => handleDigit(index, event.target.value)}
                  onKeyDown={(event) => handleDigitKey(index, event)}
                  onFocus={(event) => event.target.select()}
                  inputMode="numeric"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
                  maxLength={OTP_LENGTH}
                />
              ))}
            </div>

            {codeNote && !demoCode && (
              <span className="otp-sent">
                <Mail size={13} /> {codeNote}
              </span>
            )}

            {demoCode && (
              <span className="otp-demo">
                <ShieldCheck size={13} />
                <span>
                  Code <b>{demoCode}</b> is filled in for you. Email delivery is not configured on this
                  server — add <code>SMTP_USER</code> and <code>SMTP_PASS</code> to <code>.env</code> to
                  send codes to the inbox.
                </span>
              </span>
            )}

            {modalError && (
              <div className="o-form-alert" style={{ marginTop: 12 }}>
                <AlertTriangle size={15} />
                <span>{modalError}</span>
              </div>
            )}

            <div className="otp-modal-actions">
              <button
                type="button"
                className="o-btn o-btn-primary o-btn-lg o-btn-block"
                onClick={verifyAndCreate}
                disabled={loading || sendingCode}
              >
                {loading ? 'Creating account…' : 'Verify & create account'}
              </button>
              <button
                type="button"
                className="o-btn o-btn-soft o-btn-block"
                onClick={() => requestCode({ keepOpen: true })}
                disabled={sendingCode || loading}
              >
                {sendingCode ? 'Sending…' : 'Resend code'}
              </button>
            </div>

            <div className="otp-modal-links">
              <button type="button" className="otp-link" onClick={() => setShowOtp(false)} disabled={loading}>
                Edit details
              </button>
              <button
                type="button"
                className="otp-link"
                onClick={() => { fillCode(''); focusDigit(0); }}
                disabled={loading}
              >
                Clear code
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthShell>
  );
}

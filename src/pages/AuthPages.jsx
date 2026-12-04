import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  LifeBuoy,
  Lock,
  Mail,
  Phone,
  Radio,
  ShieldCheck,
  UserRound,
  Waves,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Brand, ThemeToggle } from '../components/UI';

function FieldIcon({ icon: Icon }) {
  return (
    <span className="field-icon">
      <Icon size={17} />
    </span>
  );
}

export function OperatorLogin() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (user?.kind === 'operator') return <Navigate to="/ops" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login('operator', email, password);
      navigate('/ops');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ops-gate">
      <section className="hero ops-gate-hero">
        <div className="hero-photo" aria-hidden="true" />
        <div className="hero-shade" aria-hidden="true" />
        <div className="hero-caustics" aria-hidden="true" />
        <div className="hero-inner">
          <div className="ops-gate-grid">
            <div className="hero-copy">
              <span className="hero-kicker">Authorized personnel · incident command</span>
              <h1>
                Turn scattered cries for help into <span className="accent">coordinated rescue</span>.
              </h1>
              <p className="hero-lede">
                Cluster live rescue demand, rank emergency zones, and deploy the right teams, boats
                and supplies with operator-approved recommendations.
              </p>
              <div className="ops-gate-points">
                <div><strong>DBSCAN</strong><span>Geospatial clustering</span></div>
                <div><strong>Haversine</strong><span>Distance model</span></div>
                <div><strong>Human-led</strong><span>Approval required</span></div>
              </div>
              <p className="ops-gate-foot">FloodGrid decision support · Not a substitute for emergency dispatch protocol</p>
            </div>

            <div className="ops-gate-card">
              <span className="pub-eyebrow">Operator access</span>
              <h2>Operator sign in</h2>
              <p className="login-sub">Access the rescue coordination and resource optimization workspace.</p>
              <p className="auth-switch">First operator? Create an account with <code>npm run operator:create</code> in the project terminal.</p>

              <div className="ops-demo">
            <strong>Demo operator access</strong>
            <span>
              <code>ops@floodrescue.gov</code> · <code>demo1234</code>
            </span>
            <button
              type="button"
              onClick={() => {
                setEmail('ops@floodrescue.gov');
                setPassword('demo1234');
                setError('');
              }}
            >
              <ShieldCheck size={13} /> Fill demo credentials
            </button>
            <button
              type="button"
              className="ops-demo-go"
              disabled={loading}
              onClick={async () => {
                setEmail('ops@floodrescue.gov');
                setPassword('demo1234');
                setError('');
                setLoading(true);
                try {
                  await login('operator', 'ops@floodrescue.gov', 'demo1234');
                  navigate('/ops');
                } catch (err) {
                  setError(err.message);
                } finally {
                  setLoading(false);
                }
              }}
            >
              <ShieldCheck size={13} /> Open demo command centre
            </button>
          </div>

          {error && (
            <div className="form-alert">
              <AlertTriangle size={16} />
              {error}
            </div>
          )}

          <form onSubmit={submit} className="auth-form">
            <label className="field-label" htmlFor="ops-email">Operator email</label>
            <div className="field-with-icon">
              <FieldIcon icon={Mail} />
              <input
                id="ops-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@floodrescue.gov"
                required
                autoComplete="email"
              />
            </div>

            <label className="field-label" htmlFor="ops-password">Password</label>
            <div className="field-with-icon has-action">
              <FieldIcon icon={Lock} />
              <input
                id="ops-password"
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
                autoComplete="current-password"
              />
              <button type="button" className="field-action" onClick={() => setShow((value) => !value)} aria-label="Toggle password visibility">
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <button className="btn btn-primary btn-full btn-lg" disabled={loading}>
              {loading ? 'Signing in…' : <>Enter command centre <ArrowRight size={17} /></>}
            </button>
          </form>

              <div className="login-links">
                <Link to="/portal/login"><LifeBuoy size={14} /> Citizen portal sign in</Link>
                <Link to="/">Back to public site</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function CitizenLogin() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (user?.kind === 'citizen') return <Navigate to="/portal" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login('citizen', email, password);
      navigate('/portal');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="citizen-auth-page">
      <div className="citizen-auth-brandbar">
        <Link to="/"><Brand /></Link>
        <span>Citizen portal</span>
        <ThemeToggle />
        <Link to="/ops/login" className="auth-operator-link"><ShieldCheck size={15} /> Operator access</Link>
      </div>
      <div className="citizen-auth-layout">
        <section className="citizen-auth-story">
          <span className="eyebrow">Help is being coordinated</span>
          <h1>Your rescue request belongs in the right hands.</h1>
          <p>
            Report your location, tell us who needs help, and follow every step of your rescue —
            from verification to team assignment and completion.
          </p>
          <div className="auth-story-cards">
            <div><span className="story-icon"><LifeBuoy size={19} /></span><strong>Request rescue</strong><span>Minimal details, urgent priority</span></div>
            <div><span className="story-icon"><Radio size={19} /></span><strong>Track response</strong><span>Live operator updates</span></div>
            <div><span className="story-icon"><ShieldCheck size={19} /></span><strong>Verified teams</strong><span>Know who is coming</span></div>
          </div>
          <div className="auth-quote">
            <Waves size={22} />
            <p>“In a flood, clear information and a coordinated response save lives.”</p>
            <span>FloodGrid rescue coordination</span>
          </div>
        </section>

        <section className="citizen-auth-form-card">
          <span className="eyebrow">Welcome back</span>
          <h2>Sign in to your account</h2>
          <p className="login-sub">Track requests, receive operator updates and send an SOS.</p>
          {error && <div className="form-alert"><AlertTriangle size={16} />{error}</div>}
          <form onSubmit={submit} className="auth-form">
            <label className="field-label" htmlFor="cit-email">Email address</label>
            <div className="field-with-icon">
              <FieldIcon icon={Mail} />
              <input
                id="cit-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
              />
            </div>
            <label className="field-label" htmlFor="cit-password">Password</label>
            <div className="field-with-icon has-action">
              <FieldIcon icon={Lock} />
              <input
                id="cit-password"
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
                autoComplete="current-password"
              />
              <button type="button" className="field-action" onClick={() => setShow((value) => !value)} aria-label="Toggle password visibility">
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <button className="btn btn-primary btn-full btn-lg" disabled={loading}>
              {loading ? 'Signing in…' : <>Sign in <ArrowRight size={17} /></>}
            </button>
          </form>
          <p className="auth-switch">New here? <Link to="/portal/register">Create a citizen account</Link></p>
          <p className="auth-emergency-note"><AlertTriangle size={14} /> If there is immediate danger to life, call <strong>999</strong> now.</p>
        </section>
      </div>
    </div>
  );
}

export function CitizenRegister() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (user?.kind === 'citizen') return <Navigate to="/portal" replace />;

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(form);
      navigate('/portal');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="citizen-auth-page">
      <div className="citizen-auth-brandbar">
        <Link to="/"><Brand /></Link>
        <span>Citizen portal</span>
        <ThemeToggle />
        <Link to="/ops/login" className="auth-operator-link"><ShieldCheck size={15} /> Operator access</Link>
      </div>
      <div className="citizen-auth-layout">
        <section className="citizen-auth-story">
          <span className="eyebrow">Create your emergency profile</span>
          <h1>One account. A direct line to rescue coordination.</h1>
          <p>
            Registration only takes a minute. Your name and phone number are used by operators to
            contact you during an active rescue.
          </p>
          <div className="auth-story-cards">
            <div><span className="story-icon"><UserRound size={19} /></span><strong>Simple identity</strong><span>Name, phone and email</span></div>
            <div><span className="story-icon"><Phone size={19} /></span><strong>Operator contact</strong><span>Keep your phone reachable</span></div>
            <div><span className="story-icon"><Waves size={19} /></span><strong>Unlimited updates</strong><span>Follow each rescue stage</span></div>
          </div>
          <div className="auth-quote">
            <Waves size={22} />
            <p>“Register once. Request help when you need it. Track the response in real time.”</p>
            <span>FloodGrid · India demonstration</span>
          </div>
        </section>

        <section className="citizen-auth-form-card">
          <span className="eyebrow">Citizen registration</span>
          <h2>Create your account</h2>
          <p className="login-sub">We only ask for the essentials needed to coordinate a rescue.</p>
          {error && <div className="form-alert"><AlertTriangle size={16} />{error}</div>}
          <form onSubmit={submit} className="auth-form">
            <label className="field-label" htmlFor="reg-name">Full name</label>
            <div className="field-with-icon">
              <FieldIcon icon={UserRound} />
              <input id="reg-name" value={form.fullName} onChange={update('fullName')} placeholder="Your full name" required />
            </div>
            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="reg-email">Email</label>
                <div className="field-with-icon">
                  <FieldIcon icon={Mail} />
                  <input id="reg-email" type="email" value={form.email} onChange={update('email')} placeholder="you@example.com" required />
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor="reg-phone">Phone number</label>
                <div className="field-with-icon">
                  <FieldIcon icon={Phone} />
                  <input id="reg-phone" value={form.phone} onChange={update('phone')} placeholder="+91…" required />
                </div>
              </div>
            </div>
            <label className="field-label" htmlFor="reg-password">Password</label>
            <div className="field-with-icon has-action">
              <FieldIcon icon={Lock} />
              <input id="reg-password" type="password" minLength={8} value={form.password} onChange={update('password')} placeholder="At least 8 characters" required />
            </div>
            <button className="btn btn-primary btn-full btn-lg" disabled={loading}>
              {loading ? 'Creating account…' : <>Create citizen account <ArrowRight size={17} /></>}
            </button>
          </form>
          <p className="auth-switch">Already registered? <Link to="/portal/login">Sign in</Link></p>
          <p className="auth-emergency-note"><AlertTriangle size={14} /> Registration is not a rescue request. Submit an SOS or rescue form if you need help.</p>
        </section>
      </div>
    </div>
  );
}

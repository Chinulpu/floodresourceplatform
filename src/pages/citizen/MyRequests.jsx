import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Filter,
  KeyRound,
  LifeBuoy,
  Link2,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import { api } from '../../api';
import { DemoBadge, EmptyState, PageLoader, SeverityPill, StatusPill } from '../../components/UI';
import { TYPE_SHORT, formatNumber, relativeTime, statusTone } from '../../utils';

export default function MyRequests() {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [claim, setClaim] = useState({ code: '', pin: '' });
  const [claimState, setClaimState] = useState('idle');
  const [claimMessage, setClaimMessage] = useState('');

  const loadRequests = () =>
    api('/citizen/requests')
      .then((response) => setRequests(response.requests))
      .catch((err) => setError(err.message));

  useEffect(() => {
    loadRequests();
  }, []);

  const submitClaim = async (event) => {
    event.preventDefault();
    setClaimState('saving');
    setClaimMessage('');
    try {
      const response = await api('/citizen/requests/claim', { method: 'POST', body: claim });
      setClaimState('done');
      setClaimMessage(`Request ${response.request.requestCode || claim.code.toUpperCase()} is now linked to your account.`);
      setClaim({ code: '', pin: '' });
      await loadRequests();
    } catch (err) {
      setClaimState('error');
      setClaimMessage(err.message);
    }
  };

  const filtered = useMemo(() => {
    if (!requests) return [];
    return requests.filter((request) => {
      const activeMatch =
        filter === 'all' ||
        (filter === 'active' && !['Rescued', 'Closed', 'Rejected'].includes(request.status)) ||
        (filter === 'closed' && ['Rescued', 'Closed'].includes(request.status)) ||
        (filter === 'sos' && request.priority === 'Urgent');
      const searchMatch =
        !search ||
        request.requestCode.toLowerCase().includes(search.toLowerCase()) ||
        request.locationLabel.toLowerCase().includes(search.toLowerCase()) ||
        request.emergencyType.toLowerCase().includes(search.toLowerCase());
      return activeMatch && searchMatch;
    });
  }, [requests, filter, search]);

  if (error) return <div className="citizen-container"><EmptyState title="Could not load requests" description={error} /></div>;
  if (!requests) return <PageLoader label="Loading your rescue requests" />;

  return (
    <div className="citizen-container citizen-page">
      <div className="citizen-page-header">
        <div>
          <span className="eyebrow">Your account</span>
          <h1>My rescue requests</h1>
          <p>Track operator verification, team assignment, rescue progress and completion.</p>
        </div>
        <Link to="/portal/new" className="btn btn-primary"><Plus size={17} /> New rescue request</Link>
      </div>

      <form className="claim-panel" onSubmit={submitClaim}>
        <div className="claim-copy">
          <span className="claim-icon"><Link2 size={17} /></span>
          <div>
            <strong>Reported without an account?</strong>
            <span>Link that request here with its ID and the 6-digit PIN you were given.</span>
          </div>
        </div>
        <div className="claim-fields">
          <div className="search-field light-search">
            <ClipboardList size={15} />
            <input
              value={claim.code}
              onChange={(event) => setClaim({ ...claim, code: event.target.value.toUpperCase() })}
              placeholder="FR-XXXXXXX"
              aria-label="Request ID"
            />
          </div>
          <div className="search-field light-search">
            <KeyRound size={15} />
            <input
              value={claim.pin}
              onChange={(event) => setClaim({ ...claim, pin: event.target.value.replace(/\D/g, '').slice(0, 6) })}
              placeholder="6-digit PIN"
              inputMode="numeric"
              aria-label="Access PIN"
            />
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={claimState === 'saving' || claim.pin.length !== 6}>
            {claimState === 'saving' ? 'Linking…' : 'Link request'}
          </button>
        </div>
        {claimMessage && (
          <p className={`claim-message ${claimState === 'error' ? 'is-error' : 'is-ok'}`}>{claimMessage}</p>
        )}
      </form>

      <div className="citizen-toolbar">
        <div className="citizen-tabs">
          {[
            ['all', 'All'],
            ['active', 'Active'],
            ['closed', 'Resolved'],
            ['sos', 'SOS priority'],
          ].map(([value, label]) => (
            <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
        <div className="search-field light-search">
          <Search size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search request, location or type" />
        </div>
      </div>

      {filtered.length ? (
        <div className="citizen-requests-grid">
          {filtered.map((request) => {
            const step = request.status === 'Rescued' || request.status === 'Closed';
            return (
              <Link
                key={request.id}
                to={`/portal/requests/${request.requestCode}`}
                className="citizen-request-card"
              >
                <div className={`request-card-accent tone-${statusTone(request.status)}`} />
                <div className="request-card-head">
                  <span className="mono-code">{request.requestCode}</span>
                  <div>{request.priority === 'Urgent' && <span className="sos-tag">SOS</span>}{request.isDemo && <DemoBadge />}</div>
                </div>
                <div className="request-card-title">
                  <h3>{TYPE_SHORT[request.emergencyType] || request.emergencyType}</h3>
                  <StatusPill status={request.status} size="sm" />
                </div>
                <div className="request-card-location"><MapPin size={14} /> {request.locationLabel}</div>
                <div className="request-card-stats">
                  <div><span>People</span><strong>{formatNumber(request.peopleCount)}</strong></div>
                  <div><span>Severity</span><SeverityPill severity={request.severity} size="sm" /></div>
                  <div><span>Submitted</span><strong className="small-strong">{relativeTime(request.createdAt)}</strong></div>
                </div>
                <div className="request-card-foot">
                  <span>{step ? 'Rescue case resolved' : request.teamName || 'Awaiting team assignment'}</span>
                  <ChevronRight size={17} />
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={ClipboardList}
          title="No requests match this view"
          description="Try a different filter or search term."
          action={<button className="btn btn-secondary" onClick={() => { setFilter('all'); setSearch(''); }}>Clear filters</button>}
        />
      )}

      <div className="citizen-emergency-banner">
        <LifeBuoy size={20} />
        <div><strong>Need help right now?</strong><span>Submit a new request and include your exact location.</span></div>
        <Link to="/portal/new" className="btn btn-emergency btn-sm">Request rescue <ArrowRight size={14} /></Link>
      </div>
    </div>
  );
}

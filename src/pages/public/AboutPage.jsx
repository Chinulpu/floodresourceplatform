import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Layers,
  MapPin,
  Network,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';

const WORKFLOW = [
  {
    title: 'Citizen reports an emergency',
    text: 'GPS or manual coordinates, people affected, emergency type, urgency and vulnerability flags are stored with a unique request ID.',
  },
  {
    title: 'Operator verifies the request',
    text: 'Requests enter a review queue. Operators verify, correct priority and can merge related reports into a manual cluster.',
  },
  {
    title: 'DBSCAN groups nearby demand',
    text: 'Geographic clustering uses Haversine distance with a configurable radius and minimum points. Sparse reports stay isolated.',
  },
  {
    title: 'Priority scoring ranks zones',
    text: 'Severity, population, medical need, vulnerability, recency and team proximity produce a transparent 0–100 score.',
  },
  {
    title: 'Optimizer proposes a deployment',
    text: 'The engine selects a team, boat or vehicle and supplies that satisfy capacity, distance and stock — and explains every choice.',
  },
  {
    title: 'Operator approves, then tracks the mission',
    text: 'Approval re-validates availability, creates the mission, deducts inventory, and notifies the citizen at every stage.',
  },
];

const VALUES = [
  { icon: MapPin, title: 'Geography first', text: 'Demand is understood as a map, not a queue of tickets.' },
  { icon: Network, title: 'Explainable grouping', text: 'DBSCAN labels every request as clustered or isolated; nothing is invented.' },
  { icon: ShieldCheck, title: 'Human in command', text: 'Recommendations never dispatch resources on their own.' },
  { icon: Users, title: 'Citizen visibility', text: 'Each request keeps an ID, a timeline and notification history.' },
];

export default function AboutPage() {
  return (
    <>
      <section className="page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">About the platform</span>
          <h1>Built for the worst hours of a flood.</h1>
          <p>
            FloodRescue is a full-stack rescue coordination platform: a citizen emergency portal, an
            operator command centre, geospatial demand clustering and a resource deployment optimizer.
          </p>
          <div className="page-hero-actions">
            <Link to="/register" className="o-btn o-btn-primary">
              Create a citizen account <ArrowRight size={15} />
            </Link>
            <Link to="/ops/login" className="o-btn o-btn-ghost">
              Open the command centre
            </Link>
          </div>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 36 }}>
        <div className="pub-container">
          <div className="about-grid">
            <div className="panel">
              <div className="panel-head">
                <div>
                  <span className="panel-kicker"><Radio size={12} /> The problem</span>
                  <h2>Scattered calls for help are hard to coordinate.</h2>
                </div>
              </div>
              <p style={{ fontSize: 13, lineHeight: 1.75, color: '#a9c5d5' }}>
                During a flood, rescue demand arrives from many places at once. Without shared
                geography, responders cannot see that twenty requests describe the same submerged
                lane, or that one isolated rooftop is more urgent than a cluster of stable households.
              </p>
              <p style={{ fontSize: 13, lineHeight: 1.75, color: '#a9c5d5', marginTop: 10 }}>
                FloodRescue turns those requests into a shared operational picture. It does not replace
                emergency services or dispatch protocol — it gives decision makers structured,
                explainable information.
              </p>

              <div className="about-values" style={{ marginTop: 20 }}>
                {VALUES.map(({ icon: Icon, title, text }) => (
                  <div className="about-value" key={title}>
                    <span className="why-icon" style={{ width: 32, height: 32, marginBottom: 9 }}>
                      <Icon size={15} />
                    </span>
                    <strong>{title}</strong>
                    <p>{text}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <div>
                  <span className="panel-kicker"><Compass size={12} /> End-to-end workflow</span>
                  <h2>How a rescue moves through the system</h2>
                </div>
              </div>
              <div className="about-steps">
                {WORKFLOW.map((step) => (
                  <div className="about-step" key={step.title}>
                    <div>
                      <strong>{step.title}</strong>
                      <p>{step.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="analytics-grid" style={{ marginTop: 18 }}>
            <div className="panel">
              <div className="panel-head">
                <div>
                  <span className="panel-kicker"><Network size={12} /> Algorithm 1</span>
                  <h2>DBSCAN clustering</h2>
                </div>
              </div>
              <p style={{ fontSize: 12.5, lineHeight: 1.75, color: '#a9c5d5' }}>
                DBSCAN (Density-Based Spatial Clustering of Applications with Noise) groups points that
                have at least <b style={{ color: '#eaf7ff' }}>minPoints</b> neighbours inside a radius of{' '}
                <b style={{ color: '#eaf7ff' }}>eps</b> kilometres. Nearby points are expanded into the
                same cluster; a point without enough neighbours is labelled noise and stays isolated.
              </p>
              <p style={{ fontSize: 12.5, lineHeight: 1.75, color: '#a9c5d5', marginTop: 8 }}>
                Distance is calculated with the Haversine formula on the sphere, so a degree of longitude
                at 26°N is shorter than at the equator. Unlike k-means, the number of clusters does not
                need to be known in advance — which matters when a flood changes second by second.
              </p>
              <span className="demo-note" style={{ marginTop: 14 }}>server/services/clustering.js</span>
            </div>

            <div className="panel">
              <div className="panel-head">
                <div>
                  <span className="panel-kicker"><Sparkles size={12} /> Algorithm 2</span>
                  <h2>Resource optimization</h2>
                </div>
              </div>
              <p style={{ fontSize: 12.5, lineHeight: 1.75, color: '#a9c5d5' }}>
                Each demand zone is scored from 0–100 using severity, population, critical and medical
                need, vulnerability, recency and the distance to the nearest available team. The
                optimizer then ranks zones and proposes a team, vehicle and supply allocation that
                respects capacity and stock.
              </p>
              <p style={{ fontSize: 12.5, lineHeight: 1.75, color: '#a9c5d5', marginTop: 8 }}>
                Teams, vehicles and supplies are reserved across the ranked plan so two proposals do not
                compete for the same boat. Approval re-checks everything before a mission is created.
                This is decision support — never a guaranteed real-world optimum.
              </p>
              <span className="demo-note" style={{ marginTop: 14 }}>server/services/optimizer.js</span>
            </div>
          </div>

          <div className="panel" style={{ marginTop: 18 }}>
            <div className="panel-head">
              <div>
                <span className="panel-kicker"><Layers size={12} /> Data &amp; honesty</span>
                <h2>What you are looking at</h2>
              </div>
            </div>
            <p style={{ fontSize: 12.5, lineHeight: 1.75, color: '#a9c5d5' }}>
              This deployment runs on a seeded demonstration scenario across India: real coordinates for
              Guwahati, Patna, Kochi, Mumbai, Kolkata, Chennai, Cuttack, Majuli, Kuttanad, the Sundarbans
              and the Kosi belt. Requests created through the platform are real database records;
              resources, teams and historical cases are simulated and labelled <b style={{ color: '#ffca7a' }}>DEMO DATA</b>.
            </p>
            <p className="report-foot" style={{ marginTop: 12 }}>
              <AlertTriangle size={13} /> Not an emergency service. In a real emergency call 112 (national)
              or 1078 (disaster helpline) immediately.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

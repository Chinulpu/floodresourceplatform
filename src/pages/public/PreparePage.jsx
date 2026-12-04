import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Backpack,
  CheckCircle2,
  CloudRain,
  Droplets,
  FileText,
  Home,
  Phone,
  ShieldCheck,
  Siren,
  Waves,
} from 'lucide-react';
import { Reveal, SectionHead } from '../../components/OceanBits';

const PHASES = [
  {
    key: 'before',
    icon: CloudRain,
    label: 'Before the water rises',
    color: '#0e9bd1',
    items: [
      'Charge phones and power banks; keep one torch per person.',
      'Store drinking water for at least three days (4 litres per person per day).',
      'Pack documents in a waterproof bag: ID, land papers, insurance, prescriptions.',
      'Agree a family meeting point on higher ground and save each other’s numbers.',
      'Know the nearest relief camp and the route that does not cross a stream.',
    ],
  },
  {
    key: 'during',
    icon: Waves,
    label: 'While it is flooding',
    color: '#e0812b',
    items: [
      'Move to the highest floor. Do not enter the attic if it has no exit.',
      'Never walk, swim or drive through moving water — 15 cm can knock you down.',
      'Switch off electricity at the mains if water is entering the house.',
      'Keep your phone on power-saving mode; send your location once, not repeatedly.',
      'Follow official warnings. Rumours spread faster than the water.',
    ],
  },
  {
    key: 'after',
    icon: Home,
    label: 'After the flood',
    color: '#17a08a',
    items: [
      'Return home only after authorities declare the area safe.',
      'Boil or treat all water until the supply is declared safe.',
      'Photograph damage before cleaning for insurance and relief claims.',
      'Watch for snakes and sharp debris; wear boots and gloves.',
      'Check on elderly neighbours and report missing persons to the control room.',
    ],
  },
];

const KIT = [
  ['Drinking water', '3 days per person'],
  ['Dry food', 'Ready to eat, no cooking'],
  ['Medicines', '7 days + prescriptions'],
  ['Documents', 'Waterproof pouch'],
  ['Torch + batteries', 'One per person'],
  ['Power bank', 'Fully charged'],
  ['First-aid kit', 'Bandages, antiseptic'],
  ['Whistle', 'To signal rescuers'],
  ['Cash', 'Small notes'],
  ['Baby / elder supplies', 'As needed'],
];

const HELPLINES = [
  ['National emergency', '112', 'Police, fire, ambulance'],
  ['Disaster helpline', '1078', 'Relief and rescue control room'],
  ['Ambulance', '108', 'Medical emergency'],
  ['Flood control room', '16163', 'Water level and embankment updates'],
];

export default function PreparePage() {
  return (
    <>
      <section className="page-hero prepare-page-hero">
        <div className="pub-container page-hero-inner">
          <span className="pub-eyebrow">Preparedness</span>
          <h1>Before the water reaches your door</h1>
          <p>
            A flood usually gives a few hours of warning. These checklists are what actually decides
            whether a family evacuates safely or gets trapped.
          </p>
          <div className="alert-page-stats">
            <span><Backpack size={13} /> 10-item go bag</span>
            <span><FileText size={13} /> Before / during / after</span>
            <span><Phone size={13} /> Helplines saved</span>
          </div>
        </div>
      </section>

      <section className="pub-section" style={{ paddingTop: 36 }}>
        <div className="pub-container">
          <SectionHead
            eyebrow="Three phases"
            title="Know what to do, in order"
            description="Read the phase that applies to you now. Print it or save it offline — the network often fails exactly when you need it."
          />

          <div className="prepare-phases">
            {PHASES.map(({ key, icon: Icon, label, color, items }, index) => (
              <Reveal key={key} delay={index * 80}>
                <article className={`prepare-card phase-${key}`} style={{ '--phase-color': color }}>
                  <div className="prepare-card-head">
                    <span className="prepare-icon"><Icon size={18} /></span>
                    <div>
                      <span>Step {index + 1}</span>
                      <h3>{label}</h3>
                    </div>
                  </div>
                  <ul className="prepare-list">
                    {items.map((item) => (
                      <li key={item}><CheckCircle2 size={14} /> {item}</li>
                    ))}
                  </ul>
                </article>
              </Reveal>
            ))}
          </div>

          <div className="prepare-lower">
            <Reveal>
              <div className="panel kit-panel">
                <span className="panel-kicker"><Backpack size={12} /> Go bag</span>
                <h2>What goes in the bag</h2>
                <div className="kit-grid">
                  {KIT.map(([item, note]) => (
                    <div className="kit-item" key={item}>
                      <Droplets size={13} />
                      <div><strong>{item}</strong><span>{note}</span></div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            <Reveal delay={100}>
              <div className="panel helpline-panel">
                <span className="panel-kicker"><Phone size={12} /> Save these numbers</span>
                <h2>Helplines</h2>
                <div className="helpline-list">
                  {HELPLINES.map(([name, number, note]) => (
                    <a key={number} href={`tel:${number}`} className="helpline-row">
                      <span>
                        <strong>{name}</strong>
                        <small>{note}</small>
                      </span>
                      <b>{number}</b>
                    </a>
                  ))}
                </div>
                <div className="prepare-help">
                  <AlertTriangle size={14} />
                  <p>
                    A phone call cannot replace a rescue request. If you are trapped, submit an SOS so
                    your location enters the operator queue.
                  </p>
                </div>
                <div className="prepare-actions">
                  <Link to="/#report" className="o-btn o-btn-primary o-btn-sm">
                    <Siren size={14} /> Report an emergency
                  </Link>
                  <Link to="/shelters" className="o-btn o-btn-ghost o-btn-sm">
                    Find a shelter
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>

          <p className="report-foot" style={{ marginTop: 20 }}>
            <ShieldCheck size={13} /> Preparedness content is general guidance for this demonstration
            platform. Always follow instructions from district authorities.
          </p>
        </div>
      </section>
    </>
  );
}

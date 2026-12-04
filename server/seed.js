const bcrypt = require('bcryptjs');
const { db, initializeSchema, resetDatabase } = require('./db');
const { uid, nowIso, uniqueCode } = require('./lib/common');
const { runClustering } = require('./services/clustering');
const { refreshAllClusterScores } = require('./services/priority');
const { generateRecommendations } = require('./services/optimizer');
const { approveRecommendation } = require('./services/optimizer');
const { updateMissionStatus } = require('./services/missions');
const { createCitizenNotification } = require('./lib/notifications');

const CITIZENS = [
  ['Rohan Mehta', 'rohan@demo.local', '+919810000101'],
  ['Priya Nair', 'priya@demo.local', '+919810000102'],
  ['Arjun Sharma', 'arjun@demo.local', '+919810000103'],
  ['Kavya Reddy', 'kavya@demo.local', '+919810000104'],
  ['Imran Sheikh', 'imran@demo.local', '+919810000105'],
  ['Meera Pillai', 'meera@demo.local', '+919810000106'],
  ['Sanjay Patil', 'sanjay@demo.local', '+919810000107'],
  ['Ananya Das', 'ananya.das@demo.local', '+919810000108'],
  ['Vikram Singh', 'vikram.singh@demo.local', '+919810000109'],
  ['Neha Kulkarni', 'neha@demo.local', '+919810000110'],
  ['Rahul Verma', 'rahul@demo.local', '+919810000111'],
  ['Lakshmi Menon', 'lakshmi@demo.local', '+919810000112'],
];

// One metropolitan flood plain per city, so the seeded demand reads as a
// national monsoon response instead of a single-town exercise.
const ZONE_SPREAD = [
  [0, 0],
  [0.0031, 0.0034],
  [-0.0028, 0.0016],
  [0.0014, -0.0041],
  [-0.0042, -0.0026],
  [0.0044, 0.0031],
  [-0.0011, 0.0052],
  [0.0036, -0.0018],
];

const ANCHORS = [
  {
    city: 'Guwahati',
    area: 'Bharalumukh',
    lat: 26.156,
    lng: 91.735,
    offsets: ZONE_SPREAD,
    severities: ['Critical', 'High', 'Critical', 'Medium', 'High', 'Low', 'Medium', 'High'],
    types: [
      'Trapped in a building',
      'Medical emergency',
      'Flooded house',
      'Food and water shortage',
      'Family stranded',
      'Elderly or disabled person requiring assistance',
      'Flooded house',
      'Trapped in a building',
    ],
    people: [4, 2, 6, 3, 5, 2, 3, 4],
  },
  {
    city: 'Patna',
    area: 'Kankarbagh',
    lat: 25.6,
    lng: 85.17,
    take: 7,
    offsets: ZONE_SPREAD,
    severities: ['Critical', 'High', 'Medium', 'Critical', 'High', 'Low', 'High', 'Medium'],
    types: [
      'Trapped in a building',
      'Flooded house',
      'Medical emergency',
      'Family stranded',
      'Food and water shortage',
      'Elderly or disabled person requiring assistance',
      'Trapped in a building',
      'Flooded house',
    ],
    people: [6, 4, 2, 5, 3, 1, 4, 3],
  },
  {
    city: 'Kochi',
    area: 'Vyttila',
    lat: 9.965,
    lng: 76.321,
    take: 6,
    offsets: ZONE_SPREAD,
    severities: ['High', 'Critical', 'Medium', 'High', 'Low', 'Critical', 'Medium', 'High'],
    types: [
      'Flooded house',
      'Medical emergency',
      'Food and water shortage',
      'Family stranded',
      'Elderly or disabled person requiring assistance',
      'Trapped in a building',
      'Other emergency',
      'Flooded house',
    ],
    people: [3, 2, 4, 5, 2, 6, 3, 2],
  },
  {
    city: 'Mumbai',
    area: 'Kurla',
    lat: 19.07,
    lng: 72.88,
    offsets: ZONE_SPREAD,
    severities: ['Critical', 'High', 'High', 'Medium', 'Critical', 'Low', 'Medium', 'High'],
    types: [
      'Trapped in a building',
      'Medical emergency',
      'Flooded house',
      'Food and water shortage',
      'Family stranded',
      'Elderly or disabled person requiring assistance',
      'Other emergency',
      'Flooded house',
    ],
    people: [7, 2, 5, 3, 6, 1, 4, 3],
  },
  {
    city: 'Kolkata',
    area: 'Behala',
    lat: 22.498,
    lng: 88.313,
    take: 7,
    offsets: ZONE_SPREAD,
    severities: ['Critical', 'High', 'Medium', 'High', 'Low', 'Critical', 'Medium', 'High'],
    types: [
      'Trapped in a building',
      'Flooded house',
      'Family stranded',
      'Medical emergency',
      'Food and water shortage',
      'Elderly or disabled person requiring assistance',
      'Other emergency',
      'Trapped in a building',
    ],
    people: [5, 4, 3, 2, 3, 2, 4, 5],
  },
  {
    city: 'Chennai',
    area: 'Velachery',
    lat: 12.98,
    lng: 80.22,
    take: 6,
    offsets: ZONE_SPREAD,
    severities: ['High', 'Critical', 'Medium', 'Critical', 'High', 'Low', 'Medium', 'High'],
    types: [
      'Medical emergency',
      'Trapped in a building',
      'Flooded house',
      'Family stranded',
      'Food and water shortage',
      'Elderly or disabled person requiring assistance',
      'Other emergency',
      'Flooded house',
    ],
    people: [2, 6, 4, 5, 3, 1, 3, 4],
  },
  {
    city: 'Cuttack',
    area: 'Badambadi',
    lat: 20.475,
    lng: 85.872,
    take: 7,
    offsets: ZONE_SPREAD,
    severities: ['Medium', 'High', 'Critical', 'High', 'Low', 'Medium', 'High', 'Critical'],
    types: [
      'Flooded house',
      'Trapped in a building',
      'Medical emergency',
      'Food and water shortage',
      'Elderly or disabled person requiring assistance',
      'Family stranded',
      'Other emergency',
      'Trapped in a building',
    ],
    people: [3, 5, 2, 4, 2, 3, 4, 6],
  },
];

const ISOLATED = [
  {
    city: 'Majuli',
    area: 'Kamalabari',
    lat: 26.95,
    lng: 94.17,
    severity: 'Critical',
    type: 'Trapped in a building',
    people: 3,
    detail: 'Three people are stranded on an elevated platform as the Brahmaputra breaches the embankment. Boat access is limited to one channel.',
  },
  {
    city: 'Alappuzha',
    area: 'Kuttanad',
    lat: 9.4,
    lng: 76.4,
    severity: 'High',
    type: 'Medical emergency',
    people: 2,
    detail: 'Dialysis patient needs urgent transfer. The nearest road is submerged and the ambulance cannot reach the house.',
  },
  {
    city: 'South 24 Parganas',
    area: 'Sundarbans',
    lat: 21.95,
    lng: 88.9,
    severity: 'Medium',
    type: 'Food and water shortage',
    people: 4,
    detail: 'Household has no clean drinking water after the tube well was flooded. Nearest distribution point is across a tidal creek.',
  },
  {
    city: 'Supaul',
    area: 'Kosi belt',
    lat: 25.9,
    lng: 86.9,
    severity: 'High',
    type: 'Family stranded',
    people: 5,
    detail: 'Family stranded on a rooftop after a sudden embankment breach. They have a torch but no working phone signal.',
  },
  {
    city: 'Ratnagiri',
    area: 'Konkan coast',
    lat: 17,
    lng: 73.3,
    severity: 'Low',
    type: 'Elderly or disabled person requiring assistance',
    people: 2,
    detail: 'Elderly couple needs assisted evacuation. Water is at the doorstep and rising slowly with the tide.',
  },
  {
    city: 'Tiruvallur',
    area: 'Pulicat',
    lat: 13.4,
    lng: 80.3,
    severity: 'Medium',
    type: 'Other emergency',
    people: 4,
    detail: 'Household requests a welfare check after overnight flooding. Power is out and the approach lane is under water.',
  },
];

const DETAILS = {
  'Trapped in a building':
    'Water has entered the ground floor and is rising. The family is sheltering on the roof. Power is cut and mobile signal is weak.',
  'Medical emergency':
    'Patient requires urgent medical evacuation. Essential medicine is running low and the nearest clinic is inaccessible by road.',
  'Flooded house':
    'Ground floor is under water. Furniture and food supplies are submerged. Family needs safe evacuation and dry shelter.',
  'Elderly or disabled person requiring assistance':
    'An elderly resident with limited mobility cannot evacuate without physical assistance. A wheelchair is available on site.',
  'Family stranded':
    'Family is stranded after an embankment breach. No safe route to dry ground and no boat access from their side.',
  'Food and water shortage':
    'No clean drinking water or cooked food available for the household. Local shops are closed and roads are flooded.',
  'Other emergency':
    'Household needs immediate flood assistance. The situation is changing quickly and the family is requesting a welfare check.',
};

const TEAMS = [
  {
    code: 'TM-A1',
    name: 'Brahmaputra Water Rescue',
    lat: 26.15,
    lng: 91.745,
    capacity: 130,
    contact: '+919810000201',
    skills: 'Water rescue,Swift-water,First aid,Evacuation',
  },
  {
    code: 'TM-B2',
    name: 'Kosi Medical Response',
    lat: 25.598,
    lng: 85.142,
    capacity: 100,
    contact: '+919810000202',
    skills: 'Medical,Triage,Paramedic,Patient transport',
  },
  {
    code: 'TM-C3',
    name: 'Backwater Boat Unit',
    lat: 9.97,
    lng: 76.29,
    capacity: 120,
    contact: '+919810000203',
    skills: 'Boat operations,Water rescue,Evacuation,Logistics',
  },
  {
    code: 'TM-D4',
    name: 'Mithi Search & Rescue',
    lat: 19.06,
    lng: 72.87,
    capacity: 90,
    contact: '+919810000204',
    skills: 'Search,Rescue,Structural awareness,First aid',
  },
  {
    code: 'TM-E5',
    name: 'Hooghly Relief Team',
    lat: 22.56,
    lng: 88.33,
    capacity: 160,
    contact: '+919810000205',
    skills: 'Logistics,Food distribution,Shelter support,Driving',
  },
  {
    code: 'TM-F6',
    name: 'Adyar Night Rescue',
    lat: 13,
    lng: 80.25,
    capacity: 110,
    contact: '+919810000206',
    skills: 'Night operations,Boat operations,Water rescue,Communications',
  },
  {
    code: 'TM-G7',
    name: 'Mahanadi Boat Unit',
    lat: 20.47,
    lng: 85.88,
    capacity: 105,
    contact: '+919810000207',
    skills: 'Boat operations,Water rescue,Evacuation,First aid',
  },
  {
    code: 'TM-H8',
    name: 'Upper Assam Relief Column',
    lat: 27.4728,
    lng: 94.912,
    capacity: 150,
    contact: '+919810000208',
    skills: 'Logistics,Evacuation,Shelter support,Driving',
  },
];

const VEHICLES = [
  ['VH-B01', 'TM-A1', 'Boat', 'Brahmaputra Rescue Boat 1', 'AS-01-AB-1042', 20],
  ['VH-B02', 'TM-C3', 'Boat', 'Backwater Rescue Boat 2', 'KL-07-CD-1184', 18],
  ['VH-B03', 'TM-F6', 'Boat', 'Adyar Night Boat', 'TN-09-EF-1221', 16],
  ['VH-A01', 'TM-B2', 'Ambulance', 'Kosi Mobile Medical Unit', 'BR-01-GH-2074', 8],
  ['VH-A02', 'TM-B2', 'Ambulance', 'Kosi Ambulance 2', 'BR-01-GH-2118', 6],
  ['VH-T01', 'TM-D4', 'Truck', 'Mithi High-Clearance Truck', 'MH-02-JK-3314', 30],
  ['VH-T02', 'TM-E5', 'Truck', 'Hooghly Relief Supply Truck', 'WB-02-LM-3446', 32],
  ['VH-B04', 'TM-G7', 'Boat', 'Mahanadi Shallow-Water Boat', 'OD-05-NP-1310', 14],
];

const MEMBER_NAMES = [
  'Aditya Rao', 'Sneha Joshi', 'Manoj Kumar', 'Divya Suresh', 'Karan Malhotra', 'Pooja Iyer',
  'Ravi Shankar', 'Tanvi Desai', 'Nikhil Bansal', 'Shruti Kale', 'Ajay Pillai', 'Ritu Agarwal',
  'Suresh Babu', 'Anjali Nair', 'Deepak Choudhary', 'Poonam Yadav', 'Arvind Menon', 'Meghna Sen',
  'Harish Patel', 'Kavita Rane', 'Sandeep Mishra', 'Rekha Gupta', 'Vivek Shetty', 'Nisha Bhatt',
  'Gaurav Dubey', 'Swati Kulkarni', 'Pankaj Tiwari', 'Ayesha Khan', 'Manish Pandey', 'Jyoti Singh',
  'Kiran Kumar', 'Asha George',
];

function ago(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

function seedDatabase({ reset = false, force = false } = {}) {
  if (reset || force) resetDatabase();
  else initializeSchema();

  const existing = db.prepare('SELECT COUNT(*) AS count FROM operators').get().count;
  if (existing > 0 && !reset && !force) {
    console.log('Database already contains data. Use --reset to rebuild the demo dataset.');
    return false;
  }

  const passwordHash = bcrypt.hashSync('demo1234', 10);
  const operatorId = uid('op_');
  const fieldOperatorId = uid('op_');
  const createdAt = nowIso();

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO operators (id, name, email, password_hash, role, created_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(operatorId, 'Ananya Iyer', 'ops@floodrescue.gov', passwordHash, 'Incident Commander', createdAt);
    db.prepare(`
      INSERT INTO operators (id, name, email, password_hash, role, created_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(fieldOperatorId, 'Vikram Rathore', 'field@floodrescue.gov', passwordHash, 'Field Coordinator', createdAt);

    const citizenIds = [];
    const insertCitizen = db.prepare(`
      INSERT INTO citizens (id, full_name, email, phone, password_hash, created_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    CITIZENS.forEach(([name, email, phone]) => {
      const id = uid('cit_');
      citizenIds.push({ id, name, email, phone });
      insertCitizen.run(id, name, email, phone, passwordHash, createdAt);
    });

    const insertCenter = db.prepare(`
      INSERT INTO resource_centers
        (id, center_code, name, latitude, longitude, address, contact, status, created_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Operational', ?, 1)
    `);
    const centers = [
      ['RC-GHY', 'Guwahati Central Depot', 26.152, 91.75, 'GS Road, Guwahati, Assam', '+913612401101'],
      ['RC-PAT', 'Patna Relief Depot', 25.602, 85.133, 'Kankarbagh Road, Patna, Bihar', '+916122402202'],
      ['RC-COK', 'Kochi Supply Hub', 9.972, 76.288, 'Vyttila Junction, Kochi, Kerala', '+914842403303'],
      ['RC-BOM', 'Mumbai Response Depot', 19.068, 72.872, 'LBS Marg, Kurla West, Mumbai', '+912224044404'],
      ['RC-CCU', 'Kolkata Relief Point', 22.558, 88.335, 'Grand Trunk Road, Howrah, West Bengal', '+913324055505'],
      ['RC-MAA', 'Chennai Coastal Depot', 13.008, 80.244, 'Sardar Patel Road, Chennai, Tamil Nadu', '+914424466606'],
      ['RC-CTC', 'Cuttack Relief Depot', 20.469, 85.879, 'Badambadi, Cuttack, Odisha', '+916712407707'],
    ].map(([code, name, lat, lng, address, contact]) => {
      const id = uid('rc_');
      insertCenter.run(id, code, name, lat, lng, address, contact, createdAt);
      return { id, name };
    });

    const insertResource = db.prepare(`
      INSERT INTO resources
        (id, center_id, name, category, quantity, unit, min_threshold, updated_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    const inventoryTemplate = [
      ['Medical kits', 'medical', 120, 'kits', 20],
      ['Drinking water packs', 'water', 850, 'packs', 100],
      ['Emergency food packs', 'food', 600, 'packs', 80],
      ['Thermal blankets', 'blankets', 420, 'blankets', 50],
      ['Diesel fuel', 'fuel', 900, 'litres', 100],
      ['Portable generators', 'equipment', 14, 'units', 2],
    ];
    const depotScale = [1, 0.82, 0.88, 0.94, 1.06, 0.76, 0.7];
    centers.forEach((center, centerIndex) => {
      const scale = depotScale[centerIndex] ?? 0.8;
      for (const [name, category, quantity, unit, min] of inventoryTemplate) {
        insertResource.run(
          uid('res_'),
          center.id,
          name,
          category,
          Math.max(1, Math.round(quantity * scale)),
          unit,
          Math.max(1, Math.round(min * scale)),
          createdAt,
        );
      }
    });

    const insertShelter = db.prepare(`
      INSERT INTO shelters
        (id, shelter_code, name, latitude, longitude, address, capacity, occupancy, status, contact, created_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    [
      ['SH-01', 'Maligaon Govt. Higher Secondary Shelter', 26.1583, 91.6895, 'Maligaon, Guwahati, Assam', 400, 268, 'Open', '+913614001101'],
      ['SH-02', 'Kankarbagh Community Hall Shelter', 25.601, 85.169, 'Kankarbagh, Patna, Bihar', 320, 186, 'Open', '+916124002202'],
      ['SH-03', 'Vyttila Relief Camp', 9.967, 76.32, 'Vyttila, Kochi, Kerala', 280, 152, 'Open', '+914844003303'],
      ['SH-04', 'Kurla Municipal School Shelter', 19.072, 72.879, 'Kurla East, Mumbai, Maharashtra', 350, 241, 'Open', '+912224004404'],
      ['SH-05', 'Behala Cyclone Shelter', 22.499, 88.314, 'Behala, Kolkata, West Bengal', 300, 198, 'Open', '+913324005505'],
      ['SH-06', 'Velachery Corporation Shelter', 12.979, 80.219, 'Velachery, Chennai, Tamil Nadu', 260, 174, 'Open', '+914424006606'],
      ['SH-07', 'Badambadi Relief Camp', 20.476, 85.873, 'Badambadi, Cuttack, Odisha', 240, 132, 'Open', '+916714007707'],
      ['SH-08', 'Dibrugarh Riverside Shelter', 27.48, 94.91, 'Chowkidinghee, Dibrugarh, Assam', 220, 96, 'Open', '+913734008808'],
    ].forEach(([code, name, lat, lng, address, capacity, occupancy, status, contact]) => {
      insertShelter.run(uid('sh_'), code, name, lat, lng, address, capacity, occupancy, status, contact, createdAt);
    });

    const insertTeam = db.prepare(`
      INSERT INTO rescue_teams
        (id, team_code, name, base_lat, base_lng, capacity, status, contact, skills, created_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 'Available', ?, ?, ?, 1)
    `);
    const teamIds = {};
    for (const team of TEAMS) {
      const id = uid('team_');
      teamIds[team.code] = id;
      insertTeam.run(
        id,
        team.code,
        team.name,
        team.lat,
        team.lng,
        team.capacity,
        team.contact,
        team.skills,
        createdAt,
      );
    }

    const insertMember = db.prepare(`
      INSERT INTO team_members (id, team_id, name, role, phone, skills, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    const roles = ['Team lead', 'Medic', 'Boat operator', 'Rescue technician'];
    Object.values(teamIds).forEach((teamId, teamIndex) => {
      for (let i = 0; i < 4; i += 1) {
        const memberName = MEMBER_NAMES[(teamIndex * 4 + i) % MEMBER_NAMES.length];
        insertMember.run(
          uid('mem_'),
          teamId,
          memberName,
          roles[i],
          `+9198130${String(teamIndex + 1).padStart(2, '0')}${String(i + 1).padStart(4, '0')}`,
          i === 1 ? 'First aid,Triage' : 'Rescue,Evacuation',
        );
      }
    });

    const insertVehicle = db.prepare(`
      INSERT INTO vehicles
        (id, vehicle_code, team_id, type, name, registration, capacity, status, created_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Available', ?, 1)
    `);
    for (const [code, teamCode, type, name, registration, capacity] of VEHICLES) {
      insertVehicle.run(uid('veh_'), code, teamIds[teamCode], type, name, registration, capacity, createdAt);
    }

    const insertRequest = db.prepare(`
      INSERT INTO rescue_requests
        (id, request_code, citizen_id, citizen_name, contact_number, latitude, longitude,
         location_label, address_details, people_count, emergency_type, severity, details,
         needs_children, needs_elderly, needs_pregnant, needs_disability, image_path, status,
         priority, cluster_id, created_at, updated_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?, ?, 1)
    `);
    const insertHistory = db.prepare(`
      INSERT INTO request_status_history
        (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
      VALUES (?, ?, ?, ?, 'Citizen', ?, ?, 1)
    `);

    let globalIndex = 0;
    const requestIds = [];
    const pushRequest = (spec) => {
      const citizen = citizenIds[spec.citizenIndex % citizenIds.length];
      const id = uid('req_');
      const code = uniqueCode(db, 'rescue_requests', 'request_code', 'FR', 7);
      const requestCreatedAt = ago(spec.minutesAgo);
      insertRequest.run(
        id,
        code,
        citizen.id,
        citizen.name,
        citizen.phone,
        spec.lat,
        spec.lng,
                `${spec.area}, ${spec.city}`,
        spec.address,
        spec.people,
        spec.type,
        spec.severity,
        spec.detail,
        spec.needsChildren ? 1 : 0,
        spec.needsElderly ? 1 : 0,
        spec.needsPregnant ? 1 : 0,
        spec.needsDisability ? 1 : 0,
        spec.status,
        spec.priority || (spec.severity === 'Critical' ? 'Urgent' : 'Normal'),
        requestCreatedAt,
        requestCreatedAt,
      );
      insertHistory.run(
        uid('hist_'),
        id,
        'Submitted',
        'Demo rescue request submitted through the citizen portal.',
        citizen.name,
        requestCreatedAt,
      );
      requestIds.push(id);
      globalIndex += 1;
    };

    const addresses = [
      'House 12, Lane 4', 'Flat 3B, Shanti Apartments', 'Near Hanuman Mandir', 'House 27, Sector 2',
      'Plot 8, Market Road', 'Behind Govt. Primary School', 'House 41, Block C',
      'Riverside Lane', 'House 5, Main Road', 'Ward 6, low-lying area',
    ];

    ANCHORS.forEach((anchor, anchorIndex) => {
      anchor.offsets.slice(0, anchor.take || anchor.offsets.length).forEach((offset, index) => {
        const type = anchor.types[index];
        const needsVulnerable = index % 3 === 0 || type.includes('Elderly');
        pushRequest({
          area: anchor.area,
          city: anchor.city,
          lat: Number((anchor.lat + offset[0]).toFixed(6)),
          lng: Number((anchor.lng + offset[1]).toFixed(6)),
          address: `${addresses[(anchorIndex * 3 + index) % addresses.length]}, ${anchor.area}`,
          people: anchor.people[index],
          type,
          severity: anchor.severities[index],
          detail: DETAILS[type],
          needsChildren: index % 4 === 1,
          needsElderly: needsVulnerable,
          needsPregnant: index === 5 && anchorIndex % 2 === 0,
          needsDisability: index === 2 && anchorIndex % 2 === 1,
          status: index % 5 === 0 ? 'Submitted' : 'Verified',
          minutesAgo: 45 + globalIndex * 37,
          citizenIndex: globalIndex,
        });
      });
    });

    ISOLATED.forEach((spec, index) => {
      pushRequest({
        area: spec.area,
        city: spec.city,
        lat: spec.lat,
        lng: spec.lng,
        address: `${addresses[(index * 2) % addresses.length]}, ${spec.area}`,
        people: spec.people,
        type: spec.type,
        severity: spec.severity,
        detail: spec.detail,
        needsChildren: index % 2 === 0,
        needsElderly: spec.type.includes('Elderly'),
        needsPregnant: index === 3,
        needsDisability: spec.type.includes('Elderly'),
        status: 'Verified',
        minutesAgo: 130 + index * 52,
        citizenIndex: index + 5,
      });
    });

    return { citizenIds, operatorId, requestIds };
  });

  const seeded = transaction();
  const clustering = runClustering({ radiusKm: 1.2, minPoints: 3 });
  refreshAllClusterScores();

  // Seed one live operation so the dashboard and map show an assigned mission from first load.
  try {
    const generated = generateRecommendations();
    const clusterRecommendation = generated.find((rec) => rec.targetType === 'cluster');
    if (clusterRecommendation) {
      const mission = approveRecommendation(clusterRecommendation.id, 'Ananya Iyer');
      updateMissionStatus(mission.id, 'En Route', {
        operatorName: 'Ananya Iyer',
        note: 'Crew briefed and departed the staging area.',
      });
      updateMissionStatus(mission.id, 'In Progress', {
        operatorName: 'Ananya Iyer',
        note: 'Team on site. Evacuation of priority households underway.',
      });
      db.prepare('UPDATE rescue_missions SET people_rescued = 4, updated_at = ? WHERE id = ?').run(
        nowIso(),
        mission.id,
      );
      db.prepare("DELETE FROM recommendations WHERE status = 'Proposed'").run();
    }
  } catch (error) {
    console.warn('Demo mission seed skipped:', error.message);
  }

  const primaryCitizen = seeded.citizenIds[0];
  const primaryRequests = db
    .prepare('SELECT * FROM rescue_requests WHERE citizen_id = ? ORDER BY created_at ASC LIMIT 2')
    .all(primaryCitizen.id);
  createCitizenNotification({
    citizenId: primaryCitizen.id,
    requestId: primaryRequests[0]?.id || null,
    title: 'DEMO DATA · Welcome to the citizen portal',
    message:
      'This is a seeded demonstration environment. Your sample rescue requests, updates and teams are labelled DEMO DATA.',
  });

  // Every record produced while building the demo scenario is seeded data. Runtime
  // actions after this point create records with is_demo = 0, keeping the two apart.
  db.prepare('UPDATE emergency_clusters SET is_demo = 1').run();
  db.prepare('UPDATE rescue_missions SET is_demo = 1').run();
  db.prepare('UPDATE recommendations SET is_demo = 1').run();
  db.prepare(
    `UPDATE resource_allocations SET is_demo = 1
     WHERE mission_id IN (SELECT id FROM rescue_missions WHERE is_demo = 1)`,
  ).run();
  db.prepare(
    `UPDATE notifications SET is_demo = 1
     WHERE citizen_id IN (SELECT id FROM citizens WHERE is_demo = 1)
        OR operator_id IN (SELECT id FROM operators WHERE is_demo = 1)`,
  ).run();
  db.prepare(
    `UPDATE request_status_history SET is_demo = 1
     WHERE request_id IN (SELECT id FROM rescue_requests WHERE is_demo = 1)`,
  ).run();

  // Close a few older requests so the dashboard shows a realistic completion
  // rate instead of an all-open queue.
  const closedRequests = db
    .prepare("SELECT id FROM rescue_requests WHERE status = 'Verified' ORDER BY created_at ASC LIMIT 4")
    .all();
  closedRequests.forEach((row, index) => {
    const closedAt = ago(35 + index * 25);
    db.prepare("UPDATE rescue_requests SET status = 'Closed', updated_at = ? WHERE id = ?").run(closedAt, row.id);
    db.prepare(`
      INSERT INTO request_status_history
        (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
      VALUES (?, ?, 'Rescued', 'Team reached the household and moved the family to a relief camp.', 'Operator', 'Ananya Iyer', ?, 1)
    `).run(uid('hist_'), row.id, closedAt);
    db.prepare(`
      INSERT INTO request_status_history
        (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
      VALUES (?, ?, 'Closed', 'Family confirmed safe at the camp. Request closed.', 'Operator', 'Ananya Iyer', ?, 1)
    `).run(uid('hist_'), row.id, closedAt);
  });

  // Early-warning feed shown on the public site.
  const insertAlert = db.prepare(`
    INSERT INTO alerts (id, title, level, region, message, action, source, starts_at, ends_at, is_active, created_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 'State Disaster Management Authority', ?, NULL, 1, ?, 1)
  `);
  [
    ['DEMO DATA · Brahmaputra above danger mark at Guwahati', 'Severe', 'Assam · Kamrup & Barpeta',
      'River level is 1.4 m above the danger mark after 36 hours of rain. Low-lying wards are already under water.',
      'Move to the nearest relief camp now. Avoid the GS Road underpass and do not drive through moving water.', 90],
    ['DEMO DATA · Embankment seepage near Patna', 'Warning', 'Bihar · Patna & Saran',
      'Seepage reported along the Gandak embankment. Engineers are on site and evacuation is being prepared.',
      'Keep documents, medicines and drinking water packed. Listen for announcements from the ward officer.', 240],
    ['DEMO DATA · Embankment breach in Howrah', 'Warning', 'West Bengal · Howrah',
      'A breach has been reported in two wards. Boats are operating in the affected area.',
      'Call 112 if water is rising in your home. Do not enter flooded lanes on foot.', 360],
    ['DEMO DATA · Heavy rainfall forecast', 'Watch', 'Kerala · Ernakulam & Alappuzha',
      'The weather office forecasts 120–160 mm of rain over the next 48 hours with strong coastal winds.',
      'Charge phones, store drinking water and avoid riverbanks and beaches.', 720],
  ].forEach(([title, level, region, message, action, minutesAgo]) => {
    insertAlert.run(uid('alrt_'), title, level, region, message, action, ago(minutesAgo), ago(minutesAgo));
  });

  const insertSafety = db.prepare(`
    INSERT INTO safety_checks (id, full_name, phone, latitude, longitude, location_label, status, note, reference, created_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  [
    ['Rohan Mehta', '+919810000101', 26.156, 91.735, 'Zoo Road, Guwahati', 'safe', 'Moved to a relief camp with family.', 45],
    ['Neha Verma', '+919810000105', 26.147, 91.762, 'Chandmari, Guwahati', 'evacuating', 'Leaving by boat with two children.', 18],
    ['Imran Qureshi', '+919810000107', 25.608, 85.141, 'Kankarbagh, Patna', 'safe', 'Upper floor, water not rising.', 140],
    ['Lakshmi Menon', '+919810000109', 9.978, 76.291, 'Vyttila, Kochi', 'need_help', 'Power out, elderly mother needs medicine.', 12],
  ].forEach(([name, phone, lat, lng, label, status, note, minutesAgo]) => {
    insertSafety.run(uid('safe_'), name, phone, lat, lng, label, status, note, uniqueCode(db, 'safety_checks', 'reference', 'SF', 6), ago(minutesAgo));
  });

  // Two seeded requests represent reports filed without an account. They stay
  // trackable with the demo PIN 482913 and can be claimed from the portal.
  const guestRequests = db
    .prepare('SELECT id, status FROM rescue_requests ORDER BY created_at ASC LIMIT 2')
    .all();
  for (const row of guestRequests) {
    db.prepare(
      'UPDATE rescue_requests SET citizen_id = NULL, is_guest = 1, access_pin = ? WHERE id = ?',
    ).run('482913', row.id);
    db.prepare(`
      INSERT INTO request_status_history
        (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
      VALUES (?, ?, ?, 'Reported without an account. Access PIN issued for tracking.', 'System', 'FloodRescue', ?, 1)
    `).run(uid('hist_'), row.id, row.status, nowIso());
  }

  const counts = {
    alerts: db.prepare('SELECT COUNT(*) AS c FROM alerts').get().c,
    safeCheckins: db.prepare('SELECT COUNT(*) AS c FROM safety_checks').get().c,
    requests: db.prepare('SELECT COUNT(*) AS c FROM rescue_requests').get().c,
    clusters: db.prepare('SELECT COUNT(*) AS c FROM emergency_clusters').get().c,
    teams: db.prepare('SELECT COUNT(*) AS c FROM rescue_teams').get().c,
    missions: db.prepare('SELECT COUNT(*) AS c FROM rescue_missions').get().c,
    isolated: db.prepare('SELECT COUNT(*) AS c FROM rescue_requests WHERE cluster_id IS NULL').get().c,
    clustered: clustering.clusteredRequests,
  };
  return counts;
}

function printSummary(counts) {
  console.log('\nFlood Rescue Optimization Platform · DEMO DATA seeded');
  console.log(`  Requests: ${counts.requests} | Clusters: ${counts.clusters} | Isolated: ${counts.isolated}`);
  console.log(`  Teams: ${counts.teams} | Missions: ${counts.missions}`);
  console.log(`  Alerts: ${counts.alerts} | Safety check-ins: ${counts.safeCheckins}`);
  console.log('\nDemo credentials');
  console.log('  Citizen  : rohan@demo.local / demo1234');
  console.log('  Operator : ops@floodrescue.gov / demo1234');
  console.log('  Operator : field@floodrescue.gov / demo1234\n');
}

if (require.main === module) {
  const reset = process.argv.includes('--reset') || process.argv.includes('--force');
  const counts = seedDatabase({ reset, force: reset });
  if (counts) printSummary(counts);
}

module.exports = { seedDatabase, printSummary };

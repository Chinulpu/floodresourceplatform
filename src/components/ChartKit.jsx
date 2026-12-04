import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/**
 * Shared Recharts wrappers. Charts receive already-aggregated API data; nothing
 * in this file invents values, it only formats what the server returned.
 */

const AXIS = {
  stroke: 'rgba(150, 186, 204, 0.55)',
  tick: { fill: 'rgba(172, 204, 220, 0.85)', fontSize: 10 },
};

const GRID = 'rgba(126, 209, 236, 0.1)';

export const CHART_COLORS = {
  cyan: '#3fe0f5',
  turquoise: '#2ee8c4',
  amber: '#ffb454',
  coral: '#ff6f61',
  blue: '#6aa8ff',
  violet: '#a992ff',
  muted: '#7f9fb3',
};

const SEVERITY_COLORS = {
  Critical: CHART_COLORS.coral,
  High: CHART_COLORS.amber,
  Medium: '#f2d16b',
  Low: CHART_COLORS.turquoise,
};

const STAGE_COLORS = {
  Pending: CHART_COLORS.blue,
  Verified: CHART_COLORS.cyan,
  Assigned: CHART_COLORS.amber,
  'In Progress': '#ff9d76',
  Resolved: CHART_COLORS.turquoise,
  Rejected: '#8a6572',
};

function ChartTooltip({ active, payload, label, unit = '' }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div style={{ marginBottom: 3, color: 'rgba(200, 228, 240, 0.85)' }}>{label}</div>
      {payload.map((item) => (
        <div key={item.dataKey || item.name} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span>{item.name}: </span>
          <b style={{ color: '#fff' }}>
            {typeof item.value === 'number' ? item.value.toLocaleString('en-IN') : item.value}
            {unit}
          </b>
        </div>
      ))}
    </div>
  );
}

function shortDate(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export function DemandTrendChart({ data = [] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="demandFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART_COLORS.cyan} stopOpacity={0.45} />
            <stop offset="100%" stopColor={CHART_COLORS.cyan} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDate} tick={AXIS.tick} axisLine={{ stroke: AXIS.stroke }} tickLine={false} />
        <YAxis allowDecimals={false} tick={AXIS.tick} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTooltip />} />
        <Area
          type="monotone"
          dataKey="requests"
          name="Requests"
          stroke={CHART_COLORS.cyan}
          strokeWidth={2}
          fill="url(#demandFill)"
          dot={{ r: 2, fill: CHART_COLORS.cyan, strokeWidth: 0 }}
          activeDot={{ r: 4 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function PriorityChart({ data = [] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="severity" tick={AXIS.tick} axisLine={{ stroke: AXIS.stroke }} tickLine={false} />
        <YAxis allowDecimals={false} tick={AXIS.tick} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(63, 224, 245, 0.06)' }} />
        <Bar dataKey="count" name="Requests" radius={[6, 6, 0, 0]} maxBarSize={54}>
          {data.map((entry) => (
            <Cell key={entry.severity} fill={SEVERITY_COLORS[entry.severity] || CHART_COLORS.cyan} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StageDonut({ data = [] }) {
  const filtered = data.filter((item) => Number(item.count) > 0);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Tooltip content={<ChartTooltip />} />
        <Pie
          data={filtered}
          dataKey="count"
          nameKey="stage"
          innerRadius="58%"
          outerRadius="82%"
          paddingAngle={2}
          stroke="rgba(3, 14, 23, 0.9)"
          strokeWidth={2}
        >
          {filtered.map((entry) => (
            <Cell key={entry.stage} fill={STAGE_COLORS[entry.stage] || CHART_COLORS.cyan} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

export function StageLegend({ data = [] }) {
  return (
    <div className="chart-legend">
      {data.map((entry) => (
        <span key={entry.stage}>
          <i style={{ background: STAGE_COLORS[entry.stage] || CHART_COLORS.cyan }} />
          {entry.stage} · {entry.count}
        </span>
      ))}
    </div>
  );
}

export function ClusterDemandChart({ data = [] }) {
  const rows = data.slice(0, 8).map((cluster) => ({
    ...cluster,
    shortName: String(cluster.name || '').split(',')[0],
  }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 0 }}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" allowDecimals={false} tick={AXIS.tick} axisLine={false} tickLine={false} />
        <YAxis
          type="category"
          dataKey="shortName"
          width={104}
          tick={AXIS.tick}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(63, 224, 245, 0.06)' }} />
        <Bar dataKey="requestCount" name="Requests" radius={[0, 6, 6, 0]} maxBarSize={18} fill={CHART_COLORS.cyan} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ResourceChart({ data = [] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="category" tick={AXIS.tick} axisLine={{ stroke: AXIS.stroke }} tickLine={false} />
        <YAxis tick={AXIS.tick} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(63, 224, 245, 0.06)' }} />
        <Bar dataKey="quantity" name="Units" radius={[6, 6, 0, 0]} maxBarSize={46} fill={CHART_COLORS.turquoise} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TeamMissionChart({ data = [] }) {
  const rows = data.slice(0, 8).map((team) => ({
    ...team,
    shortName: String(team.name || '').split(' ').slice(0, 2).join(' '),
  }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="shortName" tick={{ ...AXIS.tick, fontSize: 9 }} axisLine={{ stroke: AXIS.stroke }} tickLine={false} interval={0} angle={-18} textAnchor="end" height={48} />
        <YAxis allowDecimals={false} tick={AXIS.tick} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(63, 224, 245, 0.06)' }} />
        <Bar dataKey="missions" name="Missions" radius={[5, 5, 0, 0]} maxBarSize={28} fill={CHART_COLORS.blue} />
        <Bar dataKey="completedMissions" name="Completed" radius={[5, 5, 0, 0]} maxBarSize={28} fill={CHART_COLORS.turquoise} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TypeDemandChart({ data = [] }) {
  const rows = data.slice(0, 7).map((row) => ({
    ...row,
    short: String(row.type || '').replace('Elderly or disabled person requiring assistance', 'Vulnerable person'),
  }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 0 }}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" allowDecimals={false} tick={AXIS.tick} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="short" width={128} tick={{ ...AXIS.tick, fontSize: 9 }} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(63, 224, 245, 0.06)' }} />
        <Bar dataKey="count" name="Requests" radius={[0, 5, 5, 0]} maxBarSize={16} fill={CHART_COLORS.violet} />
      </BarChart>
    </ResponsiveContainer>
  );
}

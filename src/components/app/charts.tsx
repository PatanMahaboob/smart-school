"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Validated reference palette (dataviz skill, light mode): slot 1 blue, slot 2 orange.
export const SERIES = ["#257de0", "#f47230"];
const AXIS = { fontSize: 11, fill: "#64748b" };
const GRID = "#e2e8f0";
const tooltipStyle = { borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12, boxShadow: "0 4px 12px rgb(0 0 0 / 0.08)" };

type Fmt = (v: number) => string;

export function ChartBox({ title, sub, children, table }: { title: string; sub?: string; children: React.ReactNode; table?: { head: string[]; rows: (string | number)[][] } }) {
  return (
    <figure className="card p-4">
      <figcaption className="mb-3">
        <p className="font-semibold text-slate-900">{title}</p>
        {sub && <p className="text-xs text-slate-500">{sub}</p>}
      </figcaption>
      <div className="h-64">{children}</div>
      {table && (
        <details className="mt-2 text-xs text-slate-600">
          <summary className="cursor-pointer text-slate-500">View as table</summary>
          <table className="mt-2 w-full">
            <thead><tr>{table.head.map((h) => <th key={h} className="py-1 text-left font-medium">{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i} className="border-t border-slate-100">{r.map((c, j) => <td key={j} className="py-1 tabular-nums">{c}</td>)}</tr>)}</tbody>
          </table>
        </details>
      )}
    </figure>
  );
}

export function SimpleBar({ data, x, y, name, fmt = (v) => String(v), color = SERIES[0] }: { data: object[]; x: string; y: string; name: string; fmt?: Fmt; color?: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={fmt} width={56} />
        <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={tooltipStyle} formatter={(v) => [fmt(Number(v)), name]} />
        <Bar dataKey={y} name={name} fill={color} radius={[4, 4, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SimpleLine({ data, x, y, name, fmt = (v) => String(v), domain }: { data: object[]; x: string; y: string; name: string; fmt?: Fmt; domain?: [number, number] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={20} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={fmt} width={48} domain={domain} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [fmt(Number(v)), name]} cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} />
        <Line type="monotone" dataKey={y} name={name} stroke={SERIES[0]} strokeWidth={2} dot={{ r: 0 }} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Two measures on the SAME unit (%) only — never a dual axis. */
export function PairedBar({ data, x, a, b, fmt = (v) => String(v) }: { data: object[]; x: string; a: { key: string; name: string }; b: { key: string; name: string }; fmt?: Fmt }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={{ ...AXIS, fontSize: 10 }} tickLine={false} axisLine={{ stroke: GRID }} interval={0} angle={-20} textAnchor="end" height={50} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={fmt} width={44} domain={[0, 100]} />
        <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={tooltipStyle} formatter={(v, n) => [fmt(Number(v)), String(n)]} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#334155" }} />
        <Bar dataKey={a.key} name={a.name} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={22} />
        <Bar dataKey={b.key} name={b.name} fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

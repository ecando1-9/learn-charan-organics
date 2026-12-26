"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ChartDataPoint = {
  month: string;
  revenue: number;
  enrollments: number;
};

export function RevenueChart({ data }: { data?: ChartDataPoint[] }) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-forest/15 dark:border-white/15 text-sm font-semibold text-ink/50 dark:text-cream/50">
        No confirmed revenue recorded yet.
      </div>
    );
  }

  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <defs>
            <linearGradient id="revenue" x1="0" x2="0" y1="0" y2="1">
              <stop offset="5%" stopColor="#2f7d4f" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#2f7d4f" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#dbe6d5" strokeOpacity={0.5} />
          <XAxis dataKey="month" tick={{ fontSize: 12 }} />
          <YAxis
            tick={{ fontSize: 12 }}
            tickFormatter={(v) => `₹${Number(v).toLocaleString("en-IN")}`}
          />
          <Tooltip
            formatter={(value: any) => [
              `₹${Number(value).toLocaleString("en-IN")}`,
              "Revenue",
            ]}
          />
          <Area
            type="monotone"
            dataKey="revenue"
            stroke="#2f7d4f"
            fill="url(#revenue)"
            strokeWidth={3}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EnrollmentChart({ data }: { data?: ChartDataPoint[] }) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-forest/15 dark:border-white/15 text-sm font-semibold text-ink/50 dark:text-cream/50">
        No confirmed enrollments recorded yet.
      </div>
    );
  }

  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#dbe6d5" strokeOpacity={0.5} />
          <XAxis dataKey="month" tick={{ fontSize: 12 }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
          <Tooltip
            formatter={(value: any) => [`${value} Orders`, "Approved Sales"]}
          />
          <Bar dataKey="enrollments" fill="#bd6b42" radius={[8, 8, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

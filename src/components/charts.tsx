import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";

import { EmptyState, Panel } from "@/components/common";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import type { Row } from "@/lib/db";

type Series = { key: string; label: string; color?: string };
type Props = {
  title: string;
  description?: string;
  data: Row[] | undefined;
  xKey: string;
  series: Series[];
  kind?: "bar" | "area" | "pie";
  loading?: boolean;
  unit?: string;
  className?: string;
};

const PALETTE = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export function ChartCard({ title, description, data, xKey, series, kind = "bar", loading, unit, className }: Props) {
  const config: ChartConfig = Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: s.color ?? PALETTE[i % PALETTE.length] ?? "var(--chart-1)" }]));
  const first = series[0];
  const hasData = !!data?.length && !!first && data.some((d) => series.some((s) => Number(d[s.key] ?? 0) > 0));
  return (
    <Panel title={title} {...(description ? { description } : {})} {...(className ? { className } : {})}>
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : !hasData || !first ? (
        <EmptyState title="No data yet" text="This chart fills in as records are added." />
      ) : (
        <ChartContainer config={config} className="h-64 w-full">
          {kind === "pie" ? (
            <PieChart>
              <ChartTooltip content={<ChartTooltipContent nameKey={xKey} hideLabel />} />
              <Pie data={data} dataKey={first.key} nameKey={xKey} innerRadius={55} outerRadius={90} paddingAngle={2} strokeWidth={0}>
                {data?.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
              </Pie>
              <ChartLegend content={<ChartLegendContent nameKey={xKey} />} />
            </PieChart>
          ) : kind === "area" ? (
            <AreaChart data={data} margin={{ left: -12, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey={xKey} tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} {...(unit ? { unit } : {})} width={52} />
              <ChartTooltip content={<ChartTooltipContent />} />
              {series.map((s) => (
                <Area key={s.key} dataKey={s.key} type="monotone" stroke={`var(--color-${s.key})`} fill={`var(--color-${s.key})`} fillOpacity={0.18} strokeWidth={2} />
              ))}
            </AreaChart>
          ) : (
            <BarChart data={data} margin={{ left: -12, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey={xKey} tickLine={false} axisLine={false} tickMargin={8} interval={0} tickFormatter={(v: string) => (String(v).length > 12 ? `${String(v).slice(0, 11)}…` : String(v))} />
              <YAxis tickLine={false} axisLine={false} {...(unit ? { unit } : {})} width={52} />
              <ChartTooltip content={<ChartTooltipContent />} />
              {series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
              {series.map((s) => (
                <Bar key={s.key} dataKey={s.key} fill={`var(--color-${s.key})`} radius={[6, 6, 0, 0]} maxBarSize={44} />
              ))}
            </BarChart>
          )}
        </ChartContainer>
      )}
    </Panel>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DailyStatDTO } from "@/hooks/use-stats";
import {
  type HistoryMetricMode,
  type HistoryRange,
  useDashboardStore,
} from "@/stores/use-dashboard-store";
import { formatBytes, formatCount, formatShortDate } from "./stats-format";

interface DailyHistoryChartProps {
  daily: DailyStatDTO[];
}

const SEVEN_DAYS = 7;

/** Persistent 7-day / 30-day daily traffic and operation bar chart. */
export function DailyHistoryChart({ daily }: DailyHistoryChartProps) {
  const t = useTranslations("dashboard");
  const range = useDashboardStore((state) => state.historyRange);
  const metric = useDashboardStore((state) => state.historyMetric);
  const setRange = useDashboardStore((state) => state.setHistoryRange);
  const setMetric = useDashboardStore((state) => state.setHistoryMetric);

  const bytesConfig = {
    bytesIn: { label: t("ingress"), color: "var(--chart-1)" },
    bytesOut: { label: t("egress"), color: "var(--chart-2)" },
  } satisfies ChartConfig;

  const opsConfig = {
    gets: { label: t("reads"), color: "var(--chart-2)" },
    puts: { label: t("writes"), color: "var(--chart-1)" },
    deletes: { label: t("deletes"), color: "var(--chart-3)" },
  } satisfies ChartConfig;

  const visible =
    range === "7d"
      ? daily.slice(Math.max(0, daily.length - SEVEN_DAYS))
      : daily;

  const chartData = visible.map((day) => ({
    ...day,
    label: formatShortDate(day.date),
  }));

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <CardTitle className="text-lg">{t("dailyHistory")}</CardTitle>
          <CardDescription className="text-base">
            {t("dailyHistoryDesc")}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            value={metric}
            onValueChange={(v) => setMetric(v as HistoryMetricMode)}
          >
            <TabsList>
              <TabsTrigger value="bytes" className="text-sm">
                {t("bytes")}
              </TabsTrigger>
              <TabsTrigger value="ops" className="text-sm">
                {t("operations")}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <Tabs
            value={range}
            onValueChange={(v) => setRange(v as HistoryRange)}
          >
            <TabsList>
              <TabsTrigger value="7d" className="text-sm">
                {t("last7d")}
              </TabsTrigger>
              <TabsTrigger value="30d" className="text-sm">
                {t("last30d")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        <ChartContainer
          config={metric === "bytes" ? bytesConfig : opsConfig}
          className="h-[260px] w-full text-sm"
        >
          <BarChart data={chartData} margin={{ left: 4, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval={range === "7d" ? 0 : "preserveStartEnd"}
              minTickGap={range === "30d" ? 20 : 0}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={78}
              tickFormatter={(value: number) =>
                metric === "bytes" ? formatBytes(value) : formatCount(value)
              }
            />
            <ChartTooltip
              cursor={false}
              content={
                <ChartTooltipContent
                  className="text-sm"
                  formatter={(value, name) => (
                    <div className="flex flex-1 items-center justify-between gap-4">
                      <span className="text-muted-foreground">{name}</span>
                      <span className="font-mono font-medium tabular-nums">
                        {metric === "bytes"
                          ? formatBytes(Number(value))
                          : formatCount(Number(value))}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />

            {metric === "bytes" ? (
              <>
                <Bar
                  dataKey="bytesIn"
                  fill="var(--color-bytesIn)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="bytesOut"
                  fill="var(--color-bytesOut)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </>
            ) : (
              <>
                <Bar
                  dataKey="gets"
                  stackId="ops"
                  fill="var(--color-gets)"
                  radius={[0, 0, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="puts"
                  stackId="ops"
                  fill="var(--color-puts)"
                  radius={[0, 0, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="deletes"
                  stackId="ops"
                  fill="var(--color-deletes)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </>
            )}
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

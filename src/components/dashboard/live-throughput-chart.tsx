"use client";

import { useTranslations } from "next-intl";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  Card,
  CardAction,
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
import type { LivePointDTO } from "@/hooks/use-stats";
import {
  type LiveMetricMode,
  useDashboardStore,
} from "@/stores/use-dashboard-store";
import { formatRate, formatTimeTick } from "./stats-format";

interface LiveThroughputChartProps {
  series: LivePointDTO[];
}

/** Rolling 60-second real-time area chart for bandwidth and operation rates. */
export function LiveThroughputChart({ series }: LiveThroughputChartProps) {
  const t = useTranslations("dashboard");
  const mode = useDashboardStore((state) => state.liveMetric);
  const setMode = useDashboardStore((state) => state.setLiveMetric);

  const bandwidthConfig = {
    bytesIn: { label: t("ingress"), color: "var(--chart-1)" },
    bytesOut: { label: t("egress"), color: "var(--chart-2)" },
  } satisfies ChartConfig;

  const opsConfig = {
    reads: { label: t("reads"), color: "var(--chart-2)" },
    writes: { label: t("writes"), color: "var(--chart-1)" },
    deletes: { label: t("deletes"), color: "var(--chart-3)" },
  } satisfies ChartConfig;

  const chartData = series.map((pt) => ({
    ...pt,
    timeLabel: formatTimeTick(pt.timestamp),
  }));

  return (
    <Card>
      <CardHeader className="border-b pb-4">
        <CardTitle className="text-lg">{t("liveThroughput")}</CardTitle>
        <CardDescription className="text-base">
          {t("liveThroughputDesc")}
        </CardDescription>
        <CardAction>
          <Tabs
            value={mode}
            onValueChange={(v) => setMode(v as LiveMetricMode)}
          >
            <TabsList>
              <TabsTrigger value="bandwidth" className="text-sm">
                {t("bandwidth")}
              </TabsTrigger>
              <TabsTrigger value="ops" className="text-sm">
                {t("operations")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>

      <CardContent className="pt-4">
        <ChartContainer
          config={mode === "bandwidth" ? bandwidthConfig : opsConfig}
          className="h-[260px] w-full text-sm"
        >
          <AreaChart data={chartData} margin={{ left: 4, right: 8, top: 8 }}>
            <defs>
              <linearGradient id="fillChart1" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--chart-1)"
                  stopOpacity={0.35}
                />
                <stop
                  offset="95%"
                  stopColor="var(--chart-1)"
                  stopOpacity={0.02}
                />
              </linearGradient>
              <linearGradient id="fillChart2" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--chart-2)"
                  stopOpacity={0.35}
                />
                <stop
                  offset="95%"
                  stopColor="var(--chart-2)"
                  stopOpacity={0.02}
                />
              </linearGradient>
              <linearGradient id="fillChart3" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--chart-3)"
                  stopOpacity={0.35}
                />
                <stop
                  offset="95%"
                  stopColor="var(--chart-3)"
                  stopOpacity={0.02}
                />
              </linearGradient>
            </defs>

            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="timeLabel"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={40}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={86}
              tickFormatter={(value: number) =>
                mode === "bandwidth" ? formatRate(value) : String(value)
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
                        {mode === "bandwidth"
                          ? formatRate(Number(value))
                          : `${value}/s`}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />

            {mode === "bandwidth" ? (
              <>
                <Area
                  dataKey="bytesIn"
                  type="monotone"
                  fill="url(#fillChart1)"
                  stroke="var(--color-bytesIn)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                <Area
                  dataKey="bytesOut"
                  type="monotone"
                  fill="url(#fillChart2)"
                  stroke="var(--color-bytesOut)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </>
            ) : (
              <>
                <Area
                  dataKey="reads"
                  type="monotone"
                  fill="url(#fillChart2)"
                  stroke="var(--color-reads)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                <Area
                  dataKey="writes"
                  type="monotone"
                  fill="url(#fillChart1)"
                  stroke="var(--color-writes)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                <Area
                  dataKey="deletes"
                  type="monotone"
                  fill="url(#fillChart3)"
                  stroke="var(--color-deletes)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </>
            )}
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

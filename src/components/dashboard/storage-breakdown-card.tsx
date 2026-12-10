"use client";

import { useTranslations } from "next-intl";
import { Cell, Pie, PieChart } from "recharts";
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
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BucketStatDTO, ContentTypeStatDTO } from "@/hooks/use-stats";
import {
  type BreakdownMode,
  useDashboardStore,
} from "@/stores/use-dashboard-store";
import { formatBytes, formatCount } from "./stats-format";

interface StorageBreakdownCardProps {
  buckets: BucketStatDTO[];
  contentTypes: ContentTypeStatDTO[];
  totalSize: number;
  totalObjects: number;
}

const CHART_PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

const MAX_SLICES = 5;

interface SliceItem {
  name: string;
  size: number;
  objects: number;
  fill: string;
}

function buildSlices(
  items: Array<{ name: string; size: number; objects: number }>,
  otherLabel: string,
): SliceItem[] {
  const nonEmpty = items.filter((item) => item.size > 0 || item.objects > 0);
  if (nonEmpty.length <= MAX_SLICES) {
    return nonEmpty.map((item, idx) => ({
      ...item,
      fill: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));
  }

  // Keep any pre-existing "Other" entry in the rolled-up overflow bucket so
  // we never emit duplicate "Other" slices or React key collisions.
  const regular = nonEmpty.filter((item) => item.name !== otherLabel);
  const existingOther = nonEmpty.filter((item) => item.name === otherLabel);
  const head = regular.slice(0, MAX_SLICES - 1);
  const tail = [...regular.slice(MAX_SLICES - 1), ...existingOther];
  const other = tail.reduce(
    (acc, item) => ({
      name: otherLabel,
      size: acc.size + item.size,
      objects: acc.objects + item.objects,
    }),
    { name: otherLabel, size: 0, objects: 0 },
  );

  return [...head, other].map((item, idx) => ({
    ...item,
    fill: CHART_PALETTE[idx % CHART_PALETTE.length],
  }));
}

/** Donut chart breakdown of stored bytes and object counts by bucket or MIME type. */
export function StorageBreakdownCard({
  buckets,
  contentTypes,
  totalSize,
  totalObjects,
}: StorageBreakdownCardProps) {
  const t = useTranslations("dashboard");
  const mode = useDashboardStore((state) => state.breakdownMode);
  const setMode = useDashboardStore((state) => state.setBreakdownMode);

  const otherLabel = t("other");
  const slices =
    mode === "buckets"
      ? buildSlices(
          buckets.map((b) => ({
            name: b.name,
            size: b.size,
            objects: b.objects,
          })),
          otherLabel,
        )
      : buildSlices(
          contentTypes.map((c) => ({
            name: c.category,
            size: c.size,
            objects: c.objects,
          })),
          otherLabel,
        );

  const chartConfig = slices.reduce<ChartConfig>((acc, slice) => {
    acc[slice.name] = { label: slice.name, color: slice.fill };
    return acc;
  }, {});

  return (
    <Card>
      <CardHeader className="border-b pb-4">
        <CardTitle className="text-lg">{t("storageBreakdown")}</CardTitle>
        <CardDescription className="text-base">
          {t("storageBreakdownDesc")}
        </CardDescription>
        <CardAction>
          <Tabs value={mode} onValueChange={(v) => setMode(v as BreakdownMode)}>
            <TabsList>
              <TabsTrigger value="buckets" className="text-sm">
                {t("byBucket")}
              </TabsTrigger>
              <TabsTrigger value="types" className="text-sm">
                {t("byType")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>

      <CardContent className="pt-4">
        {slices.length === 0 ? (
          <div className="flex h-[260px] items-center justify-center text-base text-muted-foreground">
            {t("noObjects")}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-[210px_1fr]">
            <div className="relative">
              <ChartContainer
                config={chartConfig}
                className="mx-auto aspect-square max-h-[240px] text-sm"
              >
                <PieChart>
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        hideLabel
                        className="text-sm"
                        formatter={(value, name, item) => {
                          const payload = item.payload as SliceItem;
                          return (
                            <div className="flex flex-1 items-center justify-between gap-4">
                              <span className="text-muted-foreground">
                                {name}
                              </span>
                              <span className="font-mono font-medium tabular-nums">
                                {formatBytes(Number(value))} (
                                {formatCount(payload.objects)})
                              </span>
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  <Pie
                    data={slices}
                    dataKey="size"
                    nameKey="name"
                    innerRadius={64}
                    outerRadius={96}
                    strokeWidth={2}
                    paddingAngle={2}
                    isAnimationActive={false}
                  >
                    {slices.map((slice) => (
                      <Cell key={slice.name} fill={slice.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-semibold tabular-nums">
                  {formatBytes(totalSize)}
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {formatCount(totalObjects)} {t("objects").toLowerCase()}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {slices.map((slice) => (
                <div
                  key={slice.name}
                  className="flex items-center justify-between gap-3 text-base"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="size-3 shrink-0 rounded-sm"
                      style={{ backgroundColor: slice.fill }}
                    />
                    <span className="truncate font-medium">{slice.name}</span>
                  </div>
                  <div className="shrink-0 text-right font-mono text-sm text-muted-foreground tabular-nums">
                    <div className="text-foreground">
                      {formatBytes(slice.size)}
                    </div>
                    <div>
                      {formatCount(slice.objects)} {t("objects").toLowerCase()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

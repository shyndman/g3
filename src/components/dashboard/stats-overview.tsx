"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useStats, useStatsStream } from "@/hooks/use-stats";
import { useDashboardStore } from "@/stores/use-dashboard-store";
import { DailyHistoryChart } from "./daily-history-chart";
import { KpiCards } from "./kpi-cards";
import { LiveStatusBar } from "./live-status-bar";
import { LiveThroughputChart } from "./live-throughput-chart";
import { StorageBreakdownCard } from "./storage-breakdown-card";
import { StoragePoolCard } from "./storage-pool-card";

const SKELETON_CARD_IDS = [
  "live",
  "req",
  "objects",
  "accounts",
  "today",
  "all-time",
] as const;

function StatsOverviewSkeleton() {
  return (
    <div className="mb-6 space-y-6">
      <div className="flex h-[46px] items-center justify-between rounded-xl border bg-card px-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
        <Skeleton className="h-7 w-20" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {SKELETON_CARD_IDS.map((id) => (
          <Card key={id} className="gap-2 py-4">
            <CardHeader className="pb-1">
              <Skeleton className="h-3.5 w-28" />
            </CardHeader>
            <CardContent className="space-y-2">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-3.5 w-40" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="border-b pb-4">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-56" />
          </CardHeader>
          <CardContent className="pt-4">
            <Skeleton className="h-[240px] w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="border-b pb-4">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-56" />
          </CardHeader>
          <CardContent className="pt-4">
            <Skeleton className="h-[240px] w-full" />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="border-b pb-4">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="border-b pb-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
          </CardHeader>
          <CardContent className="pt-4">
            <Skeleton className="h-[220px] w-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Live telemetry, throughput, daily history, and storage overview dashboard. */
export function StatsOverview() {
  const paused = useDashboardStore((state) => state.livePaused);
  const togglePaused = useDashboardStore((state) => state.toggleLivePaused);

  const { data, isLoading } = useStats(paused);
  const streamStatus = useStatsStream(paused);

  if (isLoading || !data) {
    return <StatsOverviewSkeleton />;
  }

  return (
    <div className="mb-6 space-y-6">
      <LiveStatusBar
        status={streamStatus}
        paused={paused}
        uptimeSeconds={data.uptimeSeconds}
        activeUploads={data.activeUploads}
        activeDownloads={data.activeDownloads}
        onTogglePause={togglePaused}
      />

      <KpiCards data={data} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <LiveThroughputChart series={data.liveSeries} />
        <DailyHistoryChart daily={data.daily} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <StoragePoolCard
          poolUsage={data.poolUsage}
          poolLimit={data.poolLimit}
          accounts={data.accountBreakdown}
        />
        <StorageBreakdownCard
          buckets={data.bucketBreakdown}
          contentTypes={data.contentTypeBreakdown}
          totalSize={data.totalSize}
          totalObjects={data.objects}
        />
      </div>
    </div>
  );
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";

const STATS_QUERY_KEY = ["stats"] as const;
const LIVE_WINDOW_POINTS = 60;
const SNAPSHOT_REFETCH_MS = 30_000;

export interface TrafficTotalsDTO {
  bytesIn: number;
  bytesOut: number;
  puts: number;
  gets: number;
  deletes: number;
  errors: number;
}

export interface LivePointDTO {
  timestamp: number;
  bytesIn: number;
  bytesOut: number;
  reads: number;
  writes: number;
  deletes: number;
  errors: number;
}

export interface DailyStatDTO extends TrafficTotalsDTO {
  date: string;
}

export interface BucketStatDTO {
  id: string;
  name: string;
  objects: number;
  size: number;
}

export interface DriveAccountStatDTO {
  id: string;
  email: string;
  status: string;
  storageUsage: number;
  storageLimit: number;
  g3Usage: number;
  dailyBytes: number;
  dailyLimit: number;
}

export interface ContentTypeStatDTO {
  category: string;
  objects: number;
  size: number;
}

export interface StatsDTO {
  buckets: number;
  objects: number;
  totalSize: number;
  accounts: number;
  connectedAccounts: number;
  poolUsage: number;
  poolLimit: number;
  uptimeSeconds: number;
  activeUploads: number;
  activeDownloads: number;
  bytesInPerSec: number;
  bytesOutPerSec: number;
  opsPerSec: number;
  today: TrafficTotalsDTO;
  allTime: TrafficTotalsDTO;
  liveSeries: LivePointDTO[];
  daily: DailyStatDTO[];
  bucketBreakdown: BucketStatDTO[];
  accountBreakdown: DriveAccountStatDTO[];
  contentTypeBreakdown: ContentTypeStatDTO[];
}

export interface StreamTickDTO {
  point: LivePointDTO;
  activeUploads: number;
  activeDownloads: number;
  uptimeSeconds: number;
  bytesInPerSec: number;
  bytesOutPerSec: number;
  opsPerSec: number;
  buckets: number;
  objects: number;
  totalSize: number;
  today: TrafficTotalsDTO;
  allTime: TrafficTotalsDTO;
}

export type StreamStatus = "connecting" | "live" | "paused" | "reconnecting";

async function request<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Request failed.");
  return body as T;
}

/** Fetches the full dashboard stats snapshot and refreshes breakdowns periodically. */
export function useStats(paused = false) {
  return useQuery({
    queryKey: STATS_QUERY_KEY,
    queryFn: () => request<StatsDTO>("/api/stats"),
    refetchInterval: paused ? false : SNAPSHOT_REFETCH_MS,
  });
}

function mergeStreamTick(prev: StatsDTO, tick: StreamTickDTO): StatsDTO {
  const series = prev.liveSeries.filter(
    (p) => p.timestamp !== tick.point.timestamp,
  );
  series.push(tick.point);
  const trimmed =
    series.length > LIVE_WINDOW_POINTS
      ? series.slice(series.length - LIVE_WINDOW_POINTS)
      : series;

  const daily = prev.daily.map((day, idx) =>
    idx === prev.daily.length - 1 ? { ...day, ...tick.today } : day,
  );

  return {
    ...prev,
    buckets: tick.buckets,
    objects: tick.objects,
    totalSize: tick.totalSize,
    uptimeSeconds: tick.uptimeSeconds,
    activeUploads: tick.activeUploads,
    activeDownloads: tick.activeDownloads,
    bytesInPerSec: tick.bytesInPerSec,
    bytesOutPerSec: tick.bytesOutPerSec,
    opsPerSec: tick.opsPerSec,
    today: tick.today,
    allTime: tick.allTime,
    liveSeries: trimmed,
    daily,
  };
}

/**
 * Subscribes to the 1-second SSE telemetry stream and merges live ticks into
 * the TanStack Query stats cache so all dashboard components stay in sync.
 */
export function useStatsStream(paused: boolean): StreamStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StreamStatus>(
    paused ? "paused" : "connecting",
  );

  useEffect(() => {
    if (paused) {
      setStatus("paused");
      logger.info("[dashboard] live telemetry stream paused by user");
      return;
    }

    setStatus("connecting");
    logger.info("[dashboard] opening SSE telemetry stream /api/stats/stream");

    const source = new EventSource("/api/stats/stream");

    source.onopen = () => {
      setStatus("live");
      logger.info("[dashboard] SSE telemetry stream connected");
    };

    const handleTick = (event: MessageEvent<string>) => {
      const tick = JSON.parse(event.data) as StreamTickDTO;
      queryClient.setQueryData<StatsDTO>(STATS_QUERY_KEY, (prev) =>
        prev ? mergeStreamTick(prev, tick) : prev,
      );
    };

    source.addEventListener("tick", handleTick);

    source.onerror = () => {
      setStatus("reconnecting");
      logger.warn("[dashboard] SSE telemetry stream interrupted, reconnecting");
    };

    return () => {
      source.removeEventListener("tick", handleTick);
      source.close();
      logger.debug("[dashboard] closed SSE telemetry stream");
    };
  }, [paused, queryClient]);

  return status;
}

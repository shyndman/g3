"use client";

import {
  Activity01Icon,
  CloudUploadIcon,
  Database01Icon,
  Folder01Icon,
  Layers01Icon,
  Pulse01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PopNumber } from "@/components/ui/pop-number";
import type { StatsDTO } from "@/hooks/use-stats";
import {
  formatBytes,
  formatCount,
  formatOpsRate,
  formatRate,
} from "./stats-format";

interface KpiCardsProps {
  data: StatsDTO;
}

interface KpiCardItem {
  id: string;
  label: string;
  value: string;
  sublabel: string;
  icon: IconSvgElement;
}

/** Primary live, daily, all-time, and inventory KPI cards. */
export function KpiCards({ data }: KpiCardsProps) {
  const t = useTranslations("dashboard");

  const todayOps = data.today.puts + data.today.gets + data.today.deletes;
  const allTimeOps =
    data.allTime.puts + data.allTime.gets + data.allTime.deletes;
  const liveThroughput = data.bytesInPerSec + data.bytesOutPerSec;

  const cards: KpiCardItem[] = [
    {
      id: "live-throughput",
      label: t("liveThroughput"),
      value: formatRate(liveThroughput),
      sublabel: `↑ ${formatRate(data.bytesInPerSec)} · ↓ ${formatRate(data.bytesOutPerSec)}`,
      icon: Pulse01Icon,
    },
    {
      id: "req-rate",
      label: t("requestsPerSec"),
      value: formatOpsRate(data.opsPerSec),
      sublabel: `${formatCount(data.today.errors)} ${t("errors").toLowerCase()} ${t("today")}`,
      icon: Activity01Icon,
    },
    {
      id: "objects",
      label: t("objects"),
      value: formatCount(data.objects),
      sublabel: `${formatBytes(data.totalSize)} · ${data.buckets} ${t("buckets").toLowerCase()}`,
      icon: Database01Icon,
    },
    {
      id: "accounts",
      label: t("accounts"),
      value: `${data.connectedAccounts}/${data.accounts}`,
      sublabel: `${t("connected")} · ${formatBytes(data.poolUsage)}`,
      icon: Folder01Icon,
    },
    {
      id: "today",
      label: t("todayTraffic"),
      value: formatBytes(data.today.bytesIn + data.today.bytesOut),
      sublabel: `↑ ${formatBytes(data.today.bytesIn)} · ↓ ${formatBytes(data.today.bytesOut)} · ${formatCount(todayOps)} ${t("opsCount")}`,
      icon: CloudUploadIcon,
    },
    {
      id: "all-time",
      label: t("allTimeTraffic"),
      value: formatBytes(data.allTime.bytesIn + data.allTime.bytesOut),
      sublabel: `↑ ${formatBytes(data.allTime.bytesIn)} · ↓ ${formatBytes(data.allTime.bytesOut)} · ${formatCount(allTimeOps)} ${t("opsCount")}`,
      icon: Layers01Icon,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <Card key={card.id} className="gap-2 py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {card.label}
            </CardTitle>
            <HugeiconsIcon
              icon={card.icon}
              className="size-4 text-muted-foreground"
            />
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-semibold tracking-tight tabular-nums">
              <PopNumber value={card.value} />
            </div>
            <p className="truncate text-xs text-muted-foreground tabular-nums">
              {card.sublabel}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

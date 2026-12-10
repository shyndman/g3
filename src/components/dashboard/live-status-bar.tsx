"use client";

import {
  CloudDownloadIcon,
  CloudUploadIcon,
  PauseIcon,
  PlayIcon,
  Time01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PopNumber } from "@/components/ui/pop-number";
import type { StreamStatus } from "@/hooks/use-stats";
import { cn } from "@/lib/utils";
import { formatUptime } from "./stats-format";

interface LiveStatusBarProps {
  status: StreamStatus;
  paused: boolean;
  uptimeSeconds: number;
  activeUploads: number;
  activeDownloads: number;
  onTogglePause: () => void;
}

const STATUS_DOT_STYLES: Record<StreamStatus, string> = {
  live: "bg-emerald-500",
  connecting: "bg-amber-500",
  reconnecting: "bg-amber-500",
  paused: "bg-muted-foreground/50",
};

/** Compact telemetry status strip with live badge, active transfers, and uptime. */
export function LiveStatusBar({
  status,
  paused,
  uptimeSeconds,
  activeUploads,
  activeDownloads,
  onTogglePause,
}: LiveStatusBarProps) {
  const t = useTranslations("dashboard");

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="outline" className="gap-2 font-medium">
          <span className="relative flex size-2">
            {status === "live" && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
            )}
            <span
              className={cn(
                "relative inline-flex size-2 rounded-full",
                STATUS_DOT_STYLES[status],
              )}
            />
          </span>
          {t(status)}
        </Badge>

        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <HugeiconsIcon icon={Time01Icon} className="size-3.5" />
          <span>{t("uptime")}:</span>
          <span className="font-mono font-medium text-foreground tabular-nums">
            {formatUptime(uptimeSeconds)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant={activeUploads > 0 ? "default" : "secondary"}
            className="gap-1.5 font-mono text-xs tabular-nums"
          >
            <HugeiconsIcon icon={CloudUploadIcon} className="size-3.5" />
            <PopNumber value={activeUploads} />
            <span className="font-sans font-normal">{t("activeUploads")}</span>
          </Badge>

          <Badge
            variant={activeDownloads > 0 ? "default" : "secondary"}
            className="gap-1.5 font-mono text-xs tabular-nums"
          >
            <HugeiconsIcon icon={CloudDownloadIcon} className="size-3.5" />
            <PopNumber value={activeDownloads} />
            <span className="font-sans font-normal">
              {t("activeDownloads")}
            </span>
          </Badge>
        </div>
      </div>

      <Button
        variant="outline"
        size="sm"
        onClick={onTogglePause}
        className="h-7 gap-1.5 text-xs"
      >
        <HugeiconsIcon
          icon={paused ? PlayIcon : PauseIcon}
          className="size-3.5"
        />
        {paused ? t("resume") : t("pause")}
      </Button>
    </div>
  );
}

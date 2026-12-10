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
import { Button } from "@/components/ui/button";
import { FlashNumber } from "./flash-number";
import { formatUptime } from "./stats-format";

interface LiveStatusBarProps {
  paused: boolean;
  uptimeSeconds: number;
  activeUploads: number;
  activeDownloads: number;
  onTogglePause: () => void;
}

/** Compact telemetry status strip with uptime, active transfers, and freeze toggle. */
export function LiveStatusBar({
  paused,
  uptimeSeconds,
  activeUploads,
  activeDownloads,
  onTogglePause,
}: LiveStatusBarProps) {
  const t = useTranslations("dashboard");

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card px-5 py-3 text-base">
      <div className="flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-2 text-muted-foreground">
          <HugeiconsIcon icon={Time01Icon} className="size-4 shrink-0" />
          <span>{t("uptime")}:</span>
          <span className="font-mono font-medium text-foreground tabular-nums">
            {formatUptime(uptimeSeconds)}
          </span>
        </div>

        <div className="flex items-center gap-2 text-muted-foreground">
          <HugeiconsIcon
            icon={CloudUploadIcon}
            className="size-4 shrink-0 text-foreground"
          />
          <span className="font-mono font-semibold text-foreground tabular-nums">
            <FlashNumber value={activeUploads} />
          </span>
          <span>{t("activeUploads")}</span>
        </div>

        <div className="flex items-center gap-2 text-muted-foreground">
          <HugeiconsIcon
            icon={CloudDownloadIcon}
            className="size-4 shrink-0 text-foreground"
          />
          <span className="font-mono font-semibold text-foreground tabular-nums">
            <FlashNumber value={activeDownloads} />
          </span>
          <span>{t("activeDownloads")}</span>
        </div>
      </div>

      <Button
        variant="outline"
        size="sm"
        onClick={onTogglePause}
        className="h-9 gap-2 px-3 text-sm"
      >
        <HugeiconsIcon
          icon={paused ? PlayIcon : PauseIcon}
          className="size-4"
        />
        {paused ? t("unfreeze") : t("freeze")}
      </Button>
    </div>
  );
}

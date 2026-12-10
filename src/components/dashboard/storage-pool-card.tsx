"use client";

import { HardDriveIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { DriveAccountStatDTO } from "@/hooks/use-stats";
import { cn } from "@/lib/utils";
import { formatBytes } from "./stats-format";

interface StoragePoolCardProps {
  poolUsage: number;
  poolLimit: number;
  accounts: DriveAccountStatDTO[];
}

function clampPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.min(100, Math.round((numerator / denominator) * 100));
}

/** Overall Drive pool capacity plus per-account storage and 750 GB daily cap bars. */
export function StoragePoolCard({
  poolUsage,
  poolLimit,
  accounts,
}: StoragePoolCardProps) {
  const t = useTranslations("dashboard");
  const poolPct = clampPct(poolUsage, poolLimit);

  return (
    <Card>
      <CardHeader className="border-b pb-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-lg">{t("storagePool")}</CardTitle>
            <CardDescription className="text-base">
              {t("storagePoolDesc")}
            </CardDescription>
          </div>
          <HugeiconsIcon
            icon={HardDriveIcon}
            className="size-5 shrink-0 text-muted-foreground"
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-4">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-base">
            <span className="font-medium">{t("poolUsage")}</span>
            <span className="font-mono text-sm text-muted-foreground tabular-nums">
              {formatBytes(poolUsage)} {t("of")}{" "}
              {poolLimit > 0 ? formatBytes(poolLimit) : "∞"}
              {poolLimit > 0 ? ` (${poolPct}%)` : ""}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full origin-left rounded-full bg-primary transition-transform [transition-duration:var(--panel-open-dur)] [transition-timing-function:var(--panel-ease)] motion-reduce:transition-none"
              style={{ transform: `scaleX(${poolPct / 100})` }}
            />
          </div>
        </div>

        {accounts.length === 0 ? (
          <p className="py-4 text-center text-base text-muted-foreground">
            {t("noAccounts")}
          </p>
        ) : (
          <div className="space-y-4">
            {accounts.map((acc) => {
              const g3Pct = clampPct(acc.g3Usage, acc.storageLimit);
              const totalPct = clampPct(acc.storageUsage, acc.storageLimit);
              const dailyPct = clampPct(acc.dailyBytes, acc.dailyLimit);
              const otherBytes = Math.max(0, acc.storageUsage - acc.g3Usage);

              return (
                <div
                  key={acc.id}
                  className="space-y-2.5 rounded-lg border bg-muted/20 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-base font-medium">
                      {acc.email}
                    </span>
                    <Badge
                      variant={
                        acc.status === "connected" ? "secondary" : "destructive"
                      }
                      className="text-sm"
                    >
                      {acc.status === "connected"
                        ? t("statusConnected")
                        : t("statusDisconnected")}
                    </Badge>
                  </div>

                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-muted-foreground/30 transition-transform [transition-duration:var(--panel-open-dur)] [transition-timing-function:var(--panel-ease)] motion-reduce:transition-none"
                      style={{ transform: `scaleX(${totalPct / 100})` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-[var(--chart-1)] transition-transform [transition-duration:var(--panel-open-dur)] [transition-timing-function:var(--panel-ease)] motion-reduce:transition-none"
                      style={{ transform: `scaleX(${g3Pct / 100})` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground tabular-nums">
                    <span>
                      {t("g3Owned")}: {formatBytes(acc.g3Usage)} ·{" "}
                      {t("otherDrive")}: {formatBytes(otherBytes)}
                    </span>
                    <span>
                      {acc.storageLimit > 0
                        ? `${formatBytes(acc.storageUsage)} / ${formatBytes(acc.storageLimit)}`
                        : formatBytes(acc.storageUsage)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5 text-sm text-muted-foreground tabular-nums">
                    <span className="shrink-0">{t("dailyCap")}:</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full w-full origin-left rounded-full transition-transform [transition-duration:var(--panel-open-dur)] [transition-timing-function:var(--panel-ease)] motion-reduce:transition-none",
                          dailyPct >= 85
                            ? "bg-destructive"
                            : "bg-[var(--chart-2)]",
                        )}
                        style={{ transform: `scaleX(${dailyPct / 100})` }}
                      />
                    </div>
                    <span className="shrink-0">
                      {formatBytes(acc.dailyBytes)} /{" "}
                      {formatBytes(acc.dailyLimit)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

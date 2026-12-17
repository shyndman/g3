/** Drive accounts panel: lists linked Google accounts, quota usage, reauth, and guarded removal. */
"use client";

import {
  Delete02Icon,
  Key01Icon,
  PlusSignIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslations } from "next-intl";
import { type ComponentProps, useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { SwapText } from "@/components/ui/swap-text";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  useAccounts,
  useDeleteAccount,
  useRefreshAccount,
} from "@/hooks/use-accounts";
import type { AccountDTO } from "@/lib/types";

type HugeIconData = ComponentProps<typeof HugeiconsIcon>["icon"];

type AccountsTableProps = {
  accounts: AccountDTO[] | undefined;
  isLoading: boolean;
  canCreate: boolean;
  canDelete: boolean;
  refreshing: boolean;
  onReauthorize: (id: string) => void;
  onRefresh: (id: string) => void;
  onDelete: (acc: AccountDTO) => void;
};

type AccountRowProps = {
  acc: AccountDTO;
  canCreate: boolean;
  canDelete: boolean;
  refreshing: boolean;
  onReauthorize: () => void;
  onRefresh: () => void;
  onDelete: () => void;
};

const connectURL = (id?: string) =>
  id
    ? `/api/accounts/connect?accountId=${encodeURIComponent(id)}`
    : "/api/accounts/connect";

export function AccountsView({ permissions }: { permissions: string[] }) {
  const t = useTranslations("accounts");
  const { data: accounts, isLoading, error } = useAccounts();
  const refresh = useRefreshAccount();
  const remove = useDeleteAccount();
  const [toDelete, setToDelete] = useState<AccountDTO | null>(null);
  const canCreate = permissions.includes("accounts.create");
  const canDelete = permissions.includes("accounts.delete");

  useOAuthCallbackToast(t);

  async function confirmDelete() {
    if (!toDelete) return;
    try {
      await remove.mutateAsync(toDelete.id);
    } catch {
      /* toast shown by hook */
    } finally {
      setToDelete(null);
    }
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("description")}>
        {canCreate ? (
          <Button onClick={() => window.location.assign(connectURL())}>
            <HugeiconsIcon icon={PlusSignIcon} />
            {t("add")}
          </Button>
        ) : null}
      </PageHeader>
      {error ? (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{(error as Error).message}</AlertDescription>
        </Alert>
      ) : null}
      <AccountsTable
        accounts={accounts}
        isLoading={isLoading}
        canCreate={canCreate}
        canDelete={canDelete}
        refreshing={refresh.isPending}
        onReauthorize={(id) => window.location.assign(connectURL(id))}
        onRefresh={(id) => refresh.mutate(id)}
        onDelete={setToDelete}
      />
      <RemoveAccountDialog
        account={toDelete}
        isPending={remove.isPending}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}

function AccountsTable(props: AccountsTableProps) {
  const t = useTranslations("accounts");
  const { accounts, isLoading } = props;

  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("account")}</TableHead>
            <TableHead>{t("usage")}</TableHead>
            <TableHead className="hidden sm:table-cell">
              {t("weight")}
            </TableHead>
            <TableHead className="w-[1%]" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading
            ? Array.from({ length: 3 }).map((_, i) => (
                <TableRow key={i} className="h-16">
                  <TableCell colSpan={4}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))
            : accounts?.map((acc) => (
                <AccountRow
                  key={acc.id}
                  acc={acc}
                  canCreate={props.canCreate}
                  canDelete={props.canDelete}
                  refreshing={props.refreshing}
                  onReauthorize={() => props.onReauthorize(acc.id)}
                  onRefresh={() => props.onRefresh(acc.id)}
                  onDelete={() => props.onDelete(acc)}
                />
              ))}
          {!isLoading && accounts?.length === 0 ? (
            <TableRow className="h-16">
              <TableCell
                colSpan={4}
                className="text-center text-muted-foreground"
              >
                {t("empty")}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}

function AccountRow(props: AccountRowProps) {
  const { acc } = props;
  const t = useTranslations("accounts");
  const pct =
    acc.storageLimit > 0
      ? Math.min(100, Math.round((acc.storageUsage / acc.storageLimit) * 100))
      : 0;

  return (
    <TableRow className="h-16">
      <TableCell>
        <div className="flex flex-col">
          <span className="font-medium">{acc.email}</span>
          <Badge
            variant={acc.status === "connected" ? "outline" : "destructive"}
            className="mt-1 w-fit"
          >
            {acc.status === "connected" ? t("connected") : t("statusError")}
          </Badge>
        </div>
      </TableCell>
      <TableCell>
        <div className="min-w-40 max-w-64">
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="mt-1 block text-xs text-muted-foreground">
            {t("storedByG3")}: {formatBytes(acc.g3Usage)}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t("accountTotal")}: {formatBytes(acc.storageUsage)} /{" "}
            {acc.storageLimit > 0
              ? formatBytes(acc.storageLimit)
              : t("unlimited")}
            {acc.storageLimit > 0 ? ` (${pct}%)` : ""}
          </span>
        </div>
      </TableCell>
      <TableCell className="hidden sm:table-cell">
        <Badge variant="secondary">{acc.weight}</Badge>
      </TableCell>
      <TableCell>
        <AccountActions {...props} />
      </TableCell>
    </TableRow>
  );
}

function AccountActions({
  acc,
  canCreate,
  canDelete,
  refreshing,
  onReauthorize,
  onRefresh,
  onDelete,
}: AccountRowProps) {
  const t = useTranslations("accounts");
  const hasObjects = acc.backingCount > 0;
  const removeLabel = hasObjects ? t("removeBlocked") : t("remove");

  return (
    <div className="flex justify-end gap-1">
      {canCreate ? (
        <IconTooltipButton
          icon={Key01Icon}
          label={t("reauthorize")}
          className={
            acc.status !== "connected"
              ? "text-destructive hover:text-destructive"
              : undefined
          }
          onClick={onReauthorize}
        />
      ) : null}
      <IconTooltipButton
        icon={RefreshIcon}
        label={t("refresh")}
        disabled={refreshing}
        onClick={onRefresh}
      />
      {canDelete ? (
        <IconTooltipButton
          icon={Delete02Icon}
          label={removeLabel}
          disabled={hasObjects}
          onClick={onDelete}
        />
      ) : null}
    </div>
  );
}

function RemoveAccountDialog({
  account,
  isPending,
  onClose,
  onConfirm,
}: {
  account: AccountDTO | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("accounts");
  const tc = useTranslations("common");

  return (
    <Dialog open={!!account} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("removeTitle")}</DialogTitle>
          <DialogDescription>
            <span className="font-medium">{account?.email}</span> —{" "}
            {t("removeWarning")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={isPending}
          >
            <SwapText>{isPending ? tc("deleting") : t("remove")}</SwapText>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Icon button wrapped in a tooltip; keeps hover tooltips working when disabled. */
function IconTooltipButton({
  icon,
  label,
  disabled,
  className,
  onClick,
}: {
  icon: HugeIconData;
  label: string;
  disabled?: boolean;
  className?: string;
  onClick: () => void;
}) {
  const button = (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
    >
      <HugeiconsIcon icon={icon} />
    </Button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {disabled ? <span className="inline-flex">{button}</span> : button}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// Surface the OAuth callback result (?connected / ?error) then clean the URL.
function useOAuthCallbackToast(
  t: ReturnType<typeof useTranslations<"accounts">>,
) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("connected")) toast.success(t("linked"));
    const err = params.get("error");
    if (err) toast.error(t("linkError", { reason: err }));
    if (params.has("connected") || params.has("error")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [t]);
}

function formatBytes(n: number): string {
  if (!n || n < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(n) / Math.log(1024)),
  );
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

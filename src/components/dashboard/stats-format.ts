const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const;
const BYTES_PER_UNIT = 1024;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;

/** Formats a byte count into a human-readable string (e.g. "12.4 GB"). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";

  const idx = Math.min(
    BYTE_UNITS.length - 1,
    Math.floor(Math.log(bytes) / Math.log(BYTES_PER_UNIT)),
  );
  const scaled = bytes / BYTES_PER_UNIT ** idx;
  const decimals = idx === 0 ? 0 : scaled >= 100 ? 0 : 1;

  return `${scaled.toFixed(decimals)} ${BYTE_UNITS[idx]}`;
}

/** Formats a bytes-per-second throughput rate (e.g. "4.2 MB/s"). */
export function formatRate(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`;
}

/** Formats an integer counter compactly for KPI cards (e.g. "12.4K"). */
export function formatCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count < 1000) return Math.round(count).toLocaleString("en-US");

  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(count);
}

/** Formats a requests-per-second rate with one decimal when fractional. */
export function formatOpsRate(opsPerSec: number): string {
  if (!Number.isFinite(opsPerSec) || opsPerSec <= 0) return "0/s";
  if (opsPerSec < 10) return `${opsPerSec.toFixed(1)}/s`;
  return `${Math.round(opsPerSec)}/s`;
}

/** Formats an uptime duration in seconds (e.g. "3d 4h 12m"). */
export function formatUptime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0s";

  const sec = Math.floor(totalSeconds);
  const days = Math.floor(sec / SECONDS_PER_DAY);
  const hours = Math.floor((sec % SECONDS_PER_DAY) / SECONDS_PER_HOUR);
  const minutes = Math.floor((sec % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = sec % SECONDS_PER_MINUTE;

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Formats a UTC YYYY-MM-DD date string into a short axis label (e.g. "Dec 9"). */
export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;

  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const dt = new Date(Date.UTC(year, month, day));

  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Formats a Unix timestamp (seconds) into HH:MM:SS for the live chart axis. */
export function formatTimeTick(unixSeconds: number): string {
  const dt = new Date(unixSeconds * 1000);
  return dt.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

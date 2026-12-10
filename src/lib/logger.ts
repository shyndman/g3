import pino from "pino";

/**
 * Browser-safe structured logger for client-side telemetry and UI lifecycle
 * events. Outputs readable console logs via pino's browser transport.
 */
export const logger = pino({
  browser: {
    asObject: false,
  },
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
});

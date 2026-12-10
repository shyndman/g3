import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatCount,
  formatOpsRate,
  formatRate,
  formatShortDate,
  formatUptime,
} from "../src/components/dashboard/stats-format";

describe("stats-format", () => {
  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10.0 MB");
    expect(formatBytes(250 * 1024 * 1024)).toBe("250 MB");
  });

  it("formats throughput and operation rates", () => {
    expect(formatRate(2048)).toBe("2.0 KB/s");
    expect(formatOpsRate(0)).toBe("0/s");
    expect(formatOpsRate(2.4)).toBe("2.4/s");
    expect(formatOpsRate(42.7)).toBe("43/s");
  });

  it("formats counts and uptimes", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(842)).toBe("842");
    expect(formatCount(12_400)).toBe("12.4K");
    expect(formatUptime(45)).toBe("45s");
    expect(formatUptime(125)).toBe("2m 5s");
    expect(formatUptime(90_060)).toBe("1d 1h 1m");
  });

  it("formats UTC ISO dates into short labels", () => {
    expect(formatShortDate("2026-12-09")).toBe("Dec 9");
  });
});

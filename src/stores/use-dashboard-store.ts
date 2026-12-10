import { create } from "zustand";

export type LiveMetricMode = "bandwidth" | "ops";
export type HistoryRange = "7d" | "30d";
export type HistoryMetricMode = "bytes" | "ops";
export type BreakdownMode = "buckets" | "types";

interface DashboardState {
  livePaused: boolean;
  liveMetric: LiveMetricMode;
  historyRange: HistoryRange;
  historyMetric: HistoryMetricMode;
  breakdownMode: BreakdownMode;
  toggleLivePaused: () => void;
  setLiveMetric: (mode: LiveMetricMode) => void;
  setHistoryRange: (range: HistoryRange) => void;
  setHistoryMetric: (mode: HistoryMetricMode) => void;
  setBreakdownMode: (mode: BreakdownMode) => void;
}

/** Client-side UI toggles for the live stats dashboard. */
export const useDashboardStore = create<DashboardState>((set) => ({
  livePaused: false,
  liveMetric: "bandwidth",
  historyRange: "7d",
  historyMetric: "bytes",
  breakdownMode: "buckets",
  toggleLivePaused: () => set((state) => ({ livePaused: !state.livePaused })),
  setLiveMetric: (liveMetric) => set({ liveMetric }),
  setHistoryRange: (historyRange) => set({ historyRange }),
  setHistoryMetric: (historyMetric) => set({ historyMetric }),
  setBreakdownMode: (breakdownMode) => set({ breakdownMode }),
}));

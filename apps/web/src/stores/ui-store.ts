import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type Mode = "simple" | "advanced";

export const INSPECTOR_MIN = 320;
export const INSPECTOR_MAX = 560;
export const CONSOLE_MIN = 160;

export interface UiState {
  mode: Mode;
  paletteCollapsed: boolean;
  inspectorWidth: number;
  consoleOpen: boolean;
  consoleHeight: number;
  /** Palette groups the user closed. */
  closedGroups: string[];
  /** Recently added node types, newest first (max 5, §7.3). */
  recent: string[];
  setMode(mode: Mode): void;
  toggleMode(): void;
  setPaletteCollapsed(v: boolean): void;
  setInspectorWidth(px: number): void;
  setConsoleOpen(v: boolean): void;
  setConsoleHeight(px: number, viewport?: number): void;
  toggleGroup(group: string): void;
  noteUsed(typeRef: string): void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

/** Panel sizes, mode and palette state; persisted in localStorage `agentloom.ui.v1` (§5). */
export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      mode: "simple",
      paletteCollapsed: false,
      inspectorWidth: 360,
      consoleOpen: false,
      consoleHeight: 240,
      closedGroups: [],
      recent: [],
      setMode: (mode) => set({ mode }),
      toggleMode: () => set({ mode: get().mode === "simple" ? "advanced" : "simple" }),
      setPaletteCollapsed: (paletteCollapsed) => set({ paletteCollapsed }),
      setInspectorWidth: (px) => set({ inspectorWidth: clamp(px, INSPECTOR_MIN, INSPECTOR_MAX) }),
      setConsoleOpen: (consoleOpen) => set({ consoleOpen }),
      setConsoleHeight: (px, viewport = 1000) =>
        set({ consoleHeight: clamp(px, CONSOLE_MIN, Math.max(CONSOLE_MIN, viewport * 0.6)) }),
      toggleGroup: (group) => {
        const closed = get().closedGroups;
        set({
          closedGroups: closed.includes(group)
            ? closed.filter((g) => g !== group)
            : [...closed, group],
        });
      },
      noteUsed: (typeRef) =>
        set({ recent: [typeRef, ...get().recent.filter((t) => t !== typeRef)].slice(0, 5) }),
    }),
    {
      name: "agentloom.ui.v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({
        mode,
        paletteCollapsed,
        inspectorWidth,
        consoleOpen,
        consoleHeight,
        closedGroups,
        recent,
      }) => ({
        mode,
        paletteCollapsed,
        inspectorWidth,
        consoleOpen,
        consoleHeight,
        closedGroups,
        recent,
      }),
    },
  ),
);

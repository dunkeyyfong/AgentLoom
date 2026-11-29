import { create } from "zustand";

export type SaveStatus = "saved" | "dirty" | "saving" | "failed";

/** Autosave status shown in the top bar (§6.3). */
export const useSaveStore = create<{ status: SaveStatus; set(status: SaveStatus): void }>()(
  (set) => ({ status: "saved", set: (status) => set({ status }) }),
);

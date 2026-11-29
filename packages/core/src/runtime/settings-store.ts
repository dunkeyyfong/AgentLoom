import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ModelRef } from "@agentloom/schema";
import { z } from "zod";

/** Studio settings (studio-ui §21.1 `GET/PUT settings`), stored in `<dataDir>/settings.json`. */
export const StudioSettings = z.strictObject({
  language: z.enum(["vi", "en", "ja"]).optional(),
  theme: z.enum(["system", "light", "dark"]).default("system"),
  defaultMode: z.enum(["simple", "advanced"]).default("simple"),
  defaultModel: ModelRef.optional(),
  wizardDone: z.boolean().default(false),
});
export type StudioSettings = z.infer<typeof StudioSettings>;
export const StudioSettingsPatch = StudioSettings.partial();
export type StudioSettingsPatch = z.infer<typeof StudioSettingsPatch>;

export interface SettingsStore {
  get(): StudioSettings;
  update(patch: StudioSettingsPatch): Promise<StudioSettings>;
}

/** Loads (or defaults) the settings file; writes atomically (temp file + rename). */
export async function openSettingsStore(dataDir: string): Promise<SettingsStore> {
  const file = join(dataDir, "settings.json");
  let current = StudioSettings.parse({});
  try {
    const parsed = StudioSettings.safeParse(JSON.parse(await readFile(file, "utf8")));
    if (parsed.success) current = parsed.data;
  } catch {
    // missing or unreadable → defaults
  }
  return {
    get: () => current,
    async update(patch) {
      const next = StudioSettings.parse({ ...current, ...patch });
      const tmp = `${file}.tmp`;
      await writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`);
      await rename(tmp, file);
      current = next;
      return next;
    },
  };
}

// @ts-check
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

const REPO = "https://github.com/dunkeyyfong/AgentLoom";

// https://starlight.astro.build/reference/configuration/
export default defineConfig({
  integrations: [
    starlight({
      title: "AgentLoom",
      description: "Open-source, local-first AI automation: drag nodes, write a prompt, run.",
      defaultLocale: "root",
      locales: {
        root: { label: "English", lang: "en" },
        vi: { label: "Tiếng Việt", lang: "vi" },
        ja: { label: "日本語", lang: "ja" },
      },
      social: [{ icon: "github", label: "GitHub", href: REPO }],
      editLink: { baseUrl: `${REPO}/edit/main/apps/docs/` },
      sidebar: [
        {
          label: "Start here",
          translations: { vi: "Bắt đầu", ja: "はじめに" },
          items: [{ slug: "start/docker" }, { slug: "start/develop" }],
        },
        {
          label: "Concepts",
          translations: { vi: "Khái niệm", ja: "コンセプト" },
          items: [{ slug: "concepts/overview" }],
        },
        {
          label: "Contributing",
          translations: { vi: "Đóng góp", ja: "コントリビュート" },
          items: [{ slug: "contributing" }],
        },
      ],
    }),
  ],
});

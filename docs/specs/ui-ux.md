# Spec: Studio UI/UX

Owner: `apps/web`. **Detailed, binding build spec: [`studio-ui.md`](studio-ui.md)** (screens, node card, inspector, tokens, data contract, acceptance criteria). This file stays the short product spec. North star: **a person who never used automation builds and runs a 3-node workflow in the first 10 minutes without docs.**

## 1. First-run wizard (3 steps)

1. **Choose your AI** — show what was detected: "Claude Code (logged in)", "Codex", "Ollama · 2 models", "9Router running" (+ field for its key). Nothing found → paste OpenRouter key (link "How to get a key") or "Install Ollama" guide. Picks the **default model**.
2. **What do you want to do?** — 6 cards: Translate video · Create images · Write content · Process files · Code with agents · Design my own.
3. Open the matching template in Simple mode; coach mark on **Run**.

Skippable; re-openable from Settings.

## 2. Layout

| Area            | Content                                                                                                                                                   | Simple mode                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Left palette    | search, groups by job ("Work with video", "Ask AI", "Files", "Logic")                                                                                     | only `level: simple` nodes, plain names                                    |
| Canvas          | React Flow, minimap, order badge on nodes, live state colors (pending gray, running blue pulse, succeeded green, failed red, cached teal, skipped dashed) | big cards; dropping a node near another auto-connects compatible ports     |
| Right inspector | config form from JSON Schema, prompt editor, model picker, MCP, retry, timeout                                                                            | 2–4 key fields; rest under "More options"                                  |
| Bottom console  | per-node output previews, logs, tokens, cost, duration                                                                                                    | previews only (image, audio, video, subtitle table, text); raw logs hidden |
| Top bar         | Run / Stop, mode toggle Simple/Advanced, estimate (time, cost, subscription use), publish, versions                                                       | same                                                                       |

## 3. Interactions that teach

- **Run this node** ▶ on every node using sample input or upstream pinned output.
- **Next-node suggestions**: drag a wire into empty space → menu of nodes accepting that port type, sorted by usage.
- **Port mismatch** → red wire + "Insert converter: Extract audio".
- **Drag output into prompt** → inserts a colored variable chip (`{{ nodes.asr.output.text }}` underneath).
- **Describe to build**: text box "Describe what you want to automate" → AI returns workflow JSON (validated, installed node types only), elkjs layout, plus a step-by-step explanation; user accepts or edits.
- **Explain this workflow**: plain-language numbered summary.
- **Errors with fixes**: every `AgentLoomError.code` → title + fix button (e.g. `CLI_NOT_LOGGED_IN` → "How to log in", `PROVIDER_QUOTA` → "Use fallback model").
- **Estimate before run**: number of nodes, rough time, rough cost, which nodes use subscription quota.
- **Prompt library** per node type; "Help me write this prompt"; compare outputs of two prompt versions side by side.
- Sticky notes, colored groups, undo/redo (Ctrl+Z / Ctrl+Shift+Z), copy/paste nodes as JSON, shortcuts sheet (`?`).

## 4. Lessons panel

Right drawer with the lesson checklist (`templates.md §4`); steps tick automatically when checks pass; "Show me" highlights the relevant UI element. Progress stored locally.

## 5. Other pages

Workflows (list, tags, import/export JSON) · Runs (filter by status/trigger, open run, re-run from node) · Agents (config + chat playground + tool trace) · Providers (add, test connection, models, badges) · MCP (servers, tools, test call) · Engines (install/uninstall, size, license) · API keys (create sk/pk, scopes, limits, usage) · Templates gallery · Settings (language vi/en/ja, theme, slots, data dir, telemetry opt-in).

## 6. Run detail

Timeline of nodes with duration bars; click node → inputs, resolved config (secrets masked), outputs, logs, tokens/cost, provider used, attempts; actions: Re-run from here, Pin output, Copy as JSON.

## 7. Accessibility & i18n

All strings via i18next (`vi` default for Vietnamese locale, `en`, `ja`). Keyboard: palette search `/`, add node `Enter`, connect via inspector "Connect to…" for non-mouse users. Contrast AA; focus visible; reduced-motion respected.

## 8. Performance

Canvas smooth with 300 nodes; console virtualized; WS events batched per animation frame.

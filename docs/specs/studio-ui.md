# Spec: Studio UI — detailed build spec (apps/web)

Owner: `apps/web`. Status: **binding**. This file turns `ui-ux.md` (the short product spec) into exact screens, components, behaviour, tokens, data contracts and acceptance criteria. It is written so that any coding agent (Gemini/Antigravity, Codex, Claude) builds the **same** Studio.

**Precedence.** Accepted ADRs > `ui-ux.md` > **this file** > `apps/web/AGENTS.md` > your judgement. If this file and `ui-ux.md` disagree, `ui-ux.md` wins and you report the conflict in `docs/agent/PROGRESS.md` ("Needs human decision"). Anything this file does not specify: choose the **simplest** option that keeps Simple mode simple, and add a line to `docs/agent/PROGRESS.md` ("Discovered") so the owner can review it.

**Who the Studio is for.** A beginner who has never automated anything. North star: they build and run **Input → Ask AI → Save file** in ≤ 10 minutes, without docs, on OpenRouter or Ollama (M1 exit gate). Every decision below serves that person first; power users get Advanced mode.

---

## 0. Rules you must not break (read twice)

1. **Simple mode first.** Every UI element has a Simple-mode decision (§17). When unsure → hidden in Simple mode, shown in Advanced.
2. **No raw internals in Simple mode:** no JSON, no stack traces, no node type ids (`ai.prompt@1`), no `{{ }}` source text (chips instead), no cron syntax, no FFmpeg commands, no HTTP status codes, no English error messages from the server.
3. **Errors are codes.** The UI never shows `error.message` to users. It shows `t("errors:<CODE>.title")` + `t("errors:<CODE>.fix")`, plus a fix action (§15). The 41 codes and their `vi/en/ja` strings already exist in `apps/web/src/i18n/*/errors.json`.
4. **All text through i18next `t()`**, in `vi`, `en`, `ja` (ja may copy en with a `// TODO(i18n)` note in the PR). No hard-coded strings, including `aria-label`, placeholders, tooltips, toasts.
5. **Never import** `packages/engine`, `packages/providers`, `packages/db`, `packages/cli-agents` or any Node-only code. Allowed workspace imports: `@agentloom/schema`, `@agentloom/expr` (both browser-safe), `@agentloom/client` (when generated), `@agentloom/react`. Dependency-cruiser enforces this.
6. **Talk to the server only through** the Studio data contract (§21): REST via TanStack Query, run events via the WebSocket client. No `fetch` in components.
7. **Design tokens only** (§3): Tailwind classes backed by CSS variables. No hex colours, no arbitrary pixel values in components except those listed here.
8. **shadcn/ui + lucide-react** for all primitives and icons. Do not add another component or icon library.
9. **Do not invent node-specific forms.** Inspector forms are generated from the node type's JSON Schema + `configUi` (§10). Hand-written UI is allowed only for: prompt editor, model picker, media previews, subtitle table (M3), file picker.
10. **Out of scope** (do not build): mobile layout, desktop app shell, multi-tenant billing, lip-sync, collaboration/multi-cursor, theming marketplace. See `docs/PLAN.md §Out of scope`.

---

## 1. Tech stack (fixed)

| Concern            | Choice                                                                                      | Notes                                                          |
| ------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Framework          | React 19 + Vite (the major the repo's Vitest already uses, Vite 8 today), TypeScript strict | ESM only                                                       |
| Canvas             | `@xyflow/react` (React Flow 12)                                                             | custom node + edge types only                                  |
| Auto-layout        | `elkjs` (layered, direction RIGHT)                                                          | used by "Tidy up" and "Describe to build"                      |
| Styling            | Tailwind CSS v4 + CSS variables                                                             | tokens in `src/styles/tokens.css`                              |
| Components         | shadcn/ui (Radix) copied into `src/components/ui/`                                          | do not edit generated primitives beyond token classes          |
| Icons              | `lucide-react`                                                                              | node icons come from `NodeDefinitionMeta.icon` (a lucide name) |
| Client state       | Zustand (+ `immer` middleware)                                                              | graph store with command-based undo/redo (§8.10)               |
| Server state       | TanStack Query v5                                                                           | one query-key factory in `src/api/keys.ts`                     |
| Routing            | React Router (data router; v8 since M1-10, the current major — same API as v7)              | routes in §4                                                   |
| i18n               | i18next + react-i18next                                                                     | namespaces in §18                                              |
| Code/prompt editor | CodeMirror 6 (`@codemirror/*`)                                                              | prompt editor only (§11)                                       |
| Tests              | Vitest + Testing Library; Playwright (`e2e/`); MSW for mocks                                | §22                                                            |

**As built in M1-10** (owner delegated the choices):

- React Flow stays on **12** (`@xyflow/react@12`): v13 replaced `applyNodeChanges` / change arrays with a new changeset API, and §8 is written against 12.
- **Node icons**: a curated name → lucide component map in `components/common/node-icon.tsx` (unknown names → `box`). Loading every lucide icon dynamically produced ~1,900 chunks; add names to the map when a node pack needs them.
- `vite build` writes the Studio to `apps/web/dist/studio` (what `agentloom start` serves, M1-16). The editor route is code-split (React Flow loads only in the editor). `tsc -b` only typechecks the app (declarations in `dist/types`).
- Mock mode is `vite --mode mock`; the MSW worker script lives in `apps/web/mock-public/`, the public dir of mock mode only, so production builds never ship it.
- The dev server proxies `/api` (and the WebSocket) to `AGENTLOOM_SERVER_URL` (default `http://127.0.0.1:4777`) and sends the server's own `Origin`, which the server's Origin check requires (`security.md §2`).

Any new runtime dependency needs a one-line justification in the commit body (`AGENTS.md §4`). A new _category_ (another state library, CSS-in-JS, another router) needs an ADR.

---

## 2. Folder structure (create exactly this)

```
apps/web/
  index.html
  vite.config.ts
  src/
    main.tsx                    # mounts <App/>, i18n init, QueryClient, Router
    app.tsx                     # providers + <RouterProvider/>
    routes/                     # one file per route (§4); route = page component
      editor-route.tsx  workflows-route.tsx  runs-route.tsx  run-detail-route.tsx
      providers-route.tsx  settings-route.tsx  templates-route.tsx  wizard-route.tsx
    components/
      ui/                       # shadcn primitives (button, dialog, tooltip, …)
      shell/                    # app-shell.tsx, side-nav.tsx, top-bar.tsx
      editor/
        palette/                # palette.tsx, palette-item.tsx, palette-search.tsx
        canvas/                 # canvas.tsx, node-card.tsx, port-handle.tsx, typed-edge.tsx,
                                # suggest-menu.tsx, minimap.tsx, sticky-note.tsx, group-frame.tsx
        inspector/              # inspector.tsx, schema-form/ (widgets), model-picker.tsx,
                                # behaviour-section.tsx, pin-section.tsx
        prompt-editor/          # prompt-editor.tsx, chip-widget.ts, autocomplete.ts
        console/                # console.tsx, output-tab.tsx, logs-tab.tsx, previews/
        problems/               # problems-panel.tsx (compile errors list)
      common/                   # error-callout.tsx, empty-state.tsx, cost-chip.tsx, …
    stores/
      commands.ts               # §8.10 commands (immer recipes; the store records patches for undo)
      graph-store.ts            # workflow document + selection + undo/redo
      save-store.ts             # autosave status for the top bar
      ui-store.ts               # mode, panel sizes, open dialogs (persisted)
      run-store.ts              # live run state from WS events
    api/
      client.ts                 # typed fetch wrapper (§21), errors → AgentLoomError
      keys.ts                   # TanStack Query keys
      queries.ts                # useWorkflow, useNodeTypes, useProviders, …
      ws.ts                     # WebSocket client: subscribe(runId, sinceSeq), batching
    lib/
      port-colors.ts  plan-order.ts  compile-local.ts  i18n-text.ts  format.ts
    i18n/
      index.ts                  # i18next setup, language detection, fallback chain
      vi/  en/  ja/             # common.json, editor.json, errors.json (exists), nodes.json,
                                # wizard.json, settings.json, runs.json
    lessons/
      checks.ts                 # lesson auto-checks (templates.md §4)
    mocks/                      # MSW handlers + fixtures for building without a server (§21.4)
    styles/
      tokens.css  globals.css
  tests/                        # Vitest unit/component tests, mirror src/
  e2e/                          # Playwright specs
```

File names kebab-case; one exported component per file; components `PascalCase`; hooks `useCamelCase`. No default exports except route modules if React Router needs them.

---

## 3. Design tokens

All tokens are CSS variables in `src/styles/tokens.css`, exposed to Tailwind v4 via `@theme`. Light and dark themes; follow the OS by default, overridable in Settings.

### 3.1 Colour roles

| Token                                                               | Use                                                     |
| ------------------------------------------------------------------- | ------------------------------------------------------- |
| `--bg`, `--bg-subtle`, `--bg-elevated`                              | app background, panels, cards/popovers                  |
| `--fg`, `--fg-muted`, `--fg-subtle`                                 | text levels (AA contrast on `--bg` and `--bg-elevated`) |
| `--border`, `--border-strong`                                       | dividers, inputs                                        |
| `--accent`, `--accent-fg`                                           | primary buttons (Run), focus ring, selection            |
| `--danger`, `--warning`, `--success`, `--info` (+ `-fg`, `-subtle`) | callouts, toasts                                        |
| `--canvas-bg`, `--canvas-dot`                                       | canvas background + dot grid                            |

### 3.2 Node run state colours (exactly these meanings, from `ui-ux.md §2`)

| State                            | Token                       | Visual on node card                                                 |
| -------------------------------- | --------------------------- | ------------------------------------------------------------------- |
| `idle` (not run in this session) | `--state-idle` (neutral)    | normal border                                                       |
| `pending` (in plan, waiting)     | `--state-pending` (gray)    | gray left bar                                                       |
| `running`                        | `--state-running` (blue)    | blue left bar + soft pulse (disabled when `prefers-reduced-motion`) |
| `succeeded`                      | `--state-succeeded` (green) | green left bar + check icon                                         |
| `failed`                         | `--state-failed` (red)      | red border 2 px + error icon + banner (§9.6)                        |
| `cached`                         | `--state-cached` (teal)     | teal left bar + "reused" icon (`recycle`)                           |
| `skipped`                        | `--state-skipped`           | dashed border, 60 % opacity                                         |
| `waiting` (human review, M3)     | `--state-waiting` (amber)   | amber left bar + `hand` icon                                        |

### 3.3 Port type colours

Each `PortType` base has a colour token used for the handle dot, the edge stroke and the type chip:

| Base type   | Token                  | Plain name key (`common:portType.<base>`) — vi / en |
| ----------- | ---------------------- | --------------------------------------------------- |
| `text`      | `--port-text`          | "Chữ" / "Text"                                      |
| `json`      | `--port-json`          | "Dữ liệu" / "Data"                                  |
| `image`     | `--port-image`         | "Ảnh" / "Image"                                     |
| `audio`     | `--port-audio`         | "Âm thanh" / "Audio"                                |
| `video`     | `--port-video`         | "Video" / "Video"                                   |
| `subtitles` | `--port-subtitles`     | "Phụ đề" / "Subtitles"                              |
| `file`      | `--port-file`          | "Tệp" / "File"                                      |
| `any`       | `--port-any` (neutral) | "Bất kỳ" / "Anything"                               |

`list<T>` uses T's colour with a **double ring** handle and the label "Danh sách <T>" / "List of <T>". Implement once in `src/lib/port-colors.ts`.

### 3.4 Type, spacing, shape, motion

- Font: system UI stack (`ui-sans-serif, system-ui, "Segoe UI", Roboto, "Noto Sans", sans-serif`), mono `ui-monospace`. Must render Vietnamese diacritics and Japanese.
- Text sizes: 12 (meta), 13 (ports, chips), 14 (body, default), 16 (panel titles), 20 (page titles).
- Spacing scale 4 px; radii: 6 (inputs, chips), 10 (node cards, popovers), 14 (dialogs).
- Shadows: `--shadow-card`, `--shadow-popover`. Node cards use `--shadow-card`; selected adds `ring-2 ring-[--accent]`.
- Motion: 120 ms (hover, press), 200 ms (panels), 600 ms ease-in-out loop (running pulse). All animations off under `prefers-reduced-motion: reduce`.
- Z-order: canvas < floating toolbars < popovers < dialogs < toasts.

---

## 4. Routes and app shell

| Path                                       | Page                                                                          | Milestone                | Notes                                                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `/`                                        | redirect → `/welcome` on first run, else last opened workflow or `/workflows` | M1                       | first run = `GET settings` says `wizardDone: false` (M1-10: last opened or list; the wizard branch joins in M1-15) |
| `/welcome`                                 | First-run wizard (§16)                                                        | M1-15                    | full-screen, no side nav                                                                                           |
| `/workflows`                               | Workflow list                                                                 | M1-10 (minimal)          | name, updated, last run status, actions: open, duplicate, export JSON, delete; "New workflow", "Import JSON"       |
| `/workflows/:id`                           | **Editor** (§5–§15)                                                           | M1-10..M1-14             | the main screen                                                                                                    |
| `/runs`                                    | Run list                                                                      | M1-14 (minimal), M2 full | filter by status/trigger; open run                                                                                 |
| `/runs/:runId`                             | Run detail (§14.6)                                                            | M1-14                    | timeline, per-node inputs/outputs, re-run from here                                                                |
| `/templates`                               | Templates gallery                                                             | M3                       | `templates.md`                                                                                                     |
| `/providers`                               | Providers (add, test, models, badges)                                         | M1-15 (basic)            | also reachable from model picker                                                                                   |
| `/settings`                                | Language, theme, mode default, data dir (read-only), telemetry opt-in         | M1-17                    |                                                                                                                    |
| `/agents`, `/mcp`, `/engines`, `/api-keys` | later milestones                                                              | M2+                      | render "Coming soon" empty state, not hidden links, only in Advanced mode                                          |

**App shell:** left **side nav** 56 px (icons + tooltips): Workflows, Runs, Templates (M3), Providers, Settings; bottom: mode toggle shortcut, help (`?` sheet), language. Side nav is hidden in the editor when the viewport is < 1440 px wide (icons move to the top bar's menu).

Minimum supported viewport for the editor: **1280 × 720**. Below 1024 px wide show a full-screen notice `editor:screenTooSmall` ("Màn hình hơi nhỏ — hãy mở trên máy tính") with a link to the workflow list.

---

## 5. Editor layout

```
┌──────────────────────────── Top bar (48 px) ─────────────────────────────┐
│ ☰ Name of workflow ✎  · Saved ✓        [Simple|Advanced]  ⓘ Est.  [▶ Run]│
├────────────┬───────────────────────────────────────────┬────────────────┤
│ Palette    │                 Canvas                    │  Inspector     │
│ 280 px     │   (React Flow, dot grid, minimap ↘)       │  360 px        │
│ collapsible│                                           │  320–560 px    │
│            │                                           │  resizable     │
├────────────┴───────────────────────────────────────────┴────────────────┤
│ Console (collapsed 36 px / open 240 px, resizable 160–60 % height)       │
└──────────────────────────────────────────────────────────────────────────┘
```

- Panel sizes and collapsed state persist per user in `ui-store` (localStorage key `agentloom.ui.v1`).
- Inspector shows: selected node (§10) · selected edge (source → target, type chip, "Delete connection") · nothing selected → **workflow panel** (§10.8).
- Console auto-opens when a run starts; never auto-closes.
- Empty canvas (new workflow): centered empty state with three actions: "Kéo một bước từ bên trái vào đây" (drag a step), **Start from a template** (M3: disabled with tooltip until templates exist), **Describe what you want** (M2+, hidden in M1). In M1 add a ghost hint arrow pointing to the palette.

---

## 6. Top bar

Left → right:

1. **Menu** (☰): New, Open…, Duplicate, Export JSON (Advanced), Import JSON (Advanced), Workflow settings (opens §10.8), Shortcuts (`?`).
2. **Workflow name**: inline editable (click → input, Enter/blur saves, Esc cancels, max 80 chars, empty → previous value).
3. **Save status**: "Đang lưu…" / "Đã lưu" / "Chưa lưu được — thử lại" (button). The editor **autosaves the draft** 800 ms after the last change (debounced `PUT` draft, §21). Never a manual "Save" button. Leaving the page with unsaved changes → browser confirm.
4. **Problems indicator**: red badge with count when the local compile (§15.1) finds errors; click opens the Problems panel.
5. **Mode toggle**: segmented control `Cơ bản | Nâng cao` (`Simple | Advanced`). Persisted globally in `ui-store`. Keyboard `Ctrl+Shift+M`.
6. **Estimate** (ⓘ): popover with node count, rough time, rough cost, and which steps use a subscription (§14.5). Shown before the first run as a hint chip "≈ 3 bước · ~10 giây · ~0 đ".
7. **Run button** (primary, `--accent`): states:

| State        | Label                              | Behaviour                                                                                 |
| ------------ | ---------------------------------- | ----------------------------------------------------------------------------------------- |
| ready        | ▶ "Chạy" / "Run"                   | starts a run of the **draft** (§14.1)                                                     |
| has problems | ▶ "Chạy" disabled                  | tooltip lists the first problem in plain words; click on the disabled area opens Problems |
| needs inputs | ▶ "Chạy…"                          | opens the **Run inputs dialog** (§14.2) first                                             |
| running      | ■ "Dừng" / "Stop" (danger outline) | `POST cancel`; while cancelling: spinner + "Đang dừng…"                                   |
| starting     | spinner                            | max 10 s, then error toast                                                                |

Shortcut: `Ctrl/Cmd+Enter` runs, `Esc` twice stops (with confirm toast "Bấm Esc lần nữa để dừng").

8. **Publish / Versions** (Advanced only; M2): disabled buttons with tooltip "Sắp có" in M1.

---

## 7. Palette (left)

### 7.1 Data

`GET node-types` (§21) → `NodeDefinitionMeta[]` (from `@agentloom/schema`). The palette never hard-codes node types.

### 7.2 Groups (by job, not by technical category)

Map `meta.category` → palette group (order fixed). Group keys in `editor:palette.group.*`:

| Group (vi / en)                      | Categories             |
| ------------------------------------ | ---------------------- |
| "Bắt đầu" / "Start"                  | `trigger`, `input`     |
| "Hỏi AI" / "Ask AI"                  | `ai`                   |
| "Tệp" / "Files"                      | `file`                 |
| "Dữ liệu" / "Data"                   | `data`                 |
| "Logic" / "Logic"                    | `logic`                |
| "Video & âm thanh" / "Video & audio" | `video`, `audio`       |
| "Ảnh" / "Images"                     | `image`                |
| "Gửi thông báo" / "Notify"           | `notify`, `output`     |
| "Trợ lý lập trình" / "Coding agents" | `cli` (Advanced only)  |
| "Công cụ MCP" / "MCP tools"          | `mcp` (Advanced only)  |
| "Code" / "Code"                      | `code` (Advanced only) |

Groups with no visible items are not shown. Groups are collapsible; open state persists.

### 7.3 Filtering

- **Simple mode:** only `level: "simple"` types. Never show `localOnly` types in Simple mode.
- **Advanced mode:** all types; items with `level: "advanced"` get a small "Nâng cao" chip.
- If several versions of a type exist, show only the highest version; Advanced mode shows a version menu on the item.
- **Search** (`/` focuses it): fuzzy match on localized title, localized description, and (Advanced only) type id. Match in the current language **and** English. Diacritic-insensitive ("dich" matches "Dịch"). Results flatten groups, best match first, max 30. Empty result → "Không tìm thấy bước nào" + "Xoá tìm kiếm".
- **Recently used** group on top (max 5, from `ui-store`), hidden while searching.

### 7.4 Item anatomy (one row, 56 px)

`[icon 20 px in category-tinted square]  Title (14, 1 line)` / `one-line description (12, muted, 1 line, ellipsis)`. Tooltip on hover (after 400 ms): full description + up to two `examples[].title`. Advanced: type id `ai.prompt@1` in mono, muted, at the end of the tooltip.

### 7.5 Adding a node

- **Drag** onto canvas → drop at pointer; if dropped within **120 px** of a node with a compatible free port → auto-connect (§8.5). Show the ghost wire preview while dragging near.
- **Click** item → add to the right of the selected node (x + 320, same y), auto-connected if compatible; with nothing selected → centre of the viewport.
- **Enter** on a focused item = click.
- New node: `id` = `<action>` of the type, made unique with `_2`, `_3`… (must match `^[a-z][a-z0-9_]*$`, e.g. `prompt`, `prompt_2`); `config` = defaults from `configSchema` (`default` keywords) merged with `examples[0].config` **only if** the schema has required fields without defaults; `label` = localized title in the current language; `position` snapped to the 16 px grid.

---

## 8. Canvas

### 8.1 React Flow settings

`snapToGrid` (16 px), `minZoom 0.25`, `maxZoom 2`, `fitView` on open (padding 0.2), dot grid background, `deleteKeyCode: ["Backspace","Delete"]`, `selectionOnDrag` with Shift, pan with Space-drag or middle mouse, `nodesFocusable` + `edgesFocusable` (keyboard), `onlyRenderVisibleElements` when > 150 nodes. Minimap bottom-right (Advanced always; Simple only when > 12 nodes). Controls (zoom in/out, fit, lock) bottom-left.

### 8.2 Node types registered with React Flow

- `step` → `<NodeCard>` (§9) for every workflow node.
- `container` → ForEach/Loop frame (M3, §8.9).
- `note` → sticky note (`ui.notes`).
- `group` → coloured frame behind nodes (`ui.groups`, visual only).

### 8.3 Mapping to the workflow document (single source of truth)

The **graph store holds the `Workflow` document** (`@agentloom/schema`), not React Flow state. React Flow nodes/edges are _derived_ (memoized selectors). Changes from React Flow (`onNodesChange`, `onConnect`, …) are converted into **commands** (§8.10) that edit the document. `position` is written on drag end only (not every frame). Unknown fields are never added to the document; validate with `Workflow.safeParse` before every save (a failed parse is a bug: log + toast `errors:INTERNAL_ERROR`).

### 8.4 Edges

- Custom `typed` edge: smooth-step (Simple) / bezier (Advanced) path, stroke = source port colour, 2 px, 3 px on hover/selected.
- Running: animated dash on edges into the running node. Dead branch after a run: dashed + muted.
- Invalid (local compile says `PORT_TYPE_MISMATCH`): red stroke + a centre badge "⚠"; click → popover with `errors:PORT_TYPE_MISMATCH.title` and, when `details.converter` exists, a button **"Chèn bước chuyển đổi: <converter title>"** which inserts the converter node between the two and rewires (one command).
- Edge label (Advanced only): `sourcePort → targetPort` on hover.

### 8.5 Connecting rules (prevent errors before they happen)

While dragging a wire from a port:

- Compatible target handles light up; incompatible ones dim to 30 %. Compatibility = `checkPortCompatibility(sourceType, targetType).ok` from `@agentloom/schema` (do not reimplement).
- A target input that already has an edge and is not `multiple`: dropping **replaces** the old edge (one command, undoable) — show a small toast "Đã thay đường nối cũ".
- Self-loops and edges creating a cycle are refused (cursor `not-allowed`, toast `errors:GRAPH_CYCLE.title`).
- Edges crossing a For each boundary follow ADR-0010; refuse the ones the compiler would reject.
- `runtimeCheck` edges (source `any`) are allowed and drawn normally.

### 8.6 Drop wire on empty canvas → suggestion menu

Releasing a wire on empty space opens `<SuggestMenu>` at the pointer: list of node types having **an input compatible** with the dragged output (or an output compatible with the dragged input when dragging backwards), sorted by:

1. `suggestNext` of the source type (in order),
2. then usage count (local `ui-store` stats),
3. then title.

Simple mode filters to `level: simple`. Search box on top; Enter picks; Esc closes without changes. Picking adds the node at the pointer and connects it.

### 8.7 Selection, keyboard and context menus

| Action                | Keys                                              | Notes                                              |
| --------------------- | ------------------------------------------------- | -------------------------------------------------- |
| Select all            | `Ctrl/Cmd+A`                                      |                                                    |
| Delete                | `Delete` / `Backspace`                            | deletes selected nodes + their edges (one command) |
| Duplicate             | `Ctrl/Cmd+D`                                      | offset +32/+32, new ids, internal edges kept       |
| Copy / Paste          | `Ctrl/Cmd+C` / `V`                                | clipboard format §8.8                              |
| Undo / Redo           | `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` (also `Ctrl+Y`) | §8.10                                              |
| Run selected node     | `Shift+Enter`                                     | §14.4                                              |
| Rename node           | `F2`                                              | inline title edit on the card                      |
| Fit view              | `Shift+1`                                         |                                                    |
| Tidy up (auto-layout) | `Shift+L`                                         | elkjs layered RIGHT, 80 px node gap, one command   |
| Focus palette search  | `/`                                               |                                                    |
| Shortcuts sheet       | `?`                                               | dialog listing this table (i18n)                   |
| Toggle mode           | `Ctrl+Shift+M`                                    |                                                    |
| Move selection        | arrows (16 px), Shift+arrows (64 px)              |                                                    |
| Connect without mouse | inspector "Nối tới…" (§10.7)                      | accessibility                                      |

Right-click a node: Run this step · Rename · Duplicate · Disable/Enable · Pin output (when it has output) · Delete. Right-click the canvas: Add step… (opens palette search at pointer) · Add note · Paste · Tidy up · Fit view.

### 8.8 Clipboard format

`application/json` + text fallback: `{ "agentloom": "nodes@1", "nodes": NodeInstance[], "edges": Edge[] }` containing the selected nodes and edges between them. Pasting remaps ids (collisions → suffix), offsets positions to the pointer, drops edges whose ends are missing, validates with Zod. Pasting other text into the canvas does nothing.

### 8.9 Containers (For each / Loop) — **M3, do not build in M1**

Rendered as resizable frames (React Flow parent nodes). Children have `parentId` (ADR-0010) and positions relative to the frame. Body ports (`item`, `index`, `result`) are drawn on the **inner** side of the frame edge; outer ports on the outer side. Dragging a node into a frame sets `parentId`; dragging out clears it (refuse if edges would cross scope; toast `errors:GRAPH_INVALID.title`).

### 8.10 Undo/redo (command pattern)

Every document change is a command `{ type, do(doc), undo(doc), label }` pushed on a stack (max 200). Commands: `addNode`, `removeNodes`, `moveNodes`, `updateNodeConfig` (field-level, coalesce typing within 600 ms into one command), `renameNode`, `connect`, `disconnect`, `replaceEdge`, `toggleDisabled`, `setPin`, `clearPin`, `insertConverter`, `paste`, `tidyUp`, `updateWorkflowMeta`, `addNote`, `updateNote`. Selection changes are **not** undoable. Undo/redo labels appear in the menu ("Hoàn tác: Xoá 2 bước"). Saving to the server is independent of the stack.

---

## 9. Node card (the most important component)

### 9.1 Anatomy

```
 ①                                     ②
┌─[3]──────────────────────────────── ● ─┐
│ ▣  Ask AI                         ⋯   │  ← header: icon, title, status icon, menu
│    Hỏi AI một câu, nhận câu trả lời    │  ← one-line description (Simple) / key config summary (Advanced)
├────────────────────────────────────────┤
│● Câu hỏi                   Câu trả lời●│  ← ports: inputs left, outputs right (label + type colour)
│● Ảnh (tuỳ chọn)                        │
├────────────────────────────────────────┤
│ ◆ gemini-2.5-flash · OpenRouter   ▶   │  ← footer: model badge / key setting chip, Run-this-step ▶
└────────────────────────────────────────┘
   ③ error banner / skipped note (only in those states)
```

① **Order badge**: circle top-left, the step's `order` from the plan (§14.3, computed locally with `lib/plan-order.ts` using the same rules as the engine compiler: topological order, ties by x, then y, then id). Hidden for disabled nodes. Containers' children show `3.1`, `3.2`.
② **Status dot/icon** top-right, by run state (§3.2).

### 9.2 Size and text

- Width 260 px (Simple) / 240 px (Advanced); height grows with ports; no fixed height.
- Title: `instance.label` if set, else localized `meta.title`; 1 line, ellipsis, full text in tooltip.
- Description (Simple): localized `meta.description`, 1 line.
- Key config summary (Advanced): up to 2 chips from the first two `configUi.simple` fields (e.g. prompt first 40 chars as plain text with chips rendered as `[Câu hỏi]`, a select's localized value).

### 9.3 Ports

- One row per port: handle (12 px dot, type colour; double ring for lists) + label (13 px). Inputs left-aligned, outputs right-aligned.
- Label = `PortSpec.label` localized, else humanized port name (`source_text` → "Source text"); never the raw id in Simple mode.
- Required input not connected **and** not configured → label gets a red dot and tooltip `errors:PORT_REQUIRED.title`.
- Optional input → suffix "(tuỳ chọn)" / "(optional)".
- `multiple: true` input → handle is a small rounded bar; tooltip "Nhận nhiều đường nối".
- Hovering a handle shows a tooltip: plain type name (§3.3) + description + (Advanced) the type id `list<text>`.
- Outputs that produced a value in the last run show a tiny "eye" button → opens the console preview for that port.

### 9.4 Footer

- Provider nodes (`meta` has a provider / node has `provider`): **model badge** `◆ <model short name> · <provider displayName>` + billing badge colour (Free / Subscription / Pay-per-token / On device). Click → model picker popover (§12). `"default"` shows "Model mặc định".
- Non-provider nodes: the first `configUi.simple` select/enum value as a chip, or nothing.
- **▶ Run this step** button (icon, tooltip "Chạy riêng bước này"), §14.4. Hidden while a run is active.

### 9.5 Badges (top-right, after the status icon)

`📌` pinned output (when `pinnedOutput` is set and the mode applies pins), `⏸` disabled, `🖥` local only (`meta.localOnly`, Advanced only, tooltip "Chỉ chạy trên máy của bạn"), `♻` cached in the last run. Use lucide icons (`pin`, `pause-circle`, `monitor`, `recycle`), never emoji in the real UI.

### 9.6 States

- **Selected**: `ring-2 ring-[--accent]`. **Hover**: `--shadow-popover`.
- **Disabled**: 50 % opacity, title struck-through, order badge hidden, ports still connectable.
- **Failed**: red 2 px border + banner under the card: `errors:<code>.title` (1 line) + a **fix button** from §15.3 (e.g. "Thử model khác"). Clicking the banner selects the node and opens the console on its error.
- **Skipped**: dashed border + muted, small text "Bị bỏ qua (nhánh không chạy)" / "Skipped (branch not taken)".
- **Problems (compile)**: orange 2 px outline + count badge; tooltip lists problems in plain words.
- **Running**: progress bar under the header when `node.progress` events arrive (fraction × width), else indeterminate shimmer.

### 9.7 Accessibility

Each card is focusable (`tabIndex=0`), `role="group"`, `aria-label` = "<order>. <title>, <state>". `Enter` opens the inspector; ports are reachable with arrow keys inside the card; `Space` on a port starts "connect mode" (then arrow to a target card and `Enter`).

---

## 10. Inspector (right panel)

### 10.1 Layout for a selected node

1. **Header**: icon + editable label (input), localized type title under it (muted), Advanced: `type@N` mono + version switcher when newer versions exist (switching runs `migrate` server-side — M2; show disabled in M1). Help icon → `meta.lessonUrl` or the docs page.
2. **Problems callout** (if the local compile has errors for this node): one callout per error with title + fix (§15).
3. **Main settings** — the generated form (§10.2–10.4).
4. **Model** (provider nodes): model picker (§12).
5. **"Thêm tuỳ chọn" / "More options"** (Simple mode only): collapsible containing every field not in `configUi.simple`. Collapsed by default. In Advanced mode there is no collapsible: all fields are shown in schema order with `configUi.simple` fields first.
6. **Behaviour** (Advanced only, §10.5): retry, timeout, cache, disabled.
7. **Pinned output** (§10.6).
8. **Connections** (§10.7).

### 10.2 Field order and visibility

- Simple mode main section = exactly the fields listed in `meta.configUi.simple`, in that order. If `configUi.simple` is missing: the required fields, in schema order, max 4.
- Fields that are **input ports configured by value** (a key with the same name as an input port, compile rule 6): shown under the main section as "Giá trị đầu vào" with a hint "hoặc nối một bước vào ô <port>". When the port is connected, the field is replaced by a read-only chip "Lấy từ: <source step title>".

### 10.3 JSON Schema → widget mapping (build `schema-form/` once, generic)

| Schema                                                                         | Widget                                                                  | Notes                                                                         |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `string`                                                                       | text input                                                              | `maxLength` shown as counter when ≥ 200                                       |
| `string` + `x-widget: "prompt"` or field name `prompt`/`system`/`instructions` | **Prompt editor** (§11)                                                 |                                                                               |
| `string` + `x-widget: "textarea"` or `maxLength > 200`                         | textarea (auto-grow, max 12 lines)                                      |                                                                               |
| `string` + `enum`                                                              | select (≤ 6 options: segmented control)                                 | option labels from i18n (§10.4)                                               |
| `string` + `format: "uri"`                                                     | url input with validation                                               |                                                                               |
| `string` + `x-widget: "secret"`                                                | secret picker (choose a saved credential by name; never show the value) | M1-08 provides credentials API                                                |
| `string` + `x-widget: "file"` / FileRef object                                 | file picker (upload → FileRef)                                          | M2 for uploads; M1 path text in Advanced only                                 |
| `number` / `integer` with `minimum` + `maximum`                                | slider + number input                                                   | step = 1 for integer, 0.1 for number unless `multipleOf`                      |
| `number` / `integer` otherwise                                                 | number input                                                            |                                                                               |
| `boolean`                                                                      | switch                                                                  | label right of switch                                                         |
| `array` of string                                                              | tag input (Enter adds)                                                  |                                                                               |
| `array` of objects                                                             | repeatable fieldset with add/remove/reorder                             | max 50 rows visible, virtualize beyond                                        |
| `object` with `properties`                                                     | nested fieldset (collapsible when > 4 fields)                           |                                                                               |
| `oneOf` / `anyOf` with `const` discriminator                                   | segmented control + sub-form                                            |                                                                               |
| anything else / `json`                                                         | **JSON editor** (CodeMirror, Advanced only)                             | Simple mode: read-only summary "Cài đặt nâng cao — mở chế độ Nâng cao để sửa" |

- Every string field accepts `{{ }}` templates **only** when it is a prompt editor or Advanced mode is on (Advanced shows a small `{x}` toggle "Dùng biến" on text inputs that turns them into a one-line prompt editor). Template values skip schema validation (compile rule in `execution-engine.md §1` details).
- Validation: run the type's JSON Schema on change (Ajv in the browser is allowed for this; or a simple validator for the keywords above). Invalid field: red border + message from i18n `editor:validation.<keyword>` with params (e.g. "Tối đa {{max}}"). Never show Ajv's English message.
- Defaults: show the default as the initial value; a "↺" reset button per field in Advanced mode.

### 10.4 Labels, help and option text

Lookup order for a field at JSON path `p` of type `T@N`:

1. `meta.configUi.fields[p].label|help|placeholder` (LocalizedText). This field was **added in M1-13**: `configUi.fields: Record<path, { label?, help?, placeholder?, widget?, options?: Record<value, LocalizedText> }>` (`packages/schema/src/node-definition.ts`, `plugin-sdk.md §1`). Array item fields use `<array>.<field>` (e.g. `fields.name` in `ai.extract@1`).
2. i18n `nodes:<type>.fields.<p>.label` (for core nodes shipped with the app).
3. JSON Schema `title` / `description` (English).
4. Humanized key (`max_items` → "Max items").

Enum option labels: `configUi.fields[p].options[value]` → `nodes:<type>.fields.<p>.options.<value>` → the raw value.

### 10.5 Behaviour section (Advanced only)

- **Retry**: "Thử lại tối đa" number 0–10 (default from workflow defaults, shown as placeholder), backoff segmented `Tăng dần | Cố định`, base delay ms, `on` multi-select of error classes with plain labels (`rate_limit` → "Bị giới hạn tốc độ", `timeout` → "Quá thời gian", `5xx` → "Máy chủ lỗi", `network` → "Lỗi mạng", `quota` → "Hết hạn mức", `invalid_output` → "Kết quả sai định dạng").
- **Timeout**: minutes + seconds input, placeholder "10 phút".
- **Dùng lại kết quả (cache)**: switch; disabled with explanation when the type has `sideEffects` or `cacheable: false`.
- **Tắt bước này**: switch (same as the card menu).
- **Fallback models**: list editor of model refs with the model picker (§12), drag to reorder.

Writes `retry`, `timeoutMs`, `cache`, `disabled`, `provider.fallback` on the node instance (schema `NodeInstance`).

### 10.6 Pinned output

Shown when the node has a last-run output or a pin. "📌 Ghim kết quả này" saves the last output as `pinnedOutput` (must be an object of outputs by port). Pinned → callout "Bước này dùng kết quả đã ghim khi chạy trong Studio" + buttons "Bỏ ghim", Advanced "Sửa" (JSON editor). Explain that API runs ignore pins (`execution-engine.md §4`).

### 10.7 Connections (accessibility + clarity)

Lists inputs and outputs with what they are connected to ("Câu hỏi ← Đầu vào: Chữ"). Each unconnected input has **"Nối tới…"**: a searchable list of compatible outputs of other steps (respecting the cycle and scope rules). This is the keyboard/screen-reader way to connect.

### 10.8 Workflow panel (nothing selected)

- Name, description (textarea), tags (Advanced).
- **Đầu vào của quy trình (Workflow inputs)**: editable list of `inputs` (key, type select with plain names, label, required, default). Simple mode allows text, file, image, list of text; Advanced all types and `enum`.
- **Biến (vars)**: Advanced only, key/value editor.
- **Mặc định (defaults)**: Advanced: default model, retry, timeout.
- **Kết quả trả về (outputs)**: Advanced: list of `{ key, type, from }` with a prompt-editor-style `from`.
- Mode: `sequential` (default) / `parallel` (Advanced, M2: disabled in M1).

---

## 11. Prompt editor (M1-12)

- CodeMirror 6, single component `<PromptEditor value onChange scope />`. The stored value is the template **string** (`"Tóm tắt {{ nodes.fetch.output.text }}"`).
- **Chips**: every `{{ … }}` is rendered as an atomic chip (replace decoration). Chip text is plain language: `nodes.<id>.output.<port>` → "<step title> → <port label>"; `inputs.<k>` → "Đầu vào: <label>"; `vars.<k>` → "Biến: <k>"; `item` → "Mục hiện tại"; `index` → "Số thứ tự"; `run.id` → "Mã lần chạy". Chip colour = root (nodes: port colour; inputs: accent; vars/run/env: neutral). Filters show as a small suffix ("· viết hoa").
- Hover a chip: tooltip with the source expression (Advanced) and the last value preview (truncated 200 chars).
- Backspace deletes a whole chip; arrow keys skip over it; chips are draggable inside the editor.
- **Insert variable**: typing `{{` opens autocomplete; a toolbar button "+ Biến" opens the same list. List = workflow inputs, then outputs of **ancestor steps only** (same rule as compile `EXPR_NOT_ANCESTOR`; compute from the graph), then vars, then (inside a For each) item/index. Each item shows its plain label + type chip.
- **Drag and drop**: dragging an output port label from a node card, or a value from the console's output tab, into the editor inserts the chip at the drop point.
- Parse with `parseTemplate` from `@agentloom/expr`; syntax errors underline the broken part with `errors:EXPR_SYNTAX.title`. Unknown refs → `errors:EXPR_UNKNOWN_REF.title`.
- Advanced mode toggle "Xem dạng chữ" shows the raw template source (editable); Simple mode never shows raw `{{ }}`.
- Footer: character count; for AI prompts, "Gợi ý cách viết" (M2: "Help me write this prompt", disabled in M1).

---

## 12. Model picker

Popover (from the card footer or the inspector):

- Search box; groups by provider (displayName + health dot: green ok / red failing / gray unknown), each model row: name, billing badge, capability icons (vision, tools, json), context size (Advanced), price per MTok when known (Advanced).
- First option: **"Model mặc định"** (`provider.ref = "default"`), showing which model that is.
- Only models whose capabilities satisfy what the node type needs (e.g. image input → `vision`). Others hidden in Simple mode, shown disabled with the reason in Advanced.
- Footer: "Thêm nhà cung cấp AI…" → `/providers`; "Làm mới danh sách".
- Writes `node.provider.ref` = `providerId:model`.
- Data: `GET providers` + `GET providers/:id/models` (§21).

---

## 13. Console (bottom panel)

Tabs: **Kết quả (Output)** · **Nhật ký (Logs)** (Advanced only) · **Lần chạy (Runs)** (last 10 runs of this workflow).

### 13.1 Output tab

- Left list: steps in plan order with state icon, duration, (Advanced) tokens + cost. Click selects the step on the canvas too.
- Right: previews for the selected step, one block per output port, chosen by port type:

| Type                    | Preview                                                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `text`                  | readable text (Markdown rendered safely when the node type says so; else plain), copy button, live streaming from `node.text_delta` |
| `json`                  | collapsible tree (Simple: max depth 2 + "Xem thêm"), Advanced: raw JSON tab                                                         |
| `image` / `list<image>` | grid of thumbnails, click → lightbox                                                                                                |
| `audio`                 | audio player with waveform-less simple controls                                                                                     |
| `video`                 | video player                                                                                                                        |
| `subtitles`             | table (start, end, text, translation) — M3 editor                                                                                   |
| `file`                  | file chip (name, size, mime) + download                                                                                             |
| `any`                   | detect by value: string → text, FileRef → file, else json                                                                           |

- Values are `FileRef`s for media: load via `GET files/:id` (§21). Never embed huge base64 in the DOM.
- Above previews: chips "⏱ 1,2 s", "🪙 830 token", "≈ 0,002 $" (Advanced), "♻ Dùng lại" when cached, "Thử lần 2" when attempt > 1.
- Failed step: the error callout (§15) instead of previews, plus "Xem chi tiết" (Advanced: serialized error JSON without stack).

### 13.2 Logs tab (Advanced)

Virtualized list of `node.log` events + engine lifecycle lines, filter by step and level, search, copy all. Monospace 12 px. Secrets never appear (server masks them).

### 13.3 Runs tab

Last 10 runs: status, trigger, started, duration, cost. Click → load that run's states onto the canvas (read-only overlay) or open `/runs/:runId`.

### 13.4 Performance

Virtualize lists > 100 rows. Streaming text appends are batched per animation frame. Max 1 MB of text per preview in the DOM (truncate with "Tải toàn bộ").

---

## 14. Running from the Studio

### 14.1 Run the workflow

1. Flush the pending autosave.
2. If workflow inputs exist and are required → Run inputs dialog (§14.2).
3. `POST runs` with `{ workflowId, version: "draft", inputs, trigger: "manual" }` (Studio runs use pins: `usePins` defaults to true for `manual`).
4. Server returns `{ runId }` → open the WebSocket subscription (§21.3) from `sinceSeq: 0`.
5. Set every planned step to `pending`; apply events (§14.3).
6. On `run.finished`: toast ("Chạy xong ✓" / "Có bước bị lỗi" / "Đã dừng"), keep states on the canvas until the next edit of that node (then that node returns to `idle`).

`start` errors: `WORKFLOW_INVALID` → open Problems with the returned `details.errors`; `INPUT_INVALID` → reopen the inputs dialog with field errors from `details.issues`.

### 14.2 Run inputs dialog

Generated from `workflow.inputs` with the same schema-form widgets (§10.3). Labels = input `label` (I18nText) or humanized key. Remembers the last values per workflow (localStorage). Primary button "Chạy".

### 14.3 Event → UI state mapping (from `RunEvent`, `execution-engine.md §10`)

| Event                              | Canvas                                                                                                           | Console                                |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `run.started`                      | all plan steps `pending`                                                                                         | clear output tab, open console         |
| `node.started`                     | step `running` (attempt N > 1 → "Thử lần N")                                                                     | step row running                       |
| `node.progress`                    | progress bar                                                                                                     | —                                      |
| `node.text_delta`                  | —                                                                                                                | append text to the step's text preview |
| `node.log`                         | —                                                                                                                | logs tab line                          |
| `node.succeeded`                   | `succeeded`; fetch outputs (`GET runs/:id/nodes/:nodeId`) lazily when the step is selected or visible in console | previews                               |
| `node.cached`                      | `cached`                                                                                                         | previews + "Dùng lại" chip             |
| `node.skipped`                     | `skipped`; edges into it dashed                                                                                  | row muted                              |
| `node.failed` (`willRetry: true`)  | stays `running`, small "Đang thử lại…"                                                                           | log line                               |
| `node.failed` (`willRetry: false`) | `failed` + banner                                                                                                | error callout                          |
| `run.waiting_human` (M3)           | `waiting`                                                                                                        | review form                            |
| `run.usage`                        | —                                                                                                                | totals in the console header           |
| `run.finished`                     | final; unfinished steps stay `pending` → shown as idle                                                           | totals, toast                          |

Batch incoming events per `requestAnimationFrame`. Ignore events with `seq` ≤ last applied (idempotent). On reconnect, resubscribe with `sinceSeq = lastSeq`.

### 14.4 Run this step (M1-14)

`▶` on a card / `Shift+Enter`:

- If the step's upstream steps all have outputs from the **latest run of this workflow** (or pins): `POST runs/:lastRunId/rerun-from` with `{ nodeId, version: "draft", stopAfter: nodeId }` — reuses upstream results, runs only this step.
- Otherwise: run the workflow up to this step: `POST runs` with `{ …, stopAfter: nodeId }` (upstream runs normally).
- **Backend gap:** the engine has `rerunFrom` but no `stopAfter` yet. M1-14 must add `stopAfter?: string` to `StartRunRequest` / `rerunFrom` options (engine: stop after that node succeeds; later steps stay pending; run status `succeeded`), with `execution-engine.md` updated in the same change.

### 14.5 Estimate (top bar)

From the local plan: step count; rough time = Σ per-type typical seconds (`meta` has none yet → use 2 s for `ai`, 0.2 s others, mark "~"); cost = unknown unless pricing is known (show "chưa rõ"); subscription steps = CLI/`localOnly` nodes. Keep it simple and honest; never show fake precision.

### 14.6 Run detail page (`/runs/:runId`)

Header: status, trigger, started, duration, tokens, cost. Body: timeline (one bar per step, duration-proportional, colour by state); click a bar → inputs, resolved config (secrets masked server-side), outputs (same previews), logs, provider used, attempts. Actions: **Chạy lại từ bước này** (re-run from here, `rerunFrom`), **Ghim kết quả** (pin into the draft), **Sao chép dạng JSON** (Advanced).

---

## 15. Problems and errors

### 15.1 Local compile (instant feedback)

Run a **browser-side check** on every document change (debounced 300 ms) in `lib/compile-local.ts`: schema validation (`parseWorkflow`), port compatibility (`checkPortCompatibility`), required inputs, cycles, expression parse (`parseTemplate`/`extractJsonRefs`) and ancestor refs. These mirror engine compile steps 1, 4–7 (`execution-engine.md §1`). The server compile on run stays authoritative; when it returns `WORKFLOW_INVALID` with `details.errors`, those replace the local list.

Each problem: `{ code, nodeId?, edgeId?, field?, port? }` → shown on the node (orange outline + count), on the edge (red), in the inspector field (red), and in the **Problems panel** (list with "Đi tới" focusing the element).

### 15.2 Error callout component

`<ErrorCallout error={SerializedError} />`: icon, `t("errors:<code>.title")`, `t("errors:<code>.fix")`, optional fix action button (§15.3), Advanced "Chi tiết" (code + details, never stack). Used in node banners, console, toasts, dialogs.

### 15.3 Fix actions (M1 set)

| Code                                                     | Button (vi)             | Action                                         |
| -------------------------------------------------------- | ----------------------- | ---------------------------------------------- |
| `PORT_TYPE_MISMATCH` (with `details.converter`)          | "Chèn bước chuyển đổi"  | insert converter (§8.4)                        |
| `PORT_REQUIRED`                                          | "Nối hoặc điền dữ liệu" | select node, focus that input in the inspector |
| `NODE_CONFIG_INVALID`                                    | "Mở cài đặt"            | select node, focus `details.field`             |
| `EXPR_NOT_ANCESTOR` / `EXPR_UNKNOWN_REF` / `EXPR_SYNTAX` | "Sửa biến"              | focus the prompt field                         |
| `GRAPH_CYCLE`                                            | "Xem vòng lặp"          | highlight `details.nodeIds`                    |
| `PROVIDER_AUTH`                                          | "Kiểm tra khoá API"     | open `/providers/:id`                          |
| `PROVIDER_QUOTA` / `PROVIDER_RATE_LIMIT`                 | "Dùng model khác"       | open the model picker on that node             |
| `PROVIDER_UNAVAILABLE` / `PROVIDER_TIMEOUT`              | "Chạy lại"              | rerun from that node                           |
| `PROVIDER_INVALID_OUTPUT`                                | "Chạy lại"              | rerun from that node                           |
| `NODE_TIMEOUT`                                           | "Tăng thời gian chờ"    | Advanced: focus timeout; Simple: rerun         |
| `INPUT_INVALID`                                          | "Sửa đầu vào"           | reopen the inputs dialog                       |
| `NODE_TYPE_MISSING`                                      | "Thay bằng bước khác"   | open the palette search                        |
| `CLI_NOT_LOGGED_IN` (M2)                                 | "Cách đăng nhập"        | open help                                      |
| any other                                                | —                       | no button                                      |

### 15.4 Toasts

Bottom-right, max 3, 5 s (errors 8 s, with "Xem" action). Success toasts only for run finished, import done, export done.

---

## 16. First-run wizard (M1-15) — `/welcome`

Full-screen, 3 steps with a step indicator; "Bỏ qua" (skip) top-right on every step; re-open from Settings.

1. **Chọn AI của bạn (Choose your AI)**
   - `GET providers/detect` (§21): cards for what was found: "Ollama · 2 model", "LM Studio", "9Router đang chạy" (needs key → inline password field + "Lấy key ở đâu?" link), and CLI agents (M2).
   - Nothing found → card "Dán khoá OpenRouter" (password input + link "Cách lấy khoá") and card "Cài Ollama (miễn phí, chạy trên máy)" with a short guide link.
   - Each card has **"Kiểm tra"** (health check) → green "Kết nối được" or the error callout.
   - Choose the **default model** (dropdown of that provider's models; preselect the first text model).
   - Primary button "Tiếp tục" enabled when one provider is healthy and a default model is chosen.
2. **Bạn muốn làm gì? (What do you want to do?)** — 6 cards (`ui-ux.md §1`): Dịch video · Tạo ảnh · Viết nội dung · Xử lý tệp · Làm việc với trợ lý lập trình · Tự thiết kế. In M1 only "Viết nội dung" and "Tự thiết kế" are enabled; the others show "Sắp có".
3. **Mở quy trình mẫu**: "Viết nội dung" opens a prepared draft `Input → Ask AI → Save file` (the M1 exit-gate workflow, built client-side from `node-types`); "Tự thiết kế" opens an empty workflow. Then a **coach mark** on the Run button: "Bấm Chạy để thử ngay" (dismissible, shown once).

Saves `wizardDone: true` + default model via `PUT settings`.

---

## 17. Simple vs Advanced matrix

| Element                                  | Simple                              | Advanced                   |
| ---------------------------------------- | ----------------------------------- | -------------------------- |
| Palette types                            | `level: simple` only                | all, with "Nâng cao" chip  |
| Type ids (`ai.prompt@1`)                 | never                               | tooltips, inspector header |
| Card description                         | localized description               | key config summary         |
| Inspector fields                         | `configUi.simple` + "Thêm tuỳ chọn" | all fields                 |
| Behaviour (retry/timeout/cache/fallback) | hidden                              | shown                      |
| JSON editor fields                       | read-only summary                   | editable                   |
| Raw template text                        | never                               | "Xem dạng chữ"             |
| `{x}` variables in plain text fields     | hidden                              | shown                      |
| Logs tab                                 | hidden                              | shown                      |
| Tokens / cost chips                      | cost total only (in console header) | per step                   |
| Minimap                                  | > 12 nodes                          | always                     |
| Edge labels                              | never                               | on hover                   |
| Export/Import JSON                       | hidden                              | menu                       |
| Workflow vars / outputs / defaults       | hidden                              | shown                      |
| Error details                            | title + fix                         | + code + details           |
| Local-only badge                         | hidden                              | shown                      |
| Later-milestone pages (Agents, MCP, …)   | hidden                              | "Coming soon"              |

Switching modes never changes the document; it only changes what is shown.

---

## 18. i18n

- **Namespaces**: `common` (buttons, port types, states, units), `editor`, `errors` (exists), `nodes` (core node field labels/options), `wizard`, `runs`, `settings`. Files `src/i18n/<lang>/<ns>.json`.
- **Keys**: dot paths, lowerCamel segments: `editor:topBar.run`, `editor:palette.group.askAi`, `common:state.running`, `nodes:ai.prompt.fields.prompt.label`.
- **Language**: default from `navigator.language` (`vi*` → vi, `ja*` → ja, else en); setting overrides; fallback chain `current → en`.
- **Formatting**: `Intl` for numbers, dates (relative times "2 phút trước"), currency (USD with 3 decimals for small costs), durations.
- **Plurals**: i18next plural keys (`_one`, `_other`); Vietnamese and Japanese use `_other` only.
- **`I18nText` / `LocalizedText`** values from the schema (`string | { vi?, en?, ja? }`): resolve with `lib/i18n-text.ts` → current language, then `en`, then any.
- A Vitest test fails when a key exists in one language file and not in the others (extend the existing `apps/web/tests/i18n/errors.test.ts` pattern to every namespace).

### 18.1 Vietnamese wording (use these words, consistently)

| Concept                  | vi (UI)               | Avoid                  |
| ------------------------ | --------------------- | ---------------------- |
| workflow                 | quy trình             | luồng, workflow        |
| node on the canvas       | bước                  | node                   |
| node type (palette item) | khối                  | node type              |
| edge                     | đường nối             | edge, link             |
| input port / output port | ô đầu vào / ô kết quả | port                   |
| run (noun / verb)        | lần chạy / chạy       | execute                |
| prompt                   | yêu cầu cho AI        | prompt (Simple mode)   |
| model                    | model AI              | mô hình (fine in docs) |
| provider                 | nhà cung cấp AI       | provider               |
| cache hit                | dùng lại kết quả      | cache                  |
| pin                      | ghim kết quả          | pin                    |
| For each                 | Với từng mục          | foreach                |
| Simple / Advanced mode   | Cơ bản / Nâng cao     | Simple/Advanced        |
| template                 | mẫu                   | template               |
| lesson                   | bài học               |                        |

Tone: short, friendly, second person "bạn", no jargon, no exclamation marks except success toasts. English: sentence case. Japanese: polite form (です/ます).

---

## 19. Accessibility (AA)

- Everything reachable by keyboard: palette (arrow keys, Enter), canvas (Tab through cards in plan order, arrows move selection, connect mode §9.7), inspector, console.
- Visible focus ring (`--accent`, 2 px) on every interactive element.
- Contrast ≥ 4.5:1 for text, 3:1 for icons/borders, in both themes; state is never conveyed by colour alone (icon + text too).
- `aria-live="polite"` region announces run start/finish and node failures.
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- Hit targets ≥ 24 px (ports have an invisible 24 px hit area around the 12 px dot).

---

## 20. Performance budgets

- Canvas: 300 nodes / 400 edges pan and zoom at ≥ 50 fps on a mid laptop; node cards memoized (`React.memo` + stable selectors); no re-render of all nodes when one node's state changes (state per node from `run-store` with selectors by id).
- First load of the editor ≤ 2 s on localhost (code-split routes; CodeMirror and elkjs lazy-loaded).
- WS events batched per animation frame; console lists virtualized beyond 100 rows.
- Autosave payload: the whole document; skip when unchanged (hash).

---

## 21. Studio data contract (implemented by `apps/server` in M1-09)

The Studio uses an **internal** API (same origin, session cookie when auth is on; `public-api.md §2`). All responses JSON; errors `{ error: { code, message, hint?, requestId } }` (`apps/server` already uses this shape). Base path `/api/studio`. The Studio only uses `code` (+ `details`) for display.

### 21.1 REST (TanStack Query keys in `api/keys.ts`)

As implemented in M1-09 (`apps/server/src/studio/studio-routes.ts`; tests in `apps/server/tests/studio-routes.test.ts`). Bodies are strict: unknown fields → `400 INPUT_INVALID` with `details.issues: { key, message }[]`. Lists are newest first; `nextCursor` is present only when the page is full, and is passed back as `?cursor=`.

| Method & path                               | Request                                                                                                              | Response                                                                                                                                                                                       | Used by                           |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `GET /api/studio/auth`                      | —                                                                                                                    | `{ required, configured, signedIn }` (always reachable)                                                                                                                                        | shell (login screen)              |
| `POST /api/studio/auth/setup`               | `{ password }` (≥ 8 chars; only while no password is set)                                                            | `{ signedIn: true }` + session cookie                                                                                                                                                          | first start with auth on          |
| `POST /api/studio/auth/login`               | `{ password }`                                                                                                       | `{ signedIn: true }` + session cookie; wrong password → `401 AUTH_REQUIRED`                                                                                                                    | login screen                      |
| `POST /api/studio/auth/logout`              | —                                                                                                                    | `204`                                                                                                                                                                                          | user menu                         |
| `GET /api/studio/node-types`                | —                                                                                                                    | `NodeDefinitionMeta[]` (`type` and `version` are separate fields)                                                                                                                              | palette, inspector, local compile |
| `GET /api/studio/workflows`                 | `?cursor&limit` (≤ 100, default 50)                                                                                  | `{ items: { id, name, updatedAt, lastRun?: { status, at } }[], nextCursor? }`                                                                                                                  | list                              |
| `POST /api/studio/workflows`                | `{ name }` or `{ doc: Workflow, name? }` (import)                                                                    | `201 { id, doc }`; id = slug of the name, or the imported doc's own id; `-2`, `-3`… on collision                                                                                               | new / import                      |
| `GET /api/studio/workflows/:id`             | —                                                                                                                    | `{ id, draft: Workflow, versions: { version, note, published, createdAt }[] }`                                                                                                                 | editor                            |
| `PUT /api/studio/workflows/:id/draft`       | `Workflow` (its `id` is overwritten with `:id`)                                                                      | `{ savedAt }`                                                                                                                                                                                  | autosave                          |
| `DELETE /api/studio/workflows/:id`          | —                                                                                                                    | `204`                                                                                                                                                                                          | list                              |
| `POST /api/studio/runs`                     | `{ workflowId, version?: number \| "latest" \| "draft" (default draft), inputs?, usePins? }` (+ `stopAfter?`, M1-14) | `201 { runId }`                                                                                                                                                                                | run                               |
| `POST /api/studio/runs/:runId/rerun-from`   | `{ nodeId, overrides?: { [nodeId]: { [port]: value } }, version? }` (+ `stopAfter?`, M1-14)                          | `201 { runId }`                                                                                                                                                                                | run this step / re-run from       |
| `POST /api/studio/runs/:runId/cancel`       | —                                                                                                                    | `204`                                                                                                                                                                                          | stop                              |
| `GET /api/studio/runs`                      | `?workflowId&status&cursor&limit`                                                                                    | `{ items: RunRecord[], nextCursor? }`                                                                                                                                                          | runs tab/page                     |
| `GET /api/studio/runs/:runId`               | —                                                                                                                    | `{ run: RunRecord, nodes: NodeRunRecord-without-output[] }` (latest attempt per node: `nodeId, status, attempt, startedAt?, finishedAt?, providerUsed?, error?, tokensIn, tokensOut, costUsd`) | run detail, canvas overlay        |
| `GET /api/studio/runs/:runId/nodes/:nodeId` | —                                                                                                                    | `{ nodeId, output?, attempts: NodeRunRecord[] }` (resolved inputs / masked config: later, with M1-14)                                                                                          | previews, run detail              |
| `GET /api/studio/files/:fileId`             | optional `Range: bytes=a-b`                                                                                          | file bytes, `Accept-Ranges: bytes`; one range → `206`; unsatisfiable → `416`                                                                                                                   | previews                          |
| `GET /api/studio/providers`                 | —                                                                                                                    | `{ id, kind, adapter, displayName, billing, baseUrl?, hasKey, enabled }[]` (health: ask per provider)                                                                                          | model picker, providers page      |
| `GET /api/studio/providers/:id/models`      | `?refresh=1`                                                                                                         | `ModelInfo[]` (cached 24 h)                                                                                                                                                                    | model picker                      |
| `POST /api/studio/providers`                | `{ id, preset?, adapter?, baseUrl?, apiKey?, displayName? }`                                                         | `201` the provider row above (key never echoed; stored as credential `provider.<id>.apiKey`)                                                                                                   | wizard, providers page            |
| `DELETE /api/studio/providers/:id`          | —                                                                                                                    | `204`                                                                                                                                                                                          | providers page                    |
| `POST /api/studio/providers/:id/health`     | —                                                                                                                    | `HealthResult`                                                                                                                                                                                 | wizard "Kiểm tra"                 |
| `GET /api/studio/providers/detect`          | —                                                                                                                    | `{ preset, baseUrl, models }[]` (local presets + 9router; a `401` counts as found with `models: 0`)                                                                                            | wizard step 1                     |
| `GET /api/studio/credentials`               | —                                                                                                                    | `{ name, providerKind, hint, createdAt, updatedAt }[]` (never the value)                                                                                                                       | credentials page                  |
| `PUT /api/studio/credentials/:name`         | `{ value, providerKind? = "generic" }`                                                                               | the masked row                                                                                                                                                                                 | credentials page                  |
| `DELETE /api/studio/credentials/:name`      | —                                                                                                                    | `204`                                                                                                                                                                                          | credentials page                  |
| `GET /api/studio/settings`                  | —                                                                                                                    | `{ language?, theme: "system"\|"light"\|"dark", defaultMode: "simple"\|"advanced", defaultModel?, wizardDone }`                                                                                | shell                             |
| `PUT /api/studio/settings`                  | partial of the above                                                                                                 | same                                                                                                                                                                                           | settings, wizard                  |

Every route except `/auth*` answers `401 AUTH_REQUIRED` without a valid session when auth is on (`security.md §2`). Settings live in `<dataDir>/settings.json` (Studio preferences, written atomically), not in `config.yaml`, which stays the server's start-up config.

Types come from `@agentloom/schema` (`Workflow`, `NodeDefinitionMeta`, `RunEvent`, `SerializedError`, `ModelInfo`, `HealthResult`). `RunRecord`, `NodeRunRecord` and the request bodies are not yet DTOs in `packages/schema`: the web types them in `src/api/types.ts` from the shapes in `packages/engine/src/run-store.ts` and this table, and M1-10 moves them into `packages/schema` once the web consumes them.

### 21.2 Query rules

- Query keys: `["nodeTypes"]`, `["workflows", params]`, `["workflow", id]`, `["runs", params]`, `["run", runId]`, `["runNode", runId, nodeId]`, `["providers"]`, `["models", providerId]`, `["settings"]`.
- `staleTime`: node types 5 min, providers 1 min, others 0. The editor document lives in the graph store after the first load (the query is not the source of truth while editing).
- Mutations invalidate the relevant keys; optimistic updates only for rename and settings.

### 21.3 WebSocket (run events)

- URL `ws(s)://<host>/api/studio/ws`. Client → server: `{ "type": "subscribe", "runId": "...", "sinceSeq": 0 }`, `{ "type": "unsubscribe", "runId": "..." }`. Server → client: `{ "type": "event", "runId": "...", "event": RunEvent }`, `{ "type": "error", "runId"?: "...", "error": { code, message } }` (an unparsable message → `INPUT_INVALID` without `runId`; an unknown run → `NOT_FOUND` with it). Subscribing again to the same run replaces the earlier subscription. The socket is behind the same session cookie as REST. Closing the server terminates open sockets.
- Validate every incoming `event` with `RunEvent.safeParse` (drop invalid, log in dev).
- Reconnect with exponential backoff (0.5 s → 8 s) and resubscribe with the last `seq`.

### 21.4 Mock mode (build the UI before the server exists)

`pnpm --filter @agentloom/web dev:mock` starts Vite with MSW handlers from `src/mocks/`:

- fixtures: **the real metadata of all 15 core nodes** (`src/mocks/fixtures/node-types.json`, a dump of `GET /api/studio/node-types`). A server test fails when the registry and the fixture differ (refresh the fixture from the endpoint);
- a workflow `demo` (Input → Ask AI → Save file);
- a fake run: emits the `RunEvent` sequence of a successful run with `node.text_delta` streaming over ~3 s, plus a variant that fails with `PROVIDER_RATE_LIMIT` then succeeds (`willRetry`).

The mock handlers implement exactly §21.1/§21.3 so that switching to the real server needs no UI change.

---

## 22. Testing

- **Unit/component (Vitest + Testing Library)** in `apps/web/tests/`, mirroring `src/`. Required:
  - graph-store commands (do/undo for each command type);
  - plan order (same results as the engine compiler on shared fixtures);
  - local compile problems;
  - schema-form widget mapping (each row of §10.3);
  - prompt editor (chip rendering, autocomplete lists ancestors only, Backspace deletes a chip);
  - event → state mapping (§14.3);
  - i18n completeness for every namespace.
- **E2E (Playwright)** in `apps/web/e2e/`, against the server with the `fake:echo` provider (or mock mode until M1-09):
  1. wizard → template → Run → succeeded;
  2. build Input → Ask AI → Save file from an empty canvas, by drag and drop only, and run it (the M1 exit gate);
  3. port mismatch shows a red edge and "Chèn bước chuyển đổi";
  4. a failed step shows a banner; "Chạy lại" re-runs from it, and the earlier steps show "Dùng lại";
  5. run this step;
  6. the mode toggle hides and shows the elements in §17;
  7. keyboard-only: add a node, connect via "Nối tới…", run.
- **Selectors**: `data-testid` on interactive elements, kebab-case `area-thing` (`palette-item-ai-prompt`, `node-card-prompt`, `inspector-field-prompt`, `topbar-run`). Never select by translated text.
- Screenshots in E2E for the editor in both themes and in vi + en (visual review only, not pixel-diff gating in M1).

---

## 23. Build order and acceptance criteria (map to `docs/ROADMAP.md`)

Do the tasks **in this order**. Each task ends with `pnpm lint && pnpm typecheck && pnpm test` green (+ `pnpm test:e2e` when listed), i18n keys in vi/en/ja, `PROGRESS.md` + `ROADMAP.md` updated, and `HANDOFF.local.md` refreshed.

| Task                             | Scope                                                                                                                                                                                                                                                                                                                                                                      | Done when                                                                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1-10** Studio shell           | Vite + React + Tailwind tokens + shadcn base + router + app shell + editor layout (§5) with empty palette/canvas/inspector/console panels, graph store with undo/redo (§8.10), React Flow canvas rendering a workflow from mock mode (§21.4), node card (§9) with static states, typed edges (§8.4), connect rules (§8.5), keyboard table (§8.7) basics, autosave via mock | the demo workflow renders; nodes can be added from a temporary list, moved, connected (compatible only), deleted, undone/redone; layout persists; unit tests for store + plan order |
| **M1-11** Inspector forms        | schema-form (§10.3), field lookup (§10.4) incl. the `configUi.fields` schema addition, Simple/Advanced split (§10.2, §17), behaviour section (§10.5), workflow panel (§10.8), palette (§7)                                                                                                                                                                                 | every widget row has a test; editing a field updates the card summary and is undoable                                                                                               |
| **M1-12** Prompt editor          | §11 entirely                                                                                                                                                                                                                                                                                                                                                               | chips, autocomplete (ancestors only), drag output → chip, syntax errors shown, raw view in Advanced                                                                                 |
| **M1-13** Core nodes             | (backend, `packages/nodes-core`) — the Studio only needs their metadata to render correctly                                                                                                                                                                                                                                                                                | the palette shows them in Simple mode with vi/en/ja titles                                                                                                                          |
| **M1-14** Test run & live states | §13, §14 (incl. the engine `stopAfter` addition), run detail page minimal (§14.6)                                                                                                                                                                                                                                                                                          | run from Studio against the real server with `fake:echo`; states and previews update live; run this step; re-run from a failed step; E2E 2, 4, 5                                    |
| **M1-15** Wizard                 | §16 + providers page basic                                                                                                                                                                                                                                                                                                                                                 | E2E 1; Ollama/OpenRouter detection works against mocks and the real server                                                                                                          |
| **M1-17** i18n                   | §18 for every namespace, language switch in Settings, completeness test                                                                                                                                                                                                                                                                                                    | switching vi/en/ja changes every visible string; no missing keys                                                                                                                    |

Later milestones (do **not** build now): For each frames (M3), human review form (M3), templates gallery and lessons drawer (M3), describe-to-build and explain (M2+), publishing and versions UI (M2), agents/MCP/engines/API-keys pages (M2+).

---

## 24. Review checklist (paste into every UI PR description)

- [ ] No hard-coded user-visible strings; vi/en/ja keys added.
- [ ] Simple-mode decision made for every new element (§17).
- [ ] No raw JSON, ids, stacks, `{{ }}` source or English server messages in Simple mode.
- [ ] Errors shown via `<ErrorCallout>` with code → title/fix (+ action where listed).
- [ ] Only tokens/Tailwind classes; no hex colours; lucide icons only.
- [ ] Document changes go through graph-store commands (undoable).
- [ ] No imports from engine/providers/db; server access only via `api/`.
- [ ] Keyboard reachable, focus visible, `aria-label`s translated.
- [ ] Unit tests for new logic; E2E updated when a user flow changed; `data-testid`s added.
- [ ] Works in mock mode and against the real server.

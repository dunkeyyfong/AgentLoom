---
title: Phát triển trên máy
description: Cài đặt monorepo và chạy các bước kiểm tra.
---

## Yêu cầu

- Node.js **22.12 trở lên** (Node 22 LTS)
- pnpm qua corepack (`corepack enable`)
- [uv](https://docs.astral.sh/uv/) — chỉ cần cho worker media viết bằng Python (tuỳ chọn)

## Cài đặt

```bash
corepack enable
pnpm install
```

## Kiểm tra (Definition of Done)

```bash
pnpm lint && pnpm typecheck && pnpm test   # Biome, TypeScript, Vitest
pnpm depcruise                             # luật phụ thuộc giữa các package
cd workers/python && uv sync && uv run pytest
```

## Trang tài liệu này

```bash
pnpm --filter @agentloom/docs dev      # http://localhost:4321
pnpm --filter @agentloom/docs build
```

Các trang nằm trong `apps/docs/src/content/docs/` — tiếng Anh ở thư mục gốc, bản dịch trong `vi/` và `ja/`. Trang nào chưa dịch sẽ hiện bản tiếng Anh.

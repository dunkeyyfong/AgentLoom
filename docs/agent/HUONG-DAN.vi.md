# Hướng dẫn dùng bộ file này với AI agent (cho Phong)

## Agent nào đọc file nào

| Agent                                                     | Tự đọc                                                |
| --------------------------------------------------------- | ----------------------------------------------------- |
| Antigravity CLI (`agy`), Codex, Cursor, OpenCode, Copilot | `AGENTS.md` (gốc + thư mục con khi làm việc trong đó) |
| Claude Code                                               | `CLAUDE.md` → tự import `AGENTS.md`                   |
| Gemini CLI (bản API key)                                  | `GEMINI.md` → trỏ về `AGENTS.md`                      |
| Cursor                                                    | thêm `.cursor/rules/agentloom.mdc`                    |
| GitHub Copilot                                            | thêm `.github/copilot-instructions.md`                |

Chỉ sửa luật ở **`AGENTS.md`**; các file kia chỉ trỏ về nó, nên không bao giờ lệch nhau.

## Cách chống "đi lệch"

1. Thứ tự ưu tiên: ADR đã Accepted > specs > PLAN/ROADMAP > AGENTS.md > code hiện có (`AGENTS.md §2`).
2. Agent muốn làm khác spec → phải viết ADR `Proposed` rồi dừng, không tự đổi.
3. `docs/agent/PROGRESS.md` là sổ nhật ký chung: agent đọc đầu phiên, ghi cuối phiên → agent khác vào sau biết đang ở đâu.
4. `docs/ROADMAP.md` có mã task (M0-01…): agent chỉ làm task của milestone hiện tại.
5. Hai quyết định lớn đã chốt: license Apache-2.0 (ADR-0002) và tự viết engine, không dùng Mastra (ADR-0006).

## Câu lệnh mở đầu nên dùng

```text
Đọc AGENTS.md, docs/agent/PROGRESS.md và milestone hiện tại trong docs/ROADMAP.md.
Làm task M0-03. Trước khi code, viết plan theo docs/agent/TASK_TEMPLATE.md.
Xong thì chạy lint/typecheck/test, cập nhật PROGRESS.md và tick ROADMAP.md.
```

Khi giao việc mơ hồ:

```text
Biến yêu cầu sau thành task theo docs/agent/TASK_TEMPLATE.md, chỉ ra spec liên quan,
hỏi tôi nếu đụng tới ADR đang Proposed. Chưa code.
Yêu cầu: <...>
```

Khi đổi agent giữa chừng (ví dụ từ Claude Code sang Antigravity):

```text
Đọc docs/agent/PROGRESS.md mục "In progress" và tiếp tục đúng task đó.
Không đổi hướng thiết kế; nếu thấy spec có vấn đề thì ghi vào "Needs human decision".
```

## Việc bạn cần làm trước khi cho agent code

- [x] Chốt ADR-0002 (license): sửa `Status: Accepted` + ghi quyết định.
- [x] Cho agent làm spike M0-08 rồi tự bạn chốt ADR-0006 (tự viết engine, không dùng Mastra).
- [ ] Khi tài liệu kế hoạch tiếng Việt (Claude Doc) thay đổi, cập nhật `docs/PLAN.md` / spec tương ứng (hoặc nhờ agent làm, kèm link đoạn thay đổi).

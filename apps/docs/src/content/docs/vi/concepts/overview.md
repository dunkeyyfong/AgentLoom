---
title: Khái niệm cơ bản
description: Workflow, khối, cổng, lượt chạy và nhà cung cấp mô hình trong hai phút.
---

| Khái niệm                   | Ý nghĩa                                                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Workflow**                | Một file JSON mô tả các bước và cách chúng nối với nhau. Dễ chia sẻ và lưu trong Git.                                                                                       |
| **Khối (node)**             | Một bước làm một việc: tải trang web, hỏi AI, dịch phụ đề, lưu file. Mỗi loại khối có tên kèm phiên bản, ví dụ `ai.generate@1`.                                             |
| **Cổng (port)**             | Đầu vào hoặc đầu ra có kiểu của một khối (`text`, `image`, `audio`, `video`, `subtitles`, `file`, `json`, `any`, hoặc danh sách của chúng). Chỉ nối được các cổng hợp kiểu. |
| **Dây nối (edge)**          | Đường nối từ cổng ra của khối này sang cổng vào của khối khác.                                                                                                              |
| **Biểu thức**               | `{{ inputs.topic }}` hoặc `{{ nodes.fetch.output.text \| truncate(100) }}` trong lời nhắc hay cài đặt, được điền giá trị khi khối chạy.                                     |
| **Lượt chạy (run)**         | Một lần chạy workflow. Các khối chạy lần lượt; khối nào lỗi thì chạy lại từ khối đó, không phải làm lại từ đầu.                                                             |
| **Nhà cung cấp (provider)** | Nơi khối AI lấy mô hình: API key, cổng trung gian (OpenRouter, LiteLLM), mô hình trên máy, hoặc CLI agent đã đăng nhập. Viết dạng `providerId:model`.                       |

Bảng thuật ngữ đầy đủ và các đặc tả nằm trong repo: [`docs/GLOSSARY.md`](https://github.com/dunkeyyfong/AgentLoom/blob/main/docs/GLOSSARY.md) và [`docs/specs/`](https://github.com/dunkeyyfong/AgentLoom/tree/main/docs/specs).

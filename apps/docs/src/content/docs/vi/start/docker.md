---
title: Chạy bằng Docker
description: Khởi động AgentLoom bằng Docker Compose, không cần cài Node.js.
---

Docker là cách dễ nhất để dùng thử AgentLoom: một lệnh, không phải cài thêm gì.

## Cần chuẩn bị

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, macOS) hoặc Docker Engine kèm Compose (Linux).
- Mã nguồn AgentLoom (tải file ZIP trên GitHub hoặc `git clone`).

## Khởi động

Trong thư mục AgentLoom:

```bash
docker compose up -d --build
```

Lần đầu build mất vài phút. Sau đó kiểm tra:

```bash
curl http://127.0.0.1:4777/api/v1/health
```

Thấy `{"ok":true,...}` là đã chạy. Giao diện Studio sẽ mở ở cùng địa chỉ này khi được phát hành.

## Lệnh hay dùng

| Việc                             | Lệnh                                       |
| -------------------------------- | ------------------------------------------ |
| Xem log                          | `docker compose logs -f`                   |
| Dừng                             | `docker compose down`                      |
| Cập nhật sau khi lấy code mới    | `docker compose up -d --build`             |
| Mô hình chạy trên máy với Ollama | `docker compose --profile local-llm up -d` |

## Dữ liệu của bạn

Mọi thứ được lưu trong thư mục `data` cạnh file `docker-compose.yml`. Chỉ máy của bạn mở được AgentLoom, vì cổng chỉ mở trên `127.0.0.1`.

:::tip[Linux: để file thuộc về bạn]
Trên Linux, chép `.env.example` thành `.env` và đặt `AGENTLOOM_UID`, `AGENTLOOM_GID` bằng kết quả của `id -u` và `id -g`. Nếu không, file trong `data` có thể thuộc về người dùng khác. Docker Desktop trên Windows và macOS không cần bước này.
:::

:::note
CLI agent (Claude Code, Codex, Antigravity) không chạy được trong container vì chúng dùng phiên đăng nhập trên máy bạn. Hãy cài trực tiếp (native) nếu muốn dùng chúng.
:::

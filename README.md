# Remote PC Control Web App

Đồ án môn **Lập trình Ứng dụng Mạng** — Web app điều khiển PC từ xa qua LAN.

## Kiến trúc

```
Browser (Controller)  ←→  Gateway (WebSocket)  ←→  Agent (PC bị điều khiển)
```

| Thành phần | Mô tả |
|---|---|
| **Gateway** | Server trung gian: HTTP + WebSocket, route lệnh giữa Browser và Agent |
| **Agent** | Chạy trên PC bị điều khiển, thực thi lệnh và gửi dữ liệu về |
| **Web UI** | Giao diện điều khiển trên trình duyệt |

## Tính năng

1. **Danh sách Process** — xem, Start, Stop process
2. **Xem màn hình** — chụp màn hình / auto refresh 2 giây
3. **Keylogger** — ghi phím bấm realtime
4. **Webcam** — chụp ảnh (fallback screen capture trên Windows)
5. **Shutdown / Restart** — tắt hoặc khởi động lại PC (delay 5 giây)
6. **Copy file** — duyệt thư mục, download/upload file (max 10 MB)

## Cài đặt

```bash
cd remote-pc-control
npm install
```

## Chạy thử trên LAN

**Máy Gateway** (có thể là máy trung gian hoặc máy bị điều khiển):

```bash
npm run gateway
```

Mở trình duyệt: `http://<IP-gateway>:8080`

**Máy bị điều khiển** (Agent):

```bash
set GATEWAY_URL=ws://<IP-gateway>:8080/ws
npm run agent
```

> Thay `<IP-gateway>` bằng IP LAN của máy chạy Gateway (ví dụ `192.168.1.10`).

## Cấu trúc thư mục

```
remote-pc-control/
├── gateway/src/index.js   # WebSocket gateway + static web server
├── agent/src/index.js     # Agent thực thi lệnh trên PC
├── web/                   # Giao diện Browser
│   ├── index.html
│   ├── css/style.css
│   └── js/app.js
└── package.json
```

## Giao thức WebSocket

```json
// Controller → Gateway → Agent
{ "type": "command", "requestId": "...", "agentId": "...", "action": "list_processes", "payload": {} }

// Agent → Gateway → Controller
{ "type": "response", "requestId": "...", "success": true, "data": { ... } }

// Agent push event (keylogger)
{ "type": "event", "action": "keylog", "payload": { "name": "A", "at": 1234567890 } }
```

### Actions hỗ trợ

| Action | Payload | Mô tả |
|---|---|---|
| `list_processes` | — | Liệt kê process |
| `kill_process` | `{ pid }` | Dừng process |
| `start_process` | `{ command }` | Chạy lệnh/process |
| `screenshot` | — | Chụp màn hình |
| `keylog_start` | — | Bật keylogger |
| `keylog_stop` | — | Tắt keylogger |
| `webcam_capture` | — | Chụp webcam |
| `shutdown` | — | Tắt máy |
| `restart` | — | Khởi động lại |
| `list_files` | `{ path? }` | Duyệt thư mục |
| `download_file` | `{ path }` | Tải file về (base64) |
| `upload_file` | `{ path, content }` | Gửi file lên (base64) |

## Lưu ý

- Chỉ dùng trong môi trường lab/LAN cho mục đích học tập.
- Keylogger và điều khiển từ xa cần có sự đồng ý của người dùng máy bị điều khiển.
- Trên Windows, Agent có thể cần chạy với quyền Administrator cho một số thao tác (keylogger, shutdown).
- Webcam thực sự cần cài [ffmpeg](https://ffmpeg.org/) — hiện tại dùng fallback chụp màn hình nếu chưa có ffmpeg.

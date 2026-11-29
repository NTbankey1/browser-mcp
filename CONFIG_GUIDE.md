# Hướng dẫn cấu hình AI Client với cấu hình tối ưu (Fastest Mode)

File chạy đã được tạo tự động tại:
`/home/ntbankey/mcp/bin/run-browsermcp.sh`

Kịch bản này tự động:

1. Đảm bảo nạp Node.js 24 vào PATH (`~/.local/bin`).
2. Mặc định kích hoạt **Native Go Engine** (`BROWSER_MCP_DAEMON=go`, `BROWSER_MCP_ENGINE=native`) để đạt tốc độ phản hồi nhanh hơn gấp 14 - 23 lần và tiết kiệm RAM (chỉ tốn ~14MB).
3. Cho phép chuyển ngược lại Node engine bất kỳ lúc nào nếu cần (`BROWSER_MCP_ENGINE=node /home/ntbankey/mcp/bin/run-browsermcp.sh`).

---

### 1. Dành cho Claude Code:

Chạy lệnh sau trong terminal:

```bash
claude mcp add --scope user browsermcp -- /home/ntbankey/mcp/bin/run-browsermcp.sh
```

---

### 2. Dành cho Cursor / Claude Desktop / VS Code:

Thêm cấu hình sau vào file cấu hình MCP của bạn:

```json
{
  "mcpServers": {
    "browsermcp": {
      "command": "/home/ntbankey/mcp/bin/run-browsermcp.sh",
      "args": []
    }
  }
}
```

---

### 3. Hướng dẫn nạp Extension vào Brave:

1. Mở Brave và truy cập: `brave://extensions`
2. Bật công tắc **Developer mode** ở góc trên bên phải.
3. Nhấp nút **Load unpacked** (Tải tiện ích đã giải nén).
4. Chọn đường dẫn:
   ```
   /home/ntbankey/mcp/apps/extension/.output/chrome-mv3
   ```
5. Ghim extension lên thanh công cụ. Lần đầu tiên AI app chạy, bấm vào icon extension và nhấp **Allow** để xác nhận ghép nối.

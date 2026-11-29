# Hướng Dẫn Liên Kết Browser MCP Vào Các Dự Án Khác

Hệ thống Browser MCP trên máy của bạn đã được cấu hình với **Native Go Engine** siêu tốc (`browsermcpd`). Bạn có thể kích hoạt Browser MCP cho bất kỳ dự án mới nào theo 3 cách cực kỳ đơn giản dưới đây:

---

## 🚀 Cách 1: Tự động 1 click (Dùng Dotfile Helper Script) - KHUYÊN DÙNG

Trong bất kỳ thư mục dự án mới nào mà bạn vừa tạo ra, chỉ cần mở terminal và chạy lệnh:

```bash
link-browsermcp
```

_(Hoặc chạy đường dẫn đầy đủ: `/home/ntbankey/mcp/bin/link-mcp.sh`)_

**Lệnh này sẽ tự động:**

- Tạo file `.cursor/mcp.json` (dành cho Cursor IDE)
- Tạo file `.vscode/mcp.json` (dành cho VS Code)
- Tạo file `mcp.json` (dành cho các Agent và AI tool khác)

---

## 🛠️ Cách 2: Thủ công bằng file JSON (Dành cho Cursor / VS Code)

Nếu bạn muốn tự copy file cấu hình vào dự án của mình:

1. Tạo thư mục `.cursor/` hoặc `.vscode/` trong dự án mới.
2. Tạo file `mcp.json` với nội dung sau:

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

## ⚡ Cách 3: Dành cho Claude Code (Kích hoạt toàn cục)

Nếu bạn dùng **Claude Code CLI**, bạn chỉ cần chạy lệnh sau đúng **1 lần duy nhất trên máy**:

```bash
claude mcp add --scope user browsermcp -- /home/ntbankey/mcp/bin/run-browsermcp.sh
```

Sau đó, dù bạn đứng ở bất kỳ thư mục dự án nào gõ lệnh `claude`, nó đều tự động nhận diện và điều khiển trình duyệt Brave mà không cần cấu hình thêm!

---

## 🐍 Cách 4: Tích hợp vào Code Python của dự án mới (LangChain, LlamaIndex, Custom Agent)

Cài đặt thư viện:

```bash
pip install mcp
```

Ví dụ code trong dự án mới (`agent.py`):

```python
import asyncio
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

async def run_browser_task():
    params = StdioServerParameters(
        command="/home/ntbankey/mcp/bin/run-browsermcp.sh",
        args=[],
    )
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()

            # Ra lệnh cho Brave mở trang web và đọc tiêu đề
            res = await session.call_tool("browser", {
                "commands": "goto https://example.com\nget title\nsnapshot -i"
            })
            print(res.content[0].text)

if __name__ == "__main__":
    asyncio.run(run_browser_task())
```

---

## 📦 Danh sách file tiện ích đã tạo sẵn trên máy của bạn:

| File                   | Đường dẫn                                          | Mục đích                                                             |
| :--------------------- | :------------------------------------------------- | :------------------------------------------------------------------- |
| **Global CLI Script**  | `link-browsermcp` (`~/.local/bin/link-browsermcp`) | Gõ lệnh này ở bất cứ đâu để kích hoạt Browser MCP cho dự án hiện tại |
| **Launcher tối ưu**    | `/home/ntbankey/mcp/bin/run-browsermcp.sh`         | File thực thi chính chạy Native Go Engine                            |
| **Mẫu file mcp.json**  | `/home/ntbankey/mcp/templates/mcp.json`            | Template file JSON mẫu để copy nhanh                                 |
| **Tài liệu hướng dẫn** | `/home/ntbankey/mcp/INTEGRATION_DOCS.md`           | Bản hướng dẫn chi tiết này                                           |

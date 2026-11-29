#!/usr/bin/env bash
# ==============================================================================
# Helper script to link Browser MCP to any new project directory
# Usage:
#   1. In any project folder:
#      /home/ntbankey/mcp/bin/link-mcp.sh
#      or simply: link-browsermcp
# ==============================================================================

set -e

TARGET_DIR="${1:-.}"
TARGET_DIR="$(cd "$TARGET_DIR" && pwd)"

echo "🔗 Linking Browser MCP to project: $TARGET_DIR"

# 1. Setup for Cursor (.cursor/mcp.json)
mkdir -p "$TARGET_DIR/.cursor"
cat << 'EOF' > "$TARGET_DIR/.cursor/mcp.json"
{
  "mcpServers": {
    "browsermcp": {
      "command": "/home/ntbankey/mcp/bin/run-browsermcp.sh",
      "args": []
    }
  }
}
EOF
echo "  ✅ Created: $TARGET_DIR/.cursor/mcp.json"

# 2. Setup for VS Code (.vscode/mcp.json)
mkdir -p "$TARGET_DIR/.vscode"
cat << 'EOF' > "$TARGET_DIR/.vscode/mcp.json"
{
  "mcpServers": {
    "browsermcp": {
      "command": "/home/ntbankey/mcp/bin/run-browsermcp.sh",
      "args": []
    }
  }
}
EOF
echo "  ✅ Created: $TARGET_DIR/.vscode/mcp.json"

# 3. Setup root mcp.json (for general AI tools / Claude Desktop / custom agents)
cat << 'EOF' > "$TARGET_DIR/mcp.json"
{
  "mcpServers": {
    "browsermcp": {
      "command": "/home/ntbankey/mcp/bin/run-browsermcp.sh",
      "args": []
    }
  }
}
EOF
echo "  ✅ Created: $TARGET_DIR/mcp.json"

echo "🎉 Done! Browser MCP is now activated for this project."

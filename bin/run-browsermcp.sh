#!/usr/bin/env bash
# Wrapper launcher for Browser MCP with optimal performance configuration
# Defaults to high-performance Native Go Engine, with easy fallback to Node.js

export PATH="/home/ntbankey/.local/bin:$PATH"

# Enable ultra-fast Native Go Engine by default if not explicitly overridden
export BROWSER_MCP_DAEMON="${BROWSER_MCP_DAEMON:-go}"
export BROWSER_MCP_ENGINE="${BROWSER_MCP_ENGINE:-native}"

SERVER_SCRIPT="/home/ntbankey/mcp/packages/mcp/dist/index.js"

exec node "$SERVER_SCRIPT" "$@"

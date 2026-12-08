import { createServer, type Server } from "node:http";
import type { DatabaseSync } from "node:sqlite";

import type { AutonomousConfig } from "../config.js";

const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Browser MCP — Autonomous Multi-Agent Dashboard</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen">
  <div id="root"></div>
  <script>
    const e = React.createElement;
    function App() {
      const [tasks, setTasks] = React.useState([]);
      const [config, setConfig] = React.useState(null);
      const [selected, setSelected] = React.useState(null);

      const refresh = () => {
        fetch('/api/tasks').then(r => r.json()).then(setTasks).catch(() => {});
        fetch('/api/config').then(r => r.json()).then(setConfig).catch(() => {});
      };
      React.useEffect(() => { refresh(); const t = setInterval(refresh, 3000); return () => clearInterval(t); }, []);

      return e('div', { className: 'max-w-7xl mx-auto p-6 space-y-6' },
        e('header', { className: 'flex items-center justify-between border-b border-slate-800 pb-4' },
          e('h1', { className: 'text-2xl font-bold text-cyan-400' }, 'Autonomous Multi-Agent Browser MCP'),
          e('span', { className: 'text-xs px-2 py-1 rounded bg-emerald-900 text-emerald-300' }, 'Live SQLite State')
        ),
        e('div', { className: 'grid grid-cols-1 md:grid-cols-3 gap-4' },
          e('div', { className: 'p-4 rounded bg-slate-900 border border-slate-800' },
            e('div', { className: 'text-xs text-slate-400' }, 'Overview — Total Tasks'),
            e('div', { className: 'text-2xl font-semibold mt-1' }, String(tasks.length))
          ),
          e('div', { className: 'p-4 rounded bg-slate-900 border border-slate-800' },
            e('div', { className: 'text-xs text-slate-400' }, 'Agent Status — Claude & ChatGPT'),
            e('div', { className: 'text-sm mt-1 text-slate-200' }, 'claude.ai/new • chatgpt.com')
          ),
          e('div', { className: 'p-4 rounded bg-slate-900 border border-slate-800' },
            e('div', { className: 'text-xs text-slate-400' }, 'System Configuration'),
            e('div', { className: 'text-xs mt-1 text-slate-300 truncate' }, config ? config.workspaceRoot : 'Loading...')
          )
        ),
        e('section', { className: 'p-4 rounded bg-slate-900 border border-slate-800' },
          e('h2', { className: 'text-lg font-semibold mb-3' }, 'Task History & Execution Progress'),
          tasks.length === 0
            ? e('p', { className: 'text-sm text-slate-400' }, 'No tasks recorded yet.')
            : e('div', { className: 'space-y-2' }, tasks.map(t =>
                e('div', { key: t.id, onClick: () => setSelected(t), className: 'p-3 rounded bg-slate-950 border border-slate-800 cursor-pointer hover:border-cyan-500 flex justify-between' },
                  e('div', null, e('div', { className: 'font-medium' }, t.title), e('div', { className: 'text-xs text-slate-400' }, t.description)),
                  e('span', { className: 'text-xs px-2 py-1 rounded bg-slate-800 text-cyan-300 self-start' }, t.state)
                )
              ))
        )
      );
    }
    ReactDOM.createRoot(document.getElementById('root')).render(e(App));
  </script>
</body>
</html>`;

export function startDashboardServer(
  db: DatabaseSync,
  config: AutonomousConfig,
  port = config.dashboardPort,
): Server {
  const server = createServer((req, res) => {
    const url = req.url ?? "/";
    if (url === "/api/tasks") {
      const rows = db
        .prepare(
          `SELECT id, title, description, state, created_at, updated_at, error FROM tasks ORDER BY created_at DESC`,
        )
        .all();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(rows));
      return;
    }
    if (url === "/api/config") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          workspaceRoot: config.workspaceRoot,
          claudeUrl: config.claudeUrl,
          chatgptUrl: config.chatgptUrl,
          maxDebateRounds: config.maxDebateRounds,
        }),
      );
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(DASHBOARD_HTML);
  });
  server.listen(port, "127.0.0.1");
  return server;
}

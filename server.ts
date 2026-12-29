import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { Request, Response, NextFunction } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { createSeedState } from './src/data/seed.ts';
import { AppAction, applyAppAction } from './src/lib/stateActions.ts';
import { AppState } from './src/types.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const API_TOKEN = (process.env.ZIGLINE_API_TOKEN || '').trim();
const DATA_DIR = path.resolve(process.env.ZIGLINE_DATA_DIR || path.resolve(process.cwd(), 'data'));
const STATE_FILE = path.resolve(DATA_DIR, 'state.json');

// Strict boundary check ensuring resolved state file never escapes DATA_DIR
function assertInsideDataDir(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Resolved path escapes configured data directory');
  }
  return resolved;
}

function loadPersistedState(): AppState {
  try {
    const safePath = assertInsideDataDir(STATE_FILE);
    if (!fs.existsSync(safePath)) return createSeedState();
    const raw = fs.readFileSync(safePath, 'utf8');
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed?.agents?.length || !parsed?.skills?.length || !parsed?.ivrFlows?.length) {
      return createSeedState();
    }
    return parsed;
  } catch {
    return createSeedState();
  }
}

let serverState: AppState = loadPersistedState();
let persistTimer: NodeJS.Timeout | null = null;

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const safePath = assertInsideDataDir(STATE_FILE);
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpPath = assertInsideDataDir(`${safePath}.tmp`);
      fs.writeFileSync(tmpPath, JSON.stringify(serverState, null, 2), 'utf8');
      fs.renameSync(tmpPath, safePath);
    } catch {
      // Non-fatal in read-only sandboxes; in-memory state stays authoritative
    }
  }, 250);
}

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractRequestToken(req: http.IncomingMessage): string {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    return url.searchParams.get('token')?.trim() || '';
  } catch {
    return '';
  }
}

function isAuthorized(req: http.IncomingMessage): boolean {
  if (!API_TOKEN) return true;
  const provided = extractRequestToken(req);
  if (!provided) return false;
  return timingSafeTokenMatch(provided, API_TOKEN);
}

function requireApiAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthorized(req)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

function isAllowedOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Allow native Zig desktop / Android / curl clients
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Security headers tuned for iFrame preview compatibility
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

function broadcast(payload: Record<string, unknown>): void {
  const encoded = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(encoded);
    }
  }
}

function dispatchAction(action: AppAction, broadcastAction = true): AppState {
  const now = Date.now();
  serverState = applyAppAction(serverState, action, now);
  schedulePersist();
  if (broadcastAction) {
    broadcast({
      type: 'action:applied',
      action,
      state: serverState,
      timestamp: now,
      connectedClients: wss.clients.size,
    });
  }
  return serverState;
}

// Health check (unauthenticated for load balancers & container probes)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.floor(process.uptime()),
    connectedClients: wss.clients.size,
    authRequired: Boolean(API_TOKEN),
    skills: serverState.skills.length,
    queued: serverState.interactions.filter((i) => i.status === 'queued').length,
  });
});

// State snapshot
app.get('/api/state', requireApiAuth, (_req, res) => {
  res.json({
    state: serverState,
    connectedClients: wss.clients.size,
    authRequired: Boolean(API_TOKEN),
  });
});

// Apply validated action via REST (useful for curl / Zig HTTP fallback / webhooks)
app.post('/api/action', requireApiAuth, (req, res) => {
  const body = req.body as { action?: AppAction };
  if (!body?.action || typeof body.action.type !== 'string') {
    res.status(400).json({ error: 'Invalid action payload' });
    return;
  }
  const updated = dispatchAction(body.action);
  res.json({ ok: true, state: updated, connectedClients: wss.clients.size });
});

app.get('/api/config/export', requireApiAuth, (_req, res) => {
  res.setHeader('Content-Disposition', 'attachment; filename="zigline_config.json"');
  res.json(serverState);
});

app.post('/api/config/import', requireApiAuth, (req, res) => {
  const candidate = req.body as AppState;
  if (!candidate || !Array.isArray(candidate.agents) || !Array.isArray(candidate.skills) || !Array.isArray(candidate.ivrFlows)) {
    res.status(400).json({ error: 'Invalid configuration JSON structure' });
    return;
  }
  const updated = dispatchAction({ type: 'state:replace', state: candidate });
  res.json({ ok: true, state: updated });
});

wss.on('connection', (socket) => {
  socket.send(
    JSON.stringify({
      type: 'init',
      state: serverState,
      connectedClients: wss.clients.size,
      timestamp: Date.now(),
    })
  );

  broadcast({
    type: 'presence',
    connectedClients: wss.clients.size,
  });

  socket.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString('utf8')) as { type?: string; action?: AppAction };
      if (msg.type === 'ping') {
        socket.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
        return;
      }
      if (msg.type === 'sync') {
        socket.send(
          JSON.stringify({
            type: 'init',
            state: serverState,
            connectedClients: wss.clients.size,
            timestamp: Date.now(),
          })
        );
        return;
      }
      if (msg.type === 'action' && msg.action && typeof msg.action.type === 'string') {
        dispatchAction(msg.action);
      }
    } catch {
      socket.send(JSON.stringify({ type: 'error', error: 'Malformed message payload' }));
    }
  });

  socket.on('close', () => {
    broadcast({
      type: 'presence',
      connectedClients: wss.clients.size,
    });
  });
});

// Server-authoritative inbound traffic simulator (emits real WS events to all clients)
setInterval(() => {
  if (!serverState.simulatorRunning) return;
  if (wss.clients.size === 0) return;
  dispatchAction({ type: 'interaction:simulate', manual: false });
}, 18_000);

async function startServer() {
  const server = http.createServer(app);

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }
    if (!isAllowedOrigin(req) || !isAuthorized(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Zigline gateway listening on http://0.0.0.0:${PORT} (ws path: /ws)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Zigline server:', err);
  process.exit(1);
});

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import WebSocket, { WebSocketServer, type RawData } from 'ws';
import {
  COLLECT_THREES_INTRO_MS,
  type BlackjackServerMessage,
  type DominoServerMessage,
  type HoldemServerMessage,
} from '@capsa/shared';
import { createAdminAuth } from './admin';
import { getLanUrls } from './network';
import { BlackjackRoomManager } from './blackjackRoomManager';
import { DominoRoomManager } from './dominoRoomManager';
import { HoldemRoomManager } from './holdemRoomManager';
import {
  isBlackjackMessageType,
  isDominoMessageType,
  isHoldemMessageType,
  parseBlackjackMessage,
  parseDominoMessage,
  parseHoldemMessage,
  parseClientMessage,
  type ServerToClientMessage,
} from './protocol';
import { RoomManager } from './roomManager';

const DEFAULT_PORT = 3000;
const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_HEARTBEAT_INTERVAL_MS = 25_000;
const MAX_WS_PAYLOAD_BYTES = 16 * 1024;
/** App-level heartbeat from the client (see client/src/transport/liveness.ts). */
const PING_FRAME = '{"type":"ping"}';
const PONG_FRAME = '{"type":"pong"}';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

export interface AppServerOptions {
  port?: number;
  host?: string;
  staticDir?: string;
  gracePeriodMs?: number;
  botDelayMs?: number;
  roundIntroDelayMs?: number;
  heartbeatIntervalMs?: number;
  /** Password for the diamond test panel; the panel stays locked when unset. */
  adminPassword?: string;
}

export interface AppServer {
  server: http.Server;
  wss: WebSocketServer;
  roomManager: RoomManager;
  blackjackManager: BlackjackRoomManager;
  holdemManager: HoldemRoomManager;
  dominoManager: DominoRoomManager;
  start(): Promise<{ port: number; lanUrls: string[] }>;
  close(): Promise<void>;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

const MAX_JSON_BODY_BYTES = 2 * 1024;

/** Read a small JSON request body; resolves null for anything too big or malformed. */
function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_JSON_BODY_BYTES) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
        resolve(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

/**
 * Who is asking, for rate limiting. Behind a proxy (Render) the last X-Forwarded-For entry is the
 * address the proxy itself saw, which the client cannot forge.
 */
function clientKeyOf(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const list = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '')).split(',').map((s) => s.trim()).filter(Boolean);
  return list.at(-1) ?? req.socket.remoteAddress ?? 'unknown';
}

function sendFile(res: ServerResponse, filePath: string, method: string | undefined): void {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const data = fs.readFileSync(filePath);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': data.byteLength,
  });
  if (method === 'HEAD') {
    res.end();
    return;
  }
  res.end(data);
}

function isDirectory(dirPath: string): boolean {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function isFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function rawDataToString(data: RawData): string {
  if (typeof data === 'string') {
    return data;
  }
  if (Buffer.isBuffer(data)) {
    return data.toString('utf8');
  }
  if (Array.isArray(data)) {
    return Buffer.concat(data).toString('utf8');
  }
  return Buffer.from(data).toString('utf8');
}

function getDefaultStaticDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(currentDir, '../../client/dist');
}

/**
 * Create the HTTP + WebSocket server wrapping `RoomManager`, LAN info APIs, and static SPA serving.
 */
export function createAppServer(options: AppServerOptions = {}): AppServer {
  const requestedPort = options.port ?? DEFAULT_PORT;
  const host = options.host ?? DEFAULT_HOST;
  const resolvedStaticDir = path.resolve(options.staticDir ?? getDefaultStaticDir());

  const clients = new Map<string, WebSocket>();
  const adminAuth = createAdminAuth(options.adminPassword);

  const sendToClient = (
    clientId: string,
    message: ServerToClientMessage | BlackjackServerMessage | HoldemServerMessage | DominoServerMessage,
  ): void => {
    const ws = clients.get(clientId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  };

  // A code is unique across all games, so one typed in the wrong lobby never opens another table.
  const isCodeTaken = (code: string): boolean =>
    [roomManager, blackjackManager, holdemManager, dominoManager].some((manager) => manager.hasRoom(code));

  const roomManager: RoomManager = new RoomManager({
    sendToClient,
    ...(options.gracePeriodMs !== undefined ? { gracePeriodMs: options.gracePeriodMs } : {}),
    ...(options.botDelayMs !== undefined ? { botDelayMs: options.botDelayMs } : {}),
    ...(options.roundIntroDelayMs !== undefined ? { roundIntroDelayMs: options.roundIntroDelayMs } : {}),
    isCodeTakenElsewhere: isCodeTaken,
  });
  const blackjackManager: BlackjackRoomManager = new BlackjackRoomManager({
    sendToClient,
    isCodeTakenElsewhere: isCodeTaken,
    ...(options.gracePeriodMs !== undefined ? { gracePeriodMs: options.gracePeriodMs } : {}),
    ...(options.botDelayMs !== undefined ? { botDelayMs: options.botDelayMs } : {}),
  });
  const holdemManager: HoldemRoomManager = new HoldemRoomManager({
    sendToClient,
    isCodeTakenElsewhere: isCodeTaken,
    ...(options.gracePeriodMs !== undefined ? { gracePeriodMs: options.gracePeriodMs } : {}),
    ...(options.botDelayMs !== undefined ? { botDelayMs: options.botDelayMs } : {}),
  });
  const dominoManager: DominoRoomManager = new DominoRoomManager({
    sendToClient,
    isCodeTakenElsewhere: isCodeTaken,
    ...(options.gracePeriodMs !== undefined ? { gracePeriodMs: options.gracePeriodMs } : {}),
    ...(options.botDelayMs !== undefined ? { botDelayMs: options.botDelayMs } : {}),
  });

  const getBoundPort = (): number => {
    const addr = server.address();
    if (typeof addr === 'object' && addr !== null) {
      return addr.port;
    }
    return requestedPort;
  };

  const handleHttpRequest = (req: IncomingMessage, res: ServerResponse): void => {
    const rawUrl = req.url ?? '/';
    const rawPath = rawUrl.split('?')[0]?.split('#')[0] ?? '/';
    let pathname: string;
    try {
      pathname = decodeURIComponent(rawPath);
    } catch {
      sendJson(res, 400, { error: 'URL tidak valid.' });
      return;
    }

    if (pathname.includes('\0')) {
      sendJson(res, 400, { error: 'URL tidak valid.' });
      return;
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/network-info' && req.method === 'GET') {
      const port = getBoundPort();
      sendJson(res, 200, { port, lanUrls: getLanUrls(port) });
      return;
    }

    if (pathname === '/api/admin/status' && req.method === 'GET') {
      sendJson(res, 200, { enabled: adminAuth.enabled });
      return;
    }

    if ((pathname === '/api/admin/login' || pathname === '/api/admin/verify') && req.method === 'POST') {
      void readJsonBody(req).then((body) => {
        if (!body) {
          sendJson(res, 400, { error: 'Permintaan tidak valid.' });
          return;
        }
        if (pathname === '/api/admin/verify') {
          sendJson(res, 200, { ok: adminAuth.verify(body.token) });
          return;
        }
        const result = adminAuth.login(body.password, clientKeyOf(req));
        if (result.ok) {
          sendJson(res, 200, { token: result.token });
          return;
        }
        if (result.retryAfterSec) res.setHeader('Retry-After', String(result.retryAfterSec));
        sendJson(res, result.status, { error: result.error });
      });
      return;
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
      return;
    }

    if (!isDirectory(resolvedStaticDir)) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method tidak diizinkan.' });
      return;
    }

    const segments = pathname.split('/');
    if (segments.includes('..')) {
      sendJson(res, 403, { error: 'Akses ditolak.' });
      return;
    }

    const relativePath = pathname.replace(/^\/+/, '');
    const targetFile = relativePath === '' ? 'index.html' : relativePath;
    const resolvedPath = path.resolve(resolvedStaticDir, targetFile);

    if (!resolvedPath.startsWith(resolvedStaticDir + path.sep)) {
      sendJson(res, 403, { error: 'Akses ditolak.' });
      return;
    }

    if (isFile(resolvedPath)) {
      const realStaticDir = fs.realpathSync(resolvedStaticDir);
      const realFilePath = fs.realpathSync(resolvedPath);
      if (!realFilePath.startsWith(realStaticDir + path.sep)) {
        sendJson(res, 403, { error: 'Akses ditolak.' });
        return;
      }
      sendFile(res, realFilePath, req.method);
      return;
    }

    const fallbackIndex = path.join(resolvedStaticDir, 'index.html');
    if (isFile(fallbackIndex)) {
      sendFile(res, fallbackIndex, req.method);
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  };

  const server = http.createServer(handleHttpRequest);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  const aliveSockets = new WeakMap<WebSocket, boolean>();
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  if (Number.isFinite(heartbeatIntervalMs) && heartbeatIntervalMs > 0) {
    heartbeatTimer = setInterval(() => {
      for (const ws of wss.clients) {
        if (ws.readyState !== WebSocket.OPEN) {
          continue;
        }
        if (aliveSockets.get(ws) === false) {
          ws.terminate();
          continue;
        }
        aliveSockets.set(ws, false);
        ws.ping();
      }
    }, heartbeatIntervalMs);
    heartbeatTimer.unref?.();
  }

  server.on('upgrade', (request, socket, head) => {
    let pathname = '/';
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      pathname = url.pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    const clientId = randomUUID();
    clients.set(clientId, ws);
    aliveSockets.set(ws, true);

    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });

    ws.on('message', (data: RawData) => {
      aliveSockets.set(ws, true);
      const raw = rawDataToString(data);
      if (raw === PING_FRAME) {
        if (ws.readyState === WebSocket.OPEN) ws.send(PONG_FRAME);
        return;
      }
      try {
        routeMessage(raw);
      } catch (err) {
        // One bad message or game bug must not take the whole server (and every table) down.
        console.error('Gagal memproses pesan WebSocket:', err);
      }
    });

    const routeMessage = (raw: string): void => {
      if (isHoldemMessageType(raw)) {
        const heMessage = parseHoldemMessage(raw);
        if (heMessage) {
          holdemManager.handleMessage(clientId, heMessage);
        } else if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'he_error', message: 'Format pesan tidak valid.' }));
        }
        return;
      }
      if (isDominoMessageType(raw)) {
        const doMessage = parseDominoMessage(raw);
        if (doMessage) {
          dominoManager.handleMessage(clientId, doMessage);
        } else if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'do_error', message: 'Format pesan tidak valid.' }));
        }
        return;
      }
      if (isBlackjackMessageType(raw)) {
        const bjMessage = parseBlackjackMessage(raw);
        if (bjMessage) {
          blackjackManager.handleMessage(clientId, bjMessage);
        } else if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'bj_error', message: 'Format pesan tidak valid.' }));
        }
        return;
      }
      const parsed = parseClientMessage(raw);
      if (!parsed) {
        if (ws.readyState === WebSocket.OPEN) {
          const errorMsg: ServerToClientMessage = {
            type: 'error',
            message: 'Format pesan tidak valid.',
          };
          ws.send(JSON.stringify(errorMsg));
        }
        return;
      }
      roomManager.handleMessage(clientId, parsed);
    };

    ws.on('close', () => {
      clients.delete(clientId);
      for (const manager of [roomManager, blackjackManager, holdemManager, dominoManager]) {
        try {
          manager.handleDisconnect(clientId);
        } catch (err) {
          console.error('Gagal memproses pemain terputus:', err);
        }
      }
    });

    ws.on('error', () => {
      // Prevent unhandled socket errors from crashing the server process.
    });
  });

  let closePromise: Promise<void> | null = null;

  const start = async (): Promise<{ port: number; lanUrls: string[] }> => {
    if (server.listening) {
      const port = getBoundPort();
      return { port, lanUrls: getLanUrls(port) };
    }

    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(requestedPort, host);
    });

    const port = getBoundPort();
    return { port, lanUrls: getLanUrls(port) };
  };

  const close = (): Promise<void> => {
    if (closePromise) {
      return closePromise;
    }

    closePromise = (async () => {
      if (heartbeatTimer !== null) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }

      roomManager.dispose();
      blackjackManager.dispose();
      holdemManager.dispose();
      dominoManager.dispose();

      for (const ws of wss.clients) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(1001, 'Server shutting down');
        } else if (ws.readyState === WebSocket.CONNECTING) {
          ws.terminate();
        }
      }
      clients.clear();

      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });

      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((err) => {
            if (err) {
              reject(err);
              return;
            }
            resolve();
          });
          server.closeAllConnections?.();
        });
      }
    })();

    return closePromise;
  };

  return {
    server,
    wss,
    roomManager,
    blackjackManager,
    holdemManager,
    dominoManager,
    start,
    close,
  };
}

function isMainModule(): boolean {
  const entryPath = process.argv[1];
  if (!entryPath) {
    return false;
  }
  return import.meta.url === pathToFileURL(path.resolve(entryPath)).href;
}

if (isMainModule()) {
  // Tables live in memory: a crash would drop every player at once. Log and keep serving.
  process.on('uncaughtException', (err) => {
    console.error('Galat tak tertangani (server tetap berjalan):', err);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('Promise ditolak tanpa penanganan (server tetap berjalan):', reason);
  });
  const port = Number(process.env.PORT) || DEFAULT_PORT;
  const app = createAppServer({
    port,
    host: DEFAULT_HOST,
    roundIntroDelayMs: COLLECT_THREES_INTRO_MS,
    ...(process.env.ADMIN_PASSWORD ? { adminPassword: process.env.ADMIN_PASSWORD } : {}),
  });
  app
    .start()
    .then(({ port: boundPort, lanUrls }) => {
      console.log(`Capsa Banting server berjalan di http://localhost:${boundPort}`);
      for (const url of lanUrls) {
        console.log(`  LAN: ${url}`);
      }
      console.log(
        process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length >= 8
          ? 'Panel admin: aktif (kata sandi dari ADMIN_PASSWORD).'
          : 'Panel admin: terkunci. Atur ADMIN_PASSWORD (minimal 8 karakter) untuk mengaktifkannya.',
      );
    })
    .catch((err) => {
      console.error('Gagal menjalankan server:', err);
      process.exitCode = 1;
    });
}

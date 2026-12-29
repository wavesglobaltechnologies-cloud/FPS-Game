import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

interface RoomEntry {
  roomId: string;
  hostWs: WebSocket;
  hostId: string;
  clients: Map<string, WebSocket>;
}

interface SocketMeta {
  role: 'host' | 'client' | null;
  roomId: string | null;
  peerId: string | null;
  alive: boolean;
}

const MAX_PLAYERS = 6;
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  const rooms = new Map<string, RoomEntry>();
  const socketMeta = new WeakMap<WebSocket, SocketMeta>();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const wss = new WebSocketServer({ server, path: '/ws-room' });

  const safeSend = (ws: WebSocket, payload: unknown) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const cleanupSocket = (ws: WebSocket) => {
    const meta = socketMeta.get(ws);
    if (!meta || !meta.roomId) return;

    const room = rooms.get(meta.roomId);
    if (!room) {
      meta.role = null;
      meta.roomId = null;
      meta.peerId = null;
      return;
    }

    if (meta.role === 'host' && room.hostWs === ws) {
      for (const clientWs of room.clients.values()) {
        safeSend(clientWs, { type: 'ws_host_closed' });
        const cMeta = socketMeta.get(clientWs);
        if (cMeta) {
          cMeta.role = null;
          cMeta.roomId = null;
          cMeta.peerId = null;
        }
      }
      rooms.delete(meta.roomId);
    } else if (meta.role === 'client' && meta.peerId) {
      if (room.clients.delete(meta.peerId)) {
        safeSend(room.hostWs, { type: 'ws_peer_left', peerId: meta.peerId });
      }
    }

    meta.role = null;
    meta.roomId = null;
    meta.peerId = null;
  };

  wss.on('connection', (ws) => {
    socketMeta.set(ws, {
      role: null,
      roomId: null,
      peerId: null,
      alive: true,
    });

    ws.on('pong', () => {
      const meta = socketMeta.get(ws);
      if (meta) meta.alive = true;
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const meta = socketMeta.get(ws);
      if (!meta) return;

      if (msg.type === 'ws_host') {
        const roomId = String(msg.roomId || '').trim().toUpperCase();
        if (!roomId) return;

        cleanupSocket(ws);

        // If stale host exists for same ID, close it cleanly
        const prev = rooms.get(roomId);
        if (prev && prev.hostWs !== ws) {
          const oldWs = prev.hostWs;
          cleanupSocket(oldWs);
          try {
            oldWs.close();
          } catch {
            // ignore
          }
        }

        const entry: RoomEntry = {
          roomId,
          hostWs: ws,
          hostId: roomId,
          clients: new Map(),
        };
        rooms.set(roomId, entry);
        meta.role = 'host';
        meta.roomId = roomId;
        meta.peerId = roomId;
        safeSend(ws, { type: 'ws_hosted', roomId });
        return;
      }

      if (msg.type === 'ws_join') {
        const roomId = String(msg.roomId || '').trim().toUpperCase();
        if (!roomId) return;

        cleanupSocket(ws);

        const room = rooms.get(roomId);
        if (!room) {
          safeSend(ws, { type: 'ws_room_not_found', roomId });
          return;
        }
        if (room.clients.size + 1 >= MAX_PLAYERS) {
          safeSend(ws, { type: 'ws_room_full' });
          return;
        }

        const clientId = `ws-${Math.random().toString(36).slice(2, 9)}`;
        room.clients.set(clientId, ws);
        meta.role = 'client';
        meta.roomId = roomId;
        meta.peerId = clientId;

        safeSend(ws, { type: 'ws_joined', roomId, assignedId: clientId });
        safeSend(room.hostWs, { type: 'ws_peer_joined', peerId: clientId });
        return;
      }

      if (msg.type === 'ws_relay') {
        if (!meta.roomId) return;
        const room = rooms.get(meta.roomId);
        if (!room) return;

        if (meta.role === 'host') {
          const targetId = typeof msg.targetId === 'string' ? msg.targetId : null;
          const excludeId = typeof msg.excludeId === 'string' ? msg.excludeId : null;
          if (targetId) {
            const targetWs = room.clients.get(targetId);
            if (targetWs) {
              safeSend(targetWs, { type: 'ws_pkt', fromId: room.hostId, pkt: msg.pkt });
            }
          } else {
            const encoded = JSON.stringify({
              type: 'ws_pkt',
              fromId: room.hostId,
              pkt: msg.pkt,
            });
            for (const [cid, cws] of room.clients.entries()) {
              if (cid === excludeId) continue;
              if (cws.readyState === WebSocket.OPEN) {
                cws.send(encoded);
              }
            }
          }
        } else if (meta.role === 'client' && meta.peerId) {
          safeSend(room.hostWs, {
            type: 'ws_pkt',
            fromId: meta.peerId,
            pkt: msg.pkt,
          });
        }
      }
    });

    ws.on('close', () => cleanupSocket(ws));
    ws.on('error', () => cleanupSocket(ws));
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const meta = socketMeta.get(ws);
      if (!meta) continue;
      if (!meta.alive) {
        cleanupSocket(ws);
        ws.terminate();
        continue;
      }
      meta.alive = false;
      ws.ping();
    }
  }, 25000);

  wss.on('close', () => clearInterval(heartbeat));

  if (process.env.NODE_ENV !== 'production') {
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
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

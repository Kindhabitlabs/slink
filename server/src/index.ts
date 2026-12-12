/**
 * Slink relay: phones send their position once a second and get back the
 * speeds of nearby phones ahead of them. Nothing is stored on disk and no
 * locations are logged (only connection counts).
 */
import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { PeerStore, parseFixMessage } from './peers';

const PORT = Number(process.env.PORT ?? 8787);
const store = new PeerStore();
const nowSec = () => Date.now() / 1000;

const http = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
  } else {
    res.writeHead(404);
    res.end();
  }
});

const wss = new WebSocketServer({ server: http, maxPayload: 1024 });
const ids = new Map<WebSocket, string>();

wss.on('connection', (ws) => {
  console.log(`connections: ${wss.clients.size}`);
  ws.on('message', (data) => {
    const fix = parseFixMessage(data.toString());
    if (!fix) return;
    const now = nowSec();
    // One socket owns one id; ignore a socket trying to switch ids.
    const owned = ids.get(ws);
    if (owned && owned !== fix.id) return;
    ids.set(ws, fix.id);
    store.set({ ...fix, receivedAt: now });
    const peers = store.peersFor(fix, now);
    ws.send(JSON.stringify({ type: 'peers', peers }));
  });
  ws.on('close', () => {
    const id = ids.get(ws);
    if (id) store.remove(id);
    ids.delete(ws);
    console.log(`connections: ${wss.clients.size}`);
  });
  ws.on('error', () => ws.terminate());
});

setInterval(() => store.prune(nowSec()), 10_000).unref();

http.listen(PORT, () => console.log(`Slink relay listening on port ${PORT}`));

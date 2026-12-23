import { DurableObject } from 'cloudflare:workers';

export interface Env {
  COOP_ROOM: DurableObjectNamespace<CoopRoom>;
}

interface Attachment {
  slot: number;
  room: string;
  joinedAt: number;
}

const MAX_PLAYERS = 4;
const ROOM_CODE_RE = /^[A-Z0-9]{4,8}$/;
const BIN_HOST_STATE = 0x01;
const BIN_HOST_SFX = 0x02;
const BIN_GUEST_INPUT = 0x10;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function normalizeRoomCode(raw: string | null): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return ROOM_CODE_RE.test(code) ? code : null;
}

function getAttachment(ws: WebSocket): Attachment | null {
  try {
    const raw = ws.deserializeAttachment() as Attachment | null | undefined;
    if (raw && typeof raw.slot === 'number') {
      return raw;
    }
  } catch {
    // ignore invalid attachment
  }
  return null;
}

function safeSend(ws: WebSocket, payload: string | ArrayBuffer | ArrayBufferView): void {
  try {
    ws.send(payload);
  } catch {
    // ignore closed/broken socket
  }
}

export class CoopRoom extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const room = normalizeRoomCode(url.searchParams.get('room')) ?? 'ROOM';

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket Upgrade', { status: 426, headers: CORS_HEADERS });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    const existing = this.ctx.getWebSockets();
    const usedSlots = new Set<number>();
    for (const ws of existing) {
      const att = getAttachment(ws);
      if (att) usedSlots.add(att.slot);
    }

    let slot = -1;
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (!usedSlots.has(i)) {
        slot = i;
        break;
      }
    }

    if (slot === -1) {
      this.ctx.acceptWebSocket(server);
      safeSend(
        server,
        JSON.stringify({
          type: 'error',
          code: 'ROOM_FULL',
          message: '部屋が満員です（最大4人）',
        }),
      );
      try {
        server.close(1008, 'Room full');
      } catch {
        // ignore
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    this.ctx.acceptWebSocket(server);
    const attachment: Attachment = { slot, room, joinedAt: Date.now() };
    server.serializeAttachment(attachment);

    const slots = this.getActiveSlots();
    safeSend(
      server,
      JSON.stringify({
        type: 'welcome',
        room,
        slot,
        isHost: slot === 0,
        slots,
      }),
    );

    const rosterMsg = JSON.stringify({
      type: 'roster',
      room,
      slots,
    });
    for (const ws of this.ctx.getWebSockets()) {
      safeSend(ws, rosterMsg);
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') {
      const bytes =
        message instanceof ArrayBuffer
          ? new Uint8Array(message)
          : ArrayBuffer.isView(message)
            ? new Uint8Array(message.buffer, message.byteOffset, message.byteLength)
            : null;
      if (!bytes || bytes.byteLength < 2) return;
      const sender = getAttachment(ws);
      if (!sender) return;
      const msgType = bytes[0];

      if (sender.slot === 0 && (msgType === BIN_HOST_STATE || msgType === BIN_HOST_SFX)) {
        const copy = bytes.slice().buffer;
        for (const other of this.ctx.getWebSockets()) {
          if (other !== ws) {
            safeSend(other, copy);
          }
        }
        return;
      }

      if (sender.slot > 0 && msgType === BIN_GUEST_INPUT && bytes.byteLength >= 6) {
        const out = bytes.slice();
        out[1] = sender.slot;
        for (const other of this.ctx.getWebSockets()) {
          if (other === ws) continue;
          const otherAtt = getAttachment(other);
          if (otherAtt?.slot === 0) {
            safeSend(other, out.buffer);
            break;
          }
        }
      }
      return;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = parsed.type;
    if (type === 'ping') {
      safeSend(ws, JSON.stringify({ type: 'pong', t: parsed.t ?? Date.now() }));
      return;
    }

    const sender = getAttachment(ws);
    if (!sender) return;

    if (sender.slot === 0 && (type === 'state' || type === 'event')) {
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws) {
          safeSend(other, message);
        }
      }
      return;
    }

    if (sender.slot > 0 && (type === 'input' || type === 'menu_action')) {
      const forwarded = JSON.stringify({ ...parsed, fromSlot: sender.slot });
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const otherAtt = getAttachment(other);
        if (otherAtt?.slot === 0) {
          safeSend(other, forwarded);
          break;
        }
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  private getActiveSlots(exclude?: WebSocket): number[] {
    const slots: number[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const att = getAttachment(ws);
      if (att) slots.push(att.slot);
    }
    slots.sort((a, b) => a - b);
    return slots;
  }

  private handleDisconnect(ws: WebSocket): void {
    const att = getAttachment(ws);
    try {
      ws.close(1000, 'Closed');
    } catch {
      // already closed
    }

    const remaining = this.ctx.getWebSockets().filter((s) => s !== ws);
    if (remaining.length === 0) return;

    if (att?.slot === 0) {
      const msg = JSON.stringify({
        type: 'host_left',
        message: 'ホストが退出しました',
      });
      for (const s of remaining) {
        safeSend(s, msg);
        try {
          s.close(1000, 'Host left');
        } catch {
          // ignore
        }
      }
      return;
    }

    const slots = this.getActiveSlots(ws);
    const rosterMsg = JSON.stringify({
      type: 'roster',
      room: att?.room ?? '',
      slots,
    });
    for (const s of remaining) {
      safeSend(s, rosterMsg);
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return Response.json(
        { ok: true, service: 'chrome-vanguard-coop', maxPlayers: MAX_PLAYERS },
        { status: 200, headers: CORS_HEADERS },
      );
    }

    if (url.pathname === '/ws') {
      const room = normalizeRoomCode(url.searchParams.get('room'));
      if (!room) {
        return Response.json(
          { ok: false, error: 'Invalid room code (4-8 alphanumeric chars required)' },
          { status: 400, headers: CORS_HEADERS },
        );
      }
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket Upgrade', { status: 426, headers: CORS_HEADERS });
      }
      const stub = env.COOP_ROOM.getByName(room);
      return stub.fetch(request);
    }

    return Response.json(
      { ok: false, error: 'Not found' },
      { status: 404, headers: CORS_HEADERS },
    );
  },
};

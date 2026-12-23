import { LinkBurstState, ProjectileKind } from '../game/CombatSystem';
import { EnemyKind } from '../game/EnemySystem';
import { SfxName } from '../game/SoundManager';
import {
  AreaBannerState,
  GamePhase,
  HeroId,
  InputSnapshot,
  PlayerState,
  StageId,
  StagePickup,
  WarpEffect,
  WeaponBannerState,
  WeaponId,
  WeaponPickupState,
  WorldId,
} from '../game/types';

export const DEFAULT_COOP_WS_URL = 'wss://chrome-vanguard-coop.aki-n.workers.dev/ws';

export type OnlineRole = 'offline' | 'host' | 'guest';

export interface OnlineStatus {
  role: OnlineRole;
  connected: boolean;
  connecting: boolean;
  roomCode: string | null;
  slot: number;
  slots: number[];
  pingMs: number;
  error: string | null;
  relayUrl: string;
}

export type NetMenuActionType =
  | 'hero_prev'
  | 'hero_next'
  | 'color_prev'
  | 'color_next'
  | 'confirm'
  | 'cancel';

export interface NetMenuAction {
  action: NetMenuActionType;
}

export interface NetPlayerState {
  id: number;
  heroId: HeroId;
  colorIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  hp: number;
  maxHp: number;
  lives: number;
  downed: boolean;
  downedTimer: number;
  reviveProgress: number;
  invulnTimer: number;
  hoverTimer: number;
  dashTimer: number;
  attackTimer: number;
  chargeTime: number;
  warpCooldown: number;
  warpStrikeTimer: number;
  warpTargetId: number;
  equippedWeapon: WeaponId | null;
  pose: PlayerState['pose'];
}

export interface NetEnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  active: boolean;
  dead: boolean;
  targetable: boolean;
  hitFlashTimer: number;
  shieldFront?: boolean;
  aimTimer?: number;
  aimTargetX?: number;
  aimTargetY?: number;
  chargeState?: 'idle' | 'windup' | 'dash';
  minibossHeroId?: HeroId;
  minibossName?: string;
  enraged?: boolean;
  bossName?: string;
  bossColor?: string;
  bossGlow?: string;
  phase?: 1 | 2;
}

export interface NetProjectileState {
  id: number;
  owner: 'player' | 'enemy';
  ownerId: number;
  heroId?: HeroId;
  weaponId?: WeaponId;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  color: string;
  accentColor: string;
  warpStrike: boolean;
  chargeLevel: number;
  deflected?: boolean;
}

export interface NetSlashArcState {
  id: number;
  ownerId: number;
  heroId: HeroId;
  x: number;
  y: number;
  radius: number;
  facing: 1 | -1;
  startAngle: number;
  endAngle: number;
  life: number;
  maxLife: number;
  color: string;
  accentColor: string;
  warpStrike: boolean;
  chargeLevel: number;
}

export interface NetWorldSnapshot {
  phase: GamePhase;
  currentStageId: StageId;
  selectedWorldId: WorldId;
  stageSelectCursor: number;
  stageTime: number;
  paused: boolean;
  bossLocked: boolean;
  midBossLocked: boolean;
  bossGateTriggered: boolean;
  bossWarningTimer: number;
  linkGauge: number;
  linkBurst: LinkBurstState | null;
  unlockedWeapons: WeaponId[];
  areaBanner: AreaBannerState | null;
  weaponBanner: WeaponBannerState | null;
  weaponPickup: WeaponPickupState | null;
  clearAutoReturnTimer: number | null;
  pickups: StagePickup[];
  warpEffects: WarpEffect[];
  players: NetPlayerState[];
  enemies: NetEnemyState[];
  projectiles: NetProjectileState[];
  slashArcs: NetSlashArcState[];
}

export interface NetEventPacket {
  kind: 'sfx' | 'popup' | 'ring';
  sound?: SfxName;
  x?: number;
  y?: number;
  text?: string;
  color?: string;
  scale?: number;
  radius?: number;
  life?: number;
}

export interface CoopHandlers {
  onStatus?: (status: OnlineStatus) => void;
  onState?: (snapshot: NetWorldSnapshot) => void;
  onEvent?: (event: NetEventPacket) => void;
  onGuestInput?: (slot: number, input: InputSnapshot) => void;
  onGuestMenuAction?: (slot: number, action: NetMenuAction) => void;
  onHostLeft?: (message: string) => void;
}

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 4): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

function resolveRelayUrl(): string {
  try {
    const param = new URLSearchParams(window.location.search).get('relay');
    if (param && /^wss?:\/\//i.test(param)) {
      return param;
    }
  } catch {
    // ignore
  }
  const envUrl = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_COOP_WS_URL;
  if (envUrl && /^wss?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  return DEFAULT_COOP_WS_URL;
}

export class CoopClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private handlers: CoopHandlers = {};
  private statusListeners = new Set<(status: OnlineStatus) => void>();
  private status: OnlineStatus;

  constructor() {
    this.status = {
      role: 'offline',
      connected: false,
      connecting: false,
      roomCode: null,
      slot: 0,
      slots: [],
      pingMs: 0,
      error: null,
      relayUrl: resolveRelayUrl(),
    };
  }

  public setHandlers(handlers: CoopHandlers): void {
    this.handlers = handlers;
  }

  public addStatusListener(listener: (status: OnlineStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public getStatus(): OnlineStatus {
    return {
      ...this.status,
      slots: [...this.status.slots],
    };
  }

  public isOnline(): boolean {
    return this.status.connected && this.status.role !== 'offline';
  }

  public isHost(): boolean {
    return this.status.connected && this.status.role === 'host';
  }

  public isGuest(): boolean {
    return this.status.connected && this.status.role === 'guest';
  }

  public getSlot(): number {
    return this.status.slot;
  }

  public getPeerCount(): number {
    return Math.max(0, this.status.slots.length - 1);
  }

  public createRoom(): string {
    const code = generateRoomCode(4);
    this.joinRoom(code);
    return code;
  }

  public joinRoom(rawCode: string): void {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4 || code.length > 8) {
      this.updateStatus({ error: '部屋コードは4〜8文字の英数字で入力してください' });
      return;
    }

    this.closeSocketOnly();

    this.updateStatus({
      role: 'offline',
      connected: false,
      connecting: true,
      roomCode: code,
      slot: 0,
      slots: [],
      pingMs: 0,
      error: null,
    });

    const url = `${this.status.relayUrl}?room=${encodeURIComponent(code)}`;
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.updateStatus({
        connecting: false,
        connected: false,
        role: 'offline',
        error: 'サーバーに接続できませんでした',
      });
      return;
    }
    this.ws = socket;

    socket.addEventListener('open', () => {
      if (this.ws !== socket) return;
      this.startPingLoop();
    });

    socket.addEventListener('message', (ev) => {
      if (this.ws !== socket || typeof ev.data !== 'string') return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleMessage(msg);
    });

    socket.addEventListener('error', () => {
      if (this.ws !== socket) return;
      this.updateStatus({
        error: '通信エラーが発生しました',
      });
    });

    socket.addEventListener('close', () => {
      if (this.ws !== socket) return;
      this.stopPingLoop();
      this.ws = null;
      this.updateStatus({
        role: 'offline',
        connected: false,
        connecting: false,
        roomCode: null,
        slot: 0,
        slots: [],
        pingMs: 0,
      });
    });
  }

  public leaveRoom(reason?: string): void {
    this.closeSocketOnly();
    this.updateStatus({
      role: 'offline',
      connected: false,
      connecting: false,
      roomCode: null,
      slot: 0,
      slots: [],
      pingMs: 0,
      error: reason ?? null,
    });
  }

  public sendState(snapshot: NetWorldSnapshot): void {
    if (!this.isHost() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 65536) return;
    try {
      this.ws.send(JSON.stringify({ type: 'state', data: snapshot }));
    } catch {
      // ignore transient send error
    }
  }

  public sendEvent(event: NetEventPacket): void {
    if (!this.isHost() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 65536) return;
    try {
      this.ws.send(JSON.stringify({ type: 'event', data: event }));
    } catch {
      // ignore
    }
  }

  public sendInput(input: InputSnapshot): void {
    if (!this.isGuest() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 32768) return;
    try {
      this.ws.send(JSON.stringify({ type: 'input', data: input }));
    } catch {
      // ignore
    }
  }

  public sendMenuAction(action: NetMenuAction): void {
    if (!this.isGuest() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify({ type: 'menu_action', data: action }));
    } catch {
      // ignore
    }
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = msg.type;

    if (type === 'pong') {
      const sentAt = typeof msg.t === 'number' ? msg.t : Date.now();
      const rtt = Math.max(0, Math.round(Date.now() - sentAt));
      this.updateStatus({ pingMs: rtt });
      return;
    }

    if (type === 'welcome') {
      const slot = typeof msg.slot === 'number' ? msg.slot : 0;
      const isHost = Boolean(msg.isHost);
      const room = typeof msg.room === 'string' ? msg.room : this.status.roomCode;
      const slots = Array.isArray(msg.slots) ? (msg.slots as number[]) : [slot];
      this.updateStatus({
        role: isHost ? 'host' : 'guest',
        connected: true,
        connecting: false,
        roomCode: room,
        slot,
        slots,
        error: null,
      });
      this.sendPing();
      return;
    }

    if (type === 'roster') {
      const slots = Array.isArray(msg.slots) ? (msg.slots as number[]) : [];
      this.updateStatus({ slots });
      return;
    }

    if (type === 'error') {
      const message = typeof msg.message === 'string' ? msg.message : '接続エラー';
      this.updateStatus({
        role: 'offline',
        connected: false,
        connecting: false,
        error: message,
      });
      return;
    }

    if (type === 'host_left') {
      const message = typeof msg.message === 'string' ? msg.message : 'ホストが退出しました';
      this.handlers.onHostLeft?.(message);
      this.leaveRoom(message);
      return;
    }

    if (type === 'state' && this.isGuest()) {
      this.handlers.onState?.(msg.data as NetWorldSnapshot);
      return;
    }

    if (type === 'event' && this.isGuest()) {
      this.handlers.onEvent?.(msg.data as NetEventPacket);
      return;
    }

    if (type === 'input' && this.isHost()) {
      const fromSlot = typeof msg.fromSlot === 'number' ? msg.fromSlot : -1;
      if (fromSlot > 0) {
        this.handlers.onGuestInput?.(fromSlot, msg.data as InputSnapshot);
      }
      return;
    }

    if (type === 'menu_action' && this.isHost()) {
      const fromSlot = typeof msg.fromSlot === 'number' ? msg.fromSlot : -1;
      if (fromSlot > 0) {
        this.handlers.onGuestMenuAction?.(fromSlot, msg.data as NetMenuAction);
      }
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.sendPing();
    this.pingTimer = window.setInterval(() => this.sendPing(), 2500);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendPing(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
    } catch {
      // ignore
    }
  }

  private closeSocketOnly(): void {
    this.stopPingLoop();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close(1000, 'Client leave');
      } catch {
        // ignore
      }
    }
  }

  private updateStatus(partial: Partial<OnlineStatus>): void {
    this.status = {
      ...this.status,
      ...partial,
    };
    const snapshot = this.getStatus();
    this.handlers.onStatus?.(snapshot);
    for (const listener of this.statusListeners) {
      listener(snapshot);
    }
  }
}

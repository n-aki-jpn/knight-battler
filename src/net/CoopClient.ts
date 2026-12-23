import { LinkBurstState, ProjectileKind } from '../game/CombatSystem';
import { EnemyKind } from '../game/EnemySystem';
import { SfxName } from '../game/SoundManager';
import {
  AreaBannerState,
  BOSS_DRAW_HEIGHT,
  ENEMY_DRAW_HEIGHT,
  GamePhase,
  HERO_IDS,
  HERO_PROFILES,
  HeroId,
  InputSnapshot,
  PickupKind,
  PlayerState,
  StageId,
  UpgradeId,
  WeaponBannerState,
  WeaponId,
  WeaponPickupState,
  WorldId,
} from '../game/types';
import { ALL_WEAPON_IDS, BOSS_WEAPONS } from '../game/Weapons';
import {
  BIN_GUEST_INPUT,
  BIN_HOST_SFX,
  BIN_HOST_STATE,
  decodeGuestInput,
  decodeHostSfx,
  decodePackedState,
  encodeGuestInput,
  encodeHostSfx,
  encodePackedState,
} from './CoopBinary';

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

// ============================================================================
// Step 1 Compact Protocol: Enum Lookup Tables, Input Bitmask & Entity Tuples
// ============================================================================

export const NET_PHASES: readonly GamePhase[] = [
  'title',
  'select',
  'stage_select',
  'playing',
  'clear',
  'ending',
  'gameover',
];

export const NET_WORLDS: readonly WorldId[] = ['cyber', 'sky', 'ocean', 'space'];
export const NET_HEROES: readonly HeroId[] = HERO_IDS;
export const NET_POSES: readonly PlayerState['pose'][] = [
  'idle',
  'run',
  'jump',
  'fall',
  'dash',
  'attack',
  'down',
];
export const NET_ENEMY_KINDS: readonly EnemyKind[] = [
  'trooper',
  'drone',
  'shielder',
  'sniper',
  'bomber',
  'charger',
  'miniboss',
  'boss',
];
export const NET_WEAPONS: readonly WeaponId[] = ALL_WEAPON_IDS;
export const NET_PICKUP_KINDS: readonly PickupKind[] = ['hp_small', 'hp_large', 'stock_up'];
export const NET_CHARGE_STATES: readonly ('idle' | 'windup' | 'dash')[] = [
  'idle',
  'windup',
  'dash',
];

export const NET_PROJ_KINDS: readonly ProjectileKind[] = [
  'ray_wave',
  'ray_crescent',
  'axel_plasma',
  'axel_charge',
  'axel_beam',
  'iris_bullet',
  'iris_homing',
  'kai_kunai',
  'kai_shadow_slash',
  'aegis_lance',
  'aegis_nova',
  'luna_star',
  'luna_starfall',
  'titan_gatling',
  'titan_missile',
  'titan_shockwave',
  'cryo_lance',
  'cryo_blizzard',
  'volt_bolt',
  'volt_thunder',
  'venom_orb',
  'venom_pool',
  'grav_orb',
  'grav_vortex',
  'solar_flare',
  'solar_beam',
  'hydro_pulse',
  'hydro_wave',
  'aero_blade',
  'aero_cross',
  'enemy_orb',
  'enemy_missile',
  'enemy_laser',
];

export function idxOf<T>(arr: readonly T[], val: T, fallback = 0): number {
  const idx = arr.indexOf(val);
  return idx >= 0 ? idx : fallback;
}

/** [buttonsBitmask, moveX*100, moveY*100] */
export type PackedInput = [number, number, number];

export function packInput(input: InputSnapshot): PackedInput {
  let mask = 0;
  if (input.jumpHeld) mask |= 1 << 0;
  if (input.jumpPressed) mask |= 1 << 1;
  if (input.attackHeld) mask |= 1 << 2;
  if (input.attackPressed) mask |= 1 << 3;
  if (input.attackReleased) mask |= 1 << 4;
  if (input.dashPressed) mask |= 1 << 5;
  if (input.warpPressed) mask |= 1 << 6;
  if (input.linkPressed) mask |= 1 << 7;
  if (input.targetSwitchPressed) mask |= 1 << 8;
  if (input.weaponSwitchPressed) mask |= 1 << 9;
  return [mask, Math.round(input.moveX * 100), Math.round(input.moveY * 100)];
}

export function unpackInput(p: PackedInput): InputSnapshot {
  const mask = p[0] ?? 0;
  return {
    moveX: (p[1] ?? 0) / 100,
    moveY: (p[2] ?? 0) / 100,
    jumpHeld: (mask & (1 << 0)) !== 0,
    jumpPressed: (mask & (1 << 1)) !== 0,
    attackHeld: (mask & (1 << 2)) !== 0,
    attackPressed: (mask & (1 << 3)) !== 0,
    attackReleased: (mask & (1 << 4)) !== 0,
    dashPressed: (mask & (1 << 5)) !== 0,
    warpPressed: (mask & (1 << 6)) !== 0,
    linkPressed: (mask & (1 << 7)) !== 0,
    targetSwitchPressed: (mask & (1 << 8)) !== 0,
    weaponSwitchPressed: (mask & (1 << 9)) !== 0,
  };
}

/**
 * [id, heroIdx, colorIndex, x, y, vx, vy, flags, hp, lives, poseIdx, weaponIdx,
 *  warpTargetId, downedTimer, reviveProgress, invulnTimer, hoverTimer,
 *  dashTimer, attackTimer, chargeTime, warpCooldown, warpStrikeTimer]
 */
export type NetPlayerTuple = [
  number, number, number, number, number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number, number, number, number,
];

/**
 * [id, kindIdx, x, y, vx, vy, hp, flags, hitFlash, extra?]
 * extra:
 *  - sniper (aimTimer > 0): [aimTimer, aimTargetX, aimTargetY]
 *  - miniboss: [maxHp, minibossHeroIdx]
 *  - boss: [maxHp]
 */
export type NetEnemyTuple = [
  number, number, number, number, number, number, number, number, number,
  number[]?,
];

/** [id, kindIdx, ownerId, x, y, vx, vy, flags] */
export type NetProjectileTuple = [number, number, number, number, number, number, number, number];

/** [id, ownerId, heroIdx, x, y, radius, startAngle, endAngle, life, maxLife, flags] */
export type NetSlashArcTuple = [
  number, number, number, number, number, number, number, number, number, number, number,
];

/** [id, kindIdx, x, y, vy, age] */
export type NetPickupTuple = [number, number, number, number, number, number];

/** [x, y, accentColor, life, maxLife, isArrive(0|1)] */
export type NetWarpTuple = [number, number, string, number, number, number];

export interface NetPackedState {
  d?: 1;
  p: number;
  s: StageId;
  w: number;
  sc: number;
  t: number;
  f: number;
  bw?: number;
  lg: number;
  lb?: LinkBurstState;
  wp?: WeaponPickupState;
  cr?: number;
  pl?: NetPlayerTuple[];
  plr?: number[];
  en?: NetEnemyTuple[];
  enr?: number[];
  pr?: NetProjectileTuple[];
  prr?: number[];
  sa?: NetSlashArcTuple[];
  pk?: NetPickupTuple[];
  wf?: NetWarpTuple[];
}

export interface RestoredEnemyDims {
  width: number;
  height: number;
  defaultMaxHp: number;
}

export function restoreEnemyDims(kind: EnemyKind, isWorldFinal: boolean): RestoredEnemyDims {
  switch (kind) {
    case 'drone':
      return { width: 40, height: 42, defaultMaxHp: 60 };
    case 'shielder':
      return { width: 38, height: ENEMY_DRAW_HEIGHT, defaultMaxHp: 110 };
    case 'sniper':
      return { width: 30, height: 44, defaultMaxHp: 70 };
    case 'bomber':
      return { width: 44, height: 34, defaultMaxHp: 85 };
    case 'charger':
      return { width: 40, height: 48, defaultMaxHp: 95 };
    case 'miniboss':
      return { width: 44, height: 62, defaultMaxHp: 420 };
    case 'boss':
      return {
        width: isWorldFinal ? 124 : 112,
        height: isWorldFinal ? BOSS_DRAW_HEIGHT + 12 : BOSS_DRAW_HEIGHT,
        defaultMaxHp: 1000,
      };
    case 'trooper':
    default:
      return { width: 34, height: ENEMY_DRAW_HEIGHT, defaultMaxHp: 85 };
  }
}

export interface RestoredProjectileSpec {
  owner: 'player' | 'enemy';
  heroId?: HeroId;
  weaponId?: WeaponId;
  width: number;
  height: number;
  color: string;
  accentColor: string;
}

const WEAPON_BY_PROJ_PREFIX: Array<{ prefix: string; weaponId: WeaponId }> = [
  { prefix: 'titan_', weaponId: 'titan_arsenal' },
  { prefix: 'cryo_', weaponId: 'cryo_lance' },
  { prefix: 'volt_', weaponId: 'volt_chain' },
  { prefix: 'venom_', weaponId: 'venom_burst' },
  { prefix: 'grav_', weaponId: 'grav_vortex' },
  { prefix: 'solar_', weaponId: 'plasma_nova' },
  { prefix: 'hydro_', weaponId: 'hydro_pulse' },
  { prefix: 'aero_', weaponId: 'aero_blade' },
];

const HERO_BY_PROJ_PREFIX: Array<{ prefix: string; heroId: HeroId }> = [
  { prefix: 'ray_', heroId: 'ray' },
  { prefix: 'axel_', heroId: 'axel' },
  { prefix: 'iris_', heroId: 'iris' },
  { prefix: 'kai_', heroId: 'kai' },
  { prefix: 'aegis_', heroId: 'aegis' },
  { prefix: 'luna_', heroId: 'luna' },
];

export function restoreProjectileSpec(
  kind: ProjectileKind,
  chargeLevel: number,
  playerAccent?: string,
): RestoredProjectileSpec {
  if (kind === 'enemy_orb' || kind === 'enemy_missile' || kind === 'enemy_laser') {
    const color = kind === 'enemy_laser' ? '#ff2a6d' : kind === 'enemy_missile' ? '#ff8c2a' : '#ff4466';
    return {
      owner: 'enemy',
      width: kind === 'enemy_laser' ? 36 : kind === 'enemy_missile' ? 22 : 12,
      height: kind === 'enemy_laser' ? 8 : kind === 'enemy_missile' ? 10 : 12,
      color,
      accentColor: '#ffaa44',
    };
  }

  const heroEntry = HERO_BY_PROJ_PREFIX.find((h) => kind.startsWith(h.prefix));
  const weaponEntry = WEAPON_BY_PROJ_PREFIX.find((w) => kind.startsWith(w.prefix));
  const heroId = heroEntry?.heroId;
  const weaponId = weaponEntry?.weaponId;
  const weaponDef = weaponId ? BOSS_WEAPONS[weaponId] : undefined;
  const baseColor = weaponDef ? weaponDef.color : heroId ? HERO_PROFILES[heroId].color : '#00f0ff';
  const accentColor = weaponDef ? weaponDef.glowColor : playerAccent ?? baseColor;

  let width = 18;
  let height = 10;
  if (kind === 'axel_beam') {
    width = 460;
    height = chargeLevel >= 2 ? 46 : 30;
  } else if (kind === 'solar_beam') {
    width = 360;
    height = chargeLevel >= 1 ? 34 : 22;
  } else if (kind === 'ray_crescent' || kind === 'kai_shadow_slash' || kind === 'hydro_wave') {
    width = chargeLevel >= 1 ? 46 : 34;
    height = chargeLevel >= 1 ? 68 : 50;
  } else if (kind === 'axel_charge' || kind === 'aegis_nova' || kind === 'luna_starfall') {
    width = chargeLevel >= 2 ? 36 : 26;
    height = chargeLevel >= 2 ? 28 : 20;
  } else if (kind === 'ray_wave') {
    width = 28;
    height = 38;
  } else if (kind === 'titan_shockwave' || kind === 'grav_vortex' || kind === 'venom_pool' || kind === 'cryo_blizzard') {
    width = 48;
    height = 32;
  } else if (kind === 'iris_bullet' || kind === 'kai_kunai') {
    width = 18;
    height = 6;
  } else if (kind === 'aero_cross' || kind === 'aero_blade') {
    width = 28;
    height = 28;
  }

  return {
    owner: 'player',
    heroId,
    weaponId,
    width,
    height,
    color: baseColor,
    accentColor,
  };
}

export interface NetEventPacket {
  kind: 'sfx' | 'popup' | 'ring' | 'meta';
  sound?: SfxName;
  x?: number;
  y?: number;
  text?: string;
  color?: string;
  scale?: number;
  radius?: number;
  life?: number;
  unlockedWeapons?: WeaponId[];
  unlockedUpgrades?: UpgradeId[];
  areaBanner?: AreaBannerState | null;
  weaponBanner?: WeaponBannerState | null;
}

export interface CoopHandlers {
  onStatus?: (status: OnlineStatus) => void;
  onState?: (snapshot: NetPackedState) => void;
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
    socket.binaryType = 'arraybuffer';

    socket.addEventListener('open', () => {
      if (this.ws !== socket) return;
      this.startPingLoop();
    });

    socket.addEventListener('message', (ev) => {
      if (this.ws !== socket) return;
      if (ev.data instanceof ArrayBuffer) {
        this.handleBinaryMessage(ev.data);
        return;
      }
      if (typeof ev.data !== 'string') return;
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

  public sendState(snapshot: NetPackedState): boolean {
    if (!this.isHost() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    if (this.ws.bufferedAmount > 65536) return false;
    try {
      this.ws.send(encodePackedState(snapshot));
      return true;
    } catch {
      return false;
    }
  }

  public sendEvent(event: NetEventPacket): void {
    if (!this.isHost() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 65536) return;
    try {
      if (event.kind === 'sfx' && event.sound) {
        this.ws.send(encodeHostSfx(event.sound));
      } else {
        this.ws.send(JSON.stringify({ type: 'event', data: event }));
      }
    } catch {
      // ignore
    }
  }

  public sendInput(input: InputSnapshot): void {
    if (!this.isGuest() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 32768) return;
    try {
      this.ws.send(encodeGuestInput(input));
    } catch {
      // ignore
    }
  }

  private handleBinaryMessage(buf: ArrayBuffer): void {
    if (buf.byteLength < 2) return;
    const type = new Uint8Array(buf)[0];

    if (type === BIN_HOST_STATE && this.isGuest()) {
      const snap = decodePackedState(buf);
      if (snap) this.handlers.onState?.(snap);
      return;
    }

    if (type === BIN_HOST_SFX && this.isGuest()) {
      const sound = decodeHostSfx(buf);
      if (sound) this.handlers.onEvent?.({ kind: 'sfx', sound });
      return;
    }

    if (type === BIN_GUEST_INPUT && this.isHost()) {
      const decoded = decodeGuestInput(buf);
      if (decoded && decoded.fromSlot > 0) {
        this.handlers.onGuestInput?.(decoded.fromSlot, decoded.input);
      }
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
      this.handlers.onState?.(msg.data as NetPackedState);
      return;
    }

    if (type === 'event' && this.isGuest()) {
      this.handlers.onEvent?.(msg.data as NetEventPacket);
      return;
    }

    if (type === 'input' && this.isHost()) {
      const fromSlot = typeof msg.fromSlot === 'number' ? msg.fromSlot : -1;
      if (fromSlot > 0) {
        if (Array.isArray(msg.d)) {
          this.handlers.onGuestInput?.(fromSlot, unpackInput(msg.d as PackedInput));
        } else if (msg.data) {
          this.handlers.onGuestInput?.(fromSlot, msg.data as InputSnapshot);
        }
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

import { SfxName } from '../game/SoundManager';
import { ALL_STAGE_IDS } from '../game/StagesCatalog';
import { PLAYER_COLOR_PALETTE, InputSnapshot } from '../game/types';
import {
  idxOf,
  NetEnemyTuple,
  NetPackedState,
  NetPickupTuple,
  NetPlayerTuple,
  NetProjectileTuple,
  NetSlashArcTuple,
  NetWarpTuple,
  packInput,
  unpackInput,
} from './CoopClient';

export const BIN_HOST_STATE = 0x01;
export const BIN_HOST_SFX = 0x02;
export const BIN_GUEST_INPUT = 0x10;

export const NET_SFX_NAMES: readonly SfxName[] = [
  'slash',
  'crescent',
  'buster',
  'beam',
  'dualGun',
  'homing',
  'chargeFull',
  'jump',
  'dash',
  'warp',
  'hit',
  'syncHit',
  'linkBurst',
  'revive',
  'bossAlarm',
  'uiMove',
  'uiConfirm',
  'voiceBlip',
  'weaknessHit',
];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function clampInt(v: number, min: number, max: number): number {
  const n = Math.round(v);
  return n < min ? min : n > max ? max : n;
}

class BinWriter {
  private buf: ArrayBuffer;
  private dv: DataView;
  private off = 0;

  constructor(initialSize = 2048) {
    this.buf = new ArrayBuffer(initialSize);
    this.dv = new DataView(this.buf);
  }

  private ensure(extra: number): void {
    const needed = this.off + extra;
    if (needed <= this.buf.byteLength) return;
    let nextSize = this.buf.byteLength * 2;
    while (nextSize < needed) nextSize *= 2;
    const next = new ArrayBuffer(nextSize);
    new Uint8Array(next).set(new Uint8Array(this.buf, 0, this.off));
    this.buf = next;
    this.dv = new DataView(next);
  }

  public u8(v: number): void {
    this.ensure(1);
    this.dv.setUint8(this.off, clampInt(v, 0, 255));
    this.off += 1;
  }

  public i8(v: number): void {
    this.ensure(1);
    this.dv.setInt8(this.off, clampInt(v, -128, 127));
    this.off += 1;
  }

  public u16(v: number): void {
    this.ensure(2);
    this.dv.setUint16(this.off, clampInt(v, 0, 65535), true);
    this.off += 2;
  }

  public i16(v: number): void {
    this.ensure(2);
    this.dv.setInt16(this.off, clampInt(v, -32768, 32767), true);
    this.off += 2;
  }

  public u32(v: number): void {
    this.ensure(4);
    this.dv.setUint32(this.off, Math.max(0, Math.round(v)) >>> 0, true);
    this.off += 4;
  }

  public i32(v: number): void {
    this.ensure(4);
    this.dv.setInt32(this.off, Math.round(v) | 0, true);
    this.off += 4;
  }

  public jsonTail(obj: unknown): void {
    const bytes = textEncoder.encode(JSON.stringify(obj));
    const len = Math.min(65535, bytes.byteLength);
    this.u16(len);
    this.ensure(len);
    new Uint8Array(this.buf, this.off, len).set(bytes.subarray(0, len));
    this.off += len;
  }

  public finish(): ArrayBuffer {
    return this.buf.slice(0, this.off);
  }
}

class BinReader {
  private dv: DataView;
  private bytes: Uint8Array;
  private off = 0;

  constructor(buf: ArrayBuffer) {
    this.dv = new DataView(buf);
    this.bytes = new Uint8Array(buf);
  }

  public u8(): number {
    const v = this.dv.getUint8(this.off);
    this.off += 1;
    return v;
  }

  public i8(): number {
    const v = this.dv.getInt8(this.off);
    this.off += 1;
    return v;
  }

  public u16(): number {
    const v = this.dv.getUint16(this.off, true);
    this.off += 2;
    return v;
  }

  public i16(): number {
    const v = this.dv.getInt16(this.off, true);
    this.off += 2;
    return v;
  }

  public u32(): number {
    const v = this.dv.getUint32(this.off, true);
    this.off += 4;
    return v;
  }

  public i32(): number {
    const v = this.dv.getInt32(this.off, true);
    this.off += 4;
    return v;
  }

  public jsonTail<T>(): T {
    const len = this.u16();
    const slice = this.bytes.subarray(this.off, this.off + len);
    this.off += len;
    return JSON.parse(textDecoder.decode(slice)) as T;
  }
}

function colorToPaletteIdx(hex: string): number {
  const lower = hex.toLowerCase();
  const idx = PLAYER_COLOR_PALETTE.findIndex((c) => c.hex.toLowerCase() === lower);
  return idx >= 0 ? idx : 0;
}

/** Fixed 6-byte Guest Input packet: [0x10, slot, buttonsMask(u16), moveX(i8), moveY(i8)] */
export function encodeGuestInput(input: InputSnapshot): ArrayBuffer {
  const [mask, mx, my] = packInput(input);
  const buf = new ArrayBuffer(6);
  const dv = new DataView(buf);
  dv.setUint8(0, BIN_GUEST_INPUT);
  dv.setUint8(1, 0);
  dv.setUint16(2, mask, true);
  dv.setInt8(4, clampInt(mx, -100, 100));
  dv.setInt8(5, clampInt(my, -100, 100));
  return buf;
}

export function decodeGuestInput(buf: ArrayBuffer): { fromSlot: number; input: InputSnapshot } | null {
  if (buf.byteLength < 6) return null;
  const dv = new DataView(buf);
  if (dv.getUint8(0) !== BIN_GUEST_INPUT) return null;
  return {
    fromSlot: dv.getUint8(1),
    input: unpackInput([dv.getUint16(2, true), dv.getInt8(4), dv.getInt8(5)]),
  };
}

/** Fixed 2-byte Host SFX packet: [0x02, sfxIdx(u8)] */
export function encodeHostSfx(sound: SfxName): ArrayBuffer {
  const buf = new ArrayBuffer(2);
  const dv = new DataView(buf);
  dv.setUint8(0, BIN_HOST_SFX);
  dv.setUint8(1, idxOf(NET_SFX_NAMES, sound, 0));
  return buf;
}

export function decodeHostSfx(buf: ArrayBuffer): SfxName | null {
  if (buf.byteLength < 2) return null;
  const dv = new DataView(buf);
  if (dv.getUint8(0) !== BIN_HOST_SFX) return null;
  return NET_SFX_NAMES[dv.getUint8(1)] ?? null;
}

export function encodePackedState(state: NetPackedState): ArrayBuffer {
  const w = new BinWriter(2048);

  let hFlags = 0;
  if (state.d === 1) hFlags |= 1 << 0;
  if (state.bw !== undefined) hFlags |= 1 << 1;
  if (state.cr !== undefined) hFlags |= 1 << 2;
  if (state.lb !== undefined) hFlags |= 1 << 3;
  if (state.wp !== undefined) hFlags |= 1 << 4;
  if (state.sa && state.sa.length > 0) hFlags |= 1 << 5;
  if (state.pk && state.pk.length > 0) hFlags |= 1 << 6;
  if (state.wf && state.wf.length > 0) hFlags |= 1 << 7;

  w.u8(BIN_HOST_STATE);
  w.u8(hFlags);
  w.u8(state.p);
  w.u8(idxOf(ALL_STAGE_IDS, state.s, 0));
  w.u8(state.w);
  w.u8(state.sc);
  w.u32(state.t * 10);
  w.u8(state.f);
  w.u16(state.lg * 10);
  if (state.bw !== undefined) w.u8(state.bw * 10);
  if (state.cr !== undefined) w.u8(state.cr * 10);

  // Players
  const pl = state.pl ?? [];
  const plr = state.plr ?? [];
  w.u8(pl.length);
  w.u8(plr.length);
  for (const p of pl) {
    w.u8(p[0]);
    w.u8(p[1]);
    w.u8(p[2]);
    w.i32(p[3] * 10);
    w.i32(p[4] * 10);
    w.i16(p[5]);
    w.i16(p[6]);
    w.u8(p[7]);
    w.u16(p[8]);
    w.u8(p[9]);
    w.u8(p[10]);
    w.i8(p[11]);
    w.u8(p[12]);
    for (let i = 13; i <= 21; i++) {
      w.u8(p[i] * 10);
    }
  }
  for (const id of plr) w.u8(id);

  // Enemies
  const en = state.en ?? [];
  const enr = state.enr ?? [];
  w.u8(en.length);
  w.u8(enr.length);
  for (const e of en) {
    w.u16(e[0]);
    w.u8(e[1]);
    w.i32(e[2] * 10);
    w.i32(e[3] * 10);
    w.i16(e[4]);
    w.i16(e[5]);
    w.u16(e[6]);
    w.u8(e[7]);
    w.u8(e[8] * 10);
    const extra = e[9];
    if (!extra || extra.length === 0) {
      w.u8(0);
    } else if (extra.length === 3) {
      w.u8(1); // sniper aim
      w.u8(extra[0] * 10);
      w.i32(extra[1] * 10);
      w.i32(extra[2] * 10);
    } else if (extra.length === 2) {
      w.u8(2); // miniboss
      w.u16(extra[0]);
      w.u8(extra[1]);
    } else {
      w.u8(3); // boss
      w.u16(extra[0]);
    }
  }
  for (const id of enr) w.u16(id);

  // Projectiles
  const pr = state.pr ?? [];
  const prr = state.prr ?? [];
  w.u8(pr.length);
  w.u8(prr.length);
  for (const proj of pr) {
    w.u16(proj[0]);
    w.u8(proj[1]);
    w.u8(proj[2]);
    w.i32(proj[3] * 10);
    w.i32(proj[4] * 10);
    w.i16(proj[5]);
    w.i16(proj[6]);
    w.u8(proj[7]);
  }
  for (const id of prr) w.u16(id);

  // Optional SlashArcs
  if (hFlags & (1 << 5)) {
    const sa = state.sa!;
    w.u8(sa.length);
    for (const s of sa) {
      w.u16(s[0]);
      w.u8(s[1]);
      w.u8(s[2]);
      w.i32(s[3] * 10);
      w.i32(s[4] * 10);
      w.u16(s[5]);
      w.i16(s[6] * 100);
      w.i16(s[7] * 100);
      w.u8(s[8] * 100);
      w.u8(s[9] * 100);
      w.u8(s[10]);
    }
  }

  // Optional Pickups
  if (hFlags & (1 << 6)) {
    const pk = state.pk!;
    w.u8(pk.length);
    for (const k of pk) {
      w.u16(k[0]);
      w.u8(k[1]);
      w.i32(k[2] * 10);
      w.i32(k[3] * 10);
      w.i16(k[4]);
      w.u16(k[5] * 10);
    }
  }

  // Optional WarpEffects
  if (hFlags & (1 << 7)) {
    const wf = state.wf!;
    w.u8(wf.length);
    for (const f of wf) {
      w.i32(f[0] * 10);
      w.i32(f[1] * 10);
      w.u8(colorToPaletteIdx(f[2]));
      w.u8(f[3] * 100);
      w.u8(f[4] * 100);
      w.u8(f[5]);
    }
  }

  // Optional rare JSON tails
  if (hFlags & (1 << 3)) w.jsonTail(state.lb);
  if (hFlags & (1 << 4)) w.jsonTail(state.wp);

  return w.finish();
}

export function decodePackedState(buf: ArrayBuffer): NetPackedState | null {
  try {
    if (buf.byteLength < 13) return null;
    const r = new BinReader(buf);
    if (r.u8() !== BIN_HOST_STATE) return null;
    const hFlags = r.u8();

    const state: NetPackedState = {
      p: r.u8(),
      s: ALL_STAGE_IDS[r.u8()] ?? 'intro',
      w: r.u8(),
      sc: r.u8(),
      t: r.u32() / 10,
      f: r.u8(),
      lg: r.u16() / 10,
    };

    if (hFlags & (1 << 0)) state.d = 1;
    if (hFlags & (1 << 1)) state.bw = r.u8() / 10;
    if (hFlags & (1 << 2)) state.cr = r.u8() / 10;

    // Players
    const plCount = r.u8();
    const plrCount = r.u8();
    if (plCount > 0) {
      const pl: NetPlayerTuple[] = [];
      for (let i = 0; i < plCount; i++) {
        pl.push([
          r.u8(),
          r.u8(),
          r.u8(),
          r.i32() / 10,
          r.i32() / 10,
          r.i16(),
          r.i16(),
          r.u8(),
          r.u16(),
          r.u8(),
          r.u8(),
          r.i8(),
          r.u8(),
          r.u8() / 10,
          r.u8() / 10,
          r.u8() / 10,
          r.u8() / 10,
          r.u8() / 10,
          r.u8() / 10,
          r.u8() / 10,
          r.u8() / 10,
          r.u8() / 10,
        ]);
      }
      state.pl = pl;
    }
    if (plrCount > 0) {
      const plr: number[] = [];
      for (let i = 0; i < plrCount; i++) plr.push(r.u8());
      state.plr = plr;
    }

    // Enemies
    const enCount = r.u8();
    const enrCount = r.u8();
    if (enCount > 0) {
      const en: NetEnemyTuple[] = [];
      for (let i = 0; i < enCount; i++) {
        const tuple: NetEnemyTuple = [
          r.u16(),
          r.u8(),
          r.i32() / 10,
          r.i32() / 10,
          r.i16(),
          r.i16(),
          r.u16(),
          r.u8(),
          r.u8() / 10,
        ];
        const tag = r.u8();
        if (tag === 1) {
          tuple.push([r.u8() / 10, r.i32() / 10, r.i32() / 10]);
        } else if (tag === 2) {
          tuple.push([r.u16(), r.u8()]);
        } else if (tag === 3) {
          tuple.push([r.u16()]);
        }
        en.push(tuple);
      }
      state.en = en;
    }
    if (enrCount > 0) {
      const enr: number[] = [];
      for (let i = 0; i < enrCount; i++) enr.push(r.u16());
      state.enr = enr;
    }

    // Projectiles
    const prCount = r.u8();
    const prrCount = r.u8();
    if (prCount > 0) {
      const pr: NetProjectileTuple[] = [];
      for (let i = 0; i < prCount; i++) {
        pr.push([
          r.u16(),
          r.u8(),
          r.u8(),
          r.i32() / 10,
          r.i32() / 10,
          r.i16(),
          r.i16(),
          r.u8(),
        ]);
      }
      state.pr = pr;
    }
    if (prrCount > 0) {
      const prr: number[] = [];
      for (let i = 0; i < prrCount; i++) prr.push(r.u16());
      state.prr = prr;
    }

    // Optional SlashArcs
    if (hFlags & (1 << 5)) {
      const count = r.u8();
      const sa: NetSlashArcTuple[] = [];
      for (let i = 0; i < count; i++) {
        sa.push([
          r.u16(),
          r.u8(),
          r.u8(),
          r.i32() / 10,
          r.i32() / 10,
          r.u16(),
          r.i16() / 100,
          r.i16() / 100,
          r.u8() / 100,
          r.u8() / 100,
          r.u8(),
        ]);
      }
      state.sa = sa;
    }

    // Optional Pickups
    if (hFlags & (1 << 6)) {
      const count = r.u8();
      const pk: NetPickupTuple[] = [];
      for (let i = 0; i < count; i++) {
        pk.push([
          r.u16(),
          r.u8(),
          r.i32() / 10,
          r.i32() / 10,
          r.i16(),
          r.u16() / 10,
        ]);
      }
      state.pk = pk;
    }

    // Optional WarpEffects
    if (hFlags & (1 << 7)) {
      const count = r.u8();
      const wf: NetWarpTuple[] = [];
      for (let i = 0; i < count; i++) {
        const x = r.i32() / 10;
        const y = r.i32() / 10;
        const cIdx = r.u8();
        const life = r.u8() / 100;
        const maxLife = r.u8() / 100;
        const isArrive = r.u8();
        wf.push([
          x,
          y,
          PLAYER_COLOR_PALETTE[cIdx]?.hex ?? '#00f0ff',
          life,
          maxLife,
          isArrive,
        ]);
      }
      state.wf = wf;
    }

    // Optional rare JSON tails
    if (hFlags & (1 << 3)) state.lb = r.jsonTail();
    if (hFlags & (1 << 4)) state.wp = r.jsonTail();

    return state;
  } catch {
    return null;
  }
}

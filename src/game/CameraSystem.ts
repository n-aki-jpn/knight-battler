import {
  CameraLayout,
  CameraViewport,
  LOGICAL_H,
  LOGICAL_W,
  MIN_CAMERA_ZOOM,
  PLAYER_ACCENT_COLORS,
  PlayerState,
  Rect,
  SPLIT_MERGE_H,
  SPLIT_MERGE_W,
  SPLIT_TRIGGER_H,
  SPLIT_TRIGGER_W,
  SplitMode,
  StageLike,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const SPLIT_DEBOUNCE = 0.25;
const TRANSITION_TIME = 0.45;
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  const t = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * t;
}

/**
 * Dynamic split-screen camera system (AGENTS.md Section 4.2):
 * - Single screen (800x450) when <= 1 player, bossLocked, or players fit within merge thresholds.
 * - Split trigger: bboxW > 520 || bboxH > 260 (debounced 0.25s).
 * - Re-merge hysteresis: bboxW < 400 && bboxH < 200.
 * - Viewport slot order dynamically follows players' actual stage positions (with swap hysteresis).
 * - 2P Split: 'vertical' (default) = Left/Right (400x450 each), 'horizontal' = Top/Bottom (800x225 each).
 * - 3P / 4P Split: 2x2 grid (400x225 each); for 3P the BR slot is the Tactical Radar Panel.
 */
export class CameraSystem {
  private layout: CameraLayout = 'single';
  private isSplit = false;
  private viewports: CameraViewport[] = [];
  private mergedCam = { x: 0, y: 0 };
  private playerCams = new Map<number, { x: number; y: number }>();
  private initialized = false;
  private splitHold = 0;
  private splitT = 0;
  private zoom = 1.0;
  private splitLayout: CameraLayout = 'split-v';
  private slotOrder: number[] = [];

  public reset(): void {
    this.initialized = false;
    this.isSplit = false;
    this.layout = 'single';
    this.zoom = 1.0;
    this.viewports = [];
    this.playerCams.clear();
    this.slotOrder = [];
  }

  public getZoom(): number {
    return this.zoom;
  }

  public getLayout(): CameraLayout {
    return this.layout;
  }

  public getViewports(): CameraViewport[] {
    return this.viewports;
  }

  public getActiveCameraRects(): Rect[] {
    return this.viewports
      .filter((vp) => vp.kind !== 'radar')
      .map((vp) => ({ ...vp.world }));
  }

  public update(
    players: PlayerState[],
    stage: StageLike,
    splitMode: SplitMode,
    bossLocked: boolean,
    dt = 1 / 60,
    lockedArena: Rect | null = null,
    focusPlayerId: number | null = null,
  ): void {
    const arenaLocked = bossLocked || Boolean(lockedArena);
    const active = players.filter((p) => !p.downed);
    const group = active.length > 0 ? active : players;

    // Online Co-Op mode: always render full 800x450 single screen following local player
    if (focusPlayerId !== null && players.length > 0) {
      const target = players.find((p) => p.id === focusPlayerId) ?? players[0];
      this.isSplit = false;
      this.splitT = 0;
      this.splitHold = 0;
      this.layout = 'single';
      this.zoom = 1.0;

      const camTarget = this.clampWorldCam(
        target.x - LOGICAL_W * 0.5,
        target.y - 55 - LOGICAL_H * 0.5,
        LOGICAL_W,
        LOGICAL_H,
        stage,
        bossLocked,
        lockedArena,
      );
      if (!this.initialized) {
        this.mergedCam.x = camTarget.x;
        this.mergedCam.y = camTarget.y;
      } else {
        this.mergedCam.x = damp(this.mergedCam.x, camTarget.x, 9.0, dt);
        this.mergedCam.y = damp(this.mergedCam.y, camTarget.y, 8.0, dt);
      }
      const finalCam = this.clampWorldCam(
        this.mergedCam.x,
        this.mergedCam.y,
        LOGICAL_W,
        LOGICAL_H,
        stage,
        bossLocked,
        lockedArena,
      );
      this.mergedCam.x = finalCam.x;
      this.mergedCam.y = finalCam.y;
      this.viewports = [
        {
          screen: { x: 0, y: 0, w: LOGICAL_W, h: LOGICAL_H },
          world: { x: finalCam.x, y: finalCam.y, w: LOGICAL_W, h: LOGICAL_H },
          playerId: target.id,
          kind: 'merged',
          label: `${target.id + 1}P ONLINE`,
          accentColor: target.accentColor,
        },
      ];
      this.initialized = true;
      return;
    }

    if (group.length === 0) {
      this.isSplit = false;
      this.layout = 'single';
      this.viewports = [
        {
          screen: { x: 0, y: 0, w: LOGICAL_W, h: LOGICAL_H },
          world: { x: 0, y: Math.max(0, stage.height - LOGICAL_H), w: LOGICAL_W, h: LOGICAL_H },
          playerId: null,
          kind: 'merged',
          label: 'ALL',
          accentColor: PLAYER_ACCENT_COLORS[0],
        },
      ];
      return;
    }

    // 1. Compute bounding box of active group for split/merge hysteresis
    let minX = group[0].x;
    let maxX = group[0].x;
    let minY = group[0].y;
    let maxY = group[0].y;
    for (let i = 1; i < group.length; i++) {
      const p = group[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const bboxW = maxX - minX;
    const bboxH = maxY - minY;

    // Split decision with debounce (split must hold SPLIT_DEBOUNCE before starting)
    if (players.length <= 1 || arenaLocked) {
      this.isSplit = false;
      this.splitHold = 0;
    } else if (!this.isSplit) {
      if (bboxW > SPLIT_TRIGGER_W || bboxH > SPLIT_TRIGGER_H) {
        this.splitHold += dt;
        if (this.splitHold >= SPLIT_DEBOUNCE) this.isSplit = true;
      } else {
        this.splitHold = 0;
      }
    } else {
      this.splitHold = 0;
      if (bboxW < SPLIT_MERGE_W && bboxH < SPLIT_MERGE_H) {
        this.isSplit = false;
      }
    }

    // Split layout kind (used while split or animating)
    if (players.length === 2) {
      this.splitLayout = splitMode === 'vertical' ? 'split-v' : 'split-h';
    } else if (players.length >= 3) {
      this.splitLayout = 'quad';
    }

    // Animate transition progress (0 = single screen, 1 = fully split)
    const step = dt / TRANSITION_TIME;
    if (!this.initialized) {
      this.splitT = this.isSplit ? 1 : 0;
    } else if (this.isSplit) {
      this.splitT = Math.min(1, this.splitT + step);
    } else {
      this.splitT = Math.max(0, this.splitT - step);
    }
    if (players.length <= 1) this.splitT = 0;
    const e = easeInOut(this.splitT);

    this.layout = this.splitT <= 0 ? 'single' : this.splitLayout;

    // 2. Smooth 3x zoom-out (1.5x wider than 2x) before split
    const targetZoom =
      players.length <= 1 || arenaLocked
        ? 1.0
        : clamp(Math.min(LOGICAL_W / (bboxW + 360), LOGICAL_H / (bboxH + 225)), MIN_CAMERA_ZOOM, 1.0);
    if (!this.initialized) {
      this.zoom = targetZoom;
    } else {
      this.zoom = damp(this.zoom, targetZoom, 5.5, dt);
    }

    const viewW = LOGICAL_W / this.zoom;
    const viewH = LOGICAL_H / this.zoom;

    // Merged (shared centroid) camera is always updated
    let sumX = 0;
    let sumY = 0;
    for (const p of group) {
      sumX += p.x;
      sumY += p.y;
    }
    const cx = sumX / group.length;
    const cy = sumY / group.length;
    const mTarget = this.clampWorldCam(
      cx - viewW * 0.5,
      cy - 55 - viewH * 0.5,
      viewW,
      viewH,
      stage,
      bossLocked,
      lockedArena,
    );
    if (!this.initialized) {
      this.mergedCam.x = mTarget.x;
      this.mergedCam.y = mTarget.y;
    } else {
      this.mergedCam.x = damp(this.mergedCam.x, mTarget.x, 8.0, dt);
      this.mergedCam.y = damp(this.mergedCam.y, mTarget.y, 7.0, dt);
    }
    const finalCam = this.clampWorldCam(
      this.mergedCam.x,
      this.mergedCam.y,
      viewW,
      viewH,
      stage,
      bossLocked,
      lockedArena,
    );
    this.mergedCam.x = finalCam.x;
    this.mergedCam.y = finalCam.y;
    const mergedCX = finalCam.x + viewW * 0.5;
    const mergedCY = finalCam.y + viewH * 0.5;

    // 3. Divider point (animated)
    const W = LOGICAL_W;
    const H = LOGICAL_H;
    let dx = W;
    let dy = H;
    if (this.splitLayout === 'split-h') {
      dy = H - H * 0.5 * e;
    } else if (this.splitLayout === 'split-v') {
      dx = W - W * 0.5 * e;
    } else {
      dx = W - W * 0.5 * e;
      dy = H - H * 0.5 * e;
    }
    const finalSlotH = this.splitLayout === 'split-v' ? H : H * 0.5;
    const worldSlotH = finalSlotH / Math.max(MIN_CAMERA_ZOOM, this.zoom);

    // Update per-player cameras (centers) every frame so a split always starts primed
    for (const p of players) {
      const bias = finalSlotH <= 240 ? 0.68 : 0.6;
      const tx = p.x;
      const ty = p.y - worldSlotH * (bias - 0.5);
      const cam = this.playerCams.get(p.id);
      if (!cam || !this.initialized) {
        this.playerCams.set(p.id, { x: tx, y: ty });
      } else {
        cam.x = damp(cam.x, tx, 9.5, dt);
        cam.y = damp(cam.y, ty, 8.5, dt);
      }
    }

    if (this.layout === 'single') {
      this.viewports = [
        {
          screen: { x: 0, y: 0, w: LOGICAL_W, h: LOGICAL_H },
          world: { x: finalCam.x, y: finalCam.y, w: viewW, h: viewH },
          playerId: null,
          kind: 'merged',
          label: players.length === 1 ? '1P' : 'ALL',
          accentColor: PLAYER_ACCENT_COLORS[0],
        },
      ];
      this.initialized = true;
      return;
    }

    const TL: Rect = { x: 0, y: 0, w: dx, h: dy };
    const TR: Rect = { x: dx, y: 0, w: W - dx, h: dy };
    const BL: Rect = { x: 0, y: dy, w: dx, h: H - dy };
    const BR: Rect = { x: dx, y: dy, w: W - dx, h: H - dy };

    const vps: CameraViewport[] = [];
    const add = (p: PlayerState | undefined, r: Rect): void => {
      if (!p || r.w < 1 || r.h < 1) return;
      vps.push(this.buildPlayerViewport(p, r, stage, bossLocked, e, mergedCX, mergedCY));
    };

    const ordered = this.resolveSpatialOrder(players, this.splitLayout);
    if (this.splitLayout === 'split-h') {
      add(ordered[0], TL);
      add(ordered[1], BL);
    } else if (this.splitLayout === 'split-v') {
      add(ordered[0], TL);
      add(ordered[1], TR);
    } else {
      add(ordered[0], TL);
      add(ordered[1], TR);
      add(ordered[2], BL);
      if (players.length >= 4) {
        add(ordered[3], BR);
      } else if (BR.w >= 1 && BR.h >= 1) {
        vps.push({
          screen: BR,
          world: { x: 0, y: 0, w: stage.width, h: stage.height },
          playerId: null,
          kind: 'radar',
          label: 'RADAR',
          accentColor: PLAYER_ACCENT_COLORS[0],
        });
      }
    }
    this.viewports = vps;
    this.initialized = true;
  }

  /**
   * Assigns players to viewport slots based on their actual stage positions
   * (with X=64px / Y=48px hysteresis while split so panels don't flicker on cross).
   * Returned order maps directly to:
   * - split-v: [Left, Right]
   * - split-h: [Top, Bottom]
   * - quad (3P): [TL, TR, BL] (BR is Radar)
   * - quad (4P): [TL, TR, BL, BR]
   */
  private resolveSpatialOrder(
    players: PlayerState[],
    layout: CameraLayout,
  ): PlayerState[] {
    const byId = new Map<number, PlayerState>();
    for (const p of players) byId.set(p.id, p);

    const sameMembers =
      this.slotOrder.length === players.length &&
      this.slotOrder.every((id) => byId.has(id));

    const prevPlayers: PlayerState[] = sameMembers
      ? this.slotOrder.map((id) => byId.get(id)!)
      : [];

    const HYST_X = 64;
    const HYST_Y = 48;
    const activeSplit = this.splitT > 0.01 && sameMembers;

    let next: PlayerState[];

    if (layout === 'split-v' && players.length === 2) {
      if (activeSplit) {
        const [left, right] = prevPlayers;
        next = right.x < left.x - HYST_X ? [right, left] : [left, right];
      } else {
        next = [...players].sort((a, b) => a.x - b.x || a.id - b.id);
      }
    } else if (layout === 'split-h' && players.length === 2) {
      if (activeSplit) {
        const [top, bot] = prevPlayers;
        const dy = Math.abs(top.y - bot.y);
        if (dy > HYST_Y) {
          next = bot.y < top.y - HYST_Y ? [bot, top] : [top, bot];
        } else {
          next = bot.x < top.x - HYST_X ? [bot, top] : [top, bot];
        }
      } else {
        const dy = Math.abs(players[0].y - players[1].y);
        next = [...players].sort((a, b) =>
          dy > HYST_Y ? a.y - b.y || a.x - b.x : a.x - b.x || a.y - b.y,
        );
      }
    } else if (layout === 'quad') {
      // Fixed slot assignment for 3P/4P: 1P Top-Left, 2P Top-Right, 3P Bottom-Left, 4P Bottom-Right (or Radar)
      next = [...players].sort((a, b) => a.id - b.id);
    } else {
      next = [...players].sort((a, b) => a.x - b.x || a.id - b.id);
    }

    this.slotOrder = next.map((p) => p.id);
    return next;
  }

  /** 0..1 split transition progress (eased externally). */
  public getSplitProgress(): number {
    return this.splitT;
  }

  private buildPlayerViewport(
    p: PlayerState,
    screen: Rect,
    stage: StageLike,
    bossLocked: boolean,
    e: number,
    mergedCX: number,
    mergedCY: number,
  ): CameraViewport {
    const cam = this.playerCams.get(p.id) ?? { x: p.x, y: p.y };
    // Blend from shared centroid to the player's own focus so nothing jumps on screen
    const centerX = mergedCX + (cam.x - mergedCX) * e;
    const centerY = mergedCY + (cam.y - mergedCY) * e;
    // Keep the zoomed-out scale (down to 0.5x) during split-screen for zero zoom shock
    const vpZoom = this.zoom;
    const worldW = screen.w / vpZoom;
    const worldH = screen.h / vpZoom;
    const clamped = this.clampWorldCam(
      centerX - worldW * 0.5,
      centerY - worldH * 0.5,
      worldW,
      worldH,
      stage,
      bossLocked,
    );
    return {
      screen,
      world: { x: clamped.x, y: clamped.y, w: worldW, h: worldH },
      playerId: p.id,
      kind: 'player',
      label: `${p.id + 1}P`,
      accentColor: p.accentColor,
    };
  }

  private clampWorldCam(
    x: number,
    y: number,
    viewW: number,
    viewH: number,
    stage: StageLike,
    bossLocked: boolean,
    lockedArena: Rect | null = null,
  ): { x: number; y: number } {
    if (lockedArena && !bossLocked) {
      const minX = lockedArena.x;
      const maxX = Math.max(minX, lockedArena.x + lockedArena.w - viewW);
      const minY = lockedArena.y;
      const maxY = Math.max(minY, lockedArena.y + lockedArena.h - viewH);
      return {
        x: clamp(x, minX, maxX),
        y: clamp(y, minY, maxY),
      };
    }
    if (bossLocked && stage.layout !== 'horizontal') {
      const maxX = Math.max(0, stage.width - viewW);
      const minY = stage.bossArenaMinY;
      const maxY = Math.max(minY, stage.bossArenaMaxY - viewH);
      return {
        x: clamp(x, 0, maxX),
        y: clamp(y, minY, maxY),
      };
    }
    const minX = bossLocked ? stage.bossArenaStartX : 0;
    const maxX = Math.max(minX, stage.width - viewW);
    if (viewH > stage.height) {
      // Anchor floor cleanly near bottom when zoomed out beyond stage height
      const groundedY = stage.floorY + 100 - viewH;
      return {
        x: clamp(x, minX, maxX),
        y: groundedY,
      };
    }
    const maxY = Math.max(0, stage.height - viewH);
    return {
      x: clamp(x, minX, maxX),
      y: clamp(y, 0, maxY),
    };
  }
}

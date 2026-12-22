import { getStageConfig, StageConfig } from './StagesCatalog';
import {
  BOSS_GATE_X,
  BoostPad,
  BouncePad,
  ConveyorBelt,
  CrumblePlatform,
  HazardPulse,
  LaserGate,
  MovingPlatform,
  PhasePlatform,
  Pit,
  Platform,
  StageId,
  StageLayout,
  StageLike,
  StagePhysics,
  UpdraftZone,
} from './types';

const DEFAULT_PHYSICS: StagePhysics = {
  gravityScale: 1.0,
  frictionScale: 1.0,
  windX: 0,
  fallSpeedScale: 1.0,
  environmentLabel: 'STANDARD',
};

export class Stage implements StageLike {
  public stageId: StageId = 'intro';
  public layout: StageLayout = 'horizontal';
  public width = 6400;
  public height = 720;
  public floorY = 620;
  public spawnX = 180;
  public spawnY = 620;
  public bossGateX = BOSS_GATE_X; // 5560
  public bossGateY = 0;
  public bossArenaStartX = 5600;
  public bossArenaMinY = 0;
  public bossArenaMaxY = 720;
  public bossFloorY = 620;
  public readonly platforms: Platform[] = [];
  public readonly pits: Pit[] = [];
  public physics: StagePhysics = { ...DEFAULT_PHYSICS };
  public readonly movingPlatforms: MovingPlatform[] = [];
  public readonly phasePlatforms: PhasePlatform[] = [];
  public readonly boostPads: BoostPad[] = [];
  public readonly updrafts: UpdraftZone[] = [];
  public readonly hazards: HazardPulse[] = [];
  public readonly conveyors: ConveyorBelt[] = [];
  public readonly bouncePads: BouncePad[] = [];
  public readonly crumblePlatforms: CrumblePlatform[] = [];
  public readonly laserGates: LaserGate[] = [];
  public icePlatforms = false;

  constructor() {
    this.buildForStage(getStageConfig('intro'));
  }

  public buildForStage(config: StageConfig): void {
    this.stageId = config.id;
    this.layout = config.layout;
    this.physics = { ...config.physics };
    this.icePlatforms = config.id === 'cryo';

    // Default horizontal dimensions
    this.width = 6400;
    this.height = 720;
    this.floorY = 620;
    this.spawnX = 180;
    this.spawnY = 620;
    this.bossGateX = BOSS_GATE_X;
    this.bossGateY = 0;
    this.bossArenaStartX = 5600;
    this.bossArenaMinY = 0;
    this.bossArenaMaxY = 720;
    this.bossFloorY = 620;

    this.platforms.length = 0;
    this.pits.length = 0;
    this.movingPlatforms.length = 0;
    this.phasePlatforms.length = 0;
    this.boostPads.length = 0;
    this.updrafts.length = 0;
    this.hazards.length = 0;
    this.conveyors.length = 0;
    this.bouncePads.length = 0;
    this.crumblePlatforms.length = 0;
    this.laserGates.length = 0;

    switch (config.id) {
      case 'intro':
        this.buildIntro();
        break;
      case 'magma':
        this.buildMagma();
        break;
      case 'cryo':
        this.buildCryo();
        break;
      case 'volt':
        this.buildVolt();
        break;
      case 'venom':
        this.buildVenom();
        break;
      case 'gravity':
        this.buildGravity();
        break;
      case 'solar':
        this.buildSolar();
        break;
      case 'hydro':
        this.buildHydro();
        break;
      case 'phantom':
        this.buildPhantom();
        break;
      case 'final':
        this.buildFinal();
        break;
    }

    // Boss Arena: horizontal stages add 5600..6400 arena automatically; vertical stages build their own summit/trench arena
    if (this.layout === 'horizontal') {
      this.addBossArena();
    }
  }

  public update(dt: number, time: number): void {
    for (const mp of this.movingPlatforms) {
      const prevX = mp.x;
      const prevY = mp.y;
      const s = Math.sin(time * mp.speed + mp.phase);
      mp.x = mp.baseX + s * mp.ampX;
      mp.y = mp.baseY + s * mp.ampY;
      mp.dx = mp.x - prevX;
      mp.dy = mp.y - prevY;
    }

    for (const pp of this.phasePlatforms) {
      const period = Math.max(0.5, pp.period);
      const t = (((time + pp.offset) % period) + period) % period;
      const solidEnd = period * 0.62;
      const warnStart = period * 0.42;
      pp.solid = t < solidEnd;
      pp.warning = pp.solid && t >= warnStart;
    }

    for (const hz of this.hazards) {
      const period = Math.max(0.8, hz.period);
      const t = (((time + hz.offset) % period) + period) % period;
      if (t < hz.warnDuration) {
        hz.state = 'warn';
      } else if (t < hz.warnDuration + hz.activeDuration) {
        hz.state = 'active';
      } else {
        hz.state = 'idle';
      }
    }

    for (const cp of this.crumblePlatforms) {
      if (cp.state === 'shaking') {
        cp.timer -= dt;
        if (cp.timer <= 0) {
          cp.state = 'broken';
          cp.timer = 3.0;
        }
      } else if (cp.state === 'broken') {
        cp.timer -= dt;
        if (cp.timer <= 0) {
          cp.state = 'solid';
          cp.timer = 0;
        }
      }
    }

    for (const gate of this.laserGates) {
      const period = Math.max(0.8, gate.period);
      const t = (((time + gate.offset) % period) + period) % period;
      if (t < gate.warnDuration) {
        gate.state = 'warn';
      } else if (t < gate.warnDuration + gate.activeDuration) {
        gate.state = 'active';
      } else {
        gate.state = 'idle';
      }
    }

    for (const pad of this.bouncePads) {
      if (pad.animTimer && pad.animTimer > 0) {
        pad.animTimer = Math.max(0, pad.animTimer - dt);
      }
    }
  }

  public getProgressRatio(players: Array<{ x: number; y: number; downed: boolean }>): number {
    const alive = players.filter((p) => !p.downed);
    const group = alive.length > 0 ? alive : players;
    if (group.length === 0) return 0;
    if (this.layout === 'climb_elevator') {
      const minY = group.reduce((m, p) => Math.min(m, p.y), this.floorY);
      return Math.max(0, Math.min(1, (this.spawnY - minY) / Math.max(1, this.spawnY - this.bossGateY)));
    }
    if (this.layout === 'descent') {
      const maxY = group.reduce((m, p) => Math.max(m, p.y), this.spawnY);
      return Math.max(0, Math.min(1, (maxY - this.spawnY) / Math.max(1, this.bossGateY - this.spawnY)));
    }
    const maxX = group.reduce((m, p) => Math.max(m, p.x), 0);
    return Math.max(0, Math.min(1, maxX / Math.max(1, this.bossGateX)));
  }

  public findSafeRespawn(x: number, y?: number): { x: number; y: number } {
    if (this.layout !== 'horizontal') {
      const curY = y ?? this.spawnY;
      // Pick closest static platform at or above current position
      let best: { x: number; y: number; dist: number } | null = null;
      for (const plat of this.platforms) {
        if (plat.y < 120 || plat.w < 100) continue;
        const px = Math.max(plat.x + 36, Math.min(plat.x + plat.w - 36, x));
        const d = Math.abs(plat.y - curY) + Math.abs(px - x) * 0.25;
        if (!best || d < best.dist) {
          best = { x: px, y: plat.y, dist: d };
        }
      }
      return best ? { x: best.x, y: best.y } : { x: this.spawnX, y: this.spawnY };
    }
    for (const pit of this.pits) {
      if (x >= pit.x - 20 && x <= pit.x + pit.w + 20) {
        return { x: pit.respawnX, y: pit.respawnY };
      }
    }
    return { x: Math.max(80, Math.min(this.width - 80, x)), y: this.floorY };
  }

  private addBossArena(): void {
    const f = this.floorY;
    const h = this.height - f;
    this.platforms.push(
      { x: 5600, y: f, w: 800, h, kind: 'arena' },
      // Strict reachability: ground->76px, 76->146px (step 70px <= 75px)
      { x: 5710, y: f - 76, w: 155, h: 16, kind: 'elevated', oneWay: true },
      { x: 5925, y: f - 146, w: 150, h: 16, kind: 'bridge', oneWay: true },
      { x: 6135, y: f - 76, w: 155, h: 16, kind: 'elevated', oneWay: true },
    );
  }

  private addMoving(
    id: string,
    baseX: number,
    baseY: number,
    w: number,
    ampX: number,
    ampY: number,
    speed: number,
    phase = 0,
  ): void {
    this.movingPlatforms.push({
      id,
      x: baseX,
      y: baseY,
      w,
      h: 16,
      baseX,
      baseY,
      ampX,
      ampY,
      speed,
      phase,
      dx: 0,
      dy: 0,
    });
  }

  private addPhase(
    id: string,
    x: number,
    y: number,
    w: number,
    period: number,
    offset: number,
  ): void {
    this.phasePlatforms.push({
      id,
      x,
      y,
      w,
      h: 16,
      period,
      offset,
      solid: true,
      warning: false,
    });
  }

  private addHazard(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    kind: HazardPulse['kind'],
    period: number,
    offset: number,
    warnDuration: number,
    activeDuration: number,
    damage: number,
  ): void {
    this.hazards.push({
      id,
      x,
      y,
      w,
      h,
      kind,
      period,
      offset,
      warnDuration,
      activeDuration,
      state: 'idle',
      damage,
    });
  }

  private addConveyor(x: number, y: number, w: number, speedX: number, h = 14): void {
    this.conveyors.push({ x, y, w, h, speedX });
  }

  private addBouncePad(x: number, y: number, w = 52, launchVy = -790): void {
    this.bouncePads.push({ x, y, w, launchVy, animTimer: 0 });
  }

  private addCrumble(id: string, x: number, y: number, w: number, h = 16): void {
    this.crumblePlatforms.push({ id, x, y, w, h, state: 'solid', timer: 0 });
  }

  private addLaserGate(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    period: number,
    offset: number,
    warnDuration: number,
    activeDuration: number,
    damage = 14,
  ): void {
    this.laserGates.push({
      id,
      x,
      y,
      w,
      h,
      period,
      offset,
      warnDuration,
      activeDuration,
      state: 'idle',
      damage,
    });
  }

  /** Helper: build standard 6-section ground segments with 5 pit gaps totaling 0..5600 */
  private addSixSectionGround(
    pits: Array<{ x: number; w: number }>,
  ): void {
    const f = this.floorY;
    const h = this.height - f;
    let cursor = 0;
    for (const pit of pits) {
      if (pit.x > cursor) {
        this.platforms.push({ x: cursor, y: f, w: pit.x - cursor, h, kind: 'ground' });
      }
      this.pits.push({ x: pit.x, w: pit.w, respawnX: Math.max(80, pit.x - 65), respawnY: f });
      cursor = pit.x + pit.w;
    }
    if (cursor < 5600) {
      this.platforms.push({ x: cursor, y: f, w: 5600 - cursor, h, kind: 'ground' });
    }
  }

  // =========================================================================
  // 0. INTRO — ネオアルカディア高速道 (Tutorial Highway, 6400px)
  // Wide lanes, gentle boost pads, bounce pad intro, conveyor & laser taste.
  // =========================================================================
  private buildIntro(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 960, w: 140 },
      { x: 1880, w: 170 },
      { x: 2820, w: 170 },
      { x: 3760, w: 180 },
      { x: 4680, w: 170 },
    ]);
    this.platforms.push(
      // Section 1
      { x: 260, y: f - 72, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 520, y: f - 142, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 780, y: f - 74, w: 160, h: 16, kind: 'elevated', oneWay: true },
      // Pit 1 bridge
      { x: 940, y: f - 74, w: 180, h: 16, kind: 'bridge', oneWay: true },
      // Section 2
      { x: 1220, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 1460, y: f - 144, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 1720, y: f - 74, w: 140, h: 16, kind: 'elevated', oneWay: true },
      // Section 3
      { x: 2180, y: f - 74, w: 210, h: 16, kind: 'elevated', oneWay: true },
      { x: 2450, y: f - 144, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 2790, y: f - 74, w: 220, h: 16, kind: 'bridge', oneWay: true },
      // Section 4
      { x: 3120, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 3360, y: f - 146, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 3740, y: f - 76, w: 220, h: 16, kind: 'bridge', oneWay: true },
      // Section 5
      { x: 4060, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 4310, y: f - 146, w: 240, h: 16, kind: 'bridge', oneWay: true },
      // Section 6
      { x: 4960, y: f - 76, w: 200, h: 16, kind: 'elevated', oneWay: true },
      { x: 5220, y: f - 144, w: 220, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addConveyor(1320, f, 260, 140);
    this.addConveyor(4120, f, 280, -120);
    this.addBouncePad(1130, f, 54, -770);
    this.addBouncePad(3040, f, 54, -790);
    this.addBouncePad(4890, f, 54, -770);
    this.addCrumble('intro-c1', 1890, f - 74, 150);
    this.addCrumble('intro-c2', 4690, f - 74, 150);
    this.addLaserGate('intro-l1', 3500, f - 210, 18, 210, 4.0, 0.0, 1.0, 1.1, 10);
    this.addLaserGate('intro-l2', 5140, f - 210, 18, 210, 4.2, 1.2, 1.0, 1.1, 10);
    this.boostPads.push(
      { x: 1620, y: f, w: 96, dir: 1, launchVx: 520, launchVy: -110 },
      { x: 2580, y: f, w: 96, dir: 1, launchVx: 540, launchVy: -110 },
      { x: 4460, y: f, w: 96, dir: 1, launchVx: 540, launchVy: -110 },
    );
  }

  // =========================================================================
  // 1. MAGMA — 紅蓮溶鉱炉 (Lava Foundry, 6400px)
  // Smelter conveyors, crumble catwalks, lava pillars, laser safety gates.
  // =========================================================================
  private buildMagma(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 840, w: 170 },
      { x: 1760, w: 190 },
      { x: 2700, w: 180 },
      { x: 3680, w: 200 },
      { x: 4640, w: 190 },
    ]);
    this.platforms.push(
      { x: 240, y: f - 74, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 460, y: f - 146, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 1100, y: f - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 1320, y: f - 148, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 2040, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 2270, y: f - 148, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 2990, y: f - 74, w: 210, h: 16, kind: 'elevated', oneWay: true },
      { x: 3250, y: f - 146, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 3980, y: f - 76, w: 200, h: 16, kind: 'elevated', oneWay: true },
      { x: 4230, y: f - 148, w: 250, h: 16, kind: 'bridge', oneWay: true },
      { x: 4930, y: f - 76, w: 210, h: 16, kind: 'elevated', oneWay: true },
      { x: 5190, y: f - 146, w: 230, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addConveyor(420, f, 290, 165);
    this.addConveyor(2160, f, 320, -170);
    this.addConveyor(4020, f, 340, 180);
    this.addCrumble('magma-c1', 855, f - 76, 140);
    this.addCrumble('magma-c2', 1775, f - 76, 160);
    this.addCrumble('magma-c3', 2715, f - 78, 150);
    this.addCrumble('magma-c4', 3700, f - 76, 160);
    this.addCrumble('magma-c5', 4655, f - 76, 160);
    this.addBouncePad(1035, f, 52, -790);
    this.addBouncePad(2915, f, 52, -800);
    this.addBouncePad(4865, f, 52, -790);
    this.addHazard('magma-h1', 540, f - 190, 56, 190, 'lava', 3.8, 0.0, 0.9, 1.0, 14);
    this.addHazard('magma-h2', 900, f - 210, 52, 210, 'lava', 4.0, 1.1, 0.9, 1.1, 16);
    this.addHazard('magma-h3', 1430, f - 190, 56, 190, 'lava', 3.6, 0.5, 0.85, 1.0, 14);
    this.addHazard('magma-h4', 1830, f - 210, 52, 210, 'lava', 4.2, 2.0, 0.9, 1.1, 16);
    this.addHazard('magma-h5', 2380, f - 190, 56, 190, 'lava', 3.8, 1.3, 0.9, 1.0, 14);
    this.addHazard('magma-h6', 3320, f - 190, 56, 190, 'lava', 3.6, 0.8, 0.85, 0.95, 14);
    this.addHazard('magma-h7', 4320, f - 190, 56, 190, 'lava', 3.8, 1.6, 0.9, 1.0, 14);
    this.addHazard('magma-h8', 5140, f - 200, 56, 200, 'lava', 3.6, 0.4, 0.85, 1.0, 15);
    this.addLaserGate('magma-l1', 3160, f - 220, 20, 220, 3.8, 0.5, 0.95, 1.1, 14);
    this.addLaserGate('magma-l2', 4520, f - 220, 20, 220, 3.6, 1.4, 0.95, 1.1, 14);
  }

  // =========================================================================
  // 2. CRYO — 氷結データ保管庫 (Frozen Vault, 6400px)
  // Low-friction ice shelves, high bounce pads, crumbling icicle decks.
  // =========================================================================
  private buildCryo(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 1020, w: 160 },
      { x: 1920, w: 170 },
      { x: 2860, w: 160 },
      { x: 3820, w: 170 },
      { x: 4720, w: 170 },
    ]);
    this.platforms.push(
      { x: 220, y: f - 72, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: 560, y: f - 140, w: 300, h: 16, kind: 'bridge', oneWay: true },
      { x: 1290, y: f - 74, w: 260, h: 16, kind: 'elevated', oneWay: true },
      { x: 1600, y: f - 142, w: 250, h: 16, kind: 'bridge', oneWay: true },
      { x: 2190, y: f - 74, w: 290, h: 16, kind: 'elevated', oneWay: true },
      { x: 2530, y: f - 142, w: 270, h: 16, kind: 'bridge', oneWay: true },
      { x: 3120, y: f - 74, w: 260, h: 16, kind: 'elevated', oneWay: true },
      { x: 3420, y: f - 144, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 4090, y: f - 74, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: 4410, y: f - 142, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 4990, y: f - 74, w: 260, h: 16, kind: 'elevated', oneWay: true },
      { x: 5280, y: f - 144, w: 220, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addCrumble('cryo-c1', 1030, f - 72, 145);
    this.addCrumble('cryo-c2', 1935, f - 72, 145);
    this.addCrumble('cryo-c3', 2870, f - 72, 145);
    this.addCrumble('cryo-c4', 3830, f - 72, 145);
    this.addCrumble('cryo-c5', 4735, f - 72, 145);
    this.addBouncePad(760, f, 54, -810);
    this.addBouncePad(2120, f, 54, -820);
    this.addBouncePad(3700, f, 54, -800);
    this.addBouncePad(4920, f, 54, -810);
    this.addConveyor(1410, f, 280, 150);
    this.addConveyor(3240, f, 300, -140);
    this.boostPads.push(
      { x: 650, y: f, w: 92, dir: 1, launchVx: 510, launchVy: -90 },
      { x: 2440, y: f, w: 92, dir: 1, launchVx: 520, launchVy: -90 },
      { x: 4220, y: f, w: 92, dir: 1, launchVx: 520, launchVy: -90 },
    );
  }

  // =========================================================================
  // 3. VOLT — 雷雲送電タワー (Thunder Spire, 6400px)
  // Lightning poles, high-voltage laser gates, rapid boost pads & bounce pads.
  // =========================================================================
  private buildVolt(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 900, w: 160 },
      { x: 1800, w: 170 },
      { x: 2740, w: 170 },
      { x: 3700, w: 180 },
      { x: 4620, w: 170 },
    ]);
    this.platforms.push(
      { x: 240, y: f - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 480, y: f - 148, w: 200, h: 16, kind: 'bridge', oneWay: true },
      { x: 910, y: f - 74, w: 145, h: 16, kind: 'bridge', oneWay: true },
      { x: 1180, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 1420, y: f - 148, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 1810, y: f - 74, w: 155, h: 16, kind: 'bridge', oneWay: true },
      { x: 2090, y: f - 76, w: 200, h: 16, kind: 'elevated', oneWay: true },
      { x: 2340, y: f - 148, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 2750, y: f - 74, w: 155, h: 16, kind: 'bridge', oneWay: true },
      { x: 3040, y: f - 76, w: 200, h: 16, kind: 'elevated', oneWay: true },
      { x: 3290, y: f - 148, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 3710, y: f - 74, w: 160, h: 16, kind: 'bridge', oneWay: true },
      { x: 4000, y: f - 76, w: 200, h: 16, kind: 'elevated', oneWay: true },
      { x: 4260, y: f - 148, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 4630, y: f - 74, w: 155, h: 16, kind: 'bridge', oneWay: true },
      { x: 4920, y: f - 76, w: 200, h: 16, kind: 'elevated', oneWay: true },
      { x: 5180, y: f - 148, w: 210, h: 16, kind: 'bridge', oneWay: true },
    );
    this.boostPads.push(
      { x: 750, y: f, w: 96, dir: 1, launchVx: 600, launchVy: -220 },
      { x: 1650, y: f, w: 96, dir: 1, launchVx: 600, launchVy: -220 },
      { x: 2590, y: f, w: 96, dir: 1, launchVx: 600, launchVy: -220 },
      { x: 3540, y: f, w: 96, dir: 1, launchVx: 600, launchVy: -220 },
      { x: 4480, y: f, w: 96, dir: 1, launchVx: 600, launchVy: -220 },
    );
    this.addBouncePad(1100, f, 50, -790);
    this.addBouncePad(2960, f, 50, -800);
    this.addBouncePad(4840, f, 50, -790);
    this.addHazard('volt-h1', 420, f - 290, 40, 290, 'lightning', 3.4, 0.0, 0.85, 0.65, 13);
    this.addHazard('volt-h2', 1320, f - 290, 40, 290, 'lightning', 3.2, 0.9, 0.85, 0.65, 13);
    this.addHazard('volt-h3', 2240, f - 290, 40, 290, 'lightning', 3.4, 0.4, 0.85, 0.65, 13);
    this.addHazard('volt-h4', 3180, f - 290, 40, 290, 'lightning', 3.2, 1.5, 0.85, 0.65, 13);
    this.addHazard('volt-h5', 4150, f - 290, 40, 290, 'lightning', 3.5, 2.2, 0.85, 0.65, 13);
    this.addHazard('volt-h6', 5100, f - 290, 40, 290, 'lightning', 3.3, 1.1, 0.85, 0.65, 14);
    this.addLaserGate('volt-l1', 1560, f - 220, 18, 220, 3.2, 0.2, 0.85, 0.85, 13);
    this.addLaserGate('volt-l2', 2480, f - 220, 18, 220, 3.0, 1.0, 0.8, 0.85, 13);
    this.addLaserGate('volt-l3', 3440, f - 220, 18, 220, 3.4, 1.6, 0.85, 0.85, 14);
    this.addLaserGate('volt-l4', 4400, f - 220, 18, 220, 3.2, 0.7, 0.8, 0.9, 14);
  }

  // =========================================================================
  // 4. VENOM — バイオリアクター廃区 (Bio-Reactor, 6400px)
  // Acid geysers, crumbling duct catwalks, sludge conveyors.
  // =========================================================================
  private buildVenom(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 1080, w: 160 },
      { x: 2020, w: 170 },
      { x: 2940, w: 170 },
      { x: 3880, w: 170 },
      { x: 4780, w: 170 },
    ]);
    this.platforms.push(
      { x: 220, y: f - 74, w: 160, h: 16, kind: 'elevated', oneWay: true },
      { x: 420, y: f - 146, w: 340, h: 16, kind: 'bridge', oneWay: true },
      { x: 820, y: f - 74, w: 210, h: 16, kind: 'elevated', oneWay: true },
      { x: 1360, y: f - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 1580, y: f - 148, w: 320, h: 16, kind: 'bridge', oneWay: true },
      { x: 2300, y: f - 74, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 2520, y: f - 146, w: 290, h: 16, kind: 'bridge', oneWay: true },
      { x: 3220, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 3450, y: f - 146, w: 300, h: 16, kind: 'bridge', oneWay: true },
      { x: 4160, y: f - 74, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 4390, y: f - 146, w: 280, h: 16, kind: 'bridge', oneWay: true },
      { x: 5060, y: f - 74, w: 200, h: 16, kind: 'elevated', oneWay: true },
      { x: 5290, y: f - 144, w: 210, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addCrumble('venom-c1', 1095, f - 76, 135);
    this.addCrumble('venom-c2', 2035, f - 76, 145);
    this.addCrumble('venom-c3', 2955, f - 76, 145);
    this.addCrumble('venom-c4', 3895, f - 76, 145);
    this.addCrumble('venom-c5', 4795, f - 76, 145);
    this.addConveyor(490, f, 300, 145);
    this.addConveyor(2420, f, 310, -145);
    this.addConveyor(4240, f, 320, 155);
    this.addHazard('venom-h1', 490, f - 135, 62, 135, 'acid', 3.6, 0.0, 0.85, 1.15, 12);
    this.addHazard('venom-h2', 690, f - 135, 62, 135, 'acid', 3.6, 1.2, 0.85, 1.15, 12);
    this.addHazard('venom-h3', 1480, f - 135, 62, 135, 'acid', 3.8, 0.6, 0.85, 1.15, 12);
    this.addHazard('venom-h4', 1730, f - 135, 62, 135, 'acid', 3.8, 1.9, 0.85, 1.15, 12);
    this.addHazard('venom-h5', 2430, f - 135, 62, 135, 'acid', 3.5, 0.3, 0.85, 1.1, 12);
    this.addHazard('venom-h6', 3380, f - 135, 62, 135, 'acid', 3.8, 0.9, 0.85, 1.1, 12);
    this.addHazard('venom-h7', 4350, f - 135, 62, 135, 'acid', 3.5, 1.5, 0.85, 1.1, 13);
    this.addHazard('venom-h8', 5180, f - 135, 62, 135, 'acid', 3.7, 0.5, 0.85, 1.1, 13);
    this.addBouncePad(1280, f, 50, -780);
    this.addBouncePad(3140, f, 50, -790);
    this.addBouncePad(4990, f, 50, -780);
  }

  // =========================================================================
  // 5. GRAVITY — 軌道重力エレベーター (Ascending Elevator Tower, 1600x2800)
  // Climb from y=2700 up to the summit boss arena at y=500!
  // =========================================================================
  private buildGravity(): void {
    this.width = 1600;
    this.height = 2800;
    this.floorY = 2700;
    this.spawnX = 280;
    this.spawnY = 2700;
    this.bossGateX = 0;
    this.bossGateY = 580;
    this.bossArenaStartX = 0;
    this.bossArenaMinY = 0;
    this.bossArenaMaxY = 620;
    this.bossFloorY = 500;

    // Base landing deck
    this.platforms.push({ x: 0, y: 2700, w: 1600, h: 100, kind: 'ground' });

    // Alternating tower floors climbing bottom (2700) -> summit (500)
    const tiers: Array<{ y: number; side: 'L' | 'R' | 'C' }> = [
      { y: 2480, side: 'R' },
      { y: 2260, side: 'L' },
      { y: 2040, side: 'R' },
      { y: 1820, side: 'L' },
      { y: 1600, side: 'C' }, // Mid-boss battle deck!
      { y: 1380, side: 'R' },
      { y: 1160, side: 'L' },
      { y: 940, side: 'R' },
      { y: 720, side: 'L' },
    ];
    for (const t of tiers) {
      if (t.side === 'C') {
        this.platforms.push(
          { x: 240, y: t.y, w: 1120, h: 22, kind: 'bridge', oneWay: true },
          { x: 400, y: t.y - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
          { x: 1020, y: t.y - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
        );
      } else if (t.side === 'R') {
        this.platforms.push(
          { x: 640, y: t.y, w: 860, h: 20, kind: 'elevated', oneWay: true },
          { x: 340, y: t.y + 110, w: 240, h: 16, kind: 'bridge', oneWay: true },
        );
      } else {
        this.platforms.push(
          { x: 100, y: t.y, w: 860, h: 20, kind: 'elevated', oneWay: true },
          { x: 1020, y: t.y + 110, w: 240, h: 16, kind: 'bridge', oneWay: true },
        );
      }
    }

    // 4 large staggered vertical elevator platforms!
    this.addMoving('grav-elev-1', 260, 2320, 260, 0, 260, 0.85, 0.0);
    this.addMoving('grav-elev-2', 1120, 1900, 260, 0, 280, 0.9, 1.3);
    this.addMoving('grav-elev-3', 260, 1260, 260, 0, 260, 0.88, 0.7);
    this.addMoving('grav-elev-4', 1100, 820, 260, 0, 260, 0.92, 2.0);

    // Low-gravity updraft columns + bounce pads for fast vertical flow
    this.updrafts.push(
      { x: 1180, y: 2220, w: 160, h: 480, liftAccel: 380, kind: 'gravity' },
      { x: 180, y: 1580, w: 160, h: 520, liftAccel: 380, kind: 'gravity' },
      { x: 1180, y: 740, w: 160, h: 520, liftAccel: 380, kind: 'gravity' },
    );
    this.addBouncePad(920, 2700, 62, -780);
    this.addBouncePad(460, 2260, 62, -760);
    this.addBouncePad(1080, 2040, 62, -760);
    this.addBouncePad(780, 1600, 62, -780);
    this.addBouncePad(1120, 1380, 62, -760);
    this.addBouncePad(420, 1160, 62, -760);
    this.addBouncePad(1080, 940, 62, -760);
    this.addBouncePad(720, 720, 62, -760);

    this.addLaserGate('grav-l1', 640, 2260, 18, 220, 4.0, 0.6, 1.0, 0.9, 12);
    this.addLaserGate('grav-l2', 880, 1160, 18, 220, 3.8, 1.5, 1.0, 0.9, 12);

    // Summit Boss Arena (y = 500, x = 0..1600)
    this.platforms.push(
      { x: 0, y: 500, w: 1600, h: 28, kind: 'arena' },
      { x: 260, y: 424, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 710, y: 354, w: 180, h: 16, kind: 'bridge', oneWay: true },
      { x: 1160, y: 424, w: 180, h: 16, kind: 'elevated', oneWay: true },
    );
  }

  // =========================================================================
  // 6. SOLAR — 灼熱ソーラーアレイ (Solar Array, 6400px)
  // Thermal updrafts, solar beam pulses, high bounce skyways & laser arrays.
  // =========================================================================
  private buildSolar(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 880, w: 170 },
      { x: 1840, w: 170 },
      { x: 2780, w: 180 },
      { x: 3740, w: 170 },
      { x: 4680, w: 180 },
    ]);
    this.platforms.push(
      { x: 240, y: f - 72, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 460, y: f - 144, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 860, y: f - 76, w: 210, h: 16, kind: 'bridge', oneWay: true },
      { x: 1180, y: f - 74, w: 185, h: 16, kind: 'elevated', oneWay: true },
      { x: 1420, y: f - 146, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 1820, y: f - 76, w: 210, h: 16, kind: 'bridge', oneWay: true },
      { x: 2130, y: f - 74, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 2380, y: f - 146, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 2760, y: f - 76, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 3080, y: f - 74, w: 195, h: 16, kind: 'elevated', oneWay: true },
      { x: 3320, y: f - 146, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 3720, y: f - 76, w: 210, h: 16, kind: 'bridge', oneWay: true },
      { x: 4040, y: f - 74, w: 195, h: 16, kind: 'elevated', oneWay: true },
      { x: 4290, y: f - 146, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 4660, y: f - 76, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 4980, y: f - 74, w: 195, h: 16, kind: 'elevated', oneWay: true },
      { x: 5220, y: f - 144, w: 220, h: 16, kind: 'bridge', oneWay: true },
    );
    this.updrafts.push(
      { x: 320, y: f - 240, w: 110, h: 240, liftAccel: 520, kind: 'thermal' },
      { x: 910, y: f - 260, w: 110, h: 280, liftAccel: 560, kind: 'thermal' },
      { x: 1870, y: f - 260, w: 110, h: 280, liftAccel: 560, kind: 'thermal' },
      { x: 2810, y: f - 260, w: 110, h: 280, liftAccel: 560, kind: 'thermal' },
      { x: 3770, y: f - 260, w: 110, h: 280, liftAccel: 560, kind: 'thermal' },
      { x: 4710, y: f - 260, w: 110, h: 280, liftAccel: 560, kind: 'thermal' },
    );
    this.addHazard('solar-h1', 640, f - 260, 48, 260, 'solar', 4.0, 0.0, 1.0, 1.0, 14);
    this.addHazard('solar-h2', 1360, f - 260, 48, 260, 'solar', 3.8, 1.1, 1.0, 0.95, 14);
    this.addHazard('solar-h3', 2280, f - 260, 48, 260, 'solar', 4.2, 2.0, 1.0, 1.0, 14);
    this.addHazard('solar-h4', 3220, f - 260, 48, 260, 'solar', 3.9, 0.6, 1.0, 0.95, 14);
    this.addHazard('solar-h5', 4180, f - 260, 48, 260, 'solar', 4.0, 1.8, 1.0, 1.0, 14);
    this.addHazard('solar-h6', 5140, f - 260, 48, 260, 'solar', 3.8, 2.4, 1.0, 0.95, 14);
    this.addLaserGate('solar-l1', 1620, f - 210, 18, 210, 3.8, 0.4, 0.95, 1.0, 14);
    this.addLaserGate('solar-l2', 3500, f - 210, 18, 210, 3.6, 1.3, 0.95, 1.0, 14);
    this.addBouncePad(1110, f, 50, -800);
    this.addBouncePad(3960, f, 50, -800);
  }

  // =========================================================================
  // 7. HYDRO — 深海冷却プラント (Descending Abyssal Shaft, 1600x2800)
  // Descend from upper entry deck (y=280) down to abyssal boss trench (y=2700)!
  // =========================================================================
  private buildHydro(): void {
    this.width = 1600;
    this.height = 2800;
    this.floorY = 2700;
    this.spawnX = 280;
    this.spawnY = 280;
    this.bossGateX = 0;
    this.bossGateY = 2280;
    this.bossArenaStartX = 0;
    this.bossArenaMinY = 2160;
    this.bossArenaMaxY = 2800;
    this.bossFloorY = 2700;

    // Upper entry deck (y = 280) with wide drop shaft on the right
    this.platforms.push({ x: 0, y: 280, w: 1180, h: 24, kind: 'ground' });

    // Alternating left/right descent decks with wide 340-420px drop openings
    const layers: Array<{ y: number; leftW: number; rightX: number; crumble?: boolean }> = [
      { y: 540, leftW: 400, rightX: 780 },
      { y: 800, leftW: 860, rightX: 1240, crumble: true },
      { y: 1060, leftW: 380, rightX: 760 },
      { y: 1320, leftW: 880, rightX: 1260 },
      { y: 1580, leftW: 0, rightX: 0 }, // Mid-boss cavern floor
      { y: 1860, leftW: 420, rightX: 800, crumble: true },
      { y: 2120, leftW: 880, rightX: 1240 },
    ];
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      if (L.y === 1580) {
        this.platforms.push(
          { x: 180, y: 1580, w: 1080, h: 22, kind: 'bridge', oneWay: true },
          { x: 340, y: 1504, w: 180, h: 16, kind: 'elevated', oneWay: true },
          { x: 960, y: 1504, w: 180, h: 16, kind: 'elevated', oneWay: true },
        );
        continue;
      }
      if (L.leftW > 0) {
        this.platforms.push({ x: 0, y: L.y, w: L.leftW, h: 20, kind: 'elevated', oneWay: true });
      }
      if (L.rightX < 1600) {
        this.platforms.push({ x: L.rightX, y: L.y, w: 1600 - L.rightX, h: 20, kind: 'elevated', oneWay: true });
      }
      if (L.crumble) {
        this.addCrumble(`hydro-c-${i}`, L.leftW + 70, L.y, Math.max(120, L.rightX - L.leftW - 140));
      }
    }

    // Backflow conveyors & upward water currents softening descent
    this.addConveyor(440, 280, 320, 150);
    this.addConveyor(900, 1060, 320, -145);
    this.addConveyor(240, 1320, 320, 145);
    this.updrafts.push(
      { x: 1220, y: 280, w: 300, h: 260, liftAccel: 320, kind: 'current' },
      { x: 430, y: 1060, w: 300, h: 260, liftAccel: 320, kind: 'current' },
      { x: 450, y: 1860, w: 320, h: 280, liftAccel: 340, kind: 'current' },
    );
    this.addMoving('hydro-barge-1', 590, 670, 180, 120, 0, 1.15, 0);
    this.addMoving('hydro-barge-2', 590, 1990, 180, 120, 0, 1.25, 1.4);
    this.addBouncePad(960, 540, 56, -720);
    this.addBouncePad(520, 1320, 56, -720);
    this.addBouncePad(740, 1580, 56, -740);

    // Abyssal Boss Trench (y = 2700, x = 0..1600)
    this.platforms.push(
      { x: 0, y: 2700, w: 1600, h: 100, kind: 'arena' },
      { x: 260, y: 2624, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 710, y: 2554, w: 180, h: 16, kind: 'bridge', oneWay: true },
      { x: 1160, y: 2624, w: 180, h: 16, kind: 'elevated', oneWay: true },
    );
  }

  // =========================================================================
  // 8. PHANTOM — 仮想電脳グリッド (Cyberspace Grid, 6400px)
  // Blinking phase holo-decks, laser gates, dash boost pads & crumble nodes.
  // =========================================================================
  private buildPhantom(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 880, w: 170 },
      { x: 1800, w: 170 },
      { x: 2740, w: 170 },
      { x: 3680, w: 180 },
      { x: 4620, w: 170 },
    ]);
    this.platforms.push(
      { x: 240, y: f - 74, w: 170, h: 16, kind: 'elevated', oneWay: true },
      { x: 700, y: f - 74, w: 140, h: 16, kind: 'elevated', oneWay: true },
      { x: 1180, y: f - 74, w: 175, h: 16, kind: 'elevated', oneWay: true },
      { x: 1610, y: f - 74, w: 130, h: 16, kind: 'elevated', oneWay: true },
      { x: 2100, y: f - 74, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 2540, y: f - 74, w: 135, h: 16, kind: 'elevated', oneWay: true },
      { x: 3040, y: f - 74, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 3480, y: f - 74, w: 140, h: 16, kind: 'elevated', oneWay: true },
      { x: 4000, y: f - 74, w: 185, h: 16, kind: 'elevated', oneWay: true },
      { x: 4440, y: f - 74, w: 140, h: 16, kind: 'elevated', oneWay: true },
      { x: 4940, y: f - 74, w: 185, h: 16, kind: 'elevated', oneWay: true },
      { x: 5220, y: f - 144, w: 220, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addPhase('ph-1', 450, f - 142, 200, 3.6, 0.0);
    this.addPhase('ph-2', 885, f - 74, 160, 3.2, 0.0);
    this.addPhase('ph-3', 1390, f - 144, 200, 3.6, 1.4);
    this.addPhase('ph-4', 1805, f - 74, 160, 3.2, 1.1);
    this.addPhase('ph-5', 2310, f - 144, 200, 3.6, 2.2);
    this.addPhase('ph-6', 2745, f - 74, 160, 3.2, 1.9);
    this.addPhase('ph-7', 3250, f - 144, 200, 3.6, 0.8);
    this.addPhase('ph-8', 3690, f - 74, 160, 3.2, 1.6);
    this.addPhase('ph-9', 4210, f - 144, 200, 3.6, 2.4);
    this.addPhase('ph-10', 4625, f - 74, 160, 3.2, 0.5);
    this.addLaserGate('ph-l1', 1500, f - 210, 18, 210, 3.2, 0.0, 0.85, 0.9, 13);
    this.addLaserGate('ph-l2', 2430, f - 210, 18, 210, 3.0, 1.1, 0.85, 0.9, 13);
    this.addLaserGate('ph-l3', 3370, f - 210, 18, 210, 3.2, 2.0, 0.85, 0.9, 14);
    this.addLaserGate('ph-l4', 4320, f - 210, 18, 210, 3.0, 0.6, 0.85, 0.9, 14);
    this.addLaserGate('ph-l5', 5140, f - 210, 18, 210, 3.2, 1.5, 0.85, 0.9, 14);
    this.boostPads.push(
      { x: 560, y: f, w: 96, dir: 1, launchVx: 560, launchVy: -120 },
      { x: 1480, y: f, w: 96, dir: 1, launchVx: 560, launchVy: -120 },
      { x: 2420, y: f, w: 96, dir: 1, launchVx: 560, launchVy: -120 },
      { x: 3360, y: f, w: 96, dir: 1, launchVx: 560, launchVy: -120 },
      { x: 4300, y: f, w: 96, dir: 1, launchVx: 560, launchVy: -120 },
    );
  }

  // =========================================================================
  // 9. FINAL — 真・中枢要塞オメガ (OMEGA CITADEL, 6400px)
  // Grand finale combining every single gimmick across 6 escalating sections!
  // =========================================================================
  private buildFinal(): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 940, w: 180 },
      { x: 1860, w: 180 },
      { x: 2800, w: 180 },
      { x: 3760, w: 190 },
      { x: 4700, w: 180 },
    ]);
    this.platforms.push(
      { x: 250, y: f - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 480, y: f - 148, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 1220, y: f - 76, w: 185, h: 16, kind: 'elevated', oneWay: true },
      { x: 1460, y: f - 148, w: 220, h: 16, kind: 'bridge', oneWay: true },
      { x: 2150, y: f - 76, w: 185, h: 16, kind: 'elevated', oneWay: true },
      { x: 2390, y: f - 148, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 3100, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 3340, y: f - 148, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 4060, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 4310, y: f - 148, w: 230, h: 16, kind: 'bridge', oneWay: true },
      { x: 5000, y: f - 76, w: 190, h: 16, kind: 'elevated', oneWay: true },
      { x: 5240, y: f - 146, w: 220, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addMoving('fin-m1', 970, f - 76, 115, 0, 52, 1.5, 0.0);
    this.addMoving('fin-m2', 2830, f - 82, 115, 42, 0, 1.6, 1.2);
    this.addPhase('fin-p1', 1870, f - 76, 160, 3.4, 0.6);
    this.addPhase('fin-p2', 3775, f - 76, 160, 3.2, 1.5);
    this.addCrumble('fin-c1', 4715, f - 76, 150);
    this.addConveyor(1300, f, 280, 175);
    this.addConveyor(4140, f, 300, -175);
    this.addBouncePad(760, f, 54, -810);
    this.addBouncePad(2640, f, 54, -820);
    this.addBouncePad(4910, f, 54, -800);
    this.updrafts.push(
      { x: 3765, y: f - 260, w: 170, h: 270, liftAccel: 420, kind: 'gravity' },
    );
    this.boostPads.push(
      { x: 610, y: f, w: 96, dir: 1, launchVx: 580, launchVy: -160 },
      { x: 1620, y: f, w: 96, dir: 1, launchVx: 580, launchVy: -160 },
      { x: 2520, y: f, w: 96, dir: 1, launchVx: 580, launchVy: -160 },
      { x: 3500, y: f, w: 96, dir: 1, launchVx: 580, launchVy: -160 },
    );
    this.addHazard('fin-h1', 420, f - 240, 48, 240, 'lava', 3.8, 0.0, 0.9, 0.9, 14);
    this.addHazard('fin-h2', 1380, f - 290, 42, 290, 'lightning', 3.4, 1.0, 0.85, 0.7, 14);
    this.addHazard('fin-h3', 2300, f - 260, 48, 260, 'solar', 3.6, 1.7, 0.95, 0.9, 15);
    this.addHazard('fin-h4', 3240, f - 290, 42, 290, 'lightning', 3.2, 2.2, 0.85, 0.7, 14);
    this.addHazard('fin-h5', 4200, f - 250, 48, 250, 'lava', 3.6, 0.8, 0.9, 0.9, 15);
    this.addLaserGate('fin-l1', 1560, f - 220, 20, 220, 3.2, 0.3, 0.85, 0.95, 15);
    this.addLaserGate('fin-l2', 3460, f - 220, 20, 220, 3.0, 1.2, 0.85, 0.95, 15);
    this.addLaserGate('fin-l3', 5140, f - 220, 20, 220, 3.0, 0.5, 0.85, 0.95, 16);
  }
}

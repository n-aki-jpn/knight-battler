import { getStageConfig, StageConfig } from './StagesCatalog';
import {
  BOSS_GATE_X,
  BoostPad,
  BouncePad,
  ConveyorBelt,
  CrumblePlatform,
  HazardPulse,
  LaserGate,
  MidBossArenaSpec,
  MovingPlatform,
  PhasePlatform,
  Pit,
  Platform,
  SecretRoomSpec,
  StageId,
  StageLayout,
  StageLike,
  StagePhysics,
  StageZoneMeta,
  UpdraftZone,
  ZoneArchetype,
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
  public secretRoom: SecretRoomSpec | null = null;
  public midBossArena: MidBossArenaSpec | null = null;
  public readonly zones: StageZoneMeta[] = [];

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
    this.secretRoom = null;
    this.midBossArena = null;
    this.zones.length = 0;

    // Taller canvas for multi-story expanded horizontal stages so vertical towers & skyways breathe
    const isExpandedHoriz = config.layout === 'horizontal' && config.id !== 'intro';
    if (isExpandedHoriz) {
      this.height = 880;
      this.floorY = 780;
      this.spawnY = 780;
      this.bossFloorY = 780;
      this.bossArenaMaxY = 880;
    }

    switch (config.id) {
      case 'intro':
        this.buildIntro();
        this.zones.push({
          index: 0,
          code: 'AREA 1/1',
          name: 'HIGHWAY',
          subtitle: 'NEO ARCADIA',
          archetype: 'opening',
          startPos: 0,
          endPos: 5600,
          tintColor: 'rgba(0, 0, 0, 0)',
        });
        break;
      case 'magma':
        this.buildMagma();
        this.buildVariedHorizontalActs('magma', 6, config.layoutSeed);
        this.configureMagmaSecretRoom();
        break;
      case 'cryo':
        this.buildCryo();
        this.buildVariedHorizontalActs('cryo', 6, config.layoutSeed);
        break;
      case 'volt':
        this.buildVolt();
        this.buildVariedHorizontalActs('volt', 6, config.layoutSeed);
        this.configureVoltSecretRoom();
        break;
      case 'venom':
        this.buildVenom();
        this.buildVariedHorizontalActs('venom', 6, config.layoutSeed);
        break;
      case 'gravity':
        this.buildGravity();
        break;
      case 'solar':
        this.buildSolar();
        this.buildVariedHorizontalActs('solar', 6, config.layoutSeed);
        break;
      case 'hydro':
        this.buildHydro();
        break;
      case 'phantom':
        this.buildPhantom();
        this.buildVariedHorizontalActs('phantom', 6, config.layoutSeed);
        this.configurePhantomSecretRoom();
        break;
      case 'final':
        this.buildFinal();
        this.buildVariedHorizontalActs('final', 7, config.layoutSeed);
        break;
      default: {
        if (config.layout === 'climb_elevator') {
          this.buildGravity();
          // Only World 1 'gravity' has the Amplifier secret room
          this.secretRoom = null;
        } else if (config.layout === 'descent') {
          this.buildHydro();
        } else {
          if (config.worldId === 'sky') {
            this.buildSkyBase(config.layoutSeed);
          } else if (config.worldId === 'ocean') {
            this.buildOceanBase(config.layoutSeed);
          } else {
            this.buildSpaceBase(config.layoutSeed);
          }
          const zones = config.isWorldFinal ? 7 : 6;
          this.buildVariedHorizontalActs(config.id, zones, config.layoutSeed);
        }
        break;
      }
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
    const startX = this.bossArenaStartX;
    const f = this.floorY;
    const h = this.height - f;
    this.platforms.push(
      { x: startX, y: f, w: 800, h, kind: 'arena' },
      // Strict reachability: ground->76px, 76->146px (step 70px <= 75px)
      { x: startX + 110, y: f - 76, w: 155, h: 16, kind: 'elevated', oneWay: true },
      { x: startX + 325, y: f - 146, w: 150, h: 16, kind: 'bridge', oneWay: true },
      { x: startX + 535, y: f - 76, w: 155, h: 16, kind: 'elevated', oneWay: true },
    );
  }

  public getZoneAt(x: number, y: number): StageZoneMeta | null {
    if (this.zones.length === 0) return null;
    if (this.layout === 'climb_elevator') {
      for (const z of this.zones) {
        if (y <= z.startPos && y >= z.endPos) return z;
      }
      return y > this.zones[0].startPos ? this.zones[0] : this.zones[this.zones.length - 1];
    }
    if (this.layout === 'descent') {
      for (const z of this.zones) {
        if (y >= z.startPos && y <= z.endPos) return z;
      }
      return y < this.zones[0].startPos ? this.zones[0] : this.zones[this.zones.length - 1];
    }
    for (const z of this.zones) {
      if (x >= z.startPos && x < z.endPos) return z;
    }
    return x < this.zones[0].startPos ? this.zones[0] : this.zones[this.zones.length - 1];
  }

  private getStageHazardKind(stageId: StageId): HazardPulse['kind'] {
    switch (stageId) {
      case 'volt': return 'lightning';
      case 'venom': return 'acid';
      case 'solar': return 'solar';
      default: return 'lava';
    }
  }

  private getStageUpdraftKind(stageId: StageId): UpdraftZone['kind'] {
    switch (stageId) {
      case 'hydro': return 'current';
      case 'gravity':
      case 'phantom': return 'gravity';
      default: return 'thermal';
    }
  }

  private getActSequence(stageId: StageId, zoneCount: number): ZoneArchetype[] {
    const seq: ZoneArchetype[] = ['opening'];
    const sequences: Partial<Record<StageId, ZoneArchetype[]>> = {
      intro: [],
      magma: ['stepped_canyon', 'vertical_spire', 'midboss_colosseum', 'skyway_express', 'final_approach'],
      cryo: ['skyway_express', 'chasm_gondola', 'midboss_colosseum', 'vertical_spire', 'final_approach'],
      volt: ['skyway_express', 'vertical_spire', 'midboss_colosseum', 'chasm_gondola', 'final_approach'],
      venom: ['chasm_gondola', 'stepped_canyon', 'midboss_colosseum', 'vertical_spire', 'final_approach'],
      gravity: [],
      solar: ['skyway_express', 'stepped_canyon', 'midboss_colosseum', 'chasm_gondola', 'final_approach'],
      hydro: [],
      phantom: ['chasm_gondola', 'skyway_express', 'midboss_colosseum', 'stepped_canyon', 'final_approach'],
      final: ['skyway_express', 'vertical_spire', 'midboss_colosseum', 'chasm_gondola', 'stepped_canyon', 'final_approach'],
    };
    const rest = sequences[stageId];
    if (rest) {
      for (let i = 0; i < zoneCount - 1; i++) {
        seq.push(rest[i] ?? (i === zoneCount - 2 ? 'final_approach' : 'stepped_canyon'));
      }
      return seq;
    }
    // Deterministic varied act ordering for Worlds 2–4
    const pool: ZoneArchetype[] = ['skyway_express', 'vertical_spire', 'chasm_gondola', 'stepped_canyon'];
    const seed = getStageConfig(stageId).layoutSeed;
    const midIdx = Math.floor((zoneCount - 1) / 2);
    for (let i = 0; i < zoneCount - 1; i++) {
      if (i === zoneCount - 2) {
        seq.push('final_approach');
      } else if (i === midIdx) {
        seq.push('midboss_colosseum');
      } else {
        seq.push(pool[(seed + i) % pool.length]);
      }
    }
    return seq;
  }

  /** World 2 (Sky Archipelago) opening blueprint: buoyant cloud islands, updrafts & sky boost chains */
  private buildSkyBase(seed: number): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 900, w: 280 },
      { x: 1860, w: 300 },
      { x: 2860, w: 280 },
      { x: 3820, w: 320 },
      { x: 4760, w: 260 },
    ]);
    this.platforms.push(
      { x: 260, y: f - 88, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 600, y: f - 178, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 1220, y: f - 108, w: 290, h: 16, kind: 'elevated', oneWay: true },
      { x: 1560, y: f - 210, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 2220, y: f - 120, w: 300, h: 16, kind: 'elevated', oneWay: true },
      { x: 2560, y: f - 220, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 3200, y: f - 104, w: 290, h: 16, kind: 'elevated', oneWay: true },
      { x: 3520, y: f - 196, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 4200, y: f - 116, w: 320, h: 16, kind: 'bridge', oneWay: true },
      { x: 5080, y: f - 128, w: 320, h: 16, kind: 'bridge', oneWay: true },
    );
    this.updrafts.push(
      { x: 910, y: f - 280, w: 260, h: 300, liftAccel: 560, kind: 'thermal' },
      { x: 1870, y: f - 290, w: 280, h: 310, liftAccel: 560, kind: 'thermal' },
      { x: 2870, y: f - 280, w: 260, h: 300, liftAccel: 560, kind: 'thermal' },
      { x: 3830, y: f - 300, w: 300, h: 320, liftAccel: 580, kind: 'thermal' },
    );
    this.boostPads.push(
      { x: 420, y: f, w: 110, dir: 1, launchVx: 620, launchVy: -190 },
      { x: 2280, y: f, w: 110, dir: 1, launchVx: 640, launchVy: -200 },
      { x: 4320, y: f, w: 110, dir: 1, launchVx: 650, launchVy: -190 },
    );
    this.addBouncePad(780, f, 58, -840);
    this.addBouncePad(2740, f, 58, -840);
    this.addMoving(`sky-base-m1-${seed}`, 4880, f - 90, 170, 90, 40, 1.25, seed * 0.4);
    this.addPhase(`sky-base-p1-${seed}`, 1920, f - 140, 180, 3.6, 0.2);
    if (seed % 2 === 0) {
      this.addHazard(`sky-base-h1-${seed}`, 1420, f - 260, 42, 260, 'lightning', 3.4, 0.2, 0.9, 0.7, 14);
      this.addHazard(`sky-base-h2-${seed}`, 3400, f - 260, 42, 260, 'lightning', 3.3, 1.0, 0.9, 0.7, 14);
    }
  }

  /** World 3 (Deep Ocean Realm) opening blueprint: wide currents, rising bubbles, ruins & vents */
  private buildOceanBase(seed: number): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 1020, w: 240 },
      { x: 2040, w: 260 },
      { x: 3060, w: 240 },
      { x: 4060, w: 260 },
      { x: 4920, w: 220 },
    ]);
    this.platforms.push(
      { x: 260, y: f - 76, w: 260, h: 18, kind: 'elevated', oneWay: true },
      { x: 600, y: f - 156, w: 340, h: 18, kind: 'bridge', oneWay: true },
      { x: 1320, y: f - 88, w: 320, h: 18, kind: 'elevated', oneWay: true },
      { x: 1700, y: f - 168, w: 280, h: 18, kind: 'bridge', oneWay: true },
      { x: 2360, y: f - 90, w: 320, h: 18, kind: 'elevated', oneWay: true },
      { x: 2740, y: f - 178, w: 260, h: 18, kind: 'bridge', oneWay: true },
      { x: 3380, y: f - 92, w: 320, h: 18, kind: 'elevated', oneWay: true },
      { x: 3740, y: f - 170, w: 260, h: 18, kind: 'bridge', oneWay: true },
      { x: 4400, y: f - 94, w: 360, h: 18, kind: 'bridge', oneWay: true },
      { x: 5180, y: f - 110, w: 300, h: 18, kind: 'bridge', oneWay: true },
    );
    this.updrafts.push(
      { x: 1030, y: f - 290, w: 220, h: 310, liftAccel: 420, kind: 'current' },
      { x: 2050, y: f - 290, w: 240, h: 310, liftAccel: 420, kind: 'current' },
      { x: 3070, y: f - 290, w: 220, h: 310, liftAccel: 420, kind: 'current' },
      { x: 4070, y: f - 290, w: 240, h: 310, liftAccel: 420, kind: 'current' },
    );
    this.addConveyor(440, f, 420, 165);
    this.addConveyor(2460, f, 420, -155);
    this.addConveyor(4420, f, 360, 175);
    this.addCrumble(`oc-c1-${seed}`, 1060, f - 90, 160);
    this.addCrumble(`oc-c2-${seed}`, 3100, f - 92, 160);
    this.addMoving(`oc-m1-${seed}`, 4980, f - 86, 165, 80, 0, 1.15, seed * 0.6);
    this.addHazard(`oc-h1-${seed}`, 1520, f - 180, 52, 180, seed % 2 === 0 ? 'acid' : 'lava', 3.6, 0.2, 0.9, 1.0, 14);
    this.addHazard(`oc-h2-${seed}`, 3560, f - 180, 52, 180, seed % 2 === 0 ? 'acid' : 'lava', 3.5, 1.1, 0.9, 1.0, 14);
    this.addBouncePad(840, f, 58, -760);
    this.addBouncePad(2900, f, 58, -760);
  }

  /** World 4 (Galactic Frontier) opening blueprint: low-G leaps, floating phase decks, orbital rails */
  private buildSpaceBase(seed: number): void {
    const f = this.floorY;
    this.addSixSectionGround([
      { x: 860, w: 320 },
      { x: 1840, w: 340 },
      { x: 2840, w: 320 },
      { x: 3820, w: 360 },
      { x: 4780, w: 300 },
    ]);
    this.platforms.push(
      { x: 240, y: f - 94, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: 560, y: f - 196, w: 260, h: 16, kind: 'bridge', oneWay: true },
      { x: 1240, y: f - 120, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: 1560, y: f - 230, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 2240, y: f - 110, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: 2560, y: f - 220, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 3220, y: f - 130, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: 3540, y: f - 240, w: 240, h: 16, kind: 'bridge', oneWay: true },
      { x: 4260, y: f - 120, w: 340, h: 16, kind: 'bridge', oneWay: true },
      { x: 5140, y: f - 120, w: 300, h: 16, kind: 'bridge', oneWay: true },
    );
    this.updrafts.push(
      { x: 880, y: f - 320, w: 280, h: 340, liftAccel: 480, kind: 'gravity' },
      { x: 2860, y: f - 320, w: 280, h: 340, liftAccel: 480, kind: 'gravity' },
    );
    this.addPhase(`sp-p1-${seed}`, 1920, f - 120, 190, 3.2, 0.0);
    this.addPhase(`sp-p2-${seed}`, 3920, f - 140, 200, 3.0, 0.9);
    this.addMoving(`sp-m1-${seed}`, 4840, f - 100, 175, 110, 50, 1.35, seed * 0.5);
    this.boostPads.push(
      { x: 340, y: f, w: 120, dir: 1, launchVx: 700, launchVy: -200 },
      { x: 2300, y: f, w: 120, dir: 1, launchVx: 720, launchVy: -210 },
      { x: 4380, y: f, w: 120, dir: 1, launchVx: 720, launchVy: -180 },
    );
    this.addLaserGate(`sp-l1-${seed}`, 1440, f - 240, 18, 240, 3.1, 0.2, 0.85, 0.9, 15);
    this.addLaserGate(`sp-l2-${seed}`, 3420, f - 250, 18, 250, 3.0, 1.0, 0.85, 0.9, 16);
    this.addBouncePad(740, f, 58, -880);
    this.addBouncePad(2720, f, 58, -880);
  }

  private getZoneDisplayInfo(archetype: ZoneArchetype): { name: string; subtitle: string; tintColor: string } {
    switch (archetype) {
      case 'opening': return { name: 'ENTRY SECTOR', subtitle: '突入ルート', tintColor: 'rgba(0, 0, 0, 0)' };
      case 'skyway_express': return { name: 'SKYWAY EXPRESS', subtitle: '超高速ブースト回廊', tintColor: 'rgba(0, 180, 255, 0.08)' };
      case 'vertical_spire': return { name: 'VERTICAL SPIRE', subtitle: '多層タワー／上下分岐ルート', tintColor: 'rgba(180, 90, 255, 0.09)' };
      case 'chasm_gondola': return { name: 'CHASM CROSSING', subtitle: '大渓谷ゴンドラ＆明滅床', tintColor: 'rgba(20, 220, 180, 0.08)' };
      case 'midboss_colosseum': return { name: 'ARENA COLOSSEUM', subtitle: 'ライバル強襲闘技場', tintColor: 'rgba(255, 45, 95, 0.10)' };
      case 'stepped_canyon': return { name: 'STEPPED CANYON', subtitle: '段差峡谷・高台ルート', tintColor: 'rgba(255, 165, 40, 0.08)' };
      case 'final_approach': return { name: 'CITADEL APPROACH', subtitle: '最終防衛ライン突破', tintColor: 'rgba(255, 70, 50, 0.11)' };
      case 'vert_shaft': return { name: 'ENTRY SHAFT', subtitle: '導入シャフト', tintColor: 'rgba(0, 0, 0, 0)' };
      case 'vert_express': return { name: 'EXPRESS TUBE', subtitle: '超加速リフト帯', tintColor: 'rgba(0, 200, 255, 0.09)' };
      case 'vert_atrium': return { name: 'CENTRAL ATRIUM', subtitle: '中央アトリウム（中ボス）', tintColor: 'rgba(255, 45, 95, 0.10)' };
      case 'vert_maze': return { name: 'REACTOR MAZE', subtitle: '移動船＆崩落ギミック層', tintColor: 'rgba(180, 90, 255, 0.09)' };
      case 'vert_rush': return { name: 'FINAL RUSH', subtitle: '決戦エリア直前', tintColor: 'rgba(255, 120, 40, 0.10)' };
    }
  }

  /**
   * Build distinct handcrafted horizontal Acts for z = 1..zoneCount-1 so every 5x–6.25x stage
   * alternates between fast boost skyways, tall vertical spires, gondola chasms, stepped canyons,
   * a grand Mid-Boss Colosseum, and an escalating final approach.
   */
  private buildVariedHorizontalActs(stageId: StageId, zoneCount: number, seed: number): void {
    const ZONE_W = 5600;
    const seq = this.getActSequence(stageId, zoneCount);

    const z0Info = this.getZoneDisplayInfo('opening');
    this.zones.push({
      index: 0,
      code: `AREA 1/${zoneCount}`,
      name: z0Info.name,
      subtitle: z0Info.subtitle,
      archetype: 'opening',
      startPos: 0,
      endPos: ZONE_W,
      tintColor: z0Info.tintColor,
    });

    for (let z = 1; z < zoneCount; z++) {
      const dx = z * ZONE_W;
      const arch = seq[z];
      const info = this.getZoneDisplayInfo(arch);
      this.zones.push({
        index: z,
        code: `AREA ${z + 1}/${zoneCount}`,
        name: info.name,
        subtitle: info.subtitle,
        archetype: arch,
        startPos: dx,
        endPos: dx + ZONE_W,
        tintColor: info.tintColor,
      });

      switch (arch) {
        case 'skyway_express':
          this.buildZoneSkywayExpress(dx, z, stageId);
          break;
        case 'vertical_spire':
          this.buildZoneVerticalSpire(dx, z, stageId);
          break;
        case 'chasm_gondola':
          this.buildZoneChasmGondola(dx, z, stageId);
          break;
        case 'midboss_colosseum':
          this.buildZoneMidbossColosseum(dx, z, stageId);
          break;
        case 'stepped_canyon':
          this.buildZoneSteppedCanyon(dx, z, stageId, seed);
          break;
        case 'final_approach':
        default:
          this.buildZoneFinalApproach(dx, z, stageId);
          break;
      }
    }

    this.bossArenaStartX = zoneCount * ZONE_W;
    this.bossGateX = this.bossArenaStartX - 40;
    this.width = this.bossArenaStartX + 800;
  }

  /** High-speed boost pad & catapult aerial highway */
  private buildZoneSkywayExpress(dx: number, z: number, stageId: StageId): void {
    const f = this.floorY;
    const h = this.height - f;
    const uKind = this.getStageUpdraftKind(stageId);

    // Solid launch deck -> skyway gap -> mid deck -> skyway gap -> exit deck
    this.platforms.push(
      { x: dx, y: f, w: 1500, h, kind: 'ground' },
      { x: dx + 1950, y: f, w: 1300, h, kind: 'ground' },
      { x: dx + 3700, y: f, w: 1900, h, kind: 'ground' },
    );
    this.pits.push(
      { x: dx + 1500, w: 450, respawnX: dx + 1420, respawnY: f },
      { x: dx + 3250, w: 450, respawnX: dx + 3170, respawnY: f },
    );

    // Fast upper skyway decks (rewarding chained boosts & bounce launches)
    this.platforms.push(
      { x: dx + 520, y: f - 120, w: 360, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 1020, y: f - 210, w: 460, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 1600, y: f - 250, w: 300, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 2100, y: f - 170, w: 420, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 2660, y: f - 280, w: 500, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 3340, y: f - 230, w: 300, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 3920, y: f - 140, w: 480, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 4560, y: f - 230, w: 440, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 5120, y: f - 110, w: 340, h: 16, kind: 'elevated', oneWay: true },
    );

    // Safety updrafts inside both wide gaps so nobody ever falls unfairly
    this.updrafts.push(
      { x: dx + 1520, y: f - 300, w: 410, h: 320, liftAccel: 580, kind: uKind },
      { x: dx + 3270, y: f - 300, w: 410, h: 320, liftAccel: 580, kind: uKind },
    );

    // High-speed boost pads + conveyors + catapult bounce pads
    this.boostPads.push(
      { x: dx + 220, y: f, w: 120, dir: 1, launchVx: 680, launchVy: -220 },
      { x: dx + 1180, y: f - 210, w: 120, dir: 1, launchVx: 720, launchVy: -180 },
      { x: dx + 2060, y: f, w: 120, dir: 1, launchVx: 680, launchVy: -240 },
      { x: dx + 2860, y: f - 280, w: 120, dir: 1, launchVx: 740, launchVy: -160 },
      { x: dx + 4080, y: f - 140, w: 120, dir: 1, launchVx: 700, launchVy: -200 },
      { x: dx + 4740, y: f - 230, w: 120, dir: 1, launchVx: 720, launchVy: -130 },
    );
    this.addConveyor(dx + 640, f, 580, 220);
    this.addConveyor(dx + 3780, f, 620, 235);
    this.addBouncePad(dx + 1410, f, 60, -880);
    this.addBouncePad(dx + 3140, f, 60, -890);
    this.addBouncePad(dx + 4440, f, 60, -840);
    this.addLaserGate(`sky-l1-z${z}`, dx + 2420, f - 240, 18, 240, 3.4, 0.4, 0.9, 0.85, 13);
    this.addLaserGate(`sky-l2-z${z}`, dx + 4980, f - 260, 18, 260, 3.2, 1.1, 0.9, 0.85, 14);
  }

  /** Tall 5-story vertical spire with Upper Sky Catwalk vs Lower Trench split routes */
  private buildZoneVerticalSpire(dx: number, z: number, stageId: StageId): void {
    const f = this.floorY;
    const h = this.height - f;
    const hzKind = this.getStageHazardKind(stageId);
    const uKind = this.getStageUpdraftKind(stageId);

    this.platforms.push({ x: dx, y: f, w: 5600, h, kind: 'ground' });

    // Ascend 5 tiers on the left (dx + 300..1500)
    this.platforms.push(
      { x: dx + 320, y: f - 86, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 680, y: f - 172, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 1040, y: f - 258, w: 300, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 1420, y: f - 344, w: 300, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 1780, y: f - 430, w: 520, h: 20, kind: 'bridge', oneWay: true },
      // Upper fast sky catwalk (dx + 2300..4100)
      { x: dx + 2420, y: f - 430, w: 460, h: 18, kind: 'bridge', oneWay: true },
      { x: dx + 3020, y: f - 450, w: 440, h: 18, kind: 'bridge', oneWay: true },
      { x: dx + 3600, y: f - 420, w: 480, h: 18, kind: 'bridge', oneWay: true },
      // Mid-level alternate catwalk (dx + 1900..4200)
      { x: dx + 1980, y: f - 210, w: 420, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 2560, y: f - 230, w: 440, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 3180, y: f - 200, w: 440, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 3780, y: f - 220, w: 420, h: 16, kind: 'elevated', oneWay: true },
      // Descending exit terraces (dx + 4220..5260)
      { x: dx + 4260, y: f - 330, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 4620, y: f - 220, w: 280, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 4980, y: f - 110, w: 280, h: 16, kind: 'elevated', oneWay: true },
    );

    // Elevators & updraft shaft for fast vertical traversal
    this.addMoving(`spire-e1-z${z}`, dx + 1220, f - 260, 190, 0, 200, 1.05, 0.0);
    this.addMoving(`spire-e2-z${z}`, dx + 2880, f - 310, 180, 0, 150, 1.1, 1.4);
    this.updrafts.push({ x: dx + 1500, y: f - 460, w: 210, h: 460, liftAccel: 520, kind: uKind });
    this.addBouncePad(dx + 220, f, 58, -860);
    this.addBouncePad(dx + 1680, f, 58, -940);
    this.addBouncePad(dx + 3440, f - 200, 58, -760);

    // Lower trench is tougher (conveyors + hazards + laser gates) to reward the upper catwalk
    this.addConveyor(dx + 2100, f, 700, -180);
    this.addConveyor(dx + 3200, f, 700, 180);
    this.addHazard(`spire-h1-z${z}`, dx + 2350, f - 180, 52, 180, hzKind, 3.6, 0.0, 0.9, 0.9, 14);
    this.addHazard(`spire-h2-z${z}`, dx + 3050, f - 180, 52, 180, hzKind, 3.4, 1.1, 0.9, 0.9, 14);
    this.addHazard(`spire-h3-z${z}`, dx + 3750, f - 180, 52, 180, hzKind, 3.6, 2.0, 0.9, 0.9, 14);
    this.addLaserGate(`spire-l1-z${z}`, dx + 2860, f - 430, 18, 220, 3.6, 0.5, 0.95, 0.9, 13);
    this.addLaserGate(`spire-l2-z${z}`, dx + 4520, f - 210, 18, 210, 3.6, 1.4, 0.95, 0.9, 13);
  }

  /** Wide chasm crossing using moving gondolas, blinking phase holo-decks & crumble islands */
  private buildZoneChasmGondola(dx: number, z: number, stageId: StageId): void {
    const f = this.floorY;
    const h = this.height - f;
    const uKind = this.getStageUpdraftKind(stageId);

    this.platforms.push(
      { x: dx, y: f, w: 680, h, kind: 'ground' },
      { x: dx + 1620, y: f - 50, w: 540, h: h + 50, kind: 'ground' },
      { x: dx + 3120, y: f - 20, w: 580, h: h + 20, kind: 'ground' },
      { x: dx + 4680, y: f, w: 920, h, kind: 'ground' },
    );
    this.pits.push(
      { x: dx + 680, w: 940, respawnX: dx + 600, respawnY: f },
      { x: dx + 2160, w: 960, respawnX: dx + 2080, respawnY: f - 50 },
      { x: dx + 3700, w: 980, respawnX: dx + 3620, respawnY: f - 20 },
    );

    // Chasm 1: Moving gondolas + high phase shortcut
    this.addMoving(`ch-m1-z${z}`, dx + 820, f - 30, 190, 90, 0, 1.25, 0.0);
    this.addMoving(`ch-m2-z${z}`, dx + 1240, f - 75, 190, 90, 50, 1.15, 1.8);
    this.addPhase(`ch-p1-z${z}`, dx + 930, f - 150, 210, 3.6, 0.0);
    this.addPhase(`ch-p2-z${z}`, dx + 1260, f - 210, 210, 3.6, 1.2);

    // Chasm 2: Crumble catwalk chain + lower moving rescue raft
    this.addCrumble(`ch-c1-z${z}`, dx + 2240, f - 80, 190);
    this.addCrumble(`ch-c2-z${z}`, dx + 2510, f - 130, 190);
    this.addCrumble(`ch-c3-z${z}`, dx + 2780, f - 90, 190);
    this.addMoving(`ch-m3-z${z}`, dx + 2540, f + 10, 260, 240, 0, 1.05, 0.7);
    this.updrafts.push({ x: dx + 2520, y: f - 290, w: 220, h: 310, liftAccel: 460, kind: uKind });

    // Chasm 3: Synchronized vertical + horizontal elevator puzzle
    this.addPhase(`ch-p3-z${z}`, dx + 3780, f - 60, 185, 3.4, 0.0);
    this.addMoving(`ch-m4-z${z}`, dx + 4080, f - 120, 200, 110, 80, 1.15, 0.5);
    this.addPhase(`ch-p4-z${z}`, dx + 4410, f - 110, 190, 3.4, 1.6);

    // Island high platforms & bounce pads
    this.platforms.push(
      { x: dx + 1740, y: f - 140, w: 260, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 3240, y: f - 130, w: 300, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 4860, y: f - 90, w: 280, h: 16, kind: 'elevated', oneWay: true },
    );
    this.addBouncePad(dx + 580, f, 58, -810);
    this.addBouncePad(dx + 1860, f - 50, 58, -780);
    this.addBouncePad(dx + 3560, f - 20, 58, -790);
    this.boostPads.push({ x: dx + 5160, y: f, w: 120, dir: 1, launchVx: 660, launchVy: -150 });
  }

  /** Grand Mid-Boss Colosseum with multi-tier arena & clean boost exit */
  private buildZoneMidbossColosseum(dx: number, z: number, stageId: StageId): void {
    const f = this.floorY;
    const h = this.height - f;
    const hzKind = this.getStageHazardKind(stageId);

    this.platforms.push({ x: dx, y: f, w: 5600, h, kind: 'ground' });

    // Stepped dramatic approach (dx + 200..2300)
    this.platforms.push(
      { x: dx + 300, y: f - 80, w: 320, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 740, y: f - 160, w: 380, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 1260, y: f - 90, w: 340, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 1720, y: f - 170, w: 420, h: 16, kind: 'bridge', oneWay: true },
    );
    this.boostPads.push(
      { x: dx + 900, y: f - 160, w: 110, dir: 1, launchVx: 640, launchVy: -140 },
      { x: dx + 2240, y: f, w: 120, dir: 1, launchVx: 620, launchVy: -110 },
    );
    this.addHazard(`mb-h1-z${z}`, dx + 1520, f - 190, 50, 190, hzKind, 3.8, 0.3, 0.9, 0.9, 13);

    // Grand Colosseum Arena (dx + 2580..3820) — physically sealed during Dark Rival Mid-Boss fight!
    if (getStageConfig(stageId).midBossHero !== null) {
      this.midBossArena = {
        minX: dx + 2580,
        maxX: dx + 3820,
        minY: f - 460,
        maxY: this.height,
        floorY: f,
      };
    }
    this.platforms.push(
      { x: dx + 2660, y: f - 84, w: 220, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 3020, y: f - 168, w: 360, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 3520, y: f - 84, w: 220, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 2800, y: f - 252, w: 200, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 3400, y: f - 252, w: 200, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addBouncePad(dx + 2600, f, 54, -820);
    this.addBouncePad(dx + 3746, f, 54, -820);

    // Victory sprint exit (dx + 4100..5500)
    this.platforms.push(
      { x: dx + 4220, y: f - 90, w: 380, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 4740, y: f - 170, w: 420, h: 16, kind: 'bridge', oneWay: true },
    );
    this.addConveyor(dx + 4180, f, 620, 210);
    this.addLaserGate(`mb-l1-z${z}`, dx + 5060, f - 220, 18, 220, 3.6, 0.8, 0.9, 0.9, 13);
    this.boostPads.push({ x: dx + 5220, y: f, w: 120, dir: 1, launchVx: 660, launchVy: -150 });
  }

  /** Stepped canyon terrain with real elevated ground plateaus (not a flat floor!) */
  private buildZoneSteppedCanyon(dx: number, z: number, stageId: StageId, seed: number): void {
    const f = this.floorY;
    const h = this.height - f;
    const hzKind = this.getStageHazardKind(stageId);

    // Alternating stepped canyon ground plateaus (rising up to f - 220 and descending back to f)
    this.platforms.push(
      { x: dx, y: f, w: 860, h, kind: 'ground' },
      { x: dx + 840, y: f - 72, w: 920, h: h + 72, kind: 'ground' },
      { x: dx + 1740, y: f - 144, w: 960, h: h + 144, kind: 'ground' },
      { x: dx + 2680, y: f - 216, w: 940, h: h + 216, kind: 'ground' },
      { x: dx + 3600, y: f - 144, w: 820, h: h + 144, kind: 'ground' },
      { x: dx + 4400, y: f - 72, w: 640, h: h + 72, kind: 'ground' },
      { x: dx + 5020, y: f, w: 580, h, kind: 'ground' },
    );

    // Extra aerial shortcut decks above the canyon terraces
    this.platforms.push(
      { x: dx + 460, y: f - 110, w: 260, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 1280, y: f - 178, w: 300, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 2200, y: f - 252, w: 320, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 2980, y: f - 332, w: 340, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 3820, y: f - 240, w: 320, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 4580, y: f - 165, w: 260, h: 16, kind: 'elevated', oneWay: true },
    );

    this.addConveyor(dx + 1020, f - 72, 420, (z + seed) % 2 === 0 ? 180 : -165);
    this.addConveyor(dx + 2860, f - 216, 480, 195);
    this.addBouncePad(dx + 770, f, 58, -770);
    this.addBouncePad(dx + 1670, f - 72, 58, -770);
    this.addBouncePad(dx + 2610, f - 144, 58, -780);
    this.addHazard(`can-h1-z${z}`, dx + 1460, f - 250, 50, 178, hzKind, 3.6, 0.2, 0.9, 0.9, 13);
    this.addHazard(`can-h2-z${z}`, dx + 2360, f - 320, 50, 176, hzKind, 3.4, 1.0, 0.9, 0.9, 14);
    this.addHazard(`can-h3-z${z}`, dx + 3320, f - 390, 50, 174, hzKind, 3.5, 1.8, 0.9, 0.9, 14);
    this.addLaserGate(`can-l1-z${z}`, dx + 3940, f - 350, 18, 206, 3.4, 0.6, 0.9, 0.9, 14);
    this.addLaserGate(`can-l2-z${z}`, dx + 4780, f - 280, 18, 208, 3.4, 1.5, 0.9, 0.9, 14);
  }

  /** Escalating finale sprint combining boosts, moving decks, phase bridges & recovery landing before Boss Gate */
  private buildZoneFinalApproach(dx: number, z: number, stageId: StageId): void {
    const f = this.floorY;
    const h = this.height - f;
    const hzKind = this.getStageHazardKind(stageId);
    const uKind = this.getStageUpdraftKind(stageId);

    this.platforms.push(
      { x: dx, y: f, w: 1380, h, kind: 'ground' },
      { x: dx + 1780, y: f - 70, w: 1200, h: h + 70, kind: 'ground' },
      { x: dx + 3380, y: f - 130, w: 940, h: h + 130, kind: 'ground' },
      { x: dx + 4300, y: f, w: 1300, h, kind: 'ground' },
    );
    this.pits.push(
      { x: dx + 1380, w: 400, respawnX: dx + 1300, respawnY: f },
      { x: dx + 2980, w: 400, respawnX: dx + 2900, respawnY: f - 70 },
    );

    this.platforms.push(
      { x: dx + 380, y: f - 100, w: 300, h: 16, kind: 'elevated', oneWay: true },
      { x: dx + 820, y: f - 190, w: 340, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 2060, y: f - 170, w: 360, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 2520, y: f - 260, w: 340, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 3620, y: f - 240, w: 400, h: 16, kind: 'bridge', oneWay: true },
      { x: dx + 4480, y: f - 110, w: 360, h: 16, kind: 'elevated', oneWay: true },
    );

    this.addMoving(`fin-m1-z${z}`, dx + 1500, f - 100, 175, 85, 45, 1.35, 0.0);
    this.addPhase(`fin-p1-z${z}`, dx + 3070, f - 150, 210, 3.2, 0.4);
    this.updrafts.push(
      { x: dx + 1400, y: f - 280, w: 360, h: 300, liftAccel: 540, kind: uKind },
      { x: dx + 3000, y: f - 300, w: 360, h: 320, liftAccel: 540, kind: uKind },
    );
    this.boostPads.push(
      { x: dx + 190, y: f, w: 120, dir: 1, launchVx: 660, launchVy: -180 },
      { x: dx + 1880, y: f - 70, w: 120, dir: 1, launchVx: 680, launchVy: -200 },
      { x: dx + 3460, y: f - 130, w: 120, dir: 1, launchVx: 680, launchVy: -150 },
      { x: dx + 4980, y: f, w: 120, dir: 1, launchVx: 640, launchVy: -120 },
    );
    this.addBouncePad(dx + 1280, f, 58, -860);
    this.addBouncePad(dx + 2880, f - 70, 58, -870);
    this.addHazard(`fin-h1-z${z}`, dx + 680, f - 210, 50, 210, hzKind, 3.4, 0.0, 0.85, 0.85, 14);
    this.addHazard(`fin-h2-z${z}`, dx + 2380, f - 270, 50, 200, hzKind, 3.2, 1.0, 0.85, 0.85, 14);
    this.addLaserGate(`fin-l1-z${z}`, dx + 3920, f - 340, 18, 210, 3.2, 0.4, 0.85, 0.9, 15);
    this.addLaserGate(`fin-l2-z${z}`, dx + 4820, f - 220, 18, 220, 3.2, 1.3, 0.85, 0.9, 15);
  }

  /** Remove any hazards/lasers overlapping the secret sanctuary chamber so it is always safe */
  private clearHazardsInRect(r: { x: number; y: number; w: number; h: number }): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      if (hz.x + hz.w > r.x && hz.x < r.x + r.w && hz.y + hz.h > r.y && hz.y < r.y + r.h) {
        this.hazards.splice(i, 1);
      }
    }
    for (let i = this.laserGates.length - 1; i >= 0; i--) {
      const lg = this.laserGates[i];
      if (lg.x + lg.w > r.x && lg.x < r.x + r.w && lg.y + lg.h > r.y && lg.y < r.y + r.h) {
        this.laserGates.splice(i, 1);
      }
    }
  }

  private configureMagmaSecretRoom(): void {
    const f = this.floorY;
    const roomRect = { x: 9560, y: f - 330, w: 480, h: 140 };
    this.clearHazardsInRect(roomRect);
    this.clearHazardsInRect({ x: 9420, y: f - 240, w: 200, h: 240 });
    this.platforms.push(
      // Guaranteed solid safety ground under the secret entrance & chamber
      { x: 9315, y: f, w: 825, h: this.height - f, kind: 'ground' },
      // Secret upper sanctuary floor & subtle left access ledge
      { x: roomRect.x, y: f - 190, w: roomRect.w, h: 18, kind: 'bridge', oneWay: true },
      { x: 9440, y: f - 98, w: 96, h: 14, kind: 'elevated', oneWay: true },
    );
    this.addBouncePad(9520, f, 58, -920);
    this.secretRoom = {
      upgradeId: 'armor',
      roomRect,
      capsuleX: 9800,
      capsuleY: f - 190,
      hintX: 9545,
      hintY: f - 64,
      hintDirection: 'up',
      hintLabel: 'HIDDEN CHAMBER ▲',
      radioHint: '上空の溶鉱炉ダクトから異常な生体反応を感知！跳躍パッドで上層へ上がれるかもしれない！',
      entryWarpX: 9495,
      entryWarpY: f,
    };
  }

  private configureVoltSecretRoom(): void {
    const f = this.floorY;
    const roomRect = { x: 14420, y: f - 340, w: 480, h: 140 };
    this.clearHazardsInRect(roomRect);
    this.clearHazardsInRect({ x: 14200, y: f - 240, w: 220, h: 240 });
    this.platforms.push(
      { x: 14095, y: f, w: 885, h: this.height - f, kind: 'ground' },
      { x: roomRect.x, y: f - 200, w: roomRect.w, h: 18, kind: 'bridge', oneWay: true },
      { x: 14330, y: f - 102, w: 100, h: 14, kind: 'elevated', oneWay: true },
    );
    this.addBouncePad(14290, f, 58, -930);
    this.secretRoom = {
      upgradeId: 'booster',
      roomRect,
      capsuleX: 14660,
      capsuleY: f - 200,
      hintX: 14315,
      hintY: f - 64,
      hintDirection: 'up-right',
      hintLabel: 'SIGNAL ▲▶',
      radioHint: '送電塔の上層フレームに未登録の補助回路反応！跳躍パッドから右上の高架へ飛び乗ってみろ！',
      entryWarpX: 14275,
      entryWarpY: f,
    };
  }

  private configurePhantomSecretRoom(): void {
    const f = this.floorY;
    const roomRect = { x: 20060, y: f - 330, w: 480, h: 140 };
    this.clearHazardsInRect(roomRect);
    this.clearHazardsInRect({ x: 19860, y: f - 240, w: 220, h: 240 });
    this.platforms.push(
      { x: 19740, y: f, w: 880, h: this.height - f, kind: 'ground' },
      { x: roomRect.x, y: f - 190, w: roomRect.w, h: 18, kind: 'bridge', oneWay: true },
      { x: 19950, y: f - 98, w: 96, h: 14, kind: 'elevated', oneWay: true },
    );
    this.addBouncePad(19940, f, 58, -920);
    this.secretRoom = {
      upgradeId: 'overlink',
      roomRect,
      capsuleX: 20300,
      capsuleY: f - 190,
      hintX: 19965,
      hintY: f - 64,
      hintDirection: 'up',
      hintLabel: 'DATA CACHE ▲',
      radioHint: '電脳グリッドの頭上に隠蔽されたデータキャッシュがある！真上の空間をスキャンしてみよう！',
      entryWarpX: 19920,
      entryWarpY: f,
    };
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
  // 5. GRAVITY — 軌道重力エレベーター (Ascending Elevator Tower, 1600x14800)
  // Climb from y=14700 up to the summit boss arena at y=500! (5.3x taller)
  // =========================================================================
  private buildGravity(): void {
    this.width = 1600;
    this.height = 14800;
    this.floorY = 14700;
    this.spawnX = 280;
    this.spawnY = 14700;
    this.bossGateX = 0;
    this.bossGateY = 600;
    this.bossArenaStartX = 0;
    this.bossArenaMinY = 0;
    this.bossArenaMaxY = 640;
    this.bossFloorY = 500;

    // Register 5 distinct vertical Acts (climb: startPos > endPos)
    const gravBands: Array<{ arch: ZoneArchetype; start: number; end: number }> = [
      { arch: 'vert_shaft', start: 14800, end: 11800 },
      { arch: 'vert_express', start: 11800, end: 9000 },
      { arch: 'vert_atrium', start: 9000, end: 6400 },
      { arch: 'vert_maze', start: 6400, end: 3400 },
      { arch: 'vert_rush', start: 3400, end: 0 },
    ];
    gravBands.forEach((b, i) => {
      const info = this.getZoneDisplayInfo(b.arch);
      this.zones.push({
        index: i,
        code: `AREA ${i + 1}/5`,
        name: info.name,
        subtitle: info.subtitle,
        archetype: b.arch,
        startPos: b.start,
        endPos: b.end,
        tintColor: info.tintColor,
      });
    });

    // Base landing deck
    this.platforms.push({ x: 0, y: 14700, w: 1600, h: 100, kind: 'ground' });

    // ~62 alternating tower tiers climbing from y=14480 to y=720, varied by vertical Act
    const step = 225;
    let idx = 0;
    for (let y = 14480; y >= 720; y -= step) {
      const isMidDeck = Math.abs(y - 7730) <= step * 0.55;
      const isSecretDeck = Math.abs(y - 8040) <= step * 0.55;
      const isExpress = y < 11800 && y >= 9000;
      const isMaze = y < 6400 && y >= 3400;
      const isRush = y < 3400;

      if (isMidDeck) {
        this.platforms.push(
          { x: 160, y, w: 1280, h: 24, kind: 'arena', oneWay: true },
          { x: 380, y: y - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
          { x: 1040, y: y - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
        );
        this.midBossArena = {
          minX: 160,
          maxX: 1440,
          minY: y - 490,
          maxY: y + 90,
          floorY: y,
          triggerMinY: y - 310,
          triggerMaxY: y + 30,
        };
        this.addBouncePad(770, y, 62, -820);
      } else if (isExpress) {
        // High-speed express lift zone: smaller side pads + super bounce pads
        const right = idx % 2 === 0;
        this.platforms.push({ x: right ? 980 : 120, y, w: 480, h: 18, kind: 'elevated', oneWay: true });
        this.addBouncePad(right ? 1160 : 280, y, 64, -960);
      } else if (idx % 2 === 0) {
        this.platforms.push(
          { x: 640, y, w: 860, h: 20, kind: 'elevated', oneWay: true },
          { x: 340, y: y + 112, w: 240, h: 16, kind: 'bridge', oneWay: true },
        );
        if (idx % 3 === 0 || isRush) this.addBouncePad(1080, y, 62, isRush ? -900 : -790);
      } else {
        this.platforms.push(
          { x: 100, y, w: 860, h: 20, kind: 'elevated', oneWay: true },
          { x: 1020, y: y + 112, w: 240, h: 16, kind: 'bridge', oneWay: true },
        );
        if (idx % 3 === 1 || isRush) this.addBouncePad(460, y, 62, isRush ? -900 : -790);
      }

      if (isMaze && idx % 2 === 0) {
        this.addPhase(`grav-p-${idx}`, idx % 4 === 0 ? 520 : 880, y - 110, 220, 3.4, idx * 0.6);
        this.addCrumble(`grav-c-${idx}`, 680, y - 110, 180);
      }

      // Vertical elevators
      if (!isExpress && idx % 3 === 0 && y > 1050) {
        const ex = idx % 6 === 0 ? 240 : 1100;
        this.addMoving(`grav-elev-${idx}`, ex, y - 160, 260, 0, 240, 0.9 + (idx % 4) * 0.05, idx * 0.7);
      }

      // Continuous super-updraft tubes in Express Act
      if (isExpress && idx % 3 === 0) {
        this.updrafts.push({ x: 660, y: y - 520, w: 280, h: 680, liftAccel: 620, kind: 'gravity' });
      } else if (idx % 5 === 1 && y > 1100) {
        const ux = idx % 10 === 1 ? 1180 : 180;
        this.updrafts.push({ x: ux, y: y - 340, w: 160, h: 520, liftAccel: 420, kind: 'gravity' });
      }

      // Laser safety gates
      if (idx % 4 === 2 && !isSecretDeck && !isMidDeck && !isExpress) {
        this.addLaserGate(`grav-l-${idx}`, idx % 8 === 2 ? 640 : 880, y - 220, 18, 220, 3.8, idx * 0.45, 0.95, 0.9, 12);
      }
      idx++;
    }

    this.addBouncePad(920, 14700, 62, -800);

    // Secret Chamber on left wall at y = 7860..8040 (amplifier upgrade)
    const roomRect = { x: 40, y: 7860, w: 320, h: 180 };
    this.clearHazardsInRect(roomRect);
    this.platforms.push(
      { x: 40, y: 8040, w: 340, h: 20, kind: 'bridge', oneWay: true },
      { x: 340, y: 8040, w: 240, h: 20, kind: 'bridge', oneWay: true },
      { x: 540, y: 8116, w: 160, h: 16, kind: 'elevated', oneWay: true },
    );
    this.secretRoom = {
      upgradeId: 'amplifier',
      roomRect,
      capsuleX: 160,
      capsuleY: 8040,
      hintX: 430,
      hintY: 7980,
      hintDirection: 'left',
      hintLabel: '◀ SECRET WALL',
      radioHint: 'エレベーター中層・左側の壁奥から高出力エネルギー反応！左のブリッジを渡ってみろ！',
      entryWarpX: 455,
      entryWarpY: 8040,
    };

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
  // 7. HYDRO — 深海冷却プラント (Descending Abyssal Shaft, 1600x14800)
  // Descend from upper entry deck (y=280) down to abyssal boss trench (y=14700)! (5.3x taller)
  // =========================================================================
  private buildHydro(): void {
    this.width = 1600;
    this.height = 14800;
    this.floorY = 14700;
    this.spawnX = 280;
    this.spawnY = 280;
    this.bossGateX = 0;
    this.bossGateY = 14280;
    this.bossArenaStartX = 0;
    this.bossArenaMinY = 14160;
    this.bossArenaMaxY = 14800;
    this.bossFloorY = 14700;

    // Register 5 distinct vertical Acts (descent: startPos < endPos)
    const hydroBands: Array<{ arch: ZoneArchetype; start: number; end: number }> = [
      { arch: 'vert_shaft', start: 0, end: 3000 },
      { arch: 'vert_express', start: 3000, end: 5800 },
      { arch: 'vert_atrium', start: 5800, end: 8600 },
      { arch: 'vert_maze', start: 8600, end: 11800 },
      { arch: 'vert_rush', start: 11800, end: 14800 },
    ];
    hydroBands.forEach((b, i) => {
      const info = this.getZoneDisplayInfo(b.arch);
      this.zones.push({
        index: i,
        code: `AREA ${i + 1}/5`,
        name: info.name,
        subtitle: info.subtitle,
        archetype: b.arch,
        startPos: b.start,
        endPos: b.end,
        tintColor: info.tintColor,
      });
    });

    // Upper entry deck (y = 280) with wide drop shaft on the right
    this.platforms.push({ x: 0, y: 280, w: 1180, h: 24, kind: 'ground' });
    this.addConveyor(440, 280, 320, 150);

    // ~54 alternating descent layers from y=540 to y=14120, varied by vertical Act
    const step = 255;
    let idx = 0;
    for (let y = 540; y <= 14120; y += step) {
      const isMidCavern = Math.abs(y - 7425) <= step * 0.55;
      const isExpress = y >= 3000 && y < 5800;
      const isMaze = y >= 8600 && y < 11800;
      const isRush = y >= 11800;

      if (isMidCavern) {
        this.platforms.push(
          { x: 140, y, w: 1320, h: 24, kind: 'arena', oneWay: true },
          { x: 340, y: y - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
          { x: 960, y: y - 76, w: 180, h: 16, kind: 'elevated', oneWay: true },
        );
        this.midBossArena = {
          minX: 140,
          maxX: 1460,
          minY: y - 485,
          maxY: y + 95,
          floorY: y,
          triggerMinY: y - 345,
          triggerMaxY: y + 25,
        };
        this.addBouncePad(740, y, 56, -740);
        idx++;
        continue;
      }

      if (isExpress) {
        // Wide open high-speed drop shaft with cushion currents & side ledges
        const leftW = idx % 2 === 0 ? 280 : 120;
        const rightX = idx % 2 === 0 ? 1460 : 1300;
        this.platforms.push(
          { x: 0, y, w: leftW, h: 20, kind: 'elevated', oneWay: true },
          { x: rightX, y, w: 1600 - rightX, h: 20, kind: 'elevated', oneWay: true },
        );
        if (idx % 2 === 0) {
          this.updrafts.push({ x: 560, y: y - 100, w: 480, h: 300, liftAccel: 300, kind: 'current' });
        }
        idx++;
        continue;
      }

      const leftW = idx % 2 === 0 ? 400 : 880;
      const rightX = idx % 2 === 0 ? 780 : 1240;
      this.platforms.push(
        { x: 0, y, w: leftW, h: 20, kind: 'elevated', oneWay: true },
        { x: rightX, y, w: 1600 - rightX, h: 20, kind: 'elevated', oneWay: true },
      );

      if (idx % 3 === 1 || isMaze) {
        this.addCrumble(`hydro-c-${idx}`, leftW + 70, y, Math.max(120, rightX - leftW - 140));
      }
      if (isMaze && idx % 2 === 0) {
        this.addPhase(`hydro-p-${idx}`, 580, y + 110, 260, 3.2, idx * 0.5);
      }
      if (idx % 3 === 0 || isRush) {
        const dir = idx % 6 === 0 ? 170 : -170;
        const cx = idx % 6 === 0 ? 220 : 900;
        this.addConveyor(cx, y, 300, dir);
      }
      if (idx % 4 === 2) {
        const ux = idx % 8 === 2 ? 1200 : 420;
        this.updrafts.push({ x: ux, y: y - 260, w: 300, h: 260, liftAccel: 340, kind: 'current' });
      }
      if (idx % 5 === 3 || isMaze) {
        this.addMoving(`hydro-barge-${idx}`, 590, y + 125, 190, 140, 0, 1.2, idx * 0.9);
      }
      if (idx % 6 === 4) {
        this.addBouncePad(idx % 12 === 4 ? 960 : 520, y, 56, -720);
      }
      idx++;
    }

    // Abyssal Boss Trench (y = 14700, x = 0..1600)
    this.platforms.push(
      { x: 0, y: 14700, w: 1600, h: 100, kind: 'arena' },
      { x: 260, y: 14624, w: 180, h: 16, kind: 'elevated', oneWay: true },
      { x: 710, y: 14554, w: 180, h: 16, kind: 'bridge', oneWay: true },
      { x: 1160, y: 14624, w: 180, h: 16, kind: 'elevated', oneWay: true },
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

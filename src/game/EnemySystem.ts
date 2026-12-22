import { CombatEnemyTarget, CombatSystem } from './CombatSystem';
import { getStageConfig, StageConfig } from './StagesCatalog';
import {
  BOSS_DRAW_HEIGHT,
  BossArchetype,
  ENEMY_DRAW_HEIGHT,
  HeroId,
  PlayerState,
  Rect,
  StageLike,
  WeaponId,
} from './types';

export type EnemyKind =
  | 'trooper'
  | 'drone'
  | 'shielder'
  | 'sniper'
  | 'bomber'
  | 'charger'
  | 'miniboss'
  | 'boss';

export type BossPattern = 'idle' | 'gatling' | 'missiles' | 'stomp' | 'barrage' | 'dash';

export interface Enemy extends CombatEnemyTarget {
  id: number;
  kind: EnemyKind;
  x: number; // center X
  y: number; // bottom Y (feet)
  vx: number;
  vy: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  facing: 1 | -1;
  active: boolean;
  dead: boolean;
  targetable: boolean;
  hitFlashTimer: number;
  spawnX: number;
  spawnY: number;
  patrolMinX: number;
  patrolMaxX: number;
  fireCooldown: number;
  animTime: number;
  hoverBaseY: number;
  hoverPhase: number;
  /** New enemy-type fields */
  shieldFront?: boolean;
  aimTimer?: number;
  aimTargetX?: number;
  aimTargetY?: number;
  chargeState?: 'idle' | 'windup' | 'dash';
  chargeTimer?: number;
  /** Dark Rival Mid-Boss fields */
  minibossHeroId?: HeroId;
  minibossName?: string;
  /** Boss-specific AI & theme fields */
  enraged?: boolean;
  bossPattern?: BossPattern;
  bossPatternTimer?: number;
  bossBurstCount?: number;
  bossArchetype?: BossArchetype;
  bossName?: string;
  bossColor?: string;
  bossGlow?: string;
  weaknessWeapon?: WeaponId | null;
  isFinalBoss?: boolean;
  phase?: 1 | 2;
  takeDamage: (amount: number, sourcePlayerId: number | null, isWarpStrike: boolean) => boolean;
}

export interface BossMergeEvent {
  teleportPlayers: Array<{ playerId: number; x: number; y: number }>;
  bossLocked: boolean;
}

export interface EnemyUpdateResult {
  bossGateJustTriggered: boolean;
  bossMergeEvent: BossMergeEvent | null;
  bossJustDefeated: boolean;
  bossPhase2JustTriggered: boolean;
  enemyKilledCount: number;
  killedEnemies: Array<{ kind: EnemyKind; x: number; y: number }>;
}

export interface EnemyRenderData {
  enemies: Enemy[];
  boss: Enemy | null;
  bossGateTriggered: boolean;
  bossWarningTimer: number;
  bossLocked: boolean;
  bossDefeated: boolean;
}

const ACTIVATION_MARGIN = 180;
const BOSS_WARNING_DURATION = 3.0;

export class EnemySystem {
  public enemies: Enemy[] = [];
  public boss: Enemy | null = null;
  public bossGateTriggered = false;
  public bossWarningTimer = 0;
  public bossLocked = false;
  public bossDefeated = false;
  public bossIntroPending = false;

  private nextId = 1;
  private stage: StageLike;
  private stageConfig: StageConfig;
  private killedThisTick = 0;
  private killedEnemiesThisTick: Array<{ kind: EnemyKind; x: number; y: number }> = [];
  private playerCount = 2;

  private getBossHpMultiplier(count: number): number {
    const table = [1.0, 1.55, 2.1, 2.65];
    return table[Math.max(0, Math.min(3, Math.floor(count) - 1))];
  }

  public setPlayerCountScaling(count: number): void {
    const clamped = Math.max(1, Math.min(4, Math.floor(count)));
    if (this.playerCount === clamped) return;
    this.playerCount = clamped;
    const mult = this.getBossHpMultiplier(clamped);
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.kind === 'boss' || e.kind === 'miniboss') {
        const ratio = e.maxHp > 0 ? e.hp / e.maxHp : 1;
        e.maxHp = Math.round(e.baseMaxHp * mult);
        e.hp = Math.max(1, Math.min(e.maxHp, Math.round(e.maxHp * ratio)));
      }
    }
  }

  constructor(stage: StageLike, config?: StageConfig) {
    this.stage = stage;
    this.stageConfig = config ?? getStageConfig('intro');
    this.populateStage();
  }

  public loadStage(stage: StageLike, config: StageConfig): void {
    this.stage = stage;
    this.stageConfig = config;
    this.reset();
  }

  public releaseBossIntro(): void {
    this.bossIntroPending = false;
    if (this.boss && !this.boss.dead && this.bossLocked) {
      this.boss.targetable = true;
    }
  }

  public reset(): void {
    this.enemies = [];
    this.boss = null;
    this.bossGateTriggered = false;
    this.bossWarningTimer = 0;
    this.bossLocked = false;
    this.bossDefeated = false;
    this.bossIntroPending = false;
    this.nextId = 1;
    this.populateStage();
  }

  public triggerBossGate(): boolean {
    if (this.bossGateTriggered || this.bossLocked || this.bossDefeated) return false;
    this.bossGateTriggered = true;
    this.bossWarningTimer = BOSS_WARNING_DURATION;
    return true;
  }

  public getRenderData(): EnemyRenderData {
    return {
      enemies: this.enemies,
      boss: this.boss,
      bossGateTriggered: this.bossGateTriggered,
      bossWarningTimer: this.bossWarningTimer,
      bossLocked: this.bossLocked,
      bossDefeated: this.bossDefeated,
    };
  }

  private populateStage(): void {
    const cfg = this.stageConfig;
    const s = cfg.enemyHpScale;

    if (this.stage.layout === 'climb_elevator') {
      this.populateClimbElevator(cfg, s);
      return;
    }
    if (this.stage.layout === 'descent') {
      this.populateDescent(cfg, s);
      return;
    }

    const f = this.stage.floorY;
    const xShift = ((cfg.layoutSeed % 3) - 1) * 18;

    // Section 1: Introductory patrol (x = 600..940)
    this.addTrooper(640 + xShift, f, 540, 820, s);
    this.addDrone(790, f - 135, 650, 920, s);
    this.addShielder(900 - xShift, f - 146, 810, 990, s);

    // Section 2: Multi-tier engagement (x = 1220..1860)
    this.addTrooper(1260 + xShift, f, 1140, 1420, s);
    this.addBomber(1410, f - 165, 1260, 1590, s);
    this.addSniper(1560, f - 148, 1440, 1690, s);
    this.addCharger(1730 - xShift, f, 1600, 1860, s);

    // Section 3: High-speed skyway (x = 2080..2740)
    this.addDrone(2120, f - 140, 2000, 2320, s);
    this.addShielder(2260 + xShift, f, 2120, 2420, s);
    this.addSniper(2480, f - 148, 2350, 2610, s);
    this.addBomber(2620, f - 155, 2480, 2760, s);

    // Section 4: Mid-stage gauntlet + Dark Rival Mid-Boss!
    if (cfg.midBossHero && cfg.midBossName) {
      this.addMidBoss(3260, f, 2940, 3580, cfg.midBossHero, cfg.midBossName, s);
      this.addDrone(3060, f - 158, 2960, 3260, s);
    } else {
      this.addTrooper(3000 + xShift, f, 2880, 3180, s);
      this.addDrone(3140, f - 155, 2980, 3300, s);
      this.addCharger(3320, f - 146, 3190, 3450, s);
      this.addShielder(3480 - xShift, f, 3350, 3620, s);
      this.addBomber(3600, f - 152, 3460, 3740, s);
    }

    // Section 5: Upper citadel / reactor run (x = 3920..4620)
    this.addCharger(3960 + xShift, f, 3840, 4120, s);
    this.addBomber(4140, f - 160, 3980, 4300, s);
    this.addSniper(4320, f - 146, 4190, 4460, s);
    this.addShielder(4520 - xShift, f, 4380, 4660, s);

    // Section 6: Pre-boss vanguard (x = 4860..5400)
    this.addDrone(4900, f - 142, 4760, 5080, s);
    this.addTrooper(5080 + xShift, f, 4950, 5240, s);
    this.addCharger(5290, f, 5160, 5420, s);
    this.addBomber(5380, f - 148, 5220, 5480, s);

    // Stage Boss inside boss arena (x = 6160 = bossArenaStartX + 560)
    this.boss = this.createBoss(this.stage.bossArenaStartX + 560, this.stage.bossFloorY, cfg);
    this.enemies.push(this.boss);
  }

  private populateClimbElevator(cfg: StageConfig, s: number): void {
    // Ascending tower enemies aligned on tiers y=2480..720
    this.addTrooper(860, 2480, 680, 1180, s);
    this.addDrone(540, 2320, 300, 900, s);
    this.addShielder(520, 2260, 220, 860, s);
    this.addBomber(1040, 2100, 740, 1340, s);
    this.addSniper(980, 2040, 680, 1360, s);
    this.addCharger(500, 1820, 180, 840, s);
    if (cfg.midBossHero && cfg.midBossName) {
      this.addMidBoss(820, 1600, 320, 1280, cfg.midBossHero, cfg.midBossName, s);
    }
    this.addShielder(980, 1380, 680, 1380, s);
    this.addBomber(520, 1220, 220, 880, s);
    this.addSniper(460, 1160, 180, 840, s);
    this.addCharger(980, 940, 680, 1360, s);
    this.addDrone(760, 780, 320, 1120, s);
    this.addTrooper(480, 720, 180, 840, s);

    // Summit Boss Arena (y = 500)
    this.boss = this.createBoss(1180, this.stage.bossFloorY, cfg);
    this.enemies.push(this.boss);
  }

  private populateDescent(cfg: StageConfig, s: number): void {
    // Descending shaft enemies aligned on layers y=280..2120
    this.addTrooper(720, 280, 480, 1020, s);
    this.addDrone(1060, 440, 760, 1420, s);
    this.addShielder(1120, 540, 820, 1480, s);
    this.addSniper(560, 800, 160, 820, s);
    this.addBomber(980, 960, 620, 1320, s);
    this.addCharger(1140, 1060, 800, 1480, s);
    this.addTrooper(620, 1320, 240, 840, s);
    if (cfg.midBossHero && cfg.midBossName) {
      this.addMidBoss(780, 1580, 260, 1180, cfg.midBossHero, cfg.midBossName, s);
    }
    this.addShielder(1140, 1860, 840, 1480, s);
    this.addBomber(640, 2000, 300, 1040, s);
    this.addSniper(540, 2120, 180, 820, s);

    // Abyssal Boss Trench (y = 2700)
    this.boss = this.createBoss(1180, this.stage.bossFloorY, cfg);
    this.enemies.push(this.boss);
  }

  private addShielder(x: number, y: number, minX: number, maxX: number, hpScale = 1): Enemy {
    const enemy = this.createEnemyBase({
      kind: 'shielder',
      x,
      y,
      width: 38,
      height: ENEMY_DRAW_HEIGHT + 2,
      hp: Math.round(135 * hpScale),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 2.1 + Math.random() * 0.7,
    });
    enemy.shieldFront = true;
    this.enemies.push(enemy);
    return enemy;
  }

  private addSniper(x: number, y: number, minX: number, maxX: number, hpScale = 1): Enemy {
    const enemy = this.createEnemyBase({
      kind: 'sniper',
      x,
      y,
      width: 34,
      height: 48,
      hp: Math.round(70 * hpScale),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 1.5 + Math.random() * 0.6,
    });
    enemy.aimTimer = 0;
    this.enemies.push(enemy);
    return enemy;
  }

  private addBomber(x: number, y: number, minX: number, maxX: number, hpScale = 1): Enemy {
    const enemy = this.createEnemyBase({
      kind: 'bomber',
      x,
      y,
      width: 44,
      height: 38,
      hp: Math.round(80 * hpScale),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 1.9 + Math.random() * 0.6,
    });
    enemy.hoverBaseY = y;
    enemy.hoverPhase = Math.random() * Math.PI * 2;
    this.enemies.push(enemy);
    return enemy;
  }

  private addCharger(x: number, y: number, minX: number, maxX: number, hpScale = 1): Enemy {
    const enemy = this.createEnemyBase({
      kind: 'charger',
      x,
      y,
      width: 40,
      height: 48,
      hp: Math.round(95 * hpScale),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 1.2 + Math.random() * 0.5,
    });
    enemy.chargeState = 'idle';
    enemy.chargeTimer = 0;
    this.enemies.push(enemy);
    return enemy;
  }

  private addMidBoss(
    x: number,
    y: number,
    minX: number,
    maxX: number,
    heroId: HeroId,
    name: string,
    hpScale = 1,
  ): Enemy {
    const baseHp = Math.round(420 * hpScale);
    const mult = this.getBossHpMultiplier(this.playerCount);
    const enemy = this.createEnemyBase({
      kind: 'miniboss',
      x,
      y,
      width: 44,
      height: 62,
      hp: Math.round(baseHp * mult),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 1.0,
    });
    enemy.baseMaxHp = baseHp;
    enemy.minibossHeroId = heroId;
    enemy.minibossName = name;
    enemy.bossColor = '#ff2858';
    enemy.bossGlow = '#c850ff';
    this.enemies.push(enemy);
    return enemy;
  }

  private addTrooper(x: number, y: number, minX: number, maxX: number, hpScale = 1): Enemy {
    const enemy = this.createEnemyBase({
      kind: 'trooper',
      x,
      y,
      width: 34,
      height: ENEMY_DRAW_HEIGHT, // 54px
      hp: Math.round(85 * hpScale),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 1.1 + Math.random() * 0.8,
    });
    this.enemies.push(enemy);
    return enemy;
  }

  private addDrone(x: number, y: number, minX: number, maxX: number, hpScale = 1): Enemy {
    const enemy = this.createEnemyBase({
      kind: 'drone',
      x,
      y,
      width: 40,
      height: 42,
      hp: Math.round(60 * hpScale),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 1.3 + Math.random() * 0.9,
    });
    enemy.hoverBaseY = y;
    enemy.hoverPhase = Math.random() * Math.PI * 2;
    this.enemies.push(enemy);
    return enemy;
  }

  private createBoss(x: number, y: number, cfg: StageConfig): Enemy {
    const isFinal = cfg.id === 'final';
    const mult = this.getBossHpMultiplier(this.playerCount);
    const minX = this.stage.layout === 'horizontal' ? this.stage.bossArenaStartX + 120 : 160;
    const maxX = this.stage.width - 140;
    const boss = this.createEnemyBase({
      kind: 'boss',
      x,
      y,
      width: isFinal ? 124 : 112,
      height: isFinal ? BOSS_DRAW_HEIGHT + 12 : BOSS_DRAW_HEIGHT,
      hp: Math.round(cfg.bossHp * mult),
      patrolMinX: minX,
      patrolMaxX: maxX,
      fireCooldown: 1.25,
    });
    boss.baseMaxHp = cfg.bossHp;
    boss.targetable = false; // CRITICAL: immune & untargetable until bossLocked && !bossIntroPending
    boss.enraged = false;
    boss.bossPattern = 'gatling';
    boss.bossPatternTimer = 2.6;
    boss.bossBurstCount = 0;
    boss.bossArchetype = cfg.bossArchetype;
    boss.bossName = cfg.bossName;
    boss.bossColor = cfg.bossColor;
    boss.bossGlow = cfg.bossGlow;
    boss.weaknessWeapon = cfg.weaknessWeapon;
    boss.isFinalBoss = isFinal;
    boss.phase = 1;
    return boss;
  }

  private createEnemyBase(opts: {
    kind: EnemyKind;
    x: number;
    y: number;
    width: number;
    height: number;
    hp: number;
    patrolMinX: number;
    patrolMaxX: number;
    fireCooldown: number;
  }): Enemy {
    const enemy: Enemy = {
      id: this.nextId++,
      kind: opts.kind,
      x: opts.x,
      y: opts.y,
      vx: 0,
      vy: 0,
      width: opts.width,
      height: opts.height,
      hp: opts.hp,
      maxHp: opts.hp,
      baseMaxHp: opts.hp,
      facing: -1,
      active: false,
      dead: false,
      targetable: true,
      hitFlashTimer: 0,
      spawnX: opts.x,
      spawnY: opts.y,
      patrolMinX: opts.patrolMinX,
      patrolMaxX: opts.patrolMaxX,
      fireCooldown: opts.fireCooldown,
      animTime: 0,
      hoverBaseY: opts.y,
      hoverPhase: 0,
      takeDamage: (amount: number) => {
        if (enemy.dead) return false;
        // CRITICAL: Boss cannot be damaged before appearing & completing intro cutscene
        if (enemy.kind === 'boss' && (!this.bossLocked || this.bossIntroPending)) return false;
        enemy.hp = Math.max(0, enemy.hp - amount);
        enemy.hitFlashTimer = 0.11;
        if (enemy.hp <= 0) {
          enemy.dead = true;
          this.killedThisTick += 1;
          this.killedEnemiesThisTick.push({ kind: enemy.kind, x: enemy.x, y: enemy.y });
          return true;
        }
        return false;
      },
    };
    return enemy;
  }

  public update(
    dt: number,
    players: PlayerState[],
    activeCameraRects: Rect[],
    combat: CombatSystem,
  ): EnemyUpdateResult {
    this.killedThisTick = 0;
    this.killedEnemiesThisTick = [];
    let bossGateJustTriggered = false;
    let bossMergeEvent: BossMergeEvent | null = null;
    let bossJustDefeated = false;
    let bossPhase2JustTriggered = false;

    const alivePlayers = players.filter((p) => !p.downed);

    // 1. Boss gate detection (horizontal, ascending elevator, or descending shaft)
    if (!this.bossGateTriggered && !this.bossLocked && !this.bossDefeated) {
      const crossed = alivePlayers.some((p) => {
        if (this.stage.layout === 'climb_elevator') return p.y <= this.stage.bossGateY;
        if (this.stage.layout === 'descent') return p.y >= this.stage.bossGateY;
        return p.x >= this.stage.bossGateX;
      });
      if (crossed) {
        this.bossGateTriggered = true;
        this.bossWarningTimer = BOSS_WARNING_DURATION;
        bossGateJustTriggered = true;
      }
    }

    // 2. Boss gate auto-merge countdown (3.0s -> auto-teleport distant allies into boss arena)
    if (this.bossGateTriggered && !this.bossLocked) {
      this.bossWarningTimer = Math.max(0, this.bossWarningTimer - dt);
      if (this.bossWarningTimer <= 0) {
        const teleportPlayers: Array<{ playerId: number; x: number; y: number }> = [];
        players.forEach((p, idx) => {
          const needsWarp =
            this.stage.layout === 'climb_elevator'
              ? p.y > this.stage.bossFloorY + 60
              : this.stage.layout === 'descent'
                ? p.y < this.stage.bossFloorY - 220
                : p.x < this.stage.bossGateX;
          if (needsWarp) {
            teleportPlayers.push({
              playerId: p.id,
              x:
                this.stage.layout === 'horizontal'
                  ? this.stage.bossArenaStartX + 90 + idx * 35
                  : 240 + idx * 52,
              y: this.stage.bossFloorY,
            });
          }
        });
        this.bossLocked = true;
        this.bossIntroPending = true;
        if (this.boss && !this.boss.dead) {
          this.boss.active = true;
          this.boss.targetable = false;
        }
        bossMergeEvent = {
          teleportPlayers,
          bossLocked: true,
        };
      }
    }

    // 3. Update every enemy whose spawn/current position is inside union(activeCameraRects) + margin
    for (const enemy of this.enemies) {
      if (enemy.dead) {
        if (enemy.kind === 'boss' && !this.bossDefeated) {
          this.bossDefeated = true;
          bossJustDefeated = true;
          this.spawnBossDeathExplosions(enemy, combat);
        }
        continue;
      }

      if (enemy.hitFlashTimer > 0) {
        enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
      }

      // Union-of-viewports activation check
      if (!enemy.active) {
        if (enemy.kind === 'boss') {
          if (this.bossLocked || this.isInsideAnyRect(enemy.x, enemy.y - enemy.height * 0.5, activeCameraRects, 80)) {
            enemy.active = true;
          } else {
            continue;
          }
        } else {
          const inView =
            this.isInsideAnyRect(enemy.spawnX, enemy.spawnY - enemy.height * 0.5, activeCameraRects, ACTIVATION_MARGIN) ||
            this.isInsideAnyRect(enemy.x, enemy.y - enemy.height * 0.5, activeCameraRects, ACTIVATION_MARGIN);
          if (!inView) continue;
          enemy.active = true;
        }
      }

      enemy.animTime += dt;
      const target = this.findNearestPlayer(enemy.x, enemy.y - enemy.height * 0.5, alivePlayers);

      if (enemy.kind === 'boss') {
        enemy.targetable = this.bossLocked && !this.bossIntroPending && !enemy.dead;
      }

      if (enemy.kind === 'trooper') {
        this.updateTrooper(dt, enemy, target, combat);
      } else if (enemy.kind === 'drone') {
        this.updateDrone(dt, enemy, target, combat);
      } else if (enemy.kind === 'shielder') {
        this.updateShielder(dt, enemy, target, combat);
      } else if (enemy.kind === 'sniper') {
        this.updateSniper(dt, enemy, target, combat);
      } else if (enemy.kind === 'bomber') {
        this.updateBomber(dt, enemy, target, combat);
      } else if (enemy.kind === 'charger') {
        this.updateCharger(dt, enemy, target, combat);
      } else if (enemy.kind === 'miniboss') {
        this.updateMidBoss(dt, enemy, target, combat);
      } else if (enemy.kind === 'boss') {
        if (this.updateBoss(dt, enemy, target, combat)) {
          bossPhase2JustTriggered = true;
        }
      }
    }

    return {
      bossGateJustTriggered,
      bossMergeEvent,
      bossJustDefeated,
      bossPhase2JustTriggered,
      enemyKilledCount: this.killedThisTick,
      killedEnemies: this.killedEnemiesThisTick,
    };
  }

  private updateShielder(
    dt: number,
    enemy: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): void {
    const speed = 38;
    if (target) {
      const dx = target.x - enemy.x;
      if (Math.abs(dx) > 40) {
        enemy.facing = dx >= 0 ? 1 : -1;
      }
      if (Math.abs(dx) > 160 && Math.abs(dx) < 460) {
        enemy.vx = enemy.facing * speed;
      } else {
        enemy.vx *= 0.8;
      }
    }
    enemy.x = Math.max(enemy.patrolMinX, Math.min(enemy.patrolMaxX, enemy.x + enemy.vx * dt));
    enemy.fireCooldown -= dt;
    if (target && enemy.fireCooldown <= 0 && Math.abs(target.x - enemy.x) < 440) {
      combat.spawnEnemyProjectile({
        ownerId: enemy.id,
        x: enemy.x + enemy.facing * 24,
        y: enemy.y - enemy.height * 0.55,
        vx: enemy.facing * 240,
        vy: 0,
        kind: 'enemy_orb',
        width: 16,
        height: 16,
        damage: 13,
        life: 2.2,
        color: '#38e8ff',
      });
      enemy.fireCooldown = 2.3 + Math.random() * 0.6;
    }
  }

  private updateSniper(
    dt: number,
    enemy: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): void {
    if (!target) return;
    const dx = target.x - enemy.x;
    const dy = target.y - target.height * 0.5 - (enemy.y - enemy.height * 0.68);
    const dist = Math.hypot(dx, dy);
    enemy.facing = dx >= 0 ? 1 : -1;

    if ((enemy.aimTimer ?? 0) > 0) {
      enemy.aimTimer = (enemy.aimTimer ?? 0) - dt;
      enemy.aimTargetX = target.x;
      enemy.aimTargetY = target.y - target.height * 0.5;
      if (enemy.aimTimer <= 0 && dist > 1) {
        const speed = 560;
        combat.spawnEnemyProjectile({
          ownerId: enemy.id,
          x: enemy.x + enemy.facing * 18,
          y: enemy.y - enemy.height * 0.68,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          kind: 'enemy_laser',
          width: 34,
          height: 6,
          damage: 14,
          life: 1.6,
          color: '#ff2858',
        });
        enemy.fireCooldown = 2.4 + Math.random() * 0.7;
      }
      return;
    }

    enemy.fireCooldown -= dt;
    if (enemy.fireCooldown <= 0 && dist < 560) {
      enemy.aimTimer = 0.72;
      enemy.aimTargetX = target.x;
      enemy.aimTargetY = target.y - target.height * 0.5;
    }
  }

  private updateBomber(
    dt: number,
    enemy: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): void {
    const speed = 105;
    enemy.hoverPhase += dt * 2.6;
    enemy.y = enemy.hoverBaseY + Math.sin(enemy.hoverPhase) * 16;
    enemy.x += enemy.facing * speed * dt;
    if (enemy.x <= enemy.patrolMinX) {
      enemy.x = enemy.patrolMinX;
      enemy.facing = 1;
    } else if (enemy.x >= enemy.patrolMaxX) {
      enemy.x = enemy.patrolMaxX;
      enemy.facing = -1;
    }

    enemy.fireCooldown -= dt;
    if (target && enemy.fireCooldown <= 0 && Math.abs(target.x - enemy.x) < 170 && target.y >= enemy.y - 40) {
      combat.spawnEnemyProjectile({
        ownerId: enemy.id,
        x: enemy.x,
        y: enemy.y + 4,
        vx: (Math.random() - 0.5) * 40,
        vy: 230,
        kind: 'enemy_missile',
        width: 14,
        height: 18,
        damage: 15,
        life: 1.9,
        color: '#ff9618',
      });
      enemy.fireCooldown = 2.0 + Math.random() * 0.5;
    }
  }

  private updateCharger(
    dt: number,
    enemy: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): void {
    const state = enemy.chargeState ?? 'idle';
    if (state === 'windup') {
      enemy.chargeTimer = (enemy.chargeTimer ?? 0) - dt;
      enemy.vx = 0;
      if (enemy.chargeTimer <= 0) {
        enemy.chargeState = 'dash';
        enemy.chargeTimer = 0.65;
        combat.spawnRing(enemy.x, enemy.y - 24, 24, '#ffb820', 0.25);
      }
    } else if (state === 'dash') {
      enemy.chargeTimer = (enemy.chargeTimer ?? 0) - dt;
      enemy.x = Math.max(enemy.patrolMinX, Math.min(enemy.patrolMaxX, enemy.x + enemy.facing * 290 * dt));
      if (target && Math.abs(target.x - enemy.x) < 28 && Math.abs(target.y - enemy.y) < 36) {
        if (!target.downed && target.invulnTimer <= 0) {
          target.hp = Math.max(0, target.hp - 14);
          target.invulnTimer = 0.65;
          if (target.hp <= 0) {
            target.downed = true;
            target.downedTimer = 15;
            target.reviveProgress = 0;
          }
          combat.spawnPopup(target.x, target.y - 54, '-14', '#ffb820', 0.95, 'damage');
        }
      }
      if (enemy.chargeTimer <= 0) {
        enemy.chargeState = 'idle';
        enemy.fireCooldown = 1.6;
      }
    } else {
      enemy.fireCooldown -= dt;
      if (target) {
        enemy.facing = target.x >= enemy.x ? 1 : -1;
        if (enemy.fireCooldown <= 0 && Math.abs(target.x - enemy.x) < 380 && Math.abs(target.y - enemy.y) < 90) {
          enemy.chargeState = 'windup';
          enemy.chargeTimer = 0.45;
          return;
        }
      }
      enemy.x += enemy.facing * 52 * dt;
      if (enemy.x <= enemy.patrolMinX) {
        enemy.x = enemy.patrolMinX;
        enemy.facing = 1;
      } else if (enemy.x >= enemy.patrolMaxX) {
        enemy.x = enemy.patrolMaxX;
        enemy.facing = -1;
      }
    }
  }

  private updateMidBoss(
    dt: number,
    enemy: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): void {
    if (!target) return;
    const dx = target.x - enemy.x;
    const dist = Math.abs(dx);
    enemy.facing = dx >= 0 ? 1 : -1;

    // Agile shadow-rival weave movement
    const desiredSpeed = enemy.minibossHeroId === 'kai' ? 175 : enemy.minibossHeroId === 'aegis' ? 105 : 135;
    if (dist > 150 && dist < 560) {
      enemy.x = Math.max(enemy.patrolMinX, Math.min(enemy.patrolMaxX, enemy.x + enemy.facing * desiredSpeed * dt));
    } else if (dist < 85) {
      enemy.x = Math.max(enemy.patrolMinX, Math.min(enemy.patrolMaxX, enemy.x - enemy.facing * desiredSpeed * 0.65 * dt));
    }

    enemy.fireCooldown -= dt;
    if (enemy.fireCooldown <= 0 && dist < 580) {
      const hero = enemy.minibossHeroId ?? 'kai';
      const muzzleX = enemy.x + enemy.facing * 24;
      const muzzleY = enemy.y - enemy.height * 0.56;
      if (hero === 'kai') {
        // 3-way crimson shadow kunai spread
        for (const vy of [-95, 0, 95]) {
          combat.spawnEnemyProjectile({
            ownerId: enemy.id,
            x: muzzleX,
            y: muzzleY,
            vx: enemy.facing * 360,
            vy,
            kind: 'enemy_laser',
            width: 24,
            height: 7,
            damage: 13,
            life: 1.8,
            color: '#ff2858',
          });
        }
        enemy.fireCooldown = 1.25;
      } else if (hero === 'aegis') {
        // Heavy twin barrier orbs
        combat.spawnEnemyProjectile({
          ownerId: enemy.id,
          x: muzzleX,
          y: muzzleY,
          vx: enemy.facing * 260,
          vy: 0,
          kind: 'enemy_orb',
          width: 24,
          height: 24,
          damage: 16,
          life: 2.2,
          color: '#ffaa20',
        });
        enemy.fireCooldown = 1.5;
      } else if (hero === 'luna') {
        // Dual violet star bolts aimed toward player
        const dy = target.y - target.height * 0.5 - muzzleY;
        const d = Math.max(1, Math.hypot(dx, dy));
        for (const off of [-0.18, 0.18]) {
          const ang = Math.atan2(dy / d, dx / d) + off;
          combat.spawnEnemyProjectile({
            ownerId: enemy.id,
            x: muzzleX,
            y: muzzleY,
            vx: Math.cos(ang) * 300,
            vy: Math.sin(ang) * 300,
            kind: 'enemy_orb',
            width: 16,
            height: 16,
            damage: 13,
            life: 2.2,
            color: '#b850ff',
          });
        }
        enemy.fireCooldown = 1.45;
      } else {
        // DARK RAY / DARK IRIS rapid dual pulse
        for (let i = 0; i < 2; i++) {
          combat.spawnEnemyProjectile({
            ownerId: enemy.id,
            x: muzzleX,
            y: muzzleY + (i === 0 ? -10 : 10),
            vx: enemy.facing * (hero === 'iris' ? 380 : 320),
            vy: 0,
            kind: 'enemy_laser',
            width: 26,
            height: 8,
            damage: 12,
            life: 1.9,
            color: '#ff3878',
          });
        }
        enemy.fireCooldown = 1.3;
      }
    }
  }

  private updateTrooper(
    dt: number,
    enemy: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): void {
    const patrolSpeed = 58;
    if (target) {
      const dx = target.x - enemy.x;
      enemy.facing = dx >= 0 ? 1 : -1;
      const dist = Math.abs(dx);
      if (dist > 220 && dist < 520) {
        enemy.vx = enemy.facing * patrolSpeed;
      } else if (dist < 130) {
        enemy.vx = -enemy.facing * patrolSpeed * 0.5;
      } else {
        enemy.vx *= 0.85;
      }
    } else {
      enemy.vx = enemy.facing * patrolSpeed;
    }

    enemy.x += enemy.vx * dt;
    if (enemy.x <= enemy.patrolMinX) {
      enemy.x = enemy.patrolMinX;
      enemy.facing = 1;
    } else if (enemy.x >= enemy.patrolMaxX) {
      enemy.x = enemy.patrolMaxX;
      enemy.facing = -1;
    }

    // Pulse rifle volley (sliceable by RAY!)
    enemy.fireCooldown -= dt;
    if (target && enemy.fireCooldown <= 0 && Math.abs(target.x - enemy.x) < 520) {
      const muzzleX = enemy.x + enemy.facing * 20;
      const muzzleY = enemy.y - enemy.height * 0.62;
      combat.spawnEnemyProjectile({
        ownerId: enemy.id,
        x: muzzleX,
        y: muzzleY,
        vx: enemy.facing * 285,
        vy: 0,
        kind: 'enemy_orb',
        width: 14,
        height: 14,
        damage: 12,
        life: 2.2,
        color: '#ff3b5c',
      });
      enemy.fireCooldown = 1.65 + Math.random() * 0.55;
    }
  }

  private updateDrone(
    dt: number,
    enemy: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): void {
    const hoverSpeed = 88;
    enemy.hoverPhase += dt * 3.1;
    enemy.y = enemy.hoverBaseY + Math.sin(enemy.hoverPhase) * 26;

    enemy.vx = enemy.facing * hoverSpeed;
    enemy.x += enemy.vx * dt;
    if (enemy.x <= enemy.patrolMinX) {
      enemy.x = enemy.patrolMinX;
      enemy.facing = 1;
    } else if (enemy.x >= enemy.patrolMaxX) {
      enemy.x = enemy.patrolMaxX;
      enemy.facing = -1;
    }

    if (target) {
      enemy.facing = target.x >= enemy.x ? 1 : -1;
    }

    // Aimed laser bolt toward nearest player
    enemy.fireCooldown -= dt;
    if (target && enemy.fireCooldown <= 0) {
      const dx = target.x - enemy.x;
      const dy = target.y - target.height * 0.5 - (enemy.y - enemy.height * 0.5);
      const dist = Math.hypot(dx, dy);
      if (dist < 480 && dist > 1) {
        const speed = 320;
        combat.spawnEnemyProjectile({
          ownerId: enemy.id,
          x: enemy.x + enemy.facing * 18,
          y: enemy.y - enemy.height * 0.5,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          kind: 'enemy_laser',
          width: 26,
          height: 8,
          damage: 11,
          life: 2.0,
          color: '#ff4868',
        });
        enemy.fireCooldown = 1.85 + Math.random() * 0.6;
      }
    }
  }

  private updateBoss(
    dt: number,
    boss: Enemy,
    target: PlayerState | null,
    combat: CombatSystem,
  ): boolean {
    // Pause attacks during Boss Intro cutscene until GameEngine calls releaseBossIntro()
    if (this.bossIntroPending) {
      if (target) boss.facing = target.x >= boss.x ? 1 : -1;
      return false;
    }

    let phase2Triggered = false;
    if (!boss.enraged && boss.hp <= boss.maxHp * 0.5) {
      boss.enraged = true;
      boss.phase = 2;
      const label = boss.isFinalBoss ? 'OMEGA OVERDRIVE!' : 'ENRAGED!';
      combat.spawnRing(boss.x, boss.y - boss.height * 0.5, 110, boss.bossGlow ?? '#ff3b5c', 0.65);
      combat.spawnPopup(boss.x, boss.y - boss.height - 22, label, '#ffe040', 1.4, 'sync');
      if (boss.isFinalBoss) {
        phase2Triggered = true;
      }
    }

    const arch: BossArchetype = boss.bossArchetype ?? 'titan';
    const enragedMult = boss.enraged ? (arch === 'omega' ? 1.55 : 1.38) : 1.0;
    const pColor = boss.bossColor ?? '#ff3050';
    const gColor = boss.bossGlow ?? '#ffb860';
    if (target) {
      boss.facing = target.x >= boss.x ? 1 : -1;
    }

    // Archetype-specific movement feel
    const baseSpeed =
      arch === 'shogun' || arch === 'griffon' ? 68 :
      arch === 'phantom_grav' || arch === 'phoenix' ? 54 :
      arch === 'omega' ? 58 : 42;
    const desiredVx = boss.facing * baseSpeed * enragedMult;
    if (target && Math.abs(target.x - boss.x) > 175) {
      boss.vx += (desiredVx - boss.vx) * Math.min(1, dt * 3.2);
    } else {
      boss.vx *= 0.9;
    }
    boss.x = Math.max(boss.patrolMinX, Math.min(boss.patrolMaxX, boss.x + boss.vx * dt));

    boss.bossPatternTimer = (boss.bossPatternTimer ?? 2.5) - dt;
    boss.fireCooldown -= dt;

    const pattern = boss.bossPattern ?? 'gatling';
    const muzzleX = boss.x + boss.facing * 56;
    const muzzleY = boss.y - boss.height * 0.62;

    if (arch === 'omega') {
      // OMEGA SOVEREIGN: majestic 2-phase final boss
      if (pattern === 'gatling' && boss.fireCooldown <= 0) {
        const count = boss.enraged ? 5 : 3;
        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) * 0.5) * 0.19;
          const speed = (boss.enraged ? 410 : 340);
          combat.spawnEnemyProjectile({
            ownerId: boss.id,
            x: muzzleX,
            y: muzzleY,
            vx: boss.facing * Math.cos(spread) * speed,
            vy: Math.sin(spread) * speed,
            kind: 'enemy_laser',
            width: 30,
            height: 12,
            damage: 15,
            life: 2.5,
            color: boss.enraged ? '#ffd838' : '#ff3878',
          });
        }
        boss.fireCooldown = boss.enraged ? 0.52 : 0.72;
      } else if (pattern === 'missiles' && boss.fireCooldown <= 0) {
        const missiles = boss.enraged ? 5 : 3;
        for (let i = 0; i < missiles; i++) {
          combat.spawnEnemyProjectile({
            ownerId: boss.id,
            x: boss.x - boss.facing * 12,
            y: boss.y - boss.height + 16,
            vx: boss.facing * (160 + i * 72),
            vy: -195 + i * 44,
            kind: 'enemy_missile',
            width: 24,
            height: 12,
            damage: 16,
            life: 2.8,
            color: boss.enraged ? '#ff5828' : '#c848ff',
          });
        }
        boss.fireCooldown = boss.enraged ? 0.85 : 1.15;
      } else if (pattern === 'stomp' && boss.fireCooldown <= 0) {
        for (const dir of [-1, 1] as const) {
          combat.spawnEnemyProjectile({
            ownerId: boss.id,
            x: boss.x + dir * 42,
            y: boss.y - 18,
            vx: dir * (boss.enraged ? 390 : 310),
            vy: 0,
            kind: 'enemy_laser',
            width: 52,
            height: 26,
            damage: 18,
            life: 2.4,
            color: boss.enraged ? '#ffe040' : '#ff2860',
          });
        }
        if (boss.enraged) {
          // Bonus aerial ring burst in Phase 2 Overdrive
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI * 2 * k) / 6 + boss.animTime;
            combat.spawnEnemyProjectile({
              ownerId: boss.id,
              x: boss.x,
              y: muzzleY,
              vx: Math.cos(ang) * 240,
              vy: Math.sin(ang) * 240,
              kind: 'enemy_orb',
              width: 16,
              height: 16,
              damage: 14,
              life: 2.5,
              color: '#ff9618',
            });
          }
        }
        combat.spawnRing(boss.x, boss.y - 20, 74, gColor, 0.42);
        boss.fireCooldown = boss.enraged ? 1.0 : 1.35;
      }
    } else if (pattern === 'gatling' && boss.fireCooldown <= 0) {
      const fanCount = arch === 'valkyrie' || arch === 'phoenix' || arch === 'hydra' ? 3 : 2;
      for (let i = 0; i < fanCount; i++) {
        const yOff = (i - (fanCount - 1) * 0.5) * 20;
        const vy = arch === 'phantom_grav' ? Math.sin(boss.animTime * 2 + i) * 70 : (i - (fanCount - 1) * 0.5) * 48;
        combat.spawnEnemyProjectile({
          ownerId: boss.id,
          x: muzzleX,
          y: muzzleY + yOff,
          vx: boss.facing * ((arch === 'recon_titan' ? 280 : 335) * enragedMult),
          vy,
          kind: arch === 'shogun' || arch === 'leviathan' ? 'enemy_laser' : 'enemy_orb',
          width: arch === 'leviathan' ? 38 : 16,
          height: arch === 'leviathan' ? 16 : 16,
          damage: arch === 'recon_titan' ? 11 : 14,
          life: 2.6,
          color: pColor,
        });
      }
      boss.fireCooldown = boss.enraged ? 0.42 : arch === 'recon_titan' ? 0.72 : 0.58;
    } else if (pattern === 'missiles' && boss.fireCooldown <= 0) {
      const count = boss.enraged ? 4 : arch === 'recon_titan' ? 2 : 3;
      for (let i = 0; i < count; i++) {
        combat.spawnEnemyProjectile({
          ownerId: boss.id,
          x: boss.x - boss.facing * 12,
          y: boss.y - boss.height + 14,
          vx: boss.facing * (170 + i * 74),
          vy: -165 + i * 44,
          kind: arch === 'griffon' || arch === 'valkyrie' ? 'enemy_laser' : 'enemy_missile',
          width: 22,
          height: 12,
          damage: 15,
          life: 2.8,
          color: gColor,
        });
      }
      boss.fireCooldown = boss.enraged ? 0.9 : 1.25;
    } else if (pattern === 'stomp' && boss.fireCooldown <= 0) {
      for (const dir of [-1, 1] as const) {
        combat.spawnEnemyProjectile({
          ownerId: boss.id,
          x: boss.x + dir * 40,
          y: boss.y - 16,
          vx: dir * (290 * enragedMult),
          vy: 0,
          kind: 'enemy_laser',
          width: 44,
          height: 22,
          damage: 16,
          life: 2.4,
          color: pColor,
        });
      }
      combat.spawnRing(boss.x, boss.y - 12, 62, gColor, 0.35);
      boss.fireCooldown = boss.enraged ? 1.1 : 1.48;
    }

    if (boss.bossPatternTimer <= 0) {
      const nextMap: Record<BossPattern, BossPattern> = {
        idle: 'gatling',
        gatling: 'missiles',
        missiles: 'stomp',
        stomp: 'gatling',
        barrage: 'stomp',
        dash: 'gatling',
      };
      boss.bossPattern = nextMap[pattern];
      boss.bossPatternTimer = boss.enraged ? 2.1 : 2.8;
      boss.fireCooldown = 0.25;
    }

    return phase2Triggered;
  }

  private spawnBossDeathExplosions(boss: Enemy, combat: CombatSystem): void {
    for (let i = 0; i < 6; i++) {
      const rx = boss.x + (Math.random() - 0.5) * boss.width;
      const ry = boss.y - Math.random() * boss.height;
      combat.spawnRing(rx, ry, 52 + i * 10, i % 2 === 0 ? boss.bossColor ?? '#ff6030' : '#00f0ff', 0.65);
      combat.spawnSparks(rx, ry, 1, 10, '#ffb820');
    }
    const label = `${boss.bossName ?? 'BOSS'} DESTROYED!`;
    combat.spawnPopup(boss.x, boss.y - boss.height - 26, label, '#ffe040', 1.45, 'sync');
  }

  private isInsideAnyRect(x: number, y: number, rects: Rect[], margin: number): boolean {
    for (const r of rects) {
      if (
        x >= r.x - margin &&
        x <= r.x + r.w + margin &&
        y >= r.y - margin &&
        y <= r.y + r.h + margin
      ) {
        return true;
      }
    }
    return false;
  }

  private findNearestPlayer(x: number, y: number, players: PlayerState[]): PlayerState | null {
    let best: PlayerState | null = null;
    let bestDistSq = Infinity;
    for (const p of players) {
      const dx = p.x - x;
      const dy = p.y - p.height * 0.5 - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = p;
      }
    }
    return best;
  }
}

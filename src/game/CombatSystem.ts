import { HeroId, PlayerState, StageLike, WeaponId } from './types';

export type ProjectileOwner = 'player' | 'enemy';

export type ProjectileKind =
  | 'ray_wave'
  | 'ray_crescent'
  | 'axel_plasma'
  | 'axel_charge'
  | 'axel_beam'
  | 'iris_bullet'
  | 'iris_homing'
  | 'kai_kunai'
  | 'kai_shadow_slash'
  | 'aegis_lance'
  | 'aegis_nova'
  | 'luna_star'
  | 'luna_starfall'
  | 'titan_gatling'
  | 'titan_missile'
  | 'titan_shockwave'
  | 'cryo_lance'
  | 'cryo_blizzard'
  | 'volt_bolt'
  | 'volt_thunder'
  | 'venom_orb'
  | 'venom_pool'
  | 'grav_orb'
  | 'grav_vortex'
  | 'solar_flare'
  | 'solar_beam'
  | 'hydro_pulse'
  | 'hydro_wave'
  | 'aero_blade'
  | 'aero_cross'
  | 'enemy_orb'
  | 'enemy_missile'
  | 'enemy_laser';

export type CombatSfxEvent =
  | 'slash'
  | 'crescent'
  | 'buster'
  | 'beam'
  | 'dualGun'
  | 'homing';

export interface CombatEnemyTarget {
  id: number;
  x: number; // center X
  y: number; // bottom Y (feet) or center Y — hitbox helper uses y - height / 2
  width: number;
  height: number;
  hp: number;
  dead?: boolean;
  targetable?: boolean;
  shieldFront?: boolean;
  facing?: 1 | -1;
  weaknessWeapon?: WeaponId | null;
  /** Optional damage callback for Phase 4 EnemySystem integration */
  takeDamage?: (amount: number, sourcePlayerId: number | null, isWarpStrike: boolean) => boolean | void;
}

export interface Projectile {
  id: number;
  owner: ProjectileOwner;
  ownerId: number; // player id (0..3) or enemy id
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
  damage: number;
  pierce: boolean;
  pierceLeft: number; // -1 for infinite pierce
  life: number;
  maxLife: number;
  color: string;
  accentColor: string;
  warpStrike: boolean;
  chargeLevel: number;
  hitIds: Set<number>;
  /** Homing fields (used by IRIS charged electric bolts & missiles) */
  homing: boolean;
  homingSpeed: number;
  homingTurnRate: number;
  wavePhase: number;
  baseY: number;
  /** Optional trailing positions for energy ribbons / electric bolts */
  trail: Array<{ x: number; y: number }>;
  deflected?: boolean;
  /** Extended weapon mechanics */
  boomerang?: boolean;
  returnTimer?: number;
  gravity?: number;
  bounceLeft?: number;
  vortexRadius?: number;
  cancelsEnemyBullets?: boolean;
  chainLeft?: number;
}

export interface SlashArc {
  id: number;
  ownerId: number;
  heroId: HeroId;
  x: number;
  y: number;
  radius: number;
  facing: 1 | -1;
  startAngle: number;
  endAngle: number;
  damage: number;
  life: number;
  maxLife: number;
  color: string;
  accentColor: string;
  warpStrike: boolean;
  chargeLevel: number;
  canDeflect: boolean;
  hitIds: Set<number>;
}

export interface HitSpark {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'ring' | 'muzzle' | 'deflect';
}

export interface DamagePopup {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  kind: 'damage' | 'warp' | 'sync' | 'deflect' | 'charge';
}

export interface EnemyProjectileParams {
  ownerId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind?: 'enemy_orb' | 'enemy_missile' | 'enemy_laser';
  width?: number;
  height?: number;
  damage?: number;
  life?: number;
  color?: string;
}

export type LinkBurstComboId =
  | 'cross_blade_cannon'
  | 'prism_overdrive'
  | 'tempest_phantom'
  | 'crimson_eclipse'
  | 'aegis_bastion'
  | 'astral_nova'
  | 'vanguard_duet'
  | 'double_resonance'
  | 'full_link';

export interface LinkBurstParticipant {
  id: number;
  heroId: HeroId;
  accentColor: string;
  x: number;
  y: number;
}

export interface LinkBurstState {
  comboId: LinkBurstComboId;
  title: string;
  participants: LinkBurstParticipant[];
  timer: number;
  maxTimer: number;
  phase: 'cutin' | 'fire';
  damageApplied: boolean;
  originX: number;
  originY: number;
  facing: 1 | -1;
  multiplier: number;
}

export interface CombatRenderData {
  projectiles: Projectile[];
  slashArcs: SlashArc[];
  hitSparks: HitSpark[];
  damagePopups: DamagePopup[];
  linkGauge: number;
  linkBurst: LinkBurstState | null;
  hitstopTimer: number;
}

const MAX_LINK_GAUGE = 100;
const WARP_STRIKE_DMG_MULT = 1.5;
const SYNC_HIT_WINDOW = 0.65;
const MAX_TRAIL_LENGTH = 8;
const LINK_RANGE = 260;
const LINK_HITSTOP_DURATION = 0.5;
const LINK_FIRE_DURATION = 1.15;
const SIMUL_CHARGE_WINDOW = 0.4;

interface RecentEnemyHit {
  playerId: number;
  time: number;
}

export class CombatSystem {
  public projectiles: Projectile[] = [];
  public slashArcs: SlashArc[] = [];
  public hitSparks: HitSpark[] = [];
  public damagePopups: DamagePopup[] = [];
  public linkGauge = 0;
  public linkGainMult = 1.0;
  public linkBurst: LinkBurstState | null = null;
  public hitstopTimer = 0;

  private nextId = 1;
  private irisShotToggle: Record<number, number> = {};
  private recentHitsByEnemy = new Map<number, RecentEnemyHit[]>();
  private recentFullChargeReleases: Array<{ playerId: number; time: number }> = [];
  private clock = 0;
  private onWeaknessHit: (() => void) | null = null;

  public setOnWeaknessHit(cb: (() => void) | null): void {
    this.onWeaknessHit = cb;
  }

  public reset(): void {
    this.projectiles = [];
    this.slashArcs = [];
    this.hitSparks = [];
    this.damagePopups = [];
    this.linkGauge = 0;
    this.linkBurst = null;
    this.hitstopTimer = 0;
    this.irisShotToggle = {};
    this.recentHitsByEnemy.clear();
    this.recentFullChargeReleases = [];
    this.clock = 0;
  }

  public isHitstop(): boolean {
    return this.hitstopTimer > 0;
  }

  public getLinkGauge(): number {
    return this.linkGauge;
  }

  public addLinkGauge(amount: number): void {
    const scaled = amount > 0 ? amount * this.linkGainMult : amount;
    this.linkGauge = Math.max(0, Math.min(MAX_LINK_GAUGE, this.linkGauge + scaled));
  }

  public fillLinkGauge(): void {
    this.linkGauge = MAX_LINK_GAUGE;
  }

  public consumeLinkGauge(): boolean {
    if (this.linkGauge < MAX_LINK_GAUGE) return false;
    this.linkGauge = 0;
    return true;
  }

  public canTriggerLinkBurst(activator: PlayerState, players: PlayerState[]): boolean {
    if (this.linkGauge < MAX_LINK_GAUGE) return false;
    if (this.linkBurst !== null) return false;
    if (activator.downed) return false;
    const nearby = this.getNearbyLinkParticipants(activator, players);
    return nearby.length >= 2;
  }

  public recordFullChargeRelease(
    player: PlayerState,
    players: PlayerState[],
    enemies: CombatEnemyTarget[] = [],
  ): LinkBurstState | null {
    this.recentFullChargeReleases = this.recentFullChargeReleases.filter(
      (r) => this.clock - r.time <= SIMUL_CHARGE_WINDOW,
    );
    const hasOther = this.recentFullChargeReleases.some((r) => r.playerId !== player.id);
    this.recentFullChargeReleases.push({ playerId: player.id, time: this.clock });
    if (hasOther) {
      return this.tryTriggerLinkBurst(player, players, enemies);
    }
    return null;
  }

  public tryTriggerLinkBurst(
    activator: PlayerState,
    players: PlayerState[],
    enemies: CombatEnemyTarget[] = [],
  ): LinkBurstState | null {
    if (this.linkGauge < MAX_LINK_GAUGE) return null;
    if (this.linkBurst !== null) return null;
    if (activator.downed) return null;

    const participants = this.getNearbyLinkParticipants(activator, players);
    if (participants.length < 2) return null;

    this.linkGauge = 0;
    this.hitstopTimer = LINK_HITSTOP_DURATION;

    const { comboId, title, multiplier } = this.resolveLinkCombo(participants);

    let sumX = 0;
    let sumY = 0;
    for (const p of participants) {
      sumX += p.x;
      sumY += p.y - p.height * 0.5;
    }
    const originX = sumX / participants.length;
    const originY = sumY / participants.length;

    const state: LinkBurstState = {
      comboId,
      title,
      participants: participants.map((p) => ({
        id: p.id,
        heroId: p.heroId,
        accentColor: p.accentColor,
        x: p.x,
        y: p.y - p.height * 0.5,
      })),
      timer: LINK_HITSTOP_DURATION + LINK_FIRE_DURATION,
      maxTimer: LINK_HITSTOP_DURATION + LINK_FIRE_DURATION,
      phase: 'cutin',
      damageApplied: false,
      originX,
      originY,
      facing: activator.facing,
      multiplier,
    };

    this.linkBurst = state;

    // Brief invulnerability for all participating allies
    for (const p of participants) {
      p.invulnTimer = Math.max(p.invulnTimer, 1.8);
      this.spawnRing(p.x, p.y - p.height * 0.5, 36, p.accentColor, 0.45);
    }

    // Store reference to enemies if available for instant visual feedback on cut-in
    if (enemies.length > 0) {
      for (const e of enemies) {
        if (!e.dead && e.hp > 0) {
          this.spawnRing(e.x, e.y - e.height * 0.5, 28, '#00f0ff', 0.42);
        }
      }
    }

    return state;
  }

  private getNearbyLinkParticipants(activator: PlayerState, players: PlayerState[]): PlayerState[] {
    const result: PlayerState[] = [];
    for (const p of players) {
      if (p.downed) continue;
      const dx = p.x - activator.x;
      const dy = p.y - activator.y;
      if (dx * dx + dy * dy <= LINK_RANGE * LINK_RANGE) {
        result.push(p);
      }
    }
    return result;
  }

  private resolveLinkCombo(participants: PlayerState[]): {
    comboId: LinkBurstComboId;
    title: string;
    multiplier: number;
  } {
    if (participants.length >= 3) {
      return {
        comboId: 'full_link',
        title: 'CHROME VANGUARD BURST',
        multiplier: participants.length >= 4 ? 2.2 : 1.5,
      };
    }

    const [a, b] = participants;
    if (a.heroId === b.heroId) {
      return {
        comboId: 'double_resonance',
        title: 'DOUBLE RESONANCE',
        multiplier: 1.25,
      };
    }

    const set = new Set<HeroId>([a.heroId, b.heroId]);
    if (set.has('ray') && set.has('axel')) {
      return {
        comboId: 'cross_blade_cannon',
        title: 'CROSS BLADE CANNON',
        multiplier: 1.35,
      };
    }
    if (set.has('axel') && set.has('iris')) {
      return {
        comboId: 'prism_overdrive',
        title: 'PRISM OVERDRIVE',
        multiplier: 1.35,
      };
    }
    if (set.has('ray') && set.has('iris')) {
      return {
        comboId: 'tempest_phantom',
        title: 'TEMPEST PHANTOM',
        multiplier: 1.35,
      };
    }
    if (set.has('kai') && (set.has('ray') || set.has('iris'))) {
      return {
        comboId: 'crimson_eclipse',
        title: 'CRIMSON ECLIPSE',
        multiplier: 1.4,
      };
    }
    if (set.has('aegis') && (set.has('axel') || set.has('ray'))) {
      return {
        comboId: 'aegis_bastion',
        title: 'AEGIS BASTION NOVA',
        multiplier: 1.4,
      };
    }
    if (set.has('luna') && (set.has('iris') || set.has('aegis') || set.has('kai'))) {
      return {
        comboId: 'astral_nova',
        title: 'ASTRAL STARFALL',
        multiplier: 1.4,
      };
    }
    return {
      comboId: 'vanguard_duet',
      title: 'VANGUARD DUET',
      multiplier: 1.35,
    };
  }

  private applyLinkBurstFire(burst: LinkBurstState, enemies: CombatEnemyTarget[]): void {
    const aliveEnemies = enemies.filter((e) => !e.dead && e.hp > 0 && e.targetable !== false);
    const baseDamage = Math.round(115 * burst.multiplier);
    const ownerId = burst.participants[0]?.id ?? 0;

    // Clear enemy projectiles during burst for dramatic heroic payoff
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].owner === 'enemy') {
        const p = this.projectiles[i];
        this.spawnSparks(p.x, p.y, burst.facing, 4, '#00f0ff');
        this.projectiles.splice(i, 1);
      }
    }

    switch (burst.comboId) {
      case 'cross_blade_cannon': {
        // Mega piercing beam + twin giant cyan crescent waves
        this.projectiles.push({
          id: this.nextId++,
          owner: 'player',
          ownerId,
          heroId: 'axel',
          kind: 'axel_beam',
          x: burst.originX + burst.facing * 260,
          y: burst.originY,
          vx: burst.facing * 120,
          vy: 0,
          width: 560,
          height: 82,
          facing: burst.facing,
          damage: Math.round(baseDamage * 0.9),
          pierce: true,
          pierceLeft: -1,
          life: 0.72,
          maxLife: 0.72,
          color: '#7ef8ff',
          accentColor: '#00f0ff',
          warpStrike: true,
          chargeLevel: 2,
          hitIds: new Set(),
          homing: false,
          homingSpeed: 0,
          homingTurnRate: 0,
          wavePhase: 0,
          baseY: burst.originY,
          trail: [],
        });
        for (const offset of [-30, 30]) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 'player',
            ownerId,
            heroId: 'ray',
            kind: 'ray_crescent',
            x: burst.originX + burst.facing * 40,
            y: burst.originY + offset,
            vx: burst.facing * 680,
            vy: 0,
            width: 56,
            height: 112,
            facing: burst.facing,
            damage: Math.round(baseDamage * 0.65),
            pierce: true,
            pierceLeft: -1,
            life: 1.15,
            maxLife: 1.15,
            color: '#90fcff',
            accentColor: '#10ffb0',
            warpStrike: true,
            chargeLevel: 2,
            hitIds: new Set(),
            homing: false,
            homingSpeed: 0,
            homingTurnRate: 0,
            wavePhase: 0,
            baseY: burst.originY + offset,
            trail: [],
          });
        }
        break;
      }
      case 'prism_overdrive': {
        // Fan of 10 high-output homing electric lasers
        for (let i = 0; i < 10; i++) {
          const angle = -Math.PI * 0.65 + (Math.PI * 1.3 * i) / 9;
          this.projectiles.push({
            id: this.nextId++,
            owner: 'player',
            ownerId,
            heroId: 'iris',
            kind: 'iris_homing',
            x: burst.originX,
            y: burst.originY,
            vx: Math.cos(angle) * 420 * burst.facing,
            vy: Math.sin(angle) * 420,
            width: 24,
            height: 16,
            facing: burst.facing,
            damage: Math.round(baseDamage * 0.55),
            pierce: true,
            pierceLeft: 2,
            life: 2.0,
            maxLife: 2.0,
            color: '#9efcff',
            accentColor: '#10ffb0',
            warpStrike: true,
            chargeLevel: 2,
            hitIds: new Set(),
            homing: true,
            homingSpeed: 680,
            homingTurnRate: 10.5,
            wavePhase: i * 0.9,
            baseY: burst.originY,
            trail: [],
          });
        }
        break;
      }
      case 'tempest_phantom': {
        // Crisscrossing phantom slashes & lightning strikes on all enemies
        for (const enemy of aliveEnemies) {
          this.spawnSparks(enemy.x, enemy.y - enemy.height * 0.5, 1, 14, '#00f0ff');
          this.spawnRing(enemy.x, enemy.y - enemy.height * 0.5, 48, '#ffb820', 0.45);
          this.slashArcs.push({
            id: this.nextId++,
            ownerId,
            heroId: 'ray',
            x: enemy.x,
            y: enemy.y - enemy.height * 0.5,
            radius: 68,
            facing: 1,
            startAngle: -1.4,
            endAngle: 1.4,
            damage: 0,
            life: 0.35,
            maxLife: 0.35,
            color: '#88f8ff',
            accentColor: '#00f0ff',
            warpStrike: true,
            chargeLevel: 2,
            canDeflect: true,
            hitIds: new Set(),
          });
        }
        break;
      }
      case 'crimson_eclipse': {
        for (const offset of [-26, 0, 26]) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 'player',
            ownerId,
            heroId: 'kai',
            kind: 'kai_shadow_slash',
            x: burst.originX + burst.facing * 32,
            y: burst.originY + offset,
            vx: burst.facing * 720,
            vy: offset * 2.2,
            width: 52,
            height: 76,
            facing: burst.facing,
            damage: Math.round(baseDamage * 0.65),
            pierce: true,
            pierceLeft: -1,
            life: 1.05,
            maxLife: 1.05,
            color: '#ff4d6d',
            accentColor: '#ff9eb0',
            warpStrike: true,
            chargeLevel: 2,
            hitIds: new Set(),
            homing: false,
            homingSpeed: 0,
            homingTurnRate: 0,
            wavePhase: 0,
            baseY: burst.originY + offset,
            trail: [],
          });
        }
        this.spawnRing(burst.originX, burst.originY, 130, '#ff4d6d', 0.6);
        break;
      }
      case 'aegis_bastion': {
        this.projectiles.push({
          id: this.nextId++,
          owner: 'player',
          ownerId,
          heroId: 'aegis',
          kind: 'aegis_nova',
          x: burst.originX + burst.facing * 240,
          y: burst.originY,
          vx: burst.facing * 220,
          vy: 0,
          width: 480,
          height: 92,
          facing: burst.facing,
          damage: Math.round(baseDamage * 0.95),
          pierce: true,
          pierceLeft: -1,
          life: 0.72,
          maxLife: 0.72,
          color: '#ffb820',
          accentColor: '#fff0a0',
          warpStrike: true,
          chargeLevel: 2,
          hitIds: new Set(),
          homing: false,
          homingSpeed: 0,
          homingTurnRate: 0,
          wavePhase: 0,
          baseY: burst.originY,
          trail: [],
          cancelsEnemyBullets: true,
        });
        this.spawnRing(burst.originX, burst.originY, 140, '#ffd45a', 0.65);
        break;
      }
      case 'astral_nova': {
        for (let i = 0; i < 8; i++) {
          const target = aliveEnemies.length > 0 ? aliveEnemies[i % aliveEnemies.length] : null;
          const bx = target ? target.x + (i - 3.5) * 18 : burst.originX + burst.facing * (80 + i * 70);
          const by = target ? target.y - target.height * 0.5 - 120 : burst.originY - 120;
          this.projectiles.push({
            id: this.nextId++,
            owner: 'player',
            ownerId,
            heroId: 'luna',
            kind: 'luna_starfall',
            x: bx,
            y: by,
            vx: 0,
            vy: 60,
            width: 34,
            height: 260,
            facing: burst.facing,
            damage: Math.round(baseDamage * 0.55),
            pierce: true,
            pierceLeft: -1,
            life: 0.55,
            maxLife: 0.55,
            color: '#b87aff',
            accentColor: '#f2e4ff',
            warpStrike: true,
            chargeLevel: 2,
            hitIds: new Set(),
            homing: false,
            homingSpeed: 0,
            homingTurnRate: 0,
            wavePhase: 0,
            baseY: by,
            trail: [],
          });
        }
        this.spawnRing(burst.originX, burst.originY, 150, '#b87aff', 0.65);
        break;
      }
      case 'vanguard_duet':
      case 'double_resonance':
      case 'full_link': {
        // Shockwave rings from every participant + massive center burst
        for (const p of burst.participants) {
          this.spawnRing(p.x, p.y, 90, p.accentColor, 0.65);
          this.spawnSparks(p.x, p.y, burst.facing, 12, p.accentColor);
        }
        this.spawnRing(burst.originX, burst.originY, 160, '#ffffff', 0.72);
        break;
      }
    }

    // Apply guaranteed screen/area damage to all alive enemies within generous burst range
    const burstRange = burst.comboId === 'full_link' ? 980 : 680;
    for (const enemy of aliveEnemies) {
      const dx = enemy.x - burst.originX;
      const dy = enemy.y - enemy.height * 0.5 - burst.originY;
      if (dx * dx + dy * dy <= burstRange * burstRange) {
        if (enemy.takeDamage) {
          enemy.takeDamage(baseDamage, ownerId, true);
        } else {
          enemy.hp = Math.max(0, enemy.hp - baseDamage);
        }
        this.spawnSparks(enemy.x, enemy.y - enemy.height * 0.5, burst.facing, 12, '#00f0ff');
        this.spawnPopup(
          enemy.x,
          enemy.y - enemy.height - 16,
          `${baseDamage}!`,
          '#ffe040',
          1.35,
          'sync',
        );
      }
    }
  }

  public spawnPlayerAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel = 0,
    players: PlayerState[] = [],
    enemies: CombatEnemyTarget[] = [],
  ): CombatSfxEvent {
    const isWarpStrike = player.warpStrikeTimer > 0;
    const dmgMult = (isWarpStrike ? WARP_STRIKE_DMG_MULT : 1) * (player.attackDamageMult ?? 1.0);
    const facing = player.facing;
    const centerY = player.y - player.height * 0.56;
    const muzzleX = player.x + facing * 22;

    if (isWarpStrike) {
      this.spawnRing(player.x + facing * 10, centerY, 26, '#00f0ff', 0.28);
      this.spawnPopup(player.x, player.y - player.height - 14, 'WARP STRIKE!', '#00f0ff', 1.05, 'warp');
      this.addLinkGauge(4);
    }

    if (player.equippedWeapon) {
      return this.spawnWeaponAttack(player, attackType, chargeLevel, isWarpStrike, dmgMult, muzzleX, centerY);
    }

    switch (player.heroId) {
      case 'ray':
        return this.spawnRayAttack(player, attackType, chargeLevel, isWarpStrike, dmgMult, muzzleX, centerY);
      case 'axel':
        return this.spawnAxelAttack(player, attackType, chargeLevel, isWarpStrike, dmgMult, muzzleX, centerY);
      case 'iris':
        return this.spawnIrisAttack(player, attackType, chargeLevel, isWarpStrike, dmgMult, muzzleX, centerY);
      case 'kai':
        return this.spawnKaiAttack(player, attackType, chargeLevel, isWarpStrike, dmgMult, muzzleX, centerY);
      case 'aegis':
        return this.spawnAegisAttack(player, attackType, chargeLevel, isWarpStrike, dmgMult, muzzleX, centerY);
      case 'luna':
        return this.spawnLunaAttack(player, attackType, chargeLevel, isWarpStrike, dmgMult, muzzleX, centerY, players, enemies);
    }
  }

  private spawnRayAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel: number,
    isWarpStrike: boolean,
    dmgMult: number,
    muzzleX: number,
    centerY: number,
  ): CombatSfxEvent {
    const facing = player.facing;
    const isCharged = attackType === 'charge' && chargeLevel >= 1;

    // Melee slash arc (can slice & deflect enemy projectiles!)
    const arcRadius = isCharged ? 62 : 48;
    this.slashArcs.push({
      id: this.nextId++,
      ownerId: player.id,
      heroId: 'ray',
      x: player.x + facing * 16,
      y: centerY,
      radius: arcRadius,
      facing,
      startAngle: facing === 1 ? -1.15 : Math.PI - 1.15,
      endAngle: facing === 1 ? 1.15 : Math.PI + 1.15,
      damage: Math.round((isCharged ? 36 : 22) * dmgMult),
      life: isCharged ? 0.22 : 0.16,
      maxLife: isCharged ? 0.22 : 0.16,
      color: isCharged ? '#70f8ff' : '#38dcff',
      accentColor: player.accentColor,
      warpStrike: isWarpStrike,
      chargeLevel: isCharged ? chargeLevel : 0,
      canDeflect: true,
      hitIds: new Set(),
    });

    if (isCharged) {
      // Charged piercing crescent wave
      this.projectiles.push({
        id: this.nextId++,
        owner: 'player',
        ownerId: player.id,
        heroId: 'ray',
        kind: 'ray_crescent',
        x: muzzleX + facing * 10,
        y: centerY,
        vx: facing * 540,
        vy: 0,
        width: 34,
        height: 66,
        facing,
        damage: Math.round((chargeLevel >= 2 ? 52 : 40) * dmgMult),
        pierce: true,
        pierceLeft: -1,
        life: 1.05,
        maxLife: 1.05,
        color: '#60f8ff',
        accentColor: player.accentColor,
        warpStrike: isWarpStrike,
        chargeLevel,
        hitIds: new Set(),
        homing: false,
        homingSpeed: 0,
        homingTurnRate: 0,
        wavePhase: 0,
        baseY: centerY,
        trail: [],
      });
      this.spawnSparks(muzzleX, centerY, facing, 10, player.accentColor);
      return 'crescent';
    }

    // Normal mid-range slash wave
    this.projectiles.push({
      id: this.nextId++,
      owner: 'player',
      ownerId: player.id,
      heroId: 'ray',
      kind: 'ray_wave',
      x: muzzleX + facing * 8,
      y: centerY,
      vx: facing * 430,
      vy: 0,
      width: 22,
      height: 36,
      facing,
      damage: Math.round(16 * dmgMult),
      pierce: isWarpStrike,
      pierceLeft: isWarpStrike ? 3 : 1,
      life: 0.48,
      maxLife: 0.48,
      color: '#40e8ff',
      accentColor: player.accentColor,
      warpStrike: isWarpStrike,
      chargeLevel: 0,
      hitIds: new Set(),
      homing: false,
      homingSpeed: 0,
      homingTurnRate: 0,
      wavePhase: 0,
      baseY: centerY,
      trail: [],
    });
    this.spawnSparks(muzzleX, centerY, facing, 6, player.accentColor);
    return 'slash';
  }

  private spawnAxelAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel: number,
    isWarpStrike: boolean,
    dmgMult: number,
    muzzleX: number,
    centerY: number,
  ): CombatSfxEvent {
    const facing = player.facing;

    if (attackType === 'charge' && chargeLevel >= 2) {
      // Lv2: giant piercing laser beam (1.1s+ charge)
      const beamLength = 420;
      const beamCenterX = muzzleX + facing * (beamLength * 0.5);
      this.projectiles.push({
        id: this.nextId++,
        owner: 'player',
        ownerId: player.id,
        heroId: 'axel',
        kind: 'axel_beam',
        x: beamCenterX,
        y: centerY - 2,
        vx: facing * 120,
        vy: 0,
        width: beamLength,
        height: 44,
        facing,
        damage: Math.round(72 * dmgMult),
        pierce: true,
        pierceLeft: -1,
        life: 0.36,
        maxLife: 0.36,
        color: '#88f4ff',
        accentColor: player.accentColor,
        warpStrike: isWarpStrike,
        chargeLevel: 2,
        hitIds: new Set(),
        homing: false,
        homingSpeed: 0,
        homingTurnRate: 0,
        wavePhase: 0,
        baseY: centerY - 2,
        trail: [],
      });
      this.spawnRing(muzzleX, centerY - 2, 34, '#88f4ff', 0.28);
      this.spawnSparks(muzzleX, centerY - 2, facing, 14, player.accentColor);
      return 'beam';
    }

    if (attackType === 'charge' && chargeLevel >= 1) {
      // Lv1: charged energy shot (0.5s+ charge)
      this.projectiles.push({
        id: this.nextId++,
        owner: 'player',
        ownerId: player.id,
        heroId: 'axel',
        kind: 'axel_charge',
        x: muzzleX + facing * 6,
        y: centerY - 2,
        vx: facing * 620,
        vy: 0,
        width: 34,
        height: 20,
        facing,
        damage: Math.round(34 * dmgMult),
        pierce: isWarpStrike,
        pierceLeft: isWarpStrike ? 4 : 2,
        life: 0.95,
        maxLife: 0.95,
        color: '#50e4ff',
        accentColor: player.accentColor,
        warpStrike: isWarpStrike,
        chargeLevel: 1,
        hitIds: new Set(),
        homing: false,
        homingSpeed: 0,
        homingTurnRate: 0,
        wavePhase: 0,
        baseY: centerY - 2,
        trail: [],
      });
      this.spawnMuzzle(muzzleX, centerY - 2, 16, player.accentColor);
      return 'buster';
    }

    // Normal: rapid plasma shot
    this.projectiles.push({
      id: this.nextId++,
      owner: 'player',
      ownerId: player.id,
      heroId: 'axel',
      kind: 'axel_plasma',
      x: muzzleX + facing * 4,
      y: centerY - 2,
      vx: facing * 680,
      vy: 0,
      width: 22,
      height: 10,
      facing,
      damage: Math.round(14 * dmgMult),
      pierce: isWarpStrike,
      pierceLeft: isWarpStrike ? 2 : 1,
      life: 0.85,
      maxLife: 0.85,
      color: '#48dcff',
      accentColor: player.accentColor,
      warpStrike: isWarpStrike,
      chargeLevel: 0,
      hitIds: new Set(),
      homing: false,
      homingSpeed: 0,
      homingTurnRate: 0,
      wavePhase: 0,
      baseY: centerY - 2,
      trail: [],
    });
    this.spawnMuzzle(muzzleX, centerY - 2, 10, player.accentColor);
    return 'buster';
  }

  private spawnIrisAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel: number,
    isWarpStrike: boolean,
    dmgMult: number,
    muzzleX: number,
    centerY: number,
  ): CombatSfxEvent {
    const facing = player.facing;

    if (attackType === 'charge' && chargeLevel >= 1) {
      // Charged: 4x homing electric bolts
      const offsets = [-30, -10, 10, 30];
      const fanVy = [-190, -75, 75, 190];
      for (let i = 0; i < 4; i++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: 'player',
          ownerId: player.id,
          heroId: 'iris',
          kind: 'iris_homing',
          x: muzzleX + facing * 2,
          y: centerY + offsets[i] * 0.4,
          vx: facing * 340,
          vy: fanVy[i],
          width: 16,
          height: 12,
          facing,
          damage: Math.round((chargeLevel >= 2 ? 24 : 18) * dmgMult),
          pierce: isWarpStrike,
          pierceLeft: isWarpStrike ? 2 : 1,
          life: 1.85,
          maxLife: 1.85,
          color: '#6af4ff',
          accentColor: player.accentColor,
          warpStrike: isWarpStrike,
          chargeLevel,
          hitIds: new Set(),
          homing: true,
          homingSpeed: 540,
          homingTurnRate: 7.5,
          wavePhase: i * 1.45,
          baseY: centerY + offsets[i] * 0.4,
          trail: [],
        });
      }
      this.spawnRing(muzzleX, centerY, 22, '#6af4ff', 0.24);
      this.spawnSparks(muzzleX, centerY, facing, 10, player.accentColor);
      return 'homing';
    }

    // Normal: ultra-fast dual pistol shots (alternating vertical offset)
    const toggle = (this.irisShotToggle[player.id] ?? 0) ^ 1;
    this.irisShotToggle[player.id] = toggle;
    const yOff = toggle === 0 ? -7 : 5;

    this.projectiles.push({
      id: this.nextId++,
      owner: 'player',
      ownerId: player.id,
      heroId: 'iris',
      kind: 'iris_bullet',
      x: muzzleX + facing * 4,
      y: centerY + yOff,
      vx: facing * 820,
      vy: (toggle === 0 ? -1 : 1) * 14,
      width: 18,
      height: 6,
      facing,
      damage: Math.round(9 * dmgMult),
      pierce: isWarpStrike,
      pierceLeft: isWarpStrike ? 2 : 1,
      life: 0.72,
      maxLife: 0.72,
      color: '#5ef2ff',
      accentColor: player.accentColor,
      warpStrike: isWarpStrike,
      chargeLevel: 0,
      hitIds: new Set(),
      homing: false,
      homingSpeed: 0,
      homingTurnRate: 0,
      wavePhase: 0,
      baseY: centerY + yOff,
      trail: [],
    });
    this.spawnMuzzle(muzzleX, centerY + yOff, 8, player.accentColor);
    return 'dualGun';
  }

  /** KAI: rapid 3-way kunai fan / piercing Shadow Phantom Slash Wave */
  private spawnKaiAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel: number,
    isWarpStrike: boolean,
    dmgMult: number,
    muzzleX: number,
    centerY: number,
  ): CombatSfxEvent {
    const facing = player.facing;
    if (attackType === 'charge' && chargeLevel >= 1) {
      const dmg = Math.round((chargeLevel >= 2 ? 56 : 42) * dmgMult);
      const slash = this.makePlayerProjectile(
        player,
        'kai_shadow_slash',
        muzzleX + facing * 12,
        centerY,
        facing * 690,
        0,
        44,
        74,
        dmg,
        0.92,
        '#ff4d6d',
        isWarpStrike,
        chargeLevel,
        -1,
      );
      slash.accentColor = '#ff9eb0';
      slash.facing = facing;
      this.spawnSparks(muzzleX, centerY, facing, 12, '#ff4d6d');
      this.spawnRing(muzzleX, centerY, 32, '#ff4d6d', 0.25);
      return 'crescent';
    }

    // Normal: 3-way rapid kunai fan
    for (const vy of [-110, 0, 110]) {
      const kunai = this.makePlayerProjectile(
        player,
        'kai_kunai',
        muzzleX + facing * 4,
        centerY,
        facing * 720,
        vy,
        24,
        8,
        Math.round(9 * dmgMult),
        0.58,
        '#ff4d6d',
        isWarpStrike,
        0,
        isWarpStrike ? 2 : 1,
      );
      kunai.accentColor = '#ffb0c0';
      kunai.facing = facing;
    }
    this.spawnMuzzle(muzzleX, centerY, 9, '#ff4d6d');
    return 'slash';
  }

  /** AEGIS: wide Guard-Lance thrust (deflects bullets) / Aegis Nova Mega Lance + 1.0s shield */
  private spawnAegisAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel: number,
    isWarpStrike: boolean,
    dmgMult: number,
    muzzleX: number,
    centerY: number,
  ): CombatSfxEvent {
    const facing = player.facing;
    const isCharged = attackType === 'charge' && chargeLevel >= 1;

    // Front shield/lance arc that slices & blocks enemy projectiles
    this.slashArcs.push({
      id: this.nextId++,
      ownerId: player.id,
      heroId: 'aegis',
      x: player.x + facing * 20,
      y: centerY,
      radius: isCharged ? 66 : 54,
      facing,
      startAngle: facing === 1 ? -1.25 : Math.PI - 1.25,
      endAngle: facing === 1 ? 1.25 : Math.PI + 1.25,
      damage: Math.round((isCharged ? 40 : 24) * dmgMult),
      life: isCharged ? 0.24 : 0.18,
      maxLife: isCharged ? 0.24 : 0.18,
      color: '#ffb820',
      accentColor: '#fff0a0',
      warpStrike: isWarpStrike,
      chargeLevel: isCharged ? chargeLevel : 0,
      canDeflect: true,
      hitIds: new Set(),
    });

    if (isCharged) {
      // Personal Aegis Shield (1.0s invulnerability)
      player.invulnTimer = Math.max(player.invulnTimer, 1.0);
      const dmg = Math.round((chargeLevel >= 2 ? 68 : 48) * dmgMult);
      const nova = this.makePlayerProjectile(
        player,
        'aegis_nova',
        muzzleX + facing * 26,
        centerY,
        facing * 420,
        0,
        120,
        62,
        dmg,
        0.78,
        '#ffb820',
        isWarpStrike,
        chargeLevel,
        -1,
      );
      nova.accentColor = '#fff2b0';
      nova.facing = facing;
      nova.cancelsEnemyBullets = true;
      this.spawnRing(player.x, centerY, 44, '#ffb820', 0.36);
      this.spawnPopup(player.x, player.y - player.height - 14, 'SHIELD!', '#ffd858', 0.95, 'deflect');
      return 'beam';
    }

    const lance = this.makePlayerProjectile(
      player,
      'aegis_lance',
      muzzleX + facing * 10,
      centerY,
      facing * 480,
      0,
      36,
      20,
      Math.round(16 * dmgMult),
      0.34,
      '#ffb820',
      isWarpStrike,
      0,
      isWarpStrike ? 3 : 2,
    );
    lance.accentColor = '#ffe898';
    lance.facing = facing;
    this.spawnSparks(muzzleX, centerY, facing, 7, '#ffb820');
    return 'slash';
  }

  /** LUNA: twin homing Starlight Orbs / Astral Starfall Barrage (5 beams + heal allies in 180px) */
  private spawnLunaAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel: number,
    isWarpStrike: boolean,
    dmgMult: number,
    muzzleX: number,
    centerY: number,
    players: PlayerState[],
    enemies: CombatEnemyTarget[],
  ): CombatSfxEvent {
    const facing = player.facing;
    if (attackType === 'charge' && chargeLevel >= 1) {
      const aliveEnemies = enemies.filter((e) => !e.dead && e.hp > 0 && e.targetable !== false);
      const dmg = Math.round((chargeLevel >= 2 ? 36 : 26) * dmgMult);
      for (let i = 0; i < 5; i++) {
        const target = aliveEnemies.length > 0 ? aliveEnemies[i % aliveEnemies.length] : null;
        const bx = target
          ? target.x + (i - 2) * 14
          : player.x + facing * (95 + i * 72);
        const by = target ? target.y - target.height * 0.5 - 110 : player.y - 140;
        const beam = this.makePlayerProjectile(
          player,
          'luna_starfall',
          bx,
          by,
          0,
          45,
          28,
          240,
          dmg,
          0.46,
          '#b87aff',
          isWarpStrike,
          chargeLevel,
          -1,
        );
        beam.accentColor = '#f2e4ff';
        beam.facing = facing;
      }

      // Heal alive allies within 180px by +10 HP
      for (const ally of players) {
        if (ally.downed) continue;
        const dist = Math.hypot(ally.x - player.x, ally.y - player.y);
        if (dist <= 180) {
          ally.hp = Math.min(ally.maxHp, ally.hp + 10);
          this.spawnPopup(ally.x, ally.y - ally.height - 10, '+10 HP', '#32ff88', 1.0, 'sync');
          this.spawnRing(ally.x, ally.y - ally.height * 0.5, 28, '#32ff88', 0.35);
        }
      }
      this.spawnRing(player.x, centerY, 48, '#b87aff', 0.4);
      return 'homing';
    }

    // Normal: twin homing Starlight Orbs
    for (const vy of [-130, 130]) {
      const orb = this.makePlayerProjectile(
        player,
        'luna_star',
        muzzleX + facing * 4,
        centerY + (vy < 0 ? -8 : 8),
        facing * 420,
        vy,
        16,
        16,
        Math.round(11 * dmgMult),
        1.55,
        '#b87aff',
        isWarpStrike,
        0,
        isWarpStrike ? 2 : 1,
      );
      orb.accentColor = '#f2e4ff';
      orb.homing = true;
      orb.homingSpeed = 520;
      orb.homingTurnRate = 6.2;
      orb.wavePhase = vy < 0 ? 0 : Math.PI;
    }
    this.spawnMuzzle(muzzleX, centerY, 10, '#c898ff');
    return 'homing';
  }

  private weaponShotCount: Record<number, number> = {};

  private makePlayerProjectile(
    player: PlayerState,
    kind: ProjectileKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    w: number,
    h: number,
    damage: number,
    life: number,
    color: string,
    isWarpStrike: boolean,
    chargeLevel: number,
    pierceLeft: number,
    weaponId?: WeaponId,
  ): Projectile {
    const p: Projectile = {
      id: this.nextId++, owner: 'player', ownerId: player.id, heroId: player.heroId, weaponId, kind,
      x, y, vx, vy, width: w, height: h, facing: vx >= 0 ? 1 : -1, damage,
      pierce: pierceLeft < 0, pierceLeft, life, maxLife: life, color, accentColor: player.accentColor,
      warpStrike: isWarpStrike, chargeLevel, hitIds: new Set(), homing: false, homingSpeed: 0,
      homingTurnRate: 0, wavePhase: 0, baseY: y, trail: [],
    };
    this.projectiles.push(p);
    return p;
  }

  /** All 8 boss reward sub-weapon fire patterns (normal + charge) */
  private spawnWeaponAttack(
    player: PlayerState,
    attackType: 'normal' | 'charge',
    chargeLevel: number,
    isWarpStrike: boolean,
    dmgMult: number,
    muzzleX: number,
    centerY: number,
  ): CombatSfxEvent {
    const weaponId = player.equippedWeapon;
    if (!weaponId) return 'buster';
    const facing = player.facing;
    const isCharge = attackType === 'charge' && chargeLevel >= 1;
    const pierceBonus = isWarpStrike ? 2 : 1;

    switch (weaponId) {
      case 'titan_arsenal': {
        if (isCharge) {
          const dmg = Math.round((chargeLevel >= 2 ? 46 : 32) * dmgMult);
          for (const dir of [1, -1] as const) {
            const sw = this.makePlayerProjectile(
              player, 'titan_shockwave', player.x + dir * 20, player.y - 14, dir * 420, 0,
              chargeLevel >= 2 ? 40 : 30, chargeLevel >= 2 ? 34 : 26, dmg, 0.85, '#ff7a2a', isWarpStrike, chargeLevel, -1, weaponId,
            );
            sw.facing = dir;
          }
          this.spawnRing(player.x, player.y - 6, chargeLevel >= 2 ? 70 : 52, '#ffb347', 0.35);
          this.spawnSparks(player.x, player.y - 4, 1, 8, '#ff7a2a');
          this.spawnSparks(player.x, player.y - 4, -1, 8, '#ff7a2a');
          return 'beam';
        }
        const n = (this.weaponShotCount[player.id] ?? 0) + 1;
        this.weaponShotCount[player.id] = n;
        for (let i = 0; i < 3; i++) {
          this.makePlayerProjectile(
            player, 'titan_gatling', muzzleX + facing * (4 + i * 10), centerY - 2 + (i - 1) * 3,
            facing * (760 + i * 30), (i - 1) * 26, 14, 6, Math.round(7 * dmgMult), 0.6, '#ffd060',
            isWarpStrike, 0, pierceBonus, weaponId,
          );
        }
        this.spawnMuzzle(muzzleX, centerY - 2, 10, '#ffb347');
        if (n % 3 === 0) {
          for (let i = 0; i < 2; i++) {
            const m = this.makePlayerProjectile(
              player, 'titan_missile', player.x - facing * 4, player.y - player.height - 2,
              facing * (140 + i * 40), -300 + i * 60, 14, 8, Math.round(14 * dmgMult), 1.7, '#ff5a2a',
              isWarpStrike, 0, pierceBonus, weaponId,
            );
            m.homing = true;
            m.homingSpeed = 430;
            m.homingTurnRate = 4.2;
            m.wavePhase = i * 1.6;
          }
          return 'homing';
        }
        return 'buster';
      }

      case 'cryo_lance': {
        if (isCharge) {
          // Piercing Glacier Lance + ice shards
          const dmg = Math.round((chargeLevel >= 2 ? 58 : 42) * dmgMult);
          const lance = this.makePlayerProjectile(
            player, 'cryo_blizzard', muzzleX + facing * 14, centerY, facing * 660, 0,
            64, 30, dmg, 1.05, '#a8f4ff', isWarpStrike, chargeLevel, -1, weaponId,
          );
          lance.accentColor = '#38d8ff';
          for (const vy of [-110, 110]) {
            const s = this.makePlayerProjectile(
              player, 'cryo_lance', muzzleX, centerY, facing * 560, vy, 30, 10, Math.round(18 * dmgMult), 0.72, '#38d8ff',
              isWarpStrike, 0, 2, weaponId,
            );
            s.accentColor = '#d0f8ff';
          }
          this.spawnRing(muzzleX, centerY, 34, '#b8f4ff', 0.3);
          return 'crescent';
        }
        // Fast piercing ice spear
        const spear = this.makePlayerProjectile(
          player, 'cryo_lance', muzzleX + facing * 6, centerY, facing * 740, 0,
          36, 10, Math.round(18 * dmgMult), 0.85, '#38d8ff', isWarpStrike, 0, 3, weaponId,
        );
        spear.accentColor = '#c8f6ff';
        this.spawnMuzzle(muzzleX, centerY, 10, '#88ecff');
        return 'buster';
      }

      case 'volt_chain': {
        if (isCharge) {
          // Vertical sky-to-floor thunder pillars forward
          const dmg = Math.round((chargeLevel >= 2 ? 52 : 38) * dmgMult);
          const count = chargeLevel >= 2 ? 4 : 3;
          for (let i = 0; i < count; i++) {
            const px = player.x + facing * (75 + i * 95);
            const bolt = this.makePlayerProjectile(
              player, 'volt_thunder', px, player.y - 125, 0, 0,
              28, 250, dmg, 0.38, '#ffd838', isWarpStrike, chargeLevel, -1, weaponId,
            );
            bolt.facing = facing;
            bolt.accentColor = '#fff6a8';
            this.spawnSparks(px, player.y - 12, facing, 8, '#ffe860');
          }
          this.spawnRing(player.x + facing * 120, player.y - 24, 52, '#fff6a8', 0.35);
          return 'homing';
        }
        // Chaining lightning orb (slight homing + bounces to another target)
        const orb = this.makePlayerProjectile(
          player, 'volt_bolt', muzzleX + facing * 4, centerY, facing * 580, 0,
          18, 18, Math.round(15 * dmgMult), 1.05, '#ffd838', isWarpStrike, 0, 1, weaponId,
        );
        orb.accentColor = '#fff8b0';
        orb.homing = true;
        orb.homingSpeed = 580;
        orb.homingTurnRate = 3.2;
        orb.chainLeft = 2;
        this.spawnMuzzle(muzzleX, centerY, 11, '#fff078');
        return 'dualGun';
      }

      case 'venom_burst': {
        if (isCharge) {
          // Triple arcing acid bombs that leave lingering venom pools
          const dmg = Math.round((chargeLevel >= 2 ? 32 : 24) * dmgMult);
          for (let i = 0; i < 3; i++) {
            const orb = this.makePlayerProjectile(
              player, 'venom_orb', muzzleX, centerY - 6, facing * (250 + i * 110), -230 - i * 30,
              20, 20, dmg, 1.35, '#52e84a', isWarpStrike, chargeLevel, 1, weaponId,
            );
            orb.accentColor = '#b6ff9a';
            orb.gravity = 640;
            orb.bounceLeft = 2;
          }
          this.spawnSparks(muzzleX, centerY, facing, 10, '#62f058');
          return 'homing';
        }
        const orb = this.makePlayerProjectile(
          player, 'venom_orb', muzzleX, centerY - 4, facing * 390, -140,
          16, 16, Math.round(16 * dmgMult), 1.25, '#52e84a', isWarpStrike, 0, 1, weaponId,
        );
        orb.accentColor = '#b6ff9a';
        orb.gravity = 560;
        orb.bounceLeft = 2;
        this.spawnMuzzle(muzzleX, centerY, 10, '#88ff78');
        return 'buster';
      }

      case 'grav_vortex': {
        if (isCharge) {
          // Giant black hole vortex pulling enemies & enemy bullets
          const dmg = Math.round((chargeLevel >= 2 ? 26 : 18) * dmgMult);
          const vortex = this.makePlayerProjectile(
            player, 'grav_vortex', muzzleX + facing * 72, centerY, facing * 75, 0,
            68, 68, dmg, 1.65, '#a855ff', isWarpStrike, chargeLevel, -1, weaponId,
          );
          vortex.accentColor = '#e2b8ff';
          vortex.vortexRadius = 210;
          vortex.cancelsEnemyBullets = true;
          this.spawnRing(muzzleX + facing * 72, centerY, 48, '#c880ff', 0.4);
          return 'beam';
        }
        const orb = this.makePlayerProjectile(
          player, 'grav_orb', muzzleX + facing * 8, centerY, facing * 280, 0,
          28, 28, Math.round(17 * dmgMult), 1.15, '#a855ff', isWarpStrike, 0, -1, weaponId,
        );
        orb.accentColor = '#e2b8ff';
        orb.vortexRadius = 115;
        this.spawnMuzzle(muzzleX, centerY, 12, '#c880ff');
        return 'buster';
      }

      case 'plasma_nova': {
        if (isCharge) {
          // Blazing solar corona beam
          const beamLen = 400;
          const beam = this.makePlayerProjectile(
            player, 'solar_beam', muzzleX + facing * (beamLen * 0.5), centerY, facing * 120, 0,
            beamLen, 42, Math.round((chargeLevel >= 2 ? 68 : 48) * dmgMult), 0.36, '#ff9618',
            isWarpStrike, chargeLevel, -1, weaponId,
          );
          beam.accentColor = '#ffe07a';
          beam.facing = facing;
          this.spawnRing(muzzleX, centerY, 38, '#ffd058', 0.3);
          this.spawnSparks(muzzleX, centerY, facing, 14, '#ff9618');
          return 'beam';
        }
        // Fan of 3 solar plasma flares
        for (const vy of [-105, 0, 105]) {
          const flare = this.makePlayerProjectile(
            player, 'solar_flare', muzzleX + facing * 4, centerY, facing * 600, vy,
            18, 14, Math.round(12 * dmgMult), 0.78, '#ff9618', isWarpStrike, 0, pierceBonus, weaponId,
          );
          flare.accentColor = '#ffe07a';
        }
        this.spawnMuzzle(muzzleX, centerY, 13, '#ffd058');
        return 'buster';
      }

      case 'hydro_pulse': {
        if (isCharge) {
          // Giant piercing tidal wave that erases enemy projectiles
          const wave = this.makePlayerProjectile(
            player, 'hydro_wave', muzzleX + facing * 16, player.y - 42, facing * 430, 0,
            52, 86, Math.round((chargeLevel >= 2 ? 52 : 38) * dmgMult), 1.15, '#1e90ff',
            isWarpStrike, chargeLevel, -1, weaponId,
          );
          wave.accentColor = '#9ee0ff';
          wave.cancelsEnemyBullets = true;
          this.spawnRing(muzzleX, centerY, 40, '#60c8ff', 0.32);
          return 'crescent';
        }
        // Pressurized water pulse cancelling enemy bullets
        const pulse = this.makePlayerProjectile(
          player, 'hydro_pulse', muzzleX + facing * 8, centerY, facing * 540, 0,
          28, 22, Math.round(16 * dmgMult), 0.85, '#1e90ff', isWarpStrike, 0, 2, weaponId,
        );
        pulse.accentColor = '#9ee0ff';
        pulse.cancelsEnemyBullets = true;
        this.spawnMuzzle(muzzleX, centerY, 11, '#70d0ff');
        return 'buster';
      }

      case 'aero_blade': {
        if (isCharge) {
          // 4-way cyclone cross-slash boomerang blades
          const dmg = Math.round((chargeLevel >= 2 ? 34 : 24) * dmgMult);
          const dirs = [
            { vx: 520, vy: 0 },
            { vx: -520, vy: 0 },
            { vx: 380, vy: -320 },
            { vx: 380, vy: 320 },
          ];
          for (const d of dirs) {
            const blade = this.makePlayerProjectile(
              player, 'aero_cross', player.x + facing * 12, centerY, d.vx * facing, d.vy,
              30, 30, dmg, 1.05, '#20f0b0', isWarpStrike, chargeLevel, -1, weaponId,
            );
            blade.accentColor = '#b0ffe4';
            blade.boomerang = true;
            blade.returnTimer = 0.34;
          }
          this.spawnRing(player.x, centerY, 42, '#70ffd0', 0.3);
          return 'slash';
        }
        // Boomerang vacuum wind blade
        const blade = this.makePlayerProjectile(
          player, 'aero_blade', muzzleX + facing * 6, centerY, facing * 620, 0,
          26, 26, Math.round(15 * dmgMult), 1.05, '#20f0b0', isWarpStrike, 0, -1, weaponId,
        );
        blade.accentColor = '#b0ffe4';
        blade.boomerang = true;
        blade.returnTimer = 0.32;
        this.spawnMuzzle(muzzleX, centerY, 10, '#70ffd0');
        return 'slash';
      }
    }
  }

  public spawnEnemyProjectile(params: EnemyProjectileParams): Projectile {
    const kind = params.kind ?? 'enemy_orb';
    const proj: Projectile = {
      id: this.nextId++,
      owner: 'enemy',
      ownerId: params.ownerId,
      kind,
      x: params.x,
      y: params.y,
      vx: params.vx,
      vy: params.vy,
      width: params.width ?? (kind === 'enemy_laser' ? 38 : 16),
      height: params.height ?? (kind === 'enemy_laser' ? 10 : 16),
      facing: params.vx >= 0 ? 1 : -1,
      damage: params.damage ?? 12,
      pierce: false,
      pierceLeft: 1,
      life: params.life ?? 2.8,
      maxLife: params.life ?? 2.8,
      color: params.color ?? '#ff3b5c',
      accentColor: '#ff96a8',
      warpStrike: false,
      chargeLevel: 0,
      hitIds: new Set(),
      homing: false,
      homingSpeed: 0,
      homingTurnRate: 0,
      wavePhase: 0,
      baseY: params.y,
      trail: [],
    };
    this.projectiles.push(proj);
    return proj;
  }

  public update(
    dt: number,
    players: PlayerState[],
    stage: StageLike,
    enemies: CombatEnemyTarget[] = [],
  ): void {
    this.clock += dt;
    this.pruneRecentHits();

    // Active Link Burst progression (cut-in hitstop -> fire phase)
    if (this.linkBurst) {
      this.linkBurst.timer -= dt;
      // Keep participant coordinates synced for glowing link lines
      for (const part of this.linkBurst.participants) {
        const pl = players.find((p) => p.id === part.id);
        if (pl) {
          part.x = pl.x;
          part.y = pl.y - pl.height * 0.5;
        }
      }
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        if (this.hitstopTimer <= 0 && !this.linkBurst.damageApplied) {
          this.linkBurst.phase = 'fire';
          this.linkBurst.damageApplied = true;
          this.applyLinkBurstFire(this.linkBurst, enemies);
        }
        return;
      }
      if (this.linkBurst.timer <= 0) {
        this.linkBurst = null;
      }
    } else if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    const aliveEnemies = enemies.filter((e) => !e.dead && e.hp > 0 && e.targetable !== false);

    // 1. Update slash arcs (follow owner slightly & slice enemy projectiles!)
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const arc = this.slashArcs[i];
      arc.life -= dt;
      if (arc.life <= 0) {
        this.slashArcs.splice(i, 1);
        continue;
      }

      const owner = players.find((p) => p.id === arc.ownerId);
      if (owner) {
        arc.x = owner.x + arc.facing * 18;
        arc.y = owner.y - owner.height * 0.56;
      }

      // Slice/deflect enemy projectiles inside the arc
      if (arc.canDeflect) {
        for (let j = this.projectiles.length - 1; j >= 0; j--) {
          const p = this.projectiles[j];
          if (p.owner !== 'enemy') continue;
          const dx = p.x - arc.x;
          const dy = p.y - arc.y;
          const distSq = dx * dx + dy * dy;
          const reach = arc.radius + Math.max(p.width, p.height) * 0.5;
          if (distSq <= reach * reach) {
            this.spawnSparks(p.x, p.y, arc.facing, 8, '#00f0ff');
            this.spawnRing(p.x, p.y, 18, '#70f8ff', 0.2);
            this.spawnPopup(p.x, p.y - 12, 'SLICE!', '#70f8ff', 0.9, 'deflect');
            this.addLinkGauge(3);
            this.projectiles.splice(j, 1);
          }
        }
      }

      // Melee hits against enemies (Phase 4 ready)
      for (const enemy of aliveEnemies) {
        if (arc.hitIds.has(enemy.id)) continue;
        const ex = enemy.x;
        const ey = enemy.y - enemy.height * 0.5;
        const dx = ex - arc.x;
        const dy = ey - arc.y;
        const reach = arc.radius + Math.max(enemy.width, enemy.height) * 0.45;
        if (dx * dx + dy * dy <= reach * reach) {
          arc.hitIds.add(enemy.id);
          this.applyHitToEnemy(enemy, arc.damage, arc.ownerId, arc.warpStrike, arc.accentColor);
        }
      }
    }

    // 2. Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Trail capture for ribbons / homing bolts / boomerang blades
      if (
        p.homing ||
        p.boomerang ||
        p.kind === 'ray_crescent' ||
        p.kind === 'axel_charge' ||
        p.kind === 'kai_shadow_slash' ||
        p.kind === 'aegis_nova' ||
        p.kind === 'luna_star' ||
        p.kind === 'cryo_blizzard' ||
        p.kind === 'hydro_wave'
      ) {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > MAX_TRAIL_LENGTH) {
          p.trail.shift();
        }
      }

      // Gravity + bouncing venom orbs spawning acid pools
      if (p.gravity && p.gravity > 0) {
        p.vy += p.gravity * dt;
        if (p.y + p.height * 0.5 >= stage.floorY && p.vy > 0) {
          p.y = stage.floorY - p.height * 0.5;
          if ((p.bounceLeft ?? 0) > 0) {
            p.bounceLeft = (p.bounceLeft ?? 1) - 1;
            p.vy = -Math.abs(p.vy) * 0.55;
            p.vx *= 0.85;
            // Spawn lingering corrosive pool on bounce
            if (p.kind === 'venom_orb') {
              this.projectiles.push({
                id: this.nextId++,
                owner: 'player',
                ownerId: p.ownerId,
                heroId: p.heroId,
                weaponId: p.weaponId,
                kind: 'venom_pool',
                x: p.x,
                y: stage.floorY - 10,
                vx: 0,
                vy: 0,
                width: 64,
                height: 20,
                facing: 1,
                damage: Math.max(8, Math.round(p.damage * 0.55)),
                pierce: true,
                pierceLeft: -1,
                life: 1.5,
                maxLife: 1.5,
                color: '#52e84a',
                accentColor: '#b6ff9a',
                warpStrike: p.warpStrike,
                chargeLevel: 0,
                hitIds: new Set(),
                homing: false,
                homingSpeed: 0,
                homingTurnRate: 0,
                wavePhase: 0,
                baseY: stage.floorY - 10,
                trail: [],
              });
            }
          } else {
            p.life = 0;
          }
        }
      }

      // Boomerang return steering (AERO BLADE)
      if (p.boomerang) {
        p.returnTimer = (p.returnTimer ?? 0) - dt;
        if (p.returnTimer <= 0) {
          const owner = players.find((pl) => pl.id === p.ownerId);
          if (owner) {
            const dx = owner.x - p.x;
            const dy = owner.y - owner.height * 0.5 - p.y;
            const d = Math.hypot(dx, dy);
            if (d > 1) {
              p.vx += ((dx / d) * 700 - p.vx) * Math.min(1, dt * 8);
              p.vy += ((dy / d) * 700 - p.vy) * Math.min(1, dt * 8);
              p.facing = p.vx >= 0 ? 1 : -1;
            }
          }
        }
      }

      // Gravity vortex pull (GRAV VORTEX)
      if (p.vortexRadius && p.vortexRadius > 0) {
        const pullR = p.vortexRadius;
        for (const e of aliveEnemies) {
          const dx = p.x - e.x;
          const dy = p.y - (e.y - e.height * 0.5);
          const dist = Math.hypot(dx, dy);
          if (dist > 12 && dist < pullR) {
            const strength = (1 - dist / pullR) * (p.kind === 'grav_vortex' ? 150 : 80);
            e.x += (dx / dist) * strength * dt;
          }
        }
        if (p.kind === 'grav_vortex') {
          for (let j = this.projectiles.length - 1; j >= 0; j--) {
            const ep = this.projectiles[j];
            if (ep.owner !== 'enemy') continue;
            const dist = Math.hypot(ep.x - p.x, ep.y - p.y);
            if (dist < pullR * 0.72) {
              this.spawnSparks(ep.x, ep.y, 1, 3, '#c880ff');
              this.projectiles.splice(j, 1);
              if (j < i) i--;
            }
          }
        }
      }

      // Bullet-canceling water pulses / waves (HYDRO PULSE)
      if (p.cancelsEnemyBullets && p.owner === 'player') {
        for (let j = this.projectiles.length - 1; j >= 0; j--) {
          const ep = this.projectiles[j];
          if (ep.owner !== 'enemy') continue;
          if (
            Math.abs(ep.x - p.x) < (ep.width + p.width) * 0.6 &&
            Math.abs(ep.y - p.y) < (ep.height + p.height) * 0.6
          ) {
            this.spawnSparks(ep.x, ep.y, p.facing, 4, '#60c8ff');
            this.projectiles.splice(j, 1);
            if (j < i) i--;
          }
        }
      }

      // IRIS homing electric bolt / VOLT / TITAN missile steering
      if (p.homing) {
        const target = this.findNearestEnemy(p.x, p.y, aliveEnemies, 540);
        if (target) {
          const tx = target.x;
          const ty = target.y - target.height * 0.5;
          const desiredAngle = Math.atan2(ty - p.y, tx - p.x);
          const currentAngle = Math.atan2(p.vy, p.vx);
          let diff = desiredAngle - currentAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = p.homingTurnRate * dt;
          const nextAngle = currentAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
          p.vx = Math.cos(nextAngle) * p.homingSpeed;
          p.vy = Math.sin(nextAngle) * p.homingSpeed;
          p.facing = p.vx >= 0 ? 1 : -1;
        } else {
          // No enemy present: drift forward dynamically with electric sine wave
          p.wavePhase += dt * 11;
          const desiredVx = p.facing * p.homingSpeed * 0.78;
          p.vx += (desiredVx - p.vx) * Math.min(1, dt * 4);
          p.vy = Math.sin(p.wavePhase) * 145;
        }
      }

      // Keep AXEL's / SOLAR giant beam anchored to muzzle edge while active
      if (p.kind === 'axel_beam' || p.kind === 'solar_beam') {
        const owner = players.find((pl) => pl.id === p.ownerId);
        if (owner) {
          const muzzleX = owner.x + p.facing * 22;
          p.x = muzzleX + p.facing * (p.width * 0.5);
          p.y = owner.y - owner.height * 0.56 - 2;
        }
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      // Bounds cull
      if (p.x < -120 || p.x > stage.width + 120 || p.y < -160 || p.y > stage.height + 160) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Player projectiles colliding with enemies
      if (p.owner === 'player' && aliveEnemies.length > 0) {
        let removed = false;
        for (const enemy of aliveEnemies) {
          if (p.hitIds.has(enemy.id)) continue;
          if (this.aabbOverlapProjectileEnemy(p, enemy)) {
            // Shielder frontal block: non-piercing shots hitting the front bounce off
            if (
              enemy.shieldFront &&
              !p.pierce &&
              enemy.facing !== undefined &&
              Math.sign(p.vx) === -enemy.facing
            ) {
              this.spawnSparks(p.x, p.y, -Math.sign(p.vx) as 1 | -1, 5, '#66e8ff');
              this.spawnPopup(enemy.x, enemy.y - enemy.height - 6, 'BLOCKED!', '#66e8ff', 0.85, 'deflect');
              this.projectiles.splice(i, 1);
              removed = true;
              break;
            }
            p.hitIds.add(enemy.id);
            this.applyHitToEnemy(enemy, p.damage, p.ownerId, p.warpStrike, p.accentColor, p.weaponId);

            // Volt chain jumps to another nearby enemy if charges remain
            if (p.kind === 'volt_bolt' && (p.chainLeft ?? 0) > 0) {
              const nextTarget = aliveEnemies.find(
                (other) => other.id !== enemy.id && !p.hitIds.has(other.id) && Math.hypot(other.x - enemy.x, other.y - enemy.y) < 280,
              );
              if (nextTarget) {
                const dx = nextTarget.x - p.x;
                const dy = nextTarget.y - nextTarget.height * 0.5 - p.y;
                const d = Math.max(1, Math.hypot(dx, dy));
                p.vx = (dx / d) * p.homingSpeed;
                p.vy = (dy / d) * p.homingSpeed;
                p.chainLeft = (p.chainLeft ?? 1) - 1;
                p.life = Math.max(p.life, 0.55);
                this.spawnRing(enemy.x, enemy.y - enemy.height * 0.5, 22, '#fff078', 0.22);
                continue;
              }
            }

            if (!p.pierce) {
              p.pierceLeft -= 1;
              if (p.pierceLeft <= 0) {
                this.projectiles.splice(i, 1);
                removed = true;
                break;
              }
            } else if (p.pierceLeft > 0) {
              p.pierceLeft -= 1;
              if (p.pierceLeft <= 0) {
                this.projectiles.splice(i, 1);
                removed = true;
                break;
              }
            }
          }
        }
        if (removed) continue;
      }

      // Enemy projectiles hitting players
      if (p.owner === 'enemy') {
        for (const pl of players) {
          if (pl.downed || pl.invulnTimer > 0) continue;
          const halfPw = p.width * 0.5;
          const halfPh = p.height * 0.5;
          const plLeft = pl.x - pl.width * 0.45;
          const plRight = pl.x + pl.width * 0.45;
          const plTop = pl.y - pl.height;
          const plBottom = pl.y;
          if (
            p.x + halfPw > plLeft &&
            p.x - halfPw < plRight &&
            p.y + halfPh > plTop &&
            p.y - halfPh < plBottom
          ) {
            pl.hp = Math.max(0, pl.hp - p.damage);
            pl.invulnTimer = 0.65;
            if (pl.hp <= 0) {
              pl.downed = true;
              pl.downedTimer = 15;
              pl.reviveProgress = 0;
            }
            this.spawnSparks(p.x, p.y, p.facing, 7, '#ff3b5c');
            this.spawnPopup(pl.x, pl.y - pl.height - 6, `-${p.damage}`, '#ff5874', 0.95, 'damage');
            this.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }

    // 3. Update hit sparks
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      const s = this.hitSparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.hitSparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.kind === 'spark') {
        s.vx *= 0.92;
        s.vy *= 0.92;
      } else if (s.kind === 'ring') {
        s.size += dt * 110;
      }
    }

    // 4. Update damage popups
    for (let i = this.damagePopups.length - 1; i >= 0; i--) {
      const pop = this.damagePopups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.damagePopups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
    }
  }

  public getRenderData(): CombatRenderData {
    return {
      projectiles: this.projectiles,
      slashArcs: this.slashArcs,
      hitSparks: this.hitSparks,
      damagePopups: this.damagePopups,
      linkGauge: this.linkGauge,
      linkBurst: this.linkBurst,
      hitstopTimer: this.hitstopTimer,
    };
  }

  public spawnSparks(x: number, y: number, dir: 1 | -1, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.random() - 0.5) * 2.1 + (dir === 1 ? 0 : Math.PI);
      const speed = 90 + Math.random() * 210;
      this.hitSparks.push({
        id: this.nextId++,
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.5 + Math.random() * 3.5,
        life: 0.16 + Math.random() * 0.16,
        maxLife: 0.32,
        color,
        kind: 'spark',
      });
    }
  }

  public spawnRing(x: number, y: number, size: number, color: string, duration = 0.25): void {
    this.hitSparks.push({
      id: this.nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      size,
      life: duration,
      maxLife: duration,
      color,
      kind: 'ring',
    });
  }

  public spawnMuzzle(x: number, y: number, size: number, color: string): void {
    this.hitSparks.push({
      id: this.nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      size,
      life: 0.08,
      maxLife: 0.08,
      color,
      kind: 'muzzle',
    });
  }

  public spawnPopup(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
    kind: DamagePopup['kind'] = 'damage',
  ): void {
    this.damagePopups.push({
      id: this.nextId++,
      x: x + (Math.random() - 0.5) * 10,
      y,
      vy: kind === 'sync' || kind === 'warp' ? -68 : -52,
      text,
      color,
      scale,
      life: kind === 'sync' ? 0.95 : 0.65,
      maxLife: kind === 'sync' ? 0.95 : 0.65,
      kind,
    });
  }

  private applyHitToEnemy(
    enemy: CombatEnemyTarget,
    damage: number,
    sourcePlayerId: number,
    isWarpStrike: boolean,
    color: string,
    weaponId?: WeaponId,
  ): void {
    const isWeakness = Boolean(weaponId && enemy.weaknessWeapon && enemy.weaknessWeapon === weaponId);
    const finalDamage = isWeakness ? Math.round(damage * 1.75) : damage;
    const ex = enemy.x;
    const ey = enemy.y - enemy.height * 0.5;
    if (enemy.takeDamage) {
      enemy.takeDamage(finalDamage, sourcePlayerId, isWarpStrike);
    } else {
      enemy.hp = Math.max(0, enemy.hp - finalDamage);
    }

    if (isWeakness) {
      this.spawnSparks(ex, ey, 1, 14, '#ffe840');
      this.spawnRing(ex, ey, 38, '#ffe840', 0.3);
      this.spawnPopup(ex, enemy.y - enemy.height - 28, 'WEAKNESS!!', '#ffe840', 1.3, 'sync');
      this.addLinkGauge(5);
      this.onWeaknessHit?.();
    } else {
      this.spawnSparks(ex, ey, 1, isWarpStrike ? 10 : 6, isWarpStrike ? '#00f0ff' : color);
    }

    this.spawnPopup(
      ex,
      enemy.y - enemy.height - 6,
      `${finalDamage}`,
      isWeakness ? '#ffe840' : isWarpStrike ? '#00f0ff' : '#ffffff',
      isWeakness ? 1.25 : isWarpStrike ? 1.15 : 0.95,
      isWeakness ? 'sync' : isWarpStrike ? 'warp' : 'damage',
    );
    this.addLinkGauge(isWarpStrike ? 6 : 2.5);

    // SYNC HIT detection when 2+ different players hit the same enemy within SYNC_HIT_WINDOW
    const recent = this.recentHitsByEnemy.get(enemy.id) ?? [];
    const hasOtherPlayer = recent.some(
      (r) => r.playerId !== sourcePlayerId && this.clock - r.time <= SYNC_HIT_WINDOW,
    );
    recent.push({ playerId: sourcePlayerId, time: this.clock });
    this.recentHitsByEnemy.set(enemy.id, recent);

    if (hasOtherPlayer) {
      this.spawnPopup(ex, enemy.y - enemy.height - 24, 'SYNC HIT!', '#ffe040', 1.12, 'sync');
      this.addLinkGauge(10);
    }
  }

  private pruneRecentHits(): void {
    for (const [enemyId, hits] of this.recentHitsByEnemy.entries()) {
      const kept = hits.filter((h) => this.clock - h.time <= SYNC_HIT_WINDOW);
      if (kept.length === 0) {
        this.recentHitsByEnemy.delete(enemyId);
      } else {
        this.recentHitsByEnemy.set(enemyId, kept);
      }
    }
  }

  private findNearestEnemy(
    x: number,
    y: number,
    enemies: CombatEnemyTarget[],
    maxRange: number,
  ): CombatEnemyTarget | null {
    let best: CombatEnemyTarget | null = null;
    let bestDistSq = maxRange * maxRange;
    for (const e of enemies) {
      if (e.dead || e.hp <= 0 || e.targetable === false) continue;
      const dx = e.x - x;
      const dy = e.y - e.height * 0.5 - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    return best;
  }

  private aabbOverlapProjectileEnemy(p: Projectile, enemy: CombatEnemyTarget): boolean {
    const px1 = p.x - p.width * 0.5;
    const px2 = p.x + p.width * 0.5;
    const py1 = p.y - p.height * 0.5;
    const py2 = p.y + p.height * 0.5;

    const ex1 = enemy.x - enemy.width * 0.5;
    const ex2 = enemy.x + enemy.width * 0.5;
    const ey1 = enemy.y - enemy.height;
    const ey2 = enemy.y;

    return px2 > ex1 && px1 < ex2 && py2 > ey1 && py1 < ey2;
  }
}

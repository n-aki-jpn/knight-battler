import { Stage } from './Stage';
import {
  HERO_DRAW_HEIGHT,
  HERO_PROFILES,
  HeroId,
  InputSnapshot,
  PLAYER_COLOR_PALETTE,
  PlayerState,
  UpgradeId,
  WeaponId,
} from './types';

const GRAVITY = 1650;
const MAX_FALL_SPEED = 780;
const MOVE_SPEED = 270;
const DASH_SPEED = 560;
const DASH_DURATION = 0.2;
const DASH_COOLDOWN = 0.55;
const KAI_DASH_COOLDOWN = 0.38;
const JUMP_SPEED = 580;
const DOUBLE_JUMP_SPEED = 520;
const LUNA_GLIDE_MAX_FALL = 110;
const WARP_COOLDOWN_DURATION = 3.0;
const WARP_INVULN_DURATION = 1.5;
const WARP_HOVER_DURATION = 0.3;
const WARP_STRIKE_WINDOW = 2.0;

export interface PlayerActionEvents {
  jumped: boolean;
  doubleJumped: boolean;
  dashed: boolean;
  attackTriggered: boolean;
  attackType: 'normal' | 'charge';
  chargeLevel: 0 | 1 | 2;
  chargeReadyLevel: 0 | 1 | 2; // emitted once when crossing 0.5s or 1.1s threshold
}

export class Player implements PlayerState {
  public readonly id: number;
  public heroId: HeroId;
  public colorIndex: number;
  public accentColor: string;

  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public readonly width = 32;
  public readonly height = 54;
  public readonly drawHeight = HERO_DRAW_HEIGHT; // 58px strict visual scale

  public facing: 1 | -1 = 1;
  public grounded = false;
  public jumpsRemaining = 1;
  public maxJumps = 1;

  public hp = 100;
  public maxHp = 100;
  public lives = 3;
  public readonly maxLives = 5;
  public downed = false;
  public downedTimer = 0;
  public reviveProgress = 0;

  public invulnTimer = 0;
  public hoverTimer = 0;
  public dashTimer = 0;
  public dashCooldown = 0;
  public attackTimer = 0;
  public chargeTime = 0;
  public warpCooldown = 0;
  public warpStrikeTimer = 0;
  public warpTargetId = 0;
  public equippedWeapon: WeaponId | null = null;
  public attackDamageMult = 1.0;
  public speedBonus = 1.0;
  public bonusAirDash = false;
  public bonusJumps = 0;
  public dashCooldownMult = 1.0;
  public damageTakenMult = 1.0;
  public chargeSpeedMult = 1.0;
  public warpCooldownMult = 1.0;
  public startingLives = 3;
  private hpBonusMult = 1.0;

  public animTime = 0;
  public pose: PlayerState['pose'] = 'idle';
  private lastChargeLevel: 0 | 1 | 2 = 0;
  private attackCooldown = 0;
  private ridingPlatformId: string | null = null;
  private boostCooldown = 0;

  constructor(id: number, heroId: HeroId, spawnX: number, spawnY: number) {
    this.id = id;
    this.heroId = heroId;
    this.colorIndex = id % PLAYER_COLOR_PALETTE.length;
    this.accentColor = PLAYER_COLOR_PALETTE[this.colorIndex].hex;
    this.x = spawnX;
    this.y = spawnY;
    this.applyHeroStats();
  }

  public setColorIndex(index: number): void {
    const wrapped = ((index % PLAYER_COLOR_PALETTE.length) + PLAYER_COLOR_PALETTE.length) % PLAYER_COLOR_PALETTE.length;
    this.colorIndex = wrapped;
    this.accentColor = PLAYER_COLOR_PALETTE[wrapped].hex;
  }

  public setHero(heroId: HeroId): void {
    this.heroId = heroId;
    this.applyHeroStats();
  }

  private applyHeroStats(): void {
    const profile = HERO_PROFILES[this.heroId];
    this.maxJumps = profile.maxJumps + this.bonusJumps;
    this.jumpsRemaining = this.maxJumps;
    this.maxHp = Math.round(profile.hp * this.hpBonusMult);
    this.hp = this.maxHp;
  }

  public applyUpgrades(upgrades: UpgradeId[]): void {
    const hasArmor = upgrades.includes('armor');
    const hasBooster = upgrades.includes('booster');
    const hasAmplifier = upgrades.includes('amplifier');
    const hasOverlink = upgrades.includes('overlink');

    const prevMaxHp = this.maxHp;
    const hpRatio = prevMaxHp > 0 ? this.hp / prevMaxHp : 1;

    this.hpBonusMult = hasArmor ? 1.3 : 1.0;
    this.damageTakenMult = hasArmor ? 0.75 : 1.0;

    this.speedBonus = hasBooster ? 1.18 : 1.0;
    this.bonusAirDash = hasBooster;
    this.bonusJumps = hasBooster ? 1 : 0;
    this.dashCooldownMult = hasBooster ? 0.7 : 1.0;

    this.attackDamageMult = hasAmplifier ? 1.25 : 1.0;
    this.chargeSpeedMult = hasAmplifier ? 1.35 : 1.0;

    this.warpCooldownMult = hasOverlink ? 0.5 : 1.0;
    this.startingLives = hasOverlink ? 4 : 3;

    const profile = HERO_PROFILES[this.heroId];
    this.maxJumps = profile.maxJumps + this.bonusJumps;
    if (this.jumpsRemaining > this.maxJumps) {
      this.jumpsRemaining = this.maxJumps;
    }
    this.maxHp = Math.round(profile.hp * this.hpBonusMult);
    if (!this.downed) {
      this.hp = Math.max(1, Math.min(this.maxHp, Math.round(this.maxHp * hpRatio)));
    }
  }

  public grantWarpArrival(): void {
    this.vx = 0;
    this.vy = 0;
    this.invulnTimer = WARP_INVULN_DURATION;
    this.hoverTimer = WARP_HOVER_DURATION;
    this.warpCooldown = WARP_COOLDOWN_DURATION * this.warpCooldownMult;
    this.warpStrikeTimer = WARP_STRIKE_WINDOW;
    this.jumpsRemaining = this.maxJumps;
    this.grounded = false;
  }

  public takeDamage(amount: number): boolean {
    if (this.downed || this.invulnTimer > 0) return false;
    const mitigated = Math.max(1, Math.round(amount * this.damageTakenMult));
    this.hp = Math.max(0, this.hp - mitigated);
    this.invulnTimer = 0.65;
    if (this.hp <= 0) {
      this.enterDownedState();
    }
    return true;
  }

  public enterDownedState(): void {
    this.hp = 0;
    this.downed = true;
    this.downedTimer = 15.0;
    this.reviveProgress = 0;
    this.chargeTime = 0;
    this.lastChargeLevel = 0;
    this.dashTimer = 0;
    this.pose = 'down';
  }

  public revive(): void {
    this.downed = false;
    this.downedTimer = 0;
    this.reviveProgress = 0;
    this.hp = Math.max(1, Math.round(this.maxHp * 0.5));
    this.invulnTimer = 1.5;
    this.pose = 'idle';
  }

  public respawnFromStock(x: number, y: number): void {
    this.lives = Math.max(0, this.lives - 1);
    this.downed = false;
    this.downedTimer = 0;
    this.reviveProgress = 0;
    this.hp = this.maxHp;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.invulnTimer = 2.5;
    this.hoverTimer = 0.25;
    this.chargeTime = 0;
    this.lastChargeLevel = 0;
    this.dashTimer = 0;
    this.jumpsRemaining = this.maxJumps;
    this.grounded = false;
    this.pose = 'idle';
  }

  public heal(amount: number): number {
    if (this.downed) return 0;
    const prev = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    return Math.round(this.hp - prev);
  }

  public addStock(amount = 1): boolean {
    if (this.lives >= this.maxLives) return false;
    this.lives = Math.min(this.maxLives, this.lives + amount);
    return true;
  }

  public update(dt: number, input: InputSnapshot, stage: Stage): PlayerActionEvents {
    const events: PlayerActionEvents = {
      jumped: false,
      doubleJumped: false,
      dashed: false,
      attackTriggered: false,
      attackType: 'normal',
      chargeLevel: 0,
      chargeReadyLevel: 0,
    };

    const profile = HERO_PROFILES[this.heroId];
    const stageGravity = GRAVITY * stage.physics.gravityScale;
    const stageMaxFall = MAX_FALL_SPEED * stage.physics.fallSpeedScale;

    this.animTime += dt;

    // Tick timers
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hoverTimer > 0) this.hoverTimer = Math.max(0, this.hoverTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.warpCooldown > 0) this.warpCooldown = Math.max(0, this.warpCooldown - dt);
    if (this.warpStrikeTimer > 0) this.warpStrikeTimer = Math.max(0, this.warpStrikeTimer - dt);
    if (this.boostCooldown > 0) this.boostCooldown = Math.max(0, this.boostCooldown - dt);

    if (this.downed) {
      this.downedTimer = Math.max(0, this.downedTimer - dt);
      this.vx *= 0.85;
      this.vy = Math.min(stageMaxFall, this.vy + stageGravity * dt);
      this.moveAndCollide(dt, stage);
      this.pose = 'down';
      return events;
    }

    // Horizontal facing & movement
    if (Math.abs(input.moveX) > 0.1) {
      this.facing = input.moveX > 0 ? 1 : -1;
    }

    // Dash trigger
    const canAirDash = profile.airDash || this.bonusAirDash;
    const dashCd = (this.heroId === 'kai' ? KAI_DASH_COOLDOWN : DASH_COOLDOWN) * this.dashCooldownMult;
    if (input.dashPressed && this.dashCooldown <= 0 && this.dashTimer <= 0) {
      this.dashTimer = DASH_DURATION;
      this.dashCooldown = dashCd;
      this.vx = this.facing * DASH_SPEED * (this.heroId === 'kai' ? 1.12 : 1) * (this.bonusAirDash ? 1.08 : 1);
      events.dashed = true;
      if (this.heroId === 'axel') {
        // AXEL startup invuln dash (Phase 3 spec: 0.22s)
        this.invulnTimer = Math.max(this.invulnTimer, 0.22);
      }
      if (!this.grounded && canAirDash) {
        this.vy = 0;
      }
    }

    // Attack / charge tracking (0..1.4s, Lv1 at 0.5s, Lv2 at 1.1s)
    const normalCooldown =
      this.heroId === 'iris'
        ? 0.11
        : this.heroId === 'kai'
          ? 0.14
          : this.heroId === 'axel'
            ? 0.17
            : this.heroId === 'luna'
              ? 0.21
              : this.heroId === 'aegis'
                ? 0.26
                : 0.24;
    if (input.attackPressed && this.attackCooldown <= 0) {
      this.attackTimer = 0.2;
      this.attackCooldown = normalCooldown;
      events.attackTriggered = true;
      events.attackType = 'normal';
      events.chargeLevel = 0;
    }

    if (input.attackHeld) {
      this.chargeTime = Math.min(1.4, this.chargeTime + dt * this.chargeSpeedMult);
      const level: 0 | 1 | 2 =
        this.chargeTime >= 1.1 ? 2 : this.chargeTime >= 0.5 ? 1 : 0;
      if (level > this.lastChargeLevel) {
        events.chargeReadyLevel = level;
        this.lastChargeLevel = level;
      }
    } else if (input.attackReleased) {
      const releaseLevel: 0 | 1 | 2 =
        this.chargeTime >= 1.1 ? 2 : this.chargeTime >= 0.5 ? 1 : 0;
      if (releaseLevel >= 1) {
        this.attackTimer = 0.3;
        this.attackCooldown = 0.22;
        events.attackTriggered = true;
        events.attackType = 'charge';
        events.chargeLevel = releaseLevel;
      }
      this.chargeTime = 0;
      this.lastChargeLevel = 0;
    } else {
      this.chargeTime = 0;
      this.lastChargeLevel = 0;
    }

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.vx = this.facing * DASH_SPEED * (this.heroId === 'kai' ? 1.12 : 1) * (this.bonusAirDash ? 1.08 : 1);
    } else {
      const targetVx = input.moveX * MOVE_SPEED * profile.speedMult * this.speedBonus;
      const baseAccel = this.grounded ? 18 * stage.physics.frictionScale : 11;
      const accel = Math.max(1.5, baseAccel);
      this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);
      if (stage.physics.windX !== 0) {
        this.vx += stage.physics.windX * dt;
      }
      if (Math.abs(input.moveX) < 0.05 && Math.abs(this.vx) < 8) {
        this.vx = 0;
      }
    }

    // Jump & double jump
    if (input.jumpPressed) {
      if (this.grounded) {
        this.vy = -JUMP_SPEED;
        this.grounded = false;
        this.ridingPlatformId = null;
        this.jumpsRemaining = this.maxJumps - 1;
        this.hoverTimer = 0;
        events.jumped = true;
      } else if (this.jumpsRemaining > 0) {
        this.vy = -DOUBLE_JUMP_SPEED;
        this.jumpsRemaining--;
        this.hoverTimer = 0;
        events.doubleJumped = true;
      }
    }

    // Variable jump height cut when jump released early
    if (!input.jumpHeld && this.vy < -220) {
      this.vy *= 0.9;
    }

    // Gravity (paused briefly during warp hover safety grace period or air-dash)
    if (this.hoverTimer > 0) {
      this.vy = 0;
    } else if (this.dashTimer > 0 && canAirDash && !this.grounded) {
      this.vy = 0;
    } else {
      this.vy = Math.min(stageMaxFall, this.vy + stageGravity * dt);
      // LUNA smooth hover/glide when holding jump while falling
      if (profile.hoverFloat && !this.grounded && this.vy > 0 && input.jumpHeld) {
        this.vy = Math.min(this.vy, LUNA_GLIDE_MAX_FALL);
      }
    }

    // Stage updraft zones (thermal / current / gravity lift)
    for (const z of stage.updrafts) {
      const inX = this.x + this.width * 0.4 > z.x && this.x - this.width * 0.4 < z.x + z.w;
      const inY = this.y > z.y && this.y - this.height < z.y + z.h;
      if (inX && inY) {
        this.vy = Math.max(-420, this.vy - z.liftAccel * dt);
        if (this.vy < -40) {
          this.grounded = false;
          this.ridingPlatformId = null;
        }
      }
    }

    this.moveAndCollide(dt, stage);

    // Stage boost pads (launch forward + subtle lift)
    if (this.boostCooldown <= 0) {
      for (const pad of stage.boostPads) {
        const onX = this.x + this.width * 0.4 > pad.x && this.x - this.width * 0.4 < pad.x + pad.w;
        const onY = Math.abs(this.y - pad.y) <= 18;
        if (onX && onY) {
          this.vx = pad.dir * Math.abs(pad.launchVx);
          this.vy = Math.min(this.vy, pad.launchVy);
          this.facing = pad.dir;
          this.grounded = false;
          this.ridingPlatformId = null;
          this.boostCooldown = 0.25;
          break;
        }
      }
    }

    // Stage conveyor belts (push grounded players horizontally)
    if (this.grounded) {
      for (const conv of stage.conveyors) {
        const onX = this.x + this.width * 0.4 > conv.x && this.x - this.width * 0.4 < conv.x + conv.w;
        const onY = Math.abs(this.y - conv.y) <= 10;
        if (onX && onY) {
          this.x = Math.max(
            this.width / 2 + 12,
            Math.min(stage.width - this.width / 2 - 12, this.x + conv.speedX * dt),
          );
          break;
        }
      }
    }

    // Stage bounce pads (spring upward launch)
    for (const pad of stage.bouncePads) {
      const onX = this.x + this.width * 0.4 > pad.x && this.x - this.width * 0.4 < pad.x + pad.w;
      const onY = this.y >= pad.y - 10 && this.y <= pad.y + 14;
      if (onX && onY && this.vy >= -40) {
        this.vy = pad.launchVy;
        this.grounded = false;
        this.ridingPlatformId = null;
        this.jumpsRemaining = this.maxJumps;
        this.hoverTimer = 0;
        pad.animTimer = 0.28;
        break;
      }
    }

    // Stage active hazards
    for (const hz of stage.hazards) {
      if (hz.state !== 'active') continue;
      const pLeft = this.x - this.width * 0.4;
      const pRight = this.x + this.width * 0.4;
      const pTop = this.y - this.height;
      const pBottom = this.y;
      if (pRight > hz.x && pLeft < hz.x + hz.w && pBottom > hz.y && pTop < hz.y + hz.h) {
        this.takeDamage(hz.damage);
      }
    }

    // Stage active laser gates
    for (const gate of stage.laserGates) {
      if (gate.state !== 'active') continue;
      const pLeft = this.x - this.width * 0.4;
      const pRight = this.x + this.width * 0.4;
      const pTop = this.y - this.height;
      const pBottom = this.y;
      if (pRight > gate.x && pLeft < gate.x + gate.w && pBottom > gate.y && pTop < gate.y + gate.h) {
        this.takeDamage(gate.damage);
      }
    }

    // Pit safety respawn
    if (this.y > stage.height + 90) {
      const safe = stage.findSafeRespawn(this.x, this.y);
      this.x = safe.x;
      this.y = safe.y - 24;
      this.vx = 0;
      this.vy = 0;
      this.invulnTimer = Math.max(this.invulnTimer, 1.0);
    }

    // Update pose
    if (this.dashTimer > 0) {
      this.pose = 'dash';
    } else if (this.attackTimer > 0) {
      this.pose = 'attack';
    } else if (!this.grounded) {
      this.pose = this.vy < 0 ? 'jump' : 'fall';
    } else if (Math.abs(this.vx) > 25) {
      this.pose = 'run';
    } else {
      this.pose = 'idle';
    }

    return events;
  }

  private moveAndCollide(dt: number, stage: Stage): void {
    const halfW = this.width / 2;

    // Carry player along the moving platform they stood on last tick
    if (this.ridingPlatformId) {
      const mp = stage.movingPlatforms.find((m) => m.id === this.ridingPlatformId);
      if (mp) {
        this.x += mp.dx;
        this.y += mp.dy;
      }
    }

    // Horizontal movement
    this.x += this.vx * dt;
    this.x = Math.max(halfW + 12, Math.min(stage.width - halfW - 12, this.x));

    // Vertical movement with platform landing
    const prevY = this.y;
    this.y += this.vy * dt;
    this.grounded = false;
    this.ridingPlatformId = null;

    if (this.vy >= 0) {
      // 1. Static platforms
      for (const plat of stage.platforms) {
        const withinX = this.x + halfW - 4 > plat.x && this.x - halfW + 4 < plat.x + plat.w;
        if (!withinX) continue;
        if (prevY <= plat.y + 8 && this.y >= plat.y) {
          this.y = plat.y;
          this.vy = 0;
          this.grounded = true;
          this.jumpsRemaining = this.maxJumps;
          return;
        }
      }

      // 2. Moving platforms
      for (const mp of stage.movingPlatforms) {
        const withinX = this.x + halfW - 4 > mp.x && this.x - halfW + 4 < mp.x + mp.w;
        if (!withinX) continue;
        const tol = Math.max(10, Math.abs(mp.dy) + 8);
        if (prevY <= mp.y + tol && this.y >= mp.y - 2) {
          this.y = mp.y;
          this.vy = 0;
          this.grounded = true;
          this.ridingPlatformId = mp.id;
          this.jumpsRemaining = this.maxJumps;
          return;
        }
      }

      // 3. Solid phase (hologram) platforms
      for (const pp of stage.phasePlatforms) {
        if (!pp.solid) continue;
        const withinX = this.x + halfW - 4 > pp.x && this.x - halfW + 4 < pp.x + pp.w;
        if (!withinX) continue;
        if (prevY <= pp.y + 8 && this.y >= pp.y) {
          this.y = pp.y;
          this.vy = 0;
          this.grounded = true;
          this.jumpsRemaining = this.maxJumps;
          return;
        }
      }

      // 4. Crumble platforms (one-way solid until broken; stepping triggers shake)
      for (const cp of stage.crumblePlatforms) {
        if (cp.state === 'broken') continue;
        const withinX = this.x + halfW - 4 > cp.x && this.x - halfW + 4 < cp.x + cp.w;
        if (!withinX) continue;
        if (prevY <= cp.y + 8 && this.y >= cp.y) {
          this.y = cp.y;
          this.vy = 0;
          this.grounded = true;
          this.jumpsRemaining = this.maxJumps;
          if (cp.state === 'solid') {
            cp.state = 'shaking';
            cp.timer = 0.65;
          }
          return;
        }
      }

      // 5. Conveyor belts (also act as one-way solid decks when elevated)
      for (const conv of stage.conveyors) {
        const withinX = this.x + halfW - 4 > conv.x && this.x - halfW + 4 < conv.x + conv.w;
        if (!withinX) continue;
        if (prevY <= conv.y + 8 && this.y >= conv.y) {
          this.y = conv.y;
          this.vy = 0;
          this.grounded = true;
          this.jumpsRemaining = this.maxJumps;
          return;
        }
      }
    }
  }
}

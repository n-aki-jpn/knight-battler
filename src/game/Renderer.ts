import type { AssetId, AssetManager } from './AssetManager';
import type { CombatRenderData, DamagePopup, HitSpark, Projectile, SlashArc } from './CombatSystem';
import {
  ActiveDialogueState,
  BoostPad,
  BossArchetype,
  BouncePad,
  CameraViewport,
  ConveyorBelt,
  CrumblePlatform,
  HazardPulse,
  HERO_DISPLAY_NAMES,
  HERO_DRAW_HEIGHT,
  HERO_IDS,
  HERO_PROFILES,
  HeroId,
  LaserGate,
  LOGICAL_H,
  LOGICAL_W,
  MovingPlatform,
  PhasePlatform,
  Platform,
  PLAYER_COLOR_PALETTE,
  PlayerState,
  RadioCommsState,
  Rect,
  RenderContextData,
  SecretRoomSpec,
  StagePickup,
  StageId,
  StageLike,
  StageTheme,
  StorySpeaker,
  UpdraftZone,
  UPGRADE_CATALOG,
  UpgradeId,
  WarpEffect,
  WeaponBannerState,
  WeaponId,
  WeaponPickupState,
  WORLD_ORDER,
} from './types';
import { BOSS_WEAPONS } from './Weapons';
import { getStageConfig, getWorldEightIds, getWorldFinalId, getWorldGrid, getWorldMeta } from './StagesCatalog';

export interface EnemyRenderData {
  id: number;
  kind: 'trooper' | 'drone' | 'shielder' | 'sniper' | 'bomber' | 'charger' | 'miniboss' | 'boss';
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  facing?: 1 | -1;
  dead?: boolean;
  hitFlash?: number;
  enraged?: boolean;
  animTime?: number;
  shieldFront?: boolean;
  aimTimer?: number;
  aimTargetX?: number;
  aimTargetY?: number;
  chargeState?: 'idle' | 'windup' | 'dash';
  minibossHeroId?: HeroId;
  minibossName?: string;
  bossArchetype?: BossArchetype;
  bossName?: string;
  bossColor?: string;
  bossGlow?: string;
  weaknessWeapon?: WeaponId | null;
  isFinalBoss?: boolean;
  phase?: 1 | 2;
}

export interface LinkBurstParticipantRender {
  id: number;
  heroId: HeroId;
  accentColor: string;
  x: number;
  y: number;
}

export interface LinkBurstRenderData {
  comboId: string;
  title: string;
  participants: LinkBurstParticipantRender[];
  timer: number;
  maxTimer: number;
  phase: 'cutin' | 'fire';
  originX: number;
  originY: number;
  facing: 1 | -1;
}

export interface ExtendedRenderData extends RenderContextData {
  combat?: CombatRenderData;
  enemies?: EnemyRenderData[];
  bossWarningTimer?: number;
  bossDefeated?: boolean;
  linkBurst?: LinkBurstRenderData | null;
}

interface BuildingSpec {
  x: number;
  w: number;
  h: number;
  accent: 'cyan' | 'magenta' | 'blue';
  hasSpire: boolean;
  hasBillboard: boolean;
  windowSeed: number;
}

function generateSkyline(seed: number, span: number, minW: number, maxW: number, minH: number, maxH: number): BuildingSpec[] {
  const list: BuildingSpec[] = [];
  let s = seed;
  const rand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  let x = -40;
  while (x < span) {
    const w = minW + rand() * (maxW - minW);
    const h = minH + rand() * (maxH - minH);
    const r = rand();
    const accent: 'cyan' | 'magenta' | 'blue' = r < 0.45 ? 'cyan' : r < 0.72 ? 'magenta' : 'blue';
    list.push({
      x,
      w,
      h,
      accent,
      hasSpire: rand() > 0.62,
      hasBillboard: rand() > 0.78,
      windowSeed: Math.floor(rand() * 10000),
    });
    x += w - 4 + rand() * 18;
  }
  return list;
}

const FAR_SKYLINE = generateSkyline(1337, 2600, 42, 95, 110, 275);
const MID_SKYLINE = generateSkyline(9001, 3200, 56, 125, 75, 225);

interface AirPose {
  active: boolean;
  sx: number;
  sy: number;
  rot: number;
  flip: number;
  legSwing: number;
  coatFlow: number;
  armLift: number;
  ghost: boolean;
}

export class Renderer {
  private assetManager: AssetManager | null = null;
  private curAir: AirPose | null = null;

  private computeAirPose(p: PlayerState, time: number): AirPose {
    let st = this.airState.get(p.id);
    if (!st) {
      st = {
        wasGrounded: p.grounded,
        landT: -10,
        flipT: -10,
        jumpT: -10,
        jumpX: p.x,
        jumpY: p.y,
        lastJumps: p.jumpsRemaining,
        lastVy: p.vy,
      };
      this.airState.set(p.id, st);
    }
    // Transition detection (idempotent across multiple viewports per frame)
    if (p.grounded && !st.wasGrounded && st.lastVy > 120) st.landT = time;
    if (!p.grounded && st.wasGrounded && p.vy < -100) {
      st.jumpT = time;
      st.jumpX = p.x;
      st.jumpY = p.y;
    }
    if (!p.grounded && p.jumpsRemaining < st.lastJumps && st.lastJumps < p.maxJumps) {
      st.jumpT = time;
      st.jumpX = p.x;
      st.jumpY = p.y;
      if (p.heroId === 'iris') {
        st.flipT = time;
      }
    }
    if (p.grounded) st.flipT = -10;
    st.wasGrounded = p.grounded;
    st.lastJumps = p.jumpsRemaining;
    if (!p.grounded) st.lastVy = p.vy;
    else if (time - st.landT > 0.2) st.lastVy = 0;

    const jumpAssetId = this.getHeroAssetId(p.heroId, true);
    const hasJumpSprite = Boolean(jumpAssetId && this.assetManager?.getSprite(jumpAssetId));
    const pose: AirPose = { active: false, sx: 1, sy: 1, rot: 0, flip: 0, legSwing: 0, coatFlow: 0, armLift: 0, ghost: false };
    if (p.downed) return pose;
    const flipP = (time - st.flipT) / 0.35;
    if (!p.grounded && p.pose !== 'dash' && p.pose !== 'attack') {
      pose.active = true;
      const damp = hasJumpSprite ? 0.38 : 1;
      if (p.vy < -80) {
        // Rising: subtle stretch, knees tucked (jump sprite handles pose cleanly)
        const k = Math.min(1, -p.vy / 500);
        pose.sx = 1 - 0.06 * k * damp;
        pose.sy = 1 + 0.08 * k * damp;
        pose.legSwing = 2.5;
        pose.coatFlow = 1.5;
        pose.armLift = -4;
        pose.rot = -0.04 * damp;
      } else if (p.vy < 80) {
        // Apex: gentle tuck
        pose.sx = 1 + 0.03 * damp;
        pose.sy = 1 - 0.03 * damp;
        pose.legSwing = 4.5;
        pose.coatFlow = -2;
        pose.armLift = -3;
        pose.rot = 0.03 * damp;
      } else {
        // Falling: slight forward lean
        const k = Math.min(1, p.vy / 600);
        pose.sx = 1 - 0.04 * k * damp;
        pose.sy = 1 + 0.05 * k * damp;
        pose.legSwing = -5;
        pose.coatFlow = -6 - 6 * k;
        pose.armLift = -2 - 2 * k;
        pose.rot = (0.06 + 0.05 * k) * damp;
        pose.ghost = p.vy > 440;
      }
      if (flipP >= 0 && flipP < 1) {
        const e = flipP < 0.5 ? 2 * flipP * flipP : 1 - Math.pow(-2 * flipP + 2, 2) / 2;
        pose.flip = e * Math.PI * 2;
        pose.legSwing = 6;
        pose.coatFlow = 10;
        pose.sx = 0.94;
        pose.sy = 0.94;
        pose.ghost = true;
      }
    } else if (p.grounded) {
      const lp = (time - st.landT) / 0.12;
      if (lp >= 0 && lp < 1) {
        const k = Math.sin((1 - lp) * Math.PI * 0.5);
        pose.sx = 1 + 0.16 * k;
        pose.sy = 1 - 0.14 * k;
      }
    }
    return pose;
  }

  private applyAirTransform(ctx: CanvasRenderingContext2D, a: AirPose, flipOffset: number): void {
    // Pivot all airborne rotation & scale cleanly around body center (0, -29)
    if (a.flip !== 0 || a.rot !== 0 || a.sx !== 1 || a.sy !== 1) {
      ctx.translate(0, -29);
      if (a.flip !== 0) {
        ctx.rotate(Math.max(0, a.flip + flipOffset * 0.5));
      }
      if (a.rot !== 0) ctx.rotate(a.rot);
      if (a.sx !== 1 || a.sy !== 1) ctx.scale(a.sx, a.sy);
      ctx.translate(0, 29);
    }
  }
  private lastDividerProg: number | null = null;
  /** Per-player airborne animation memory (landing squash, flip timer, takeoff ring). */
  private airState = new Map<
    number,
    {
      wasGrounded: boolean;
      landT: number;
      flipT: number;
      jumpT: number;
      jumpX: number;
      jumpY: number;
      lastJumps: number;
      lastVy: number;
    }
  >();
  /** Per-player charge threshold flash memory (Lv1 / Lv2 MAX burst ring). */
  private chargeState = new Map<number, { lastStage: 0 | 1 | 2; flashT: number; flashStage: 1 | 2 }>();

  public setAssetManager(am: AssetManager): void {
    this.assetManager = am;
  }

  private getBossAssetId(arch: BossArchetype): AssetId {
    switch (arch) {
      case 'valkyrie':
        return 'boss_valkyrie';
      case 'griffon':
        return 'boss_griffon';
      case 'hydra':
        return 'boss_hydra';
      case 'phantom_grav':
        return 'boss_phantom_grav';
      case 'phoenix':
        return 'boss_phoenix';
      case 'leviathan':
        return 'boss_leviathan';
      case 'shogun':
        return 'boss_shogun';
      case 'omega':
        return 'boss_omega';
      case 'recon_titan':
      case 'titan':
      default:
        return 'boss_titan';
    }
  }

  private drawOmegaAwakenedAura(ctx: CanvasRenderingContext2D, time: number, centerY: number): void {
    ctx.save();
    ctx.translate(0, centerY);

    // Outer blazing crimson-gold halo ring
    const haloR = 72 + Math.sin(time * 5.2) * 4;
    const haloGlow = ctx.createRadialGradient(0, 0, 12, 0, 0, haloR + 28);
    haloGlow.addColorStop(0, 'rgba(255, 224, 96, 0.36)');
    haloGlow.addColorStop(0.55, 'rgba(255, 56, 72, 0.22)');
    haloGlow.addColorStop(1, 'rgba(255, 32, 64, 0)');
    ctx.fillStyle = haloGlow;
    ctx.beginPath();
    ctx.arc(0, 0, haloR + 28, 0, Math.PI * 2);
    ctx.fill();

    // Rotating sacred geometry halo
    ctx.save();
    ctx.rotate(time * 1.15);
    ctx.strokeStyle = 'rgba(255, 220, 110, 0.78)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([12, 8]);
    ctx.strokeStyle = 'rgba(255, 72, 92, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#ffe078' : '#ff4d6d';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
      ctx.lineTo(Math.cos(a + 0.14) * 64, Math.sin(a + 0.14) * 64);
      ctx.lineTo(Math.cos(a - 0.14) * 64, Math.sin(a - 0.14) * 64);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Animated golden-crimson energy wings fanning outward
    const flap = Math.sin(time * 5.8) * 0.12;
    for (const side of [-1, 1] as const) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.rotate(-0.18 + flap);
      for (let w = 0; w < 3; w++) {
        const span = 108 - w * 20;
        const drop = -26 + w * 22;
        const wg = ctx.createLinearGradient(16, drop - 18, span, drop + 28);
        wg.addColorStop(0, 'rgba(255, 244, 175, 0.92)');
        wg.addColorStop(0.45, 'rgba(255, 168, 42, 0.65)');
        wg.addColorStop(1, 'rgba(255, 36, 72, 0.08)');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(18, -10 + w * 10);
        ctx.lineTo(span, drop - 18);
        ctx.lineTo(span * 0.88, drop + 8);
        ctx.lineTo(24, 6 + w * 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private getHeroAssetId(heroId: HeroId, airborne = false): AssetId | null {
    if (airborne) {
      if (heroId === 'ray') return 'ray_jump';
      if (heroId === 'axel') return 'axel_jump';
      if (heroId === 'iris') return 'iris_jump';
      return null;
    }
    switch (heroId) {
      case 'ray':
        return 'ray_idle';
      case 'axel':
        return 'axel_idle';
      case 'iris':
        return 'iris_idle';
      case 'kai':
        return 'kai_idle';
      case 'aegis':
        return 'aegis_idle';
      case 'luna':
        return 'luna_idle';
    }
  }

  private drawHeroSpriteOrFallback(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    time: number,
    targetHeight: number,
    silhouetteOnly: boolean,
  ): void {
    const useJumpSprite = Boolean(this.curAir?.active && !p.grounded && !p.downed);
    const jumpId = useJumpSprite ? this.getHeroAssetId(p.heroId, true) : null;
    const idleId = this.getHeroAssetId(p.heroId, false);
    const sprite = !silhouetteOnly
      ? (jumpId ? this.assetManager?.getPlayerSprite(jumpId, p.colorIndex) : null) ??
        (idleId ? this.assetManager?.getPlayerSprite(idleId, p.colorIndex) : null)
      : null;
    if (!sprite) {
      const scale = targetHeight / HERO_DRAW_HEIGHT;
      ctx.save();
      ctx.scale(scale, scale);
      this.drawHeroModel(ctx, p, time, silhouetteOnly);
      ctx.restore();
      return;
    }

    // Procedural animation kinematics layered cleanly on top of the 3D sprite.
    // Skip redundant jump/fall transforms when computeAirPose / applyAirTransform is active.
    const t = p.animTime;
    let bob = 0;
    let lean = 0;
    let sx = 1;
    let sy = 1;
    switch (p.pose) {
      case 'idle':
        bob = Math.sin(time * 3.6 + p.id) * 1.2;
        break;
      case 'run':
        bob = -Math.abs(Math.sin(t * 14)) * 3.4;
        lean = 0.14;
        break;
      case 'jump':
      case 'fall':
        if (!this.curAir?.active) {
          sx = 0.97;
          sy = 1.03;
          lean = p.pose === 'jump' ? 0.05 : -0.04;
        }
        break;
      case 'dash':
        bob = 2;
        sx = 1.12;
        sy = 0.92;
        lean = 0.24;
        break;
      case 'attack':
        lean = 0.11;
        sx = 1.04;
        break;
      case 'down':
        bob = 12;
        lean = -0.42;
        sy = 0.85;
        break;
    }

    const drawH = targetHeight;
    const drawW = (sprite.width / sprite.height) * drawH;

    ctx.save();
    ctx.translate(0, bob);
    ctx.rotate(lean);
    ctx.scale(sx, sy);

    // Subtle player-slot accent rim/aura behind sprite (distinguishes duplicate heroes!)
    const aura = ctx.createRadialGradient(0, -drawH * 0.48, 2, 0, -drawH * 0.48, drawH * 0.62);
    aura.addColorStop(0, `${p.accentColor}48`);
    aura.addColorStop(0.6, `${p.accentColor}1c`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -drawH * 0.48, drawH * 0.62, 0, Math.PI * 2);
    ctx.fill();

    // Foot glow ring only when grounded (no weird floating ground ring in mid-air!)
    if (p.grounded && !p.downed) {
      ctx.strokeStyle = `${p.accentColor}88`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -1, Math.min(20, drawW * 0.34), 3.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp chromakeyed 3D character sprite anchored at feet (0, 0)
    ctx.drawImage(sprite, -drawW * 0.5, -drawH, drawW, drawH);
    ctx.restore();
  }

  public render(
    ctx: CanvasRenderingContext2D,
    data: RenderContextData,
    combatArg?: CombatRenderData,
    enemiesArg?: EnemyRenderData[],
    bossWarningTimerArg?: number,
  ): void {
    const ext = data as ExtendedRenderData;
    const combat = combatArg ?? ext.combat;
    const enemies = enemiesArg ?? ext.enemies ?? [];
    const bossWarningTimer = bossWarningTimerArg ?? ext.bossWarningTimer ?? 0;
    const linkBurst =
      ext.linkBurst ?? (combat as (CombatRenderData & { linkBurst?: LinkBurstRenderData | null }) | undefined)?.linkBurst ?? null;

    ctx.save();
    ctx.fillStyle = '#040814';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    if (data.phase === 'title') {
      this.renderTitleScreen(ctx, data);
      ctx.restore();
      return;
    }

    if (data.phase === 'select') {
      this.renderSelectScreen(ctx, data);
      if (data.activeDialogue) {
        this.renderDialogueOverlay(ctx, data.activeDialogue, data.time, data.currentStageId);
      }
      ctx.restore();
      return;
    }

    if (data.phase === 'stage_select') {
      this.renderStageSelect(ctx, data);
      if (data.activeDialogue) {
        this.renderDialogueOverlay(ctx, data.activeDialogue, data.time, data.currentStageId);
      }
      ctx.restore();
      return;
    }

    if (data.phase === 'ending') {
      this.renderEndingScreen(ctx, data);
      if (data.activeDialogue) {
        this.renderDialogueOverlay(ctx, data.activeDialogue, data.time, data.currentStageId);
      }
      ctx.restore();
      return;
    }

    // Render each viewport independently with clip rect
    for (const vp of data.viewports) {
      this.renderViewport(ctx, vp, data, combat, enemies, linkBurst);
    }

    // Glowing cyan split divider lines + per-viewport corner badges
    if (data.viewports.length > 1) {
      this.renderSplitDividers(ctx, data);
      for (const vp of data.viewports) {
        if (vp.kind === 'player' && vp.playerId !== null) {
          const p = data.players.find((pl) => pl.id === vp.playerId);
          if (p) {
            this.renderViewportBadge(ctx, vp, p, data.players.length, data.unlockedWeapons.length > 0);
          }
        }
      }
    }

    // Active VANGUARD LINK BURST anime cut-in banner
    if (linkBurst && linkBurst.phase === 'cutin') {
      this.renderLinkBurstCutin(ctx, linkBurst, data.time);
    }

    // Boss warning & 3s auto-merge countdown overlay
    if (bossWarningTimer > 0 && !data.bossLocked) {
      this.renderBossWarningOverlay(ctx, bossWarningTimer, data.time);
    }

    // Global HUD overlay
    this.renderHud(ctx, data, enemies);

    // Non-blocking live radio comms strip during gameplay
    if (data.radioComms && !data.activeDialogue) {
      this.renderRadioComms(ctx, data.radioComms, data.cameraLayout !== 'single', data.time);
    }

    // Weapon acquired banner (shown on pickup / unlock)
    if (data.weaponBanner) {
      this.renderWeaponBanner(ctx, data.weaponBanner, data.time);
    }

    // Stage Clear overlay
    if (data.phase === 'clear') {
      this.renderStageClearOverlay(ctx, data);
    }

    // Game Over (All Downed & 0 Stocks) overlay
    if (data.phase === 'gameover') {
      this.renderGameOverOverlay(ctx, data);
    }

    // Active Mid-Boss HP bar (top-center)
    if (data.activeMidBoss && !data.bossLocked && data.phase === 'playing') {
      this.renderMidBossBar(ctx, data.activeMidBoss);
    }

    // Pause Menu overlay
    if (data.phase === 'playing' && data.paused) {
      this.renderPauseOverlay(ctx, data);
    }

    // Blocking cinematic story cutscene overlay
    if (data.activeDialogue) {
      this.renderDialogueOverlay(ctx, data.activeDialogue, data.time, data.currentStageId);
    }

    ctx.restore();
  }

  private renderViewport(
    ctx: CanvasRenderingContext2D,
    vp: CameraViewport,
    data: RenderContextData,
    combat?: CombatRenderData,
    enemies: EnemyRenderData[] = [],
    linkBurst: LinkBurstRenderData | null = null,
  ): void {
    if (vp.screen.w < 1 || vp.screen.h < 1) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.screen.x, vp.screen.y, vp.screen.w, vp.screen.h);
    ctx.clip();

    if (vp.kind === 'radar') {
      this.renderTacticalRadar(ctx, vp, data, enemies);
      ctx.restore();
      return;
    }

    ctx.translate(vp.screen.x, vp.screen.y);

    // Background in viewport-local coordinates with camera parallax
    this.renderStageBackground(
      ctx,
      vp.screen.w,
      vp.screen.h,
      vp.world.x,
      vp.world.y,
      data.time,
      data.currentStageId,
      data.stageTheme,
    );

    // Subtle per-zone atmosphere shift so each Act feels visually distinct at 60 FPS
    const zoneIdx = data.currentZoneIndex ?? 0;
    const activeZone = data.stage.zones?.[zoneIdx];
    if (activeZone && activeZone.tintColor && activeZone.tintColor !== 'rgba(0, 0, 0, 0)') {
      ctx.fillStyle = activeZone.tintColor;
      ctx.fillRect(0, 0, vp.screen.w, vp.screen.h);
    }

    // World-space transform with smooth zoom-out support (e.g. 0.5x = 1600x900)
    const scaleX = vp.screen.w / Math.max(1, vp.world.w);
    const scaleY = vp.screen.h / Math.max(1, vp.world.h);
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.translate(-vp.world.x, -vp.world.y);

    this.renderStage(
      ctx,
      data.stage,
      vp.world.x,
      vp.world.w,
      data.time,
      data.bossLocked,
      data.stageTheme,
      vp.world.y,
      vp.world.h,
    );
    this.renderStageGimmicks(ctx, data.stage, vp.world.x, vp.world.w, data.time, vp.world.y, vp.world.h);
    if (data.stage.secretRoom) {
      this.renderSecretRoom(
        ctx,
        data.stage.secretRoom,
        data.unlockedUpgrades ?? [],
        data.time,
        vp.world.x,
        vp.world.w,
        vp.world.y,
        vp.world.h,
      );
    }

    // Sealed Mid-Boss Arena containment barriers
    if (data.midBossLocked && data.stage.midBossArena) {
      this.renderMidBossBarriers(ctx, data.stage, data.time);
    }

    const wx1 = vp.world.x;
    const wx2 = vp.world.x + vp.world.w;
    const wy1 = vp.world.y;
    const wy2 = vp.world.y + vp.world.h;

    // Depart warp pillars behind players (viewport-culled)
    for (const ef of data.warpEffects) {
      if (ef.kind !== 'depart') continue;
      if (ef.x < wx1 - 90 || ef.x > wx2 + 90 || ef.y < wy1 - 220 || ef.y > wy2 + 120) continue;
      this.renderWarpEffect(ctx, ef);
    }

    // Enemies (Troopers, Drones, Boss Titan) with X + Y viewport culling
    for (const enemy of enemies) {
      if (enemy.dead || enemy.hp <= 0) continue;
      if (enemy.x + enemy.width < wx1 - 100 || enemy.x - enemy.width > wx2 + 100) continue;
      if (enemy.y < wy1 - 120 || enemy.y - enemy.height > wy2 + 120) continue;
      this.renderEnemy(ctx, enemy, data.time);
    }

    // Boss-dropped weapon core pickup
    if (data.weaponPickup) {
      this.renderWeaponPickup(ctx, data.weaponPickup, data.time);
    }

    // HP & 1UP Stock pickups
    if (data.pickups && data.pickups.length > 0) {
      this.renderStagePickups(ctx, data.pickups, data.time, vp.world.x, vp.world.w, vp.world.y, vp.world.h);
    }

    // Link Burst glowing lines connecting participating players
    if (linkBurst && linkBurst.participants.length >= 2) {
      this.renderLinkBurstWorldVfx(ctx, linkBurst, data.time);
    }

    // Players sorted slightly by id for consistent layering (viewport-culled)
    for (const p of data.players) {
      if (p.x < wx1 - 120 || p.x > wx2 + 120 || p.y < wy1 - 120 || p.y - p.height > wy2 + 120) continue;
      this.renderPlayer(ctx, p, data.stage, data.time);
    }

    // Combat projectiles, slash arcs, sparks, and popups (viewport-culled)
    if (combat) {
      this.renderCombatEffects(ctx, combat, data.time, vp.world);
    }

    // Arrive warp pillars in front of players (viewport-culled)
    for (const ef of data.warpEffects) {
      if (ef.kind !== 'arrive') continue;
      if (ef.x < wx1 - 90 || ef.x > wx2 + 90 || ef.y < wy1 - 220 || ef.y > wy2 + 120) continue;
      this.renderWarpEffect(ctx, ef);
    }

    ctx.restore();

    // Subtle viewport vignette for depth
    const vigR0 = Math.max(0, vp.screen.h * 0.35);
    const vigR1 = Math.max(vigR0 + 1, Math.max(vp.screen.w, vp.screen.h) * 0.72);
    const vig = ctx.createRadialGradient(
      vp.screen.w * 0.5,
      vp.screen.h * 0.48,
      vigR0,
      vp.screen.w * 0.5,
      vp.screen.h * 0.5,
      vigR1,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2,6,18,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, vp.screen.w, vp.screen.h);

    ctx.restore();
  }

  private renderHangarBackground(ctx: CanvasRenderingContext2D, time: number): void {
    const hangarBg = this.assetManager?.getBg('hangar_select_bg');
    if (hangarBg) {
      // Draw loaded 16:9 hangar bay image cleanly filling 800x450
      const scale = Math.max(LOGICAL_W / hangarBg.width, LOGICAL_H / hangarBg.height);
      const dw = hangarBg.width * scale;
      const dh = hangarBg.height * scale;
      ctx.drawImage(hangarBg, (LOGICAL_W - dw) * 0.5, (LOGICAL_H - dh) * 0.5, dw, dh);

      // Subtle atmospheric dark tint + cyan sheen so cards and text pop crisply
      const veil = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      veil.addColorStop(0, 'rgba(3, 10, 24, 0.45)');
      veil.addColorStop(0.55, 'rgba(4, 14, 32, 0.25)');
      veil.addColorStop(1, 'rgba(2, 8, 20, 0.58)');
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Subtle drifting dust motes
      ctx.fillStyle = 'rgba(150, 245, 255, 0.35)';
      for (let i = 0; i < 14; i++) {
        const mx = ((i * 79 + time * (8 + (i % 4) * 3)) % (LOGICAL_W + 40)) - 20;
        const my = 60 + ((i * 47 + Math.sin(time + i) * 14) % 280);
        ctx.beginPath();
        ctx.arc(mx, my, 1 + (i % 2) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // Deep metallic hangar interior gradient (procedural fallback)
    const bg = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    bg.addColorStop(0, '#040a18');
    bg.addColorStop(0.55, '#091933');
    bg.addColorStop(0.8, '#0c2345');
    bg.addColorStop(1, '#060f21');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Overhead structural ceiling arches & glowing cyan light strips
    for (let i = 0; i < 5; i++) {
      const archY = 22 + i * 16;
      const alpha = 0.25 + i * 0.08;
      ctx.fillStyle = `rgba(12, 28, 56, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(0, archY);
      ctx.lineTo(LOGICAL_W * 0.14, archY + 18);
      ctx.lineTo(LOGICAL_W * 0.86, archY + 18);
      ctx.lineTo(LOGICAL_W, archY);
      ctx.lineTo(LOGICAL_W, archY - 12);
      ctx.lineTo(0, archY - 12);
      ctx.closePath();
      ctx.fill();

      // Overhead cyan LED strip
      ctx.fillStyle = `rgba(0, 240, 255, ${0.18 + (i % 2) * 0.18})`;
      ctx.fillRect(LOGICAL_W * 0.22 + i * 18, archY + 16, LOGICAL_W * 0.56 - i * 36, 2);
    }

    // Back wall perspective hangar trusses
    ctx.strokeStyle = 'rgba(0, 220, 255, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const topX = 140 + i * 65;
      const botX = (i - 4) * 145 + LOGICAL_W * 0.5;
      ctx.beginPath();
      ctx.moveTo(topX, 40);
      ctx.lineTo(botX, 340);
      ctx.stroke();
    }

    // Volumetric light beams streaming down from ceiling
    for (let i = 0; i < 4; i++) {
      const bx = 135 + i * 176;
      const beam = ctx.createLinearGradient(bx, 0, bx, 355);
      const col = i === 1 ? 'rgba(16, 255, 176, 0.07)' : i === 2 ? 'rgba(255, 184, 32, 0.05)' : i === 3 ? 'rgba(255, 56, 200, 0.055)' : 'rgba(0, 240, 255, 0.08)';
      beam.addColorStop(0, col);
      beam.addColorStop(0.85, 'rgba(0, 220, 255, 0.015)');
      beam.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(bx - 36, 0);
      ctx.lineTo(bx + 36, 0);
      ctx.lineTo(bx + 88, 360);
      ctx.lineTo(bx - 88, 360);
      ctx.closePath();
      ctx.fill();
    }

    // Reflective metallic hangar floor deck
    const floorY = 338;
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, LOGICAL_H);
    floorGrad.addColorStop(0, '#132847');
    floorGrad.addColorStop(0.35, '#0a162b');
    floorGrad.addColorStop(1, '#040914');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, LOGICAL_W, LOGICAL_H - floorY);

    // Horizon glow line
    ctx.fillStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.fillRect(0, floorY, LOGICAL_W, 1.5);

    // Perspective floor grid lines
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(LOGICAL_W * 0.5 + i * 55, floorY);
      ctx.lineTo(LOGICAL_W * 0.5 + i * 155, LOGICAL_H);
      ctx.stroke();
    }

    // Drifting ambient dust motes
    ctx.fillStyle = 'rgba(150, 245, 255, 0.38)';
    for (let i = 0; i < 18; i++) {
      const mx = ((i * 73 + time * (8 + (i % 4) * 3)) % (LOGICAL_W + 40)) - 20;
      const my = 70 + ((i * 41 + Math.sin(time + i) * 14) % 270);
      const r = 1 + (i % 3) * 0.5;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderTitleScreen(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    this.renderHangarBackground(ctx, data.time);

    // Dramatic 6-hero squad showcase across the hangar floor
    const showcase: Array<{ heroId: HeroId; x: number; y: number; accent: string; facing: 1 | -1; scale: number }> = [
      { heroId: 'aegis', x: 120, y: 312, accent: '#ffb820', facing: 1, scale: 1.55 },
      { heroId: 'kai', x: 226, y: 318, accent: '#ff4d6d', facing: 1, scale: 1.58 },
      { heroId: 'axel', x: 332, y: 324, accent: '#10ffb0', facing: 1, scale: 1.65 },
      { heroId: 'ray', x: 468, y: 324, accent: '#00f0ff', facing: -1, scale: 1.65 },
      { heroId: 'iris', x: 574, y: 318, accent: '#ff38c8', facing: -1, scale: 1.58 },
      { heroId: 'luna', x: 680, y: 312, accent: '#b87aff', facing: -1, scale: 1.55 },
    ];
    for (let i = 0; i < showcase.length; i++) {
      const s = showcase[i];
      const padGlow = ctx.createRadialGradient(s.x, s.y + 2, 4, s.x, s.y + 2, 48);
      padGlow.addColorStop(0, `${s.accent}48`);
      padGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = padGlow;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + 2, 48, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      const fakePlayer: PlayerState = {
        id: i,
        heroId: s.heroId,
        colorIndex: 0,
        accentColor: s.accent,
        x: s.x,
        y: s.y,
        vx: 0,
        vy: 0,
        width: 32,
        height: 54,
        facing: s.facing,
        grounded: true,
        jumpsRemaining: 1,
        maxJumps: 1,
        hp: 100,
        maxHp: 100,
        lives: 3,
        maxLives: 5,
        downed: false,
        downedTimer: 0,
        reviveProgress: 0,
        invulnTimer: 0,
        hoverTimer: 0,
        dashTimer: 0,
        dashCooldown: 0,
        attackTimer: 0,
        chargeTime: 0,
        warpCooldown: 0,
        warpStrikeTimer: 0,
        warpTargetId: 0,
        animTime: data.time,
        pose: 'idle',
        equippedWeapon: null,
      };

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.facing, 1);
      this.drawHeroSpriteOrFallback(ctx, fakePlayer, data.time, HERO_DRAW_HEIGHT * s.scale, false);
      ctx.restore();
    }

    // Soft dark vignette at bottom for crisp menu readability
    const botFade = ctx.createLinearGradient(0, 290, 0, LOGICAL_H);
    botFade.addColorStop(0, 'rgba(4, 10, 22, 0)');
    botFade.addColorStop(0.55, 'rgba(4, 10, 22, 0.76)');
    botFade.addColorStop(1, 'rgba(4, 10, 22, 0.94)');
    ctx.fillStyle = botFade;
    ctx.fillRect(0, 290, LOGICAL_W, LOGICAL_H - 290);

    // Main title banner
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const titleGrad = ctx.createLinearGradient(0, 56, 0, 126);
    titleGrad.addColorStop(0, '#ffffff');
    titleGrad.addColorStop(0.55, '#a0f6ff');
    titleGrad.addColorStop(1, '#00b8ff');
    ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0, 240, 255, 0.25)';
    ctx.fillText('CHROME VANGUARD', LOGICAL_W * 0.5, 96);
    ctx.fillStyle = titleGrad;
    ctx.fillText('CHROME VANGUARD', LOGICAL_W * 0.5, 94);

    // Subtitle bar
    ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#8adfff';
    ctx.fillText('6 HEROES  //  4-PLAYER CO-OP  //  DYNAMIC SPLIT-SCREEN', LOGICAL_W * 0.5, 132);

    // Menu buttons (exact rects matching GameEngine.handleCanvasClick)
    const hasSave = Boolean(data.hasSaveData);
    const cursor = data.titleCursor ?? (hasSave ? 0 : 1);
    const pulse = 0.72 + 0.28 * Math.sin(data.time * 4.5);

    const bx = 250;
    const bw = 300;

    // 1. つづきから / CONTINUE (y: 316..362, h: 46)
    const cy = 316;
    const ch = 46;
    const contSel = cursor === 0 && hasSave;
    ctx.fillStyle = !hasSave
      ? 'rgba(10, 16, 28, 0.65)'
      : contSel
        ? 'rgba(0, 48, 78, 0.92)'
        : 'rgba(8, 22, 42, 0.86)';
    this.roundRect(ctx, bx, cy, bw, ch, 8);
    ctx.fill();
    ctx.strokeStyle = !hasSave
      ? 'rgba(90, 120, 150, 0.35)'
      : contSel
        ? `rgba(0, 240, 255, ${pulse})`
        : 'rgba(0, 200, 240, 0.45)';
    ctx.lineWidth = contSel ? 2.4 : 1.3;
    this.roundRect(ctx, bx + 1, cy + 1, bw - 2, ch - 2, 8);
    ctx.stroke();

    ctx.font = 'bold 15px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
    ctx.fillStyle = !hasSave ? '#6c8098' : '#ffffff';
    ctx.fillText(
      contSel ? '▶  つづきから  //  CONTINUE' : 'つづきから  //  CONTINUE',
      LOGICAL_W * 0.5,
      cy + 17,
    );
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    if (hasSave) {
      const eightCleared = data.clearedStages.filter((id) => id !== 'intro' && id !== 'final').length;
      const summary = data.finalCleared
        ? `CLEAR ★  SECTORS 8/8  •  WEAPONS ${data.unlockedWeapons.length}/8`
        : data.introCleared
          ? `SECTORS ${eightCleared}/8  •  WEAPONS ${data.unlockedWeapons.length}/8`
          : `WEAPONS ${data.unlockedWeapons.length}/8`;
      ctx.fillStyle = '#7cf7ff';
      ctx.fillText(summary, LOGICAL_W * 0.5, cy + 34);
    } else {
      ctx.fillStyle = '#5a6c80';
      ctx.fillText('セーブデータなし', LOGICAL_W * 0.5, cy + 34);
    }

    // 2. はじめから / NEW GAME (y: 374..416, h: 42)
    const ny = 374;
    const nh = 42;
    const newSel = cursor === 1;
    ctx.fillStyle = newSel ? 'rgba(42, 28, 12, 0.92)' : 'rgba(8, 20, 38, 0.86)';
    this.roundRect(ctx, bx, ny, bw, nh, 8);
    ctx.fill();
    ctx.strokeStyle = newSel ? `rgba(255, 196, 60, ${pulse})` : 'rgba(130, 170, 210, 0.42)';
    ctx.lineWidth = newSel ? 2.4 : 1.3;
    this.roundRect(ctx, bx + 1, ny + 1, bw - 2, nh - 2, 8);
    ctx.stroke();

    ctx.font = 'bold 15px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
    ctx.fillStyle = newSel ? '#fff5cc' : '#d6e6f5';
    ctx.fillText(
      newSel ? '▶  はじめから  //  NEW GAME' : 'はじめから  //  NEW GAME',
      LOGICAL_W * 0.5,
      ny + nh * 0.5,
    );

    // Control hint footer
    ctx.font = '10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#88aac4';
    ctx.fillText('↑↓ / W・S: 選択    ENTER / A・+: 決定    CLICK OK', LOGICAL_W * 0.5, 434);

    // Overwrite confirmation modal when NEW GAME is clicked with existing save
    if (data.titleConfirmNewGame) {
      ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      const mx = 200;
      const my = 158;
      const mw = 400;
      const mh = 166;
      const mg = ctx.createLinearGradient(mx, my, mx, my + mh);
      mg.addColorStop(0, 'rgba(24, 18, 40, 0.98)');
      mg.addColorStop(1, 'rgba(10, 10, 24, 0.98)');
      ctx.fillStyle = mg;
      this.roundRect(ctx, mx, my, mw, mh, 10);
      ctx.fill();
      ctx.strokeStyle = '#ffb820';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
      ctx.fillStyle = '#ffd24d';
      ctx.fillText('NEW GAME CONFIRMATION', LOGICAL_W * 0.5, my + 28);

      ctx.font = 'bold 14px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('セーブデータを初期化して', LOGICAL_W * 0.5, my + 58);
      ctx.fillText('最初から始めますか？', LOGICAL_W * 0.5, my + 80);

      const choice = data.titleConfirmChoice ?? 0;
      // YES button: x=245, y=266, w=145, h=38
      const yesSel = choice === 1;
      ctx.fillStyle = yesSel ? 'rgba(180, 42, 64, 0.95)' : 'rgba(32, 16, 24, 0.92)';
      this.roundRect(ctx, 245, 266, 145, 38, 6);
      ctx.fill();
      ctx.strokeStyle = yesSel ? '#ff8ca0' : 'rgba(255, 100, 120, 0.45)';
      ctx.lineWidth = yesSel ? 2.2 : 1.2;
      ctx.stroke();
      ctx.font = 'bold 13px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(yesSel ? '▶ はい (YES)' : 'はい (YES)', 317.5, 285);

      // NO button: x=410, y=266, w=145, h=38
      const noSel = choice === 0;
      ctx.fillStyle = noSel ? 'rgba(0, 88, 120, 0.95)' : 'rgba(14, 24, 42, 0.92)';
      this.roundRect(ctx, 410, 266, 145, 38, 6);
      ctx.fill();
      ctx.strokeStyle = noSel ? '#00f0ff' : 'rgba(0, 200, 240, 0.45)';
      ctx.lineWidth = noSel ? 2.2 : 1.2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(noSel ? '▶ いいえ (NO)' : 'いいえ (NO)', 482.5, 285);
    }

    ctx.restore();
  }

  private renderSelectScreen(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    this.renderHangarBackground(ctx, data.time);

    // Header bar
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#eefaff';
    ctx.fillText('SQUAD SELECT', LOGICAL_W * 0.5, 24);

    ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#00f0ff';
    ctx.fillText(
      `6 HEROES  //  6 COLORS (NO DUPLICATES)  //  ACTIVE: ${data.players.length}P  //  [◀▶] HERO  [▲▼] COLOR`,
      LOGICAL_W * 0.5,
      43,
    );
    ctx.restore();

    // Sleek 6-Hero Roster Bar (y = 52..76)
    const rosterW = 114;
    const rosterH = 22;
    const rosterGap = 8;
    const rosterTotalW = HERO_IDS.length * rosterW + (HERO_IDS.length - 1) * rosterGap;
    const rosterStartX = (LOGICAL_W - rosterTotalW) * 0.5;
    const rosterY = 53;
    const pickedSet = new Set<HeroId>(data.players.map((pl) => pl.heroId));
    for (let i = 0; i < HERO_IDS.length; i++) {
      const hid = HERO_IDS[i];
      const prof = HERO_PROFILES[hid];
      const rx = rosterStartX + i * (rosterW + rosterGap);
      const isPicked = pickedSet.has(hid);
      ctx.save();
      ctx.fillStyle = isPicked ? 'rgba(10, 32, 62, 0.92)' : 'rgba(6, 14, 30, 0.72)';
      this.roundRect(ctx, rx, rosterY, rosterW, rosterH, 5);
      ctx.fill();
      ctx.strokeStyle = isPicked ? prof.color : 'rgba(140, 190, 230, 0.28)';
      ctx.lineWidth = isPicked ? 1.5 : 1;
      ctx.stroke();

      // Color pip
      ctx.fillStyle = prof.color;
      ctx.beginPath();
      ctx.arc(rx + 11, rosterY + rosterH * 0.5, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
      ctx.fillStyle = isPicked ? '#ffffff' : '#b8cfe4';
      ctx.fillText(HERO_DISPLAY_NAMES[hid], rx + 20, rosterY + rosterH * 0.5);

      ctx.textAlign = 'right';
      ctx.font = 'bold 8.5px "Consolas", "Courier New", monospace';
      ctx.fillStyle = prof.color;
      ctx.fillText(`HP ${prof.hp}`, rx + rosterW - 7, rosterY + rosterH * 0.5);
      ctx.restore();
    }

    const roleTags: Record<HeroId, string> = {
      ray: 'GUNBLADE • SLASH WAVE',
      axel: 'BUSTER • PIERCE BEAM',
      iris: 'DUAL GUN • 2-JUMP',
      kai: 'CYBER NINJA • 2-JUMP',
      aegis: 'PALADIN • SHIELD LANCE',
      luna: 'TECHNO-MAGE • GLIDE',
    };

    const cardW = 176;
    const cardH = 282;
    const gap = 16;
    const totalW = cardW * 4 + gap * 3;
    const startX = (LOGICAL_W - totalW) * 0.5;
    const cardY = 86;

    for (let slot = 0; slot < 4; slot++) {
      const cx = startX + slot * (cardW + gap);
      const p = data.players.find((pl) => pl.id === slot);
      const colorOpt = p ? PLAYER_COLOR_PALETTE[p.colorIndex] ?? PLAYER_COLOR_PALETTE[0] : PLAYER_COLOR_PALETTE[slot % PLAYER_COLOR_PALETTE.length];
      const accent = p ? p.accentColor : colorOpt.hex;

      ctx.save();
      if (p) {
        const prof = HERO_PROFILES[p.heroId];
        // Active slot glass card
        const cardGrad = ctx.createLinearGradient(cx, cardY, cx, cardY + cardH);
        cardGrad.addColorStop(0, 'rgba(8, 22, 46, 0.88)');
        cardGrad.addColorStop(1, 'rgba(5, 13, 28, 0.92)');
        ctx.fillStyle = cardGrad;
        this.roundRect(ctx, cx, cardY, cardW, cardH, 10);
        ctx.fill();

        // Top accent bar
        ctx.fillStyle = accent;
        this.roundRect(ctx, cx, cardY, cardW, 6, 3);
        ctx.fill();

        // Soft glowing border
        ctx.strokeStyle = `${accent}bb`;
        ctx.lineWidth = 1.5;
        this.roundRect(ctx, cx + 0.75, cardY + 0.75, cardW - 1.5, cardH - 1.5, 10);
        ctx.stroke();

        // Slot header badge
        ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = accent;
        ctx.fillText(`${slot + 1}P`, cx + 12, cardY + 14);

        ctx.textAlign = 'right';
        ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
        ctx.fillStyle = `${accent}ee`;
        ctx.fillText(`▲ ${colorOpt.name} ▼  HP ${prof.hp}`, cx + cardW - 10, cardY + 16);

        // Glowing hangar pedestal behind hero
        const pedX = cx + cardW * 0.5;
        const pedY = cardY + 194;
        const pedGlow = ctx.createRadialGradient(pedX, pedY, 4, pedX, pedY, 62);
        pedGlow.addColorStop(0, `${accent}55`);
        pedGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pedGlow;
        ctx.beginPath();
        ctx.ellipse(pedX, pedY, 62, 16, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(pedX, pedY, 46, 9, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Enlarged animated 3D hero preview
        const previewPlayer: PlayerState = {
          ...p,
          pose: 'idle',
          animTime: data.time,
          facing: 1,
        };
        ctx.save();
        ctx.translate(pedX - 2, pedY - 2);
        this.drawHeroSpriteOrFallback(ctx, previewPlayer, data.time, HERO_DRAW_HEIGHT * 2.02, false);
        ctx.restore();

        // Hero name + cycle arrows
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(HERO_DISPLAY_NAMES[p.heroId], pedX, cardY + 225);

        ctx.font = 'bold 14px "Consolas", "Courier New", monospace';
        ctx.fillStyle = `${accent}cc`;
        ctx.fillText('◀', cx + 22, cardY + 225);
        ctx.fillText('▶', cx + cardW - 22, cardY + 225);

        // Role subtitle
        ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
        ctx.fillStyle = prof.color;
        ctx.fillText(roleTags[p.heroId], pedX, cardY + 247);

        // Japanese hero title + control hint
        ctx.font = '8px "Consolas", "Courier New", monospace';
        ctx.fillStyle = 'rgba(180, 220, 255, 0.72)';
        const hint =
          slot === 0
            ? '[A/D] キャラ  [W/S] 色  (上クリック可)'
            : slot === 1
              ? '[←/→] キャラ  [↑/↓] 色  (上クリック可)'
              : 'PAD 左右:キャラ 上下:色';
        ctx.fillText(hint, pedX, cardY + 266);
      } else {
        // Inactive empty hangar bay slot
        ctx.fillStyle = 'rgba(6, 14, 28, 0.52)';
        this.roundRect(ctx, cx, cardY, cardW, cardH, 10);
        ctx.fill();

        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
        ctx.lineWidth = 1.2;
        this.roundRect(ctx, cx + 1, cardY + 1, cardW - 2, cardH - 2, 10);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 14px "Consolas", "Courier New", monospace';
        ctx.fillStyle = 'rgba(160, 200, 235, 0.45)';
        ctx.fillText(`${slot + 1}P SLOT`, cx + cardW * 0.5, cardY + cardH * 0.43);

        ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
        ctx.fillStyle = 'rgba(0, 240, 255, 0.5)';
        ctx.fillText('OFFLINE', cx + cardW * 0.5, cardY + cardH * 0.52);

        ctx.font = '9px "Consolas", "Courier New", monospace';
        ctx.fillStyle = 'rgba(180, 210, 240, 0.45)';
        ctx.fillText(`+ CLICK OR DEBUG ${slot + 1}P`, cx + cardW * 0.5, cardY + cardH * 0.62);
      }
      ctx.restore();
    }

    // Bottom START MISSION button
    const btnW = 248;
    const btnH = 44;
    const btnX = (LOGICAL_W - btnW) * 0.5;
    const btnY = 384;
    const pulse = 0.78 + 0.22 * Math.sin(data.time * 4.5);

    ctx.save();
    const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY);
    btnGrad.addColorStop(0, 'rgba(0, 140, 200, 0.85)');
    btnGrad.addColorStop(0.5, 'rgba(0, 210, 240, 0.9)');
    btnGrad.addColorStop(1, 'rgba(16, 220, 165, 0.85)');
    ctx.fillStyle = btnGrad;
    this.roundRect(ctx, btnX, btnY, btnW, btnH, 9);
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 255, 255, ${pulse})`;
    ctx.lineWidth = 1.8;
    this.roundRect(ctx, btnX + 1, btnY + 1, btnW - 2, btnH - 2, 9);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#041224';
    ctx.fillText('START MISSION', LOGICAL_W * 0.5, btnY + btnH * 0.5);
    ctx.restore();
  }

  private renderStageBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
    stageId: StageId,
    theme?: StageTheme,
  ): void {
    const cfg = getStageConfig(stageId);
    if (cfg.worldId === 'sky') {
      this.renderSkyWorldBg(ctx, w, h, camX, camY, time, theme);
      return;
    }
    if (cfg.worldId === 'ocean') {
      this.renderOceanWorldBg(ctx, w, h, camX, camY, time, theme);
      return;
    }
    if (cfg.worldId === 'space') {
      this.renderSpaceWorldBg(ctx, w, h, camX, camY, time, theme);
      return;
    }
    switch (stageId) {
      case 'magma':
        this.renderMagmaBg(ctx, w, h, camX, camY, time);
        return;
      case 'cryo':
        this.renderCryoBg(ctx, w, h, camX, camY, time);
        return;
      case 'volt':
        this.renderVoltBg(ctx, w, h, camX, camY, time);
        return;
      case 'venom':
        this.renderVenomBg(ctx, w, h, camX, camY, time);
        return;
      case 'gravity':
        this.renderGravityBg(ctx, w, h, camX, camY, time);
        return;
      case 'solar':
        this.renderSolarBg(ctx, w, h, camX, camY, time);
        return;
      case 'hydro':
        this.renderHydroBg(ctx, w, h, camX, camY, time);
        return;
      case 'phantom':
        this.renderPhantomBg(ctx, w, h, camX, camY, time);
        return;
      case 'final':
        this.renderFinalOmegaBg(ctx, w, h, camX, camY, time);
        return;
      case 'intro':
      default:
        this.renderCyberCityBackground(ctx, w, h, camX, camY, time, theme);
        return;
    }
  }

  /** World 2: Sunlit Sky Archipelago — clouds, floating islands, golden sun rays & airships */
  private renderSkyWorldBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
    theme?: StageTheme,
  ): void {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, theme?.skyTop ?? '#164d88');
    g.addColorStop(0.55, theme?.skyMid ?? '#469ad8');
    g.addColorStop(1, theme?.skyBot ?? '#f8d29c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Radiant sky sun & soft volumetric rays
    const sunX = w * 0.76 - ((camX * 0.02) % (w * 0.5));
    const sunY = h * 0.22;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
    sunGlow.addColorStop(0, 'rgba(255, 250, 220, 0.92)');
    sunGlow.addColorStop(0.3, 'rgba(255, 225, 145, 0.36)');
    sunGlow.addColorStop(1, 'rgba(255, 210, 120, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 150, 0, Math.PI * 2);
    ctx.fill();

    // Distant floating islands (slow parallax)
    const islSpan = 260;
    const islOff = -((camX * 0.09) % islSpan);
    for (let x = islOff - islSpan; x < w + islSpan; x += islSpan) {
      const idx = Math.floor((x - islOff + camX * 0.09) / islSpan);
      const iy = h * 0.44 + Math.sin(idx * 1.9) * 34 - ((camY * 0.04) % 40);
      ctx.fillStyle = 'rgba(28, 52, 84, 0.42)';
      ctx.beginPath();
      ctx.moveTo(x + 20, iy);
      ctx.lineTo(x + 120, iy);
      ctx.lineTo(x + 92, iy + 36);
      ctx.lineTo(x + 68, iy + 52);
      ctx.lineTo(x + 42, iy + 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(130, 220, 150, 0.35)';
      ctx.fillRect(x + 24, iy - 4, 92, 5);
    }

    // Layered drifting clouds
    for (let layer = 0; layer < 2; layer++) {
      const span = layer === 0 ? 220 : 180;
      const spd = layer === 0 ? 10 : 22;
      const px = layer === 0 ? 0.14 : 0.28;
      const off = -(((camX * px + time * spd) % span) + span) % span;
      ctx.fillStyle = layer === 0 ? 'rgba(255, 250, 240, 0.26)' : 'rgba(255, 255, 255, 0.38)';
      for (let x = off - span; x < w + span; x += span) {
        const cy = (layer === 0 ? h * 0.62 : h * 0.80) + Math.sin(x * 0.02 + layer) * 14;
        ctx.beginPath();
        ctx.ellipse(x + 50, cy, 58, 16, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 90, cy - 8, 42, 18, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 125, cy + 2, 46, 14, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Tiny distant skyship silhouette
    const sx = w - (((time * 18 + camX * 0.05) % (w + 180)) - 90);
    const sy = h * 0.30 + Math.sin(time * 1.4) * 6;
    ctx.fillStyle = 'rgba(26, 42, 70, 0.45)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 34, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(sx - 12, sy + 11, 24, 6);
  }

  /** World 3: Deep Ocean Realm — caustic light shafts, rising bubble streams & coral silhouettes */
  private renderOceanWorldBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
    theme?: StageTheme,
  ): void {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, theme?.skyTop ?? '#042a46');
    g.addColorStop(0.55, theme?.skyMid ?? '#0b5878');
    g.addColorStop(1, theme?.skyBot ?? '#1692a6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Swaying diagonal sunlight caustic shafts from the surface
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const bx = ((i * 170 - camX * 0.08) % (w + 220) + (w + 220)) % (w + 220) - 110;
      const sway = Math.sin(time * 0.7 + i * 1.3) * 28;
      const shaft = ctx.createLinearGradient(bx + sway, 0, bx - 40, h);
      shaft.addColorStop(0, 'rgba(130, 245, 255, 0.16)');
      shaft.addColorStop(1, 'rgba(40, 180, 220, 0)');
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(bx + sway - 24, 0);
      ctx.lineTo(bx + sway + 34, 0);
      ctx.lineTo(bx - 18, h);
      ctx.lineTo(bx - 88, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Distant swaying kelp / coral silhouettes along ocean floor
    const span = 120;
    const off = -((camX * 0.18) % span);
    ctx.fillStyle = 'rgba(4, 24, 38, 0.52)';
    for (let x = off - span; x < w + span; x += span) {
      const idx = Math.floor((x - off + camX * 0.18) / span);
      const sway = Math.sin(time * 1.6 + idx) * 10;
      const kh = 80 + ((idx * 37) % 60);
      ctx.beginPath();
      ctx.moveTo(x + 20, h);
      ctx.quadraticCurveTo(x + 20 + sway, h - kh * 0.5, x + 32 + sway * 1.4, h - kh);
      ctx.quadraticCurveTo(x + 42 + sway, h - kh * 0.5, x + 44, h);
      ctx.closePath();
      ctx.fill();
    }

    // Rising bubble columns & bioluminescent motes
    ctx.strokeStyle = 'rgba(180, 250, 255, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 20; i++) {
      const bx = ((i * 53 + Math.sin(time + i) * 14 - camX * 0.25) % w + w) % w;
      const by = ((h - ((time * (28 + (i % 5) * 8) + i * 47 + camY * 0.2) % h)) % h + h) % h;
      const r = 2 + (i % 4) * 1.3;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** World 4: Galactic Frontier — twinkling parallax stars, nebula clouds, ringed planet & meteors */
  private renderSpaceWorldBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
    theme?: StageTheme,
  ): void {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, theme?.skyTop ?? '#03030c');
    g.addColorStop(0.55, theme?.skyMid ?? '#0e0a2c');
    g.addColorStop(1, theme?.skyBot ?? '#241046');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Swirling nebula glows
    const nx1 = w * 0.32 - ((camX * 0.03) % 180);
    const neb1 = ctx.createRadialGradient(nx1, h * 0.34, 10, nx1, h * 0.34, 210);
    neb1.addColorStop(0, `${theme?.accentColor ?? '#a878ff'}2e`);
    neb1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb1;
    ctx.beginPath();
    ctx.arc(nx1, h * 0.34, 210, 0, Math.PI * 2);
    ctx.fill();

    // Giant ringed planet in the far horizon
    const px = w * 0.74 - ((camX * 0.025) % 160);
    const py = h * 0.36;
    const pr = 56;
    const pGrad = ctx.createRadialGradient(px - 18, py - 18, 6, px, py, pr);
    pGrad.addColorStop(0, '#f0d8ff');
    pGrad.addColorStop(0.5, theme?.accentColor ?? '#7c48d8');
    pGrad.addColorStop(1, '#120826');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-0.24);
    ctx.strokeStyle = 'rgba(225, 205, 255, 0.38)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 1.85, pr * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Multi-layer parallax twinkling starfield
    for (let i = 0; i < 64; i++) {
      const layer = i % 3;
      const parallax = layer === 0 ? 0.05 : layer === 1 ? 0.12 : 0.22;
      const sx = (((i * 97.3) - camX * parallax) % w + w) % w;
      const sy = (((i * 53.7) - camY * parallax * 0.6) % h + h) % h;
      const tw = 0.45 + 0.55 * Math.sin(time * (2.0 + layer) + i * 1.7);
      ctx.fillStyle = `rgba(235, 244, 255, ${tw * (layer === 2 ? 0.95 : 0.65)})`;
      const sz = layer === 2 ? 2.1 : 1.3;
      ctx.fillRect(sx, sy, sz, sz);
    }
  }

  private renderMagmaBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-24, Math.min(24, (270 - camY) * 0.06));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#140507');
    sky.addColorStop(0.42, '#2d0c09');
    sky.addColorStop(0.76, '#6e1c0a');
    sky.addColorStop(1, '#d9480f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Distant volcanic cavern arches & glowing magma falls
    const archSpan = 260;
    const offFar = -(((camX * 0.12) % archSpan) + archSpan) % archSpan;
    for (let x = offFar - archSpan; x < w + archSpan; x += archSpan) {
      // Glowing lava fall behind cavern ribs
      const fallGrad = ctx.createLinearGradient(x + 120, 0, x + 120, h);
      fallGrad.addColorStop(0, 'rgba(255, 110, 20, 0)');
      fallGrad.addColorStop(0.28, 'rgba(255, 95, 15, 0.25)');
      fallGrad.addColorStop(1, 'rgba(255, 200, 60, 0.55)');
      ctx.fillStyle = fallGrad;
      ctx.fillRect(x + 110, h * 0.18 + py, 22, h);

      // Rock pillar silhouette
      ctx.fillStyle = '#1c090a';
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 16, 0);
      ctx.lineTo(x + 74, 0);
      ctx.lineTo(x + 92, h);
      ctx.closePath();
      ctx.fill();
      // Molten conduit vein along pillar
      ctx.fillStyle = `rgba(255, 120, 25, ${0.42 + 0.2 * Math.sin(time * 2.4 + x * 0.01)})`;
      ctx.fillRect(x + 42, 0, 4, h);
    }

    // Mid-ground industrial smelter pillars
    const pilSpan = 190;
    const offMid = -(((camX * 0.28) % pilSpan) + pilSpan) % pilSpan;
    for (let x = offMid - pilSpan; x < w + pilSpan; x += pilSpan) {
      ctx.fillStyle = '#240f10';
      ctx.fillRect(x, 0, 28, h);
      ctx.fillStyle = '#3b1815';
      ctx.fillRect(x + 2, 0, 5, h);
      // Furnace grate vents glowing orange
      for (let vy = 40 + py; vy < h - 60; vy += 64) {
        ctx.fillStyle = '#ff6b1a';
        ctx.fillRect(x + 8, vy, 12, 8);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(x + 10, vy + 2, 8, 4);
      }
      // Overhead diagonal girder
      ctx.strokeStyle = '#331515';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x + 28, 30 + py);
      ctx.lineTo(x + pilSpan, 68 + py);
      ctx.stroke();
    }

    // Glowing magma river horizon haze
    const lavaY = h * 0.82 + py * 0.8;
    const lavaGlow = ctx.createLinearGradient(0, lavaY - 60, 0, h);
    lavaGlow.addColorStop(0, 'rgba(255, 80, 10, 0)');
    lavaGlow.addColorStop(0.55, 'rgba(255, 110, 20, 0.32)');
    lavaGlow.addColorStop(1, 'rgba(255, 185, 50, 0.62)');
    ctx.fillStyle = lavaGlow;
    ctx.fillRect(0, lavaY - 60, w, h - lavaY + 60);

    // Rising glowing embers
    for (let i = 0; i < 28; i++) {
      const ex = (((i * 89 + Math.sin(time * 1.4 + i) * 26 - camX * 0.35) % w) + w) % w;
      const ey = h - (((time * (28 + (i % 5) * 12) + i * 53) % (h + 30)));
      const r = 1.2 + (i % 3) * 0.8;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 220, 90, 0.85)' : 'rgba(255, 105, 25, 0.8)';
      ctx.beginPath();
      ctx.arc(ex, ey, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderCryoBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-22, Math.min(22, (270 - camY) * 0.06));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#041226');
    sky.addColorStop(0.45, '#0a294d');
    sky.addColorStop(0.8, '#164d75');
    sky.addColorStop(1, '#317ea6');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Northern aurora ribbons
    for (let a = 0; a < 3; a++) {
      ctx.save();
      ctx.beginPath();
      const baseY = 58 + a * 32 + py * 0.4;
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= w; x += 24) {
        const wave = Math.sin(x * 0.011 + time * (0.45 + a * 0.14) + a * 2.1) * 18;
        ctx.lineTo(x, baseY + wave);
      }
      ctx.lineTo(w, baseY + 54);
      ctx.lineTo(0, baseY + 54);
      ctx.closePath();
      const ag = ctx.createLinearGradient(0, baseY - 18, 0, baseY + 54);
      ag.addColorStop(0, a === 1 ? 'rgba(60, 255, 220, 0)' : 'rgba(90, 220, 255, 0)');
      ag.addColorStop(0.45, a === 1 ? 'rgba(60, 255, 210, 0.2)' : 'rgba(110, 225, 255, 0.22)');
      ag.addColorStop(1, 'rgba(90, 180, 255, 0)');
      ctx.fillStyle = ag;
      ctx.fill();
      ctx.restore();
    }

    // Far giant crystalline ice spires
    const farSpan = 160;
    const offFar = -(((camX * 0.14) % farSpan) + farSpan) % farSpan;
    for (let x = offFar - farSpan; x < w + farSpan; x += farSpan) {
      const sh = 140 + ((Math.abs(Math.floor((x + camX * 0.14) / farSpan)) * 53) % 120);
      const sg = ctx.createLinearGradient(x, h - sh, x + 78, h);
      sg.addColorStop(0, 'rgba(185, 244, 255, 0.42)');
      sg.addColorStop(0.5, 'rgba(72, 165, 218, 0.26)');
      sg.addColorStop(1, 'rgba(16, 56, 94, 0.45)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 36, h - sh + py);
      ctx.lineTo(x + 76, h);
      ctx.closePath();
      ctx.fill();
      // Crystalline bright facet ridge
      ctx.fillStyle = 'rgba(220, 252, 255, 0.28)';
      ctx.beginPath();
      ctx.moveTo(x + 36, h - sh + py);
      ctx.lineTo(x + 48, h);
      ctx.lineTo(x + 32, h);
      ctx.closePath();
      ctx.fill();
    }

    // Mid-ground frozen data-vault monoliths
    const monoSpan = 210;
    const offMid = -(((camX * 0.28) % monoSpan) + monoSpan) % monoSpan;
    for (let x = offMid - monoSpan; x < w + monoSpan; x += monoSpan) {
      ctx.fillStyle = 'rgba(14, 42, 74, 0.72)';
      ctx.fillRect(x + 20, h * 0.36 + py, 56, h);
      ctx.fillStyle = 'rgba(140, 240, 255, 0.55)';
      ctx.fillRect(x + 24, h * 0.36 + py, 3, h);
      ctx.fillStyle = 'rgba(120, 235, 255, 0.42)';
      for (let ly = h * 0.42 + py; ly < h; ly += 28) {
        ctx.fillRect(x + 34, ly, 28, 3);
      }
    }

    // Falling snow particles
    ctx.fillStyle = 'rgba(235, 250, 255, 0.85)';
    for (let i = 0; i < 36; i++) {
      const sx = (((i * 67 + Math.sin(time * 0.9 + i) * 32 - camX * 0.4) % w) + w) % w;
      const sy = (((time * (24 + (i % 5) * 9) + i * 37) % (h + 16)));
      const r = 1 + (i % 3) * 0.65;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderVoltBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-22, Math.min(22, (270 - camY) * 0.06));
    const flashPhase = (time * 0.45) % 3.7;
    const lightningFlash = flashPhase < 0.08 ? 0.45 : flashPhase > 0.14 && flashPhase < 0.2 ? 0.26 : 0;

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#090918');
    sky.addColorStop(0.5, '#191b3a');
    sky.addColorStop(0.85, '#2b2f5c');
    sky.addColorStop(1, '#3b3c68');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    if (lightningFlash > 0) {
      ctx.fillStyle = `rgba(255, 248, 175, ${lightningFlash * 0.4})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Thunderhead storm clouds
    for (let i = 0; i < 8; i++) {
      const cx = (((i * 150 - camX * 0.08 + time * 10) % (w + 240)) + (w + 240)) % (w + 240) - 120;
      const cy = 48 + (i % 3) * 28 + py * 0.3;
      const cg = ctx.createRadialGradient(cx, cy, 12, cx, cy, 110);
      cg.addColorStop(0, 'rgba(54, 58, 108, 0.55)');
      cg.addColorStop(1, 'rgba(18, 20, 42, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 120, 42, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant Tesla coil pylons with crackling arcs
    const pylonSpan = 220;
    const offMid = -(((camX * 0.22) % pylonSpan) + pylonSpan) % pylonSpan;
    for (let x = offMid - pylonSpan; x < w + pylonSpan; x += pylonSpan) {
      const tx = x + 110;
      const topY = 92 + py;
      ctx.strokeStyle = '#14172b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(tx - 32, h);
      ctx.lineTo(tx - 6, topY + 26);
      ctx.moveTo(tx + 32, h);
      ctx.lineTo(tx + 6, topY + 26);
      ctx.stroke();

      // Insulator rings
      ctx.fillStyle = '#2d335c';
      for (let r = 0; r < 4; r++) {
        ctx.fillRect(tx - 16 + r * 2, topY + 28 + r * 14, 32 - r * 4, 5);
      }
      // Glowing coil orb
      const pulse = 0.65 + 0.35 * Math.sin(time * 9 + x);
      const orbG = ctx.createRadialGradient(tx, topY + 14, 2, tx, topY + 14, 24);
      orbG.addColorStop(0, '#fffce0');
      orbG.addColorStop(0.4, `rgba(255, 224, 65, ${pulse * 0.8})`);
      orbG.addColorStop(1, 'rgba(255, 220, 40, 0)');
      ctx.fillStyle = orbG;
      ctx.beginPath();
      ctx.arc(tx, topY + 14, 24, 0, Math.PI * 2);
      ctx.fill();

      // Crackling arc between pylons
      ctx.strokeStyle = `rgba(255, 238, 120, ${0.28 + 0.24 * pulse})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tx, topY + 14);
      const midX = tx + pylonSpan * 0.5;
      const jitter = Math.sin(time * 28 + x) * 14;
      ctx.lineTo(midX - 30, topY + 24 + jitter);
      ctx.lineTo(midX + 25, topY + 18 - jitter);
      ctx.lineTo(tx + pylonSpan, topY + 14);
      ctx.stroke();
    }

    // Diagonal storm rain
    ctx.strokeStyle = 'rgba(180, 210, 255, 0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 42; i++) {
      const rx = (((i * 47 - time * 140 - camX * 0.35) % (w + 80)) + (w + 80)) % (w + 80) - 40;
      const ry = ((time * 420 + i * 73) % (h + 40)) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 9, ry + 22);
    }
    ctx.stroke();
  }

  private renderVenomBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-22, Math.min(22, (270 - camY) * 0.06));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#04120c');
    sky.addColorStop(0.5, '#0a2b1c');
    sky.addColorStop(0.85, '#134729');
    sky.addColorStop(1, '#1e6935');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Background industrial pipework
    ctx.fillStyle = '#0c1f16';
    ctx.fillRect(0, 68 + py, w, 14);
    ctx.fillRect(0, 142 + py, w, 9);
    ctx.fillStyle = 'rgba(90, 255, 130, 0.25)';
    ctx.fillRect(0, 72 + py, w, 2);

    // Giant bio-reactor containment vats with rising bubbles
    const vatSpan = 210;
    const offMid = -(((camX * 0.2) % vatSpan) + vatSpan) % vatSpan;
    for (let x = offMid - vatSpan; x < w + vatSpan; x += vatSpan) {
      const vx = x + 65;
      const vw = 76;
      const vt = 56 + py;
      const vh = h - vt - 24;
      const vg = ctx.createLinearGradient(vx, vt, vx + vw, vt);
      vg.addColorStop(0, 'rgba(20, 90, 48, 0.65)');
      vg.addColorStop(0.45, 'rgba(95, 255, 120, 0.34)');
      vg.addColorStop(1, 'rgba(18, 70, 38, 0.72)');
      ctx.fillStyle = vg;
      this.roundRect(ctx, vx, vt, vw, vh, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 255, 150, 0.38)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Metal cap rings
      ctx.fillStyle = '#12291e';
      ctx.fillRect(vx - 6, vt - 8, vw + 12, 14);
      ctx.fillRect(vx - 6, vt + vh - 6, vw + 12, 14);

      // Rising acid bubbles inside vat
      for (let b = 0; b < 5; b++) {
        const bx = vx + 16 + ((b * 13) % (vw - 28)) + Math.sin(time * 2 + b + x) * 4;
        const by = vt + vh - 12 - (((time * (26 + b * 7) + b * 43) % Math.max(40, vh - 24)));
        ctx.fillStyle = 'rgba(185, 255, 160, 0.55)';
        ctx.beginPath();
        ctx.arc(bx, by, 2.5 + (b % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Emerald mist + floating spores
    const mist = ctx.createLinearGradient(0, h * 0.6, 0, h);
    mist.addColorStop(0, 'rgba(20, 120, 50, 0)');
    mist.addColorStop(1, 'rgba(65, 255, 110, 0.28)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, h * 0.6, w, h * 0.4);

    ctx.fillStyle = 'rgba(170, 255, 115, 0.72)';
    for (let i = 0; i < 24; i++) {
      const sx = (((i * 83 + Math.sin(time + i) * 22 - camX * 0.32) % w) + w) % w;
      const sy = h - (((time * (16 + (i % 4) * 8) + i * 61) % (h + 20)));
      ctx.beginPath();
      ctx.arc(sx, sy, 1.4 + (i % 2) * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderGravityBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-22, Math.min(22, (270 - camY) * 0.05));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#040210');
    sky.addColorStop(0.55, '#0e0728');
    sky.addColorStop(1, '#22104a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Deep twinkling starfield
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    const starSpanY = Math.max(1, safeH * 0.78);
    for (let i = 0; i < 65; i++) {
      const sx = (((i * 97 - camX * 0.04) % safeW) + safeW) % safeW;
      const sy = (i * 53) % starSpanY;
      const tw = 0.45 + 0.55 * Math.sin(time * 2.2 + i * 1.7);
      ctx.fillStyle = i % 5 === 0 ? `rgba(210, 160, 255, ${tw})` : `rgba(235, 245, 255, ${tw * 0.85})`;
      ctx.fillRect(sx, sy, i % 9 === 0 ? 2.2 : 1.3, i % 9 === 0 ? 2.2 : 1.3);
    }

    // Curved glowing planet horizon below
    const planetR = Math.max(24, w * 1.15);
    const planetCx = w * 0.5;
    const planetCy = h + planetR - 96 + py;
    const atmo = ctx.createRadialGradient(
      planetCx,
      planetCy,
      Math.max(0, planetR - 20),
      planetCx,
      planetCy,
      Math.max(1, planetR + 55),
    );
    atmo.addColorStop(0, 'rgba(130, 75, 255, 0.55)');
    atmo.addColorStop(0.4, 'rgba(180, 110, 255, 0.25)');
    atmo.addColorStop(1, 'rgba(60, 20, 140, 0)');
    ctx.fillStyle = atmo;
    ctx.beginPath();
    ctx.arc(planetCx, planetCy, planetR + 55, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0c0824';
    ctx.beginPath();
    ctx.arc(planetCx, planetCy, planetR, 0, Math.PI * 2);
    ctx.fill();

    // Orbital station ring arching across sky
    ctx.save();
    ctx.strokeStyle = 'rgba(185, 130, 255, 0.32)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(w * 0.52 - (camX * 0.05) % 40, h * 0.36 + py, Math.max(1, w * 0.62), 72, -0.14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(235, 210, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Floating orbital debris & crystal shards
    const dySpan = Math.max(20, h - 140);
    for (let i = 0; i < 14; i++) {
      const dx = (((i * 112 - camX * 0.22 + time * 10) % (w + 60)) + (w + 60)) % (w + 60) - 30;
      const dy = 70 + ((i * 61) % dySpan) + Math.sin(time * 1.2 + i) * 14 + py;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(time * 0.35 + i);
      ctx.fillStyle = i % 3 === 0 ? '#7848d8' : '#2a224d';
      ctx.fillRect(-7, -4, 14, 8);
      ctx.fillStyle = '#d4aaff';
      ctx.fillRect(-7, -4, 14, 2);
      ctx.restore();
    }
  }

  private renderSolarBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-20, Math.min(20, (270 - camY) * 0.05));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#2a1204');
    sky.addColorStop(0.4, '#703208');
    sky.addColorStop(0.76, '#cc6a14');
    sky.addColorStop(1, '#ffb838');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Blazing giant golden sun disc with radiating god-rays
    const sunX = w * 0.56 - (camX * 0.03) % 60;
    const sunY = h * 0.34 + py;
    ctx.save();
    ctx.translate(sunX, sunY);
    ctx.rotate(time * 0.06);
    for (let i = 0; i < 12; i++) {
      ctx.rotate((Math.PI * 2) / 12);
      ctx.fillStyle = 'rgba(255, 224, 110, 0.09)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-18, -w);
      ctx.lineTo(18, -w);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const sunGlow = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 180);
    sunGlow.addColorStop(0, '#fffce6');
    sunGlow.addColorStop(0.32, '#ffd85c');
    sunGlow.addColorStop(0.65, 'rgba(255, 145, 30, 0.45)');
    sunGlow.addColorStop(1, 'rgba(255, 120, 10, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 180, 0, Math.PI * 2);
    ctx.fill();

    // Angled mirrored solar collector towers
    const twrSpan = 180;
    const offMid = -(((camX * 0.22) % twrSpan) + twrSpan) % twrSpan;
    for (let x = offMid - twrSpan; x < w + twrSpan; x += twrSpan) {
      const tx = x + 60;
      ctx.fillStyle = '#3d1c0c';
      ctx.fillRect(tx, h * 0.48 + py, 14, h);
      // Angled reflective mirror panel
      ctx.save();
      ctx.translate(tx + 7, h * 0.48 + py);
      ctx.rotate(-0.38);
      const mg = ctx.createLinearGradient(-34, -8, 34, 8);
      mg.addColorStop(0, '#5a2e14');
      mg.addColorStop(0.5, '#ffe694');
      mg.addColorStop(1, '#8c4412');
      ctx.fillStyle = mg;
      ctx.fillRect(-36, -6, 72, 12);
      ctx.restore();
    }

    // Golden horizon haze
    const haze = ctx.createLinearGradient(0, h * 0.65, 0, h);
    haze.addColorStop(0, 'rgba(255, 190, 70, 0)');
    haze.addColorStop(1, 'rgba(255, 220, 120, 0.36)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, h * 0.65, w, h * 0.35);
  }

  private renderHydroBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-22, Math.min(22, (270 - camY) * 0.05));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#04304c');
    sky.addColorStop(0.45, '#06203d');
    sky.addColorStop(0.85, '#04142b');
    sky.addColorStop(1, '#020b1a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Shimmering caustic sunbeams from ocean surface
    for (let i = 0; i < 6; i++) {
      const bx = (((i * 155 - camX * 0.1) % (w + 180)) + (w + 180)) % (w + 180) - 90;
      const sway = Math.sin(time * 0.9 + i * 1.4) * 24;
      const bg = ctx.createLinearGradient(bx, 0, bx + sway, h * 0.85);
      bg.addColorStop(0, 'rgba(85, 225, 255, 0.24)');
      bg.addColorStop(0.6, 'rgba(40, 175, 235, 0.08)');
      bg.addColorStop(1, 'rgba(0, 120, 200, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(bx - 16, 0);
      ctx.lineTo(bx + 26, 0);
      ctx.lineTo(bx + 76 + sway, h);
      ctx.lineTo(bx - 36 + sway, h);
      ctx.closePath();
      ctx.fill();
    }

    // Giant submerged cooling turbines
    const tSpan = 280;
    const offMid = -(((camX * 0.18) % tSpan) + tSpan) % tSpan;
    for (let x = offMid - tSpan; x < w + tSpan; x += tSpan) {
      const cx = x + 130;
      const cy = h * 0.56 + py;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(20, 76, 118, 0.55)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(time * 0.55);
      ctx.fillStyle = 'rgba(18, 66, 108, 0.6)';
      for (let b = 0; b < 6; b++) {
        ctx.rotate(Math.PI / 3);
        ctx.fillRect(-7, -64, 14, 58);
      }
      ctx.fillStyle = 'rgba(60, 210, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Rising bubbles
    ctx.strokeStyle = 'rgba(170, 240, 255, 0.55)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 28; i++) {
      const bx = (((i * 73 + Math.sin(time * 1.6 + i) * 14 - camX * 0.3) % w) + w) % w;
      const by = h - (((time * (26 + (i % 5) * 11) + i * 47) % (h + 24)));
      const r = 2 + (i % 4) * 1.4;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private renderPhantomBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const horizonY = h * 0.56 + Math.max(-18, Math.min(18, (270 - camY) * 0.05));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#020b0e');
    sky.addColorStop(0.55, '#04222a');
    sky.addColorStop(1, '#021216');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Horizon neon glow bar
    const hGlow = ctx.createLinearGradient(0, horizonY - 24, 0, horizonY + 24);
    hGlow.addColorStop(0, 'rgba(32, 240, 176, 0)');
    hGlow.addColorStop(0.5, 'rgba(32, 240, 176, 0.42)');
    hGlow.addColorStop(1, 'rgba(32, 240, 176, 0)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, horizonY - 24, w, 48);

    // Tron-style perspective neon wireframe floor
    ctx.strokeStyle = 'rgba(32, 240, 176, 0.34)';
    ctx.lineWidth = 1;
    const vanishX = w * 0.5;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(vanishX + i * 28, horizonY);
      ctx.lineTo(vanishX + i * 118, h);
      ctx.stroke();
    }
    const scroll = (time * 0.65) % 1;
    for (let row = 0; row < 10; row++) {
      const p = (row + scroll) / 10;
      const ry = horizonY + Math.pow(p, 1.9) * (h - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(w, ry);
      ctx.stroke();
    }

    // Floating wireframe diamonds/polyhedra
    for (let i = 0; i < 6; i++) {
      const px = (((i * 165 - camX * 0.14) % (w + 120)) + (w + 120)) % (w + 120) - 60;
      const py = 74 + (i % 3) * 46 + Math.sin(time * 1.4 + i) * 10;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(time * 0.5 + i);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(64, 255, 200, 0.42)' : 'rgba(120, 220, 255, 0.38)';
      ctx.lineWidth = 1.4;
      const s = 16 + (i % 2) * 8;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.lineTo(s, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Falling digital data streams
    ctx.fillStyle = 'rgba(80, 255, 195, 0.36)';
    for (let i = 0; i < 24; i++) {
      const sx = (((i * 39 - camX * 0.25) % w) + w) % w;
      const sy = ((time * (65 + (i % 4) * 32) + i * 71) % (h + 60)) - 40;
      ctx.fillRect(sx, sy, 2, 16 + (i % 3) * 10);
    }
  }

  private renderFinalOmegaBg(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
  ): void {
    const py = Math.max(-20, Math.min(20, (270 - camY) * 0.05));
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0c040c');
    sky.addColorStop(0.46, '#260818');
    sky.addColorStop(0.8, '#4a0f22');
    sky.addColorStop(1, '#1a0710');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Colossal rotating crimson-gold sovereign halo rings
    const hx = w * 0.52;
    const hy = h * 0.38 + py;
    ctx.save();
    ctx.translate(hx, hy);
    const haloGlow = ctx.createRadialGradient(0, 0, 24, 0, 0, 210);
    haloGlow.addColorStop(0, 'rgba(255, 200, 90, 0.25)');
    haloGlow.addColorStop(0.5, 'rgba(255, 40, 80, 0.16)');
    haloGlow.addColorStop(1, 'rgba(255, 40, 80, 0)');
    ctx.fillStyle = haloGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 210, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(time * 0.18);
    ctx.strokeStyle = 'rgba(255, 210, 95, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 128, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([18, 12]);
    ctx.strokeStyle = 'rgba(255, 65, 100, 0.5)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 156, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Grand obsidian-and-gold fortress arches
    const archSpan = 220;
    const offMid = -(((camX * 0.2) % archSpan) + archSpan) % archSpan;
    for (let x = offMid - archSpan; x < w + archSpan; x += archSpan) {
      ctx.fillStyle = 'rgba(18, 8, 18, 0.85)';
      ctx.fillRect(x, 0, 34, h);
      ctx.fillStyle = 'rgba(255, 204, 88, 0.48)';
      ctx.fillRect(x + 30, 0, 2.5, h);
      ctx.fillRect(x + 2, 0, 1.5, h);
      // Ascending crimson energy conduit inside arch pillar
      const pulseY = h - ((time * 120 + x) % (h + 80));
      ctx.fillStyle = 'rgba(255, 50, 90, 0.55)';
      ctx.fillRect(x + 14, pulseY, 5, 42);
    }

    // Rising golden-crimson citadel sparks
    for (let i = 0; i < 26; i++) {
      const ex = (((i * 83 - camX * 0.3) % w) + w) % w;
      const ey = h - (((time * (32 + (i % 4) * 14) + i * 57) % (h + 24)));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 215, 95, 0.8)' : 'rgba(255, 70, 105, 0.72)';
      ctx.beginPath();
      ctx.arc(ex, ey, 1.4 + (i % 2) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderStageGimmicks(
    ctx: CanvasRenderingContext2D,
    stage: StageLike,
    camX: number,
    viewW: number,
    time: number,
    camY = 0,
    viewH = stage.height,
  ): void {
    const inY = (y: number, h: number, pad = 60): boolean =>
      y + h >= camY - pad && y <= camY + viewH + pad;

    // 1. Updraft zones (rising wind / bubble / thermal ribbons)
    for (const u of stage.updrafts) {
      if (u.x + u.w < camX - 40 || u.x > camX + viewW + 40) continue;
      if (!inY(u.y, u.h, 60)) continue;
      this.renderUpdraftZone(ctx, u, time);
    }

    // 2. Hazard pulses (warn telegraph or active lava/lightning/acid/solar)
    for (const hz of stage.hazards) {
      if (hz.x + hz.w < camX - 40 || hz.x > camX + viewW + 40) continue;
      if (!inY(hz.y, hz.h, 60)) continue;
      this.renderHazardPulse(ctx, hz, time);
    }

    // 3. Moving platforms (armored deck + glowing underside thrusters)
    for (const mp of stage.movingPlatforms) {
      if (mp.x + mp.w < camX - 60 || mp.x > camX + viewW + 60) continue;
      if (!inY(mp.y, mp.h, 80)) continue;
      this.renderMovingPlatform(ctx, mp, time);
    }

    // 4. Phase platforms (solid glowing holo-deck / flickering warning / faint dashed)
    for (const pp of stage.phasePlatforms) {
      if (pp.x + pp.w < camX - 60 || pp.x > camX + viewW + 60) continue;
      if (!inY(pp.y, pp.h, 60)) continue;
      this.renderPhasePlatform(ctx, pp, time);
    }

    // 5. Boost pads (animated directional chevrons)
    for (const bp of stage.boostPads) {
      if (bp.x + bp.w < camX - 40 || bp.x > camX + viewW + 40) continue;
      if (!inY(bp.y - 24, 36, 60)) continue;
      this.renderBoostPad(ctx, bp, time);
    }

    // 6. Conveyor belts (industrial scrolling belt track + rollers)
    for (const cb of stage.conveyors) {
      if (cb.x + cb.w < camX - 40 || cb.x > camX + viewW + 40) continue;
      if (!inY(cb.y, cb.h, 60)) continue;
      this.renderConveyorBelt(ctx, cb, time);
    }

    // 7. Bounce pads (spring-coil launch pad)
    for (const pad of stage.bouncePads) {
      if (pad.x + pad.w < camX - 40 || pad.x > camX + viewW + 40) continue;
      if (!inY(pad.y - 24, 36, 60)) continue;
      this.renderBouncePad(ctx, pad, time);
    }

    // 8. Crumble platforms (cracked deck / shaking dust / broken ghost)
    for (const cp of stage.crumblePlatforms) {
      if (cp.x + cp.w < camX - 50 || cp.x > camX + viewW + 50) continue;
      if (!inY(cp.y, cp.h, 60)) continue;
      this.renderCrumblePlatform(ctx, cp, time);
    }

    // 9. Laser gates (emitter pylons + warn line / blazing beam)
    for (const lg of stage.laserGates) {
      if (lg.x + lg.w < camX - 40 || lg.x > camX + viewW + 40) continue;
      if (!inY(lg.y, lg.h, 60)) continue;
      this.renderLaserGate(ctx, lg, time);
    }
  }

  private renderConveyorBelt(ctx: CanvasRenderingContext2D, cb: ConveyorBelt, time: number): void {
    ctx.save();
    const dir = cb.speedX >= 0 ? 1 : -1;
    const h = Math.max(10, cb.h);

    // Metallic track body
    const bg = ctx.createLinearGradient(0, cb.y, 0, cb.y + h);
    bg.addColorStop(0, '#3a4658');
    bg.addColorStop(0.5, '#1d2633');
    bg.addColorStop(1, '#0d131c');
    ctx.fillStyle = bg;
    ctx.fillRect(cb.x, cb.y, cb.w, h);

    // Top hazard rails
    ctx.fillStyle = '#ff9f1c';
    ctx.fillRect(cb.x, cb.y, cb.w, 2.5);
    ctx.fillStyle = '#0e1624';
    ctx.fillRect(cb.x, cb.y + h - 2, cb.w, 2);

    // Scrolling directional chevrons along the belt
    const step = 22;
    const scroll = ((time * cb.speedX * 0.45) % step + step) % step;
    ctx.strokeStyle = dir > 0 ? '#50ffd0' : '#ffae42';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(cb.x + 6, cb.y + 1, Math.max(0, cb.w - 12), h - 2);
    ctx.clip();
    const midY = cb.y + h * 0.5;
    for (let x = cb.x - step + scroll; x < cb.x + cb.w + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x - dir * 4, midY - 3.5);
      ctx.lineTo(x + dir * 3, midY);
      ctx.lineTo(x - dir * 4, midY + 3.5);
      ctx.stroke();
    }
    ctx.restore();

    // End rollers rotating continuously
    ctx.save();
    const r = Math.min(7, h * 0.5 + 1);
    const angle = time * (cb.speedX * 0.045);
    for (const rx of [cb.x + 4, cb.x + cb.w - 4]) {
      const ry = cb.y + h * 0.5;
      ctx.fillStyle = '#253142';
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#90b4d8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rx + Math.cos(angle) * (r - 2), ry + Math.sin(angle) * (r - 2));
      ctx.lineTo(rx - Math.cos(angle) * (r - 2), ry - Math.sin(angle) * (r - 2));
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderBouncePad(ctx: CanvasRenderingContext2D, pad: BouncePad, time: number): void {
    ctx.save();
    const anim = Math.max(0, pad.animTimer ?? 0);
    const active = anim > 0;
    const compress = active ? Math.sin(anim * 34) * 5 + 3 : 0;
    const capY = pad.y - 10 + compress;

    // Base socket
    ctx.fillStyle = '#182436';
    ctx.fillRect(pad.x, pad.y - 4, pad.w, 4);

    // Coiled spring struts
    ctx.strokeStyle = active ? '#ffe866' : '#64e6ff';
    ctx.lineWidth = 2.4;
    const leftX = pad.x + pad.w * 0.28;
    const rightX = pad.x + pad.w * 0.72;
    ctx.beginPath();
    ctx.moveTo(leftX, pad.y - 3);
    ctx.lineTo(rightX, (pad.y - 3 + capY) * 0.5 + 1);
    ctx.lineTo(leftX, capY + 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rightX, pad.y - 3);
    ctx.lineTo(leftX, (pad.y - 3 + capY) * 0.5 + 1);
    ctx.lineTo(rightX, capY + 2);
    ctx.stroke();

    // Glowing launch cap
    const glow = ctx.createLinearGradient(pad.x, capY - 4, pad.x, capY + 5);
    glow.addColorStop(0, active ? '#ffffff' : '#96ffda');
    glow.addColorStop(0.5, active ? '#ffb820' : '#00f0ff');
    glow.addColorStop(1, active ? '#ff5e14' : '#005b8f');
    ctx.fillStyle = glow;
    ctx.fillRect(pad.x - 2, capY - 3, pad.w + 4, 6);

    // Pulse chevron floating above pad
    const bob = Math.sin(time * 7) * 2.5;
    const cx = pad.x + pad.w * 0.5;
    ctx.strokeStyle = active ? 'rgba(255, 240, 120, 0.95)' : 'rgba(0, 240, 255, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 7, capY - 6 + bob);
    ctx.lineTo(cx, capY - 12 + bob);
    ctx.lineTo(cx + 7, capY - 6 + bob);
    ctx.stroke();
    ctx.restore();
  }

  private renderCrumblePlatform(ctx: CanvasRenderingContext2D, cp: CrumblePlatform, time: number): void {
    ctx.save();
    if (cp.state === 'broken') {
      // Faint ghost outline showing respawn footprint
      ctx.strokeStyle = 'rgba(255, 160, 100, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 6]);
      ctx.strokeRect(cp.x + 1, cp.y + 1, cp.w - 2, cp.h - 2);
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    const jitterX = cp.state === 'shaking' ? Math.sin(time * 68 + cp.x) * 2.6 : 0;
    const jitterY = cp.state === 'shaking' ? Math.cos(time * 54 + cp.y) * 1.4 : 0;
    const x = cp.x + jitterX;
    const y = cp.y + jitterY;

    // Deck body
    const g = ctx.createLinearGradient(0, y, 0, y + cp.h);
    if (cp.state === 'shaking') {
      g.addColorStop(0, '#9c6848');
      g.addColorStop(1, '#3b2016');
    } else {
      g.addColorStop(0, '#5a687c');
      g.addColorStop(1, '#222b38');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x, y, cp.w, cp.h);

    // Top trim
    ctx.fillStyle = cp.state === 'shaking' ? '#ff9944' : '#a8c2d8';
    ctx.fillRect(x, y, cp.w, 2.5);

    // Diagonal fracture cracks
    ctx.strokeStyle = cp.state === 'shaking' ? '#ffe082' : 'rgba(10, 16, 26, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + cp.w * 0.25, y);
    ctx.lineTo(x + cp.w * 0.32, y + cp.h * 0.6);
    ctx.lineTo(x + cp.w * 0.27, y + cp.h);
    ctx.moveTo(x + cp.w * 0.68, y);
    ctx.lineTo(x + cp.w * 0.61, y + cp.h * 0.55);
    ctx.lineTo(x + cp.w * 0.71, y + cp.h);
    ctx.stroke();

    // Falling dust specks while shaking
    if (cp.state === 'shaking') {
      ctx.fillStyle = 'rgba(255, 200, 140, 0.75)';
      for (let i = 0; i < 4; i++) {
        const dx = x + ((i * 29 + 11) % Math.max(12, cp.w - 6));
        const dy = y + cp.h + ((time * 75 + i * 19) % 24);
        ctx.fillRect(dx, dy, 2.5, 2.5);
      }
    }
    ctx.restore();
  }

  private renderLaserGate(ctx: CanvasRenderingContext2D, lg: LaserGate, time: number): void {
    ctx.save();
    const cx = lg.x + lg.w * 0.5;
    const pylonH = 10;

    // Top & bottom emitter pylons
    for (const py of [lg.y - pylonH + 2, lg.y + lg.h - 2]) {
      ctx.fillStyle = '#1b2638';
      ctx.fillRect(cx - 10, py, 20, pylonH);
      ctx.fillStyle = lg.state === 'active' ? '#ff2a55' : lg.state === 'warn' ? '#ffae2a' : '#4a627d';
      ctx.fillRect(cx - 6, py + (py < lg.y ? pylonH - 3 : 0), 12, 3);
    }

    if (lg.state === 'warn') {
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(time * 20));
      ctx.strokeStyle = `rgba(255, 48, 72, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(cx, lg.y);
      ctx.lineTo(cx, lg.y + lg.h);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (lg.state === 'active') {
      // Blazing outer glow + white hot core
      const beam = ctx.createLinearGradient(lg.x - 4, 0, lg.x + lg.w + 4, 0);
      beam.addColorStop(0, 'rgba(255, 24, 68, 0)');
      beam.addColorStop(0.28, 'rgba(255, 36, 78, 0.85)');
      beam.addColorStop(0.5, '#ffffff');
      beam.addColorStop(0.72, 'rgba(255, 36, 78, 0.85)');
      beam.addColorStop(1, 'rgba(255, 24, 68, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(lg.x - 4, lg.y, lg.w + 8, lg.h);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(cx - Math.max(2, lg.w * 0.22), lg.y, Math.max(4, lg.w * 0.44), lg.h);
    }
    ctx.restore();
  }

  private renderUpdraftZone(ctx: CanvasRenderingContext2D, u: UpdraftZone, time: number): void {
    ctx.save();
    const col =
      u.kind === 'thermal'
        ? 'rgba(255, 195, 70, '
        : u.kind === 'current'
          ? 'rgba(65, 225, 255, '
          : 'rgba(185, 130, 255, ';
    const g = ctx.createLinearGradient(u.x, u.y + u.h, u.x, u.y);
    g.addColorStop(0, `${col}0.24)`);
    g.addColorStop(0.55, `${col}0.12)`);
    g.addColorStop(1, `${col}0)`);
    ctx.fillStyle = g;
    ctx.fillRect(u.x, u.y, u.w, u.h);

    // Rising stream ribbons
    ctx.strokeStyle = `${col}0.55)`;
    ctx.lineWidth = 2;
    const lanes = Math.max(2, Math.floor(u.w / 28));
    for (let i = 0; i < lanes; i++) {
      const lx = u.x + ((i + 0.5) / lanes) * u.w;
      const prog = ((time * 1.4 + i * 0.37) % 1);
      const ly = u.y + u.h - prog * u.h;
      const segH = Math.min(34, ly - u.y);
      if (segH > 2) {
        ctx.beginPath();
        ctx.moveTo(lx + Math.sin(time * 5 + i) * 4, ly);
        ctx.lineTo(lx - Math.sin(time * 5 + i) * 3, ly - segH);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private renderHazardPulse(ctx: CanvasRenderingContext2D, hz: HazardPulse, time: number): void {
    if (hz.state === 'idle') return;
    ctx.save();
    const baseColor =
      hz.kind === 'lava'
        ? '#ff6b1a'
        : hz.kind === 'lightning'
          ? '#ffe44a'
          : hz.kind === 'acid'
            ? '#64ff48'
            : '#ffd040';

    if (hz.state === 'warn') {
      const pulse = 0.25 + 0.35 * Math.abs(Math.sin(time * 14));
      ctx.fillStyle = `${baseColor}${Math.round(pulse * 90).toString(16).padStart(2, '0')}`;
      ctx.fillRect(hz.x, hz.y, hz.w, hz.h);
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(hz.x + 1, hz.y + 1, hz.w - 2, hz.h - 2);
      ctx.setLineDash([]);
      // Bottom telegraph bar
      ctx.fillStyle = baseColor;
      ctx.fillRect(hz.x, hz.y + hz.h - 5, hz.w, 5);
    } else {
      // Active dramatic beam / geyser / bolt / acid spray
      const g = ctx.createLinearGradient(hz.x, hz.y, hz.x + hz.w, hz.y);
      g.addColorStop(0, `${baseColor}33`);
      g.addColorStop(0.5, '#ffffff');
      g.addColorStop(1, `${baseColor}33`);
      ctx.fillStyle = g;
      ctx.fillRect(hz.x, hz.y, hz.w, hz.h);

      if (hz.kind === 'lightning') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        const cx = hz.x + hz.w * 0.5;
        ctx.moveTo(cx, hz.y);
        for (let y = hz.y + 24; y < hz.y + hz.h; y += 24) {
          ctx.lineTo(cx + Math.sin(time * 50 + y) * (hz.w * 0.38), y);
        }
        ctx.lineTo(cx, hz.y + hz.h);
        ctx.stroke();
      } else {
        // Inner shimmering core column
        ctx.fillStyle = `${baseColor}bb`;
        ctx.fillRect(hz.x + hz.w * 0.16, hz.y, hz.w * 0.68, hz.h);
        ctx.fillStyle = 'rgba(255, 255, 240, 0.72)';
        ctx.fillRect(hz.x + hz.w * 0.36, hz.y, hz.w * 0.28, hz.h);
      }
    }
    ctx.restore();
  }

  private renderMovingPlatform(ctx: CanvasRenderingContext2D, mp: MovingPlatform, time: number): void {
    ctx.save();
    // Glowing underside thruster flames
    const flicker = 0.7 + 0.3 * Math.sin(time * 24 + mp.x * 0.1);
    for (const tx of [mp.x + 18, mp.x + mp.w - 18]) {
      const tg = ctx.createLinearGradient(tx, mp.y + mp.h, tx, mp.y + mp.h + 18 * flicker);
      tg.addColorStop(0, '#c8f8ff');
      tg.addColorStop(0.45, '#00e5ff');
      tg.addColorStop(1, 'rgba(0, 220, 255, 0)');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(tx - 8, mp.y + mp.h);
      ctx.lineTo(tx + 8, mp.y + mp.h);
      ctx.lineTo(tx, mp.y + mp.h + 18 * flicker);
      ctx.closePath();
      ctx.fill();
    }
    // Armored deck
    const bg = ctx.createLinearGradient(0, mp.y, 0, mp.y + mp.h);
    bg.addColorStop(0, '#446894');
    bg.addColorStop(0.4, '#1f3352');
    bg.addColorStop(1, '#0e172a');
    ctx.fillStyle = bg;
    ctx.fillRect(mp.x, mp.y, mp.w, mp.h);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(mp.x, mp.y, mp.w, 2.5);
    ctx.fillStyle = '#ffb820';
    ctx.fillRect(mp.x + 3, mp.y + 4, 8, 3);
    ctx.fillRect(mp.x + mp.w - 11, mp.y + 4, 8, 3);
    ctx.restore();
  }

  private renderPhasePlatform(ctx: CanvasRenderingContext2D, pp: PhasePlatform, time: number): void {
    ctx.save();
    if (!pp.solid) {
      // Non-solid: faint dashed hologram wireframe
      ctx.strokeStyle = 'rgba(60, 255, 200, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(pp.x, pp.y, pp.w, pp.h);
      ctx.setLineDash([]);
    } else {
      const flicker = pp.warning ? (Math.sin(time * 32) > 0 ? 0.35 : 0.95) : 0.92;
      ctx.globalAlpha = flicker;
      const g = ctx.createLinearGradient(0, pp.y, 0, pp.y + pp.h);
      g.addColorStop(0, pp.warning ? '#ffd85c' : '#28f5c0');
      g.addColorStop(1, pp.warning ? '#703808' : '#083a36');
      ctx.fillStyle = g;
      ctx.fillRect(pp.x, pp.y, pp.w, pp.h);
      ctx.strokeStyle = pp.warning ? '#fff098' : '#a8ffe8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pp.x, pp.y, pp.w, pp.h);
    }
    ctx.restore();
  }

  private renderBoostPad(ctx: CanvasRenderingContext2D, bp: BoostPad, time: number): void {
    ctx.save();
    ctx.fillStyle = '#0e1b30';
    ctx.fillRect(bp.x, bp.y - 6, bp.w, 6);
    const chevrons = Math.max(3, Math.floor(bp.w / 18));
    const scroll = (time * 3.5) % 1;
    ctx.strokeStyle = '#ffeb3b';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < chevrons; i++) {
      const base = bp.x + ((i + (bp.dir === 1 ? scroll : 1 - scroll)) / chevrons) * bp.w;
      const tipX = base + bp.dir * 5;
      ctx.beginPath();
      ctx.moveTo(base - bp.dir * 3, bp.y - 5.5);
      ctx.lineTo(tipX, bp.y - 3);
      ctx.lineTo(base - bp.dir * 3, bp.y - 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderCyberCityBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    camY: number,
    time: number,
    theme?: StageTheme,
  ): void {
    const cityBg = this.assetManager?.getBg('cyber_city_bg');
    if (cityBg) {
      // Smooth horizontal parallax tiling of the 16:9 cyber metropolis background
      const drawH = Math.max(h + 44, LOGICAL_H * 1.08);
      const drawW = (cityBg.width / cityBg.height) * drawH;
      const scrollX = -(((camX * 0.22) % drawW) + drawW) % drawW;
      const verticalShift = Math.max(-24, Math.min(24, (270 - camY) * 0.08));
      const drawY = (h - drawH) * 0.5 + verticalShift;

      ctx.drawImage(cityBg, scrollX, drawY, drawW, drawH);
      if (scrollX + drawW < w) {
        ctx.drawImage(cityBg, scrollX + drawW, drawY, drawW, drawH);
      }
      if (scrollX + drawW * 2 < w) {
        ctx.drawImage(cityBg, scrollX + drawW * 2, drawY, drawW, drawH);
      }

      // Per-stage atmospheric tint wash so all 10 sectors look visually distinct
      if (theme) {
        ctx.fillStyle = theme.tintColor;
        ctx.fillRect(0, 0, w, h);

        const stageSkyWash = ctx.createLinearGradient(0, 0, 0, h);
        stageSkyWash.addColorStop(0, `${theme.skyTop}aa`);
        stageSkyWash.addColorStop(0.55, `${theme.skyMid}44`);
        stageSkyWash.addColorStop(1, theme.fogColor);
        ctx.fillStyle = stageSkyWash;
        ctx.fillRect(0, 0, w, h);
      } else {
        // Subtle dark haze so platforms, projectiles & 58px characters read with high contrast
        const haze = ctx.createLinearGradient(0, 0, 0, h);
        haze.addColorStop(0, 'rgba(4, 10, 24, 0.34)');
        haze.addColorStop(0.6, 'rgba(6, 16, 36, 0.16)');
        haze.addColorStop(1, 'rgba(4, 12, 28, 0.42)');
        ctx.fillStyle = haze;
        ctx.fillRect(0, 0, w, h);
      }

      // Keep subtle volumetric mist band drifting across horizon
      const mistX = (((time * 18 - camX * 0.18) % (w + 420)) + (w + 420)) % (w + 420) - 210;
      const mg = ctx.createRadialGradient(mistX, h * 0.78, 16, mistX, h * 0.78, 250);
      mg.addColorStop(0, theme ? `${theme.accentColor}26` : 'rgba(80, 225, 255, 0.10)');
      mg.addColorStop(1, 'rgba(80, 225, 255, 0)');
      ctx.fillStyle = mg;
      ctx.fillRect(mistX - 250, h * 0.55, 500, h * 0.45);
      return;
    }

    // 1. Stage-themed sky gradient (procedural fallback)
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, theme?.skyTop ?? '#040917');
    sky.addColorStop(0.45, theme?.skyMid ?? '#09152e');
    sky.addColorStop(0.78, theme?.skyBot ?? '#102447');
    sky.addColorStop(1, theme?.skyBot ?? '#19234a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Subtle horizon atmospheric glow pools
    const glowR0 = Math.min(10, Math.max(0, w * 0.2));
    const glowCyan = ctx.createRadialGradient(
      w * 0.25,
      h * 0.76,
      glowR0,
      w * 0.25,
      h * 0.76,
      Math.max(glowR0 + 1, w * 0.55),
    );
    glowCyan.addColorStop(0, theme ? `${theme.accentColor}30` : 'rgba(0, 225, 255, 0.16)');
    glowCyan.addColorStop(1, 'rgba(0, 225, 255, 0)');
    ctx.fillStyle = glowCyan;
    ctx.fillRect(0, 0, w, h);

    const glowMag = ctx.createRadialGradient(
      w * 0.78,
      h * 0.72,
      glowR0,
      w * 0.78,
      h * 0.72,
      Math.max(glowR0 + 1, w * 0.5),
    );
    glowMag.addColorStop(0, 'rgba(255, 45, 175, 0.13)');
    glowMag.addColorStop(1, 'rgba(255, 45, 175, 0)');
    ctx.fillStyle = glowMag;
    ctx.fillRect(0, 0, w, h);

    // 2. Sweeping volumetric searchlights
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const baseX = ((i * 310 + 140 - camX * 0.08) % (w + 300) + (w + 300)) % (w + 300) - 150;
      const angle = Math.sin(time * (0.35 + i * 0.11) + i * 2.1) * 0.34;
      const beamLen = h * 1.15;
      const topX = baseX + Math.sin(angle) * beamLen;
      const beamGrad = ctx.createLinearGradient(baseX, h, topX, 0);
      const col = i === 1 ? 'rgba(255, 70, 195, 0.08)' : 'rgba(0, 235, 255, 0.09)';
      beamGrad.addColorStop(0, col);
      beamGrad.addColorStop(0.7, 'rgba(0, 200, 255, 0.02)');
      beamGrad.addColorStop(1, 'rgba(0, 200, 255, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(baseX - 10, h);
      ctx.lineTo(baseX + 10, h);
      ctx.lineTo(topX + 68, -10);
      ctx.lineTo(topX - 68, -10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 3. Far skyline (0.12x parallax)
    const farParallaxY = Math.max(-25, Math.min(25, (270 - camY) * 0.06));
    this.renderSkylineLayer(ctx, w, h, camX * 0.12, FAR_SKYLINE, h * 0.88 + farParallaxY, '#081227', '#0d1d3c', 0.45, time);

    // 4. Distant suspended monorail track & moving glowing train (0.24x parallax)
    const railY = h * 0.66 + farParallaxY * 1.2;
    ctx.save();
    ctx.fillStyle = 'rgba(18, 34, 64, 0.9)';
    ctx.fillRect(0, railY, w, 6);
    ctx.fillStyle = 'rgba(0, 230, 255, 0.35)';
    ctx.fillRect(0, railY + 1, w, 1.5);
    // Support pylons
    const pylonSpacing = 170;
    const pylonOffset = -((camX * 0.24) % pylonSpacing);
    for (let px = pylonOffset - pylonSpacing; px < w + pylonSpacing; px += pylonSpacing) {
      ctx.fillStyle = 'rgba(10, 21, 44, 0.85)';
      ctx.fillRect(px - 4, railY + 5, 8, h - railY);
      ctx.fillStyle = 'rgba(0, 230, 255, 0.22)';
      ctx.fillRect(px - 1, railY + 5, 2, h - railY);
    }
    // Animated monorail train
    const trainSpan = w + 520;
    const trainX = ((time * 95 - camX * 0.24) % trainSpan + trainSpan) % trainSpan - 260;
    const trainW = 148;
    const trainGrad = ctx.createLinearGradient(trainX, railY - 12, trainX, railY);
    trainGrad.addColorStop(0, '#1e355e');
    trainGrad.addColorStop(1, '#0b1830');
    ctx.fillStyle = trainGrad;
    ctx.beginPath();
    ctx.moveTo(trainX + 6, railY - 11);
    ctx.lineTo(trainX + trainW - 8, railY - 11);
    ctx.lineTo(trainX + trainW, railY - 2);
    ctx.lineTo(trainX, railY - 2);
    ctx.closePath();
    ctx.fill();
    // Cyan train windows
    ctx.fillStyle = 'rgba(100, 245, 255, 0.82)';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(trainX + 12 + i * 16, railY - 8, 10, 3);
    }
    // Headlight cone
    const headGrad = ctx.createLinearGradient(trainX + trainW, railY - 5, trainX + trainW + 65, railY - 5);
    headGrad.addColorStop(0, 'rgba(0, 245, 255, 0.5)');
    headGrad.addColorStop(1, 'rgba(0, 245, 255, 0)');
    ctx.fillStyle = headGrad;
    ctx.fillRect(trainX + trainW, railY - 9, 65, 8);
    ctx.restore();

    // 5. Mid skyline (0.36x parallax)
    this.renderSkylineLayer(ctx, w, h, camX * 0.36, MID_SKYLINE, h * 0.96 + farParallaxY * 1.5, '#070f21', '#101f3d', 0.72, time);

    // 6. Volumetric mist layer drifting at bottom
    const mistGrad = ctx.createLinearGradient(0, h * 0.54, 0, h);
    mistGrad.addColorStop(0, 'rgba(8, 22, 48, 0)');
    mistGrad.addColorStop(0.65, 'rgba(10, 36, 70, 0.24)');
    mistGrad.addColorStop(1, 'rgba(0, 175, 220, 0.16)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, h * 0.54, w, h * 0.46);

    // Subtle drifting mist bands
    for (let i = 0; i < 2; i++) {
      const mx = (((time * (14 + i * 8) - camX * (0.2 + i * 0.12)) % (w + 400)) + (w + 400)) % (w + 400) - 200;
      const my = h * (0.72 + i * 0.1);
      const mg = ctx.createRadialGradient(mx, my, 20, mx, my, 260);
      mg.addColorStop(0, 'rgba(80, 220, 255, 0.08)');
      mg.addColorStop(1, 'rgba(80, 220, 255, 0)');
      ctx.fillStyle = mg;
      ctx.fillRect(mx - 260, my - 70, 520, 140);
    }
  }

  private renderSkylineLayer(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    _viewH: number,
    scrollX: number,
    buildings: BuildingSpec[],
    baseY: number,
    darkColor: string,
    edgeColor: string,
    intensity: number,
    time: number,
  ): void {
    const loopSpan = 2600;
    const offset = -((scrollX % loopSpan) + loopSpan) % loopSpan;

    for (let copy = -1; copy <= 1; copy++) {
      const baseOff = offset + copy * loopSpan;
      for (const b of buildings) {
        const bx = b.x + baseOff;
        if (bx + b.w < -20 || bx > viewW + 20) continue;
        const by = baseY - b.h;

        // Building volume gradient
        const grad = ctx.createLinearGradient(bx, by, bx + b.w, by);
        grad.addColorStop(0, darkColor);
        grad.addColorStop(0.82, edgeColor);
        grad.addColorStop(1, darkColor);
        ctx.fillStyle = grad;
        ctx.fillRect(bx, by, b.w, b.h + 120);

        // Soft rim edge
        const rimColor =
          b.accent === 'cyan'
            ? `rgba(0, 235, 255, ${0.22 * intensity})`
            : b.accent === 'magenta'
              ? `rgba(255, 65, 195, ${0.2 * intensity})`
              : `rgba(110, 165, 255, ${0.18 * intensity})`;
        ctx.fillStyle = rimColor;
        ctx.fillRect(bx + b.w - 2, by, 2, b.h + 40);
        ctx.fillRect(bx, by, b.w, 1.5);

        // Spire + blinking beacon
        if (b.hasSpire) {
          const sx = bx + b.w * 0.5;
          ctx.fillStyle = edgeColor;
          ctx.fillRect(sx - 1.5, by - 26, 3, 26);
          const blink = 0.4 + 0.6 * Math.sin(time * 2.5 + b.windowSeed);
          ctx.fillStyle =
            b.accent === 'magenta'
              ? `rgba(255, 70, 175, ${blink * intensity})`
              : `rgba(0, 240, 255, ${blink * intensity})`;
          ctx.beginPath();
          ctx.arc(sx, by - 27, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Neon window grid
        const cols = Math.floor((b.w - 14) / 10);
        const rows = Math.floor((b.h - 18) / 12);
        const maxRows = Math.min(rows, 14);
        for (let r = 0; r < maxRows; r++) {
          for (let c = 0; c < cols; c++) {
            const hVal = (b.windowSeed * 31 + r * 17 + c * 53) % 100;
            if (hVal < 62) continue;
            const wx = bx + 8 + c * 10;
            const wy = by + 10 + r * 12;
            if (hVal > 90) {
              ctx.fillStyle =
                b.accent === 'magenta'
                  ? `rgba(255, 90, 200, ${0.65 * intensity})`
                  : `rgba(90, 245, 255, ${0.65 * intensity})`;
            } else {
              ctx.fillStyle = `rgba(130, 190, 255, ${0.26 * intensity})`;
            }
            ctx.fillRect(wx, wy, 5, 3);
          }
        }

        // Occasional neon billboard strip
        if (b.hasBillboard && b.w > 60) {
          const bw = b.w - 18;
          const by2 = by + Math.min(b.h * 0.28, 52);
          ctx.fillStyle =
            b.accent === 'magenta'
              ? `rgba(255, 40, 170, ${0.32 * intensity})`
              : `rgba(0, 235, 255, ${0.28 * intensity})`;
          ctx.fillRect(bx + 9, by2, bw, 8);
          ctx.fillStyle = `rgba(220, 250, 255, ${0.5 * intensity})`;
          ctx.fillRect(bx + 13, by2 + 3, bw * 0.55, 2);
        }
      }
    }
  }

  private renderStage(
    ctx: CanvasRenderingContext2D,
    stage: StageLike,
    camX: number,
    viewW: number,
    time: number,
    bossLocked: boolean,
    theme?: StageTheme,
    camY = 0,
    viewH = stage.height,
  ): void {
    // Draw distant floor deck grid markers across walkable horizon
    ctx.save();
    for (const pit of stage.pits) {
      if (pit.x + pit.w < camX - 40 || pit.x > camX + viewW + 40) continue;
      // Glowing deep pit danger fog
      const pitGrad = ctx.createLinearGradient(0, stage.floorY - 10, 0, stage.height + 20);
      pitGrad.addColorStop(0, 'rgba(255, 50, 90, 0)');
      pitGrad.addColorStop(0.55, 'rgba(255, 40, 80, 0.14)');
      pitGrad.addColorStop(1, 'rgba(255, 25, 65, 0.32)');
      ctx.fillStyle = pitGrad;
      ctx.fillRect(pit.x, stage.floorY - 10, pit.w, stage.height - stage.floorY + 30);
    }
    ctx.restore();

    // Platforms (X + Y culling keeps 40,000px & 14,800px stages locked at 60 FPS)
    for (const plat of stage.platforms) {
      if (plat.x + plat.w < camX - 60 || plat.x > camX + viewW + 60) continue;
      if (plat.y + plat.h < camY - 80 || plat.y > camY + viewH + 80) continue;
      this.renderPlatform(ctx, plat, stage.floorY, theme, stage.icePlatforms);
    }

    // Seamless sub-floor fill below stage.height so zoom-out (0.5x) shows zero gap or black bar
    ctx.save();
    const subGrad = ctx.createLinearGradient(0, stage.height, 0, stage.height + 260);
    subGrad.addColorStop(0, '#070f20');
    subGrad.addColorStop(1, '#030712');
    ctx.fillStyle = subGrad;
    ctx.fillRect(camX - 80, stage.height - 2, viewW + 160, 420);
    ctx.restore();

    // Floor deck markings along ground platforms
    this.renderFloorMarkings(ctx, stage, camX, viewW);

    // Boss Gate Arch (horizontal) or Energy Portal Bar (vertical elevator/descent)
    if (stage.layout !== 'horizontal') {
      this.renderVerticalBossGate(ctx, stage.width, stage.bossGateY, time, bossLocked);
    } else if (stage.bossGateX > camX - 180 && stage.bossGateX < camX + viewW + 180) {
      this.renderBossGate(ctx, stage.bossGateX, stage.floorY, time, bossLocked);
    }
  }

  private renderPlatform(
    ctx: CanvasRenderingContext2D,
    p: Platform,
    _floorY: number,
    theme?: StageTheme,
    icePlatforms?: boolean,
  ): void {
    ctx.save();
    const trim = theme?.platformTrim ?? '#00f0ff';
    const platTop = theme?.platformTop ?? '#2e4970';
    if (p.kind === 'ground' || p.kind === 'arena') {
      const isArena = p.kind === 'arena';
      // Main metallic slab body
      const bodyGrad = ctx.createLinearGradient(0, p.y, 0, p.y + Math.min(p.h, 110));
      bodyGrad.addColorStop(0, isArena ? '#24304c' : platTop);
      bodyGrad.addColorStop(0.18, isArena ? '#161e34' : '#101a30');
      bodyGrad.addColorStop(1, '#070c18');
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(p.x, p.y, p.w, p.h);

      // 2.5D top perspective bevel lip
      const topGrad = ctx.createLinearGradient(0, p.y - 5, 0, p.y + 6);
      topGrad.addColorStop(0, isArena ? '#3f537a' : platTop);
      topGrad.addColorStop(0.55, isArena ? '#546b96' : '#3a628f');
      topGrad.addColorStop(1, '#18243b');
      ctx.fillStyle = topGrad;
      ctx.fillRect(p.x, p.y - 2, p.w, 8);

      // Glowing stage-themed trim line along top edge
      const trimColor = isArena ? (theme?.accentColor ?? '#ff4a6e') : trim;
      ctx.fillStyle = trimColor;
      ctx.fillRect(p.x, p.y, p.w, 2);
      // Soft bloom under trim
      const glow = ctx.createLinearGradient(0, p.y, 0, p.y + 12);
      glow.addColorStop(0, `${trimColor}58`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.x, p.y + 2, p.w, 10);

      // Structural vertical panels & diagonal bracing
      const segW = 80;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      for (let sx = p.x; sx < p.x + p.w; sx += segW) {
        ctx.fillRect(sx, p.y + 10, 2, p.h - 10);
        // Subtle glowing deck rivet bar
        ctx.fillStyle = `${trimColor}2e`;
        ctx.fillRect(sx + 16, p.y + 24, 34, 3);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      }

      // Edge hazard stripes on left/right edges
      if (p.kind === 'ground') {
        ctx.fillStyle = 'rgba(255, 184, 32, 0.72)';
        ctx.fillRect(p.x, p.y + 2, 10, 4);
        ctx.fillRect(p.x + p.w - 10, p.y + 2, 10, 4);
      }
    } else {
      // Elevated / bridge cyber-platform
      const isBridge = p.kind === 'bridge';
      const edgeTrim = isBridge ? (theme?.accentColor ?? '#10ffb0') : trim;
      // Hover underside glow
      const underGlow = ctx.createLinearGradient(0, p.y + p.h, 0, p.y + p.h + 18);
      underGlow.addColorStop(0, `${edgeTrim}44`);
      underGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = underGlow;
      ctx.fillRect(p.x + 8, p.y + p.h, p.w - 16, 18);

      // Metallic bevel body
      const platGrad = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
      platGrad.addColorStop(0, platTop);
      platGrad.addColorStop(0.28, '#233658');
      platGrad.addColorStop(1, '#0e172a');
      ctx.fillStyle = platGrad;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.w, p.y);
      ctx.lineTo(p.x + p.w - 10, p.y + p.h);
      ctx.lineTo(p.x + 10, p.y + p.h);
      ctx.closePath();
      ctx.fill();

      // Top glowing trim
      ctx.fillStyle = edgeTrim;
      ctx.fillRect(p.x, p.y, p.w, 2.5);

      // Inner accent panel lights
      const step = 48;
      for (let rx = p.x + 16; rx < p.x + p.w - 20; rx += step) {
        ctx.fillStyle = `${edgeTrim}8c`;
        ctx.fillRect(rx, p.y + p.h - 4, 22, 2);
      }

      // Subtle side cap lights
      ctx.fillStyle = '#d8faff';
      ctx.fillRect(p.x + 2, p.y + 1, 8, 2);
      ctx.fillRect(p.x + p.w - 10, p.y + 1, 8, 2);
    }
    if (icePlatforms) {
      // Glossy frosted ice cap highlight for Cryo Vault
      ctx.fillStyle = 'rgba(210, 248, 255, 0.52)';
      ctx.fillRect(p.x, p.y - 1, p.w, 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      for (let ix = p.x + 12; ix < p.x + p.w - 20; ix += 68) {
        ctx.fillRect(ix, p.y, 26, 2);
      }
    }
    ctx.restore();
  }

  private renderFloorMarkings(ctx: CanvasRenderingContext2D, stage: StageLike, camX: number, viewW: number): void {
    ctx.save();
    ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
    ctx.textBaseline = 'top';

    const startX = Math.max(0, Math.floor((camX - 100) / 400) * 400);
    const endX = Math.min(stage.width, camX + viewW + 100);
    for (let x = startX; x <= endX; x += 400) {
      // Check if x is over a pit
      const inPit = stage.pits.some((pit) => x >= pit.x - 10 && x <= pit.x + pit.w + 10);
      if (inPit) continue;

      const secNum = String(Math.floor(x / 400) + 1).padStart(2, '0');
      const isBossZone = x >= stage.bossArenaStartX;
      ctx.fillStyle = isBossZone ? 'rgba(255, 85, 120, 0.5)' : 'rgba(0, 240, 255, 0.42)';
      ctx.fillText(isBossZone ? `ARENA-${secNum}` : `SEC-${secNum} // ${x}m`, x + 12, stage.floorY + 12);
      // Forward chevron ticks
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = isBossZone ? 'rgba(255, 85, 120, 0.35)' : 'rgba(0, 240, 255, 0.25)';
        ctx.fillRect(x + 12 + i * 10, stage.floorY + 26, 6, 2);
      }
    }
    ctx.restore();
  }

  private renderVerticalBossGate(
    ctx: CanvasRenderingContext2D,
    stageW: number,
    gateY: number,
    time: number,
    bossLocked: boolean,
  ): void {
    ctx.save();
    const pulse = 0.55 + 0.45 * Math.sin(time * 5);
    ctx.fillStyle = bossLocked ? `rgba(255, 45, 90, ${0.42 * pulse})` : `rgba(0, 240, 255, ${0.32 * pulse})`;
    ctx.fillRect(0, gateY - 8, stageW, 16);
    ctx.fillStyle = bossLocked ? '#ff4a78' : '#00f0ff';
    ctx.fillRect(0, gateY - 2, stageW, 4);
    ctx.font = '900 12px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(bossLocked ? 'BOSS ARENA LOCKED' : '▲ BOSS GATE ▼', stageW * 0.5, gateY - 14);
    ctx.restore();
  }

  private renderStagePickups(
    ctx: CanvasRenderingContext2D,
    pickups: StagePickup[],
    time: number,
    camX = -99999,
    viewW = 999999,
    camY = -99999,
    viewH = 999999,
  ): void {
    for (const pk of pickups) {
      if (pk.x < camX - 60 || pk.x > camX + viewW + 60) continue;
      if (pk.y < camY - 60 || pk.y > camY + viewH + 60) continue;
      const bob = Math.sin(time * 5 + pk.id) * 4;
      const x = pk.x;
      const y = pk.y + bob;
      ctx.save();
      const color = pk.kind === 'stock_up' ? '#ff70e8' : pk.kind === 'hp_large' ? '#6aff7a' : '#10ffb0';
      const r = pk.kind === 'hp_small' ? 14 : 18;
      const glow = ctx.createRadialGradient(x, y, 2, x, y, r + 6);
      glow.addColorStop(0, `${color}aa`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#091426';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      if (pk.kind === 'stock_up') {
        ctx.font = '900 9px "Consolas", "Courier New", monospace';
        ctx.fillText('1UP', x, y + 0.5);
      } else {
        ctx.font = '900 13px "Consolas", "Courier New", monospace';
        ctx.fillStyle = color;
        ctx.fillText('+', x, y + 0.5);
      }
      ctx.restore();
    }
  }

  private renderMidBossBarriers(ctx: CanvasRenderingContext2D, stage: StageLike, time: number): void {
    const a = stage.midBossArena;
    if (!a) return;
    const pulse = 0.65 + 0.35 * Math.sin(time * 9);
    const wallTop = stage.layout === 'horizontal' ? stage.floorY - 430 : a.minY;
    const wallH = Math.max(80, a.floorY - wallTop + 20);

    ctx.save();
    for (const wx of [a.minX, a.maxX]) {
      const grad = ctx.createLinearGradient(wx - 12, 0, wx + 12, 0);
      grad.addColorStop(0, 'rgba(255, 36, 90, 0)');
      grad.addColorStop(0.5, `rgba(255, 50, 100, ${0.58 * pulse})`);
      grad.addColorStop(1, 'rgba(255, 36, 90, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(wx - 12, wallTop, 24, wallH);

      ctx.fillStyle = `rgba(255, 110, 150, ${0.85 * pulse})`;
      ctx.fillRect(wx - 2, wallTop, 4, wallH);

      ctx.font = '900 9px "Consolas", "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ff98b4';
      ctx.fillText('LOCKED', wx, wallTop + 18);
    }

    if (stage.layout !== 'horizontal') {
      // Top & bottom sealing beams for vertical Mid-Boss chambers
      ctx.fillStyle = `rgba(255, 45, 95, ${0.42 * pulse})`;
      ctx.fillRect(a.minX, a.minY, a.maxX - a.minX, 8);
      ctx.fillRect(a.minX, a.floorY + 22, a.maxX - a.minX, 8);
    }
    ctx.restore();
  }

  private renderMidBossBar(
    ctx: CanvasRenderingContext2D,
    mb: { name: string; hp: number; maxHp: number; accentColor: string },
  ): void {
    const bw = 340;
    const bh = 12;
    const bx = (LOGICAL_W - bw) * 0.5;
    const by = LOGICAL_H - 52;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 6, 20, 0.86)';
    this.roundRect(ctx, bx - 6, by - 16, bw + 12, bh + 22, 6);
    ctx.fill();
    ctx.strokeStyle = `${mb.accentColor}99`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = '900 9px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = mb.accentColor;
    ctx.fillText(`MID-BOSS // ${mb.name}`, bx, by - 5);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8d8ff';
    ctx.fillText(`${mb.hp}/${mb.maxHp}`, bx + bw, by - 5);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bx, by, bw, bh);
    const ratio = Math.max(0, Math.min(1, mb.hp / Math.max(1, mb.maxHp)));
    ctx.fillStyle = mb.accentColor;
    ctx.fillRect(bx, by, bw * ratio, bh);
    ctx.restore();
  }

  private renderPauseOverlay(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const mx = 200;
    const my = 96;
    const mw = 400;
    const mh = 290;
    const mg = ctx.createLinearGradient(mx, my, mx, my + mh);
    mg.addColorStop(0, 'rgba(12, 24, 48, 0.97)');
    mg.addColorStop(1, 'rgba(6, 12, 28, 0.98)');
    ctx.fillStyle = mg;
    this.roundRect(ctx, mx, my, mw, mh, 10);
    ctx.fill();
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 18px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('PAUSED // 作戦一時中断', LOGICAL_W * 0.5, my + 30);

    const returnLabel = data.introCleared
      ? 'ステージ選択へ戻る // STAGE SELECT'
      : 'キャラ選択へ戻る // SQUAD SELECT';
    const items = [
      'ゲーム再開 // RESUME',
      'やり直す // RETRY STAGE',
      returnLabel,
      'タイトルへ戻る // TITLE',
    ];
    const cursor = data.pauseCursor ?? 0;
    for (let i = 0; i < items.length; i++) {
      const sel = i === cursor;
      const by = 148 + i * 44;
      ctx.fillStyle = sel ? 'rgba(0, 120, 165, 0.92)' : 'rgba(14, 26, 48, 0.88)';
      this.roundRect(ctx, 260, by, 280, 36, 6);
      ctx.fill();
      ctx.strokeStyle = sel ? '#00f0ff' : 'rgba(0, 240, 255, 0.28)';
      ctx.lineWidth = sel ? 2 : 1;
      ctx.stroke();
      ctx.font = 'bold 12px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.fillStyle = sel ? '#ffffff' : '#c8e4f8';
      ctx.fillText(sel ? `▶ ${items[i]}` : items[i], LOGICAL_W * 0.5, by + 18);
    }

    const pills = [
      { x: 220, label: `BGM:${data.bgmEnabled !== false ? 'ON' : 'OFF'}`, on: data.bgmEnabled !== false },
      { x: 313, label: `SFX:${data.sfxEnabled !== false ? 'ON' : 'OFF'}`, on: data.sfxEnabled !== false },
      { x: 406, label: `VOICE:${data.voiceEnabled !== false ? 'ON' : 'OFF'}`, on: data.voiceEnabled !== false },
      { x: 499, label: `SPLIT:${data.splitMode === 'horizontal' ? 'H' : 'V'}`, on: true },
    ];
    for (const pl of pills) {
      ctx.fillStyle = pl.on ? 'rgba(0, 96, 132, 0.85)' : 'rgba(24, 30, 46, 0.85)';
      this.roundRect(ctx, pl.x, 340, 85, 28, 5);
      ctx.fill();
      ctx.strokeStyle = pl.on ? '#00f0ff' : 'rgba(140, 165, 190, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
      ctx.fillStyle = pl.on ? '#ffffff' : '#94a8bc';
      ctx.fillText(pl.label, pl.x + 42.5, 354);
    }

    ctx.font = '10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#8aa8c8';
    ctx.fillText('↑↓:選択  Enter/A:決定  Esc/P/+:再開', LOGICAL_W * 0.5, my + mh - 12);
    ctx.restore();
  }

  private renderSecretRoom(
    ctx: CanvasRenderingContext2D,
    sr: SecretRoomSpec,
    unlockedUpgrades: UpgradeId[],
    time: number,
    camX: number,
    viewW: number,
    camY: number,
    viewH: number,
  ): void {
    const spec = UPGRADE_CATALOG[sr.upgradeId];
    const claimed = unlockedUpgrades.includes(sr.upgradeId);
    const pulse = 0.6 + 0.4 * Math.sin(time * 4.5);

    // 1. Subtle Holographic Hint Marker near secret entrance
    if (
      sr.hintX >= camX - 120 &&
      sr.hintX <= camX + viewW + 120 &&
      sr.hintY >= camY - 120 &&
      sr.hintY <= camY + viewH + 120
    ) {
      ctx.save();
      const bob = Math.sin(time * 5) * 5;
      const hx = sr.hintX + (sr.hintDirection === 'left' ? -bob * 0.6 : sr.hintDirection === 'up-right' ? bob * 0.4 : 0);
      const hy = sr.hintY + (sr.hintDirection === 'left' ? 0 : -Math.abs(bob));

      const halo = ctx.createRadialGradient(hx, hy, 2, hx, hy, 34);
      halo.addColorStop(0, `${spec.color}44`);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(hx, hy, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `${spec.color}${claimed ? '66' : 'cc'}`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 12 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 12px "Consolas", "Courier New", monospace';
      ctx.fillStyle = claimed ? '#ffd838' : '#ffffff';
      ctx.fillText(claimed ? '★' : '?', hx, hy + 0.5);

      ctx.font = 'bold 8.5px "Consolas", "Courier New", monospace';
      ctx.fillStyle = `${spec.color}`;
      ctx.fillText(sr.hintLabel, hx, hy - 20);
      ctx.restore();
    }

    // 2. Sanctuary Chamber Arch + Mega Man X-style Upgrade Capsule
    const r = sr.roomRect;
    if (r.x + r.w < camX - 100 || r.x > camX + viewW + 100 || r.y + r.h < camY - 100 || r.y > camY + viewH + 100) {
      return;
    }

    ctx.save();
    // Glowing sanctuary interior backdrop
    const bg = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    bg.addColorStop(0, 'rgba(4, 14, 30, 0.88)');
    bg.addColorStop(1, 'rgba(8, 28, 52, 0.94)');
    ctx.fillStyle = bg;
    this.roundRect(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fill();

    ctx.strokeStyle = `${spec.color}99`;
    ctx.lineWidth = 2.2;
    this.roundRect(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 12);
    ctx.stroke();

    // Subtle interior energy scanlines
    ctx.fillStyle = `${spec.color}14`;
    for (let sx = r.x + 28; sx < r.x + r.w - 24; sx += 44) {
      ctx.fillRect(sx, r.y + 12, 3, r.h - 24);
    }

    // Header plate inside secret room
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = spec.color;
    ctx.fillText(`// SECRET SANCTUARY : ${spec.name} //`, r.x + r.w * 0.5, r.y + 18);

    // Capsule Pedestal & Glass Tube
    const cx = sr.capsuleX;
    const cy = sr.capsuleY;
    const capH = 74;
    const capW = 46;

    // Back aura
    const aura = ctx.createRadialGradient(cx, cy - capH * 0.55, 6, cx, cy - capH * 0.55, 66);
    aura.addColorStop(0, `${spec.color}${claimed ? '33' : '88'}`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy - capH * 0.55, 66, 0, Math.PI * 2);
    ctx.fill();

    // Pedestal base
    ctx.fillStyle = '#1b2b42';
    this.roundRect(ctx, cx - 34, cy - 12, 68, 12, 3);
    ctx.fill();
    ctx.strokeStyle = spec.color;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Capsule dome
    const tubeGrad = ctx.createLinearGradient(cx - capW * 0.5, cy - capH, cx + capW * 0.5, cy - 12);
    tubeGrad.addColorStop(0, 'rgba(200, 245, 255, 0.25)');
    tubeGrad.addColorStop(0.5, `${spec.color}${claimed ? '18' : '44'}`);
    tubeGrad.addColorStop(1, 'rgba(10, 24, 42, 0.45)');
    ctx.fillStyle = tubeGrad;
    this.roundRect(ctx, cx - capW * 0.5, cy - capH, capW, capH - 12, 22);
    ctx.fill();
    ctx.strokeStyle = spec.color;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top cap
    ctx.fillStyle = '#20324c';
    this.roundRect(ctx, cx - 26, cy - capH - 6, 52, 10, 4);
    ctx.fill();
    ctx.strokeStyle = spec.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Floating energy core inside capsule
    const coreBob = Math.sin(time * 4.2) * 3.5;
    ctx.fillStyle = claimed ? '#ffd83888' : spec.color;
    ctx.beginPath();
    ctx.arc(cx, cy - 44 + coreBob, claimed ? 7 : 10 + pulse * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy - 44 + coreBob, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Label below/above core
    ctx.font = '900 10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = claimed ? '#ffd838' : '#eaf8ff';
    ctx.fillText(spec.shortCode, cx, cy - 22);

    ctx.font = 'bold 9.5px "Consolas", "Courier New", monospace';
    ctx.fillStyle = claimed ? '#10ffb0' : spec.color;
    ctx.fillText(claimed ? 'INSTALLED ✓' : 'TOUCH TO UPGRADE', cx, cy - capH - 16);
    ctx.restore();
  }

  private renderBossGate(
    ctx: CanvasRenderingContext2D,
    gateX: number,
    floorY: number,
    time: number,
    bossLocked: boolean,
  ): void {
    ctx.save();
    const archH = 175;
    const archW = 108;
    const leftX = gateX - archW * 0.5;
    const topY = floorY - archH;

    // Atmospheric gate light aura
    const pulse = 0.65 + 0.35 * Math.sin(time * 4.5);
    const gateColor = bossLocked ? `rgba(255, 50, 90, ${0.42 * pulse})` : `rgba(0, 240, 255, ${0.26 * pulse})`;
    const aura = ctx.createRadialGradient(gateX, floorY - archH * 0.45, 12, gateX, floorY - archH * 0.45, 130);
    aura.addColorStop(0, gateColor);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(gateX - 130, topY - 40, 260, archH + 40);

    // Energy barrier inside arch
    const barrierGrad = ctx.createLinearGradient(0, topY + 20, 0, floorY);
    if (bossLocked) {
      barrierGrad.addColorStop(0, 'rgba(255, 45, 85, 0.65)');
      barrierGrad.addColorStop(0.5, 'rgba(255, 80, 120, 0.35)');
      barrierGrad.addColorStop(1, 'rgba(255, 45, 85, 0.55)');
    } else {
      barrierGrad.addColorStop(0, 'rgba(0, 240, 255, 0.22)');
      barrierGrad.addColorStop(0.5, 'rgba(100, 250, 255, 0.08)');
      barrierGrad.addColorStop(1, 'rgba(0, 240, 255, 0.26)');
    }
    ctx.fillStyle = barrierGrad;
    ctx.fillRect(leftX + 18, topY + 24, archW - 36, archH - 24);

    // Horizontal scanlines inside gate
    ctx.fillStyle = bossLocked ? 'rgba(255, 150, 170, 0.35)' : 'rgba(0, 240, 255, 0.22)';
    const scanOffset = (time * 38) % 16;
    for (let sy = topY + 24 + scanOffset; sy < floorY; sy += 16) {
      ctx.fillRect(leftX + 18, sy, archW - 36, 1.5);
    }

    // Twin metallic pillars
    for (const side of [0, 1]) {
      const px = side === 0 ? leftX : leftX + archW - 20;
      const pGrad = ctx.createLinearGradient(px, topY, px + 20, topY);
      pGrad.addColorStop(0, '#162138');
      pGrad.addColorStop(0.45, '#3b5075');
      pGrad.addColorStop(1, '#121b2e');
      ctx.fillStyle = pGrad;
      ctx.fillRect(px, topY + 14, 20, archH - 14);

      // Pulsing vertical neon strip
      ctx.fillStyle = bossLocked ? `rgba(255, 65, 100, ${0.75 + 0.25 * pulse})` : `rgba(0, 240, 255, ${0.65 + 0.35 * pulse})`;
      ctx.fillRect(px + (side === 0 ? 15 : 2), topY + 22, 3, archH - 30);

      // Hazard base cap
      ctx.fillStyle = '#ff4a6e';
      ctx.fillRect(px - 2, floorY - 12, 24, 12);
    }

    // Overhead arch lintel
    const lintelGrad = ctx.createLinearGradient(0, topY - 10, 0, topY + 24);
    lintelGrad.addColorStop(0, '#445c85');
    lintelGrad.addColorStop(0.5, '#1f2e4a');
    lintelGrad.addColorStop(1, '#101829');
    ctx.fillStyle = lintelGrad;
    ctx.beginPath();
    ctx.moveTo(leftX - 10, topY + 24);
    ctx.lineTo(leftX + 6, topY - 8);
    ctx.lineTo(leftX + archW - 6, topY - 8);
    ctx.lineTo(leftX + archW + 10, topY + 24);
    ctx.closePath();
    ctx.fill();

    // Glowing overhead header strip
    ctx.fillStyle = bossLocked ? '#ff3a66' : '#00f0ff';
    ctx.fillRect(leftX + 10, topY + 20, archW - 20, 3);

    // Gate label
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = bossLocked ? '#ff7a96' : '#9cf8ff';
    ctx.fillText(bossLocked ? 'LOCKED' : 'BOSS GATE', gateX, topY + 9);
    ctx.restore();
  }

  private renderCombatEffects(
    ctx: CanvasRenderingContext2D,
    combat: CombatRenderData,
    time: number,
    viewWorld?: Rect,
  ): void {
    const vx1 = viewWorld ? viewWorld.x : -Infinity;
    const vx2 = viewWorld ? viewWorld.x + viewWorld.w : Infinity;
    const vy1 = viewWorld ? viewWorld.y : -Infinity;
    const vy2 = viewWorld ? viewWorld.y + viewWorld.h : Infinity;

    for (const arc of combat.slashArcs) {
      if (
        arc.x + arc.radius < vx1 - 60 ||
        arc.x - arc.radius > vx2 + 60 ||
        arc.y + arc.radius < vy1 - 60 ||
        arc.y - arc.radius > vy2 + 60
      ) {
        continue;
      }
      this.renderSlashArc(ctx, arc);
    }
    for (const proj of combat.projectiles) {
      const pad = Math.max(proj.width, proj.height) * 0.5 + 90;
      if (proj.x + pad < vx1 || proj.x - pad > vx2 || proj.y + pad < vy1 || proj.y - pad > vy2) {
        continue;
      }
      this.renderProjectile(ctx, proj, time);
    }
    for (const sp of combat.hitSparks) {
      const pad = sp.size + 48;
      if (sp.x + pad < vx1 || sp.x - pad > vx2 || sp.y + pad < vy1 || sp.y - pad > vy2) {
        continue;
      }
      this.renderHitSpark(ctx, sp);
    }
    for (const pop of combat.damagePopups) {
      if (pop.x < vx1 - 120 || pop.x > vx2 + 120 || pop.y < vy1 - 80 || pop.y > vy2 + 80) {
        continue;
      }
      this.renderDamagePopup(ctx, pop);
    }
  }

  private renderSlashArc(ctx: CanvasRenderingContext2D, arc: SlashArc): void {
    const t = Math.max(0, Math.min(1, arc.life / arc.maxLife));
    ctx.save();
    ctx.translate(arc.x, arc.y);
    ctx.globalAlpha = Math.pow(t, 0.7);

    // Outer accent glow arc
    ctx.strokeStyle = arc.accentColor;
    ctx.lineWidth = (arc.chargeLevel > 0 ? 18 : 13) * t;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, arc.radius * (0.9 + (1 - t) * 0.14), arc.startAngle, arc.endAngle);
    ctx.stroke();

    // Inner bright cyan blade arc
    ctx.strokeStyle = arc.color;
    ctx.lineWidth = (arc.chargeLevel > 0 ? 9 : 6.5) * t;
    ctx.beginPath();
    ctx.arc(0, 0, arc.radius * (0.92 + (1 - t) * 0.14), arc.startAngle + 0.08, arc.endAngle - 0.08);
    ctx.stroke();

    // White razor core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5 * t;
    ctx.beginPath();
    ctx.arc(0, 0, arc.radius * (0.94 + (1 - t) * 0.14), arc.startAngle + 0.16, arc.endAngle - 0.16);
    ctx.stroke();

    ctx.restore();
  }

  private renderProjectile(ctx: CanvasRenderingContext2D, p: Projectile, time: number): void {
    ctx.save();

    // Draw trail ribbons for homing bolts / crescents / charged shots
    if (p.trail.length > 1) {
      if (p.kind === 'iris_homing') {
        // Crackling electric lightning trail
        ctx.strokeStyle = p.accentColor;
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let i = 1; i < p.trail.length; i++) {
          const jitter = Math.sin(time * 65 + i * 7 + p.id) * 4;
          ctx.lineTo(p.trail[i].x, p.trail[i].y + jitter);
        }
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (p.kind === 'titan_missile') {
        // Smoke + fiery exhaust ribbon for arcing homing mini-missiles
        for (let i = 0; i < p.trail.length; i++) {
          const pt = p.trail[i];
          const k = (i + 1) / p.trail.length;
          ctx.globalAlpha = k * 0.48;
          ctx.fillStyle = k > 0.6 ? '#ffb347' : 'rgba(180, 175, 190, 0.75)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.2 + (1 - k) * 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'titan_gatling' || p.kind === 'titan_shockwave') {
        // Handled in projectile body
      } else {
        for (let i = 0; i < p.trail.length; i++) {
          const pt = p.trail[i];
          const alpha = ((i + 1) / p.trail.length) * 0.35;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.accentColor;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, p.width * 0.35, p.height * 0.32, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    ctx.translate(p.x, p.y);

    if (p.kind === 'axel_beam') {
      // Giant 2-stage piercing laser beam
      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      const beamH = p.height * (0.6 + 0.4 * Math.sin(Math.min(1, (1 - t) * 4) * Math.PI * 0.5)) * (t < 0.25 ? t / 0.25 : 1);
      const halfW = p.width * 0.5;
      const muzzleX = -p.facing * halfW;

      // Outer accent bloom
      const outerGrad = ctx.createLinearGradient(0, -beamH * 0.7, 0, beamH * 0.7);
      outerGrad.addColorStop(0, 'rgba(0, 240, 255, 0)');
      outerGrad.addColorStop(0.25, `${p.accentColor}cc`);
      outerGrad.addColorStop(0.5, '#ffffff');
      outerGrad.addColorStop(0.75, `${p.accentColor}cc`);
      outerGrad.addColorStop(1, 'rgba(0, 240, 255, 0)');
      ctx.fillStyle = outerGrad;
      ctx.fillRect(-halfW, -beamH * 0.7, p.width, beamH * 1.4);

      // Core hot white beam
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-halfW, -beamH * 0.22, p.width, beamH * 0.44);

      // Pulsing muzzle sphere
      const muzzleR = beamH * 0.85;
      const mg = ctx.createRadialGradient(muzzleX, 0, 2, muzzleX, 0, muzzleR);
      mg.addColorStop(0, '#ffffff');
      mg.addColorStop(0.5, p.accentColor);
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(muzzleX, 0, muzzleR, 0, Math.PI * 2);
      ctx.fill();

      // Speed streaks along beam
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      for (let i = 0; i < 4; i++) {
        const sx = (((time * 900 + i * 110) % p.width) - halfW);
        ctx.fillRect(sx, (i - 1.5) * (beamH * 0.16), 44, 2);
      }
      ctx.restore();
      return;
    }

    if (p.kind === 'ray_crescent' || p.kind === 'ray_wave') {
      const isCrescent = p.kind === 'ray_crescent';
      const r = isCrescent ? 30 : 18;
      ctx.scale(p.facing, 1);

      // Outer energy crescent
      const g = ctx.createRadialGradient(0, 0, 2, -4, 0, r * 1.15);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, p.color);
      g.addColorStop(1, `${p.accentColor}00`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(-8, 0, r, -1.2, 1.2);
      ctx.arc(-16, 0, r * 0.85, 1.05, -1.05, true);
      ctx.closePath();
      ctx.fill();

      // Bright edge arc
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isCrescent ? 3.2 : 2;
      ctx.beginPath();
      ctx.arc(-8, 0, r * 0.94, -1.08, 1.08);
      ctx.stroke();

      ctx.restore();
      return;
    }

    if (p.kind === 'axel_charge' || p.kind === 'axel_plasma') {
      const isCharged = p.kind === 'axel_charge';
      ctx.scale(p.facing, 1);
      const glowR = isCharged ? 22 : 13;
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, glowR);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, p.accentColor);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(-2, 0, p.width * 0.72, p.height * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(2, 0, p.width * 0.42, p.height * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'iris_bullet') {
      ctx.scale(p.facing, 1);
      const g = ctx.createLinearGradient(-14, 0, 10, 0);
      g.addColorStop(0, 'rgba(0, 240, 255, 0)');
      g.addColorStop(0.55, p.accentColor);
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.width * 0.7, p.height * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'iris_homing') {
      const pulse = 1 + 0.18 * Math.sin(time * 40 + p.id);
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 16 * pulse);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, p.accentColor);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 16 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Core diamond bolt
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'titan_gatling') {
      // Heavy amber/gold rapid gatling tracer
      ctx.scale(p.facing, 1);
      const len = Math.max(16, p.width * 1.1);
      const g = ctx.createLinearGradient(-len * 0.75, 0, len * 0.5, 0);
      g.addColorStop(0, 'rgba(255, 90, 42, 0)');
      g.addColorStop(0.45, '#ff7a2a');
      g.addColorStop(0.8, p.color || '#ffd060');
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(-len * 0.1, 0, len * 0.65, Math.max(3.6, p.height * 0.55), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff9d6';
      ctx.beginPath();
      ctx.ellipse(len * 0.15, 0, len * 0.34, Math.max(1.8, p.height * 0.28), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'titan_missile') {
      // Arcing homing mini-missile oriented along velocity
      const ang = Math.atan2(p.vy, p.vx);
      ctx.rotate(ang);

      // Rear thruster glow
      const thruster = ctx.createRadialGradient(-9, 0, 1, -11, 0, 11);
      thruster.addColorStop(0, '#ffffff');
      thruster.addColorStop(0.4, '#ffb347');
      thruster.addColorStop(1, 'rgba(255, 90, 42, 0)');
      ctx.fillStyle = thruster;
      ctx.beginPath();
      ctx.arc(-10, 0, 11, 0, Math.PI * 2);
      ctx.fill();

      // Finned crimson/orange warhead
      ctx.fillStyle = '#332024';
      ctx.beginPath();
      ctx.moveTo(-8, -5.5);
      ctx.lineTo(-3, -2.5);
      ctx.lineTo(-3, 2.5);
      ctx.lineTo(-8, 5.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ff5a2a';
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(3, -3.6);
      ctx.lineTo(-7, -3.2);
      ctx.lineTo(-7, 3.2);
      ctx.lineTo(3, 3.6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffe5b0';
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(4, -2.1);
      ctx.lineTo(4, 2.1);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
      return;
    }

    if (p.kind === 'titan_shockwave') {
      // Rolling ground shockwave crest
      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      const h = p.height * (0.65 + 0.35 * Math.sin(t * Math.PI));
      const w = p.width * 0.65;
      ctx.scale(p.facing, 1);
      ctx.globalAlpha = Math.min(1, t * 1.6);

      // Outer molten glow
      const og = ctx.createRadialGradient(0, 0, 2, 0, -h * 0.3, Math.max(w, h) * 1.05);
      og.addColorStop(0, '#fff3cc');
      og.addColorStop(0.45, '#ff7a2a');
      og.addColorStop(1, 'rgba(255, 60, 20, 0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(0, h * 0.15, Math.max(w, h) * 0.95, Math.PI, 0);
      ctx.closePath();
      ctx.fill();

      // Forward-leaning jagged crest
      ctx.fillStyle = '#ff5a2a';
      ctx.beginPath();
      ctx.moveTo(-w * 0.95, h * 0.35);
      ctx.quadraticCurveTo(-w * 0.25, -h * 0.95, w * 0.85, -h * 0.4);
      ctx.quadraticCurveTo(w * 0.35, -h * 0.05, w * 0.9, h * 0.35);
      ctx.closePath();
      ctx.fill();

      // Hot inner rim
      ctx.strokeStyle = '#fff3c4';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-w * 0.6, h * 0.25);
      ctx.quadraticCurveTo(-w * 0.1, -h * 0.72, w * 0.7, -h * 0.34);
      ctx.stroke();

      ctx.restore();
      return;
    }

    const pKind = p.kind as string;

    if (pKind === 'cryo_lance') {
      // Crystalline high-speed ice lance
      ctx.scale(p.facing, 1);
      const len = Math.max(22, p.width * 1.15);
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, len * 0.7);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, '#38d8ff');
      glow.addColorStop(1, 'rgba(56, 216, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(0, 0, len * 0.7, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      const body = ctx.createLinearGradient(-len * 0.5, 0, len * 0.55, 0);
      body.addColorStop(0, '#0ea5e9');
      body.addColorStop(0.6, '#7ce8ff');
      body.addColorStop(1, '#ffffff');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(len * 0.58, 0);
      ctx.lineTo(-len * 0.12, -6);
      ctx.lineTo(-len * 0.5, -2.5);
      ctx.lineTo(-len * 0.36, 0);
      ctx.lineTo(-len * 0.5, 2.5);
      ctx.lineTo(-len * 0.12, 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#e8fbff';
      ctx.beginPath();
      ctx.moveTo(len * 0.52, 0);
      ctx.lineTo(-len * 0.15, -2);
      ctx.lineTo(-len * 0.15, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (pKind === 'cryo_blizzard') {
      // Piercing glacial burst shard cluster
      const r = Math.max(16, Math.max(p.width, p.height) * 0.6);
      ctx.rotate(time * 7 + p.id);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.45);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, '#6ce8ff');
      glow.addColorStop(1, 'rgba(56, 216, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#b8f4ff';
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath();
        ctx.moveTo(0, -3);
        ctx.lineTo(r * 1.05, 0);
        ctx.lineTo(0, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (pKind === 'volt_bolt') {
      // Jagged yellow chain-lightning orb
      const pulse = 1 + 0.18 * Math.sin(time * 48 + p.id);
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 18 * pulse);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, '#ffd838');
      glow.addColorStop(1, 'rgba(255, 216, 56, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 18 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fff6a8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + time * 18;
        const rad = i % 2 === 0 ? 12 : 5;
        const lx = Math.cos(a) * rad;
        const ly = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx, ly);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (pKind === 'volt_thunder') {
      // Vertical high-voltage thunder column
      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      const bw = Math.max(12, p.width * 0.72) * (0.65 + 0.35 * Math.sin(time * 70));
      const bh = Math.max(110, p.height);
      ctx.globalAlpha = Math.min(1, t * 2);

      const col = ctx.createLinearGradient(-bw * 0.8, 0, bw * 0.8, 0);
      col.addColorStop(0, 'rgba(255, 216, 56, 0)');
      col.addColorStop(0.3, 'rgba(255, 216, 56, 0.8)');
      col.addColorStop(0.5, '#ffffff');
      col.addColorStop(0.7, 'rgba(255, 216, 56, 0.8)');
      col.addColorStop(1, 'rgba(255, 216, 56, 0)');
      ctx.fillStyle = col;
      ctx.fillRect(-bw * 0.8, -bh * 0.5, bw * 1.6, bh);

      // Jagged inner lightning spine
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const yy = -bh * 0.5 + (i / 8) * bh;
        const xx = i === 0 || i === 8 ? 0 : Math.sin(time * 80 + i * 5.1 + p.id) * bw * 0.45;
        if (i === 0) ctx.moveTo(xx, yy);
        else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (pKind === 'venom_orb') {
      // Bubbling toxic acid orb
      const r = Math.max(9, Math.max(p.width, p.height) * 0.52);
      const glow = ctx.createRadialGradient(-2, -2, 1, 0, 0, r * 1.5);
      glow.addColorStop(0, '#e8ffd6');
      glow.addColorStop(0.45, '#52e84a');
      glow.addColorStop(1, 'rgba(40, 180, 40, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3ad636';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#c8ffaa';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.3, r * 0.28, 0, Math.PI * 2);
      ctx.arc(r * 0.35, r * 0.2, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (pKind === 'venom_pool') {
      // Corrosive acid hazard pool spreading along ground
      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      const pw = Math.max(46, p.width);
      const ph = Math.max(14, p.height * 0.9);
      ctx.globalAlpha = Math.min(1, t * 2.2);

      const poolG = ctx.createRadialGradient(0, 0, 4, 0, 0, pw * 0.58);
      poolG.addColorStop(0, '#b8ff98');
      poolG.addColorStop(0.45, 'rgba(82, 232, 74, 0.85)');
      poolG.addColorStop(1, 'rgba(20, 120, 30, 0)');
      ctx.fillStyle = poolG;
      ctx.beginPath();
      ctx.ellipse(0, 0, pw * 0.58, ph * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rising acid bubbles
      ctx.fillStyle = 'rgba(210, 255, 175, 0.8)';
      for (let i = 0; i < 4; i++) {
        const bx = -pw * 0.35 + ((i * 29 + time * 14) % (pw * 0.7));
        const by = -((time * 22 + i * 7) % 14);
        ctx.beginPath();
        ctx.arc(bx, by, 2.2 + (i % 2) * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (pKind === 'grav_orb' || pKind === 'grav_vortex') {
      // Violet singularity sphere & swirling accretion rings
      const isVortex = pKind === 'grav_vortex';
      const r = isVortex ? Math.max(26, p.width * 0.52) : Math.max(12, p.width * 0.55);

      const outer = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.85);
      outer.addColorStop(0, '#090018');
      outer.addColorStop(0.32, '#7b2cff');
      outer.addColorStop(0.6, 'rgba(168, 85, 255, 0.65)');
      outer.addColorStop(1, 'rgba(168, 85, 255, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.85, 0, Math.PI * 2);
      ctx.fill();

      // Spinning accretion rings
      ctx.save();
      ctx.rotate(time * (isVortex ? 5.5 : 4));
      ctx.strokeStyle = '#e4beff';
      ctx.lineWidth = isVortex ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.28, r * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(Math.PI * 0.45);
      ctx.strokeStyle = '#a855ff';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.12, r * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Dark singularity core
      ctx.fillStyle = '#070112';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f0d8ff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (pKind === 'solar_flare') {
      // Blazing golden-orange plasma flare orb
      ctx.scale(p.facing, 1);
      const r = Math.max(12, Math.max(p.width, p.height) * 0.65);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.65);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.35, '#ffe07a');
      glow.addColorStop(0.7, '#ff7a18');
      glow.addColorStop(1, 'rgba(255, 80, 10, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff9d8';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (pKind === 'solar_beam') {
      // Wide golden corona laser beam
      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      const beamH = Math.max(22, p.height) * (t < 0.25 ? t / 0.25 : 1);
      const halfW = p.width * 0.5;
      const g = ctx.createLinearGradient(0, -beamH * 0.8, 0, beamH * 0.8);
      g.addColorStop(0, 'rgba(255, 110, 20, 0)');
      g.addColorStop(0.25, '#ff9618');
      g.addColorStop(0.5, '#fffbe0');
      g.addColorStop(0.75, '#ff9618');
      g.addColorStop(1, 'rgba(255, 110, 20, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(-halfW, -beamH * 0.8, p.width, beamH * 1.6);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-halfW, -beamH * 0.22, p.width, beamH * 0.44);
      ctx.restore();
      return;
    }

    if (pKind === 'hydro_pulse') {
      // High-pressure azure water ring pulse
      ctx.scale(p.facing, 1);
      const r = Math.max(12, p.height * 0.6);
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 1.45);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, '#52c0ff');
      g.addColorStop(1, 'rgba(30, 144, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(14, p.width * 0.65), r * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#d8f4ff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-4, 0, r * 0.85, -1.1, 1.1);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (pKind === 'hydro_wave') {
      // Giant surging tidal wave crest
      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      const w = Math.max(36, p.width * 0.72);
      const h = Math.max(34, p.height * 0.9);
      ctx.scale(p.facing, 1);
      ctx.globalAlpha = Math.min(1, t * 1.8);

      const wg = ctx.createLinearGradient(0, -h * 0.8, 0, h * 0.5);
      wg.addColorStop(0, '#e8faff');
      wg.addColorStop(0.45, '#30b0ff');
      wg.addColorStop(1, 'rgba(10, 80, 190, 0.2)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(-w * 0.7, h * 0.45);
      ctx.quadraticCurveTo(-w * 0.2, -h * 0.95, w * 0.7, -h * 0.55);
      ctx.quadraticCurveTo(w * 0.2, -h * 0.1, w * 0.65, h * 0.45);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-w * 0.35, h * 0.2);
      ctx.quadraticCurveTo(-w * 0.05, -h * 0.75, w * 0.62, -h * 0.52);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (pKind === 'aero_blade') {
      // Spinning emerald boomerang energy blade
      const r = Math.max(15, Math.max(p.width, p.height) * 0.58);
      ctx.rotate(time * 22 + p.id);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.35);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, '#20f0b0');
      glow.addColorStop(1, 'rgba(32, 240, 176, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#a8ffe4';
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.moveTo(0, -3);
        ctx.quadraticCurveTo(r * 0.75, -r * 0.65, r * 1.15, 0);
        ctx.quadraticCurveTo(r * 0.55, -r * 0.12, 0, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (pKind === 'aero_cross') {
      // Massive razor X-slash cyclone
      const r = Math.max(26, Math.max(p.width, p.height) * 0.62);
      const t = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = Math.min(1, t * 1.7);
      ctx.rotate(time * 12 + p.id);

      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.3);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, '#20f0b0');
      glow.addColorStop(1, 'rgba(32, 240, 176, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.3, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI * 0.5);
        ctx.fillStyle = '#d4fff0';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.12, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    // === NEW HERO PROJECTILES (KAI / AEGIS / LUNA) ===
    if (p.kind === 'kai_kunai') {
      // Sleek crimson-obsidian cyber kunai with glowing plasma trail
      const trail = ctx.createLinearGradient(-22, 0, 12, 0);
      trail.addColorStop(0, 'rgba(255, 45, 95, 0)');
      trail.addColorStop(0.6, 'rgba(255, 70, 110, 0.72)');
      trail.addColorStop(1, '#fff0f5');
      ctx.fillStyle = trail;
      ctx.fillRect(-22, -2, 26, 4);

      ctx.fillStyle = '#22141e';
      ctx.beginPath();
      ctx.moveTo(13, 0);
      ctx.lineTo(-4, -4.5);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.moveTo(13, 0);
      ctx.lineTo(-1, -2.5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-1, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'kai_shadow_slash') {
      // Wide piercing crimson-violet phantom crescent wave
      const r = Math.max(22, Math.max(p.width, p.height) * 0.58);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.25);
      glow.addColorStop(0, 'rgba(255, 210, 230, 0.9)');
      glow.addColorStop(0.45, 'rgba(255, 55, 110, 0.72)');
      glow.addColorStop(1, 'rgba(130, 20, 75, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff2a68';
      ctx.beginPath();
      ctx.arc(-4, 0, r * 0.92, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.arc(-14, 0, r * 0.78, Math.PI * 0.4, -Math.PI * 0.4, true);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff0f6';
      ctx.beginPath();
      ctx.arc(-2, 0, r * 0.85, -Math.PI * 0.36, Math.PI * 0.36);
      ctx.arc(-8, 0, r * 0.78, Math.PI * 0.34, -Math.PI * 0.34, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'aegis_lance') {
      // Golden-white plasma lance shock
      const lg = ctx.createLinearGradient(-18, 0, 20, 0);
      lg.addColorStop(0, 'rgba(255, 184, 32, 0)');
      lg.addColorStop(0.5, '#ffb820');
      lg.addColorStop(1, '#fffbe0');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(-10, -7);
      ctx.lineTo(-18, 0);
      ctx.lineTo(-10, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-6, -1.8, 22, 3.6);
      ctx.restore();
      return;
    }

    if (p.kind === 'aegis_nova') {
      // Colossal radiant gold-and-white Aegis Nova blast
      const hw = Math.max(26, p.width * 0.56);
      const hh = Math.max(18, p.height * 0.58);
      const ng = ctx.createRadialGradient(0, 0, 2, 0, 0, hw * 1.25);
      ng.addColorStop(0, '#ffffff');
      ng.addColorStop(0.45, '#ffdf6b');
      ng.addColorStop(0.75, 'rgba(255, 170, 20, 0.7)');
      ng.addColorStop(1, 'rgba(255, 140, 0, 0)');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.ellipse(0, 0, hw * 1.25, hh * 1.25, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fff5b8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hw, 0);
      ctx.lineTo(0, -hh * 0.78);
      ctx.lineTo(-hw * 0.9, 0);
      ctx.lineTo(0, hh * 0.78);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (p.kind === 'luna_star') {
      // Luminous indigo-and-white homing starlight orb
      const r = Math.max(8, p.width * 0.52);
      const sg = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 1.6);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.4, '#c89bff');
      sg.addColorStop(1, 'rgba(130, 80, 255, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(time * 5 + p.id);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI * 0.5);
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.15);
        ctx.lineTo(r * 0.25, 0);
        ctx.lineTo(0, r * 0.25);
        ctx.lineTo(-r * 0.25, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (p.kind === 'luna_starfall') {
      // Falling astral starlight beam
      const hw = Math.max(8, p.width * 0.45);
      const hh = Math.max(28, p.height * 0.52);
      const bg = ctx.createLinearGradient(0, -hh, 0, hh);
      bg.addColorStop(0, 'rgba(160, 110, 255, 0)');
      bg.addColorStop(0.55, '#c294ff');
      bg.addColorStop(1, '#ffffff');
      ctx.fillStyle = bg;
      ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-hw * 0.42, -hh * 0.7, hw * 0.84, hh * 1.7);
      // Star head at bottom tip
      const headG = ctx.createRadialGradient(0, hh * 0.85, 1, 0, hh * 0.85, hw * 2);
      headG.addColorStop(0, '#ffffff');
      headG.addColorStop(0.5, '#d8b4ff');
      headG.addColorStop(1, 'rgba(180, 110, 255, 0)');
      ctx.fillStyle = headG;
      ctx.beginPath();
      ctx.arc(0, hh * 0.85, hw * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Enemy projectiles (crimson menacing glow)
    const eg = ctx.createRadialGradient(0, 0, 1, 0, 0, Math.max(p.width, p.height) * 0.85);
    eg.addColorStop(0, '#fff0f3');
    eg.addColorStop(0.4, p.color);
    eg.addColorStop(1, 'rgba(255, 30, 70, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.width * 0.75, p.height * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, p.width * 0.28, p.height * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderHitSpark(ctx: CanvasRenderingContext2D, sp: HitSpark): void {
    const t = Math.max(0, Math.min(1, sp.life / sp.maxLife));
    ctx.save();
    ctx.globalAlpha = t;
    if (sp.kind === 'ring') {
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = 2.2 * t;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(0.5, sp.size), 0, Math.PI * 2);
      ctx.stroke();
    } else if (sp.kind === 'muzzle') {
      const r = Math.max(0.5, sp.size * t);
      const mg = ctx.createRadialGradient(sp.x, sp.y, Math.min(1, r * 0.5), sp.x, sp.y, r);
      mg.addColorStop(0, '#ffffff');
      mg.addColorStop(0.5, sp.color);
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(0.5, sp.size * t), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderDamagePopup(ctx: CanvasRenderingContext2D, pop: DamagePopup): void {
    const t = Math.max(0, Math.min(1, pop.life / pop.maxLife));
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.font = `900 ${Math.round(12 * pop.scale)}px "Consolas", "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0, 8, 22, 0.8)';
    ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  private renderEnemy(ctx: CanvasRenderingContext2D, e: EnemyRenderData, time: number): void {
    ctx.save();
    ctx.translate(Math.round(e.x), Math.round(e.y));
    const facing = e.facing ?? -1;

    // Grounded soft shadow for ground enemies
    if (e.kind !== 'drone') {
      ctx.fillStyle = 'rgba(0, 6, 18, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 1, e.kind === 'boss' ? 56 : 16, e.kind === 'boss' ? 10 : 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.scale(facing, 1);
    const isHitFlash = Boolean(e.hitFlash && e.hitFlash > 0);

    const bossArch: BossArchetype = e.bossArchetype ?? (e.kind === 'boss' ? 'titan' : 'titan');
    if (e.kind === 'miniboss') {
      const heroId = e.minibossHeroId ?? 'kai';
      const heroAsset = this.getHeroAssetId(heroId, false);
      const darkSprite = heroAsset
        ? isHitFlash
          ? this.assetManager?.getBrightSprite(heroAsset, 'dark')
          : this.assetManager?.getDarkSprite(heroAsset)
        : null;
      const tAnim = e.animTime ?? time;
      const aura = ctx.createRadialGradient(0, -32, 6, 0, -32, 46);
      aura.addColorStop(0, 'rgba(255, 32, 88, 0.42)');
      aura.addColorStop(0.55, 'rgba(130, 32, 200, 0.25)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -32, 46, 0, Math.PI * 2);
      ctx.fill();

      if (darkSprite) {
        const targetH = 62;
        const drawW = (darkSprite.width / darkSprite.height) * targetH;
        ctx.drawImage(darkSprite, -drawW * 0.5, -targetH + Math.sin(tAnim * 6) * 2, drawW, targetH);
      } else {
        ctx.fillStyle = isHitFlash ? '#ffffff' : '#2a0f2e';
        ctx.fillRect(-16, -56, 32, 56);
        ctx.fillStyle = '#ff2858';
        ctx.fillRect(2, -46, 8, 4);
      }
      ctx.restore();
      ctx.font = '900 9px "Consolas", "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5a88';
      ctx.fillText(e.minibossName ?? 'DARK RIVAL', 0, -68);
      ctx.restore();
      return;
    }

    if (e.kind === 'shielder') {
      const trooperSpr = isHitFlash
        ? this.assetManager?.getBrightSprite('trooper', 'base')
        : this.assetManager?.getSprite('trooper');
      if (trooperSpr) {
        const drawW = (trooperSpr.width / trooperSpr.height) * 56;
        ctx.drawImage(trooperSpr, -drawW * 0.5, -56, drawW, 56);
      } else {
        ctx.fillStyle = isHitFlash ? '#ffffff' : '#28405a';
        ctx.fillRect(-15, -52, 30, 52);
      }
      if (e.shieldFront) {
        ctx.fillStyle = 'rgba(56, 232, 255, 0.36)';
        ctx.fillRect(14, -56, 8, 54);
        ctx.strokeStyle = '#66e8ff';
        ctx.lineWidth = 2;
        ctx.strokeRect(14, -56, 8, 54);
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    if (e.kind === 'sniper') {
      ctx.fillStyle = '#2c2236';
      ctx.fillRect(-12, -38, 24, 38);
      ctx.fillStyle = '#ff2858';
      ctx.fillRect(4, -36, 20, 6);
      ctx.fillStyle = '#ffe0ea';
      ctx.beginPath();
      ctx.arc(4, -33, 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (isHitFlash) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(-12, -38, 24, 38);
      }
      ctx.restore();
      if ((e.aimTimer ?? 0) > 0 && e.aimTargetX !== undefined && e.aimTargetY !== undefined) {
        ctx.strokeStyle = `rgba(255, 40, 88, ${0.45 + 0.45 * Math.sin(time * 28)})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(0, -e.height * 0.68);
        ctx.lineTo(e.aimTargetX - e.x, e.aimTargetY - e.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
      return;
    }

    if (e.kind === 'bomber') {
      const tAnim = e.animTime ?? time;
      const by = -20 + Math.sin(tAnim * 4.5) * 4;
      ctx.fillStyle = isHitFlash ? '#fff2e0' : '#362c22';
      this.roundRect(ctx, -20, by - 14, 40, 22, 8);
      ctx.fill();
      ctx.strokeStyle = '#ff9618';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#ffaa20';
      ctx.beginPath();
      ctx.arc(0, by + 9, 6, 0, Math.PI * 2);
      ctx.fill();
      if (isHitFlash) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        this.roundRect(ctx, -20, by - 14, 40, 22, 8);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    if (e.kind === 'charger') {
      const windup = e.chargeState === 'windup';
      const dash = e.chargeState === 'dash';
      if (windup || dash) {
        const g = ctx.createRadialGradient(0, -24, 4, 0, -24, 34);
        g.addColorStop(0, windup ? 'rgba(255, 220, 60, 0.5)' : 'rgba(255, 120, 30, 0.5)');
        g.addColorStop(1, 'rgba(255, 120, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -24, 34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = dash ? '#ff7820' : '#4a2824';
      this.roundRect(ctx, -18, -42, 36, 40, 6);
      ctx.fill();
      ctx.fillStyle = '#ffb820';
      ctx.beginPath();
      ctx.moveTo(14, -36);
      ctx.lineTo(28, -28);
      ctx.lineTo(14, -20);
      ctx.closePath();
      ctx.fill();
      if (isHitFlash) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        this.roundRect(ctx, -18, -42, 36, 40, 6);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
      return;
    }

    const assetId: AssetId =
      e.kind === 'trooper' ? 'trooper' : e.kind === 'drone' ? 'drone' : this.getBossAssetId(bossArch);
    const spriteVariant: 'base' | 'recon' =
      e.kind === 'boss' && bossArch === 'recon_titan' ? 'recon' : 'base';
    const sprite = isHitFlash
      ? this.assetManager?.getBrightSprite(assetId, spriteVariant)
      : spriteVariant === 'recon'
        ? this.assetManager?.getReconTitanSprite(assetId)
        : this.assetManager?.getSprite(assetId);

    if (sprite) {
      const targetH = e.kind === 'boss' ? (bossArch === 'omega' ? 132 : 110) : e.kind === 'drone' ? 42 : 54;
      const drawW = (sprite.width / sprite.height) * targetH;
      const tAnim = e.animTime ?? time;

      // Omega Phase 2 awakened golden-crimson energy wings & rotating halo behind sprite
      if (e.kind === 'boss' && bossArch === 'omega' && (e.phase === 2 || e.enraged)) {
        this.drawOmegaAwakenedAura(ctx, tAnim, -targetH * 0.56);
      } else if (e.kind === 'boss' && bossArch === 'recon_titan') {
        const aura = ctx.createRadialGradient(0, -targetH * 0.52, 16, 0, -targetH * 0.52, 82);
        aura.addColorStop(0, 'rgba(0, 210, 255, 0.28)');
        aura.addColorStop(1, 'rgba(0, 210, 255, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, -targetH * 0.52, 82, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'boss' && e.enraged) {
        const aura = ctx.createRadialGradient(0, -targetH * 0.5, 16, 0, -targetH * 0.5, 86);
        aura.addColorStop(0, 'rgba(255, 40, 75, 0.36)');
        aura.addColorStop(1, 'rgba(255, 40, 75, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, -targetH * 0.5, 86, 0, Math.PI * 2);
        ctx.fill();
      }

      const bobY =
        e.kind === 'drone'
          ? -10 + Math.sin(tAnim * 6.5) * 5
          : e.kind === 'boss'
            ? bossArch === 'omega'
              ? -6 + Math.sin(tAnim * 3.8) * 5
              : Math.sin(tAnim * (e.enraged ? 7 : 3.2)) * 2.2
            : Math.sin(tAnim * 5.2) * 1.1;

      // Note: enemy source sprites face LEFT; flip horizontally when facing RIGHT (+1)
      ctx.scale(-1, 1);
      ctx.translate(0, bobY);
      ctx.drawImage(sprite, -drawW * 0.5, -targetH, drawW, targetH);
    } else if (e.kind === 'trooper') {
      this.drawTrooper3D(ctx, e.animTime ?? time);
    } else if (e.kind === 'drone') {
      this.drawDrone3D(ctx, e.animTime ?? time);
    } else {
      const tAnim = e.animTime ?? time;
      const enraged = Boolean(e.enraged);
      switch (bossArch) {
        case 'recon_titan':
          this.drawBossTitan3D(ctx, tAnim, enraged, '#00e5ff');
          break;
        case 'valkyrie':
          this.drawBossValkyrie3D(ctx, tAnim, enraged);
          break;
        case 'griffon':
          this.drawBossGriffon3D(ctx, tAnim, enraged);
          break;
        case 'hydra':
          this.drawBossHydra3D(ctx, tAnim, enraged);
          break;
        case 'phantom_grav':
          this.drawBossGravPhantom3D(ctx, tAnim, enraged);
          break;
        case 'phoenix':
          this.drawBossPhoenix3D(ctx, tAnim, enraged);
          break;
        case 'leviathan':
          this.drawBossLeviathan3D(ctx, tAnim, enraged);
          break;
        case 'shogun':
          this.drawBossShogun3D(ctx, tAnim, enraged);
          break;
        case 'omega':
          this.drawBossOmega3D(ctx, tAnim, e.phase ?? (enraged ? 2 : 1));
          break;
        case 'titan':
        default:
          this.drawBossTitan3D(ctx, tAnim, enraged);
          break;
      }
    }
    ctx.restore();

    // Floating HP bar on damaged regular enemies
    if (e.kind !== 'boss' && e.hp < e.maxHp) {
      const bw = e.kind === 'drone' ? 34 : 38;
      const bh = 4;
      const by = -e.height - 10;
      ctx.fillStyle = 'rgba(5, 12, 24, 0.85)';
      ctx.fillRect(-bw * 0.5, by, bw, bh);
      const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
      ctx.fillStyle = '#ff4a6e';
      ctx.fillRect(-bw * 0.5 + 1, by + 1, (bw - 2) * ratio, bh - 2);
    }
    ctx.restore();
  }

  /** Heavy Armored Mecha Trooper (~54px visual height, NO 2D black outlines, PBR metallic) */
  private drawTrooper3D(ctx: CanvasRenderingContext2D, time: number): void {
    const bob = Math.sin(time * 5.2) * 1.1;
    ctx.translate(0, bob);

    // Legs (dark gunmetal & crimson knee pads)
    this.drawLegBoot(ctx, -4, -18, -5, 0, '#1e2430', '#4a556a', '#ff3b5c');
    this.drawLegBoot(ctx, 4, -18, 5, 0, '#2a3242', '#64728a', '#ff3b5c');

    // Heavy armored torso
    const torso = ctx.createLinearGradient(-12, -40, 12, -16);
    torso.addColorStop(0, '#1a202c');
    torso.addColorStop(0.5, '#3b465c');
    torso.addColorStop(0.88, '#9e1f38');
    torso.addColorStop(1, '#ff3b5c');
    ctx.fillStyle = torso;
    ctx.beginPath();
    ctx.moveTo(-11, -39);
    ctx.lineTo(11, -39);
    ctx.lineTo(9, -17);
    ctx.lineTo(-9, -17);
    ctx.closePath();
    ctx.fill();

    // Crimson shoulder pauldron with metallic highlight
    const pad = ctx.createLinearGradient(-13, -42, 4, -30);
    pad.addColorStop(0, '#5e1424');
    pad.addColorStop(0.55, '#c92a49');
    pad.addColorStop(1, '#ff7590');
    ctx.fillStyle = pad;
    ctx.beginPath();
    ctx.ellipse(-4, -36, 7.5, 5.5, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Helmet & glowing red visor
    const helm = ctx.createRadialGradient(2, -47, 1, 0, -45, 9);
    helm.addColorStop(0, '#7a88a0');
    helm.addColorStop(0.6, '#2a3242');
    helm.addColorStop(1, '#121620');
    ctx.fillStyle = helm;
    ctx.beginPath();
    ctx.ellipse(0, -45, 7.2, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing red visor slit
    ctx.fillStyle = '#ff2850';
    ctx.fillRect(1, -47.5, 6.2, 3);
    ctx.fillStyle = '#ffd6de';
    ctx.fillRect(3, -47, 3, 1.4);

    // Heavy pulse rifle aimed forward
    const rifle = ctx.createLinearGradient(0, -32, 24, -26);
    rifle.addColorStop(0, '#3e485c');
    rifle.addColorStop(0.6, '#1a202c');
    rifle.addColorStop(1, '#ff3b5c');
    ctx.fillStyle = rifle;
    ctx.fillRect(-1, -31, 24, 5.5);
    ctx.fillStyle = '#ff4a6e';
    ctx.fillRect(15, -29.5, 7, 2.2);
  }

  /** Fast Security Drone (~42px visual height, crimson & titanium hover shell) */
  private drawDrone3D(ctx: CanvasRenderingContext2D, time: number): void {
    const hover = Math.sin(time * 7.5) * 4;
    ctx.translate(0, -21 + hover);

    // Twin blue thruster vents underneath
    for (const tx of [-8, 8]) {
      const th = ctx.createLinearGradient(tx, 6, tx, 20 + Math.sin(time * 28 + tx) * 4);
      th.addColorStop(0, '#a8f8ff');
      th.addColorStop(0.4, '#00c8ff');
      th.addColorStop(1, 'rgba(0, 180, 255, 0)');
      ctx.fillStyle = th;
      ctx.beginPath();
      ctx.moveTo(tx - 4, 6);
      ctx.lineTo(tx + 4, 6);
      ctx.lineTo(tx, 21 + Math.sin(time * 28 + tx) * 4);
      ctx.closePath();
      ctx.fill();
    }

    // Angular crimson & dark titanium chassis
    const body = ctx.createLinearGradient(-18, -12, 18, 10);
    body.addColorStop(0, '#202634');
    body.addColorStop(0.45, '#596780');
    body.addColorStop(0.75, '#b82542');
    body.addColorStop(1, '#ff486b');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(-10, -11);
    ctx.lineTo(12, -10);
    ctx.lineTo(19, 1);
    ctx.lineTo(11, 9);
    ctx.lineTo(-12, 8);
    ctx.closePath();
    ctx.fill();

    // Glowing single red optic eye
    const eyeGlow = ctx.createRadialGradient(11, 0, 1, 11, 0, 10);
    eyeGlow.addColorStop(0, '#ffffff');
    eyeGlow.addColorStop(0.35, '#ff2a55');
    eyeGlow.addColorStop(1, 'rgba(255, 42, 85, 0)');
    ctx.fillStyle = eyeGlow;
    ctx.beginPath();
    ctx.arc(11, 0, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Stage Boss: Crimson Four-Legged Titan (~110px visual height) */
  private drawBossTitan3D(
    ctx: CanvasRenderingContext2D,
    time: number,
    enraged: boolean,
    accentOverride?: string,
  ): void {
    const breath = Math.sin(time * (enraged ? 7 : 3.2)) * 2.5;
    const accent = accentOverride ?? (enraged ? '#ff1e42' : '#ff4066');

    // Enraged plasma aura
    if (enraged) {
      const aura = ctx.createRadialGradient(0, -56, 16, 0, -56, 86);
      aura.addColorStop(0, 'rgba(255, 40, 75, 0.34)');
      aura.addColorStop(1, 'rgba(255, 40, 75, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -56, 86, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4 heavy articulated spider/mecha legs
    const legSpecs = [
      { hipX: -28, kneeX: -54, footX: -62, shade: '#181e2b' },
      { hipX: -12, kneeX: -32, footX: -36, shade: '#2c3547' },
      { hipX: 12, kneeX: 32, footX: 36, shade: '#2c3547' },
      { hipX: 28, kneeX: 54, footX: 62, shade: '#1e2534' },
    ];
    for (let i = 0; i < legSpecs.length; i++) {
      const l = legSpecs[i];
      const lift = Math.sin(time * 3 + i * 1.6) * 2;
      ctx.strokeStyle = l.shade;
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(l.hipX, -36 + breath);
      ctx.lineTo(l.kneeX, -18 + lift);
      ctx.lineTo(l.footX, -3);
      ctx.stroke();

      // Crimson leg armor cap
      ctx.fillStyle = i % 2 === 0 ? '#a81d38' : '#d42c4c';
      ctx.beginPath();
      ctx.ellipse(l.kneeX, -18 + lift, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.translate(0, breath);

    // Massive lower chassis carapace
    const hull = ctx.createLinearGradient(-44, -92, 44, -26);
    hull.addColorStop(0, '#181d29');
    hull.addColorStop(0.35, '#46526b');
    hull.addColorStop(0.65, '#9e1c36');
    hull.addColorStop(0.92, '#e03152');
    hull.addColorStop(1, '#ff7d96');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(-42, -36);
    ctx.lineTo(-48, -68);
    ctx.lineTo(-28, -96);
    ctx.lineTo(28, -96);
    ctx.lineTo(48, -66);
    ctx.lineTo(42, -36);
    ctx.closePath();
    ctx.fill();

    // Shoulder-mounted missile pods
    for (const sx of [-30, 14]) {
      const pod = ctx.createLinearGradient(sx, -110, sx + 18, -90);
      pod.addColorStop(0, '#5a6882');
      pod.addColorStop(1, '#1f2636');
      ctx.fillStyle = pod;
      ctx.fillRect(sx, -108, 18, 16);
      ctx.fillStyle = '#ff4a6e';
      ctx.fillRect(sx + 3, -104, 4, 4);
      ctx.fillRect(sx + 10, -104, 4, 4);
      ctx.fillRect(sx + 3, -98, 4, 4);
      ctx.fillRect(sx + 10, -98, 4, 4);
    }

    // Glowing crimson core & visor
    const core = ctx.createRadialGradient(14, -62, 2, 14, -62, 18);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.4, accent);
    core.addColorStop(1, 'rgba(255, 40, 80, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(14, -62, 18, 0, Math.PI * 2);
    ctx.fill();

    // Glowing visor bar
    ctx.fillStyle = '#ff2850';
    ctx.fillRect(8, -82, 28, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(18, -80.5, 14, 2.5);

    // Twin heavy gatling energy cannons facing forward
    for (const cy of [-52, -40]) {
      const barrel = ctx.createLinearGradient(12, cy - 4, 62, cy + 4);
      barrel.addColorStop(0, '#4f5d78');
      barrel.addColorStop(0.6, '#1c2330');
      barrel.addColorStop(1, accent);
      ctx.fillStyle = barrel;
      ctx.fillRect(12, cy - 4, 48, 8);
      ctx.fillStyle = accent;
      ctx.fillRect(50, cy - 2, 10, 4);
    }
  }

  /** FROST VALKYRIE — crystalline ice-wing mecha (~110px, PBR 3D gradients, NO outlines) */
  private drawBossValkyrie3D(ctx: CanvasRenderingContext2D, time: number, enraged: boolean): void {
    const hover = -10 + Math.sin(time * 3.8) * 5;
    ctx.translate(0, hover);

    // Aura
    const aura = ctx.createRadialGradient(0, -56, 10, 0, -56, 76);
    aura.addColorStop(0, enraged ? 'rgba(120, 240, 255, 0.4)' : 'rgba(56, 216, 255, 0.25)');
    aura.addColorStop(1, 'rgba(56, 216, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -56, 76, 0, Math.PI * 2);
    ctx.fill();

    // Twin crystalline ice wings
    for (const s of [-1, 1]) {
      const flap = Math.sin(time * 4.2) * 0.08 * s;
      ctx.save();
      ctx.translate(-8, -72);
      ctx.rotate(flap);
      const wg = ctx.createLinearGradient(0, 0, -58, -32 * s);
      wg.addColorStop(0, '#e8fbff');
      wg.addColorStop(0.4, '#38d8ff');
      wg.addColorStop(1, 'rgba(14, 116, 178, 0.15)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-46, -24 * s);
      ctx.lineTo(-60, -6 * s);
      ctx.lineTo(-32, 10 * s);
      ctx.lineTo(-10, 6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Floating sleek armor greaves
    const legG = ctx.createLinearGradient(-12, -38, 12, 0);
    legG.addColorStop(0, '#d8f6ff');
    legG.addColorStop(0.5, '#1e5b88');
    legG.addColorStop(1, '#0c233a');
    ctx.fillStyle = legG;
    ctx.beginPath();
    ctx.moveTo(-10, -40); ctx.lineTo(-2, -40); ctx.lineTo(-6, -4); ctx.lineTo(-14, -12); ctx.closePath();
    ctx.moveTo(2, -40); ctx.lineTo(10, -40); ctx.lineTo(6, 0); ctx.lineTo(-2, -8); ctx.closePath();
    ctx.fill();

    // Armored torso & waist skirt
    const torso = ctx.createLinearGradient(-18, -86, 18, -36);
    torso.addColorStop(0, '#ffffff');
    torso.addColorStop(0.4, '#5ecdf0');
    torso.addColorStop(0.85, '#133a5c');
    torso.addColorStop(1, '#081b2e');
    ctx.fillStyle = torso;
    ctx.beginPath();
    ctx.moveTo(-14, -84);
    ctx.lineTo(16, -84);
    ctx.lineTo(22, -52);
    ctx.lineTo(12, -34);
    ctx.lineTo(-14, -34);
    ctx.lineTo(-20, -56);
    ctx.closePath();
    ctx.fill();

    // Valkyrie crowned helm
    const helm = ctx.createLinearGradient(-10, -108, 12, -84);
    helm.addColorStop(0, '#f0fcff');
    helm.addColorStop(0.5, '#38d8ff');
    helm.addColorStop(1, '#0e3050');
    ctx.fillStyle = helm;
    ctx.beginPath();
    ctx.arc(2, -92, 11, 0, Math.PI * 2);
    ctx.fill();
    // Crest
    ctx.fillStyle = '#e8fbff';
    ctx.beginPath();
    ctx.moveTo(0, -102); ctx.lineTo(-14, -112); ctx.lineTo(8, -100); ctx.closePath();
    ctx.fill();
    // Glowing visor
    ctx.fillStyle = '#00f6ff';
    ctx.fillRect(4, -95, 10, 4);

    // Core jewel
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(8, -64, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Ice lance weapon forward
    const lance = ctx.createLinearGradient(0, -58, 66, -58);
    lance.addColorStop(0, '#10507a');
    lance.addColorStop(0.4, '#38d8ff');
    lance.addColorStop(1, '#ffffff');
    ctx.fillStyle = lance;
    ctx.beginPath();
    ctx.moveTo(-6, -54); ctx.lineTo(66, -58); ctx.lineTo(-6, -64); ctx.closePath();
    ctx.fill();
  }

  /** VOLT GRIFFON — thunder-winged cyber griffon (~110px) */
  private drawBossGriffon3D(ctx: CanvasRenderingContext2D, time: number, enraged: boolean): void {
    const hover = -14 + Math.sin(time * 5.2) * 6;
    ctx.translate(0, hover);

    const aura = ctx.createRadialGradient(0, -56, 8, 0, -56, 80);
    aura.addColorStop(0, enraged ? 'rgba(255, 230, 80, 0.42)' : 'rgba(255, 216, 56, 0.26)');
    aura.addColorStop(1, 'rgba(255, 216, 56, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -56, 80, 0, Math.PI * 2);
    ctx.fill();

    // Thunder pinions
    const flap = Math.sin(time * 7.5) * 0.14;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(-12, -74);
      ctx.rotate(-0.45 - i * 0.18 + flap);
      const wg = ctx.createLinearGradient(0, 0, -64, 0);
      wg.addColorStop(0, '#1f2344');
      wg.addColorStop(0.55, '#ffd838');
      wg.addColorStop(1, '#fff8c4');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(0, -5); ctx.lineTo(-62 + i * 8, 0); ctx.lineTo(-10, 8); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Beast body
    const body = ctx.createLinearGradient(-34, -84, 34, -28);
    body.addColorStop(0, '#2a2f52');
    body.addColorStop(0.5, '#595f92');
    body.addColorStop(1, '#12152a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, -50, 32, 22, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Armored golden chest plate
    const chest = ctx.createLinearGradient(6, -72, 34, -38);
    chest.addColorStop(0, '#fff4a0');
    chest.addColorStop(0.5, '#ffd838');
    chest.addColorStop(1, '#a87010');
    ctx.fillStyle = chest;
    ctx.beginPath();
    ctx.arc(16, -54, 18, -1.1, 1.4);
    ctx.closePath();
    ctx.fill();

    // Talon legs
    ctx.fillStyle = '#d4a020';
    for (const lx of [-18, 12]) {
      ctx.beginPath();
      ctx.moveTo(lx - 4, -32); ctx.lineTo(lx + 6, -32); ctx.lineTo(lx + 8, -4); ctx.lineTo(lx - 6, -8); ctx.closePath();
      ctx.fill();
    }

    // Sharp cyber beak head
    const head = ctx.createLinearGradient(8, -94, 42, -68);
    head.addColorStop(0, '#2a2f52');
    head.addColorStop(0.6, '#ffd838');
    head.addColorStop(1, '#fff6a8');
    ctx.fillStyle = head;
    ctx.beginPath();
    ctx.moveTo(8, -76);
    ctx.lineTo(24, -96);
    ctx.lineTo(44, -76);
    ctx.lineTo(28, -68);
    ctx.closePath();
    ctx.fill();

    // Optic eye
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(24, -84, 8, 3.5);
  }

  /** ACID HYDRA — multi-head bio-acid mech hydra (~110px) */
  private drawBossHydra3D(ctx: CanvasRenderingContext2D, time: number, enraged: boolean): void {
    const aura = ctx.createRadialGradient(0, -54, 12, 0, -54, 82);
    aura.addColorStop(0, enraged ? 'rgba(130, 255, 100, 0.36)' : 'rgba(82, 232, 74, 0.22)');
    aura.addColorStop(1, 'rgba(82, 232, 74, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -54, 82, 0, Math.PI * 2);
    ctx.fill();

    // Heavy tripod base
    const base = ctx.createLinearGradient(-34, -40, 34, 0);
    base.addColorStop(0, '#18301c');
    base.addColorStop(0.5, '#3b6a40');
    base.addColorStop(1, '#0c1c0e');
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.ellipse(0, -24, 34, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing acid reactor dome
    const core = ctx.createRadialGradient(4, -36, 3, 4, -36, 18);
    core.addColorStop(0, '#e8ffd8');
    core.addColorStop(0.5, '#52e84a');
    core.addColorStop(1, '#0f3812');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(4, -36, 16, 0, Math.PI * 2);
    ctx.fill();

    // Three articulated serpentine mech heads
    const heads = [
      { ox: -16, oy: -42, tx: 18, ty: -98, ph: 0 },
      { ox: 6, oy: -44, tx: 42, ty: -74, ph: 1.9 },
      { ox: -22, oy: -32, tx: 30, ty: -52, ph: 3.4 },
    ];
    for (const h of heads) {
      const sway = Math.sin(time * 3.8 + h.ph) * 6;
      const hx = h.tx + sway;
      const hy = h.ty + Math.cos(time * 3.2 + h.ph) * 4;
      ctx.strokeStyle = '#2c5430';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(h.ox, h.oy);
      ctx.quadraticCurveTo(h.ox + 4, (h.oy + hy) * 0.5, hx, hy);
      ctx.stroke();

      ctx.strokeStyle = '#52e84a';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Head casing
      const hg = ctx.createLinearGradient(hx - 12, hy - 10, hx + 16, hy + 8);
      hg.addColorStop(0, '#1d3c20');
      hg.addColorStop(0.65, '#52e84a');
      hg.addColorStop(1, '#c8ffaa');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(hx - 10, hy - 8);
      ctx.lineTo(hx + 18, hy - 2);
      ctx.lineTo(hx + 14, hy + 8);
      ctx.lineTo(hx - 10, hy + 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff060';
      ctx.fillRect(hx + 2, hy - 4, 7, 3);
    }
  }

  /** GRAV PHANTOM — floating singularity gravity-ring mech (~110px) */
  private drawBossGravPhantom3D(ctx: CanvasRenderingContext2D, time: number, enraged: boolean): void {
    const hover = -18 + Math.sin(time * 3.1) * 7;
    ctx.translate(0, hover);

    const aura = ctx.createRadialGradient(0, -54, 10, 0, -54, 84);
    aura.addColorStop(0, enraged ? 'rgba(200, 110, 255, 0.42)' : 'rgba(168, 85, 255, 0.28)');
    aura.addColorStop(1, 'rgba(168, 85, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -54, 84, 0, Math.PI * 2);
    ctx.fill();

    // Tilted orbiting gravity rings
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(0, -54);
      ctx.rotate((i === 0 ? 0.35 : -0.45) + time * (i === 0 ? 0.9 : -1.2));
      ctx.strokeStyle = i === 0 ? '#e4beff' : '#a855ff';
      ctx.lineWidth = i === 0 ? 3.5 : 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 56 - i * 10, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Singularity core body
    const core = ctx.createRadialGradient(0, -54, 4, 0, -54, 24);
    core.addColorStop(0, '#090016');
    core.addColorStop(0.55, '#6a20cc');
    core.addColorStop(1, '#e4beff');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, -54, 22, 0, Math.PI * 2);
    ctx.fill();

    // Floating angular monolith shrouds
    const shroud = ctx.createLinearGradient(-22, -96, 22, -12);
    shroud.addColorStop(0, '#e4beff');
    shroud.addColorStop(0.45, '#4b2478');
    shroud.addColorStop(1, '#120820');
    ctx.fillStyle = shroud;
    ctx.beginPath();
    ctx.moveTo(0, -104); ctx.lineTo(16, -78); ctx.lineTo(0, -68); ctx.lineTo(-16, -78); ctx.closePath();
    ctx.moveTo(0, -8); ctx.lineTo(14, -32); ctx.lineTo(0, -40); ctx.lineTo(-14, -32); ctx.closePath();
    ctx.fill();

    // Glowing eye slit
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(6, -57, 14, 4);
  }

  /** SOLAR PHOENIX — blazing solar-winged mecha phoenix (~110px) */
  private drawBossPhoenix3D(ctx: CanvasRenderingContext2D, time: number, enraged: boolean): void {
    const hover = -16 + Math.sin(time * 4.4) * 6;
    ctx.translate(0, hover);

    const aura = ctx.createRadialGradient(0, -58, 12, 0, -58, 86);
    aura.addColorStop(0, enraged ? 'rgba(255, 220, 90, 0.45)' : 'rgba(255, 150, 24, 0.3)');
    aura.addColorStop(1, 'rgba(255, 120, 10, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -58, 86, 0, Math.PI * 2);
    ctx.fill();

    // Sweeping solar wings
    const flap = Math.sin(time * 6) * 0.14;
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(-8, -62);
      ctx.rotate(s * (-0.3 + flap));
      const wg = ctx.createLinearGradient(0, 0, -68, -28 * s);
      wg.addColorStop(0, '#fff7c2');
      wg.addColorStop(0.45, '#ff9618');
      wg.addColorStop(1, 'rgba(255, 48, 12, 0.18)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-34, -32 * s);
      ctx.lineTo(-70, -18 * s);
      ctx.lineTo(-42, 6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Golden-armored body
    const body = ctx.createLinearGradient(-22, -88, 24, -22);
    body.addColorStop(0, '#fff4b0');
    body.addColorStop(0.5, '#ff8810');
    body.addColorStop(1, '#5a1e04');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -98);
    ctx.lineTo(24, -68);
    ctx.lineTo(14, -24);
    ctx.lineTo(0, -4);
    ctx.lineTo(-14, -24);
    ctx.lineTo(-24, -68);
    ctx.closePath();
    ctx.fill();

    // Radiant solar heart
    const core = ctx.createRadialGradient(8, -56, 2, 8, -56, 14);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.5, '#ffe07a');
    core.addColorStop(1, '#ff6800');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(8, -56, 12, 0, Math.PI * 2);
    ctx.fill();

    // Crowned crest
    ctx.fillStyle = '#fff5bd';
    ctx.fillRect(6, -86, 14, 4);
  }

  /** ABYSS LEVIATHAN — armored deep-sea hydro leviathan (~110px) */
  private drawBossLeviathan3D(ctx: CanvasRenderingContext2D, time: number, enraged: boolean): void {
    const sway = Math.sin(time * 2.8) * 3.5;
    ctx.translate(0, sway);

    const aura = ctx.createRadialGradient(0, -52, 12, 0, -52, 82);
    aura.addColorStop(0, enraged ? 'rgba(100, 210, 255, 0.4)' : 'rgba(30, 144, 255, 0.25)');
    aura.addColorStop(1, 'rgba(30, 144, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -52, 82, 0, Math.PI * 2);
    ctx.fill();

    // Coiled armored tail fin
    const tailG = ctx.createLinearGradient(-56, -80, 10, -10);
    tailG.addColorStop(0, '#092442');
    tailG.addColorStop(0.55, '#1e90ff');
    tailG.addColorStop(1, '#8cd8ff');
    ctx.fillStyle = tailG;
    ctx.beginPath();
    ctx.moveTo(-48, -10);
    ctx.quadraticCurveTo(-56, -68, -18, -88);
    ctx.lineTo(12, -52);
    ctx.quadraticCurveTo(-22, -26, -12, -4);
    ctx.closePath();
    ctx.fill();

    // Armored torso carapace
    const body = ctx.createLinearGradient(-20, -90, 32, -8);
    body.addColorStop(0, '#8cd8ff');
    body.addColorStop(0.45, '#1462ad');
    body.addColorStop(1, '#071b32');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(4, -46, 30, 36, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Leviathan jaw head
    const head = ctx.createLinearGradient(0, -104, 48, -60);
    head.addColorStop(0, '#103e6e');
    head.addColorStop(0.65, '#1e90ff');
    head.addColorStop(1, '#ccf0ff');
    ctx.fillStyle = head;
    ctx.beginPath();
    ctx.moveTo(-6, -88);
    ctx.lineTo(44, -84);
    ctx.lineTo(50, -70);
    ctx.lineTo(14, -64);
    ctx.lineTo(-4, -74);
    ctx.closePath();
    ctx.fill();

    // Hydro cannon core & eye
    ctx.fillStyle = '#00f6ff';
    ctx.beginPath();
    ctx.arc(14, -46, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(24, -81, 10, 3.5);
  }

  /** MIRAGE SHOGUN — cyber-samurai with twin neon blades (~110px) */
  private drawBossShogun3D(ctx: CanvasRenderingContext2D, time: number, enraged: boolean): void {
    const bob = Math.sin(time * 4) * 2.5;
    ctx.translate(0, bob);

    const aura = ctx.createRadialGradient(0, -56, 10, 0, -56, 78);
    aura.addColorStop(0, enraged ? 'rgba(60, 255, 200, 0.4)' : 'rgba(32, 240, 176, 0.24)');
    aura.addColorStop(1, 'rgba(32, 240, 176, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -56, 78, 0, Math.PI * 2);
    ctx.fill();

    // Flowing cyber hakama/legs
    const legG = ctx.createLinearGradient(-22, -46, 22, 0);
    legG.addColorStop(0, '#0a2622');
    legG.addColorStop(0.5, '#19544a');
    legG.addColorStop(1, '#051412');
    ctx.fillStyle = legG;
    ctx.beginPath();
    ctx.moveTo(-18, -46); ctx.lineTo(18, -46); ctx.lineTo(28, 0); ctx.lineTo(-24, 0); ctx.closePath();
    ctx.fill();

    // Layered samurai chest & pauldrons
    const armor = ctx.createLinearGradient(-26, -86, 26, -38);
    armor.addColorStop(0, '#0b2c26');
    armor.addColorStop(0.5, '#20f0b0');
    armor.addColorStop(1, '#0a201c');
    ctx.fillStyle = armor;
    ctx.beginPath();
    ctx.moveTo(-28, -82); ctx.lineTo(28, -82); ctx.lineTo(18, -42); ctx.lineTo(-18, -42); ctx.closePath();
    ctx.fill();

    // Kabuto helmet + crescent horns
    ctx.fillStyle = '#0e3630';
    ctx.beginPath();
    ctx.arc(0, -90, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a8ffe4';
    ctx.beginPath();
    ctx.moveTo(0, -98); ctx.lineTo(-22, -116); ctx.lineTo(-6, -92); ctx.closePath();
    ctx.moveTo(0, -98); ctx.lineTo(22, -116); ctx.lineTo(6, -92); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#20f0b0';
    ctx.fillRect(2, -92, 11, 3.5);

    // Twin neon katana blades
    for (const ang of [-0.28, 0.22]) {
      ctx.save();
      ctx.translate(10, -56);
      ctx.rotate(ang + Math.sin(time * 3.5) * 0.04);
      const blade = ctx.createLinearGradient(0, 0, 62, 0);
      blade.addColorStop(0, '#20f0b0');
      blade.addColorStop(0.7, '#d4fff0');
      blade.addColorStop(1, '#ffffff');
      ctx.fillStyle = blade;
      ctx.beginPath();
      ctx.moveTo(0, -3); ctx.lineTo(64, -1); ctx.lineTo(54, 4); ctx.lineTo(0, 3); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  /** OMEGA SOVEREIGN — majestic 2-Phase true final boss (~115px) */
  private drawBossOmega3D(ctx: CanvasRenderingContext2D, time: number, phase: 1 | 2): void {
    const isP2 = phase === 2;
    const hover = -14 + Math.sin(time * (isP2 ? 4.8 : 2.8)) * 5;
    ctx.translate(0, hover);

    const primary = isP2 ? '#ffd860' : '#ff2868';
    const secondary = isP2 ? '#ff2868' : '#7b2cff';

    // Grand radiant aura
    const auraR = isP2 ? 112 : 88;
    const aura = ctx.createRadialGradient(0, -60, 12, 0, -60, auraR);
    aura.addColorStop(0, isP2 ? 'rgba(255, 224, 120, 0.45)' : 'rgba(255, 40, 104, 0.32)');
    aura.addColorStop(0.55, isP2 ? 'rgba(255, 40, 104, 0.22)' : 'rgba(123, 44, 255, 0.14)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -60, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Rotating sovereign halo(s)
    ctx.save();
    ctx.translate(0, -68);
    ctx.rotate(time * (isP2 ? 1.8 : 0.7));
    ctx.strokeStyle = primary;
    ctx.lineWidth = isP2 ? 3.5 : 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, isP2 ? 56 : 46, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < (isP2 ? 8 : 4); i++) {
      const a = (i * Math.PI * 2) / (isP2 ? 8 : 4);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (isP2 ? 56 : 46), Math.sin(a) * (isP2 ? 56 : 46), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Phase 2 awakened golden-crimson energy wings
    if (isP2) {
      for (const s of [-1, 1]) {
        const flap = Math.sin(time * 5.2) * 0.09 * s;
        ctx.save();
        ctx.translate(0, -72);
        ctx.rotate(flap);
        const wg = ctx.createLinearGradient(0, 0, -88 * s, -40);
        wg.addColorStop(0, '#ffffff');
        wg.addColorStop(0.35, '#ffd860');
        wg.addColorStop(0.7, '#ff2868');
        wg.addColorStop(1, 'rgba(255, 40, 104, 0)');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(-56 * s, -42);
        ctx.lineTo(-92 * s, -22);
        ctx.lineTo(-68 * s, 8);
        ctx.lineTo(-24 * s, 14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Sovereign lower chassis / floating mantle
    const robe = ctx.createLinearGradient(-28, -50, 28, 4);
    robe.addColorStop(0, isP2 ? '#fff4d0' : '#2a1628');
    robe.addColorStop(0.5, secondary);
    robe.addColorStop(1, '#0c0314');
    ctx.fillStyle = robe;
    ctx.beginPath();
    ctx.moveTo(-20, -48); ctx.lineTo(20, -48); ctx.lineTo(34, 4); ctx.lineTo(0, -10); ctx.lineTo(-34, 4); ctx.closePath();
    ctx.fill();

    // Armored sovereign chest
    const chest = ctx.createLinearGradient(-26, -92, 26, -38);
    chest.addColorStop(0, '#ffffff');
    chest.addColorStop(0.45, primary);
    chest.addColorStop(1, '#1a061c');
    ctx.fillStyle = chest;
    ctx.beginPath();
    ctx.moveTo(-26, -86);
    ctx.lineTo(26, -86);
    ctx.lineTo(20, -42);
    ctx.lineTo(-20, -42);
    ctx.closePath();
    ctx.fill();

    // Crowned head
    ctx.fillStyle = '#180820';
    ctx.beginPath();
    ctx.arc(0, -96, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(-14, -98); ctx.lineTo(-8, -120); ctx.lineTo(0, -104); ctx.lineTo(8, -122); ctx.lineTo(14, -98); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, -98, 12, 3.5);

    // Core reactor jewel
    const core = ctx.createRadialGradient(0, -64, 2, 0, -64, 15);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.45, primary);
    core.addColorStop(1, secondary);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, -64, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderLinkBurstWorldVfx(
    ctx: CanvasRenderingContext2D,
    lb: LinkBurstRenderData,
    time: number,
  ): void {
    ctx.save();
    const parts = lb.participants;

    // Glowing link lines connecting all participating players
    for (let i = 0; i < parts.length; i++) {
      const a = parts[i];
      const b = parts[(i + 1) % parts.length];
      ctx.strokeStyle = a.accentColor;
      ctx.lineWidth = 4 + Math.sin(time * 30) * 1.5;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 28);
      ctx.lineTo(b.x, b.y - 28);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 28);
      ctx.lineTo(b.x, b.y - 28);
      ctx.stroke();
    }

    // Massive burst energy flare during fire phase
    if (lb.phase === 'fire') {
      const t = Math.max(0, Math.min(1, lb.timer / lb.maxTimer));
      const beamG = ctx.createRadialGradient(lb.originX, lb.originY, 10, lb.originX, lb.originY, 260 * (1.1 - t * 0.4));
      beamG.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
      beamG.addColorStop(0.35, 'rgba(0, 240, 255, 0.35)');
      beamG.addColorStop(0.7, 'rgba(255, 56, 200, 0.22)');
      beamG.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = beamG;
      ctx.fillRect(lb.originX - 280, lb.originY - 220, 560, 440);
    }

    ctx.restore();
  }

  private renderLinkBurstCutin(
    ctx: CanvasRenderingContext2D,
    lb: LinkBurstRenderData,
    time: number,
  ): void {
    ctx.save();
    // Dramatic darkened backdrop
    ctx.fillStyle = 'rgba(2, 8, 22, 0.62)';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Diagonal anime speedline banner
    ctx.save();
    ctx.translate(LOGICAL_W * 0.5, LOGICAL_H * 0.5);
    ctx.rotate(-0.07);

    const bandH = 148;
    const bandGrad = ctx.createLinearGradient(-LOGICAL_W, 0, LOGICAL_W, 0);
    bandGrad.addColorStop(0, 'rgba(0, 240, 255, 0.9)');
    bandGrad.addColorStop(0.5, 'rgba(8, 22, 48, 0.95)');
    bandGrad.addColorStop(1, 'rgba(255, 56, 200, 0.9)');
    ctx.fillStyle = bandGrad;
    ctx.fillRect(-LOGICAL_W * 0.7, -bandH * 0.5, LOGICAL_W * 1.4, bandH);

    // White speed lines streaking horizontally
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    for (let i = 0; i < 12; i++) {
      const sy = -bandH * 0.45 + (i / 11) * bandH * 0.9;
      const sx = (((time * 1600 + i * 190) % 1000) - 500);
      ctx.fillRect(sx, sy, 140, i % 3 === 0 ? 3 : 1.5);
    }

    // Participating hero strips
    const count = lb.participants.length;
    const stripW = 110;
    const startX = -((count - 1) * (stripW + 18)) * 0.5;
    for (let i = 0; i < count; i++) {
      const pt = lb.participants[i];
      const px = startX + i * (stripW + 18);
      ctx.fillStyle = `${pt.accentColor}44`;
      ctx.fillRect(px - 44, -64, 88, 128);
      ctx.strokeStyle = pt.accentColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(px - 44, -64, 88, 128);

      ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(HERO_DISPLAY_NAMES[pt.heroId], px, -20);
      ctx.font = 'bold 11px "Consolas", "Courier New", monospace';
      ctx.fillStyle = pt.accentColor;
      ctx.fillText(`${pt.id + 1}P`, px, 6);
    }

    // Combo Title
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#041224';
    ctx.fillText(lb.title, 2, 46);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lb.title, 0, 44);

    ctx.restore();
    ctx.restore();
  }

  private renderBossWarningOverlay(
    ctx: CanvasRenderingContext2D,
    timer: number,
    time: number,
  ): void {
    const pulse = 0.55 + 0.45 * Math.sin(time * 12);
    ctx.save();

    // Top & bottom crimson warning bars
    ctx.fillStyle = `rgba(255, 36, 76, ${0.85 * pulse})`;
    ctx.fillRect(0, 56, LOGICAL_W, 44);
    ctx.fillStyle = 'rgba(18, 6, 14, 0.86)';
    ctx.fillRect(0, 60, LOGICAL_W, 36);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 18px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#ff6b8b';
    ctx.fillText(`⚠ WARNING: BOSS DETECTED — AUTO-MERGE IN ${Math.ceil(timer)}s`, LOGICAL_W * 0.5, 78);

    ctx.restore();
  }

  private renderStageClearOverlay(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const isIntro = data.currentStageId === 'intro';
    ctx.save();
    ctx.fillStyle = 'rgba(2, 10, 26, 0.74)';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Glowing horizontal ribbon
    const g = ctx.createLinearGradient(0, 140, LOGICAL_W, 260);
    g.addColorStop(0, isIntro ? 'rgba(0, 240, 255, 0.28)' : 'rgba(0, 240, 255, 0.28)');
    g.addColorStop(0.5, isIntro ? 'rgba(0, 180, 255, 0.34)' : 'rgba(16, 255, 176, 0.34)');
    g.addColorStop(1, isIntro ? 'rgba(16, 255, 176, 0.28)' : 'rgba(255, 56, 200, 0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 140, LOGICAL_W, 138);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (isIntro) {
      ctx.font = '900 42px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('PROLOGUE COMPLETE', LOGICAL_W * 0.5, 190);

      ctx.font = 'bold 16px "Consolas", "Courier New", monospace';
      ctx.fillStyle = '#00f0ff';
      ctx.fillText('8 SECTORS UNLOCKED', LOGICAL_W * 0.5, 232);

      ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#d4f6ff';
      ctx.fillText('全8セクターへの出撃ルートが開通した', LOGICAL_W * 0.5, 258);

      ctx.font = 'bold 13px "Consolas", "Courier New", monospace';
      ctx.fillStyle = '#bfefff';
      ctx.fillText('ENTER / A: STAGE SELECT', LOGICAL_W * 0.5, 326);
      ctx.restore();
      return;
    }

    ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('STAGE CLEAR', LOGICAL_W * 0.5, 194);

    ctx.font = 'bold 13px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#10ffb0';
    ctx.fillText(
      `${data.stageTitle}  //  SQUAD: ${data.players.map((p) => `${p.id + 1}P:${HERO_DISPLAY_NAMES[p.heroId]}`).join('  ')}`,
      LOGICAL_W * 0.5,
      240,
    );

    if (data.lastAcquiredWeapon) {
      const spec = BOSS_WEAPONS[data.lastAcquiredWeapon];
      const badgeW = 420;
      const badgeH = 54;
      const bx = (LOGICAL_W - badgeW) * 0.5;
      const by = 290;
      ctx.fillStyle = 'rgba(12, 16, 30, 0.92)';
      this.roundRect(ctx, bx, by, badgeW, badgeH, 8);
      ctx.fill();
      ctx.strokeStyle = spec.color;
      ctx.lineWidth = 1.8;
      this.roundRect(ctx, bx + 0.5, by + 0.5, badgeW - 1, badgeH - 1, 8);
      ctx.stroke();

      ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
      ctx.fillStyle = spec.glowColor;
      ctx.fillText('NEW WEAPON ACQUIRED', LOGICAL_W * 0.5, by + 13);
      ctx.font = '900 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(spec.name, LOGICAL_W * 0.5, by + 30);
      ctx.font = '10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#cfe6f8';
      ctx.fillText(spec.description, LOGICAL_W * 0.5, by + 45);
    }

    ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#bfefff';
    const autoSec =
      data.clearAutoReturnTimer != null && data.clearAutoReturnTimer > 0
        ? Math.ceil(data.clearAutoReturnTimer)
        : null;
    const footer =
      autoSec !== null
        ? `STAGE SELECT へ自動移動 (${autoSec}s)   //   ENTER: 今すぐ移動   //   R: 再挑戦`
        : 'ENTER / A: STAGE SELECT   //   R / -: RESTART';
    ctx.fillText(footer, LOGICAL_W * 0.5, data.lastAcquiredWeapon ? 372 : 322);
    ctx.restore();
  }

  private renderStageSelect(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    this.renderHangarBackground(ctx, data.time);

    const worldId = data.selectedWorldId ?? 'cyber';
    const worldMeta = getWorldMeta(worldId);
    const gridOrder = getWorldGrid(worldId);
    const eightIds = getWorldEightIds(worldId);
    const finalId = getWorldFinalId(worldId);
    const unlockedWorlds = new Set(data.unlockedWorlds ?? ['cyber']);
    const eightClearedCount = data.clearedStages.filter((id) => eightIds.includes(id)).length;
    const selectedStageId = gridOrder[Math.max(0, Math.min(8, data.stageSelectCursor))];
    const selectedCfg = getStageConfig(selectedStageId);

    // Header
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = '900 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#eefaff';
    ctx.fillText(`SECTOR SELECT  //  ${worldMeta.title}`, 28, 26);

    ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
    ctx.fillStyle = worldMeta.accentColor;
    ctx.fillText('WORLD: [Q/E] or [L/R] or CLICK TAB   //   STAGE: WASD / ARROWS / CLICK', 28, 41);

    // Nodes Cleared Counter badge + Upgrades Counter chip
    const cntW = 190;
    const cntX = 772 - cntW;
    const upCount = (data.unlockedUpgrades ?? []).length;
    const upW = 122;
    const upX = cntX - upW - 10;
    ctx.fillStyle = 'rgba(6, 20, 40, 0.86)';
    this.roundRect(ctx, upX, 12, upW, 30, 6);
    ctx.fill();
    ctx.strokeStyle = upCount === 4 ? '#ffd838' : 'rgba(56, 232, 255, 0.55)';
    ctx.lineWidth = 1.4;
    this.roundRect(ctx, upX + 0.5, 12.5, upW - 1, 29, 6);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = 'bold 10.5px "Consolas", "Courier New", monospace';
    ctx.fillStyle = upCount === 4 ? '#ffd838' : '#7ef8ff';
    ctx.fillText(`UPGRADES: ${upCount}/4`, upX + upW * 0.5, 27);

    ctx.fillStyle = data.finalUnlocked ? 'rgba(48, 12, 32, 0.88)' : 'rgba(6, 18, 38, 0.86)';
    this.roundRect(ctx, cntX, 12, cntW, 30, 6);
    ctx.fill();
    ctx.strokeStyle = data.finalUnlocked ? worldMeta.accentColor : 'rgba(0, 240, 255, 0.65)';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, cntX + 0.5, 12.5, cntW - 1, 29, 6);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = 'bold 10.5px "Consolas", "Courier New", monospace';
    ctx.fillStyle = data.finalUnlocked ? '#ffd860' : '#10ffb0';
    ctx.fillText(
      data.finalUnlocked ? `${getStageConfig(finalId).code} UNLOCKED` : `${eightClearedCount}/8 NODES CLEARED`,
      cntX + cntW * 0.5,
      27,
    );

    // 4-World Tab Bar (y = 50..74, x = 28 + idx * 188, w = 180)
    for (let i = 0; i < WORLD_ORDER.length; i++) {
      const wid = WORLD_ORDER[i];
      const wm = getWorldMeta(wid);
      const tx = 28 + i * 188;
      const ty = 50;
      const tw = 180;
      const th = 24;
      const isActive = wid === worldId;
      const isUnlocked = unlockedWorlds.has(wid);
      const isCleared = data.clearedStages.includes(wm.finalId);

      ctx.fillStyle = isActive
        ? 'rgba(14, 34, 62, 0.96)'
        : isUnlocked
          ? 'rgba(6, 16, 34, 0.84)'
          : 'rgba(10, 12, 22, 0.72)';
      this.roundRect(ctx, tx, ty, tw, th, 5);
      ctx.fill();
      ctx.strokeStyle = isActive
        ? wm.accentColor
        : isUnlocked
          ? `${wm.accentColor}66`
          : 'rgba(120, 130, 150, 0.28)';
      ctx.lineWidth = isActive ? 2.0 : 1.0;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = isActive ? '900 10.5px "Segoe UI", system-ui, sans-serif' : 'bold 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isActive ? '#ffffff' : isUnlocked ? '#b8d8f0' : '#6c7a90';
      const label = !isUnlocked
        ? `🔒 ${wm.shortTitle}`
        : isCleared
          ? `${wm.shortTitle} ★`
          : wm.shortTitle;
      ctx.fillText(label, tx + tw * 0.5, ty + th * 0.5 + 0.5);
    }
    ctx.restore();

    // 3x3 Stage Grid — exact click rects matching GameEngine (y = 82 + row * 100, h = 90)
    for (let i = 0; i < gridOrder.length; i++) {
      const stageId = gridOrder[i];
      const cfg = getStageConfig(stageId);
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 28 + col * 162;
      const y = 82 + row * 100;
      const w = 148;
      const h = 90;
      const isSelected = i === data.stageSelectCursor;
      const isFinal = stageId === finalId;
      const isHiddenFinal = isFinal && !data.finalUnlocked;
      const isCleared = data.clearedStages.includes(stageId);

      // Completely hide True Final Boss until all 8 sectors are cleared (neutral emblem tile)
      if (isHiddenFinal) {
        ctx.save();
        const neutralGrad = ctx.createLinearGradient(x, y, x, y + h);
        neutralGrad.addColorStop(0, 'rgba(14, 28, 52, 0.9)');
        neutralGrad.addColorStop(1, 'rgba(6, 13, 28, 0.96)');
        ctx.fillStyle = neutralGrad;
        this.roundRect(ctx, x, y, w, h, 8);
        ctx.fill();

        ctx.strokeStyle = 'rgba(0, 240, 255, 0.32)';
        ctx.lineWidth = 1.2;
        this.roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 8);
        ctx.stroke();

        // Neutral tactical crest diamond
        const cx = x + w * 0.5;
        const cy = y + 31;
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.5)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 15);
        ctx.lineTo(cx + 15, cy);
        ctx.lineTo(cx, cy + 15);
        ctx.lineTo(cx - 15, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = 'rgba(0, 240, 255, 0.14)';
        ctx.fill();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 10px "Consolas", "Courier New", monospace';
        ctx.fillStyle = '#a0f4ff';
        ctx.fillText('CV', cx, cy + 0.5);

        ctx.font = '900 10.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#dceeff';
        ctx.fillText('CHROME VANGUARD', cx, y + 58);

        ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
        ctx.fillStyle = '#00f0ff';
        ctx.fillText(`SECTORS CLEARED: ${eightClearedCount} / 8`, cx, y + 76);
        ctx.restore();
        continue;
      }

      ctx.save();
      const cardGrad = ctx.createLinearGradient(x, y, x, y + h);
      cardGrad.addColorStop(0, `${cfg.theme.skyMid}ee`);
      cardGrad.addColorStop(1, `${cfg.theme.skyTop}f5`);
      ctx.fillStyle = cardGrad;
      this.roundRect(ctx, x, y, w, h, 8);
      ctx.fill();

      // Top boss accent strip
      ctx.fillStyle = cfg.bossColor;
      this.roundRect(ctx, x, y, w, 5, 3);
      ctx.fill();

      // Border
      ctx.strokeStyle = isSelected ? '#00f0ff' : isCleared ? '#10ffb0aa' : `${cfg.bossColor}88`;
      ctx.lineWidth = isSelected ? 2.4 : 1.2;
      this.roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 8);
      ctx.stroke();

      // Glowing cyan selection reticle corners
      if (isSelected) {
        const pulse = 0.65 + 0.35 * Math.sin(data.time * 7);
        ctx.strokeStyle = `rgba(0, 240, 255, ${pulse})`;
        ctx.lineWidth = 2.6;
        const cLen = 12;
        ctx.beginPath();
        // Top-left
        ctx.moveTo(x - 3, y + cLen); ctx.lineTo(x - 3, y - 3); ctx.lineTo(x + cLen, y - 3);
        // Top-right
        ctx.moveTo(x + w - cLen, y - 3); ctx.lineTo(x + w + 3, y - 3); ctx.lineTo(x + w + 3, y + cLen);
        // Bottom-left
        ctx.moveTo(x - 3, y + h - cLen); ctx.lineTo(x - 3, y + h + 3); ctx.lineTo(x + cLen, y + h + 3);
        // Bottom-right
        ctx.moveTo(x + w - cLen, y + h + 3); ctx.lineTo(x + w + 3, y + h + 3); ctx.lineTo(x + w + 3, y + h - cLen);
        ctx.stroke();
      }

      // Sector code
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.fillStyle = cfg.bossGlow;
      ctx.fillText(cfg.code, x + 9, y + 10);

      // Boss emblem circle on right
      const ex = x + w - 20;
      const ey = y + 26;
      ctx.fillStyle = `${cfg.bossColor}38`;
      ctx.beginPath();
      ctx.arc(ex, ey, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = cfg.bossColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(isFinal ? 'Ω' : cfg.bossName.charAt(0), ex, ey + 0.5);

      // Title
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(cfg.title, x + 9, y + 28);

      // Boss name
      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.fillStyle = '#cde4f6';
      ctx.fillText(cfg.bossName, x + 9, y + 48);

      // Reward weapon badge & weakness hint
      if (cfg.rewardWeapon) {
        const wSpec = BOSS_WEAPONS[cfg.rewardWeapon];
        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        this.roundRect(ctx, x + 8, y + 66, 56, 17, 3);
        ctx.fill();
        ctx.strokeStyle = wSpec.color;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = 'bold 8.5px "Consolas", "Courier New", monospace';
        ctx.fillStyle = wSpec.glowColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(wSpec.shortName, x + 36, y + 74.5);

        if (cfg.weaknessWeapon) {
          const weak = BOSS_WEAPONS[cfg.weaknessWeapon];
          ctx.textAlign = 'right';
          ctx.font = 'bold 8px "Consolas", "Courier New", monospace';
          ctx.fillStyle = weak.color;
          ctx.fillText(`WEAK:${weak.shortName}`, x + w - 8, y + 74.5);
        }
      } else if (isFinal) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
        ctx.fillStyle = '#ffd860';
        ctx.fillText('FINAL OPERATION', x + w * 0.5, y + 74.5);
      }

      // CLEAR ★ stamp
      if (isCleared) {
        ctx.fillStyle = 'rgba(6, 36, 26, 0.9)';
        this.roundRect(ctx, x + w - 58, y + 8, 50, 14, 3);
        ctx.fill();
        ctx.strokeStyle = '#10ffb0';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 8px "Consolas", "Courier New", monospace';
        ctx.fillStyle = '#10ffb0';
        ctx.fillText('CLEAR ★', x + w - 33, y + 15);
      }

      // Subtle Secret Upgrade Room corner indicator (? = unfound, ★ = claimed)
      if (cfg.secretUpgradeId) {
        const claimed = (data.unlockedUpgrades ?? []).includes(cfg.secretUpgradeId);
        const upSpec = UPGRADE_CATALOG[cfg.secretUpgradeId];
        const ix = x + w - 20;
        const iy = y + 52;
        ctx.fillStyle = claimed ? 'rgba(18, 42, 32, 0.92)' : 'rgba(10, 24, 48, 0.9)';
        ctx.beginPath();
        ctx.arc(ix, iy, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = claimed ? '#ffd838' : upSpec.color;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 9px "Consolas", "Courier New", monospace';
        ctx.fillStyle = claimed ? '#ffd838' : upSpec.color;
        ctx.fillText(claimed ? '★' : '?', ix, iy + 0.5);
      }

      ctx.restore();
    }

    // Right Detail Card: x=520, y=82, w=252, h=294
    const dx = 520;
    const dy = 82;
    const dw = 252;
    const dh = 294;
    const selLocked = selectedStageId === finalId && !data.finalUnlocked;
    const selCleared = data.clearedStages.includes(selectedStageId);

    ctx.save();
    const dg = ctx.createLinearGradient(dx, dy, dx, dy + dh);
    dg.addColorStop(0, 'rgba(8, 20, 42, 0.92)');
    dg.addColorStop(1, 'rgba(4, 10, 22, 0.96)');
    ctx.fillStyle = dg;
    this.roundRect(ctx, dx, dy, dw, dh, 10);
    ctx.fill();
    ctx.strokeStyle = selLocked ? '#5a4068' : selectedCfg.bossColor;
    ctx.lineWidth = 1.6;
    this.roundRect(ctx, dx + 0.5, dy + 0.5, dw - 1, dh - 1, 10);
    ctx.stroke();

    // Detail top band
    ctx.fillStyle = selLocked ? '#4a3656' : selectedCfg.bossColor;
    this.roundRect(ctx, dx, dy, dw, 6, 3);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = selLocked ? '#9a84aa' : selectedCfg.bossGlow;
    ctx.fillText(selectedCfg.code, dx + 14, dy + 16);

    if (selCleared) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#10ffb0';
      ctx.fillText('CLEAR ★', dx + dw - 14, dy + 16);
    }

    ctx.textAlign = 'left';
    ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(selectedCfg.title, dx + 14, dy + 34);

    ctx.font = 'bold 9.5px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#90c8e8';
    ctx.fillText(selectedCfg.subtitle, dx + 14, dy + 58);

    // Mini boss preview box
    const px = dx + 14;
    const py = dy + 78;
    const pw = dw - 28;
    const ph = 84;
    ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
    this.roundRect(ctx, px, py, pw, ph, 7);
    ctx.fill();
    ctx.strokeStyle = selLocked ? 'rgba(120, 90, 140, 0.4)' : `${selectedCfg.bossColor}66`;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Draw scaled boss preview inside box (loaded 3D PBR sprite when available)
    ctx.save();
    ctx.translate(px + pw * 0.5, py + ph - 8);
    const previewSprite = !selLocked
      ? this.assetManager?.getSprite(this.getBossAssetId(selectedCfg.bossArchetype))
      : null;
    if (selLocked) {
      ctx.fillStyle = '#00f0ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 14px "Consolas", "Courier New", monospace';
      ctx.fillText('CHROME VANGUARD', 0, -40);
    } else if (previewSprite) {
      const sh = 68;
      const sw = (previewSprite.width / previewSprite.height) * sh;
      ctx.drawImage(previewSprite, -sw * 0.5, -sh, sw, sh);
    } else {
      ctx.scale(0.56, 0.56);
      switch (selectedCfg.bossArchetype) {
        case 'valkyrie': this.drawBossValkyrie3D(ctx, data.time, false); break;
        case 'griffon': this.drawBossGriffon3D(ctx, data.time, false); break;
        case 'hydra': this.drawBossHydra3D(ctx, data.time, false); break;
        case 'phantom_grav': this.drawBossGravPhantom3D(ctx, data.time, false); break;
        case 'phoenix': this.drawBossPhoenix3D(ctx, data.time, false); break;
        case 'leviathan': this.drawBossLeviathan3D(ctx, data.time, false); break;
        case 'shogun': this.drawBossShogun3D(ctx, data.time, false); break;
        case 'omega': this.drawBossOmega3D(ctx, data.time, 1); break;
        default: this.drawBossTitan3D(ctx, data.time, false); break;
      }
    }
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
    ctx.fillStyle = selLocked ? '#8c7a98' : selectedCfg.bossColor;
    ctx.fillText(selLocked ? 'CLASSIFIED TARGET' : selectedCfg.bossName, dx + 14, dy + 168);
    ctx.font = '9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#b8d4ea';
    ctx.fillText(selLocked ? '全8セクター解放で出現' : `${selectedCfg.bossTitle}  //  HP ${selectedCfg.bossHp}`, dx + 14, dy + 185);

    // Prominent Stage Gimmick badge
    const gimY = dy + 204;
    ctx.fillStyle = selLocked ? 'rgba(60, 40, 75, 0.45)' : 'rgba(0, 24, 48, 0.78)';
    this.roundRect(ctx, dx + 12, gimY, dw - 24, 21, 4);
    ctx.fill();
    ctx.strokeStyle = selLocked ? 'rgba(120, 90, 140, 0.45)' : `${selectedCfg.theme.accentColor}aa`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = 'bold 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = selLocked ? '#9a84aa' : selectedCfg.theme.accentColor;
    ctx.fillText(`⚡ ${selectedCfg.gimmickSummary}`, dx + 19, gimY + 5);

    // Reward weapon section
    if (selectedCfg.rewardWeapon) {
      const rw = BOSS_WEAPONS[selectedCfg.rewardWeapon];
      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.fillStyle = rw.glowColor;
      ctx.fillText(`REWARD: ${rw.name}`, dx + 14, dy + 231);
      ctx.font = '9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#d8eefc';
      this.drawWrappedText(ctx, rw.description, dx + 14, dy + 245, dw - 28, 12.5, 2);

      if (selectedCfg.weaknessWeapon) {
        const wk = BOSS_WEAPONS[selectedCfg.weaknessWeapon];
        ctx.font = 'bold 9.5px "Consolas", "Courier New", monospace';
        ctx.fillStyle = wk.color;
        ctx.fillText(`WEAKNESS: ${wk.name}`, dx + 14, dy + 271);
      }
      if (selectedCfg.secretUpgradeId) {
        const up = UPGRADE_CATALOG[selectedCfg.secretUpgradeId];
        const claimed = (data.unlockedUpgrades ?? []).includes(selectedCfg.secretUpgradeId);
        ctx.font = 'bold 8.5px "Consolas", "Courier New", monospace';
        ctx.fillStyle = claimed ? '#ffd838' : up.color;
        ctx.fillText(
          claimed ? `★ CAPSULE INSTALLED: ${up.shortCode}` : `? SCAN: HIDDEN CAPSULE SIGNAL`,
          dx + 14,
          dy + 286,
        );
      }
    } else {
      ctx.font = '10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = selLocked ? '#a892b8' : '#ffe090';
      this.drawWrappedText(
        ctx,
        selLocked
          ? '周囲8つのセクターをすべて制圧し、オメガ・シタデルへの封鎖を解除せよ。'
          : '最終決戦。全武装を駆使してオメガ・ソヴリンを撃破せよ！',
        dx + 14,
        dy + 234,
        dw - 28,
        14,
        3,
      );
    }
    ctx.restore();

    // Bottom buttons matching @combat-eng exact rects (#64)
    this.drawStageSelectBtn(ctx, 28, 394, 170, 38, 'PROLOGUE [P]', '#00f0ff', false);
    this.drawStageSelectBtn(ctx, 212, 394, 170, 38, 'SQUAD SELECT [ESC]', '#a8c8e8', false);
    this.drawStageSelectBtn(
      ctx,
      520,
      394,
      252,
      38,
      selLocked ? 'LOCKED (CLEAR 8)' : 'DEPLOY  [ENTER / A]',
      selLocked ? '#6b507a' : selectedCfg.bossColor,
      !selLocked,
    );
  }

  private drawStageSelectBtn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    color: string,
    primary: boolean,
  ): void {
    ctx.save();
    ctx.fillStyle = primary ? 'rgba(20, 12, 32, 0.92)' : 'rgba(6, 16, 34, 0.86)';
    this.roundRect(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = primary ? 2 : 1.3;
    this.roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 7);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
    ctx.fillStyle = primary ? '#ffffff' : color;
    ctx.fillText(label, x + w * 0.5, y + h * 0.5);
    ctx.restore();
  }

  private renderDialogueOverlay(
    ctx: CanvasRenderingContext2D,
    dlg: ActiveDialogueState,
    time: number,
    currentStageId?: StageId,
  ): void {
    const line = dlg.lines[Math.max(0, Math.min(dlg.lines.length - 1, dlg.index))];
    if (!line) return;

    const isNarration = line.speaker === 'narration';
    const accent = line.accentColor ?? this.getSpeakerAccent(line.speaker, line.bossThemeColor);
    const shownChars = Math.max(0, Math.floor(dlg.charProgress));
    const visibleText = line.text.slice(0, shownChars);
    const isLineDone = shownChars >= line.text.length;
    const pulse = 0.55 + 0.45 * Math.sin(time * 6);

    ctx.save();
    if (isNarration) {
      // Dramatic full-width centered narration frame
      ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      const bx = 76;
      const by = 148;
      const bw = LOGICAL_W - 152;
      const bh = 152;
      const bg = ctx.createLinearGradient(bx, by, bx, by + bh);
      bg.addColorStop(0, 'rgba(8, 16, 36, 0.94)');
      bg.addColorStop(1, 'rgba(4, 8, 20, 0.96)');
      ctx.fillStyle = bg;
      this.roundRect(ctx, bx, by, bw, bh, 10);
      ctx.fill();
      ctx.strokeStyle = `${accent}cc`;
      ctx.lineWidth = 1.6;
      this.roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 10);
      ctx.stroke();

      if (dlg.title) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
        ctx.fillStyle = '#00f0ff';
        ctx.fillText(dlg.title, LOGICAL_W * 0.5, by + 16);
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = 'bold 17px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f2faff';
      this.drawWrappedText(ctx, visibleText, LOGICAL_W * 0.5, by + (dlg.title ? 44 : 36), bw - 56, 26, 4);

      ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
      ctx.fillStyle = `rgba(0, 240, 255, ${pulse})`;
      ctx.textAlign = 'right';
      ctx.fillText(isLineDone ? '▼ NEXT [ENTER / A]' : '...', bx + bw - 18, by + bh - 22);
      if (dlg.skippable) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#8db4cf';
        ctx.fillText('SKIP [ESC / -]', bx + 18, by + bh - 22);
      }
      ctx.restore();
      return;
    }

    // Standard bottom cinematic dialogue box
    const bx = 32;
    const by = LOGICAL_H - 126;
    const bw = LOGICAL_W - 64;
    const bh = 108;

    const boxGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
    boxGrad.addColorStop(0, 'rgba(6, 14, 30, 0.94)');
    boxGrad.addColorStop(1, 'rgba(2, 6, 16, 0.97)');
    ctx.fillStyle = boxGrad;
    this.roundRect(ctx, bx, by, bw, bh, 9);
    ctx.fill();

    // Accent top bar & border
    ctx.fillStyle = accent;
    this.roundRect(ctx, bx, by, bw, 4, 2);
    ctx.fill();
    ctx.strokeStyle = `${accent}cc`;
    ctx.lineWidth = 1.6;
    this.roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 9);
    ctx.stroke();

    // Speaker portrait box
    const portX = bx + 14;
    const portY = by + 16;
    const portS = 74;
    ctx.fillStyle = 'rgba(2, 8, 22, 0.85)';
    this.roundRect(ctx, portX, portY, portS, portS, 7);
    ctx.fill();
    ctx.strokeStyle = `${accent}aa`;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Portrait visual (hero sprite or stylized emblem)
    ctx.save();
    ctx.beginPath();
    this.roundRect(ctx, portX + 2, portY + 2, portS - 4, portS - 4, 6);
    ctx.clip();
    const heroId: HeroId | null =
      line.portraitHero ??
      (line.speaker === 'ray' ||
      line.speaker === 'axel' ||
      line.speaker === 'iris' ||
      line.speaker === 'kai' ||
      line.speaker === 'aegis' ||
      line.speaker === 'luna'
        ? line.speaker
        : null);
    if (heroId) {
      const heroAsset = this.getHeroAssetId(heroId, false);
      const sprite = heroAsset ? this.assetManager?.getSprite(heroAsset) : null;
      if (sprite) {
        const sh = portS * 1.18;
        const sw = (sprite.width / sprite.height) * sh;
        ctx.drawImage(sprite, portX + portS * 0.5 - sw * 0.5, portY + 4, sw, sh);
      } else {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = accent;
        ctx.fillText(heroId.toUpperCase(), portX + portS * 0.5, portY + portS * 0.5);
      }
    } else {
      const bossSprite =
        line.speaker === 'omega'
          ? this.assetManager?.getSprite('boss_omega')
          : line.speaker === 'boss' && currentStageId
            ? this.assetManager?.getSprite(this.getBossAssetId(getStageConfig(currentStageId).bossArchetype))
            : null;
      if (bossSprite) {
        const sh = portS * 0.96;
        const sw = (bossSprite.width / bossSprite.height) * sh;
        ctx.drawImage(bossSprite, portX + portS * 0.5 - sw * 0.5, portY + portS - sh, sw, sh);
      } else {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `${accent}33`;
        ctx.beginPath();
        ctx.arc(portX + portS * 0.5, portY + portS * 0.5, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '900 18px "Consolas", "Courier New", monospace';
        ctx.fillStyle = accent;
        ctx.fillText(
          line.speaker === 'omega' ? 'Ω' : line.speaker === 'hq' ? 'HQ' : 'BOSS',
          portX + portS * 0.5,
          portY + portS * 0.5 + 1,
        );
      }
    }
    ctx.restore();

    // Speaker name badge
    const tx = portX + portS + 16;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
    ctx.fillStyle = accent;
    ctx.fillText(line.speakerName, tx, by + 16);

    // Typewriter body text
    ctx.font = '14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f2faff';
    this.drawWrappedText(ctx, visibleText, tx, by + 38, bw - portS - 48, 20, 3);

    // Hints
    ctx.font = 'bold 9.5px "Consolas", "Courier New", monospace';
    if (dlg.skippable) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8db4cf';
      ctx.fillText('SKIP [ESC / -]', tx, by + bh - 18);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = `rgba(0, 240, 255, ${pulse})`;
    ctx.fillText(
      isLineDone ? `▼ NEXT [ENTER / A]  (${dlg.index + 1}/${dlg.lines.length})` : `(${dlg.index + 1}/${dlg.lines.length})`,
      bx + bw - 16,
      by + bh - 18,
    );
    ctx.restore();
  }

  private renderRadioComms(
    ctx: CanvasRenderingContext2D,
    radio: RadioCommsState,
    isSplit: boolean,
    _time: number,
  ): void {
    const fadeIn = Math.min(1, (radio.maxTimer - radio.timer) * 6);
    const fadeOut = Math.min(1, radio.timer * 3);
    const alpha = Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut)));
    if (alpha <= 0.01) return;

    const rw = 440;
    const rh = 44;
    const rx = (LOGICAL_W - rw) * 0.5;
    const ry = isSplit ? 12 : 56;
    const accent = radio.accentColor || '#00f0ff';

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(4, 12, 26, 0.82)';
    this.roundRect(ctx, rx, ry, rw, rh, 6);
    ctx.fill();

    ctx.fillStyle = accent;
    this.roundRect(ctx, rx, ry, 4, rh, 2);
    ctx.fill();
    ctx.strokeStyle = `${accent}99`;
    ctx.lineWidth = 1;
    this.roundRect(ctx, rx + 0.5, ry + 0.5, rw - 1, rh - 1, 6);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
    ctx.fillStyle = accent;
    ctx.fillText(`COMMS // ${radio.speakerName}`, rx + 12, ry + 6);

    ctx.font = '11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#eef8ff';
    this.drawWrappedText(ctx, radio.text, rx + 12, ry + 19, rw - 24, 13, 2);
    ctx.restore();
  }

  private renderEndingScreen(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    // Glowing dawn cyber skyline
    const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    sky.addColorStop(0, '#0c1836');
    sky.addColorStop(0.42, '#2d2858');
    sky.addColorStop(0.76, '#c86048');
    sky.addColorStop(1, '#ffd07a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Rising dawn sun halo
    const sun = ctx.createRadialGradient(LOGICAL_W * 0.5, 310, 12, LOGICAL_W * 0.5, 310, 260);
    sun.addColorStop(0, 'rgba(255, 248, 210, 0.9)');
    sun.addColorStop(0.35, 'rgba(255, 196, 98, 0.45)');
    sun.addColorStop(1, 'rgba(255, 140, 60, 0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(LOGICAL_W * 0.5, 310, 260, 0, Math.PI * 2);
    ctx.fill();

    // Silhouette skyline
    this.renderSkylineLayer(ctx, LOGICAL_W, LOGICAL_H, data.time * 8, FAR_SKYLINE, 410, '#10182b', '#2b2442', 0.4, data.time);

    // Celebratory hero silhouettes / sprites standing on horizon deck
    ctx.fillStyle = '#070e1c';
    ctx.fillRect(0, 344, LOGICAL_W, LOGICAL_H - 344);
    ctx.fillStyle = 'rgba(255, 210, 120, 0.55)';
    ctx.fillRect(0, 344, LOGICAL_W, 2);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#ffd860';
    ctx.fillText('OMEGA SOVEREIGN DEFEATED', LOGICAL_W * 0.5, 86);

    ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('MISSION COMPLETE', LOGICAL_W * 0.5, 128);

    // Stats card
    const cw = 440;
    const ch = 128;
    const cx = (LOGICAL_W - cw) * 0.5;
    const cy = 178;
    ctx.fillStyle = 'rgba(6, 12, 28, 0.84)';
    this.roundRect(ctx, cx, cy, cw, ch, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 216, 96, 0.78)';
    ctx.lineWidth = 1.6;
    this.roundRect(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 10);
    ctx.stroke();

    const eightCount = data.clearedStages.filter((id) => id !== 'intro' && id !== 'final').length;
    const clearSec = (data as { stageTime?: number }).stageTime ?? data.time;
    const mm = Math.floor(clearSec / 60);
    const ss = Math.floor(clearSec % 60).toString().padStart(2, '0');

    ctx.font = 'bold 13px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#10ffb0';
    ctx.fillText(`SECTORS CLEARED : ${eightCount}/8  +  OMEGA CITADEL`, LOGICAL_W * 0.5, cy + 32);
    ctx.fillStyle = '#00f0ff';
    ctx.fillText(`WEAPONS UNLOCKED: ${data.unlockedWeapons.length}/8`, LOGICAL_W * 0.5, cy + 62);
    ctx.fillStyle = '#ffe090';
    ctx.fillText(`FINAL CLEAR TIME: ${mm}:${ss}`, LOGICAL_W * 0.5, cy + 92);

    const pulse = 0.65 + 0.35 * Math.sin(data.time * 4.5);
    ctx.font = 'bold 13px "Consolas", "Courier New", monospace';
    ctx.fillStyle = `rgba(255, 255, 255, ${pulse})`;
    ctx.fillText('ENTER / A: STAGE SELECT', LOGICAL_W * 0.5, 386);
    ctx.restore();
  }

  private getSpeakerAccent(speaker: StorySpeaker, bossThemeColor?: string): string {
    switch (speaker) {
      case 'hq': return '#00f0ff';
      case 'ray': return '#38d8ff';
      case 'axel': return '#10ffb0';
      case 'iris': return '#ff66d8';
      case 'kai': return '#ff4d6d';
      case 'aegis': return '#ffb820';
      case 'luna': return '#b87aff';
      case 'boss': return bossThemeColor ?? '#ff4a6e';
      case 'omega': return '#ffd860';
      case 'narration':
      default:
        return '#8adfff';
    }
  }

  private drawWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    maxLines: number,
  ): void {
    const paragraphs = text.split('\n');
    let lineCount = 0;
    for (const para of paragraphs) {
      let cur = '';
      for (const ch of para) {
        const test = cur + ch;
        if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
          ctx.fillText(cur, x, y + lineCount * lineHeight);
          lineCount++;
          if (lineCount >= maxLines) return;
          cur = ch;
        } else {
          cur = test;
        }
      }
      if (cur.length > 0 && lineCount < maxLines) {
        ctx.fillText(cur, x, y + lineCount * lineHeight);
        lineCount++;
      }
      if (lineCount >= maxLines) return;
    }
  }

  private renderWeaponPickup(ctx: CanvasRenderingContext2D, pickup: WeaponPickupState, time: number): void {
    const spec = BOSS_WEAPONS[pickup.weaponId];
    const color = pickup.color || spec.color;
    const glowColor = spec.glowColor;
    const bob = pickup.state === 'idle' ? Math.sin(time * 4.5) * 5 : 0;
    const cx = pickup.x;
    const cy = pickup.y - 22 + bob;

    ctx.save();
    if (pickup.state === 'collected') {
      const p = Math.max(0, Math.min(1, pickup.collectTimer / 0.6));
      const r = 18 + p * 86;
      ctx.globalAlpha = 1 - p;
      const flash = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      flash.addColorStop(0, '#ffffff');
      flash.addColorStop(0.35, glowColor);
      flash.addColorStop(0.7, color);
      flash.addColorStop(1, 'rgba(255, 90, 42, 0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 * (1 - p);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Vertical beacon pillar so players spot it immediately
    const beam = ctx.createLinearGradient(cx, cy - 110, cx, pickup.y + 4);
    beam.addColorStop(0, 'rgba(255, 90, 42, 0)');
    beam.addColorStop(0.7, `${color}38`);
    beam.addColorStop(1, `${glowColor}88`);
    ctx.fillStyle = beam;
    ctx.fillRect(cx - 16, cy - 110, 32, pickup.y - cy + 114);

    // Ground glow disc
    ctx.fillStyle = `${color}55`;
    ctx.beginPath();
    ctx.ellipse(cx, pickup.y - 1, 20 + Math.sin(time * 6) * 3, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer pulsing halo
    const haloR = 26 + Math.sin(time * 7) * 4;
    const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, haloR);
    halo.addColorStop(0, '#ffffff');
    halo.addColorStop(0.35, glowColor);
    halo.addColorStop(0.65, `${color}88`);
    halo.addColorStop(1, 'rgba(255, 90, 42, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Rotating outer ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 2.4);
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 7, 0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(Math.PI * 0.65);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 6, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Faceted core diamond
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(11, 0);
    ctx.lineTo(0, 13);
    ctx.lineTo(-11, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fff5df';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Floating label
    ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(10, 6, 12, 0.8)';
    ctx.fillText(spec.shortName, cx + 1, cy - 19);
    ctx.fillStyle = glowColor;
    ctx.fillText(spec.shortName, cx, cy - 20);
    ctx.restore();
  }

  private renderWeaponBanner(ctx: CanvasRenderingContext2D, banner: WeaponBannerState, time: number): void {
    const spec = BOSS_WEAPONS[banner.weaponId];
    const ratio = banner.maxTimer > 0 ? Math.max(0, Math.min(1, banner.timer / banner.maxTimer)) : 1;
    const fadeIn = Math.min(1, (1 - ratio) * 8);
    const fadeOut = Math.min(1, ratio * 3.5);
    const alpha = Math.min(fadeIn, fadeOut);
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const by = 78;
    const bh = 48;
    const bg = ctx.createLinearGradient(0, by, LOGICAL_W, by);
    bg.addColorStop(0, 'rgba(20, 6, 4, 0)');
    bg.addColorStop(0.18, 'rgba(28, 10, 6, 0.92)');
    bg.addColorStop(0.82, 'rgba(28, 10, 6, 0.92)');
    bg.addColorStop(1, 'rgba(20, 6, 4, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, by, LOGICAL_W, bh);

    // Top & bottom glowing borders
    const pulse = 0.75 + 0.25 * Math.sin(time * 16);
    ctx.fillStyle = spec.color;
    ctx.globalAlpha = alpha * pulse;
    ctx.fillRect(100, by, LOGICAL_W - 200, 2);
    ctx.fillRect(100, by + bh - 2, LOGICAL_W - 200, 2);
    ctx.globalAlpha = alpha;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = spec.glowColor;
    ctx.fillText('◆  BOSS WEAPON CORE UNLOCKED  ◆', LOGICAL_W * 0.5, by + 14);

    ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(banner.text, LOGICAL_W * 0.5, by + 33);
    ctx.restore();
  }

  private renderWarpEffect(ctx: CanvasRenderingContext2D, ef: WarpEffect): void {
    const t = Math.max(0, Math.min(1, ef.life / ef.maxLife));
    const width = ef.kind === 'arrive' ? 46 * (0.45 + t * 0.55) : 40 * t;
    ctx.save();

    // Vertical glowing teleport beam column
    const beamH = 220;
    const grad = ctx.createLinearGradient(ef.x - width * 0.5, ef.y, ef.x + width * 0.5, ef.y);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.28, `${ef.accentColor}66`);
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(0.72, `${ef.accentColor}66`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = t * 0.9;
    ctx.fillStyle = grad;
    ctx.fillRect(ef.x - width * 0.5, ef.y - beamH, width, beamH + 8);

    // Outer soft cyan bloom
    const bloom = ctx.createRadialGradient(ef.x, ef.y - 34, 4, ef.x, ef.y - 34, 54 * (1 - t * 0.35));
    bloom.addColorStop(0, `${ef.accentColor}66`);
    bloom.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(ef.x, ef.y - 34, 54, 0, Math.PI * 2);
    ctx.fill();

    // Expanding concentric ground rings
    const ringProgress = 1 - t;
    ctx.strokeStyle = ef.accentColor;
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = t * 0.95;
    ctx.beginPath();
    ctx.ellipse(ef.x, ef.y - 2, 14 + ringProgress * 30, 4 + ringProgress * 7, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#e8fcff';
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = t * 0.7;
    ctx.beginPath();
    ctx.ellipse(ef.x, ef.y - 20 - ringProgress * 34, 12 + ringProgress * 18, 3.5 + ringProgress * 3, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Rising/falling energy diamond particles
    ctx.fillStyle = '#eaffff';
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + ringProgress * 4;
      const px = ef.x + Math.cos(angle) * (10 + ringProgress * 16);
      const py = ef.kind === 'arrive'
        ? ef.y - 8 - ringProgress * 68 - (i % 3) * 14
        : ef.y - 72 + ringProgress * 60 - (i % 3) * 10;
      const sz = 2.5 * t + 1;
      ctx.beginPath();
      ctx.moveTo(px, py - sz);
      ctx.lineTo(px + sz, py);
      ctx.lineTo(px, py + sz);
      ctx.lineTo(px - sz, py);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private renderPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, stage: StageLike, time: number): void {
    // Blink slightly during invulnerability frames
    if (p.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      this.drawHeroComposite(ctx, p, stage, time);
      ctx.restore();
      return;
    }
    this.drawHeroComposite(ctx, p, stage, time);
  }

  private drawHeroComposite(ctx: CanvasRenderingContext2D, p: PlayerState, stage: StageLike, time: number): void {
    // Grounded soft shadow on nearest platform below
    let shadowY: number | null = null;
    for (const plat of stage.platforms) {
      if (p.x >= plat.x - 10 && p.x <= plat.x + plat.w + 10 && plat.y >= p.y - 2) {
        if (shadowY === null || plat.y < shadowY) {
          shadowY = plat.y;
        }
      }
    }
    if (shadowY !== null && shadowY - p.y < 140) {
      const dist = Math.max(0, shadowY - p.y);
      const scale = 1 - dist / 160;
      ctx.save();
      ctx.fillStyle = `rgba(0, 6, 18, ${0.46 * scale})`;
      ctx.beginPath();
      ctx.ellipse(p.x, shadowY + 1, 16 * scale, 4.2 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dash afterimage trail
    if (p.pose === 'dash') {
      for (let i = 1; i <= 2; i++) {
        ctx.save();
        ctx.globalAlpha = 0.24 / i;
        ctx.translate(Math.round(p.x - p.facing * i * 11), Math.round(p.y));
        ctx.scale(p.facing, 1);
        this.drawHeroModel(ctx, p, time - i * 0.04, true);
        ctx.restore();
      }
    }

    // Main hero figure at exact ~58px visual height (y=0 at feet, y=-58 at top of head/hair)
    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y));

    // Aerial hover safety ring after warp
    if (p.hoverTimer > 0) {
      ctx.save();
      const pulse = 0.75 + 0.25 * Math.sin(time * 24);
      ctx.strokeStyle = p.accentColor;
      ctx.lineWidth = 2;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.ellipse(0, -1, 18, 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 3, 12, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Warp-strike energy aura
    if (p.warpStrikeTimer > 0) {
      const aura = ctx.createRadialGradient(0, -28, 4, 0, -28, 36);
      aura.addColorStop(0, `${p.accentColor}55`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -28, 36, 0, Math.PI * 2);
      ctx.fill();
    }

    // Takeoff jump boost ring VFX (0.24s, in world coordinates before player translate)
    const airPreview = this.airState.get(p.id);
    if (airPreview && !p.downed) {
      const jp = (time - airPreview.jumpT) / 0.24;
      if (jp >= 0 && jp < 1) {
        ctx.save();
        const alpha = 1 - jp;
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = p.accentColor;
        ctx.lineWidth = 2.6 * (1 - jp * 0.6);
        ctx.beginPath();
        ctx.ellipse(airPreview.jumpX - Math.round(p.x), airPreview.jumpY - Math.round(p.y) - 2, 10 + jp * 24, 3 + jp * 5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(airPreview.jumpX - Math.round(p.x), airPreview.jumpY - Math.round(p.y) - 2, 7 + jp * 16, 2 + jp * 3.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Upward wind streaks
        for (let i = -1; i <= 1; i++) {
          const sx = airPreview.jumpX - Math.round(p.x) + i * 10;
          const sy = airPreview.jumpY - Math.round(p.y);
          ctx.beginPath();
          ctx.moveTo(sx, sy - jp * 12);
          ctx.lineTo(sx, sy - 10 - jp * 24);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Charge VFX — back layer (converging inward energy streaks + pulsing aura + progress rings)
    this.renderChargeBack(ctx, p, time);

    ctx.scale(p.facing, 1);
    const air = this.computeAirPose(p, time);
    this.curAir = air;
    if (air.ghost && !p.downed) {
      for (let i = 1; i <= 2; i++) {
        ctx.save();
        ctx.globalAlpha = 0.18 / i;
        ctx.translate(-p.vx * p.facing * 0.012 * i, -p.vy * 0.012 * i);
        this.applyAirTransform(ctx, air, -i * 0.6);
        this.drawHeroSpriteOrFallback(ctx, p, time - i * 0.04, HERO_DRAW_HEIGHT, false);
        ctx.restore();
      }
    }
    this.applyAirTransform(ctx, air, 0);
    this.drawHeroSpriteOrFallback(ctx, p, time, HERO_DRAW_HEIGHT, false);
    this.curAir = null;
    ctx.restore();

    // Charge VFX — front layer (weapon muzzle orb, crackling lightning arcs, MAX badge, threshold flash)
    this.renderChargeFront(ctx, p, time);

    // Clean floating player tag above head (unflipped)
    ctx.save();
    const tagY = p.y - HERO_DRAW_HEIGHT - 12;
    ctx.font = 'bold 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${p.id + 1}P`;
    const pillW = 24;
    const pillH = 13;
    ctx.fillStyle = 'rgba(5, 12, 28, 0.78)';
    this.roundRect(ctx, p.x - pillW * 0.5, tagY - pillH * 0.5, pillW, pillH, 4);
    ctx.fill();
    ctx.fillStyle = p.downed ? '#ff4060' : p.accentColor;
    ctx.fillRect(p.x - pillW * 0.5 + 3, tagY + pillH * 0.5 - 2, pillW - 6, 1.5);
    ctx.fillStyle = '#f2fbff';
    ctx.fillText(label, p.x, tagY);
    ctx.restore();

    // Downed SOS circle with 15s countdown & 1.5s radial revive progress ring
    if (p.downed) {
      this.renderDownedSos(ctx, p, time);
    }
  }

  private getChargePalette(p: PlayerState): { core: string; mid: string; outer: string } {
    if (p.equippedWeapon === 'titan_arsenal') {
      return { core: '#fff5cc', mid: '#ffb840', outer: '#ff5a2a' };
    }
    return { core: '#ffffff', mid: '#ffe470', outer: p.accentColor };
  }

  private renderChargeBack(ctx: CanvasRenderingContext2D, p: PlayerState, time: number): void {
    const ct = p.chargeTime;
    const stage: 0 | 1 | 2 = ct >= 1.1 ? 2 : ct >= 0.5 ? 1 : 0;

    // Update threshold flash state (idempotent across viewports)
    let cs = this.chargeState.get(p.id);
    if (!cs) {
      cs = { lastStage: stage, flashT: -10, flashStage: 1 };
      this.chargeState.set(p.id, cs);
    }
    if (stage > cs.lastStage) {
      cs.flashT = time;
      cs.flashStage = stage as 1 | 2;
    }
    cs.lastStage = stage;

    if (ct <= 0.1 || p.downed) return;

    const pal = this.getChargePalette(p);
    const ratio = Math.min(1, ct / 1.1);
    const cy = -28;

    ctx.save();

    // 1. Multi-layer pulsing aura disc behind hero
    const pulse = 0.85 + 0.15 * Math.sin(time * (stage === 2 ? 36 : stage === 1 ? 22 : 12));
    const auraR = (26 + ratio * 22 + stage * 5) * pulse;
    const cg = ctx.createRadialGradient(0, cy, 4, 0, cy, auraR);
    if (stage === 2) {
      cg.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
      cg.addColorStop(0.32, `${pal.mid}aa`);
      cg.addColorStop(0.68, `${pal.outer}66`);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
    } else if (stage === 1) {
      cg.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      cg.addColorStop(0.45, `${pal.outer}88`);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      cg.addColorStop(0, `${pal.outer}55`);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, cy, auraR, 0, Math.PI * 2);
    ctx.fill();

    // 2. Converging inward energy streaks rushing toward player core (Mega Man X style)
    const count = stage === 2 ? 16 : stage === 1 ? 12 : 8;
    const speed = stage === 2 ? 3.8 : stage === 1 ? 2.6 : 1.7;
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const seed = i * 2.39996 + p.id * 1.3;
      const cycle = ((time * speed + (i / count)) % 1);
      const rOuter = 48 - cycle * 36;
      const rInner = Math.max(8, rOuter - (stage === 2 ? 14 : 10));
      const ang = seed + Math.sin(time * 2 + i) * 0.12;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      ctx.globalAlpha = Math.sin(cycle * Math.PI) * (stage === 2 ? 0.95 : 0.78);
      ctx.strokeStyle = i % 3 === 0 ? pal.core : stage === 2 && i % 2 === 0 ? pal.mid : pal.outer;
      ctx.lineWidth = stage === 2 ? 2.6 : 2.0;
      ctx.beginPath();
      ctx.moveTo(cos * rOuter, cy + sin * rOuter);
      ctx.lineTo(cos * rInner, cy + sin * rInner);
      ctx.stroke();
    }

    // 3. Dual counter-rotating energy rings (or filling arc before Lv1)
    ctx.globalAlpha = stage >= 1 ? 0.9 : 0.75;
    if (stage === 0) {
      const p1 = Math.min(1, ct / 0.5);
      ctx.strokeStyle = `${pal.outer}44`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, cy, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = pal.outer;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, cy, 26, -Math.PI * 0.5, -Math.PI * 0.5 + p1 * Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = stage === 2 ? pal.mid : pal.outer;
      ctx.lineWidth = stage === 2 ? 2.8 : 2.2;
      ctx.setLineDash(stage === 2 ? [10, 6] : [8, 8]);
      ctx.beginPath();
      ctx.arc(0, cy, 28 + pulse * 3, time * 7, time * 7 + Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = pal.core;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.arc(0, cy, 34, -time * 5.5, -time * 5.5 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  private renderChargeFront(ctx: CanvasRenderingContext2D, p: PlayerState, time: number): void {
    const cs = this.chargeState.get(p.id);
    const wx = Math.round(p.x);
    const wy = Math.round(p.y);
    const cy = wy - 28;
    const pal = this.getChargePalette(p);

    // 1. Threshold flash shockwave ring (crossing Lv1 0.5s or Lv2 MAX 1.1s)
    if (cs && !p.downed) {
      const fp = (time - cs.flashT) / 0.28;
      if (fp >= 0 && fp < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - fp;
        ctx.strokeStyle = cs.flashStage === 2 ? pal.mid : pal.outer;
        ctx.lineWidth = (cs.flashStage === 2 ? 5 : 3.5) * (1 - fp * 0.65);
        ctx.beginPath();
        ctx.arc(wx, cy, 14 + fp * (cs.flashStage === 2 ? 52 : 38), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    const ct = p.chargeTime;
    if (ct <= 0.1 || p.downed) return;
    const stage: 0 | 1 | 2 = ct >= 1.1 ? 2 : ct >= 0.5 ? 1 : 0;

    ctx.save();

    // 2. Weapon-tip energy orb / blazing 4-point star flare
    const orbX = wx + p.facing * 20;
    const orbY = wy - 28;
    const orbPulse = 0.8 + 0.35 * Math.sin(time * (stage === 2 ? 42 : 24));
    const orbR = (stage === 2 ? 12 : stage === 1 ? 8 : 4.5) * orbPulse;
    const og = ctx.createRadialGradient(orbX, orbY, 1, orbX, orbY, orbR * 1.9);
    og.addColorStop(0, '#ffffff');
    og.addColorStop(0.35, stage === 2 ? pal.mid : pal.outer);
    og.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = og;
    ctx.beginPath();
    ctx.arc(orbX, orbY, orbR * 1.9, 0, Math.PI * 2);
    ctx.fill();

    if (stage >= 1) {
      // Crisp 4-point star flare on weapon muzzle
      const starR = (stage === 2 ? 18 : 11) * orbPulse;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(orbX, orbY - starR);
      ctx.lineTo(orbX + 2.4, orbY - 2.4);
      ctx.lineTo(orbX + starR, orbY);
      ctx.lineTo(orbX + 2.4, orbY + 2.4);
      ctx.lineTo(orbX, orbY + starR);
      ctx.lineTo(orbX - 2.4, orbY + 2.4);
      ctx.lineTo(orbX - starR, orbY);
      ctx.lineTo(orbX - 2.4, orbY - 2.4);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Jagged crackling lightning arcs around hero at Lv2 MAX (and subtle at Lv1)
    if (stage >= 1) {
      const arcCount = stage === 2 ? 6 : 2;
      const tick = Math.floor(time * 24);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < arcCount; i++) {
        const baseA = ((tick * 1.7 + i * (Math.PI * 2) / arcCount) % (Math.PI * 2));
        const r1 = 16 + ((tick + i * 7) % 6);
        const r2 = 30 + ((tick + i * 13) % 10);
        const mx = wx + Math.cos(baseA + 0.25) * ((r1 + r2) * 0.52);
        const my = cy + Math.sin(baseA + 0.25) * ((r1 + r2) * 0.52);
        const x1 = wx + Math.cos(baseA) * r1;
        const y1 = cy + Math.sin(baseA) * r1;
        const x2 = wx + Math.cos(baseA + 0.45) * r2;
        const y2 = cy + Math.sin(baseA + 0.45) * r2;
        ctx.strokeStyle = i % 2 === 0 ? '#ffffff' : stage === 2 ? pal.mid : pal.outer;
        ctx.lineWidth = stage === 2 ? 2.1 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(mx + ((i % 2 === 0 ? 1 : -1) * 4), my - 3);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    // 4. Crisp glowing MAX / LV1 label near hero feet/side
    if (stage >= 1) {
      const blink = stage === 2 ? Math.sin(time * 28) > -0.4 : true;
      if (blink) {
        const badgeText = stage === 2 ? 'MAX!' : 'LV1';
        const by = wy + 12;
        ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(5, 12, 28, 0.85)';
        this.roundRect(ctx, wx - 16, by - 6, 32, 12, 4);
        ctx.fill();
        ctx.fillStyle = stage === 2 ? pal.mid : pal.outer;
        ctx.fillText(badgeText, wx, by + 0.5);
      }
    }

    ctx.restore();
  }

  private renderGameOverOverlay(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    const pulse = 0.72 + 0.28 * Math.sin(data.time * 5.2);
    ctx.save();

    // Dark crimson backdrop
    ctx.fillStyle = 'rgba(14, 4, 10, 0.84)';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Subtle crimson scanlines
    ctx.fillStyle = 'rgba(255, 40, 80, 0.04)';
    for (let y = 0; y < LOGICAL_H; y += 4) {
      ctx.fillRect(0, y, LOGICAL_W, 1);
    }

    // Center panel
    const px = 150;
    const py = 86;
    const pw = 500;
    const ph = 286;
    const panelG = ctx.createLinearGradient(px, py, px, py + ph);
    panelG.addColorStop(0, 'rgba(34, 8, 18, 0.96)');
    panelG.addColorStop(1, 'rgba(14, 6, 14, 0.98)');
    ctx.fillStyle = panelG;
    this.roundRect(ctx, px, py, pw, ph, 12);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 64, 96, ${pulse})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Title
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ff4a6e';
    ctx.fillText('MISSION FAILED', LOGICAL_W * 0.5, 142);

    ctx.font = 'bold 16px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
    ctx.fillStyle = '#ffd0d9';
    ctx.fillText('部隊全滅 — 通信途絶', LOGICAL_W * 0.5, 182);

    ctx.font = '12px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#ff9cb0';
    ctx.fillText(data.stageTitle, LOGICAL_W * 0.5, 208);

    // Squad status badges
    const count = data.players.length;
    const gap = 12;
    const badgeW = 94;
    const totalW = count * badgeW + (count - 1) * gap;
    const bx0 = (LOGICAL_W - totalW) * 0.5;
    for (let i = 0; i < count; i++) {
      const p = data.players[i];
      const bx = bx0 + i * (badgeW + gap);
      ctx.fillStyle = 'rgba(20, 6, 12, 0.92)';
      this.roundRect(ctx, bx, 232, badgeW, 38, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 64, 96, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = 'bold 11px "Consolas", "Courier New", monospace';
      ctx.fillStyle = p.accentColor;
      ctx.fillText(`${i + 1}P ${p.heroId.toUpperCase()}`, bx + badgeW * 0.5, 245);
      ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
      ctx.fillStyle = '#ff5577';
      ctx.fillText(p.downedTimer <= 0 ? 'K.O.' : 'DOWN', bx + badgeW * 0.5, 260);
    }

    // Buttons (exact rects matching GameEngine.handleCanvasClick)
    // RETRY STAGE: x=205, y=295, w=185, h=42
    const retryG = ctx.createLinearGradient(205, 295, 390, 337);
    retryG.addColorStop(0, '#00a8cc');
    retryG.addColorStop(1, '#00f0ff');
    ctx.fillStyle = retryG;
    this.roundRect(ctx, 205, 295, 185, 42, 7);
    ctx.fill();
    ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#041220';
    ctx.fillText('RETRY STAGE', 297.5, 316);

    // STAGE SELECT: x=410, y=295, w=185, h=42
    ctx.fillStyle = 'rgba(28, 16, 28, 0.95)';
    this.roundRect(ctx, 410, 295, 185, 42, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 140, 160, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffe2e8';
    ctx.fillText('STAGE SELECT', 502.5, 316);

    // Control hints
    ctx.font = '10px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#9ac8e0';
    ctx.fillText('[ENTER / R / A] リトライ', 297.5, 353);
    ctx.fillStyle = '#e0a8b8';
    ctx.fillText('[ESC / B / -] ステージ選択', 502.5, 353);

    ctx.restore();
  }

  private renderDownedSos(ctx: CanvasRenderingContext2D, p: PlayerState, time: number): void {
    ctx.save();
    const cx = p.x;
    const cy = p.y - 26;
    const isKo = p.downedTimer <= 0;
    const pulse = isKo ? 0.55 : 0.7 + 0.3 * Math.sin(time * 8);

    // Outer crimson SOS ring
    ctx.strokeStyle = isKo ? `rgba(170, 36, 56, ${pulse})` : `rgba(255, 56, 96, ${pulse})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 32 + (isKo ? 0 : Math.sin(time * 6) * 3), 0, Math.PI * 2);
    ctx.stroke();

    // Subtle red glow disc
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
    g.addColorStop(0, isKo ? 'rgba(150, 20, 40, 0.25)' : 'rgba(255, 40, 80, 0.25)');
    g.addColorStop(1, 'rgba(255, 40, 80, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();

    // Radial revive progress ring (1.5s to revive; disabled when K.O.)
    if (!isKo && p.reviveProgress > 0) {
      const ratio = Math.max(0, Math.min(1, p.reviveProgress / 1.5));
      ctx.strokeStyle = '#10ffb0';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 26, -Math.PI * 0.5, -Math.PI * 0.5 + ratio * Math.PI * 2);
      ctx.stroke();
    }

    // SOS + countdown readout (or K.O.)
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isKo ? '#cc556b' : '#ff6b8b';
    ctx.fillText(isKo ? 'K.O.' : `SOS ${Math.max(0, Math.ceil(p.downedTimer))}s`, cx, cy - 42);
    ctx.font = 'bold 8px "Consolas", "Courier New", monospace';
    ctx.fillStyle = isKo ? '#aa6675' : '#b6ffe4';
    ctx.fillText(isKo ? 'UNREVIVABLE' : p.reviveProgress > 0 ? 'REVIVING...' : 'REVIVE: NEAR', cx, cy + 36);
    ctx.restore();
  }

  /**
   * 3D-shaded PBR-style procedural hero model (~58px visual height).
   * Origin is at feet center (0, 0). Head/hair crown reaches ~ -58.
   * ZERO 2D black ink outlines: depth comes from sculpted gradients, specular highlights,
   * and bright cyan/slot-accent rim lighting.
   */
  private drawHeroModel(ctx: CanvasRenderingContext2D, p: PlayerState, time: number, silhouetteOnly: boolean): void {
    const t = p.animTime;
    const accent = p.accentColor;

    // Pose kinematics
    let bob = 0;
    let lean = 0;
    let legSwing = 0;
    let armLift = 0;
    let coatFlow = Math.sin(time * 5.2 + p.id) * 2.5;

    switch (p.pose) {
      case 'idle':
        bob = Math.sin(time * 3.6 + p.id) * 1.1;
        lean = 0.04;
        break;
      case 'run':
        bob = -Math.abs(Math.sin(t * 14)) * 3.0;
        lean = 0.22;
        legSwing = Math.sin(t * 14) * 9.5;
        coatFlow = 7 + Math.sin(t * 14) * 3;
        break;
      case 'jump':
        bob = -2;
        lean = 0.14;
        legSwing = 5.5;
        armLift = -4;
        coatFlow = 8;
        break;
      case 'fall':
        bob = 0;
        lean = -0.06;
        legSwing = -3.5;
        armLift = -2;
        coatFlow = -6;
        break;
      case 'dash':
        bob = 2;
        lean = 0.44;
        legSwing = 10;
        coatFlow = 15;
        break;
      case 'attack':
        bob = 0;
        lean = 0.18;
        legSwing = 4;
        armLift = -1;
        coatFlow = 6;
        break;
      case 'down':
        bob = 14;
        lean = -0.35;
        coatFlow = 2;
        break;
    }

    ctx.translate(0, bob);
    ctx.rotate(lean);

    // Airborne pose overrides (procedural limbs/coat)
    const air = this.curAir;
    if (air && air.active) {
      legSwing = air.legSwing;
      coatFlow = air.coatFlow;
      armLift = air.armLift;
    }

    if (silhouetteOnly) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.ellipse(0, -28, 12, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (p.heroId === 'ray') {
      this.drawRay(ctx, accent, legSwing, armLift, coatFlow, p.pose === 'attack');
    } else if (p.heroId === 'axel') {
      this.drawAxel(ctx, accent, legSwing, armLift, coatFlow, p.pose === 'attack');
    } else if (p.heroId === 'kai') {
      this.drawKai(ctx, accent, legSwing, armLift, coatFlow, p.pose === 'attack', time);
    } else if (p.heroId === 'aegis') {
      this.drawAegis(ctx, accent, legSwing, armLift, coatFlow, p.pose === 'attack', time);
    } else if (p.heroId === 'luna') {
      this.drawLuna(ctx, accent, legSwing, armLift, coatFlow, p.pose === 'attack', time);
    } else {
      this.drawIris(ctx, accent, legSwing, armLift, coatFlow, p.pose === 'attack');
    }
  }

  private drawChibiAnimeHead3D(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    skinLight: string,
    skinShade: string,
    eyeTop: string,
    eyeBot: string,
    browColor: string,
    blushAlpha = 0.22,
  ): void {
    // Soft neck shadow beneath chin
    ctx.fillStyle = skinShade;
    ctx.fillRect(cx - 2.4, cy + 6.5, 4.8, 3.2);

    // Sculpted 3D rounded chibi face with jaw taper
    const faceGrad = ctx.createRadialGradient(cx + 3.2, cy - 2.5, 1.4, cx, cy, 11.5);
    faceGrad.addColorStop(0, skinLight);
    faceGrad.addColorStop(0.68, skinShade);
    faceGrad.addColorStop(1, '#c79784');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 8.2, cy - 1.5);
    ctx.quadraticCurveTo(cx - 8.6, cy - 9.2, cx, cy - 9.0);
    ctx.quadraticCurveTo(cx + 8.6, cy - 8.8, cx + 8.4, cy - 0.8);
    ctx.quadraticCurveTo(cx + 8.0, cy + 6.2, cx + 1.4, cy + 8.2);
    ctx.quadraticCurveTo(cx - 6.8, cy + 7.4, cx - 8.2, cy - 1.5);
    ctx.closePath();
    ctx.fill();

    // Soft cheek blush
    if (blushAlpha > 0) {
      const bg = ctx.createRadialGradient(cx + 0.6, cy + 2.8, 0.5, cx + 0.6, cy + 2.8, 3.2);
      bg.addColorStop(0, `rgba(255, 125, 150, ${blushAlpha})`);
      bg.addColorStop(1, 'rgba(255, 125, 150, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx + 0.6, cy + 2.8, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small sculpted eye socket / sclera
    ctx.fillStyle = '#fff9f5';
    ctx.beginPath();
    ctx.ellipse(cx + 3.8, cy + 0.2, 3.3, 3.2, -0.05, 0, Math.PI * 2);
    ctx.fill();

    // Rich multi-stop anime iris gradient
    const irisG = ctx.createLinearGradient(cx + 2, cy - 2.6, cx + 5.6, cy + 3.2);
    irisG.addColorStop(0, eyeTop);
    irisG.addColorStop(0.65, eyeBot);
    irisG.addColorStop(1, '#ffffff');
    ctx.fillStyle = irisG;
    ctx.beginPath();
    ctx.ellipse(cx + 4.2, cy + 0.3, 2.35, 2.65, -0.04, 0, Math.PI * 2);
    ctx.fill();

    // Deep pupil
    ctx.fillStyle = '#0c1020';
    ctx.beginPath();
    ctx.ellipse(cx + 4.3, cy + 0.35, 1.05, 1.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp upper eyelash curve
    ctx.fillStyle = '#141322';
    ctx.beginPath();
    ctx.moveTo(cx + 0.2, cy - 2.0);
    ctx.quadraticCurveTo(cx + 3.9, cy - 3.9, cx + 7.2, cy - 1.9);
    ctx.lineTo(cx + 6.9, cy - 1.1);
    ctx.quadraticCurveTo(cx + 3.9, cy - 2.6, cx + 0.7, cy - 1.2);
    ctx.closePath();
    ctx.fill();

    // Dual glossy specular highlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + 5.2, cy - 1.0, 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 3.1, cy + 1.5, 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Expressive eyebrow
    ctx.strokeStyle = browColor;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + 0.8, cy - 4.3);
    ctx.quadraticCurveTo(cx + 3.8, cy - 5.1, cx + 6.9, cy - 4.0);
    ctx.stroke();
  }

  private drawKai(
    ctx: CanvasRenderingContext2D,
    accent: string,
    legSwing: number,
    armLift: number,
    coatFlow: number,
    attacking: boolean,
    time: number,
  ): void {
    // 1. Long dual-tail flowing crimson-neon cyber ninja scarf (behind body)
    const wave = Math.sin(time * 9.5) * 3.2;
    const wave2 = Math.cos(time * 8.2) * 2.6;
    const scarfBack = ctx.createLinearGradient(-32 - coatFlow, -30, 0, -34);
    scarfBack.addColorStop(0, accent);
    scarfBack.addColorStop(0.35, '#ff2d58');
    scarfBack.addColorStop(0.8, '#8a102c');
    scarfBack.addColorStop(1, '#2d0816');
    ctx.fillStyle = scarfBack;
    ctx.beginPath();
    ctx.moveTo(-3, -36);
    ctx.quadraticCurveTo(-18 - coatFlow * 0.55, -40 + wave, -32 - coatFlow, -28 + wave2);
    ctx.lineTo(-27 - coatFlow * 0.9, -22 + wave2);
    ctx.quadraticCurveTo(-14 - coatFlow * 0.4, -30 + wave * 0.5, -2, -31);
    ctx.closePath();
    ctx.fill();
    // Secondary upper scarf tail
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(-4, -37);
    ctx.quadraticCurveTo(-16 - coatFlow * 0.45, -47 - wave * 0.6, -26 - coatFlow * 0.8, -40 + wave * 0.8);
    ctx.lineTo(-24 - coatFlow * 0.75, -36 + wave * 0.8);
    ctx.quadraticCurveTo(-13 - coatFlow * 0.3, -41, -3, -33);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // 2. Back leg with metallic knee guard
    this.drawLegBoot(ctx, -3.5, -18, -5.5 - legSwing * 0.85, 0, '#161324', '#38223d', '#ff4d6d');

    // 3. Sculpted obsidian & crimson stealth armor torso
    const torsoGrad = ctx.createLinearGradient(-9, -39, 10, -18);
    torsoGrad.addColorStop(0, '#120f1e');
    torsoGrad.addColorStop(0.42, '#2d1930');
    torsoGrad.addColorStop(0.76, '#b81d40');
    torsoGrad.addColorStop(1, '#ff4d6d');
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(-8.5, -36.5);
    ctx.lineTo(8.5, -36.5);
    ctx.lineTo(6.8, -17.5);
    ctx.lineTo(-6.8, -17.5);
    ctx.closePath();
    ctx.fill();

    // Sculpted chest plate bevel highlight
    const chestG = ctx.createLinearGradient(-3, -35, 7, -25);
    chestG.addColorStop(0, '#ff859d');
    chestG.addColorStop(0.4, '#6e1934');
    chestG.addColorStop(1, '#1d1426');
    ctx.fillStyle = chestG;
    ctx.beginPath();
    ctx.moveTo(-3, -35);
    ctx.lineTo(7, -34);
    ctx.lineTo(5, -24);
    ctx.lineTo(-2, -26);
    ctx.closePath();
    ctx.fill();

    // Diagonal glowing harness belt & ninja buckle
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -34);
    ctx.lineTo(6, -21);
    ctx.stroke();
    ctx.fillStyle = '#1c1628';
    ctx.fillRect(-7, -21.5, 14, 4);
    ctx.fillStyle = accent;
    ctx.fillRect(-2.5, -20.8, 5, 2.6);

    // Scarf collar wrap around neck
    const collarG = ctx.createLinearGradient(-8, -40, 8, -34);
    collarG.addColorStop(0, '#5a0e24');
    collarG.addColorStop(0.5, '#ff335a');
    collarG.addColorStop(1, accent);
    ctx.fillStyle = collarG;
    this.roundRect(ctx, -8.5, -39.5, 17, 6, 2.8);
    ctx.fill();

    // 4. Front leg
    this.drawLegBoot(ctx, 3, -18, 4.5 + legSwing, 0, '#221a33', '#52223c', accent);
    // Knee armor highlight
    ctx.fillStyle = '#ff6b86';
    ctx.beginPath();
    ctx.ellipse(3.8 + legSwing * 0.45, -10.5, 2.8, 2.1, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // 5. High-detail 3-head chibi head + lower stealth mask + sharp eyes
    this.drawChibiAnimeHead3D(ctx, 0.8, -45.5, '#fce6d8', '#dfb6a2', '#ff2d55', '#ff9db0', '#1e1628', 0);
    // Lower cyber ninja mask with cyan rim line
    const maskG = ctx.createLinearGradient(-6, -42, 8, -36);
    maskG.addColorStop(0, '#120f1e');
    maskG.addColorStop(0.6, '#2b2238');
    maskG.addColorStop(1, '#4c3050');
    ctx.fillStyle = maskG;
    ctx.beginPath();
    ctx.moveTo(-6.8, -42.5);
    ctx.quadraticCurveTo(2, -44.2, 8.6, -41.5);
    ctx.quadraticCurveTo(7.4, -36.8, 1.2, -36.8);
    ctx.quadraticCurveTo(-5.8, -37.2, -6.8, -42.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `${accent}aa`;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-4, -40.2);
    ctx.lineTo(6.2, -39.6);
    ctx.stroke();

    // Layered spiky dark obsidian 3D hair with glossy specular arc
    const hairGrad = ctx.createLinearGradient(-13, -61, 12, -42);
    hairGrad.addColorStop(0, '#0a0812');
    hairGrad.addColorStop(0.45, '#241830');
    hairGrad.addColorStop(0.82, '#5a2444');
    hairGrad.addColorStop(1, '#ff4d6d');
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(-9, -42);
    ctx.lineTo(-15.5, -49);
    ctx.lineTo(-9, -51);
    ctx.lineTo(-12.5, -59);
    ctx.lineTo(-3.5, -54.5);
    ctx.lineTo(2, -61.5);
    ctx.lineTo(5.8, -54);
    ctx.lineTo(12.5, -52);
    ctx.lineTo(7.5, -47);
    ctx.lineTo(10, -44);
    ctx.lineTo(4.5, -46.5);
    ctx.lineTo(-2, -45.5);
    ctx.closePath();
    ctx.fill();
    // Hair gloss ribbon
    ctx.fillStyle = 'rgba(255, 160, 190, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0.5, -53.8, 5.8, 1.9, -0.22, 0, Math.PI * 2);
    ctx.fill();

    // Crimson headband crest
    ctx.fillStyle = '#ff335a';
    ctx.fillRect(-7.2, -49.6, 15.2, 2.2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(2.2, -49.3, 4.4, 1.5);

    // 6. Dual sculpted glowing energy cyber-kunai blades
    const drawKunai = (ox: number, oy: number, ang: number, main: boolean): void => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(ang);
      // Forearm bracer
      ctx.fillStyle = '#21182c';
      this.roundRect(ctx, -9, -2.8, 9.5, 5.6, 2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(-6, -0.8, 5, 1.5);
      // Blade glow bloom
      const kg = ctx.createRadialGradient(13, 0, 1, 13, 0, main ? 12 : 9);
      kg.addColorStop(0, attacking ? 'rgba(255,255,255,0.85)' : 'rgba(255,77,109,0.65)');
      kg.addColorStop(1, 'rgba(255,77,109,0)');
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(13, 0, main ? 12 : 9, 0, Math.PI * 2);
      ctx.fill();
      // Hilt & ring
      ctx.fillStyle = '#1f182a';
      ctx.fillRect(-1, -1.8, 6.5, 3.6);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-2.5, 0, 2.6, 0, Math.PI * 2);
      ctx.stroke();
      // Diamond energy blade
      const bg = ctx.createLinearGradient(5, -3.5, 22, 0);
      bg.addColorStop(0, '#ff335a');
      bg.addColorStop(0.55, '#ffd0dc');
      bg.addColorStop(1, '#ffffff');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(5.5, -3.8);
      ctx.lineTo(4.0, 0);
      ctx.lineTo(5.5, 3.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawKunai(0, -28 + armLift * 0.5, attacking ? 0.14 : -0.42, false);
    drawKunai(5, -33 + armLift, attacking ? 0.02 : -0.14, true);
  }

  private drawAegis(
    ctx: CanvasRenderingContext2D,
    accent: string,
    legSwing: number,
    armLift: number,
    coatFlow: number,
    attacking: boolean,
    time: number,
  ): void {
    // 1. Regal white-and-gold paladin half-cape with glowing border
    const capeGrad = ctx.createLinearGradient(-20, -40, -2, -6);
    capeGrad.addColorStop(0, '#ffffff');
    capeGrad.addColorStop(0.45, '#c8d6ec');
    capeGrad.addColorStop(0.85, '#ffb820');
    capeGrad.addColorStop(1, '#d97a00');
    ctx.fillStyle = capeGrad;
    ctx.beginPath();
    ctx.moveTo(-6, -38);
    ctx.quadraticCurveTo(-18 - coatFlow * 0.45, -24, -22 - coatFlow * 0.7, -9);
    ctx.lineTo(-8 - coatFlow * 0.35, -7);
    ctx.lineTo(-1, -30);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(-19 - coatFlow * 0.55, -10.5, 11, 1.8);

    // 2. Heavy sculpted armored paladin legs
    this.drawLegBoot(ctx, -4.5, -18, -5.5 - legSwing * 0.72, 0, '#dce4f0', '#b88a28', accent);

    // 3. Bulky beveled gold-and-white plate torso
    const armorGrad = ctx.createLinearGradient(-11, -40, 12, -16);
    armorGrad.addColorStop(0, '#ffffff');
    armorGrad.addColorStop(0.38, '#eef4fc');
    armorGrad.addColorStop(0.7, '#ffc636');
    armorGrad.addColorStop(1, '#8c5508');
    ctx.fillStyle = armorGrad;
    this.roundRect(ctx, -11, -38.5, 22, 21.5, 4.5);
    ctx.fill();

    // Sculpted waist plate & glowing core belt
    ctx.fillStyle = '#25324a';
    ctx.fillRect(-10, -21, 20, 3.8);
    ctx.fillStyle = '#ffd659';
    this.roundRect(ctx, -3.5, -21.8, 7, 5.2, 1.5);
    ctx.fill();

    // Glowing paladin chest diamond emblem
    ctx.fillStyle = '#1b2640';
    ctx.beginPath();
    ctx.moveTo(2.5, -34.5);
    ctx.lineTo(7.5, -29);
    ctx.lineTo(2.5, -23.5);
    ctx.lineTo(-2.5, -29);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(2.5, -32.8);
    ctx.lineTo(5.6, -29);
    ctx.lineTo(2.5, -25.2);
    ctx.lineTo(-0.6, -29);
    ctx.closePath();
    ctx.fill();

    // Oversized gleaming golden pauldron (3D specular sphere)
    const paulG = ctx.createRadialGradient(-5.5, -36.5, 1.2, -5, -34, 9.5);
    paulG.addColorStop(0, '#fffce0');
    paulG.addColorStop(0.45, '#ffd04d');
    paulG.addColorStop(0.85, '#b8760e');
    paulG.addColorStop(1, '#6e4206');
    ctx.fillStyle = paulG;
    ctx.beginPath();
    ctx.ellipse(-5.5, -34.2, 8.2, 6.2, -0.22, 0, Math.PI * 2);
    ctx.fill();

    // 4. Front armored leg + golden knee plate
    this.drawLegBoot(ctx, 4, -18, 4.5 + legSwing * 0.78, 0, '#f4f8ff', '#e0a82e', accent);
    ctx.fillStyle = '#ffd24d';
    ctx.beginPath();
    ctx.ellipse(4.4 + legSwing * 0.4, -10.5, 3.3, 2.5, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // 5. High-detail 3-head chibi head + horned white-and-gold cyber helm
    this.drawChibiAnimeHead3D(ctx, 0.8, -45.5, '#fff0e4', '#e0bfa8', '#d98a00', '#ffe470', '#8c5a18', 0.1);
    const helmGrad = ctx.createLinearGradient(-12, -61, 12, -43);
    helmGrad.addColorStop(0, '#ffffff');
    helmGrad.addColorStop(0.48, '#dce6f5');
    helmGrad.addColorStop(0.82, '#ffbe28');
    helmGrad.addColorStop(1, '#a06408');
    ctx.fillStyle = helmGrad;
    ctx.beginPath();
    ctx.arc(0, -47.2, 10.8, Math.PI * 0.92, Math.PI * 2.1);
    ctx.lineTo(10.8, -45.2);
    ctx.lineTo(5.6, -49.6);
    ctx.lineTo(-1, -47.6);
    ctx.lineTo(-9.8, -44.8);
    ctx.closePath();
    ctx.fill();
    // Helm visor rim accent
    ctx.fillStyle = accent;
    ctx.fillRect(0.5, -49.6, 8.8, 1.5);
    // Specular highlight arc on dome
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.ellipse(-2.2, -53.2, 4.6, 1.8, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // Twin golden wing-horns
    const hornG = ctx.createLinearGradient(-10, -64, 10, -52);
    hornG.addColorStop(0, '#fff4b8');
    hornG.addColorStop(0.6, '#ffbd28');
    hornG.addColorStop(1, '#b8760e');
    ctx.fillStyle = hornG;
    ctx.beginPath();
    ctx.moveTo(2.2, -55);
    ctx.lineTo(10.2, -63.5);
    ctx.lineTo(6.8, -52.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2.2, -55);
    ctx.lineTo(-10.2, -62.5);
    ctx.lineTo(-6.8, -51.5);
    ctx.closePath();
    ctx.fill();

    // 6. Radiant floating energy kite shield aura
    ctx.save();
    ctx.translate(10.5, -29 + Math.sin(time * 5) * 1.4);
    const shG = ctx.createLinearGradient(-7, -11, 8, 12);
    shG.addColorStop(0, `${accent}55`);
    shG.addColorStop(0.5, 'rgba(255, 232, 140, 0.25)');
    shG.addColorStop(1, `${accent}44`);
    ctx.fillStyle = shG;
    ctx.strokeStyle = '#ffe278';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(0, -11.5);
    ctx.lineTo(7.8, -6.5);
    ctx.lineTo(5.8, 6.2);
    ctx.lineTo(0, 12.8);
    ctx.lineTo(-5.8, 6.2);
    ctx.lineTo(-7.8, -6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Shield cross emblem
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillRect(-1, -7.5, 2, 15.5);
    ctx.fillRect(-4.6, -2.2, 9.2, 2);
    ctx.restore();

    // 7. Oversized sculpted plasma lance + muzzle bloom
    ctx.save();
    ctx.translate(3 + (attacking ? 6 : 0), -30 + armLift);
    const lGlow = ctx.createRadialGradient(20, 0, 1, 20, 0, attacking ? 16 : 10);
    lGlow.addColorStop(0, 'rgba(255, 250, 210, 0.85)');
    lGlow.addColorStop(0.55, 'rgba(255, 184, 32, 0.42)');
    lGlow.addColorStop(1, 'rgba(255, 184, 32, 0)');
    ctx.fillStyle = lGlow;
    ctx.beginPath();
    ctx.arc(20, 0, attacking ? 16 : 10, 0, Math.PI * 2);
    ctx.fill();
    const lanceGrad = ctx.createLinearGradient(0, -6, 32, 6);
    lanceGrad.addColorStop(0, '#a86808');
    lanceGrad.addColorStop(0.45, '#ffca38');
    lanceGrad.addColorStop(0.85, '#fff6cc');
    lanceGrad.addColorStop(1, accent);
    ctx.fillStyle = lanceGrad;
    ctx.beginPath();
    ctx.moveTo(31, 0);
    ctx.lineTo(5, -6.2);
    ctx.lineTo(-1, -2.8);
    ctx.lineTo(-1, 2.8);
    ctx.lineTo(5, 6.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(3, -1.3, 25, 2.6);
    ctx.restore();
  }

  private drawLuna(
    ctx: CanvasRenderingContext2D,
    accent: string,
    legSwing: number,
    armLift: number,
    coatFlow: number,
    attacking: boolean,
    time: number,
  ): void {
    // 1. Radiant holographic starlight halo behind head
    ctx.save();
    ctx.translate(-1, -52);
    const haloGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
    haloGlow.addColorStop(0, 'rgba(216, 176, 255, 0.45)');
    haloGlow.addColorStop(1, 'rgba(184, 122, 255, 0)');
    ctx.fillStyle = haloGlow;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 6.5, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e0c2ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14.5, 4.6, -0.14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 2. Flowing starry indigo mage cloak with gold hem
    const cloakGrad = ctx.createLinearGradient(-18, -38, 8, -5);
    cloakGrad.addColorStop(0, '#18103e');
    cloakGrad.addColorStop(0.55, '#462c98');
    cloakGrad.addColorStop(0.92, '#b87aff');
    cloakGrad.addColorStop(1, '#ffe28a');
    ctx.fillStyle = cloakGrad;
    ctx.beginPath();
    ctx.moveTo(-6, -36.5);
    ctx.quadraticCurveTo(-19 - coatFlow * 0.65, -24, -18 - coatFlow * 0.85, -7);
    ctx.lineTo(8.5, -11);
    ctx.lineTo(5.5, -35);
    ctx.closePath();
    ctx.fill();
    // Twinkling golden stars on cloak
    ctx.fillStyle = '#fff5cc';
    ctx.fillRect(-10.5 - coatFlow * 0.3, -20.5, 2.2, 2.2);
    ctx.fillRect(-4, -15, 1.9, 1.9);
    ctx.fillRect(-13 - coatFlow * 0.5, -13, 1.7, 1.7);

    // 3. Legs & glossy starlight boots
    this.drawLegBoot(ctx, -3.2, -17, -4.2 - legSwing * 0.72, 0, '#272054', '#6b48c9', accent);
    this.drawLegBoot(ctx, 3.2, -17, 3.5 + legSwing * 0.76, 0, '#362a70', '#9668f0', '#d8b4ff');

    // 4. White-and-indigo futuristic mage tunic with gold star trim
    const bodyG = ctx.createLinearGradient(-9, -37, 10, -17);
    bodyG.addColorStop(0, '#ffffff');
    bodyG.addColorStop(0.55, '#e2daff');
    bodyG.addColorStop(0.88, '#8a60e0');
    bodyG.addColorStop(1, '#5838a8');
    ctx.fillStyle = bodyG;
    ctx.beginPath();
    ctx.moveTo(-7.8, -36.2);
    ctx.lineTo(7.8, -36.2);
    ctx.lineTo(10.5, -17.2);
    ctx.lineTo(-10.5, -17.2);
    ctx.closePath();
    ctx.fill();
    // Gold ribbon hem & sash
    ctx.fillStyle = '#ffd666';
    ctx.fillRect(-10.2, -18.5, 20.4, 1.8);
    ctx.fillStyle = '#b87aff';
    ctx.fillRect(-8.5, -22.8, 17, 3.2);
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(1.5, -21.2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // 5. High-detail 3-head chibi head + glossy indigo/lavender twin-braids
    this.drawChibiAnimeHead3D(ctx, 0.8, -45.5, '#fff4ee', '#e6c6b8', '#7d40ff', '#e4b8ff', '#3a2470', 0.28);
    const hairG = ctx.createLinearGradient(-13, -60, 11, -34);
    hairG.addColorStop(0, '#1e1244');
    hairG.addColorStop(0.45, '#5936b8');
    hairG.addColorStop(0.82, '#b68cff');
    hairG.addColorStop(1, '#f0e2ff');
    ctx.fillStyle = hairG;
    // Rounded glossy crown hair
    ctx.beginPath();
    ctx.arc(0, -47.2, 10.9, Math.PI * 0.82, Math.PI * 2.12);
    ctx.lineTo(10.6, -44);
    ctx.lineTo(5.6, -48.2);
    ctx.lineTo(-1.5, -45.8);
    ctx.lineTo(-9.8, -43.8);
    ctx.closePath();
    ctx.fill();
    // Glossy hair highlight arc
    ctx.fillStyle = 'rgba(240, 224, 255, 0.68)';
    ctx.beginPath();
    ctx.ellipse(0.5, -53.2, 6.2, 2.0, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // Flowing twin braids behind head with star hairclip
    ctx.fillStyle = hairG;
    ctx.beginPath();
    ctx.moveTo(-7.2, -45);
    ctx.quadraticCurveTo(-16.5 - coatFlow * 0.45, -35, -14.5 - coatFlow * 0.65, -22);
    ctx.lineTo(-9.5 - coatFlow * 0.5, -22.5);
    ctx.quadraticCurveTo(-10.5 - coatFlow * 0.3, -35, -4, -44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe07a';
    ctx.beginPath();
    ctx.arc(-6.8, -45.8, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // 6. Twin glowing orbiting star-orbs with crisp 4-point star cores
    for (let i = 0; i < 2; i++) {
      const ang = time * 3.4 + i * Math.PI;
      const ox = Math.cos(ang) * 17;
      const oy = -34 + Math.sin(ang) * 6.5;
      const og = ctx.createRadialGradient(ox, oy, 1, ox, oy, 7);
      og.addColorStop(0, '#ffffff');
      og.addColorStop(0.45, i === 0 ? '#c89bff' : accent);
      og.addColorStop(1, 'rgba(180, 110, 255, 0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(ox, oy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 3.6);
      ctx.lineTo(ox + 1.0, oy - 1.0);
      ctx.lineTo(ox + 3.6, oy);
      ctx.lineTo(ox + 1.0, oy + 1.0);
      ctx.lineTo(ox, oy + 3.6);
      ctx.lineTo(ox - 1.0, oy + 1.0);
      ctx.lineTo(ox - 3.6, oy);
      ctx.lineTo(ox - 1.0, oy - 1.0);
      ctx.closePath();
      ctx.fill();
    }

    // 7. Ornate glowing astral star-staff
    ctx.save();
    ctx.translate(8.5, -28 + armLift);
    ctx.rotate(attacking ? 0.36 : 0.14);
    const shaftG = ctx.createLinearGradient(-2, 0, 2, 0);
    shaftG.addColorStop(0, '#9d7fe0');
    shaftG.addColorStop(0.5, '#ffffff');
    shaftG.addColorStop(1, '#ffd666');
    ctx.fillStyle = shaftG;
    ctx.fillRect(-1.7, -12, 3.4, 28);
    // Crescent cradle at top
    ctx.strokeStyle = '#ffd666';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, -14, 5.5, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    // Blazing star crystal tip
    const tipR = attacking ? 13 : 8.5;
    const tipG = ctx.createRadialGradient(0, -14, 1, 0, -14, tipR);
    tipG.addColorStop(0, '#ffffff');
    tipG.addColorStop(0.45, '#d4a6ff');
    tipG.addColorStop(1, 'rgba(180, 110, 255, 0)');
    ctx.fillStyle = tipG;
    ctx.beginPath();
    ctx.arc(0, -14, tipR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(1.6, -15.6);
    ctx.lineTo(5, -14);
    ctx.lineTo(1.6, -12.4);
    ctx.lineTo(0, -9);
    ctx.lineTo(-1.6, -12.4);
    ctx.lineTo(-5, -14);
    ctx.lineTo(-1.6, -15.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawRay(
    ctx: CanvasRenderingContext2D,
    accent: string,
    legSwing: number,
    armLift: number,
    coatFlow: number,
    attacking: boolean,
  ): void {
    // 1. Flowing navy/accent split coattails (behind legs)
    const tailGrad = ctx.createLinearGradient(-16, -28, -4, -4);
    tailGrad.addColorStop(0, '#0f2347');
    tailGrad.addColorStop(0.75, '#1d3c73');
    tailGrad.addColorStop(1, accent);
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(-4, -30);
    ctx.quadraticCurveTo(-13 - coatFlow * 0.6, -18, -15 - coatFlow, -6);
    ctx.lineTo(-4 - coatFlow * 0.45, -10);
    ctx.lineTo(1, -24);
    ctx.closePath();
    ctx.fill();

    // 2. Back leg & tactical boot
    this.drawLegBoot(ctx, -4 - legSwing * 0.75, -18, -5 - legSwing, 0, '#101c34', '#26395e', accent);

    // 3. Front leg & tactical boot
    this.drawLegBoot(ctx, 2 + legSwing * 0.75, -18, 4 + legSwing, 0, '#1b2e52', '#3d5a8a', accent);

    // 4. Sculpted navy-and-silver futuristic combat coat torso
    const torsoGrad = ctx.createLinearGradient(-9, -42, 10, -20);
    torsoGrad.addColorStop(0, '#0d1d3b');
    torsoGrad.addColorStop(0.45, '#1f3b6e');
    torsoGrad.addColorStop(0.85, '#9ec4eb');
    torsoGrad.addColorStop(1, accent);
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(-8, -40);
    ctx.lineTo(8, -40);
    ctx.lineTo(7, -18);
    ctx.lineTo(-7, -18);
    ctx.closePath();
    ctx.fill();

    // Silver chest plate highlight
    const chestGrad = ctx.createLinearGradient(-3, -39, 8, -28);
    chestGrad.addColorStop(0, '#d8eaff');
    chestGrad.addColorStop(0.55, '#6e8db8');
    chestGrad.addColorStop(1, '#263b5e');
    ctx.fillStyle = chestGrad;
    ctx.beginPath();
    ctx.moveTo(-3, -39);
    ctx.lineTo(7, -38);
    ctx.lineTo(5, -28);
    ctx.lineTo(-2, -30);
    ctx.closePath();
    ctx.fill();

    // Glowing coat seam trim
    ctx.fillStyle = accent;
    ctx.fillRect(3, -38, 1.8, 19);

    // 5. Head (3-head chibi-heroic proportion: larger expressive head)
    this.drawAnimeHead3D(ctx, 1, -43.5, '#f4d9cb', '#e0b39e', '#00f0ff');

    // 6. Dark midnight-blue spiky 3D hair with bright specular & cyan rim
    const hairGrad = ctx.createLinearGradient(-11, -58, 12, -40);
    hairGrad.addColorStop(0, '#09152e');
    hairGrad.addColorStop(0.55, '#163469');
    hairGrad.addColorStop(0.9, '#3978c9');
    hairGrad.addColorStop(1, accent);
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(-10, -44);
    ctx.lineTo(-14, -50);
    ctx.lineTo(-8, -50);
    ctx.lineTo(-9, -58);
    ctx.lineTo(-2, -55);
    ctx.lineTo(3, -60);
    ctx.lineTo(6, -54);
    ctx.lineTo(12, -55);
    ctx.lineTo(9, -46);
    ctx.lineTo(7, -42);
    ctx.lineTo(2, -46);
    ctx.lineTo(-4, -44);
    ctx.closePath();
    ctx.fill();

    // Glossy hair highlight band
    ctx.fillStyle = 'rgba(130, 230, 255, 0.58)';
    ctx.beginPath();
    ctx.ellipse(1, -52.5, 6.2, 2.0, -0.22, 0, Math.PI * 2);
    ctx.fill();

    // 7. Armored forward arm & glowing cyan magitek gunblade
    ctx.save();
    ctx.translate(4, -35 + armLift);
    if (attacking) ctx.rotate(0.28);

    // Armored gauntlet
    const armGrad = ctx.createLinearGradient(-2, -3, 12, 4);
    armGrad.addColorStop(0, '#2a416b');
    armGrad.addColorStop(0.7, '#8db2db');
    armGrad.addColorStop(1, accent);
    ctx.fillStyle = armGrad;
    ctx.beginPath();
    ctx.moveTo(-2, -3);
    ctx.lineTo(12, -1);
    ctx.lineTo(11, 4);
    ctx.lineTo(-2, 3);
    ctx.closePath();
    ctx.fill();

    // Glowing gauntlet line
    ctx.fillStyle = accent;
    ctx.fillRect(2, 0.5, 8, 1.2);

    // Magitek Gunblade hilt
    ctx.fillStyle = '#2a3752';
    ctx.fillRect(10, -2, 7, 5);
    ctx.fillStyle = '#b9d6f2';
    ctx.fillRect(14, -4, 3, 9);

    // Gunblade energy blade extending forward
    const bladeGrad = ctx.createLinearGradient(16, -2, 36, 0);
    bladeGrad.addColorStop(0, '#ffffff');
    bladeGrad.addColorStop(0.35, accent);
    bladeGrad.addColorStop(1, '#0099dd');
    ctx.fillStyle = bladeGrad;
    ctx.beginPath();
    ctx.moveTo(16, -3);
    ctx.lineTo(35, -1);
    ctx.lineTo(38, 1.2);
    ctx.lineTo(16, 3.5);
    ctx.closePath();
    ctx.fill();

    // Soft blade glow bloom
    const glow = ctx.createRadialGradient(26, 0, 1, 26, 0, 16);
    glow.addColorStop(0, `${accent}70`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(12, -14, 34, 28);

    ctx.restore();
  }

  private drawAxel(
    ctx: CanvasRenderingContext2D,
    accent: string,
    legSwing: number,
    armLift: number,
    coatFlow: number,
    attacking: boolean,
  ): void {
    // 1. Long white-and-black trench coat tails with glowing inner lining
    const coatBack = ctx.createLinearGradient(-18, -28, -2, -2);
    coatBack.addColorStop(0, '#101522');
    coatBack.addColorStop(0.65, '#1b4785');
    coatBack.addColorStop(1, accent);
    ctx.fillStyle = coatBack;
    ctx.beginPath();
    ctx.moveTo(-5, -31);
    ctx.quadraticCurveTo(-15 - coatFlow * 0.65, -17, -18 - coatFlow, -4);
    ctx.lineTo(-5 - coatFlow * 0.35, -8);
    ctx.lineTo(2, -25);
    ctx.closePath();
    ctx.fill();

    // 2. Legs & sturdy sci-fi boots with cyan soles
    this.drawLegBoot(ctx, -4 - legSwing * 0.7, -18, -5 - legSwing, 0, '#171c28', '#333d52', accent);
    this.drawLegBoot(ctx, 2 + legSwing * 0.7, -18, 4 + legSwing, 0, '#222838', '#4c5770', accent);

    // 3. White-and-black armored trench torso
    const torsoGrad = ctx.createLinearGradient(-9, -42, 9, -18);
    torsoGrad.addColorStop(0, '#8d99b0');
    torsoGrad.addColorStop(0.35, '#eef3fa');
    torsoGrad.addColorStop(0.75, '#ffffff');
    torsoGrad.addColorStop(1, accent);
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(-9, -41);
    ctx.lineTo(8, -41);
    ctx.lineTo(7, -18);
    ctx.lineTo(-8, -18);
    ctx.closePath();
    ctx.fill();

    // Black tactical inner vest
    ctx.fillStyle = '#151a26';
    ctx.beginPath();
    ctx.moveTo(-1, -40);
    ctx.lineTo(6, -40);
    ctx.lineTo(5, -21);
    ctx.lineTo(-1, -21);
    ctx.closePath();
    ctx.fill();

    // Silver shoulder armor pad with specular highlight
    const padGrad = ctx.createLinearGradient(-9, -42, 2, -33);
    padGrad.addColorStop(0, '#72809c');
    padGrad.addColorStop(0.5, '#f0f5fc');
    padGrad.addColorStop(1, '#9ab2cf');
    ctx.fillStyle = padGrad;
    ctx.beginPath();
    ctx.ellipse(-3, -38, 6.5, 4.5, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Accent chest core strip
    ctx.fillStyle = accent;
    ctx.fillRect(2, -35, 3.5, 2);

    // 4. Head with sharp crimson eyes (3-head chibi-heroic proportion)
    this.drawAnimeHead3D(ctx, 1, -43.5, '#f6dcd0', '#dfb5a3', '#ff3b5c');

    // 5. Layered silver-white 3D hair (chunkier crown)
    const hairGrad = ctx.createLinearGradient(-11, -59, 12, -41);
    hairGrad.addColorStop(0, '#8596b3');
    hairGrad.addColorStop(0.45, '#e8eef7');
    hairGrad.addColorStop(0.85, '#ffffff');
    hairGrad.addColorStop(1, accent);
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(-11, -44);
    ctx.lineTo(-12, -52);
    ctx.lineTo(-6, -58);
    ctx.lineTo(1, -60);
    ctx.lineTo(8, -57);
    ctx.lineTo(12, -50);
    ctx.lineTo(8, -42);
    ctx.lineTo(5, -47);
    ctx.lineTo(-1, -45);
    ctx.lineTo(-7, -42);
    ctx.closePath();
    ctx.fill();

    // Soft cyan top rim on hair
    ctx.fillStyle = 'rgba(200, 245, 255, 0.72)';
    ctx.fillRect(-4, -57, 9, 2.0);

    // 6. Transforming glowing cyan Energy Buster Cannon integrated onto forward arm
    ctx.save();
    ctx.translate(3, -34 + armLift);

    const cannonGrad = ctx.createLinearGradient(0, -5, 24, 5);
    cannonGrad.addColorStop(0, '#dce8f7');
    cannonGrad.addColorStop(0.5, '#4b6182');
    cannonGrad.addColorStop(1, '#1a263b');
    ctx.fillStyle = cannonGrad;
    ctx.beginPath();
    ctx.moveTo(-2, -4.5);
    ctx.lineTo(22, -4);
    ctx.lineTo(24, 0);
    ctx.lineTo(22, 4.5);
    ctx.lineTo(-2, 4);
    ctx.closePath();
    ctx.fill();

    // Energy core slot along cannon barrel
    ctx.fillStyle = accent;
    ctx.fillRect(5, -1.6, 15, 3.2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(6, -0.8, 12, 1.4);

    // Muzzle ring + firing flare
    const flareR = attacking ? 11 : 6;
    const muzzleGrad = ctx.createRadialGradient(24, 0, 1, 24, 0, flareR);
    muzzleGrad.addColorStop(0, '#ffffff');
    muzzleGrad.addColorStop(0.45, accent);
    muzzleGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = muzzleGrad;
    ctx.beginPath();
    ctx.arc(24, 0, flareR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawIris(
    ctx: CanvasRenderingContext2D,
    accent: string,
    legSwing: number,
    armLift: number,
    coatFlow: number,
    attacking: boolean,
  ): void {
    // 1. Glossy flowing long black 3D hair (back layer)
    const hairBack = ctx.createLinearGradient(-15, -52, -4, -18);
    hairBack.addColorStop(0, '#090d16');
    hairBack.addColorStop(0.65, '#1d2638');
    hairBack.addColorStop(1, accent);
    ctx.fillStyle = hairBack;
    ctx.beginPath();
    ctx.moveTo(-3, -51);
    ctx.quadraticCurveTo(-15 - coatFlow * 0.6, -38, -14 - coatFlow, -20);
    ctx.lineTo(-7 - coatFlow * 0.5, -24);
    ctx.quadraticCurveTo(-7, -38, 1, -46);
    ctx.closePath();
    ctx.fill();

    // 2. Flowing ribbon coattails
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(-4, -30);
    ctx.quadraticCurveTo(-13 - coatFlow * 0.8, -18, -15 - coatFlow * 1.1, -10);
    ctx.lineTo(-9 - coatFlow * 0.7, -11);
    ctx.quadraticCurveTo(-8, -20, 0, -28);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // 3. Agile legs & tactical boots
    this.drawLegBoot(ctx, -3 - legSwing * 0.8, -18, -5 - legSwing, 0, '#12151e', '#2f384a', accent);
    this.drawLegBoot(ctx, 2 + legSwing * 0.8, -18, 4 + legSwing, 0, '#1f2533', '#465269', accent);

    // 4. Sleek monochrome cropped futuristic combat jacket
    const topGrad = ctx.createLinearGradient(-7, -41, 7, -23);
    topGrad.addColorStop(0, '#171c28');
    topGrad.addColorStop(0.45, '#f2f6fc');
    topGrad.addColorStop(0.9, '#c7d5e8');
    topGrad.addColorStop(1, accent);
    ctx.fillStyle = topGrad;
    ctx.beginPath();
    ctx.moveTo(-6, -40);
    ctx.lineTo(6, -40);
    ctx.lineTo(5.5, -25);
    ctx.lineTo(-5.5, -25);
    ctx.closePath();
    ctx.fill();

    // High-contrast cropped waist & belt
    ctx.fillStyle = '#141924';
    ctx.fillRect(-5.5, -25, 11, 7);
    ctx.fillStyle = accent;
    ctx.fillRect(-5, -21, 10, 1.8);

    // 5. Head with bright golden eyes (3-head chibi-heroic proportion)
    this.drawAnimeHead3D(ctx, 1, -43.5, '#fae2d7', '#e3bcae', '#ffd24d');

    // 6. Front hair crown & glossy specular ribbon
    const hairTop = ctx.createLinearGradient(-10, -59, 11, -42);
    hairTop.addColorStop(0, '#0a0e18');
    hairTop.addColorStop(0.6, '#232e42');
    hairTop.addColorStop(1, accent);
    ctx.fillStyle = hairTop;
    ctx.beginPath();
    ctx.moveTo(-10, -44);
    ctx.quadraticCurveTo(-11, -57, 0, -59);
    ctx.quadraticCurveTo(10, -58, 11, -46);
    ctx.lineTo(7, -42);
    ctx.lineTo(4, -47);
    ctx.lineTo(-2, -45);
    ctx.lineTo(-7, -42);
    ctx.closePath();
    ctx.fill();

    // Glossy hair highlight arc
    ctx.fillStyle = 'rgba(195, 225, 255, 0.62)';
    ctx.beginPath();
    ctx.ellipse(0.5, -53, 6.2, 1.9, -0.18, 0, Math.PI * 2);
    ctx.fill();

    // 7. Dual energy handguns crackling with azure plasma
    // Off-hand lower gun
    this.drawPistol(ctx, 1, -31 + armLift * 0.6, accent, attacking, -0.06);
    // Primary forward gun
    this.drawPistol(ctx, 4, -35 + armLift, accent, attacking, 0);
  }

  private drawPistol(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    accent: string,
    attacking: boolean,
    angle: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // Arm sleeve
    ctx.fillStyle = '#e6eef8';
    ctx.fillRect(-2, -2, 8, 3.6);
    // Sleek handgun frame
    ctx.fillStyle = '#1b2436';
    ctx.fillRect(6, -2.5, 12, 3.8);
    ctx.fillStyle = accent;
    ctx.fillRect(8, -1.5, 9, 1.4);
    // Muzzle spark
    if (attacking) {
      const mg = ctx.createRadialGradient(19, -0.5, 1, 19, -0.5, 8);
      mg.addColorStop(0, '#ffffff');
      mg.addColorStop(0.5, accent);
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(19, -0.5, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAnimeHead3D(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    skinLight: string,
    skinShade: string,
    eyeColor: string,
  ): void {
    const faceGrad = ctx.createRadialGradient(cx + 2.5, cy - 2.5, 1.2, cx, cy, 10.5);
    faceGrad.addColorStop(0, skinLight);
    faceGrad.addColorStop(0.75, skinShade);
    faceGrad.addColorStop(1, '#c99b88');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 8.2, 8.4, 0.04, 0, Math.PI * 2);
    ctx.fill();

    // Larger vivid chibi-heroic eye (facing right)
    ctx.fillStyle = '#101828';
    ctx.fillRect(cx + 1.8, cy - 1.8, 4.2, 3.8);
    ctx.fillStyle = eyeColor;
    ctx.fillRect(cx + 2.6, cy - 1.3, 3.0, 2.9);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx + 4.1, cy - 1.3, 1.3, 1.3);
  }

  private drawLegBoot(
    ctx: CanvasRenderingContext2D,
    hipX: number,
    hipY: number,
    footX: number,
    footY: number,
    legColor: string,
    bootLight: string,
    accent: string,
  ): void {
    const midX = (hipX + footX) * 0.5 + 1;
    const midY = (hipY + footY) * 0.5;
    // Thigh & shin sculpted segment
    ctx.strokeStyle = legColor;
    ctx.lineWidth = 5.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(midX, midY);
    ctx.lineTo(footX, footY - 4);
    ctx.stroke();

    // Chunkier chibi-heroic boot body with highlight
    const bootGrad = ctx.createLinearGradient(footX - 4, footY - 10, footX + 9, footY);
    bootGrad.addColorStop(0, legColor);
    bootGrad.addColorStop(0.6, bootLight);
    bootGrad.addColorStop(1, accent);
    ctx.fillStyle = bootGrad;
    ctx.beginPath();
    ctx.moveTo(footX - 4.2, footY - 9.5);
    ctx.lineTo(footX + 4, footY - 8.5);
    ctx.lineTo(footX + 9.2, footY - 1.5);
    ctx.lineTo(footX - 4.8, footY - 1.5);
    ctx.closePath();
    ctx.fill();

    // Glowing cyan/accent sole
    ctx.fillStyle = accent;
    ctx.fillRect(footX - 3.5, footY - 2, 10.5, 2);
  }

  private renderSplitDividers(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
    ctx.save();
    const layout = data.cameraLayout;
    // Derive animated divider point from first viewport (camera animates rects)
    const vp0 = data.viewports[0];
    const dX = vp0 ? vp0.screen.w : LOGICAL_W * 0.5;
    const dY = vp0 ? vp0.screen.h : LOGICAL_H * 0.5;
    let prog = 1;
    if (layout === 'split-h') prog = (LOGICAL_H - dY) / (LOGICAL_H * 0.5);
    else if (layout === 'split-v' || layout === 'quad') prog = (LOGICAL_W - dX) / (LOGICAL_W * 0.5);
    prog = Math.max(0, Math.min(1, prog));
    ctx.globalAlpha = prog;
    const grow = (x1: number, y1: number, x2: number, y2: number): [number, number, number, number] => {
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      return [mx + (x1 - mx) * prog, my + (y1 - my) * prog, mx + (x2 - mx) * prog, my + (y2 - my) * prog];
    };
    const drawGlowLine = (ax1: number, ay1: number, ax2: number, ay2: number): void => {
      const [x1, y1, x2, y2] = grow(ax1, ay1, ax2, ay2);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(230, 252, 255, 0.85)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    if (prog > 0.02 && prog < 0.98) {
      const merging = (this.lastDividerProg ?? 0) > prog;
      ctx.save();
      ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.85;
      ctx.font = 'bold 12px "Consolas", "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#9ff8ff';
      ctx.fillText(merging ? '◆ MERGE ◆' : '◆ SPLIT ◆', layout === 'split-h' ? LOGICAL_W * 0.5 : dX, layout === 'split-v' ? LOGICAL_H * 0.5 : dY - 12);
      ctx.restore();
    }
    this.lastDividerProg = prog;
    const LW = LOGICAL_W;
    const LH = LOGICAL_H;
    if (layout === 'split-h') {
      drawGlowLine(0, dY, LW, dY);
    } else if (layout === 'split-v') {
      drawGlowLine(dX, 0, dX, LH);
    } else if (layout === 'quad') {
      drawGlowLine(0, dY, LW, dY);
      drawGlowLine(dX, 0, dX, LH);
      // Center glowing diamond node
      ctx.fillStyle = '#050d1f';
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(dX, dY - 6);
      ctx.lineTo(dX + 6, dY);
      ctx.lineTo(dX, dY + 6);
      ctx.lineTo(dX - 6, dY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderViewportBadge(
    ctx: CanvasRenderingContext2D,
    vp: CameraViewport,
    p: PlayerState,
    playerCount: number,
    hasUnlockedWeapons = false,
  ): void {
    ctx.save();
    const x = vp.screen.x + 8;
    const y = vp.screen.y + 8;
    const w = 152;
    const h = 34;

    ctx.fillStyle = 'rgba(5, 13, 28, 0.84)';
    this.roundRect(ctx, x, y, w, h, 5);
    ctx.fill();

    // Accent strip
    ctx.fillStyle = p.accentColor;
    this.roundRect(ctx, x, y, 4, h, 2);
    ctx.fill();

    ctx.strokeStyle = `${p.accentColor}88`;
    ctx.lineWidth = 1;
    this.roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 5);
    ctx.stroke();

    // Slot + Hero Name
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = p.accentColor;
    ctx.fillText(`${p.id + 1}P`, x + 9, y + 5);

    ctx.fillStyle = '#edf8ff';
    ctx.fillText(HERO_DISPLAY_NAMES[p.heroId], x + 28, y + 5);

    // Warp target & cooldown indicator
    if (playerCount > 1) {
      const targetLabel = `→${p.warpTargetId + 1}P`;
      const ready = p.warpCooldown <= 0.01;
      ctx.textAlign = 'right';
      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.fillStyle = ready ? '#10ffb0' : '#ffb820';
      ctx.fillText(ready ? `${targetLabel} RDY` : `${targetLabel} ${p.warpCooldown.toFixed(1)}s`, x + w - 7, y + 6);
    } else {
      ctx.textAlign = 'right';
      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.fillStyle = '#a8c8e8';
      ctx.fillText(`${Math.ceil(p.hp)}/${p.maxHp}`, x + w - 7, y + 6);
    }

    // HP bar
    const barX = x + 9;
    const barY = y + 20;
    const barW = w - 16;
    const barH = 5;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    this.roundRect(ctx, barX, barY, barW, barH, 2);
    ctx.fill();
    const hpRatio = Math.max(0, Math.min(1, p.hp / p.maxHp));
    if (hpRatio > 0) {
      const hg = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      hg.addColorStop(0, p.accentColor);
      hg.addColorStop(1, '#ffffff');
      ctx.fillStyle = hg;
      this.roundRect(ctx, barX, barY, Math.max(3, barW * hpRatio), barH, 2);
      ctx.fill();
    }

    // Thin warp cooldown bar along bottom of badge
    if (playerCount > 1) {
      const cdRatio = Math.max(0, Math.min(1, 1 - p.warpCooldown / 3.0));
      ctx.fillStyle = 'rgba(0, 240, 255, 0.18)';
      ctx.fillRect(barX, y + h - 5, barW, 2);
      ctx.fillStyle = cdRatio >= 1 ? '#10ffb0' : p.accentColor;
      ctx.fillRect(barX, y + h - 5, barW * cdRatio, 2);
    }

    // Equipped boss weapon pill directly under the badge
    if (p.equippedWeapon || hasUnlockedWeapons) {
      this.renderWeaponBadgePill(ctx, x, y + h + 3, p);
    }

    ctx.restore();
  }

  private renderTacticalRadar(
    ctx: CanvasRenderingContext2D,
    vp: CameraViewport,
    data: RenderContextData,
    enemies: EnemyRenderData[] = [],
  ): void {
    const { x, y, w, h } = vp.screen;
    ctx.save();

    // Dark cyber radar background
    const bg = ctx.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, '#040d1d');
    bg.addColorStop(0.5, '#07162e');
    bg.addColorStop(1, '#050e20');
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = x + 20; gx < x + w; gx += 25) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
      ctx.stroke();
    }
    for (let gy = y + 20; gy < y + h; gy += 25) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }

    // Corner brackets
    const bLen = 14;
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 8 + bLen); ctx.lineTo(x + 8, y + 8); ctx.lineTo(x + 8 + bLen, y + 8);
    ctx.moveTo(x + w - 8 - bLen, y + 8); ctx.lineTo(x + w - 8, y + 8); ctx.lineTo(x + w - 8, y + 8 + bLen);
    ctx.moveTo(x + 8, y + h - 8 - bLen); ctx.lineTo(x + 8, y + h - 8); ctx.lineTo(x + 8 + bLen, y + h - 8);
    ctx.moveTo(x + w - 8 - bLen, y + h - 8); ctx.lineTo(x + w - 8, y + h - 8); ctx.lineTo(x + w - 8, y + h - 8 - bLen);
    ctx.stroke();

    // Header
    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#00f0ff';
    ctx.fillText('TACTICAL RADAR // STAGE OVERVIEW', x + 20, y + 12);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(160, 220, 255, 0.72)';
    ctx.font = '9px "Consolas", "Courier New", monospace';
    ctx.fillText(`0..${data.stage.width}m`, x + w - 20, y + 13);

    // Minimap plot area
    const mapX = x + 20;
    const mapY = y + 36;
    const mapW = w - 40;
    const mapH = 104;

    ctx.fillStyle = 'rgba(2, 8, 18, 0.78)';
    this.roundRect(ctx, mapX, mapY, mapW, mapH, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 1;
    this.roundRect(ctx, mapX + 0.5, mapY + 0.5, mapW - 1, mapH - 1, 4);
    ctx.stroke();

    const scaleX = mapW / data.stage.width;
    const scaleY = mapH / data.stage.height;

    // Animated radar sweep line
    const sweepX = mapX + ((data.time * 90) % mapW);
    const sweepGrad = ctx.createLinearGradient(sweepX - 28, mapY, sweepX, mapY);
    sweepGrad.addColorStop(0, 'rgba(0, 240, 255, 0)');
    sweepGrad.addColorStop(1, 'rgba(0, 240, 255, 0.16)');
    ctx.fillStyle = sweepGrad;
    ctx.fillRect(Math.max(mapX, sweepX - 28), mapY + 1, Math.min(28, sweepX - mapX), mapH - 2);

    // Stage platforms
    for (const plat of data.stage.platforms) {
      const px = mapX + plat.x * scaleX;
      const py = mapY + plat.y * scaleY;
      const pw = Math.max(2, plat.w * scaleX);
      const ph = plat.kind === 'ground' || plat.kind === 'arena' ? 6 : 2.5;
      ctx.fillStyle =
        plat.kind === 'arena'
          ? 'rgba(255, 74, 110, 0.75)'
          : plat.kind === 'bridge'
            ? 'rgba(16, 255, 176, 0.72)'
            : 'rgba(0, 210, 255, 0.62)';
      ctx.fillRect(px, py, pw, ph);
    }

    // Pit hazard indicators
    for (const pit of data.stage.pits) {
      const px = mapX + pit.x * scaleX;
      const pw = Math.max(2, pit.w * scaleX);
      ctx.fillStyle = 'rgba(255, 45, 85, 0.35)';
      ctx.fillRect(px, mapY + data.stage.floorY * scaleY, pw, mapH - data.stage.floorY * scaleY);
    }

    // Boss Gate marker
    const gateX = mapX + data.stage.bossGateX * scaleX;
    const pulse = 0.6 + 0.4 * Math.sin(data.time * 5);
    ctx.strokeStyle = `rgba(255, 70, 110, ${pulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gateX, mapY + 6);
    ctx.lineTo(gateX, mapY + mapH - 4);
    ctx.stroke();

    ctx.fillStyle = '#ff5a82';
    ctx.beginPath();
    ctx.moveTo(gateX, mapY + 12);
    ctx.lineTo(gateX + 5, mapY + 18);
    ctx.lineTo(gateX, mapY + 24);
    ctx.lineTo(gateX - 5, mapY + 18);
    ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 8px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8aa6';
    ctx.fillText('BOSS', gateX - 4, mapY + 3);

    // Live enemy dots & Boss Titan marker
    for (const e of enemies) {
      if (e.dead || e.hp <= 0) continue;
      const ex = mapX + e.x * scaleX;
      const ey = mapY + Math.min(data.stage.floorY - 6, e.y - e.height * 0.5) * scaleY;
      if (e.kind === 'boss') {
        ctx.fillStyle = '#ff2850';
        ctx.beginPath();
        ctx.moveTo(ex, ey - 6);
        ctx.lineTo(ex + 6, ey);
        ctx.lineTo(ex, ey + 6);
        ctx.lineTo(ex - 6, ey);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = e.kind === 'drone' ? '#ff9838' : '#ff4a6e';
        ctx.fillRect(ex - 2, ey - 2, 4, 4);
      }
    }

    // Live player dots with pulsing rings & labels
    for (const p of data.players) {
      const px = mapX + p.x * scaleX;
      const py = mapY + Math.min(data.stage.floorY - 8, p.y - 18) * scaleY;

      // Pulsing ring
      const rPulse = 5 + ((data.time * 2.2 + p.id * 0.4) % 1) * 7;
      ctx.strokeStyle = p.accentColor;
      ctx.globalAlpha = 0.45 * (1 - (rPulse - 5) / 7);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, rPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Core dot
      ctx.fillStyle = p.downed ? '#ff4060' : p.accentColor;
      ctx.beginPath();
      ctx.arc(px, py, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // Label above dot
      ctx.font = 'bold 8px "Consolas", "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${p.id + 1}P`, px, py - 14);
    }

    // Player status chips row below minimap
    const chipY = mapY + mapH + 10;
    const chipW = (mapW - 12) / 3;
    for (let i = 0; i < Math.min(3, data.players.length); i++) {
      const p = data.players[i];
      const cx = mapX + i * (chipW + 6);
      ctx.fillStyle = 'rgba(10, 24, 48, 0.85)';
      this.roundRect(ctx, cx, chipY, chipW, 28, 4);
      ctx.fill();
      ctx.strokeStyle = `${p.accentColor}77`;
      ctx.lineWidth = 1;
      this.roundRect(ctx, cx + 0.5, chipY + 0.5, chipW - 1, 27, 4);
      ctx.stroke();

      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = p.accentColor;
      ctx.fillText(`${p.id + 1}P ${HERO_DISPLAY_NAMES[p.heroId]}`, cx + 6, chipY + 4);
      ctx.fillStyle = '#9ec0e6';
      ctx.font = '8px "Consolas", "Courier New", monospace';
      ctx.fillText(`${Math.round(p.x)}m  →${p.warpTargetId + 1}P`, cx + 6, chipY + 16);
    }

    // Footer: LINK gauge readout + radar legend
    const footY = y + h - 32;
    const gaugeW = 205;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    this.roundRect(ctx, mapX, footY + 6, gaugeW, 10, 3);
    ctx.fill();
    const fillW = Math.max(0, Math.min(1, data.linkGauge / 100)) * gaugeW;
    if (fillW > 0) {
      const lg = ctx.createLinearGradient(mapX, footY, mapX + gaugeW, footY);
      lg.addColorStop(0, '#00f0ff');
      lg.addColorStop(0.5, '#10ffb0');
      lg.addColorStop(1, '#ff38c8');
      ctx.fillStyle = lg;
      this.roundRect(ctx, mapX, footY + 6, fillW, 10, 3);
      ctx.fill();
    }
    ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = data.linkGauge >= 100 ? '#ffffff' : '#bfefff';
    ctx.fillText(
      data.linkGauge >= 100 ? 'LINK READY [100%]' : `LINK GAUGE ${Math.floor(data.linkGauge)}%`,
      mapX + 6,
      footY + 6,
    );

    // Enemy/Boss placeholder legend on right
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(180, 210, 240, 0.78)';
    ctx.font = '8px "Consolas", "Courier New", monospace';
    ctx.fillText('◆ BOSS  ● ALLY  — DECK', mapX + mapW, footY + 7);

    ctx.restore();
  }

  private renderHud(
    ctx: CanvasRenderingContext2D,
    data: RenderContextData,
    enemies: EnemyRenderData[] = [],
  ): void {
    ctx.save();

    const isSplit = data.cameraLayout !== 'single';

    // 1. Player status cards along top-left (only in single-screen mode; split viewports have corner badges)
    if (!isSplit) {
      const cardW = 136;
      const cardH = 38;
      const gap = 8;
      const startX = 12;
      const startY = 10;

      for (let i = 0; i < data.players.length; i++) {
        const p = data.players[i];
        const cx = startX + i * (cardW + gap);
        const cy = startY;

        // Dark translucent glass card
        ctx.fillStyle = 'rgba(6, 14, 30, 0.78)';
        this.roundRect(ctx, cx, cy, cardW, cardH, 6);
        ctx.fill();

        // Thin accent left bar & top line
        ctx.fillStyle = p.accentColor;
        this.roundRect(ctx, cx, cy, 4, cardH, 2);
        ctx.fill();

        ctx.strokeStyle = `${p.accentColor}66`;
        ctx.lineWidth = 1;
        this.roundRect(ctx, cx + 0.5, cy + 0.5, cardW - 1, cardH - 1, 6);
        ctx.stroke();

        // Player slot + Hero name
        ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        ctx.fillStyle = p.accentColor;
        ctx.fillText(`${p.id + 1}P`, cx + 10, cy + 6);

        ctx.fillStyle = '#eaf6ff';
        ctx.fillText(HERO_DISPLAY_NAMES[p.heroId], cx + 30, cy + 6);

        // HP numeric readout
        ctx.textAlign = 'right';
        ctx.fillStyle = p.downed ? '#ff5577' : '#a8c8e8';
        ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
        ctx.fillText(p.downed ? 'DOWN' : `${Math.ceil(p.hp)}/${p.maxHp}`, cx + cardW - 8, cy + 7);

        // HP bar track
        const barX = cx + 10;
        const barY = cy + 22;
        const barW = cardW - 18;
        const barH = 7;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        this.roundRect(ctx, barX, barY, barW, barH, 3);
        ctx.fill();

        // HP bar fill
        const ratio = Math.max(0, Math.min(1, p.hp / p.maxHp));
        if (ratio > 0) {
          const hpGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
          hpGrad.addColorStop(0, p.accentColor);
          hpGrad.addColorStop(1, '#ffffff');
          ctx.fillStyle = hpGrad;
          this.roundRect(ctx, barX, barY, Math.max(4, barW * ratio), barH, 3);
          ctx.fill();
        }

        // Equipped weapon pill + Stock pips under each 1-screen player card
        if (p.equippedWeapon || data.unlockedWeapons.length > 0) {
          this.renderWeaponBadgePill(ctx, cx, cy + cardH + 3, p);
        }
        ctx.save();
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
        const livesColor = p.lives <= 0 ? '#ff5577' : p.lives === 1 ? '#ffb820' : '#a8e8ff';
        ctx.fillStyle = livesColor;
        const pips = p.lives > 0 ? '♦'.repeat(Math.min(5, p.lives)) : '0';
        ctx.fillText(`STOCK ${pips}`, cx + cardW - 6, cy + cardH + 5);
        ctx.restore();
      }
    }

    // 2. Top-right telemetry pill: FPS & Camera mode (+ zoom indicator when < 0.98)
    const zoom = data.cameraZoom ?? 1;
    const showZoom = data.cameraLayout === 'single' && zoom < 0.98;
    const modeLabel =
      data.cameraLayout === 'single'
        ? showZoom
          ? `1-SCREEN ${zoom.toFixed(2)}x`
          : '1-SCREEN'
        : data.cameraLayout === 'split-h'
          ? '2-SPLIT H'
          : data.cameraLayout === 'split-v'
            ? '2-SPLIT V'
            : '2x2 QUAD';

    const pillW = showZoom ? 186 : 148;
    const pillH = 26;
    const px = LOGICAL_W - pillW - 12;
    const py = 10;
    ctx.fillStyle = 'rgba(6, 14, 30, 0.82)';
    this.roundRect(ctx, px, py, pillW, pillH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.5)';
    ctx.lineWidth = 1;
    this.roundRect(ctx, px + 0.5, py + 0.5, pillW - 1, pillH - 1, 6);
    ctx.stroke();

    ctx.font = 'bold 10px "Consolas", "Courier New", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#00f0ff';
    ctx.fillText(modeLabel, px + 10, py + pillH * 0.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = data.fps >= 55 ? '#10ffb0' : '#ffb820';
    ctx.fillText(`${Math.round(data.fps)} FPS`, px + pillW - 10, py + pillH * 0.5);

    // Compact permanent upgrade badges under top-right telemetry pill
    const unlockedUps = data.unlockedUpgrades ?? [];
    if (unlockedUps.length > 0) {
      const bw = 34;
      const bh = 15;
      const gap = 4;
      const totalW = unlockedUps.length * bw + (unlockedUps.length - 1) * gap;
      const bx0 = LOGICAL_W - 12 - totalW;
      const by0 = py + pillH + 5;
      for (let i = 0; i < unlockedUps.length; i++) {
        const spec = UPGRADE_CATALOG[unlockedUps[i]];
        const bx = bx0 + i * (bw + gap);
        ctx.fillStyle = 'rgba(6, 16, 34, 0.88)';
        this.roundRect(ctx, bx, by0, bw, bh, 3);
        ctx.fill();
        ctx.strokeStyle = spec.color;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 8.5px "Consolas", "Courier New", monospace';
        ctx.fillStyle = spec.color;
        ctx.fillText(spec.shortCode, bx + bw * 0.5, by0 + bh * 0.5 + 0.5);
      }
    }

    // 2.2 Live Stage Progress Bar (shows current Act, zone ticks, Mid-Boss ◆, Boss ☠, and live player dots)
    if (data.stage.zones.length > 1 && !data.bossLocked && !data.bossGateTriggered) {
      const zones = data.stage.zones;
      const curIdx = Math.max(0, Math.min(zones.length - 1, data.currentZoneIndex ?? 0));
      const curZone = zones[curIdx];
      const prog = Math.max(0, Math.min(1, data.stageProgress ?? 0));

      const compact = isSplit || data.players.length >= 3;
      const barW = compact ? 250 : 284;
      const barH = 26;
      const bx = compact ? (LOGICAL_W - barW) * 0.5 : 316;
      const by = compact ? LOGICAL_H - 58 : 10;

      ctx.save();
      ctx.fillStyle = 'rgba(6, 14, 30, 0.82)';
      this.roundRect(ctx, bx, by, barW, barH, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
      ctx.lineWidth = 1;
      this.roundRect(ctx, bx + 0.5, by + 0.5, barW - 1, barH - 1, 6);
      ctx.stroke();

      ctx.font = 'bold 8.5px "Consolas", "Courier New", monospace';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8ef8ff';
      ctx.fillText(`${curZone.code} // ${curZone.name}`, bx + 8, by + 4);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd860';
      ctx.fillText(`${Math.round(prog * 100)}%`, bx + barW - 8, by + 4);

      const trackX = bx + 8;
      const trackY = by + 17;
      const trackW = barW - 20;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      this.roundRect(ctx, trackX, trackY, trackW, 4, 2);
      ctx.fill();

      ctx.fillStyle = data.stageTheme.accentColor;
      this.roundRect(ctx, trackX, trackY, Math.max(3, trackW * prog), 4, 2);
      ctx.fill();

      // Zone ticks & Mid-Boss diamond marker
      for (let i = 1; i < zones.length; i++) {
        const tx = trackX + (trackW * i) / zones.length;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.fillRect(tx, trackY - 2, 1, 8);
      }
      const midIdx = zones.findIndex((z) => z.archetype === 'midboss_colosseum' || z.archetype === 'vert_atrium');
      if (midIdx >= 0) {
        const mx = trackX + (trackW * (midIdx + 0.5)) / zones.length;
        ctx.fillStyle = '#ff4a70';
        ctx.beginPath();
        ctx.moveTo(mx, trackY - 3);
        ctx.lineTo(mx + 3.5, trackY + 2);
        ctx.lineTo(mx, trackY + 7);
        ctx.lineTo(mx - 3.5, trackY + 2);
        ctx.closePath();
        ctx.fill();
      }
      // Boss skull dot on right end
      ctx.fillStyle = '#ff2868';
      ctx.beginPath();
      ctx.arc(trackX + trackW + 4, trackY + 2, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Live player dots
      for (const p of data.players) {
        const pr =
          data.stage.layout === 'climb_elevator'
            ? (data.stage.spawnY - p.y) / Math.max(1, data.stage.spawnY - data.stage.bossGateY)
            : data.stage.layout === 'descent'
              ? (p.y - data.stage.spawnY) / Math.max(1, data.stage.bossGateY - data.stage.spawnY)
              : p.x / Math.max(1, data.stage.bossGateX);
        const pxDot = trackX + trackW * Math.max(0, Math.min(1, pr));
        ctx.fillStyle = p.accentColor;
        ctx.beginPath();
        ctx.arc(pxDot, trackY + 2, p.downed ? 2.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#040a18';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2.3 Crisp non-blocking Area Transition Banner when entering a new Act/Zone
    if (data.areaBanner && !data.activeDialogue) {
      const ab = data.areaBanner;
      const elapsed = ab.maxTimer - ab.timer;
      const alpha = elapsed < 0.25 ? elapsed / 0.25 : ab.timer < 0.4 ? ab.timer / 0.4 : 1;
      const slide = elapsed < 0.25 ? (1 - elapsed / 0.25) * 32 : 0;
      const bw = 276;
      const bh = 46;
      const bx = (LOGICAL_W - bw) * 0.5 + slide;
      const by = 92;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(4, 12, 28, 0.88)';
      this.roundRect(ctx, bx, by, bw, bh, 7);
      ctx.fill();
      ctx.fillStyle = ab.accentColor;
      this.roundRect(ctx, bx, by, 5, bh, 2);
      ctx.fill();
      ctx.strokeStyle = `${ab.accentColor}cc`;
      ctx.lineWidth = 1.4;
      this.roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 7);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = 'bold 9.5px "Consolas", "Courier New", monospace';
      ctx.fillStyle = ab.accentColor;
      ctx.fillText(ab.code, bx + bw * 0.5, by + 6);
      ctx.font = '900 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ab.name, bx + bw * 0.5, by + 17);
      ctx.font = 'bold 9px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#b8e0f8';
      ctx.fillText(ab.subtitle, bx + bw * 0.5, by + 33);
      ctx.restore();
    }

    // 2.5 Boss HP bar across bottom when boss is active & engaged
    const boss = enemies.find((e) => e.kind === 'boss' && !e.dead && e.hp > 0);
    if (boss && (data.bossLocked || data.bossGateTriggered)) {
      const bw = 440;
      const bh = 18;
      const bx = (LOGICAL_W - bw) * 0.5;
      const by = LOGICAL_H - 52;
      ctx.fillStyle = 'rgba(18, 6, 14, 0.88)';
      this.roundRect(ctx, bx, by, bw, bh, 5);
      ctx.fill();
      const ratio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
      const bossLabel = boss.bossName ?? data.bossName ?? 'CRIMSON TITAN';
      const bossColor = boss.bossColor ?? '#ff1e42';
      const bossGlow = boss.bossGlow ?? '#ffb820';
      const phaseTag = boss.phase === 2 ? '  [PHASE 2 // OVERDRIVE]' : boss.enraged ? '  [ENRAGED]' : '';
      const bg = ctx.createLinearGradient(bx, by, bx + bw, by);
      bg.addColorStop(0, bossColor);
      bg.addColorStop(0.65, bossGlow);
      bg.addColorStop(1, '#ffffff');
      ctx.fillStyle = bg;
      this.roundRect(ctx, bx + 3, by + 3, Math.max(4, (bw - 6) * ratio), bh - 6, 3);
      ctx.fill();
      ctx.strokeStyle = `${bossColor}dd`;
      ctx.lineWidth = 1.4;
      this.roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 5);
      ctx.stroke();

      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(
        `${bossLabel}  ${Math.ceil(boss.hp)} / ${boss.maxHp}${phaseTag}`,
        LOGICAL_W * 0.5,
        by + bh * 0.5,
      );
    }

    // 3. Bottom-center compact VANGUARD LINK gauge (skip in 3P radar mode since radar panel has it)
    const hasRadar = data.viewports.some((vp) => vp.kind === 'radar');
    if (!hasRadar) {
      const gaugeW = 240;
      const gaugeH = 16;
      const gx = (LOGICAL_W - gaugeW) * 0.5;
      const gy = LOGICAL_H - 24;
      const ready = data.linkGauge >= 100;
      const pulse = ready ? 0.6 + 0.4 * Math.sin(data.time * 10) : 1;

      ctx.fillStyle = ready ? `rgba(20, 46, 70, ${0.88 * pulse + 0.1})` : 'rgba(6, 14, 30, 0.78)';
      this.roundRect(ctx, gx, gy, gaugeW, gaugeH, 5);
      ctx.fill();

      const fillW = Math.max(0, Math.min(1, data.linkGauge / 100)) * (gaugeW - 6);
      if (fillW > 0) {
        const lg = ctx.createLinearGradient(gx, gy, gx + gaugeW, gy);
        lg.addColorStop(0, '#00f0ff');
        lg.addColorStop(0.5, '#10ffb0');
        lg.addColorStop(1, '#ff38c8');
        ctx.fillStyle = lg;
        this.roundRect(ctx, gx + 3, gy + 3, fillW, gaugeH - 6, 3);
        ctx.fill();
      }
      ctx.strokeStyle = ready ? `rgba(255, 255, 255, ${pulse})` : 'rgba(0, 240, 255, 0.45)';
      ctx.lineWidth = ready ? 2 : 1;
      this.roundRect(ctx, gx + 0.5, gy + 0.5, gaugeW - 1, gaugeH - 1, 5);
      ctx.stroke();

      ctx.font = 'bold 9px "Consolas", "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ready ? '#ffffff' : '#eaf8ff';
      ctx.fillText(
        ready ? '★ LINK READY! [T / I]' : `LINK ${Math.floor(data.linkGauge)}%`,
        LOGICAL_W * 0.5,
        gy + gaugeH * 0.5,
      );
    }

    ctx.restore();
  }

  private renderWeaponBadgePill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    p: PlayerState,
  ): void {
    const keyHint = p.id === 0 ? 'E' : p.id === 1 ? 'L' : 'Y';
    const equipped = p.equippedWeapon ? BOSS_WEAPONS[p.equippedWeapon] : null;
    const pillW = equipped ? 86 : 66;
    const pillH = 14;

    ctx.save();
    ctx.fillStyle = equipped ? 'rgba(34, 12, 6, 0.88)' : 'rgba(6, 14, 30, 0.72)';
    this.roundRect(ctx, x, y, pillW, pillH, 3);
    ctx.fill();
    ctx.strokeStyle = equipped ? equipped.color : 'rgba(160, 200, 230, 0.4)';
    ctx.lineWidth = 1;
    this.roundRect(ctx, x + 0.5, y + 0.5, pillW - 1, pillH - 1, 3);
    ctx.stroke();

    // Mini diamond icon
    ctx.fillStyle = equipped ? equipped.glowColor : '#7da2c4';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 3.5);
    ctx.lineTo(x + 11.5, y + 7);
    ctx.lineTo(x + 8, y + 10.5);
    ctx.lineTo(x + 4.5, y + 7);
    ctx.closePath();
    ctx.fill();

    ctx.font = 'bold 8.5px "Consolas", "Courier New", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = equipped ? '#fff2dc' : '#a8c8e8';
    ctx.fillText(equipped ? equipped.shortName : 'BASE', x + 15, y + 7.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = equipped ? equipped.glowColor : '#7da2c4';
    ctx.fillText(`[${keyHint}]`, x + pillW - 5, y + 7.5);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

import { AssetManager } from './AssetManager';
import { BgmManager, BgmTrackId } from './BgmManager';
import { CameraSystem } from './CameraSystem';
import { CampaignState } from './CampaignState';
import { CombatSystem, Projectile, SlashArc } from './CombatSystem';
import { Enemy, EnemySystem } from './EnemySystem';
import { GamepadInfo, InputManager } from './InputManager';
import { NarrationManager } from './NarrationManager';
import { Player } from './Player';
import { Renderer } from './Renderer';
import { SfxName, SoundManager } from './SoundManager';
import { Stage } from './Stage';
import { getStageConfig, getWorldFinalId, getWorldGrid, getWorldMeta } from './StagesCatalog';
import { StorySystem } from './StorySystem';
import {
  CoopClient,
  idxOf,
  NET_CHARGE_STATES,
  NET_ENEMY_KINDS,
  NET_HEROES,
  NET_PHASES,
  NET_PICKUP_KINDS,
  NET_POSES,
  NET_PROJ_KINDS,
  NET_WEAPONS,
  NET_WORLDS,
  NetEnemyTuple,
  NetEventPacket,
  NetMenuAction,
  NetPackedState,
  NetPickupTuple,
  NetPlayerTuple,
  NetProjectileTuple,
  NetSlashArcTuple,
  NetWarpTuple,
  OnlineStatus,
  restoreEnemyDims,
  restoreProjectileSpec,
} from '../net/CoopClient';
import {
  AreaBannerState,
  FIXED_DT,
  GameDebugHandle,
  GamePhase,
  GameSnapshot,
  HERO_DEFAULT_ORDER,
  HERO_IDS,
  HERO_PROFILES,
  HeroId,
  InputSnapshot,
  LOGICAL_H,
  LOGICAL_W,
  MidBossHudState,
  PickupKind,
  PLAYER_COLOR_PALETTE,
  Rect,
  SplitMode,
  StageId,
  StagePickup,
  UPGRADE_CATALOG,
  UpgradeId,
  WarpEffect,
  WeaponBannerState,
  WeaponId,
  WeaponPickupState,
  WORLD_ORDER,
  WorldId,
} from './types';
import { ALL_WEAPON_IDS, BOSS_WEAPONS, loadUnlockedWeapons, saveUnlockedWeapons, weaponForStage } from './Weapons';

export type EngineStateListener = (snapshot: GameSnapshot) => void;

const HERO_ORDER: readonly HeroId[] = HERO_IDS;
const AUDIO_PREFS_KEY = 'chromeVanguard.audio.v1';

interface AudioPrefs {
  sfx: boolean;
  bgm: boolean;
  voice: boolean;
}

function loadAudioPrefs(): AudioPrefs {
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
      return {
        sfx: parsed.sfx !== false,
        bgm: parsed.bgm !== false,
        voice: parsed.voice !== false,
      };
    }
  } catch {
    // ignore
  }
  return { sfx: true, bgm: true, voice: true };
}

function saveAudioPrefs(prefs: AudioPrefs): void {
  try {
    window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly stage: Stage;
  private readonly input: InputManager;
  private readonly camera: CameraSystem;
  private readonly renderer: Renderer;
  private readonly combat: CombatSystem;
  private readonly enemies: EnemySystem;
  private readonly sound: SoundManager;
  private readonly bgm: BgmManager;
  private readonly narration: NarrationManager;
  private readonly assetManager: AssetManager;
  private readonly campaign: CampaignState;
  private readonly story: StorySystem;
  private readonly coop: CoopClient;
  private netStateAcc = 0;
  private netInputAcc = 0;
  private lastGuestInputKey = '';
  private pendingGuestInput: InputSnapshot | null = null;
  private lastHostEventMs = new Map<string, number>();
  private guestProjectileTrails = new Map<number, Array<{ x: number; y: number }>>();
  private lastSentMetaKey = '';
  private guestUpgrades: UpgradeId[] = [];
  private needsFullSnapshot = true;
  private keyframeTimer = 0;
  private lastSentStageId: StageId | null = null;
  private lastSentPlayers = new Map<number, string>();
  private lastSentEnemies = new Map<number, string>();
  private lastSentProjectiles = new Map<number, string>();

  private players: Player[] = [];
  private warpEffects: WarpEffect[] = [];

  // Starts on the Title Screen (CONTINUE / NEW GAME)
  private phase: GamePhase = 'title';
  private titleCursor: 0 | 1 = 0;
  private titleConfirmNewGame = false;
  private titleConfirmChoice: 0 | 1 = 0;
  private currentStageId: StageId = 'intro';
  private selectedWorldId: WorldId = 'cyber';
  private stageSelectCursor = 0; // index into current world's 3x3 grid (0..8)
  private splitMode: SplitMode = 'vertical';
  private bossLocked = false;
  private bossGateTriggered = false;
  private stageTime = 0;

  // Boss reward weapons
  private unlockedWeapons: WeaponId[] = loadUnlockedWeapons();
  private weaponPickup: WeaponPickupState | null = null;
  private weaponBanner: WeaponBannerState | null = null;
  private lastAcquiredWeapon: WeaponId | null = null;
  /** Countdown to 'clear' phase after boss defeat (null = not pending) */
  private clearDelay: number | null = null;
  private clearAutoReturnTimer: number | null = null;
  private gameOverDelay: number | null = null;
  private allDownRespawnDelay: number | null = null;
  private pickupAutoTimer = 0;
  private midBossLocked = false;
  private midBossDefeated = false;
  private paused = false;
  private pauseCursor = 0;
  private pickups: StagePickup[] = [];
  private nextPickupId = 1;
  private secretHintFired = false;
  private secretRoomVisitedThisRun = false;
  private currentZoneIndex = 0;
  private areaBanner: AreaBannerState | null = null;
  private manualWarpTargetPlayers = new Set<number>();

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private accumulator = 0;
  private fps = 60;
  private fpsFrames = 0;
  private fpsElapsed = 0;
  private lastNotifyTime = 0;
  private stateListener: EngineStateListener | null = null;
  private canvasClickHandler: (e: MouseEvent) => void;
  private gestureUnlockHandler: () => void;
  private selectKeyHandler: (e: KeyboardEvent) => void;

  constructor(canvas: HTMLCanvasElement, onState?: EngineStateListener) {
    this.canvas = canvas;
    this.canvas.width = LOGICAL_W;
    this.canvas.height = LOGICAL_H;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D rendering context');
    }
    this.ctx = ctx;

    this.phase = 'title';
    this.stage = new Stage();
    this.sound = new SoundManager();
    this.bgm = new BgmManager();
    this.narration = new NarrationManager();
    const audioPrefs = loadAudioPrefs();
    this.sound.setMuted(!audioPrefs.sfx);
    this.bgm.setEnabled(audioPrefs.bgm);
    this.narration.setEnabled(audioPrefs.voice);
    this.sound.onUnlock(() => {
      const ctx = this.sound.getContext();
      if (ctx) {
        this.bgm.attach(ctx, this.sound.getNoiseBuffer());
      }
    });
    this.narration.setOnSpeakingChange((speaking) => {
      this.bgm.setDucked(speaking);
    });
    this.input = new InputManager(() => this.sound.unlock());
    this.camera = new CameraSystem();
    this.renderer = new Renderer();
    this.combat = new CombatSystem();
    this.combat.setOnWeaknessHit(() => this.sound.play('weaknessHit'));
    this.campaign = new CampaignState();
    this.titleCursor = this.hasSaveData() ? 0 : 1;
    this.story = new StorySystem();
    this.story.setSpeechCallbacks(
      (line, kind) => {
        if (kind === 'cutscene') {
          this.narration.speakLine(line);
        } else {
          // Non-blocking radio comms use a crisp comm beep so BGM stays audible
          this.sound.play('uiMove');
        }
      },
      () => this.narration.stop(),
    );
    const initCfg = getStageConfig(this.currentStageId);
    this.stage.buildForStage(initCfg);
    this.enemies = new EnemySystem(this.stage, initCfg);
    this.assetManager = new AssetManager();
    this.renderer.setAssetManager(this.assetManager);
    void this.assetManager.init();
    this.stateListener = onState ?? null;

    this.gestureUnlockHandler = () => {
      this.sound.unlock();
    };
    window.addEventListener('pointerdown', this.gestureUnlockHandler, { passive: true });
    window.addEventListener('keydown', this.gestureUnlockHandler, { passive: true });

    this.canvasClickHandler = (e: MouseEvent) => this.handleCanvasClick(e);
    this.canvas.addEventListener('click', this.canvasClickHandler);

    this.selectKeyHandler = (e: KeyboardEvent) => this.handlePhaseKey(e);
    window.addEventListener('keydown', this.selectKeyHandler);

    // Default setup: 2P active (1P=RAY, 2P=AXEL; 3P=IRIS, 4P=RAY when enabled)
    this.coop = new CoopClient();
    this.coop.setHandlers({
      onStatus: (status) => this.handleOnlineStatus(status),
      onGuestInput: (slot, input) => {
        if (this.coop.isHost()) {
          this.input.setRemoteInput(slot, input);
        }
      },
      onGuestMenuAction: (slot, action) => this.handleGuestMenuAction(slot, action),
      onState: (snapshot) => {
        if (this.coop.isGuest()) {
          this.applyHostSnapshot(snapshot);
        }
      },
      onEvent: (event) => {
        if (this.coop.isGuest()) {
          this.applyHostEvent(event);
        }
      },
      onHostLeft: (message) => {
        this.input.clearAllRemoteInputs();
        this.story.showRadio(
          {
            speaker: 'hq',
            speakerName: 'ONLINE',
            text: message,
            accentColor: '#ff5a5a',
          },
          4.0,
        );
      },
    });
    this.setPlayerCount(2);
    this.syncBgmTrack();
    this.exposeDebugHandle();
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.emitState();
    const tick = (nowMs: number) => {
      const rawDt = (nowMs - this.lastFrameMs) / 1000;
      this.lastFrameMs = nowMs;
      const clampedDt = Math.min(rawDt, 0.05);

      this.fpsFrames++;
      this.fpsElapsed += clampedDt;
      if (this.fpsElapsed >= 0.5) {
        this.fps = Math.round(this.fpsFrames / this.fpsElapsed);
        this.fpsFrames = 0;
        this.fpsElapsed = 0;
      }

      try {
        this.accumulator += clampedDt;
        while (this.accumulator >= FIXED_DT) {
          this.fixedUpdate(FIXED_DT);
          this.accumulator -= FIXED_DT;
        }

        this.render();

        if (nowMs - this.lastNotifyTime > 120) {
          this.lastNotifyTime = nowMs;
          this.emitState();
        }
      } catch (err) {
        console.error('[GameEngine tick error]', err);
      }

      if (this.rafId !== null) {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.dispose();
    this.canvas.removeEventListener('click', this.canvasClickHandler);
    window.removeEventListener('pointerdown', this.gestureUnlockHandler);
    window.removeEventListener('keydown', this.gestureUnlockHandler);
    window.removeEventListener('keydown', this.selectKeyHandler);
    this.bgm.dispose();
    this.narration.stop();
  }

  public isMuted(): boolean {
    return this.sound.isMuted();
  }

  public isBgmEnabled(): boolean {
    return this.bgm.isEnabled();
  }

  public isVoiceEnabled(): boolean {
    return this.narration.isEnabled();
  }

  private persistAudioPrefs(): void {
    saveAudioPrefs({
      sfx: !this.sound.isMuted(),
      bgm: this.bgm.isEnabled(),
      voice: this.narration.isEnabled(),
    });
  }

  public getAssetManager(): AssetManager {
    return this.assetManager;
  }

  public getInputManager(): InputManager {
    return this.input;
  }

  public getCoopClient(): CoopClient {
    return this.coop;
  }

  public getOnlineStatus(): OnlineStatus {
    return this.coop.getStatus();
  }

  private getOnlineFocusPlayerId(): number | null {
    return this.coop.isOnline() ? this.coop.getSlot() : null;
  }

  private playSfx(name: SfxName): void {
    this.sound.play(name);
    if (this.coop.isHost() && this.coop.getPeerCount() > 0) {
      const now = performance.now();
      const prev = this.lastHostEventMs.get(name) ?? 0;
      if (now - prev >= 45) {
        this.lastHostEventMs.set(name, now);
        this.coop.sendEvent({ kind: 'sfx', sound: name });
      }
    }
  }

  private resetDeltaCache(): void {
    this.lastSentPlayers.clear();
    this.lastSentEnemies.clear();
    this.lastSentProjectiles.clear();
    this.lastSentStageId = null;
    this.needsFullSnapshot = true;
    this.keyframeTimer = 0;
  }

  private sendHostState(forceFull = false): void {
    if (!this.coop.isHost()) return;
    const snap = this.buildWorldSnapshot(forceFull);
    const ok = this.coop.sendState(snap);
    if (!ok) {
      // Drop detected (e.g. bufferedAmount backpressure) -> force full keyframe next tick
      this.needsFullSnapshot = true;
    }
  }

  private handleOnlineStatus(status: OnlineStatus): void {
    if (!status.connected || status.role === 'offline') {
      this.input.clearAllRemoteInputs();
      this.pendingGuestInput = null;
      this.guestProjectileTrails.clear();
      this.resetDeltaCache();
      this.camera.update(
        this.players,
        this.stage,
        this.splitMode,
        this.bossLocked,
        FIXED_DT,
        this.getActiveLockedArenaRect(),
        null,
      );
      this.emitState();
      return;
    }

    if (status.role === 'host') {
      const maxSlot = status.slots.reduce((m, s) => Math.max(m, s), 0);
      if (this.players.length < maxSlot + 1) {
        this.setPlayerCount(maxSlot + 1);
      }
      // Clear remote input memory for slots that disconnected
      const activeSlots = new Set(status.slots);
      for (let s = 1; s < 4; s++) {
        if (!activeSlots.has(s)) {
          this.input.clearRemoteInput(s);
        }
      }
      this.resetDeltaCache();
      this.syncOnlineMeta(true);
      this.sendHostState(true);
    }

    this.camera.update(
      this.players,
      this.stage,
      this.splitMode,
      this.bossLocked,
      FIXED_DT,
      this.getActiveLockedArenaRect(),
      this.getOnlineFocusPlayerId(),
    );
    this.emitState();
  }

  private handleGuestMenuAction(slot: number, msg: NetMenuAction): void {
    if (!this.coop.isHost()) return;
    if (this.phase === 'select') {
      if (slot >= this.players.length) {
        this.setPlayerCount(slot + 1);
      }
      if (msg.action === 'hero_prev') this.cyclePlayerHero(slot, -1);
      else if (msg.action === 'hero_next') this.cyclePlayerHero(slot, 1);
      else if (msg.action === 'color_prev') this.cyclePlayerColor(slot, -1);
      else if (msg.action === 'color_next') this.cyclePlayerColor(slot, 1);
      this.syncOnlineMeta(true);
      this.sendHostState(true);
    }
  }

  private syncOnlineMeta(force = false): void {
    if (!this.coop.isHost() || this.coop.getPeerCount() === 0) return;
    const key = [
      this.unlockedWeapons.join(','),
      this.campaign.unlockedUpgrades.join(','),
      this.areaBanner ? `${this.areaBanner.code}:${this.areaBanner.name}` : '',
      this.weaponBanner ? `${this.weaponBanner.weaponId}:${this.weaponBanner.text}` : '',
    ].join('|');
    if (!force && key === this.lastSentMetaKey) return;
    this.lastSentMetaKey = key;
    this.coop.sendEvent({
      kind: 'meta',
      unlockedWeapons: [...this.unlockedWeapons],
      unlockedUpgrades: [...this.campaign.unlockedUpgrades],
      areaBanner: this.areaBanner ? { ...this.areaBanner } : null,
      weaponBanner: this.weaponBanner ? { ...this.weaponBanner } : null,
    });
  }

  private diffTuples<T extends [number, ...unknown[]]>(
    items: T[],
    prevMap: Map<number, string>,
  ): { updated: T[]; removed: number[]; nextMap: Map<number, string> } {
    const nextMap = new Map<number, string>();
    const updated: T[] = [];
    for (const item of items) {
      const id = item[0];
      const sig = item.join(',');
      nextMap.set(id, sig);
      if (prevMap.get(id) !== sig) {
        updated.push(item);
      }
    }
    const removed: number[] = [];
    for (const id of prevMap.keys()) {
      if (!nextMap.has(id)) {
        removed.push(id);
      }
    }
    return { updated, removed, nextMap };
  }

  private buildWorldSnapshot(forceFull = false): NetPackedState {
    const r1 = (n: number): number => Math.round(n * 10) / 10;
    const r2 = (n: number): number => Math.round(n * 100) / 100;

    let stateFlags = 0;
    if (this.paused) stateFlags |= 1 << 0;
    if (this.bossLocked) stateFlags |= 1 << 1;
    if (this.midBossLocked) stateFlags |= 1 << 2;
    if (this.bossGateTriggered) stateFlags |= 1 << 3;

    const pl: NetPlayerTuple[] = this.players.map((p): NetPlayerTuple => {
      let flags = 0;
      if (p.facing === 1) flags |= 1 << 0;
      if (p.grounded) flags |= 1 << 1;
      if (p.downed) flags |= 1 << 2;
      const weaponIdx = p.equippedWeapon ? idxOf(NET_WEAPONS, p.equippedWeapon, -1) : -1;
      return [
        p.id,
        idxOf(NET_HEROES, p.heroId),
        p.colorIndex,
        r1(p.x),
        r1(p.y),
        r1(p.vx),
        r1(p.vy),
        flags,
        Math.round(p.hp),
        p.lives,
        idxOf(NET_POSES, p.pose),
        weaponIdx,
        p.warpTargetId,
        r1(p.downedTimer),
        r1(p.reviveProgress),
        r1(p.invulnTimer),
        r1(p.hoverTimer),
        r1(p.dashTimer),
        r1(p.attackTimer),
        r1(p.chargeTime),
        r1(p.warpCooldown),
        r1(p.warpStrikeTimer),
      ];
    });

    const en: NetEnemyTuple[] = this.enemies.enemies
      .filter((e) => !e.dead && (e.active || e.kind === 'boss' || e.kind === 'miniboss'))
      .slice(0, 48)
      .map((e): NetEnemyTuple => {
        let flags = 0;
        if (e.facing === 1) flags |= 1 << 0;
        if (e.targetable) flags |= 1 << 1;
        if (e.shieldFront) flags |= 1 << 2;
        if (e.enraged) flags |= 1 << 3;
        if (e.phase === 2) flags |= 1 << 4;
        if (e.chargeState) flags |= idxOf(NET_CHARGE_STATES, e.chargeState) << 5;

        const base: NetEnemyTuple = [
          e.id,
          idxOf(NET_ENEMY_KINDS, e.kind),
          r1(e.x),
          r1(e.y),
          r1(e.vx),
          r1(e.vy),
          Math.round(e.hp),
          flags,
          r1(e.hitFlashTimer),
        ];

        if (e.kind === 'sniper' && (e.aimTimer ?? 0) > 0) {
          base.push([r1(e.aimTimer ?? 0), r1(e.aimTargetX ?? e.x), r1(e.aimTargetY ?? e.y)]);
        } else if (e.kind === 'miniboss') {
          base.push([Math.round(e.maxHp), idxOf(NET_HEROES, e.minibossHeroId ?? 'kai')]);
        } else if (e.kind === 'boss') {
          base.push([Math.round(e.maxHp)]);
        }
        return base;
      });

    const pr: NetProjectileTuple[] = this.combat.projectiles.slice(0, 64).map((proj): NetProjectileTuple => {
      let flags = 0;
      if (proj.facing === 1) flags |= 1 << 0;
      if (proj.warpStrike) flags |= 1 << 1;
      if (proj.deflected) flags |= 1 << 2;
      flags |= (Math.min(3, Math.max(0, Math.round(proj.chargeLevel))) & 3) << 3;
      return [
        proj.id,
        idxOf(NET_PROJ_KINDS, proj.kind),
        proj.ownerId,
        r1(proj.x),
        r1(proj.y),
        r1(proj.vx),
        r1(proj.vy),
        flags,
      ];
    });

    const isFull =
      forceFull ||
      this.needsFullSnapshot ||
      this.lastSentStageId !== this.currentStageId ||
      this.keyframeTimer >= 1.5 ||
      this.phase !== 'playing';

    const out: NetPackedState = {
      p: idxOf(NET_PHASES, this.phase),
      s: this.currentStageId,
      w: idxOf(NET_WORLDS, this.selectedWorldId),
      sc: this.stageSelectCursor,
      t: r1(this.stageTime),
      f: stateFlags,
      lg: r1(this.combat.getLinkGauge()),
    };

    if (isFull) {
      out.pl = pl;
      out.en = en;
      out.pr = pr;
      this.lastSentPlayers = this.diffTuples(pl, new Map()).nextMap;
      this.lastSentEnemies = this.diffTuples(en, new Map()).nextMap;
      this.lastSentProjectiles = this.diffTuples(pr, new Map()).nextMap;
      this.lastSentStageId = this.currentStageId;
      this.needsFullSnapshot = false;
      this.keyframeTimer = 0;
    } else {
      out.d = 1;
      const dp = this.diffTuples(pl, this.lastSentPlayers);
      const de = this.diffTuples(en, this.lastSentEnemies);
      const dpr = this.diffTuples(pr, this.lastSentProjectiles);
      this.lastSentPlayers = dp.nextMap;
      this.lastSentEnemies = de.nextMap;
      this.lastSentProjectiles = dpr.nextMap;
      if (dp.updated.length > 0) out.pl = dp.updated;
      if (dp.removed.length > 0) out.plr = dp.removed;
      if (de.updated.length > 0) out.en = de.updated;
      if (de.removed.length > 0) out.enr = de.removed;
      if (dpr.updated.length > 0) out.pr = dpr.updated;
      if (dpr.removed.length > 0) out.prr = dpr.removed;
    }

    if (this.enemies.bossWarningTimer > 0) out.bw = r1(this.enemies.bossWarningTimer);
    if (this.combat.linkBurst) out.lb = { ...this.combat.linkBurst };
    if (this.weaponPickup) out.wp = { ...this.weaponPickup };
    if (this.clearAutoReturnTimer !== null) out.cr = r1(this.clearAutoReturnTimer);

    if (this.combat.slashArcs.length > 0) {
      out.sa = this.combat.slashArcs.slice(0, 16).map((sa): NetSlashArcTuple => {
        let flags = 0;
        if (sa.facing === 1) flags |= 1 << 0;
        if (sa.warpStrike) flags |= 1 << 1;
        flags |= (Math.min(3, Math.max(0, Math.round(sa.chargeLevel))) & 3) << 2;
        return [
          sa.id,
          sa.ownerId,
          idxOf(NET_HEROES, sa.heroId),
          r1(sa.x),
          r1(sa.y),
          Math.round(sa.radius),
          r2(sa.startAngle),
          r2(sa.endAngle),
          r2(sa.life),
          r2(sa.maxLife),
          flags,
        ];
      });
    }

    if (this.pickups.length > 0) {
      out.pk = this.pickups.map((pk): NetPickupTuple => [
        pk.id,
        idxOf(NET_PICKUP_KINDS, pk.kind),
        r1(pk.x),
        r1(pk.y),
        r1(pk.vy),
        r1(pk.age),
      ]);
    }

    if (this.warpEffects.length > 0) {
      out.wf = this.warpEffects.map((wf): NetWarpTuple => [
        r1(wf.x),
        r1(wf.y),
        wf.accentColor,
        r2(wf.life),
        r2(wf.maxLife),
        wf.kind === 'arrive' ? 1 : 0,
      ]);
    }

    return out;
  }

  private applyHostEvent(ev: NetEventPacket): void {
    if (ev.kind === 'sfx' && ev.sound) {
      this.sound.play(ev.sound);
    } else if (ev.kind === 'popup' && ev.x !== undefined && ev.y !== undefined && ev.text) {
      this.combat.spawnPopup(ev.x, ev.y, ev.text, ev.color ?? '#ffffff', ev.scale ?? 1.0, 'damage');
    } else if (ev.kind === 'ring' && ev.x !== undefined && ev.y !== undefined) {
      this.combat.spawnRing(ev.x, ev.y, ev.radius ?? 40, ev.color ?? '#00f0ff', ev.life ?? 0.4);
    } else if (ev.kind === 'meta') {
      if (ev.unlockedWeapons) this.unlockedWeapons = [...ev.unlockedWeapons];
      if (ev.unlockedUpgrades) {
        this.guestUpgrades = [...ev.unlockedUpgrades];
        for (const p of this.players) {
          p.applyUpgrades(this.guestUpgrades);
        }
      }
      if (ev.areaBanner !== undefined) this.areaBanner = ev.areaBanner;
      if (ev.weaponBanner !== undefined) this.weaponBanner = ev.weaponBanner;
      this.emitState();
    }
  }

  private applyHostSnapshot(snap: NetPackedState): void {
    if (snap.s !== this.currentStageId) {
      this.currentStageId = snap.s;
      const cfg = getStageConfig(snap.s);
      this.stage.buildForStage(cfg);
      this.enemies.loadStage(this.stage, cfg);
      this.combat.reset();
      this.guestProjectileTrails.clear();
    }

    const cfg = getStageConfig(this.currentStageId);
    this.phase = NET_PHASES[snap.p] ?? 'playing';
    this.selectedWorldId = NET_WORLDS[snap.w] ?? 'cyber';
    this.stageSelectCursor = snap.sc;
    if (Math.abs(snap.t - this.stageTime) > 0.25) {
      this.stageTime = snap.t;
    }
    this.paused = (snap.f & (1 << 0)) !== 0;
    this.bossLocked = (snap.f & (1 << 1)) !== 0;
    this.midBossLocked = (snap.f & (1 << 2)) !== 0;
    this.bossGateTriggered = (snap.f & (1 << 3)) !== 0;
    this.enemies.bossWarningTimer = snap.bw ?? 0;
    this.combat.linkGauge = snap.lg;
    this.combat.linkBurst = snap.lb ?? null;
    this.weaponPickup = snap.wp ?? null;
    this.clearAutoReturnTimer = snap.cr ?? null;

    this.pickups = (snap.pk ?? []).map((t): StagePickup => ({
      id: t[0],
      kind: NET_PICKUP_KINDS[t[1]] ?? 'hp_small',
      x: t[2],
      y: t[3],
      vy: t[4],
      age: t[5],
      collected: false,
    }));

    this.warpEffects = (snap.wf ?? []).map((t): WarpEffect => ({
      x: t[0],
      y: t[1],
      accentColor: t[2],
      life: t[3],
      maxLife: t[4],
      kind: t[5] === 1 ? 'arrive' : 'depart',
    }));

    const isDelta = snap.d === 1;

    // Sync players (Full replaces list; Delta removes plr & upserts pl)
    const applyPlayerTuple = (sp: NetPlayerTuple, target?: Player): Player => {
      const id = sp[0];
      const heroId = NET_HEROES[sp[1]] ?? 'ray';
      const colorIndex = sp[2];
      const x = sp[3];
      const y = sp[4];
      const flags = sp[7];
      const weaponIdx = sp[11];

      let p = target;
      if (!p) {
        p = new Player(id, heroId, x, y);
        p.applyUpgrades(this.guestUpgrades);
      } else {
        if (p.heroId !== heroId) {
          p.setHero(heroId);
          p.applyUpgrades(this.guestUpgrades);
        }
        if (p.colorIndex !== colorIndex) p.setColorIndex(colorIndex);
        if (Math.hypot(x - p.x, y - p.y) > 160) {
          p.x = x;
          p.y = y;
        } else {
          p.x += (x - p.x) * 0.65;
          p.y += (y - p.y) * 0.65;
        }
      }
      if (p.colorIndex !== colorIndex) p.setColorIndex(colorIndex);
      p.vx = sp[5];
      p.vy = sp[6];
      p.facing = (flags & (1 << 0)) !== 0 ? 1 : -1;
      p.grounded = (flags & (1 << 1)) !== 0;
      p.downed = (flags & (1 << 2)) !== 0;
      p.hp = sp[8];
      p.lives = sp[9];
      p.pose = NET_POSES[sp[10]] ?? 'idle';
      p.equippedWeapon = weaponIdx >= 0 ? (NET_WEAPONS[weaponIdx] ?? null) : null;
      p.warpTargetId = sp[12];
      p.downedTimer = sp[13];
      p.reviveProgress = sp[14];
      p.invulnTimer = sp[15];
      p.hoverTimer = sp[16];
      p.dashTimer = sp[17];
      p.attackTimer = sp[18];
      p.chargeTime = sp[19];
      p.warpCooldown = sp[20];
      p.warpStrikeTimer = sp[21];
      return p;
    };

    if (!isDelta) {
      const plList = snap.pl ?? [];
      const prevById = new Map<number, Player>();
      for (const p of this.players) prevById.set(p.id, p);
      this.players = plList.map((sp) => applyPlayerTuple(sp, prevById.get(sp[0])));
    } else {
      if (snap.plr && snap.plr.length > 0) {
        const drop = new Set(snap.plr);
        this.players = this.players.filter((p) => !drop.has(p.id));
      }
      for (const sp of snap.pl ?? []) {
        const idx = this.players.findIndex((p) => p.id === sp[0]);
        if (idx >= 0) {
          applyPlayerTuple(sp, this.players[idx]);
        } else {
          this.players.push(applyPlayerTuple(sp));
          this.players.sort((a, b) => a.id - b.id);
        }
      }
    }

    // Sync enemies by id (Full replaces list; Delta removes enr & upserts en)
    const unpackEnemyTuple = (se: NetEnemyTuple, existing?: Enemy): Enemy => {
      const id = se[0];
      const kind = NET_ENEMY_KINDS[se[1]] ?? 'trooper';
      const x = se[2];
      const y = se[3];
      const flags = se[7];
      const extra = se[9];
      const dims = restoreEnemyDims(kind, Boolean(cfg.isWorldFinal));

      let e = existing;
      if (!e) {
        e = {
          id,
          kind,
          x,
          y,
          vx: se[4],
          vy: se[5],
          width: dims.width,
          height: dims.height,
          hp: se[6],
          maxHp: dims.defaultMaxHp,
          baseMaxHp: dims.defaultMaxHp,
          facing: (flags & (1 << 0)) !== 0 ? 1 : -1,
          active: true,
          dead: false,
          targetable: (flags & (1 << 1)) !== 0,
          hitFlashTimer: se[8],
          spawnX: x,
          spawnY: y,
          patrolMinX: x - 100,
          patrolMaxX: x + 100,
          fireCooldown: 1,
          animTime: 0,
          hoverBaseY: y,
          hoverPhase: 0,
          takeDamage: () => false,
        };
      } else {
        if (Math.hypot(x - e.x, y - e.y) > 140) {
          e.x = x;
          e.y = y;
        } else {
          e.x += (x - e.x) * 0.65;
          e.y += (y - e.y) * 0.65;
        }
      }
      e.vx = se[4];
      e.vy = se[5];
      e.width = dims.width;
      e.height = dims.height;
      e.hp = se[6];
      e.facing = (flags & (1 << 0)) !== 0 ? 1 : -1;
      e.active = true;
      e.dead = false;
      e.targetable = (flags & (1 << 1)) !== 0;
      e.shieldFront = (flags & (1 << 2)) !== 0;
      e.enraged = (flags & (1 << 3)) !== 0;
      e.phase = (flags & (1 << 4)) !== 0 ? 2 : 1;
      e.chargeState = NET_CHARGE_STATES[(flags >> 5) & 3] ?? 'idle';
      e.hitFlashTimer = se[8];

      if (kind === 'sniper') {
        if (extra && extra.length >= 3) {
          e.aimTimer = extra[0];
          e.aimTargetX = extra[1];
          e.aimTargetY = extra[2];
        } else {
          e.aimTimer = 0;
        }
      } else if (kind === 'miniboss') {
        e.maxHp = extra && extra[0] ? extra[0] : dims.defaultMaxHp;
        e.minibossHeroId = extra && extra[1] !== undefined ? (NET_HEROES[extra[1]] ?? 'kai') : (cfg.midBossHero ?? 'kai');
        e.minibossName = cfg.midBossName ?? 'DARK RIVAL';
      } else if (kind === 'boss') {
        e.maxHp = extra && extra[0] ? extra[0] : cfg.bossHp;
        e.bossArchetype = cfg.bossArchetype;
        e.bossName = cfg.bossName;
        e.bossColor = cfg.bossColor;
        e.bossGlow = cfg.bossGlow;
      } else {
        e.maxHp = dims.defaultMaxHp;
      }
      return e;
    };

    const existingById = new Map<number, Enemy>();
    for (const e of this.enemies.enemies) existingById.set(e.id, e);
    if (!isDelta) {
      this.enemies.enemies = (snap.en ?? []).map((se) => unpackEnemyTuple(se, existingById.get(se[0])));
    } else {
      for (const remId of snap.enr ?? []) existingById.delete(remId);
      for (const se of snap.en ?? []) {
        existingById.set(se[0], unpackEnemyTuple(se, existingById.get(se[0])));
      }
      this.enemies.enemies = Array.from(existingById.values());
    }
    this.enemies.boss = this.enemies.enemies.find((e) => e.kind === 'boss') ?? null;

    // Sync projectiles (Full replaces list; Delta removes prr & upserts pr)
    const unpackProjectileTuple = (sp: NetProjectileTuple): Projectile => {
      const id = sp[0];
      const kind = NET_PROJ_KINDS[sp[1]] ?? 'ray_wave';
      const ownerId = sp[2];
      const x = sp[3];
      const y = sp[4];
      const flags = sp[7];
      const chargeLevel = (flags >> 3) & 3;
      const spec = restoreProjectileSpec(kind, chargeLevel, this.players[ownerId]?.accentColor);

      let trail = this.guestProjectileTrails.get(id);
      if (!trail) {
        trail = [];
        this.guestProjectileTrails.set(id, trail);
      }
      trail.push({ x, y });
      if (trail.length > 6) trail.shift();
      return {
        id,
        owner: spec.owner,
        ownerId,
        heroId: spec.heroId,
        weaponId: spec.weaponId,
        kind,
        x,
        y,
        vx: sp[5],
        vy: sp[6],
        width: spec.width,
        height: spec.height,
        facing: (flags & (1 << 0)) !== 0 ? 1 : -1,
        damage: 0,
        pierce: false,
        pierceLeft: 0,
        life: 1,
        maxLife: 1,
        color: spec.color,
        accentColor: spec.accentColor,
        warpStrike: (flags & (1 << 1)) !== 0,
        chargeLevel,
        hitIds: new Set<number>(),
        homing: false,
        homingSpeed: 0,
        homingTurnRate: 0,
        wavePhase: 0,
        baseY: y,
        trail,
        deflected: (flags & (1 << 2)) !== 0,
      };
    };

    if (!isDelta) {
      const nextProjs = (snap.pr ?? []).map(unpackProjectileTuple);
      const aliveIds = new Set(nextProjs.map((pr) => pr.id));
      for (const id of this.guestProjectileTrails.keys()) {
        if (!aliveIds.has(id)) this.guestProjectileTrails.delete(id);
      }
      this.combat.projectiles = nextProjs;
    } else {
      const projMap = new Map<number, Projectile>();
      for (const pr of this.combat.projectiles) projMap.set(pr.id, pr);
      for (const remId of snap.prr ?? []) {
        projMap.delete(remId);
        this.guestProjectileTrails.delete(remId);
      }
      for (const sp of snap.pr ?? []) {
        projMap.set(sp[0], unpackProjectileTuple(sp));
      }
      this.combat.projectiles = Array.from(projMap.values());
    }

    // Sync slash arcs, restoring colors from HERO_PROFILES & player accent
    this.combat.slashArcs = (snap.sa ?? []).map((sa): SlashArc => {
      const ownerId = sa[1];
      const heroId = NET_HEROES[sa[2]] ?? 'ray';
      const flags = sa[10];
      return {
        id: sa[0],
        ownerId,
        heroId,
        x: sa[3],
        y: sa[4],
        radius: sa[5],
        facing: (flags & (1 << 0)) !== 0 ? 1 : -1,
        startAngle: sa[6],
        endAngle: sa[7],
        damage: 0,
        life: sa[8],
        maxLife: sa[9],
        color: HERO_PROFILES[heroId].color,
        accentColor: this.players[ownerId]?.accentColor ?? HERO_PROFILES[heroId].color,
        warpStrike: (flags & (1 << 1)) !== 0,
        chargeLevel: (flags >> 2) & 3,
        canDeflect: false,
        hitIds: new Set<number>(),
      };
    });

    this.syncBgmTrack();
    this.emitState();
  }

  public toggleMute(): boolean {
    this.sound.unlock();
    const muted = this.sound.toggleMute();
    this.persistAudioPrefs();
    this.emitState();
    return muted;
  }

  public toggleBgm(): boolean {
    this.sound.unlock();
    const enabled = this.bgm.toggle();
    this.persistAudioPrefs();
    this.emitState();
    return enabled;
  }

  public toggleVoice(): boolean {
    this.sound.unlock();
    const enabled = this.narration.toggle();
    this.persistAudioPrefs();
    this.emitState();
    return enabled;
  }

  private resolveBgmTrack(): BgmTrackId {
    switch (this.phase) {
      case 'title':
        return 'title';
      case 'select':
      case 'stage_select':
        return 'select';
      case 'clear':
        return 'victory';
      case 'gameover':
        return 'gameover';
      case 'ending':
        return 'ending';
      case 'playing': {
        const cfg = getStageConfig(this.currentStageId);
        if (this.bossLocked || this.bossGateTriggered) {
          if (cfg.isWorldFinal) {
            return this.enemies.boss?.phase === 2 ? 'final_boss_p2' : 'final_boss';
          }
          return 'boss';
        }
        if (cfg.worldId === 'sky') return 'stage_sky';
        if (cfg.worldId === 'ocean') return 'stage_ocean';
        if (cfg.worldId === 'space') return 'stage_space';
        if (
          this.currentStageId === 'cryo' ||
          this.currentStageId === 'gravity' ||
          this.currentStageId === 'hydro'
        ) {
          return 'stage_cool';
        }
        if (
          this.currentStageId === 'magma' ||
          this.currentStageId === 'solar' ||
          this.currentStageId === 'venom' ||
          this.currentStageId === 'final'
        ) {
          return 'stage_heat';
        }
        return 'stage_cyber';
      }
    }
  }

  private syncBgmTrack(): void {
    const next = this.resolveBgmTrack();
    if (this.bgm.getCurrentTrack() !== next) {
      this.bgm.playTrack(next);
    }
  }

  private hasSaveData(): boolean {
    return (
      this.campaign.introCleared ||
      this.campaign.clearedStages.length > 0 ||
      this.unlockedWeapons.length > 0
    );
  }

  public startContinue(): void {
    this.sound.unlock();
    if (!this.hasSaveData()) return;
    this.titleConfirmNewGame = false;
    this.sound.play('uiConfirm');
    this.setPhase('select');
  }

  public startNewGame(force = false): void {
    this.sound.unlock();
    if (this.hasSaveData() && !force) {
      this.titleConfirmNewGame = true;
      this.titleConfirmChoice = 0;
      this.sound.play('uiMove');
      this.emitState();
      return;
    }
    this.campaign.resetCampaign();
    this.lockAllWeapons();
    this.lastAcquiredWeapon = null;
    this.weaponPickup = null;
    this.weaponBanner = null;
    this.stageSelectCursor = 0;
    this.currentStageId = 'intro';
    this.titleConfirmNewGame = false;
    this.sound.play('uiConfirm');
    this.setPhase('select');
  }

  public togglePause(): void {
    if (this.phase !== 'playing' || this.story.isCutsceneActive()) return;
    this.paused = !this.paused;
    this.pauseCursor = 0;
    this.bgm.setDucked(this.paused);
    this.sound.play('uiMove');
    this.emitState();
  }

  private activatePauseOption(choice: number): void {
    if (choice === 0) {
      this.paused = false;
      this.bgm.setDucked(false);
      this.sound.play('uiConfirm');
      this.emitState();
    } else if (choice === 1) {
      this.paused = false;
      this.bgm.setDucked(false);
      this.restartStage();
    } else if (choice === 2) {
      // CRITICAL GUARD: On tutorial stage before clearing it, NEVER allow jumping to 8-boss stage_select!
      this.paused = false;
      this.bgm.setDucked(false);
      this.setPhase(this.campaign.introCleared ? 'stage_select' : 'select');
    } else if (choice === 3) {
      this.paused = false;
      this.bgm.setDucked(false);
      this.setPhase('title');
    }
  }

  public setPhase(phase: GamePhase): void {
    this.sound.unlock();
    this.paused = false;
    this.bgm.setDucked(false);
    this.clearAutoReturnTimer = null;
    this.phase = phase;
    if (phase === 'title') {
      this.titleConfirmNewGame = false;
      this.titleCursor = this.hasSaveData() ? 0 : 1;
      this.sound.play('uiMove');
    } else if (phase === 'playing') {
      this.sound.play('uiConfirm');
      this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    } else if (phase === 'stage_select') {
      if (this.stageSelectCursor === 4 && !this.campaign.isWorldFinalUnlocked(this.selectedWorldId)) {
        this.stageSelectCursor = 0;
      }
      this.sound.play('uiConfirm');
      this.maybeTriggerOmegaAwakening();
    } else if (phase === 'gameover') {
      this.sound.play('bossAlarm');
      this.narration.announce('ミッション失敗。緊急撤退します。', 'hq');
    } else {
      this.sound.play('uiMove');
    }
    this.syncBgmTrack();
    this.emitState();
  }

  public startFromSquadSelect(): void {
    this.sound.unlock();
    if (!this.campaign.introCleared) {
      this.selectStage('intro');
    } else {
      this.setPhase('stage_select');
    }
  }

  public selectStage(id: StageId): void {
    this.sound.unlock();
    const cfg = getStageConfig(id);
    this.currentStageId = id;
    this.selectedWorldId = cfg.worldId;
    const gridIdx = getWorldGrid(cfg.worldId).indexOf(id);
    if (gridIdx >= 0) this.stageSelectCursor = gridIdx;

    this.stage.buildForStage(cfg);
    this.enemies.loadStage(this.stage, cfg);
    this.enemies.setPlayerCountScaling(this.players.length);
    this.combat.reset();
    this.resetDeltaCache();
    this.story.resetStageTriggers();
    this.bossLocked = false;
    this.bossGateTriggered = false;
    this.paused = false;
    this.bgm.setDucked(false);
    this.weaponPickup = null;
    this.weaponBanner = null;
    this.lastAcquiredWeapon = null;
    this.clearDelay = null;
    this.clearAutoReturnTimer = null;
    this.gameOverDelay = null;
    this.allDownRespawnDelay = null;
    this.midBossLocked = false;
    this.midBossDefeated = false;
    this.warpEffects = [];
    this.input.spreadMode = false;
    this.secretHintFired = false;
    this.secretRoomVisitedThisRun = false;
    this.manualWarpTargetPlayers.clear();
    this.currentZoneIndex = 0;
    this.areaBanner = null;
    if (this.stage.zones.length > 1) {
      const z0 = this.stage.zones[0];
      this.areaBanner = {
        code: z0.code,
        name: z0.name,
        subtitle: z0.subtitle,
        accentColor: cfg.theme.accentColor,
        timer: 2.6,
        maxTimer: 2.6,
      };
    }
    this.syncPlayerUpgrades();
    this.spawnInitialStagePickups();

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.downed) p.revive();
      p.lives = p.startingLives;
      p.x = this.stage.spawnX + i * 52;
      p.y = this.stage.spawnY;
      p.vx = 0;
      p.vy = 0;
      p.hp = p.maxHp;
      p.invulnTimer = 1;
      p.warpCooldown = 0;
      p.chargeTime = 0;
      p.facing = 1;
    }

    this.phase = 'playing';
    this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    this.syncBgmTrack();
    this.sound.play('uiConfirm');

    if (id === 'intro') {
      this.story.startCutscene(this.story.getIntroOpening(), 'PROLOGUE // NEO ARCADIA', undefined, true);
    } else {
      this.story.showRadio(
        {
          speaker: 'hq',
          speakerName: 'OP: SERA',
          text: `${cfg.code}「${cfg.title}」突入。標的は${cfg.bossName}。`,
          accentColor: '#00f0ff',
        },
        4.2,
      );
    }
    this.emitState();
  }

  public selectWorld(worldId: WorldId): void {
    if (!this.campaign.isWorldUnlocked(worldId)) {
      this.sound.play('uiMove');
      const wMeta = getWorldMeta(worldId);
      this.story.showRadio(
        {
          speaker: 'hq',
          speakerName: 'OP: SERA',
          text: `${wMeta.title}は未解放だ（${wMeta.unlockRequirementText}）。`,
          accentColor: '#ff5a5a',
        },
        3.2,
      );
      return;
    }
    if (this.selectedWorldId === worldId) return;
    this.selectedWorldId = worldId;
    if (this.stageSelectCursor === 4 && !this.campaign.isWorldFinalUnlocked(worldId)) {
      this.stageSelectCursor = 0;
    }
    this.sound.play('uiConfirm');
    this.maybeTriggerOmegaAwakening();
    this.emitState();
  }

  public cycleWorld(delta: 1 | -1): void {
    const unlocked = this.campaign.getUnlockedWorlds();
    if (unlocked.length <= 1) return;
    const idx = Math.max(0, unlocked.indexOf(this.selectedWorldId));
    const next = unlocked[(idx + delta + unlocked.length) % unlocked.length];
    this.selectWorld(next);
  }

  public unlockAllStages(): void {
    this.sound.unlock();
    if (!this.campaign.isWorldFinalUnlocked(this.selectedWorldId)) {
      this.campaign.unlockWorldStages(this.selectedWorldId);
      this.unlockWeapon(undefined, true);
      this.stageSelectCursor = 4;
      this.phase = 'stage_select';
      this.story.startCutscene(
        this.story.getWorldAwakening(this.selectedWorldId),
        `ALERT // ${getWorldMeta(this.selectedWorldId).code} AWAKENING`,
        undefined,
        true,
      );
      this.campaign.markWorldAwakened(this.selectedWorldId);
      this.sound.play('bossAlarm');
    } else {
      this.campaign.unlockAllWorlds();
      this.unlockWeapon(undefined, true);
      const nextIdx = (WORLD_ORDER.indexOf(this.selectedWorldId) + 1) % WORLD_ORDER.length;
      this.selectedWorldId = WORLD_ORDER[nextIdx];
      this.stageSelectCursor = 4;
      this.phase = 'stage_select';
      this.sound.play('linkBurst');
      this.story.showRadio(
        {
          speaker: 'hq',
          speakerName: 'DEBUG // ALL WORLDS',
          text: `全4エリア（36ステージ）解放完了！現在の表示: ${getWorldMeta(this.selectedWorldId).title}`,
          accentColor: '#10ffb0',
        },
        4.0,
      );
    }
    this.emitState();
  }

  public skipDialogue(): void {
    if (this.story.isCutsceneActive()) {
      this.story.skip();
      this.sound.play('uiMove');
      this.emitState();
    }
  }

  public damageBossToHalf(): void {
    const boss = this.enemies.boss;
    if (!boss || boss.dead) return;
    boss.hp = Math.min(boss.hp, Math.floor(boss.maxHp * 0.49));
    this.emitState();
  }

  public killBoss(): void {
    const boss = this.enemies.boss;
    if (!boss || boss.dead) return;
    this.enemies.releaseBossIntro();
    boss.takeDamage(boss.hp + 999, 0, true);
    this.emitState();
  }

  private maybeTriggerOmegaAwakening(): void {
    const w = this.selectedWorldId;
    if (this.campaign.isWorldFinalUnlocked(w) && !this.campaign.isWorldAwakened(w)) {
      this.campaign.markWorldAwakened(w);
      this.stageSelectCursor = 4;
      this.story.startCutscene(
        this.story.getWorldAwakening(w),
        `ALERT // ${getWorldMeta(w).code} AWAKENING`,
        undefined,
        true,
      );
      this.sound.play('bossAlarm');
    }
  }

  public setPlayerHero(playerId: number, heroId: HeroId): void {
    const p = this.players[playerId];
    if (!p) return;
    p.setHero(heroId);
    p.applyUpgrades(this.campaign.unlockedUpgrades);
    p.hp = p.maxHp;
    this.sound.play('uiMove');
    this.emitState();
  }

  private syncPlayerUpgrades(): void {
    const upgrades = this.campaign.unlockedUpgrades;
    this.combat.linkGainMult = upgrades.includes('overlink') ? 1.5 : 1.0;
    for (const p of this.players) {
      p.applyUpgrades(upgrades);
    }
  }

  public warpToSecretRoom(): void {
    const sr = this.stage.secretRoom;
    if (!sr) return;
    this.sound.unlock();
    if (this.phase !== 'playing') {
      this.selectStage(this.currentStageId);
    }
    this.paused = false;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.downed) p.revive();
      p.x = sr.entryWarpX + i * 32;
      p.y = sr.entryWarpY;
      p.vx = 0;
      p.vy = 0;
      p.invulnTimer = 1.5;
      p.grounded = true;
      this.warpEffects.push({
        x: p.x,
        y: p.y,
        accentColor: p.accentColor,
        life: 0.45,
        maxLife: 0.45,
        kind: 'arrive',
      });
    }
    this.sound.play('warp');
    this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    this.emitState();
  }

  public cyclePlayerHero(playerId: number, delta: 1 | -1): void {
    const p = this.players[playerId];
    if (!p) return;
    const idx = HERO_ORDER.indexOf(p.heroId);
    const next = HERO_ORDER[(idx + delta + HERO_ORDER.length) % HERO_ORDER.length];
    this.setPlayerHero(playerId, next);
  }

  public cyclePlayerColor(playerId: number, delta: 1 | -1): void {
    const p = this.players[playerId];
    if (!p) return;
    const total = PLAYER_COLOR_PALETTE.length;
    const usedByOthers = new Set(
      this.players.filter((other) => other.id !== playerId).map((other) => other.colorIndex),
    );
    let next = p.colorIndex;
    for (let step = 0; step < total; step++) {
      next = (next + delta + total) % total;
      if (!usedByOthers.has(next)) {
        if (next !== p.colorIndex) {
          p.setColorIndex(next);
          this.sound.play('uiMove');
          this.emitState();
        }
        return;
      }
    }
  }

  private pickUnusedColorIndex(): number {
    const used = new Set(this.players.map((p) => p.colorIndex));
    for (let i = 0; i < PLAYER_COLOR_PALETTE.length; i++) {
      if (!used.has(i)) return i;
    }
    return this.players.length % PLAYER_COLOR_PALETTE.length;
  }

  private getActiveLockedArenaRect(): Rect | null {
    if (!this.midBossLocked || !this.stage.midBossArena) return null;
    const a = this.stage.midBossArena;
    return { x: a.minX, y: a.minY, w: a.maxX - a.minX, h: a.maxY - a.minY };
  }

  private unlockMidBossArena(dropX?: number, dropY?: number): void {
    this.midBossLocked = false;
    if (this.midBossDefeated) return;
    this.midBossDefeated = true;
    const a = this.stage.midBossArena;
    const x = dropX ?? (a ? (a.minX + a.maxX) * 0.5 : this.players[0]?.x ?? 0);
    const y = dropY ?? (a ? a.floorY : this.stage.floorY);
    if (a) {
      this.combat.spawnRing(a.minX, a.floorY - 90, 95, '#ff3868', 0.65);
      this.combat.spawnRing(a.maxX, a.floorY - 90, 95, '#ff3868', 0.65);
    }
    this.spawnPickup('hp_large', x - 26, y - 24, -220);
    this.spawnPickup('stock_up', x + 26, y - 24, -240);
    this.combat.addLinkGauge(30);
    this.combat.spawnPopup(x, y - 84, 'MID-BOSS DEFEATED! AREA UNLOCKED', '#ffd84d', 1.2, 'warp');
    this.playSfx('linkBurst');
    this.story.showRadio(
      {
        speaker: 'hq',
        speakerName: 'OP: SERA',
        text: 'ダークライバル撃破確認！エリア封鎖を解除した。前進せよ！',
        accentColor: '#10ffb0',
      },
      3.6,
    );
  }

  public triggerAttack(playerId = 0, chargeLevel: 0 | 1 | 2 = 0): void {
    const p = this.players[playerId];
    if (!p || p.downed) return;
    p.attackTimer = chargeLevel >= 1 ? 0.3 : 0.22;
    const attackType = chargeLevel >= 1 ? 'charge' : 'normal';
    const sfx = this.combat.spawnPlayerAttack(p, attackType, chargeLevel, this.players, this.enemies.enemies);
    this.sound.play(sfx);
    this.emitState();
  }

  public triggerLinkBurst(activatorId = 0): boolean {
    const activator = this.players[activatorId] ?? this.players[0];
    if (!activator || activator.downed) return false;
    const burst = this.combat.tryTriggerLinkBurst(activator, this.players, this.enemies.enemies);
    if (burst) {
      this.sound.play('linkBurst');
      this.narration.announce('ヴァンガード・リンクバースト、発動！', 'hq');
      this.emitState();
      return true;
    }
    return false;
  }

  public triggerBossGate(): void {
    if (this.phase !== 'playing') {
      this.phase = 'playing';
    }
    this.paused = false;
    this.input.spreadMode = false;
    if (this.stage.layout === 'horizontal') {
      const p1 = this.players[0];
      if (p1) {
        p1.x = this.stage.bossGateX + 70;
        p1.y = this.stage.bossFloorY;
        p1.vx = 0;
        p1.vy = 0;
        p1.grounded = true;
      }
      for (let i = 1; i < this.players.length; i++) {
        const p = this.players[i];
        p.x = this.stage.bossGateX - 240 - (i - 1) * 90;
        p.y = this.stage.bossFloorY;
        p.vx = 0;
        p.vy = 0;
        p.grounded = true;
      }
    } else {
      const p1 = this.players[0];
      if (p1) {
        p1.x = 320;
        p1.y = this.stage.bossFloorY;
        p1.vx = 0;
        p1.vy = 0;
        p1.grounded = true;
      }
      for (let i = 1; i < this.players.length; i++) {
        const p = this.players[i];
        p.x = 420 + (i - 1) * 60;
        p.y = this.stage.layout === 'climb_elevator' ? this.stage.bossGateY + 140 : this.stage.bossGateY - 180;
        p.vx = 0;
        p.vy = 0;
      }
    }
    const triggered = this.enemies.triggerBossGate();
    this.bossGateTriggered = this.enemies.bossGateTriggered;
    if (triggered) {
      this.sound.play('bossAlarm');
      this.narration.announce('警告！ボスエリア到達！全機、合流転送を開始します！', 'hq');
    }
    this.syncBgmTrack();
    this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    this.emitState();
  }

  public downPlayer(playerId = 1): void {
    let target = this.players[playerId];
    if (!target || target.downed) {
      target = this.players.find((p) => !p.downed) ?? target ?? this.players[0];
    }
    if (!target) return;
    if (this.phase !== 'playing') {
      this.phase = 'playing';
    }
    target.enterDownedState();
    this.combat.spawnPopup(target.x, target.y - 68, 'DOWN!', '#ff4466', 1.2, 'damage');
    this.emitState();
  }

  public setPlayerCount(count: number): void {
    const clamped = Math.max(1, Math.min(4, Math.floor(count)));
    const prevCount = this.players.length;

    if (clamped < prevCount) {
      this.players = this.players.slice(0, clamped);
    } else if (clamped > prevCount) {
      const anchor = this.players[0]
        ? { x: this.players[0].x, y: this.players[0].y }
        : { x: 180, y: this.stage.floorY };

      for (let i = prevCount; i < clamped; i++) {
        const heroId = HERO_DEFAULT_ORDER[i % HERO_DEFAULT_ORDER.length];
        const spawnX = Math.max(80, Math.min(this.stage.width - 80, anchor.x + i * 56));
        const p = new Player(i, heroId, spawnX, anchor.y);
        p.setColorIndex(this.pickUnusedColorIndex());
        p.warpTargetId = i === 0 ? Math.min(1, clamped - 1) : 0;
        this.players.push(p);
      }
    }

    // Ensure valid warp targets for every player (default: alive ally closest to the boss)
    this.manualWarpTargetPlayers.clear();
    for (const p of this.players) {
      if (this.players.length <= 1) {
        p.warpTargetId = p.id;
      } else {
        const furthest = this.findFurthestAliveAlly(p);
        p.warpTargetId = furthest ? furthest.id : (p.id + 1) % this.players.length;
      }
    }

    this.syncPlayerUpgrades();
    this.enemies.setPlayerCountScaling(this.players.length);
    this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    this.emitState();
  }

  public setAiEnabled(enabled: boolean): void {
    this.input.aiEnabled = enabled;
    this.emitState();
  }

  public setSplitMode(mode: SplitMode): void {
    this.splitMode = mode;
    this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    this.emitState();
  }

  public spreadPlayers(): void {
    this.input.spreadMode = true;
    const isVert = this.stage.layout !== 'horizontal';
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (isVert) {
        p.x = 260 + i * 240;
        p.y = Math.max(800, Math.min(this.stage.height - 600, this.stage.spawnY + (this.stage.layout === 'descent' ? 1 : -1) * i * 900));
      } else {
        const span = Math.max(1800, this.stage.bossGateX - 500);
        p.x = Math.round(240 + (span * i) / Math.max(1, this.players.length));
        p.y = this.stage.floorY;
      }
      p.vx = 0;
      p.vy = 0;
      p.grounded = !isVert;
    }
    this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    this.emitState();
  }

  public gatherPlayers(): void {
    this.input.spreadMode = false;
    const anchor = this.players[0]
      ? { x: this.players[0].x, y: Math.min(this.players[0].y, this.stage.floorY) }
      : { x: 240, y: this.stage.floorY };

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (i > 0) {
        this.warpEffects.push({
          x: p.x,
          y: p.y,
          accentColor: p.accentColor,
          life: 0.45,
          maxLife: 0.45,
          kind: 'depart',
        });
        p.x = Math.max(80, Math.min(this.stage.width - 80, anchor.x + i * 48));
        p.y = anchor.y;
        p.vx = 0;
        p.vy = 0;
        p.grounded = true;
        this.warpEffects.push({
          x: p.x,
          y: p.y,
          accentColor: p.accentColor,
          life: 0.55,
          maxLife: 0.55,
          kind: 'arrive',
        });
      }
    }
    this.sound.play('warp');
    this.camera.update(this.players, this.stage, this.splitMode, this.bossLocked, FIXED_DT);
    this.emitState();
  }

  public forceWarp(fromId = 1, toId = 0): void {
    if (this.players.length < 2) return;
    const src = this.players[fromId] ?? this.players[1];
    const dst = this.players[toId] ?? this.players[0];
    if (!src || !dst || src.id === dst.id) return;
    this.performWarp(src, dst, true);
    this.emitState();
  }

  public fillLinkGauge(): void {
    this.combat.fillLinkGauge();
    this.sound.play('chargeFull');
    this.emitState();
  }

  public unlockWeapon(id?: WeaponId, silent = false): void {
    const ids = id ? [id] : ALL_WEAPON_IDS;
    for (const wid of ids) {
      if (!BOSS_WEAPONS[wid]) continue;
      const isNew = !this.unlockedWeapons.includes(wid);
      if (isNew) this.unlockedWeapons.push(wid);
      this.lastAcquiredWeapon = wid;
      if (!silent) {
        const def = BOSS_WEAPONS[wid];
        this.weaponBanner = {
          weaponId: wid,
          text: `${isNew ? 'NEW WEAPON ACQUIRED' : 'WEAPON RECOVERED'}: ${def.name}`,
          timer: 4,
          maxTimer: 4,
          color: def.color,
        };
      }
    }
    saveUnlockedWeapons(this.unlockedWeapons);
    this.sound.play('chargeFull');
    this.emitState();
  }

  public lockAllWeapons(): void {
    this.unlockedWeapons = [];
    for (const p of this.players) p.equippedWeapon = null;
    saveUnlockedWeapons(this.unlockedWeapons);
    this.emitState();
  }

  public equipWeapon(playerId: number, id: WeaponId | null): void {
    const p = this.players[playerId];
    if (!p) return;
    if (id !== null && !this.unlockedWeapons.includes(id)) return;
    p.equippedWeapon = id;
    this.emitState();
  }

  /** Cycle: base kit -> each unlocked weapon -> base kit */
  private cycleWeapon(p: Player): void {
    if (this.unlockedWeapons.length === 0) {
      this.combat.spawnPopup(p.x, p.y - 70, 'NO SUB-WEAPON', '#8899aa', 0.8, 'charge');
      return;
    }
    const order: Array<WeaponId | null> = [null, ...this.unlockedWeapons];
    const idx = order.indexOf(p.equippedWeapon);
    p.equippedWeapon = order[(idx + 1) % order.length];
    const label = p.equippedWeapon ? BOSS_WEAPONS[p.equippedWeapon].name : 'BASE KIT';
    const color = p.equippedWeapon ? BOSS_WEAPONS[p.equippedWeapon].glowColor : p.accentColor;
    this.combat.spawnPopup(p.x, p.y - 70, label, color, 0.9, 'charge');
    this.sound.play('uiMove');
  }

  /** Restart current stage keeping heroes, player count and unlocked/equipped weapons */
  public restartStage(): void {
    this.selectStage(this.currentStageId);
  }

  private updateWeaponReward(dt: number): void {
    if (this.weaponBanner) {
      this.weaponBanner.timer -= dt;
      if (this.weaponBanner.timer <= 0) this.weaponBanner = null;
    }
    const pk = this.weaponPickup;
    if (pk && this.phase === 'playing') {
      pk.age += dt;
      if (pk.state === 'dropping') {
        pk.y = Math.min(this.stage.floorY - 10, pk.y + 160 * dt);
        if (pk.y >= this.stage.floorY - 10) pk.state = 'idle';
      }
      if (pk.state !== 'collected') {
        this.pickupAutoTimer += dt;
        const toucher = this.players.find(
          (p) => !p.downed && Math.abs(p.x - pk.x) < 30 && Math.abs(p.y - 22 - (pk.y - 22)) < 50,
        );
        if (toucher || this.pickupAutoTimer > 4.5) {
          pk.state = 'collected';
          pk.collectTimer = 0.6;
          this.unlockWeapon(pk.weaponId);
          this.combat.spawnRing(pk.x, pk.y - 22, 60, pk.color, 0.5);
          this.clearDelay = 2.0;
        }
      } else {
        pk.collectTimer -= dt;
        if (pk.collectTimer <= 0) this.weaponPickup = null;
      }
    }
    if (this.clearDelay !== null && this.phase === 'playing') {
      this.clearDelay -= dt;
      if (this.clearDelay <= 0) {
        this.clearDelay = null;
        this.gameOverDelay = null;
        this.phase = 'clear';
        this.clearAutoReturnTimer = 3.2;
        this.syncBgmTrack();
        this.sound.play('linkBurst');
        this.narration.announce('ミッションクリア！', 'narration');
      }
    }
  }

  public getGamepadInfos(): GamepadInfo[] {
    return this.input.getGamepadInfos();
  }

  public getState(): GameSnapshot {
    const padInfos = this.input.getGamepadInfos();
    const cfg = getStageConfig(this.currentStageId);
    return {
      phase: this.phase,
      playerCount: this.players.length,
      splitMode: this.splitMode,
      cameraLayout: this.camera.getLayout(),
      cameraZoom: this.camera.getZoom(),
      hasSaveData: this.hasSaveData(),
      titleCursor: this.titleCursor,
      titleConfirmNewGame: this.titleConfirmNewGame,
      titleConfirmChoice: this.titleConfirmChoice,
      viewportCount: this.camera.getViewports().length,
      linkGauge: this.combat.getLinkGauge(),
      fps: this.fps,
      aiEnabled: this.input.aiEnabled,
      spreadMode: this.input.spreadMode,
      bossLocked: this.bossLocked,
      stageTime: this.stageTime,
      assets: this.assetManager.getStatusSummary(),
      players: this.players.map((p) => ({
        id: p.id,
        heroId: p.heroId,
        colorIndex: p.colorIndex,
        x: Math.round(p.x),
        y: Math.round(p.y),
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        lives: p.lives,
        maxLives: p.maxLives,
        downed: p.downed,
        warpCooldown: Number(p.warpCooldown.toFixed(2)),
        warpTargetId: p.warpTargetId,
        accentColor: p.accentColor,
        grounded: p.grounded,
        equippedWeapon: p.equippedWeapon,
      })),
      unlockedWeapons: [...this.unlockedWeapons],
      weaponPickup: this.weaponPickup ? { ...this.weaponPickup } : null,
      connectedPads: padInfos.length,
      hasSwitchPro: padInfos.some((p) => p.isSwitchPro),
      currentStageId: this.currentStageId,
      stageTitle: cfg.title,
      stageSubtitle: cfg.subtitle,
      stageTheme: cfg.theme,
      clearedStages: [...this.campaign.clearedStages],
      introCleared: this.campaign.introCleared,
      finalUnlocked: this.campaign.isWorldFinalUnlocked(this.selectedWorldId),
      stageSelectCursor: this.stageSelectCursor,
      selectedWorldId: this.selectedWorldId,
      unlockedWorlds: this.campaign.getUnlockedWorlds(),
      activeDialogue: this.story.getActiveDialogue(),
      radioComms: this.story.getRadioComms(),
      finalCleared: this.campaign.finalCleared,
      bossName: this.enemies.boss?.bossName ?? cfg.bossName,
      bossPhase: this.enemies.boss?.phase ?? 1,
      bgmEnabled: this.bgm.isEnabled(),
      voiceEnabled: this.narration.isEnabled(),
      bgmTrack: this.bgm.getCurrentTrack() ?? undefined,
      bgmTrackLabel: this.bgm.getCurrentTrackLabel(),
      voiceSpeaking: this.narration.isSpeaking(),
      paused: this.paused,
      pauseCursor: this.pauseCursor,
      pickups: this.pickups,
      activeMidBoss: this.getActiveMidBossHud(),
      unlockedUpgrades: [...this.campaign.unlockedUpgrades],
    };
  }

  private getActiveMidBossHud(): MidBossHudState | null {
    const mb = this.enemies.enemies.find((e) => e.kind === 'miniboss' && e.active && !e.dead && e.hp > 0);
    if (!mb) return null;
    return {
      name: mb.minibossName ?? 'DARK RIVAL',
      hp: Math.round(mb.hp),
      maxHp: mb.maxHp,
      accentColor: mb.bossColor ?? '#ff2858',
    };
  }

  private spawnPickup(kind: PickupKind, x: number, y: number, vy = -180): void {
    this.pickups.push({
      id: this.nextPickupId++,
      kind,
      x: Math.max(40, Math.min(this.stage.width - 40, x)),
      y,
      vy,
      age: 0,
      collected: false,
    });
  }

  private spawnInitialStagePickups(): void {
    this.pickups = [];
    if (this.stage.layout === 'climb_elevator') {
      this.spawnPickup('hp_small', 880, 13400, 0);
      this.spawnPickup('hp_large', 460, 11200, 0);
      this.spawnPickup('stock_up', 1120, 9600, 0);
      this.spawnPickup('hp_large', 440, 7700, 0);
      this.spawnPickup('hp_small', 980, 5200, 0);
      this.spawnPickup('stock_up', 480, 3400, 0);
      this.spawnPickup('hp_large', 540, 1400, 0);
      return;
    }
    if (this.stage.layout === 'descent') {
      this.spawnPickup('hp_small', 1020, 1600, 0);
      this.spawnPickup('hp_large', 480, 3800, 0);
      this.spawnPickup('stock_up', 1040, 5900, 0);
      this.spawnPickup('hp_large', 480, 7400, 0);
      this.spawnPickup('hp_small', 980, 9600, 0);
      this.spawnPickup('stock_up', 480, 11400, 0);
      this.spawnPickup('hp_large', 980, 13200, 0);
      return;
    }
    const f = this.stage.floorY;
    const zones = this.stage.zones;
    if (zones.length === 0) {
      this.spawnPickup('hp_small', 1520, f - 24, 0);
      this.spawnPickup('hp_large', 2680, f - 24, 0);
      this.spawnPickup('hp_large', 4940, f - 24, 0);
      return;
    }
    for (const zone of zones) {
      const dx = zone.startPos;
      if (zone.archetype === 'midboss_colosseum') {
        this.spawnPickup('hp_large', dx + 2360, f - 24, 0);
        this.spawnPickup('stock_up', dx + 3200, f - 196, 0);
      } else if (zone.archetype === 'vertical_spire') {
        this.spawnPickup('hp_large', dx + 2640, f - 458, 0);
        this.spawnPickup('stock_up', dx + 3820, f - 448, 0);
      } else if (zone.archetype === 'skyway_express') {
        this.spawnPickup('hp_large', dx + 2860, f - 308, 0);
        this.spawnPickup('hp_small', dx + 4220, f - 168, 0);
      } else if (zone.archetype === 'stepped_canyon') {
        this.spawnPickup('hp_large', dx + 3120, f - 244, 0);
      } else if (zone.archetype === 'final_approach') {
        this.spawnPickup('hp_large', dx + 5320, f - 24, 0);
      } else {
        this.spawnPickup('hp_small', dx + 1520, f - 24, 0);
        this.spawnPickup('hp_large', dx + 3560, f - 24, 0);
      }
    }
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;
      if (pk.vy !== 0) {
        const prevY = pk.y;
        pk.vy = Math.min(480, pk.vy + 900 * dt);
        pk.y += pk.vy * dt;
        for (const plat of this.stage.platforms) {
          if (pk.x >= plat.x && pk.x <= plat.x + plat.w && prevY <= plat.y + 8 && pk.y >= plat.y - 16) {
            pk.y = plat.y - 16;
            pk.vy = 0;
            break;
          }
        }
      }
      for (const p of this.players) {
        if (p.downed) continue;
        if (Math.abs(p.x - pk.x) < 28 && Math.abs(p.y - 26 - pk.y) < 38) {
          pk.collected = true;
          if (pk.kind === 'hp_small') {
            const healed = p.heal(30);
            this.sound.play('revive');
            this.combat.spawnPopup(p.x, p.y - 62, healed > 0 ? `+${healed} HP` : 'HP FULL', '#10ffb0', 0.95, 'sync');
          } else if (pk.kind === 'hp_large') {
            const healed = p.heal(70);
            this.sound.play('revive');
            this.combat.spawnPopup(p.x, p.y - 62, healed > 0 ? `+${healed} HP` : 'HP FULL', '#6aff7a', 1.1, 'sync');
          } else {
            const added = p.addStock(1);
            this.sound.play('chargeFull');
            this.combat.spawnPopup(
              p.x,
              p.y - 66,
              added ? '1UP! STOCK +1' : 'MAX STOCK',
              '#ff70e8',
              1.15,
              'warp',
            );
          }
          this.combat.spawnRing(pk.x, pk.y, 34, pk.kind === 'stock_up' ? '#ff70e8' : '#10ffb0', 0.35);
          break;
        }
      }
      if (pk.collected) {
        this.pickups.splice(i, 1);
      }
    }
  }

  private tryDeployStageCursor(): void {
    const grid = getWorldGrid(this.selectedWorldId);
    const finalId = getWorldFinalId(this.selectedWorldId);
    const id = grid[this.stageSelectCursor];
    if (!id) return;
    if (id === finalId && !this.campaign.isWorldFinalUnlocked(this.selectedWorldId)) {
      this.sound.play('uiMove');
      this.story.showRadio(
        {
          speaker: 'hq',
          speakerName: 'OP: SERA',
          text: `${getStageConfig(finalId).code} はロック中だ（残り ${8 - this.campaign.getWorldEightClearedCount(this.selectedWorldId)} セクター）。`,
          accentColor: '#ff5a5a',
        },
        3.2,
      );
      return;
    }
    this.selectStage(id);
  }

  private moveStageCursor(dx: number, dy: number): void {
    const finalLocked = !this.campaign.isWorldFinalUnlocked(this.selectedWorldId);
    let col = this.stageSelectCursor % 3;
    let row = Math.floor(this.stageSelectCursor / 3);
    col = (col + dx + 3) % 3;
    row = (row + dy + 3) % 3;
    let next = row * 3 + col;
    if (finalLocked && next === 4) {
      // Skip hidden center tile until all 8 sectors are cleared
      col = (col + (dx !== 0 ? dx : 0) + 3) % 3;
      row = (row + (dy !== 0 ? dy : 0) + 3) % 3;
      next = row * 3 + col;
      if (next === 4) next = 0;
    }
    this.stageSelectCursor = next;
    this.sound.play('uiMove');
    this.emitState();
  }

  private handlePhaseKey(e: KeyboardEvent): void {
    // Guest forwards menu hero/color selection to Host in Squad Select
    if (this.coop.isGuest()) {
      if (this.phase === 'select') {
        if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
          e.preventDefault();
          this.coop.sendMenuAction({ action: 'hero_prev' });
        } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
          e.preventDefault();
          this.coop.sendMenuAction({ action: 'hero_next' });
        } else if (e.code === 'KeyW' || e.code === 'ArrowUp') {
          e.preventDefault();
          this.coop.sendMenuAction({ action: 'color_prev' });
        } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
          e.preventDefault();
          this.coop.sendMenuAction({ action: 'color_next' });
        }
      }
      return;
    }

    // Active cutscene intercepts confirm/skip keys in any phase
    if (this.story.isCutsceneActive()) {
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        this.skipDialogue();
      } else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF') {
        e.preventDefault();
        this.story.advance();
        this.emitState();
      }
      return;
    }

    // Quick boss test & pause shortcuts during active gameplay
    if (this.phase === 'playing') {
      if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'NumpadAdd' || e.key === '+') {
        e.preventDefault();
        this.togglePause();
        return;
      }
      if (this.paused) {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          this.pauseCursor = (this.pauseCursor + 3) % 4;
          this.sound.play('uiMove');
          this.emitState();
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault();
          this.pauseCursor = (this.pauseCursor + 1) % 4;
          this.sound.play('uiMove');
          this.emitState();
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.activatePauseOption(this.pauseCursor);
        }
        return;
      }
      if (e.code === 'F8') {
        e.preventDefault();
        this.damageBossToHalf();
        return;
      }
      if (e.code === 'F9') {
        e.preventDefault();
        this.killBoss();
        return;
      }
    }

    // Pause menu mouse clicks handled in handleCanvasClick
    if (this.phase === 'title') {
      if (this.titleConfirmNewGame) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD') {
          e.preventDefault();
          this.titleConfirmChoice = this.titleConfirmChoice === 0 ? 1 : 0;
          this.sound.play('uiMove');
          this.emitState();
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          if (this.titleConfirmChoice === 1) {
            this.startNewGame(true);
          } else {
            this.titleConfirmNewGame = false;
            this.sound.play('uiMove');
            this.emitState();
          }
        } else if (e.code === 'Escape' || e.code === 'Backspace') {
          e.preventDefault();
          this.titleConfirmNewGame = false;
          this.sound.play('uiMove');
          this.emitState();
        }
        return;
      }
      if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        if (this.hasSaveData()) {
          this.titleCursor = this.titleCursor === 0 ? 1 : 0;
          this.sound.play('uiMove');
          this.emitState();
        } else {
          this.titleCursor = 1;
        }
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (this.titleCursor === 0 && this.hasSaveData()) {
          this.startContinue();
        } else {
          this.startNewGame(false);
        }
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') {
        e.preventDefault();
        this.restartStage();
        return;
      }
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        this.gameOverDelay = null;
        this.setPhase(this.campaign.introCleared ? 'stage_select' : 'select');
      }
      return;
    }

    if (this.phase === 'ending') {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault();
        this.setPhase('stage_select');
      }
      return;
    }

    if (this.phase === 'clear') {
      if (e.code === 'KeyR' || e.code === 'Backspace') {
        e.preventDefault();
        this.restartStage();
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.weaponPickup = null;
        this.clearDelay = null;
    this.gameOverDelay = null;
        this.enemies.reset();
        this.combat.reset();
        this.bossLocked = false;
        this.bossGateTriggered = false;
        this.setPhase('stage_select');
      }
      return;
    }

    if (this.phase === 'stage_select') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        this.moveStageCursor(-1, 0);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        this.moveStageCursor(1, 0);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        this.moveStageCursor(0, -1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.moveStageCursor(0, 1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.tryDeployStageCursor();
      } else if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        this.setPhase('select');
      } else if (e.code === 'KeyQ' || e.code === 'BracketLeft') {
        e.preventDefault();
        this.cycleWorld(-1);
      } else if (e.code === 'KeyE' || e.code === 'BracketRight') {
        e.preventDefault();
        this.cycleWorld(1);
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        this.selectStage('intro');
      }
      return;
    }

    if (this.phase === 'select') {
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        this.setPhase('title');
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startFromSquadSelect();
      } else if (e.code === 'KeyA') {
        this.cyclePlayerHero(0, -1);
      } else if (e.code === 'KeyD') {
        this.cyclePlayerHero(0, 1);
      } else if (e.code === 'KeyW') {
        e.preventDefault();
        this.cyclePlayerColor(0, -1);
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        this.cyclePlayerColor(0, 1);
      } else if (e.code === 'ArrowLeft' && this.players.length >= 2) {
        this.cyclePlayerHero(1, -1);
      } else if (e.code === 'ArrowRight' && this.players.length >= 2) {
        this.cyclePlayerHero(1, 1);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        this.cyclePlayerColor(this.players.length >= 2 ? 1 : 0, -1);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        this.cyclePlayerColor(this.players.length >= 2 ? 1 : 0, 1);
      } else if (e.code === 'Digit1') {
        this.setPlayerCount(1);
      } else if (e.code === 'Digit2') {
        this.setPlayerCount(2);
      } else if (e.code === 'Digit3') {
        this.setPlayerCount(3);
      } else if (e.code === 'Digit4') {
        this.setPlayerCount(4);
      }
    }
  }

  private handleCanvasClick(e: MouseEvent): void {
    this.sound.unlock();
    const rect = this.canvas.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
    const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;

    // Pause menu mouse clicks
    if (this.phase === 'playing' && this.paused) {
      if (lx >= 260 && lx <= 540) {
        for (let i = 0; i < 4; i++) {
          const by = 148 + i * 44;
          if (ly >= by && ly <= by + 36) {
            this.activatePauseOption(i);
            return;
          }
        }
      }
      if (ly >= 340 && ly <= 368) {
        if (lx >= 220 && lx <= 305) {
          this.toggleBgm();
          return;
        }
        if (lx >= 313 && lx <= 398) {
          this.toggleMute();
          return;
        }
        if (lx >= 406 && lx <= 491) {
          this.toggleVoice();
          return;
        }
        if (lx >= 499 && lx <= 584) {
          this.setSplitMode(this.splitMode === 'vertical' ? 'horizontal' : 'vertical');
          return;
        }
      }
      return;
    }

    if (this.story.isCutsceneActive()) {
      this.story.advance();
      this.emitState();
      return;
    }

    // Pause menu mouse clicks handled in handleCanvasClick
    if (this.phase === 'title') {
      if (this.titleConfirmNewGame) {
        if (ly >= 266 && ly <= 304) {
          if (lx >= 245 && lx <= 390) {
            this.startNewGame(true);
            return;
          }
          if (lx >= 410 && lx <= 555) {
            this.titleConfirmNewGame = false;
            this.sound.play('uiMove');
            this.emitState();
            return;
          }
        }
        return;
      }
      if (lx >= 250 && lx <= 550) {
        if (ly >= 316 && ly <= 362) {
          if (this.hasSaveData()) {
            this.titleCursor = 0;
            this.startContinue();
          }
          return;
        }
        if (ly >= 374 && ly <= 416) {
          this.titleCursor = 1;
          this.startNewGame(false);
          return;
        }
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (ly >= 295 && ly <= 337) {
        if (lx >= 205 && lx <= 390) {
          this.restartStage();
          return;
        }
        if (lx >= 410 && lx <= 595) {
          this.gameOverDelay = null;
          this.setPhase(this.campaign.introCleared ? 'stage_select' : 'select');
          return;
        }
      }
      return;
    }

    if (this.phase === 'ending' || this.phase === 'clear') {
      this.weaponPickup = null;
      this.clearDelay = null;
    this.gameOverDelay = null;
      this.setPhase('stage_select');
      return;
    }

    if (this.phase === 'stage_select') {
      // 4-World Tab Bar clicks (y = 50..74, x = 28 + idx * 188, w = 180)
      if (ly >= 50 && ly <= 74) {
        for (let i = 0; i < WORLD_ORDER.length; i++) {
          const tx = 28 + i * 188;
          if (lx >= tx && lx <= tx + 180) {
            this.selectWorld(WORLD_ORDER[i]);
            return;
          }
        }
      }
      // 3x3 Stage Grid clicks (y = 82 + row * 100, h = 90)
      const grid = getWorldGrid(this.selectedWorldId);
      const finalLocked = !this.campaign.isWorldFinalUnlocked(this.selectedWorldId);
      for (let i = 0; i < grid.length; i++) {
        if (i === 4 && finalLocked) continue; // Center tile hidden until 8/8 cleared
        const col = i % 3;
        const row = Math.floor(i / 3);
        const tx = 28 + col * 162;
        const ty = 82 + row * 100;
        if (lx >= tx && lx <= tx + 148 && ly >= ty && ly <= ty + 90) {
          if (this.stageSelectCursor === i) {
            this.tryDeployStageCursor();
          } else {
            this.stageSelectCursor = i;
            this.sound.play('uiMove');
            this.emitState();
          }
          return;
        }
      }
      // Bottom buttons
      if (ly >= 394 && ly <= 432) {
        if (lx >= 28 && lx <= 198) {
          this.selectStage('intro');
          return;
        }
        if (lx >= 212 && lx <= 382) {
          this.setPhase('select');
          return;
        }
        if (lx >= 520 && lx <= 772) {
          this.tryDeployStageCursor();
          return;
        }
      }
      return;
    }

    if (this.phase === 'select') {
      // START MISSION button region (bottom center)
      if (ly >= 365 && ly <= 425 && lx >= 260 && lx <= 540) {
        this.startFromSquadSelect();
        return;
      }

      // Clicking a player slot card cycles that player's hero (supports duplicate heroes)
      const slotCount = 4;
      const gap = 14;
      const cardW = 172;
      const totalW = slotCount * cardW + (slotCount - 1) * gap;
      const startX = (LOGICAL_W - totalW) * 0.5;
      if (ly >= 88 && ly <= 345) {
        for (let i = 0; i < slotCount; i++) {
          const cx = startX + i * (cardW + gap);
          if (lx >= cx && lx <= cx + cardW) {
            if (i >= this.players.length) {
              this.setPlayerCount(i + 1);
              this.sound.play('uiConfirm');
            } else if (ly <= 132) {
              this.cyclePlayerColor(i, 1);
            } else {
              const dir: 1 | -1 = lx < cx + cardW * 0.35 ? -1 : 1;
              this.cyclePlayerHero(i, dir);
            }
            return;
          }
        }
      }
    }
  }

  private fixedUpdate(dt: number): void {
    // Guest mode: send local input to Host and animate visuals from Host snapshots
    if (this.coop.isGuest()) {
      this.stageTime += dt;
      this.syncBgmTrack();
      this.stage.update(dt, this.stageTime);
      for (const p of this.players) {
        p.animTime += dt;
      }
      for (let i = this.warpEffects.length - 1; i >= 0; i--) {
        this.warpEffects[i].life -= dt;
        if (this.warpEffects[i].life <= 0) this.warpEffects.splice(i, 1);
      }
      for (let i = this.combat.hitSparks.length - 1; i >= 0; i--) {
        const s = this.combat.hitSparks[i];
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.life <= 0) this.combat.hitSparks.splice(i, 1);
      }
      for (let i = this.combat.damagePopups.length - 1; i >= 0; i--) {
        const dp = this.combat.damagePopups[i];
        dp.life -= dt;
        dp.y += dp.vy * dt;
        if (dp.life <= 0) this.combat.damagePopups.splice(i, 1);
      }
      if (this.areaBanner) {
        this.areaBanner.timer -= dt;
        if (this.areaBanner.timer <= 0) this.areaBanner = null;
      }
      if (this.weaponBanner) {
        this.weaponBanner.timer -= dt;
        if (this.weaponBanner.timer <= 0) this.weaponBanner = null;
      }
      this.camera.update(
        this.players,
        this.stage,
        this.splitMode,
        this.bossLocked,
        dt,
        this.getActiveLockedArenaRect(),
        this.coop.getSlot(),
      );

      if (this.phase === 'playing' && !this.paused) {
        const local = this.input.sampleLocalSlot0Input();
        if (!this.pendingGuestInput) {
          this.pendingGuestInput = { ...local };
        } else {
          this.pendingGuestInput.moveX = local.moveX;
          this.pendingGuestInput.moveY = local.moveY;
          this.pendingGuestInput.jumpHeld = local.jumpHeld;
          this.pendingGuestInput.attackHeld = local.attackHeld;
          this.pendingGuestInput.jumpPressed = this.pendingGuestInput.jumpPressed || local.jumpPressed;
          this.pendingGuestInput.attackPressed = this.pendingGuestInput.attackPressed || local.attackPressed;
          this.pendingGuestInput.attackReleased = this.pendingGuestInput.attackReleased || local.attackReleased;
          this.pendingGuestInput.dashPressed = this.pendingGuestInput.dashPressed || local.dashPressed;
          this.pendingGuestInput.warpPressed = this.pendingGuestInput.warpPressed || local.warpPressed;
          this.pendingGuestInput.linkPressed = this.pendingGuestInput.linkPressed || local.linkPressed;
          this.pendingGuestInput.targetSwitchPressed = this.pendingGuestInput.targetSwitchPressed || local.targetSwitchPressed;
          this.pendingGuestInput.weaponSwitchPressed = this.pendingGuestInput.weaponSwitchPressed || local.weaponSwitchPressed;
        }
        const pkt = this.pendingGuestInput;
        const hasEdge =
          pkt.jumpPressed ||
          pkt.attackPressed ||
          pkt.attackReleased ||
          pkt.dashPressed ||
          pkt.warpPressed ||
          pkt.linkPressed ||
          pkt.targetSwitchPressed ||
          pkt.weaponSwitchPressed;
        const key = `${pkt.moveX.toFixed(1)},${pkt.moveY.toFixed(1)},${pkt.jumpHeld ? 1 : 0},${pkt.attackHeld ? 1 : 0}`;
        this.netInputAcc += dt;
        if (hasEdge || key !== this.lastGuestInputKey || this.netInputAcc >= 1 / 30) {
          this.coop.sendInput(pkt);
          this.lastGuestInputKey = key;
          this.netInputAcc = 0;
          this.pendingGuestInput = {
            ...pkt,
            jumpPressed: false,
            attackPressed: false,
            attackReleased: false,
            dashPressed: false,
            warpPressed: false,
            linkPressed: false,
            targetSwitchPressed: false,
            weaponSwitchPressed: false,
          };
        }
      } else if (this.phase === 'select') {
        const menuActions = this.input.pollMenuActions();
        for (const act of menuActions) {
          if (act.left) this.coop.sendMenuAction({ action: 'hero_prev' });
          else if (act.right) this.coop.sendMenuAction({ action: 'hero_next' });
          else if (act.up) this.coop.sendMenuAction({ action: 'color_prev' });
          else if (act.down) this.coop.sendMenuAction({ action: 'color_next' });
        }
      }

      this.input.endFrame();
      return;
    }

    this.stageTime += dt;
    this.syncBgmTrack();
    if (this.story.update(dt) && !(this.narration.isEnabled() && this.narration.isSupported())) {
      this.sound.play('voiceBlip');
    }

    // Host broadcasts authoritative state snapshot at 24 Hz (playing) / 6 Hz (menus)
    if (this.coop.isHost() && this.coop.getPeerCount() > 0) {
      this.syncOnlineMeta(false);
      this.keyframeTimer += dt;
      this.netStateAcc += dt;
      const interval = this.phase === 'playing' ? 1 / 24 : 1 / 6;
      if (this.netStateAcc >= interval) {
        this.netStateAcc = 0;
        this.sendHostState(false);
      }
    }

    // Active cutscene pauses gameplay physics/AI and listens for gamepad advance/skip
    if (this.story.isCutsceneActive()) {
      const menuActions = this.input.pollMenuActions();
      for (const act of menuActions) {
        if (act.cancel) {
          this.skipDialogue();
          break;
        }
        if (act.confirm) {
          this.story.advance();
          break;
        }
      }
      this.input.endFrame();
      return;
    }

    this.updateWeaponReward(dt);

    // Auto-return to Stage Select after boss clear / ending presentation finishes
    if ((this.phase === 'clear' || this.phase === 'ending') && this.clearAutoReturnTimer !== null) {
      this.clearAutoReturnTimer -= dt;
      if (this.clearAutoReturnTimer <= 0) {
        this.clearAutoReturnTimer = null;
        this.weaponPickup = null;
        this.clearDelay = null;
        this.gameOverDelay = null;
        this.enemies.reset();
        this.combat.reset();
        this.bossLocked = false;
        this.bossGateTriggered = false;
        this.midBossLocked = false;
        this.setPhase('stage_select');
        this.input.endFrame();
        return;
      }
    }

    // Gentle idle animation & gamepad navigation on non-playing screens
    if (this.phase !== 'playing') {
      for (const p of this.players) {
        p.animTime += dt;
        p.pose = 'idle';
      }
      const menuActions = this.input.pollMenuActions();
      for (const act of menuActions) {
        // Pause menu mouse clicks handled in handleCanvasClick
    if (this.phase === 'title') {
          if (this.titleConfirmNewGame) {
            if (act.left || act.right) {
              this.titleConfirmChoice = this.titleConfirmChoice === 0 ? 1 : 0;
              this.sound.play('uiMove');
              this.emitState();
            } else if (act.prevTab) {
            this.cycleWorld(-1);
          } else if (act.nextTab) {
            this.cycleWorld(1);
          } else if (act.cancel) {
              this.titleConfirmNewGame = false;
              this.sound.play('uiMove');
              this.emitState();
            } else if (act.confirm) {
              if (this.titleConfirmChoice === 1) {
                this.startNewGame(true);
              } else {
                this.titleConfirmNewGame = false;
                this.sound.play('uiMove');
                this.emitState();
              }
              break;
            }
          } else if (act.up || act.down) {
            if (this.hasSaveData()) {
              this.titleCursor = this.titleCursor === 0 ? 1 : 0;
              this.sound.play('uiMove');
              this.emitState();
            }
          } else if (act.confirm) {
            if (this.titleCursor === 0 && this.hasSaveData()) {
              this.startContinue();
            } else {
              this.startNewGame(false);
            }
            break;
          }
        } else if (this.phase === 'select') {
          if (act.slot >= this.players.length && act.anyPressed) {
            this.setPlayerCount(act.slot + 1);
            this.sound.play('uiConfirm');
          } else if (act.left) {
            this.cyclePlayerHero(act.slot, -1);
          } else if (act.right) {
            this.cyclePlayerHero(act.slot, 1);
          } else if (act.up) {
            this.cyclePlayerColor(act.slot, -1);
          } else if (act.down) {
            this.cyclePlayerColor(act.slot, 1);
          } else if (act.confirm) {
            this.startFromSquadSelect();
            break;
          }
        } else if (this.phase === 'stage_select') {
          if (act.left) {
            this.moveStageCursor(-1, 0);
          } else if (act.right) {
            this.moveStageCursor(1, 0);
          } else if (act.up) {
            this.moveStageCursor(0, -1);
          } else if (act.down) {
            this.moveStageCursor(0, 1);
          } else if (act.prevTab) {
            this.cycleWorld(-1);
          } else if (act.nextTab) {
            this.cycleWorld(1);
          } else if (act.cancel) {
            this.setPhase('select');
            break;
          } else if (act.confirm) {
            this.tryDeployStageCursor();
            break;
          }
        } else if (this.phase === 'clear') {
          if (act.cancel) {
            this.restartStage();
            break;
          }
          if (act.confirm) {
            this.weaponPickup = null;
            this.clearDelay = null;
    this.gameOverDelay = null;
            this.enemies.reset();
            this.combat.reset();
            this.bossLocked = false;
            this.bossGateTriggered = false;
            this.setPhase('stage_select');
            break;
          }
        } else if (this.phase === 'gameover') {
          if (act.confirm) {
            this.restartStage();
            break;
          }
          if (act.cancel) {
            this.gameOverDelay = null;
            this.setPhase(this.campaign.introCleared ? 'stage_select' : 'select');
            break;
          }
        } else if (this.phase === 'ending') {
          if (act.confirm || act.cancel) {
            this.setPhase('stage_select');
            break;
          }
        }
      }
      this.input.endFrame();
      return;
    }

    // Pause toggle from Switch Pro (+) / Xbox Menu / PS Options during gameplay
    if (this.phase === 'playing' && !this.story.isCutsceneActive() && this.input.pollPausePressed()) {
      this.togglePause();
      this.input.endFrame();
      return;
    }

    if (this.phase === 'playing' && this.paused) {
      const menuActions = this.input.pollMenuActions();
      for (const act of menuActions) {
        if (act.up) {
          this.pauseCursor = (this.pauseCursor + 3) % 4;
          this.sound.play('uiMove');
          this.emitState();
        } else if (act.down) {
          this.pauseCursor = (this.pauseCursor + 1) % 4;
          this.sound.play('uiMove');
          this.emitState();
        } else if (act.cancel) {
          this.togglePause();
          break;
        } else if (act.confirm) {
          this.activatePauseOption(this.pauseCursor);
          break;
        }
      }
      this.input.endFrame();
      return;
    }

    // Update Area Transition Banner & detect lead player entering a new Act/Zone
    if (this.areaBanner) {
      this.areaBanner.timer -= dt;
      if (this.areaBanner.timer <= 0) {
        this.areaBanner = null;
      }
    }
    if (!this.bossLocked && this.stage.zones.length > 1) {
      const alive = this.players.filter((p) => !p.downed);
      const group = alive.length > 0 ? alive : this.players;
      if (group.length > 0) {
        let lead = group[0];
        for (let i = 1; i < group.length; i++) {
          const p = group[i];
          if (this.stage.layout === 'climb_elevator' ? p.y < lead.y : this.stage.layout === 'descent' ? p.y > lead.y : p.x > lead.x) {
            lead = p;
          }
        }
        const z = this.stage.getZoneAt(lead.x, lead.y);
        if (z && z.index !== this.currentZoneIndex) {
          this.currentZoneIndex = z.index;
          const cfg = getStageConfig(this.currentStageId);
          this.areaBanner = {
            code: z.code,
            name: z.name,
            subtitle: z.subtitle,
            accentColor: z.archetype === 'midboss_colosseum' || z.archetype === 'vert_atrium' ? '#ff4a70' : cfg.theme.accentColor,
            timer: 2.8,
            maxTimer: 2.8,
          };
          this.sound.play('uiMove');
        }
      }
    }

    // Live mid-stage radio comms triggers (non-blocking, normalized 0..1 progress)
    this.story.checkStageTriggers(this.currentStageId, this.stage.getProgressRatio(this.players));

    // Hitstop during VANGUARD LINK BURST cut-in pauses physics while combat animates the banner
    if (this.combat.isHitstop()) {
      this.combat.update(dt, this.players, this.stage, this.enemies.enemies);
      this.input.endFrame();
      return;
    }

    // Update moving platforms, phase hologram platforms, and hazard pulses
    this.stage.update(dt, this.stageTime);

    // Update each player independently (flat architecture, no 1P special casing)
    for (const p of this.players) {
      if (this.players.length > 1 && !this.manualWarpTargetPlayers.has(p.id)) {
        const closestToBoss = this.findFurthestAliveAlly(p);
        if (closestToBoss) {
          p.warpTargetId = closestToBoss.id;
        }
      }
      const snap = this.input.pollPlayer(p.id, p, this.players, dt);

      if (!p.downed && snap.targetSwitchPressed && this.players.length > 1) {
        this.cycleWarpTarget(p);
        this.sound.play('uiMove');
      }
      if (!p.downed && snap.warpPressed && this.players.length > 1 && p.warpCooldown <= 0) {
        const target = this.resolveWarpTarget(p);
        if (target) {
          this.performWarp(p, target, false);
          this.input.rumble(p.id, 0.4, 0.25, 110);
        }
      }
      if (!p.downed && snap.weaponSwitchPressed) {
        this.cycleWeapon(p);
      }
      if (!p.downed && snap.linkPressed) {
        const burst = this.combat.tryTriggerLinkBurst(p, this.players, this.enemies.enemies);
        if (burst) {
          this.sound.play('linkBurst');
          this.narration.announce('ヴァンガード・リンクバースト、発動！', 'hq');
          for (const part of burst.participants) {
            this.input.rumble(part.id, 0.9, 0.8, 320);
          }
        }
      }

      const events = p.update(dt, snap, this.stage);

      // Physical containment walls while Mid-Boss or Boss arena is sealed
      if (this.midBossLocked && this.stage.midBossArena) {
        const a = this.stage.midBossArena;
        const padX = p.width * 0.5 + 10;
        if (p.x < a.minX + padX) {
          p.x = a.minX + padX;
          if (p.vx < 0) p.vx = 0;
        } else if (p.x > a.maxX - padX) {
          p.x = a.maxX - padX;
          if (p.vx > 0) p.vx = 0;
        }
        if (this.stage.layout !== 'horizontal') {
          if (p.y > a.floorY) {
            p.y = a.floorY;
            p.vy = 0;
            p.grounded = true;
            p.jumpsRemaining = p.maxJumps;
          } else if (p.y - p.height < a.minY + 8) {
            p.y = a.minY + p.height + 8;
            if (p.vy < 0) p.vy = 0;
          }
        }
      } else if (this.bossLocked) {
        if (this.stage.layout === 'horizontal') {
          const minX = this.stage.bossArenaStartX + p.width * 0.5 + 8;
          if (p.x < minX) {
            p.x = minX;
            if (p.vx < 0) p.vx = 0;
          }
        } else {
          if (p.y > this.stage.bossFloorY) {
            p.y = this.stage.bossFloorY;
            p.vy = 0;
            p.grounded = true;
            p.jumpsRemaining = p.maxJumps;
          } else if (p.y - p.height < this.stage.bossArenaMinY + 8) {
            p.y = this.stage.bossArenaMinY + p.height + 8;
            if (p.vy < 0) p.vy = 0;
          }
        }
      }
      if (events.jumped || events.doubleJumped) {
        this.playSfx('jump');
      }
      if (events.dashed) {
        this.playSfx('dash');
      }
      if (events.chargeReadyLevel >= 1) {
        this.playSfx('chargeFull');
        if (events.chargeReadyLevel === 2) {
          this.input.rumble(p.id, 0.25, 0.15, 80);
        }
      }
      if (events.attackTriggered) {
        const sfx = this.combat.spawnPlayerAttack(
          p,
          events.attackType,
          events.chargeLevel,
          this.players,
          this.enemies.enemies,
        );
        this.playSfx(sfx);
        if (events.attackType === 'charge' && events.chargeLevel >= 1) {
          const burst = this.combat.recordFullChargeRelease(p, this.players, this.enemies.enemies);
          if (burst) {
            this.sound.play('linkBurst');
            this.narration.announce('ヴァンガード・リンクバースト、発動！', 'hq');
            for (const part of burst.participants) {
              this.input.rumble(part.id, 0.9, 0.8, 320);
            }
          }
        }
      }
    }

    this.input.endFrame();

    // Rescue Revive: alive ally within 48px revives downed ally in 1.5s at 50% HP
    this.updateRescueRevive(dt);

    // Individual stock respawn when 15s revive countdown expires
    for (const p of this.players) {
      if (p.downed && p.downedTimer <= 0 && p.lives > 0) {
        const ally = this.players.find((o) => o.id !== p.id && !o.downed);
        const safe = ally
          ? { x: Math.max(60, Math.min(this.stage.width - 60, ally.x - 28)), y: ally.y - 6 }
          : this.bossLocked
            ? { x: this.stage.layout === 'horizontal' ? this.stage.bossArenaStartX + 120 + p.id * 44 : 260 + p.id * 52, y: this.stage.bossFloorY }
            : this.stage.findSafeRespawn(p.x, p.y);
        p.respawnFromStock(safe.x, safe.y);
        this.sound.play('revive');
        this.warpEffects.push({
          x: p.x,
          y: p.y,
          accentColor: p.accentColor,
          life: 0.5,
          maxLife: 0.5,
          kind: 'arrive',
        });
        this.combat.spawnPopup(p.x, p.y - 68, `RESPAWN (x${p.lives})`, p.accentColor, 1.05, 'warp');
      }
    }

    // All-downed check: consume stock to respawn if ANY player still has lives; GAME OVER only when all lives === 0
    const allDowned = this.players.length > 0 && this.players.every((p) => p.downed);
    if (allDowned) {
      const hasAnyStock = this.players.some((p) => p.lives > 0);
      if (hasAnyStock) {
        this.gameOverDelay = null;
        if (this.allDownRespawnDelay === null) {
          this.allDownRespawnDelay = 1.0;
          this.sound.play('warp');
        } else {
          this.allDownRespawnDelay -= dt;
          if (this.allDownRespawnDelay <= 0) {
            this.allDownRespawnDelay = null;
            for (const p of this.players) {
              if (p.lives <= 0) continue;
              const safe = this.bossLocked
                ? { x: this.stage.layout === 'horizontal' ? this.stage.bossArenaStartX + 120 + p.id * 44 : 260 + p.id * 52, y: this.stage.bossFloorY }
                : this.stage.findSafeRespawn(p.x, p.y);
              p.respawnFromStock(safe.x, safe.y);
              this.warpEffects.push({
                x: p.x,
                y: p.y,
                accentColor: p.accentColor,
                life: 0.5,
                maxLife: 0.5,
                kind: 'arrive',
              });
              this.combat.spawnPopup(p.x, p.y - 68, `RESPAWN (x${p.lives})`, p.accentColor, 1.1, 'warp');
            }
            this.sound.play('revive');
          }
        }
      } else {
        this.allDownRespawnDelay = null;
        if (this.gameOverDelay === null) {
          this.gameOverDelay = 1.1;
          this.sound.play('bossAlarm');
          for (const p of this.players) {
            this.input.rumble(p.id, 0.7, 0.6, 260);
          }
          this.story.showRadio(
            {
              speaker: 'hq',
              speakerName: 'OP: SERA',
              text: '残機ゼロ……緊急撤退シーケンスを起動する！',
              accentColor: '#ff4466',
            },
            2.6,
          );
        } else {
          this.gameOverDelay -= dt;
          if (this.gameOverDelay <= 0) {
            this.gameOverDelay = null;
            this.setPhase('gameover');
            return;
          }
        }
      }
    } else {
      this.gameOverDelay = null;
      this.allDownRespawnDelay = null;
    }

    // Update HP / 1UP pickups
    this.updatePickups(dt);

    // Secret room hint & Upgrade Capsule trigger
    this.updateSecretRoom();

    // Sealed Mid-Boss Arena trigger: lock area physically until Dark Rival is defeated!
    if (
      this.stage.midBossArena &&
      !this.midBossLocked &&
      !this.midBossDefeated &&
      !this.bossLocked &&
      this.enemies.hasAliveMidBoss()
    ) {
      const a = this.stage.midBossArena;
      const alive = this.players.filter((p) => !p.downed);
      const entered = alive.some((p) => {
        if (this.stage.layout === 'horizontal') {
          return p.x >= a.minX + 48 && p.x <= a.maxX - 48;
        }
        return (
          p.x >= a.minX &&
          p.x <= a.maxX &&
          p.y >= (a.triggerMinY ?? a.minY) &&
          p.y <= (a.triggerMaxY ?? a.floorY)
        );
      });
      if (entered) {
        this.midBossLocked = true;
        this.enemies.activateMidBoss();
        for (let i = 0; i < this.players.length; i++) {
          const pl = this.players[i];
          const outside =
            pl.x < a.minX + 24 ||
            pl.x > a.maxX - 24 ||
            (this.stage.layout !== 'horizontal' && (pl.y < a.minY || pl.y > a.maxY));
          if (outside) {
            this.warpEffects.push({
              x: pl.x,
              y: pl.y,
              accentColor: pl.accentColor,
              life: 0.45,
              maxLife: 0.45,
              kind: 'depart',
            });
            pl.x = a.minX + 120 + i * 44;
            pl.y = a.floorY;
            pl.vx = 0;
            pl.vy = 0;
            pl.invulnTimer = Math.max(pl.invulnTimer, 1.5);
            this.warpEffects.push({
              x: pl.x,
              y: pl.y,
              accentColor: pl.accentColor,
              life: 0.55,
              maxLife: 0.55,
              kind: 'arrive',
            });
          }
        }
        this.sound.play('bossAlarm');
        this.story.showRadio(
          {
            speaker: 'hq',
            speakerName: 'ALERT // LOCKDOWN',
            text: 'ダークライバル強襲！撃破するまでエリアを物理封鎖する！',
            accentColor: '#ff3868',
          },
          4.2,
        );
      }
    }

    // Update union-AI enemies & boss gate auto-merge
    const activeRects = this.camera.getActiveCameraRects();
    const enemyResult = this.enemies.update(dt, this.players, activeRects, this.combat);
    this.bossGateTriggered = this.enemies.bossGateTriggered;
    if (enemyResult.bossGateJustTriggered) {
      this.sound.play('bossAlarm');
      this.narration.announce('警告！ボスエリア到達！全機、合流転送を開始します！', 'hq');
      this.syncBgmTrack();
    }
    // Item drops from defeated enemies & Dark Mid-Bosses
    if (enemyResult.killedEnemies.length > 0) {
      for (const kill of enemyResult.killedEnemies) {
        if (kill.kind === 'miniboss') {
          this.unlockMidBossArena(kill.x, kill.y);
        } else if (kill.kind !== 'boss') {
          const r = Math.random();
          if (r < 0.07) {
            this.spawnPickup('hp_large', kill.x, kill.y - 20, -190);
          } else if (r < 0.33) {
            this.spawnPickup('hp_small', kill.x, kill.y - 20, -170);
          }
        }
      }
    }
    if (enemyResult.bossMergeEvent) {
      this.bossLocked = enemyResult.bossMergeEvent.bossLocked;
      for (const tp of enemyResult.bossMergeEvent.teleportPlayers) {
        const player = this.players.find((pl) => pl.id === tp.playerId);
        if (!player) continue;
        this.warpEffects.push({
          x: player.x,
          y: player.y,
          accentColor: player.accentColor,
          life: 0.45,
          maxLife: 0.45,
          kind: 'depart',
        });
        player.x = tp.x;
        player.y = tp.y;
        player.vx = 0;
        player.vy = 0;
        player.invulnTimer = Math.max(player.invulnTimer, 1.5);
        this.warpEffects.push({
          x: player.x,
          y: player.y,
          accentColor: player.accentColor,
          life: 0.55,
          maxLife: 0.55,
          kind: 'arrive',
        });
      }
      this.sound.play('warp');
      // Play Boss Intro cutscene while boss attacks stay paused
      const cfg = getStageConfig(this.currentStageId);
      const introLines = this.story.getStageBossIntro(this.currentStageId);
      if (introLines.length > 0) {
        this.story.startCutscene(
          introLines,
          `TARGET // ${cfg.bossName}`,
          () => this.enemies.releaseBossIntro(),
          true,
        );
      } else {
        this.enemies.releaseBossIntro();
      }
    }
    if (enemyResult.bossPhase2JustTriggered) {
      this.sound.play('bossAlarm');
      this.syncBgmTrack();
      this.story.startCutscene(
        this.story.getOmegaPhase2(),
        'PHASE 2 // OMEGA OVERDRIVE',
        undefined,
        true,
      );
    }
    if (enemyResult.bossJustDefeated) {
      this.sound.play('linkBurst');
      const boss = this.enemies.boss;
      if (this.currentStageId === 'intro') {
        // Intro boss drops NO weapon! Mark intro cleared, play debrief, then go to clear -> stage_select.
        this.campaign.markStageCleared('intro');
        this.story.startCutscene(
          this.story.getStageClearDialogue('intro'),
          'PROLOGUE DEBRIEF',
          () => {
            this.phase = 'clear';
            this.clearAutoReturnTimer = 3.2;
            this.sound.play('linkBurst');
          },
          true,
        );
      } else if (this.currentStageId === 'space_final') {
        // Grand True Ending after conquering all 4 Worlds!
        this.campaign.markStageCleared('space_final');
        this.story.startCutscene(
          this.story.getTrueEnding(),
          'GRAND FINALE // COSMOS CONQUERED',
          () => {
            this.phase = 'ending';
            this.clearAutoReturnTimer = 6.5;
            this.sound.play('linkBurst');
          },
          true,
        );
      } else if (
        this.currentStageId === 'final' ||
        this.currentStageId === 'sky_final' ||
        this.currentStageId === 'ocean_final'
      ) {
        // World Final Boss defeated -> unlock next World (Cyber -> Sky -> Ocean -> Space)!
        this.campaign.markStageCleared(this.currentStageId);
        const nextWorld: WorldId =
          this.currentStageId === 'final'
            ? 'sky'
            : this.currentStageId === 'sky_final'
              ? 'ocean'
              : 'space';
        this.story.startCutscene(
          this.story.getWorldUnlockedDialogue(nextWorld),
          `NEW AREA UNLOCKED // ${getWorldMeta(nextWorld).code}`,
          () => {
            this.selectedWorldId = nextWorld;
            this.stageSelectCursor = 0;
            this.phase = 'clear';
            this.clearAutoReturnTimer = 3.2;
            this.sound.play('linkBurst');
          },
          true,
        );
      } else {
        // One of the 8 campaign stages: drop unique weapon core
        this.campaign.markStageCleared(this.currentStageId);
        const wid = weaponForStage(this.currentStageId);
        if (wid) {
          const bx = boss ? boss.x : this.players[0]?.x ?? 0;
          this.weaponPickup = {
            weaponId: wid,
            x: Math.max(60, Math.min(this.stage.width - 60, bx)),
            y: this.stage.floorY - 120,
            age: 0,
            state: 'dropping',
            collectTimer: 0,
            color: BOSS_WEAPONS[wid].glowColor,
          };
          this.pickupAutoTimer = 0;
        } else {
          this.clearDelay = 1.5;
        }
      }
    }

    // Update combat pool (projectiles, slash arcs, hit sparks, popups, link burst)
    this.combat.update(dt, this.players, this.stage, this.enemies.enemies);

    // Fail-safe: immediately release mid-boss lockdown the very frame the mid-boss dies
    if (this.midBossLocked && !this.enemies.hasAliveMidBoss()) {
      const deadMb = this.enemies.enemies.find((e) => e.kind === 'miniboss');
      this.unlockMidBossArena(deadMb?.x, deadMb?.y);
    }

    // Update warp visual effects
    for (let i = this.warpEffects.length - 1; i >= 0; i--) {
      const fx = this.warpEffects[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        this.warpEffects.splice(i, 1);
      }
    }

    // Update dynamic camera system
    this.camera.update(
      this.players,
      this.stage,
      this.splitMode,
      this.bossLocked,
      dt,
      this.getActiveLockedArenaRect(),
      this.getOnlineFocusPlayerId(),
    );
  }

  private updateRescueRevive(dt: number): void {
    for (const target of this.players) {
      if (!target.downed || target.downedTimer <= 0) continue;

      let rescuerNearby = false;
      for (const ally of this.players) {
        if (ally.id === target.id || ally.downed) continue;
        const dist = Math.hypot(ally.x - target.x, ally.y - target.y);
        if (dist <= 48) {
          rescuerNearby = true;
          break;
        }
      }

      if (rescuerNearby) {
        target.reviveProgress += dt;
        if (target.reviveProgress >= 1.5) {
          target.revive();
          this.sound.play('revive');
          this.combat.spawnRing(target.x, target.y - 26, 46, target.accentColor, 0.45);
          this.combat.spawnPopup(target.x, target.y - 68, 'REVIVED!', '#10ffb0', 1.2, 'sync');
        }
      } else {
        target.reviveProgress = Math.max(0, target.reviveProgress - dt * 0.5);
      }
    }
  }

  private findFurthestAliveAlly(player: Player): Player | null {
    const candidates = this.players.filter((other) => other.id !== player.id && !other.downed);
    if (candidates.length === 0) return null;

    // Target live boss position when alive, otherwise stage boss arena position
    const boss = this.enemies.boss;
    const bossX =
      boss && !boss.dead
        ? boss.x
        : this.stage.layout === 'horizontal'
          ? this.stage.bossArenaStartX + 560
          : 1180;
    const bossY = boss && !boss.dead ? boss.y : this.stage.bossFloorY;

    const score = (p: Player): number => {
      if (this.stage.layout === 'climb_elevator') {
        return Math.max(0, p.y - bossY) + Math.abs(p.x - bossX) * 0.05;
      }
      if (this.stage.layout === 'descent') {
        return Math.max(0, bossY - p.y) + Math.abs(p.x - bossX) * 0.05;
      }
      return Math.max(0, bossX - p.x) + Math.hypot(p.x - bossX, p.y - bossY) * 0.1;
    };

    candidates.sort((a, b) => score(a) - score(b));
    return candidates[0];
  }

  private cycleWarpTarget(player: Player): void {
    const count = this.players.length;
    if (count <= 1) return;
    let next = (player.warpTargetId + 1) % count;
    for (let step = 0; step < count; step++) {
      const candidate = this.players[next];
      if (candidate && candidate.id !== player.id && !candidate.downed) {
        player.warpTargetId = candidate.id;
        this.manualWarpTargetPlayers.add(player.id);
        return;
      }
      next = (next + 1) % count;
    }
  }

  private resolveWarpTarget(player: Player): Player | null {
    const candidates = this.players.filter((other) => other.id !== player.id && !other.downed);
    if (candidates.length === 0) return null;

    if (this.players.length === 2) {
      return candidates[0];
    }

    if (this.manualWarpTargetPlayers.has(player.id)) {
      const explicit = candidates.find((c) => c.id === player.warpTargetId);
      if (explicit) return explicit;
    }

    // Default: alive ally closest to the boss
    const closest = this.findFurthestAliveAlly(player);
    if (closest) {
      player.warpTargetId = closest.id;
    }
    return closest;
  }

  private performWarp(src: Player, dst: Player, ignoreCooldown: boolean): void {
    if (!ignoreCooldown && src.warpCooldown > 0) return;
    this.manualWarpTargetPlayers.delete(src.id);

    this.warpEffects.push({
      x: src.x,
      y: src.y,
      accentColor: src.accentColor,
      life: 0.45,
      maxLife: 0.45,
      kind: 'depart',
    });

    const offsetX = dst.facing * -28;
    src.x = Math.max(40, Math.min(this.stage.width - 40, dst.x + offsetX));
    src.y = dst.y - 6;
    src.facing = dst.facing;
    src.grantWarpArrival();

    this.warpEffects.push({
      x: src.x,
      y: src.y,
      accentColor: src.accentColor,
      life: 0.55,
      maxLife: 0.55,
      kind: 'arrive',
    });
    this.playSfx('warp');
  }

  private render(): void {
    const cfg = getStageConfig(this.currentStageId);
    this.renderer.render(
      this.ctx,
      {
        phase: this.phase,
        players: this.players,
        stage: this.stage,
        viewports: this.camera.getViewports(),
        cameraLayout: this.camera.getLayout(),
        cameraZoom: this.camera.getZoom(),
        hasSaveData: this.hasSaveData(),
        titleCursor: this.titleCursor,
        titleConfirmNewGame: this.titleConfirmNewGame,
        titleConfirmChoice: this.titleConfirmChoice,
        splitMode: this.splitMode,
        linkGauge: this.combat.getLinkGauge(),
        fps: this.fps,
        time: this.stageTime,
        warpEffects: this.warpEffects,
        bossLocked: this.bossLocked,
        bossGateTriggered: this.bossGateTriggered,
        bossWarningTimer: this.enemies.bossWarningTimer,
        unlockedWeapons: this.unlockedWeapons,
        weaponPickup: this.weaponPickup,
        weaponBanner: this.weaponBanner,
        lastAcquiredWeapon: this.lastAcquiredWeapon,
        currentStageId: this.currentStageId,
        stageTitle: cfg.title,
        stageSubtitle: cfg.subtitle,
        stageTheme: cfg.theme,
        clearedStages: [...this.campaign.clearedStages],
        introCleared: this.campaign.introCleared,
        finalUnlocked: this.campaign.isWorldFinalUnlocked(this.selectedWorldId),
        stageSelectCursor: this.stageSelectCursor,
        selectedWorldId: this.selectedWorldId,
        unlockedWorlds: this.campaign.getUnlockedWorlds(),
        activeDialogue: this.story.getActiveDialogue(),
        radioComms: this.story.getRadioComms(),
        finalCleared: this.campaign.finalCleared,
        bossName: this.enemies.boss?.bossName ?? cfg.bossName,
        bossPhase: this.enemies.boss?.phase ?? 1,
        paused: this.paused,
        pauseCursor: this.pauseCursor,
        pickups: this.pickups,
        connectedPads: this.input.getGamepadInfos().length,
        hasSwitchPro: this.input.getGamepadInfos().some((g) => g.isSwitchPro),
        activeMidBoss: this.getActiveMidBossHud(),
        bgmEnabled: this.bgm.isEnabled(),
        voiceEnabled: this.narration.isEnabled(),
        sfxEnabled: !this.sound.isMuted(),
        unlockedUpgrades: [...this.campaign.unlockedUpgrades],
        areaBanner: this.areaBanner,
        currentZoneIndex: this.currentZoneIndex,
        stageProgress: this.stage.getProgressRatio(this.players),
        midBossLocked: this.midBossLocked,
        clearAutoReturnTimer: this.clearAutoReturnTimer,
      },
      this.combat.getRenderData(),
      this.enemies.enemies,
      this.enemies.bossWarningTimer,
    );
  }

  private emitState(): void {
    if (this.stateListener) {
      this.stateListener(this.getState());
    }
  }

  private exposeDebugHandle(): void {
    const handle: GameDebugHandle = {
      setPhase: (phase: GamePhase) => this.setPhase(phase),
      setPlayerHero: (playerId: number, heroId: HeroId) => this.setPlayerHero(playerId, heroId),
      triggerAttack: (playerId?: number, chargeLevel?: 0 | 1 | 2) =>
        this.triggerAttack(playerId, chargeLevel),
      triggerLinkBurst: (activatorId?: number) => this.triggerLinkBurst(activatorId),
      triggerBossGate: () => this.triggerBossGate(),
      downPlayer: (playerId?: number) => this.downPlayer(playerId),
      setPlayerCount: (count: number) => this.setPlayerCount(count),
      setAiEnabled: (enabled: boolean) => this.setAiEnabled(enabled),
      setSplitMode: (mode: SplitMode) => this.setSplitMode(mode),
      spreadPlayers: () => this.spreadPlayers(),
      gatherPlayers: () => this.gatherPlayers(),
      forceWarp: (fromId?: number, toId?: number) => this.forceWarp(fromId, toId),
      fillLinkGauge: () => this.fillLinkGauge(),
      unlockWeapon: (id?: WeaponId) => this.unlockWeapon(id),
      lockAllWeapons: () => this.lockAllWeapons(),
      equipWeapon: (playerId: number, id: WeaponId | null) => this.equipWeapon(playerId, id),
      restartStage: () => this.restartStage(),
      selectStage: (id: StageId) => this.selectStage(id),
      selectWorld: (worldId: WorldId) => this.selectWorld(worldId),
      unlockAllStages: () => this.unlockAllStages(),
      skipDialogue: () => this.skipDialogue(),
      killBoss: () => this.killBoss(),
      toggleBgm: () => this.toggleBgm(),
      toggleVoice: () => this.toggleVoice(),
      togglePause: () => this.togglePause(),
      warpToSecretRoom: () => this.warpToSecretRoom(),
      getState: () => this.getState(),
    };
    window.__GAME__ = handle;
  }

  private updateSecretRoom(): void {
    const sr = this.stage.secretRoom;
    if (!sr) return;

    // 1. Subtle proximity radio hint when approaching hidden access point
    if (!this.secretHintFired) {
      const nearHint = this.players.some(
        (p) => !p.downed && Math.hypot(p.x - sr.hintX, p.y - sr.hintY) <= 340,
      );
      if (nearHint) {
        this.secretHintFired = true;
        this.story.showRadio(
          {
            speaker: 'hq',
            speakerName: 'SCANNER // HINT',
            text: sr.radioHint,
            accentColor: UPGRADE_CATALOG[sr.upgradeId].color,
          },
          5.2,
        );
      }
    }

    // 2. Capsule interaction: touch to unlock permanent upgrade event (or full heal if already unlocked)
    if (this.secretRoomVisitedThisRun) return;
    const touched = this.players.find(
      (p) => !p.downed && Math.hypot(p.x - sr.capsuleX, p.y - 26 - (sr.capsuleY - 36)) <= 58,
    );
    if (!touched) return;

    this.secretRoomVisitedThisRun = true;
    const spec = UPGRADE_CATALOG[sr.upgradeId];
    const newlyUnlocked = this.campaign.unlockUpgrade(sr.upgradeId);
    this.syncPlayerUpgrades();

    // Full squad heal & revive bonus + flashy celebration ring
    for (const p of this.players) {
      if (p.downed) p.revive();
      if (newlyUnlocked && sr.upgradeId === 'overlink') {
        p.addStock(1);
      }
      p.hp = p.maxHp;
      p.invulnTimer = Math.max(p.invulnTimer, 1.5);
    }
    this.combat.spawnRing(sr.capsuleX, sr.capsuleY - 40, 140, spec.color, 0.8);
    this.combat.spawnPopup(
      sr.capsuleX,
      sr.capsuleY - 96,
      newlyUnlocked ? `UPGRADE: ${spec.name}!` : 'SQUAD FULL HEAL!',
      spec.color,
      1.3,
      'warp',
    );
    this.sound.play(newlyUnlocked ? 'linkBurst' : 'revive');

    if (newlyUnlocked) {
      this.story.startCutscene(
        this.story.getUpgradeEventDialogue(sr.upgradeId),
        `UPGRADE EVENT // ${spec.name}`,
        undefined,
        true,
      );
    } else {
      this.story.showRadio(
        {
          speaker: 'hq',
          speakerName: 'Dr. KRONOS [BACKUP]',
          text: `${spec.name}は既にインストール済みだ。全隊員のHPを完全回復した！`,
          accentColor: spec.color,
        },
        4.2,
      );
    }
    this.emitState();
  }
}

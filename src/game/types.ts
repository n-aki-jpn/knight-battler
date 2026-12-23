// Core dimensions & fixed timestep constants
export const LOGICAL_W = 800;
export const LOGICAL_H = 450;
export const FIXED_DT = 1 / 60;

// Strict character rendering scales (AGENTS.md Section 2)
export const HERO_DRAW_HEIGHT = 58;
export const ENEMY_DRAW_HEIGHT = 54;
export const BOSS_DRAW_HEIGHT = 110;

// Stage & boss constants
export const BOSS_GATE_X = 5560;

// Dynamic split-screen thresholds (3x zoom-out = 1.5x wider than 2x before split)
export const MIN_CAMERA_ZOOM = 1 / 3;
export const SPLIT_TRIGGER_W = 1920;
export const SPLIT_TRIGGER_H = 810;
export const SPLIT_MERGE_W = 1560;
export const SPLIT_MERGE_H = 645;

export type HeroId = 'ray' | 'axel' | 'iris' | 'kai' | 'aegis' | 'luna';

export const HERO_IDS: HeroId[] = ['ray', 'axel', 'iris', 'kai', 'aegis', 'luna'];

export interface HeroProfile {
  id: HeroId;
  name: string;
  title: string;
  hp: number;
  speedMult: number;
  maxJumps: number;
  hoverFloat: boolean;
  airDash: boolean;
  color: string;
}

export const HERO_PROFILES: Record<HeroId, HeroProfile> = {
  ray: {
    id: 'ray',
    name: 'RAY',
    title: '蒼炎のガンブレード',
    hp: 110,
    speedMult: 1.0,
    maxJumps: 1,
    hoverFloat: false,
    airDash: false,
    color: '#00f0ff',
  },
  axel: {
    id: 'axel',
    name: 'AXEL',
    title: '白銀のバスター',
    hp: 120,
    speedMult: 0.96,
    maxJumps: 1,
    hoverFloat: false,
    airDash: false,
    color: '#dceeff',
  },
  iris: {
    id: 'iris',
    name: 'IRIS',
    title: '漆黒のデュアルガンナー',
    hp: 95,
    speedMult: 1.08,
    maxJumps: 2,
    hoverFloat: false,
    airDash: true,
    color: '#ffd24d',
  },
  kai: {
    id: 'kai',
    name: 'KAI',
    title: '紅蓮のサイバーニンジャ',
    hp: 95,
    speedMult: 1.16,
    maxJumps: 2,
    hoverFloat: false,
    airDash: true,
    color: '#ff4d6d',
  },
  aegis: {
    id: 'aegis',
    name: 'AEGIS',
    title: '黄金の重装パラディン',
    hp: 150,
    speedMult: 0.90,
    maxJumps: 1,
    hoverFloat: false,
    airDash: false,
    color: '#ffb820',
  },
  luna: {
    id: 'luna',
    name: 'LUNA',
    title: '星彩のテクノメイジ',
    hp: 105,
    speedMult: 0.98,
    maxJumps: 1,
    hoverFloat: true,
    airDash: false,
    color: '#b87aff',
  },
};

export interface PlayerColorOption {
  name: string;
  hex: string;
  /** Target hue in degrees for sprite recoloring, or null for original base sprite */
  hueDeg: number | null;
}

export const PLAYER_COLOR_PALETTE: readonly PlayerColorOption[] = [
  { name: 'CYAN', hex: '#00f0ff', hueDeg: null },
  { name: 'EMERALD', hex: '#10ffb0', hueDeg: 152 },
  { name: 'AMBER', hex: '#ffb820', hueDeg: 38 },
  { name: 'MAGENTA', hex: '#ff38c8', hueDeg: 316 },
  { name: 'CRIMSON', hex: '#ff4455', hueDeg: 352 },
  { name: 'VIOLET', hex: '#a864ff', hueDeg: 268 },
] as const;

export const PLAYER_ACCENT_COLORS = [
  '#00f0ff', // 1P Cyan
  '#10ffb0', // 2P Emerald
  '#ffb820', // 3P Amber
  '#ff38c8', // 4P Magenta
] as const;

export const HERO_DISPLAY_NAMES: Record<HeroId, string> = {
  ray: 'RAY',
  axel: 'AXEL',
  iris: 'IRIS',
  kai: 'KAI',
  aegis: 'AEGIS',
  luna: 'LUNA',
};

export const HERO_DEFAULT_ORDER: readonly HeroId[] = ['ray', 'axel', 'iris', 'kai'];

export type GamePhase =
  | 'title'
  | 'select'
  | 'stage_select'
  | 'playing'
  | 'clear'
  | 'ending'
  | 'gameover';

export type WorldId = 'cyber' | 'sky' | 'ocean' | 'space';

export const WORLD_ORDER: readonly WorldId[] = ['cyber', 'sky', 'ocean', 'space'];

export type StageId =
  | 'intro'
  // World 1: Cyber City (9 stages)
  | 'magma'
  | 'cryo'
  | 'volt'
  | 'venom'
  | 'gravity'
  | 'solar'
  | 'hydro'
  | 'phantom'
  | 'final'
  // World 2: Sky Archipelago (9 stages)
  | 'sky_clouds'
  | 'sky_wind'
  | 'sky_airship'
  | 'sky_thunder'
  | 'sky_spire'
  | 'sky_rainbow'
  | 'sky_dive'
  | 'sky_aurora'
  | 'sky_final'
  // World 3: Deep Ocean Realm (9 stages)
  | 'ocean_coral'
  | 'ocean_ruins'
  | 'ocean_vortex'
  | 'ocean_kelp'
  | 'ocean_rise'
  | 'ocean_vent'
  | 'ocean_trench'
  | 'ocean_wreck'
  | 'ocean_final'
  // World 4: Galactic Frontier (9 stages)
  | 'space_orbit'
  | 'space_asteroid'
  | 'space_lunar'
  | 'space_nebula'
  | 'space_elevator'
  | 'space_dyson'
  | 'space_singularity'
  | 'space_warp'
  | 'space_final';

export type BossArchetype =
  | 'recon_titan'
  | 'titan'
  | 'valkyrie'
  | 'griffon'
  | 'hydra'
  | 'phantom_grav'
  | 'phoenix'
  | 'leviathan'
  | 'shogun'
  | 'omega';

export interface StageTheme {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  tintColor: string;
  platformTop: string;
  platformTrim: string;
  accentColor: string;
  fogColor: string;
}

export type StorySpeaker =
  | 'narration'
  | 'hq'
  | 'ray'
  | 'axel'
  | 'iris'
  | 'kai'
  | 'aegis'
  | 'luna'
  | 'boss'
  | 'omega';

export interface DialogueLine {
  speaker: StorySpeaker;
  speakerName: string;
  text: string;
  accentColor?: string;
  portraitHero?: HeroId;
  bossThemeColor?: string;
}

export interface ActiveDialogueState {
  lines: DialogueLine[];
  index: number;
  charProgress: number;
  title?: string;
  skippable: boolean;
}

export interface RadioCommsState {
  speaker: StorySpeaker;
  speakerName: string;
  text: string;
  accentColor: string;
  timer: number;
  maxTimer: number;
}
export type SplitMode = 'horizontal' | 'vertical';
export type CameraLayout = 'single' | 'split-h' | 'split-v' | 'quad';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CameraViewport {
  /** Logical screen-space viewport rectangle inside 800x450 canvas */
  screen: Rect;
  /** World-space camera rectangle shown in this viewport */
  world: Rect;
  /** Player index (0..3) tracked by this viewport, or null for merged/radar */
  playerId: number | null;
  /** Viewport role */
  kind: 'merged' | 'player' | 'radar';
  /** Human-readable badge label (e.g., "1P", "2P", "ALL", "RADAR") */
  label: string;
  /** Accent border color */
  accentColor: string;
}

export interface Platform {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'ground' | 'bridge' | 'elevated' | 'arena';
  /** If true, player can jump up through from below and land on top */
  oneWay?: boolean;
}

export interface Pit {
  x: number;
  w: number;
  respawnX: number;
  respawnY: number;
}

export interface InputSnapshot {
  moveX: number; // -1..1
  moveY: number; // -1..1
  jumpHeld: boolean;
  jumpPressed: boolean;
  attackHeld: boolean;
  attackPressed: boolean;
  attackReleased: boolean;
  dashPressed: boolean;
  warpPressed: boolean;
  linkPressed: boolean;
  targetSwitchPressed: boolean;
  weaponSwitchPressed: boolean;
}

export interface PlayerState {
  id: number;
  heroId: HeroId;
  colorIndex: number;
  accentColor: string;
  x: number; // hitbox center X
  y: number; // hitbox bottom (feet) Y
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  grounded: boolean;
  jumpsRemaining: number;
  maxJumps: number;
  hp: number;
  maxHp: number;
  lives: number;
  maxLives: number;
  downed: boolean;
  downedTimer: number;
  reviveProgress: number;
  invulnTimer: number;
  hoverTimer: number;
  dashTimer: number;
  dashCooldown: number;
  attackTimer: number;
  chargeTime: number;
  warpCooldown: number;
  warpStrikeTimer: number;
  warpTargetId: number;
  /** Equipped boss-reward sub-weapon id (null = hero base kit) */
  equippedWeapon: WeaponId | null;
  attackDamageMult?: number;
  animTime: number;
  pose: 'idle' | 'run' | 'jump' | 'fall' | 'dash' | 'attack' | 'down';
}

export interface WarpEffect {
  x: number;
  y: number;
  accentColor: string;
  life: number;
  maxLife: number;
  kind: 'depart' | 'arrive';
}

export interface DebugConfig {
  aiEnabled: boolean;
  spreadMode: boolean;
  splitMode: SplitMode;
}

export interface PlayerSummarySnapshot {
  id: number;
  heroId: HeroId;
  colorIndex: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  lives: number;
  maxLives: number;
  downed: boolean;
  warpCooldown: number;
  warpTargetId: number;
  accentColor: string;
  grounded: boolean;
  equippedWeapon: WeaponId | null;
}

export interface GameSnapshot {
  phase: GamePhase;
  playerCount: number;
  splitMode: SplitMode;
  cameraLayout: CameraLayout;
  cameraZoom?: number;
  hasSaveData?: boolean;
  titleCursor?: 0 | 1;
  titleConfirmNewGame?: boolean;
  titleConfirmChoice?: 0 | 1;
  viewportCount: number;
  linkGauge: number;
  fps: number;
  aiEnabled: boolean;
  spreadMode: boolean;
  bossLocked: boolean;
  stageTime: number;
  assets?: {
    loaded: number;
    total: number;
    fallback: number;
    forceFallback: boolean;
  };
  players: PlayerSummarySnapshot[];
  unlockedWeapons: WeaponId[];
  weaponPickup: WeaponPickupState | null;
  connectedPads: number;
  hasSwitchPro: boolean;
  currentStageId: StageId;
  stageTitle: string;
  stageSubtitle: string;
  stageTheme: StageTheme;
  clearedStages: StageId[];
  introCleared: boolean;
  finalUnlocked: boolean;
  stageSelectCursor: number;
  selectedWorldId?: WorldId;
  unlockedWorlds?: WorldId[];
  activeDialogue: ActiveDialogueState | null;
  radioComms: RadioCommsState | null;
  finalCleared?: boolean;
  bossName?: string;
  bossPhase?: 1 | 2;
  bgmEnabled?: boolean;
  voiceEnabled?: boolean;
  bgmTrack?: string;
  bgmTrackLabel?: string;
  voiceSpeaking?: boolean;
  paused?: boolean;
  pauseCursor?: number;
  pickups?: StagePickup[];
  activeMidBoss?: MidBossHudState | null;
  unlockedUpgrades?: UpgradeId[];
}

export type WeaponId =
  | 'titan_arsenal'
  | 'cryo_lance'
  | 'volt_chain'
  | 'venom_burst'
  | 'grav_vortex'
  | 'plasma_nova'
  | 'hydro_pulse'
  | 'aero_blade';

export type UpgradeId = 'armor' | 'booster' | 'amplifier' | 'overlink';

export const UPGRADE_IDS: UpgradeId[] = ['armor', 'booster', 'amplifier', 'overlink'];

export interface UpgradeSpec {
  id: UpgradeId;
  shortCode: string;
  name: string;
  jpName: string;
  summary: string;
  color: string;
  stageId: StageId;
  stageHint: string;
}

export const UPGRADE_CATALOG: Record<UpgradeId, UpgradeSpec> = {
  armor: {
    id: 'armor',
    shortCode: 'ARM',
    name: 'ARMOR CORE',
    jpName: '防御装甲強化',
    summary: '最大HP +30% ＆ 被ダメージ -25%',
    color: '#38e8ff',
    stageId: 'magma',
    stageHint: 'SECTOR-01 溶鉱炉の上空に反応あり',
  },
  booster: {
    id: 'booster',
    shortCode: 'BST',
    name: 'HYPER BOOSTER',
    jpName: '機動・空中強化',
    summary: '移動速度 +18%・全キャラ空中ダッシュ＆ジャンプ+1・ダッシュCD -30%',
    color: '#ffd838',
    stageId: 'volt',
    stageHint: 'SECTOR-03 送電塔の高架上層に反応あり',
  },
  amplifier: {
    id: 'amplifier',
    shortCode: 'AMP',
    name: 'PLASMA AMPLIFIER',
    jpName: '攻撃・チャージ強化',
    summary: '全攻撃ダメージ +25% ＆ チャージ速度 +35%',
    color: '#c878ff',
    stageId: 'gravity',
    stageHint: 'SECTOR-05 軌道エレベーターの左壁奥に反応あり',
  },
  overlink: {
    id: 'overlink',
    shortCode: 'LNK',
    name: 'OVERLINK REACTOR',
    jpName: '連携・ワープ強化',
    summary: 'LINK蓄積 +50%・ワープCD半減・初期ストック +1',
    color: '#20f0b0',
    stageId: 'phantom',
    stageHint: 'SECTOR-08 電脳空間の上層隠し区画に反応あり',
  },
};

export interface SecretRoomSpec {
  upgradeId: UpgradeId;
  roomRect: Rect;
  capsuleX: number;
  capsuleY: number;
  hintX: number;
  hintY: number;
  hintDirection: 'up' | 'up-right' | 'left';
  hintLabel: string;
  radioHint: string;
  entryWarpX: number;
  entryWarpY: number;
}

export interface WeaponPickupState {
  weaponId: WeaponId;
  x: number;
  /** Feet/bottom Y of the hovering core (core center ≈ y - 22) */
  y: number;
  /** Seconds since spawn (for bob/pulse animation) */
  age: number;
  /** 'dropping' falls from boss, 'idle' waits, 'collected' plays absorb flash */
  state: 'dropping' | 'idle' | 'collected';
  /** Remaining time of collected flash (0.6s → 0) */
  collectTimer: number;
  color: string;
}

export interface WeaponBannerState {
  weaponId: WeaponId;
  /** e.g. "NEW WEAPON ACQUIRED: TITAN ARSENAL" */
  text: string;
  timer: number;
  maxTimer: number;
  color: string;
}

export interface StagePhysics {
  gravityScale: number;
  frictionScale: number;
  windX: number;
  fallSpeedScale: number;
  environmentLabel: string;
}

export interface MovingPlatform {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase: number;
  dx: number;
  dy: number;
}

export interface PhasePlatform {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  period: number;
  offset: number;
  solid: boolean;
  warning: boolean;
}

export interface BoostPad {
  x: number;
  y: number;
  w: number;
  dir: 1 | -1;
  launchVx: number;
  launchVy: number;
}

export interface UpdraftZone {
  x: number;
  y: number;
  w: number;
  h: number;
  liftAccel: number;
  kind: 'thermal' | 'current' | 'gravity';
}

export interface HazardPulse {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'lava' | 'lightning' | 'acid' | 'solar';
  period: number;
  offset: number;
  warnDuration: number;
  activeDuration: number;
  state: 'idle' | 'warn' | 'active';
  damage: number;
}

export interface ConveyorBelt {
  x: number;
  y: number;
  w: number;
  h: number;
  speedX: number;
}

export interface BouncePad {
  x: number;
  y: number;
  w: number;
  launchVy: number;
  animTimer?: number;
}

export interface CrumblePlatform {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  state: 'solid' | 'shaking' | 'broken';
  timer: number;
}

export interface LaserGate {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  period: number;
  offset: number;
  warnDuration: number;
  activeDuration: number;
  state: 'idle' | 'warn' | 'active';
  damage: number;
}

export type StageLayout = 'horizontal' | 'climb_elevator' | 'descent';

export type ZoneArchetype =
  | 'opening'
  | 'skyway_express'
  | 'vertical_spire'
  | 'chasm_gondola'
  | 'midboss_colosseum'
  | 'stepped_canyon'
  | 'final_approach'
  | 'vert_shaft'
  | 'vert_express'
  | 'vert_atrium'
  | 'vert_maze'
  | 'vert_rush';

export interface StageZoneMeta {
  index: number;
  code: string;
  name: string;
  subtitle: string;
  archetype: ZoneArchetype;
  /** World X (horizontal) or Y (vertical) start coordinate */
  startPos: number;
  /** World X (horizontal) or Y (vertical) end coordinate */
  endPos: number;
  /** Subtle per-zone atmospheric wash color */
  tintColor: string;
}

export interface AreaBannerState {
  code: string;
  name: string;
  subtitle: string;
  accentColor: string;
  timer: number;
  maxTimer: number;
}

export type PickupKind = 'hp_small' | 'hp_large' | 'stock_up';

export interface StagePickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vy: number;
  age: number;
  collected: boolean;
}

export interface MidBossHudState {
  name: string;
  hp: number;
  maxHp: number;
  accentColor: string;
}

export interface MidBossArenaSpec {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  floorY: number;
  triggerMinY?: number;
  triggerMaxY?: number;
}

export interface StageLike {
  stageId: StageId;
  layout: StageLayout;
  width: number;
  height: number;
  floorY: number;
  spawnX: number;
  spawnY: number;
  bossGateX: number;
  bossGateY: number;
  bossArenaStartX: number;
  bossArenaMinY: number;
  bossArenaMaxY: number;
  bossFloorY: number;
  platforms: Platform[];
  pits: Pit[];
  physics: StagePhysics;
  movingPlatforms: MovingPlatform[];
  phasePlatforms: PhasePlatform[];
  boostPads: BoostPad[];
  updrafts: UpdraftZone[];
  hazards: HazardPulse[];
  conveyors: ConveyorBelt[];
  bouncePads: BouncePad[];
  crumblePlatforms: CrumblePlatform[];
  laserGates: LaserGate[];
  icePlatforms?: boolean;
  secretRoom: SecretRoomSpec | null;
  midBossArena: MidBossArenaSpec | null;
  zones: StageZoneMeta[];
}

export interface RenderContextData {
  phase: GamePhase;
  players: PlayerState[];
  stage: StageLike;
  viewports: CameraViewport[];
  cameraLayout: CameraLayout;
  cameraZoom?: number;
  splitMode: SplitMode;
  linkGauge: number;
  fps: number;
  time: number;
  warpEffects: WarpEffect[];
  bossLocked: boolean;
  bossGateTriggered: boolean;
  bossWarningTimer?: number;
  unlockedWeapons: WeaponId[];
  weaponPickup: WeaponPickupState | null;
  /** Acquisition banner (also persists on clear screen while timer > 0; on clear screen use lastAcquiredWeapon) */
  weaponBanner: WeaponBannerState | null;
  /** Weapon acquired during this stage run (show on clear screen) */
  lastAcquiredWeapon: WeaponId | null;
  currentStageId: StageId;
  stageTitle: string;
  stageSubtitle: string;
  stageTheme: StageTheme;
  clearedStages: StageId[];
  introCleared: boolean;
  finalUnlocked: boolean;
  stageSelectCursor: number;
  selectedWorldId?: WorldId;
  unlockedWorlds?: WorldId[];
  activeDialogue: ActiveDialogueState | null;
  radioComms: RadioCommsState | null;
  finalCleared?: boolean;
  bossName?: string;
  bossPhase?: 1 | 2;
  hasSaveData?: boolean;
  titleCursor?: 0 | 1;
  titleConfirmNewGame?: boolean;
  titleConfirmChoice?: 0 | 1;
  paused?: boolean;
  pauseCursor?: number;
  pickups?: StagePickup[];
  connectedPads?: number;
  hasSwitchPro?: boolean;
  activeMidBoss?: MidBossHudState | null;
  bgmEnabled?: boolean;
  voiceEnabled?: boolean;
  sfxEnabled?: boolean;
  unlockedUpgrades?: UpgradeId[];
  areaBanner?: AreaBannerState | null;
  currentZoneIndex?: number;
  stageProgress?: number;
  midBossLocked?: boolean;
  clearAutoReturnTimer?: number | null;
}

export interface GameDebugHandle {
  setPhase: (phase: GamePhase) => void;
  setPlayerHero: (playerId: number, heroId: HeroId) => void;
  triggerAttack: (playerId?: number, chargeLevel?: 0 | 1 | 2) => void;
  triggerLinkBurst: (activatorId?: number) => boolean;
  triggerBossGate: () => void;
  downPlayer: (playerId?: number) => void;
  setPlayerCount: (count: number) => void;
  setAiEnabled: (enabled: boolean) => void;
  setSplitMode: (mode: SplitMode) => void;
  spreadPlayers: () => void;
  gatherPlayers: () => void;
  forceWarp: (fromId?: number, toId?: number) => void;
  fillLinkGauge: () => void;
  unlockWeapon: (id?: WeaponId) => void;
  lockAllWeapons: () => void;
  equipWeapon: (playerId: number, id: WeaponId | null) => void;
  selectStage: (id: StageId) => void;
  selectWorld?: (worldId: WorldId) => void;
  unlockAllStages: () => void;
  skipDialogue: () => void;
  killBoss: () => void;
  restartStage: () => void;
  toggleBgm?: () => boolean;
  toggleVoice?: () => boolean;
  togglePause?: () => void;
  warpToSecretRoom?: () => void;
  getState: () => GameSnapshot;
}

declare global {
  interface Window {
    __GAME__?: GameDebugHandle;
  }
}

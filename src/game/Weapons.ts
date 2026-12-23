import { StageId, WeaponId } from './types';
import { getStageConfig } from './StagesCatalog';

/**
 * Data-driven boss reward weapon registry.
 * To add a new boss weapon: extend `WeaponId` in types.ts, add an entry here,
 * and implement its fire pattern in CombatSystem.spawnWeaponAttack().
 */
export interface BossWeaponDef {
  id: WeaponId;
  name: string;
  /** Short HUD label (<= 6 chars) */
  shortName: string;
  /** Boss enemy kind that drops this weapon */
  sourceBoss: string;
  /** Campaign stage that rewards this weapon */
  sourceStage: StageId;
  description: string;
  color: string;
  glowColor: string;
  /** Seconds between normal fire bursts while attack is held */
  fireInterval: number;
}

export const BOSS_WEAPONS: Record<WeaponId, BossWeaponDef> = {
  titan_arsenal: {
    id: 'titan_arsenal',
    name: 'TITAN ARSENAL',
    shortName: 'TITAN',
    sourceBoss: 'boss',
    sourceStage: 'magma',
    description: 'ガトリング連射＋放物線追尾ミサイル。チャージで重衝撃波ストンプ。',
    color: '#ff5a2a',
    glowColor: '#ffb347',
    fireInterval: 0.16,
  },
  cryo_lance: {
    id: 'cryo_lance',
    name: 'CRYO LANCE',
    shortName: 'CRYO',
    sourceBoss: 'valkyrie',
    sourceStage: 'cryo',
    description: '敵を凍結減速させる高速氷槍。チャージで貫通グレイシャー・ランス。',
    color: '#38d8ff',
    glowColor: '#b8f4ff',
    fireInterval: 0.22,
  },
  volt_chain: {
    id: 'volt_chain',
    name: 'VOLT CHAIN',
    shortName: 'VOLT',
    sourceBoss: 'griffon',
    sourceStage: 'volt',
    description: '敵から敵へ跳躍する連鎖電撃弾。チャージで広域サンダーネット。',
    color: '#ffd838',
    glowColor: '#fff6a8',
    fireInterval: 0.2,
  },
  venom_burst: {
    id: 'venom_burst',
    name: 'VENOM BURST',
    shortName: 'VENOM',
    sourceBoss: 'hydra',
    sourceStage: 'venom',
    description: '着弾で毒霧を拡散する腐食弾。チャージで3連アシッドボム。',
    color: '#52e84a',
    glowColor: '#b6ff9a',
    fireInterval: 0.24,
  },
  grav_vortex: {
    id: 'grav_vortex',
    name: 'GRAV VORTEX',
    shortName: 'GRAV',
    sourceBoss: 'phantom_grav',
    sourceStage: 'gravity',
    description: '敵と弾を引き寄せる小型重力球。チャージで特大ブラックホール展開。',
    color: '#a855ff',
    glowColor: '#e2b8ff',
    fireInterval: 0.3,
  },
  plasma_nova: {
    id: 'plasma_nova',
    name: 'PLASMA NOVA',
    shortName: 'SOLAR',
    sourceBoss: 'phoenix',
    sourceStage: 'solar',
    description: '高熱プラズマ弾を扇状放射。チャージで太陽フレア爆発波。',
    color: '#ff9618',
    glowColor: '#ffe07a',
    fireInterval: 0.2,
  },
  hydro_pulse: {
    id: 'hydro_pulse',
    name: 'HYDRO PULSE',
    shortName: 'HYDRO',
    sourceBoss: 'leviathan',
    sourceStage: 'hydro',
    description: '敵弾を相殺する高圧水流パルス。チャージで大渦タイダルウェーブ。',
    color: '#1e90ff',
    glowColor: '#8cd4ff',
    fireInterval: 0.19,
  },
  aero_blade: {
    id: 'aero_blade',
    name: 'AERO BLADE',
    shortName: 'AERO',
    sourceBoss: 'shogun',
    sourceStage: 'phantom',
    description: '真空を斬り裂く高速ブーメラン刃。チャージで四方向サイクロン斬。',
    color: '#20f0b0',
    glowColor: '#a8ffe4',
    fireInterval: 0.17,
  },
};

export const ALL_WEAPON_IDS = Object.keys(BOSS_WEAPONS) as WeaponId[];

/** Which weapon a campaign stage rewards (tutorial & world finals reward null). */
export function weaponForStage(stageId: StageId): WeaponId | null {
  if (stageId === 'intro') return null;
  const cfg = getStageConfig(stageId);
  if (cfg?.rewardWeapon) return cfg.rewardWeapon;
  const def = ALL_WEAPON_IDS.map((id) => BOSS_WEAPONS[id]).find((d) => d.sourceStage === stageId);
  return def ? def.id : null;
}

/** Which weapon each boss kind drops (kept compatible with existing callers). */
export function weaponForBoss(bossKind = 'boss'): WeaponId | null {
  const def = ALL_WEAPON_IDS.map((id) => BOSS_WEAPONS[id]).find((d) => d.sourceBoss === bossKind);
  return def ? def.id : null;
}

const STORAGE_KEY = 'chromeVanguard.unlockedWeapons';

export function loadUnlockedWeapons(): WeaponId[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter((id): id is WeaponId => typeof id === 'string' && id in BOSS_WEAPONS);
  } catch {
    return [];
  }
}

export function saveUnlockedWeapons(ids: WeaponId[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable */
  }
}

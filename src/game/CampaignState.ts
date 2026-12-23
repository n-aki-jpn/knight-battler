import { ALL_STAGE_IDS, getWorldEightIds, getWorldFinalId, getWorldGrid } from './StagesCatalog';
import { StageId, UPGRADE_IDS, UpgradeId, WORLD_ORDER, WorldId } from './types';

const STORAGE_KEY = 'chromeVanguard.campaign.v1';

interface PersistedCampaign {
  introCleared: boolean;
  clearedStages: StageId[];
  omegaAwakened: boolean;
  awakenedWorlds?: WorldId[];
  finalCleared: boolean;
  unlockedUpgrades: UpgradeId[];
}

const VALID_STAGE_IDS = new Set<StageId>(ALL_STAGE_IDS);
const VALID_UPGRADE_IDS = new Set<UpgradeId>(UPGRADE_IDS);
const VALID_WORLD_IDS = new Set<WorldId>(WORLD_ORDER);

export class CampaignState {
  public introCleared = false;
  public clearedStages: StageId[] = [];
  public omegaAwakened = false;
  public awakenedWorlds: WorldId[] = [];
  public finalCleared = false;
  public unlockedUpgrades: UpgradeId[] = [];

  constructor() {
    this.load();
  }

  load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as Partial<PersistedCampaign>;
      this.introCleared = Boolean(data.introCleared);
      this.omegaAwakened = Boolean(data.omegaAwakened);
      this.finalCleared = Boolean(data.finalCleared);
      if (Array.isArray(data.clearedStages)) {
        const seen = new Set<StageId>();
        this.clearedStages = [];
        for (const id of data.clearedStages) {
          if (typeof id === 'string' && VALID_STAGE_IDS.has(id as StageId) && !seen.has(id as StageId)) {
            seen.add(id as StageId);
            this.clearedStages.push(id as StageId);
          }
        }
      }
      if (this.clearedStages.includes('intro')) {
        this.introCleared = true;
      }
      if (this.clearedStages.includes('final')) {
        this.finalCleared = true;
      }
      if (Array.isArray(data.awakenedWorlds)) {
        this.awakenedWorlds = data.awakenedWorlds.filter((w): w is WorldId => VALID_WORLD_IDS.has(w));
      }
      if (this.omegaAwakened && !this.awakenedWorlds.includes('cyber')) {
        this.awakenedWorlds.push('cyber');
      }
      if (Array.isArray(data.unlockedUpgrades)) {
        const seenUp = new Set<UpgradeId>();
        this.unlockedUpgrades = [];
        for (const id of data.unlockedUpgrades) {
          if (typeof id === 'string' && VALID_UPGRADE_IDS.has(id as UpgradeId) && !seenUp.has(id as UpgradeId)) {
            seenUp.add(id as UpgradeId);
            this.unlockedUpgrades.push(id as UpgradeId);
          }
        }
      }
    } catch {
      /* storage unavailable */
    }
  }

  save(): void {
    try {
      const payload: PersistedCampaign = {
        introCleared: this.introCleared,
        clearedStages: this.clearedStages,
        omegaAwakened: this.omegaAwakened || this.awakenedWorlds.includes('cyber'),
        awakenedWorlds: this.awakenedWorlds,
        finalCleared: this.finalCleared,
        unlockedUpgrades: this.unlockedUpgrades,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* storage unavailable */
    }
  }

  markStageCleared(id: StageId): void {
    if (id === 'intro') {
      this.introCleared = true;
    }
    if (id === 'final') {
      this.finalCleared = true;
    }
    if (!this.clearedStages.includes(id)) {
      this.clearedStages.push(id);
    }
    this.save();
  }

  isStageCleared(id: StageId): boolean {
    if (id === 'intro') return this.introCleared || this.clearedStages.includes('intro');
    if (id === 'final') return this.finalCleared || this.clearedStages.includes('final');
    return this.clearedStages.includes(id);
  }

  getEightClearedCount(): number {
    return this.getWorldEightClearedCount('cyber');
  }

  getWorldEightClearedCount(worldId: WorldId): number {
    let count = 0;
    for (const id of getWorldEightIds(worldId)) {
      if (this.clearedStages.includes(id)) count++;
    }
    return count;
  }

  isFinalUnlocked(): boolean {
    return this.isWorldFinalUnlocked('cyber');
  }

  isWorldFinalUnlocked(worldId: WorldId): boolean {
    return this.getWorldEightClearedCount(worldId) >= getWorldEightIds(worldId).length;
  }

  isWorldUnlocked(worldId: WorldId): boolean {
    if (worldId === 'cyber') return true;
    if (worldId === 'sky') return this.isStageCleared('final');
    if (worldId === 'ocean') return this.isStageCleared('sky_final');
    if (worldId === 'space') return this.isStageCleared('ocean_final');
    return false;
  }

  getUnlockedWorlds(): WorldId[] {
    return WORLD_ORDER.filter((w) => this.isWorldUnlocked(w));
  }

  isWorldCleared(worldId: WorldId): boolean {
    return this.isStageCleared(getWorldFinalId(worldId));
  }

  isWorldAwakened(worldId: WorldId): boolean {
    if (worldId === 'cyber' && this.omegaAwakened) return true;
    return this.awakenedWorlds.includes(worldId);
  }

  markWorldAwakened(worldId: WorldId): void {
    if (worldId === 'cyber') this.omegaAwakened = true;
    if (!this.awakenedWorlds.includes(worldId)) {
      this.awakenedWorlds.push(worldId);
    }
    this.save();
  }

  unlockWorldStages(worldId: WorldId): void {
    this.introCleared = true;
    if (!this.clearedStages.includes('intro')) this.clearedStages.push('intro');
    // Ensure prerequisite world finals are marked cleared if unlocking a later world
    if (worldId === 'sky' || worldId === 'ocean' || worldId === 'space') {
      if (!this.clearedStages.includes('final')) this.clearedStages.push('final');
    }
    if (worldId === 'ocean' || worldId === 'space') {
      if (!this.clearedStages.includes('sky_final')) this.clearedStages.push('sky_final');
    }
    if (worldId === 'space') {
      if (!this.clearedStages.includes('ocean_final')) this.clearedStages.push('ocean_final');
    }
    for (const id of getWorldEightIds(worldId)) {
      if (!this.clearedStages.includes(id)) this.clearedStages.push(id);
    }
    this.save();
  }

  unlockAllEightStages(): void {
    this.unlockWorldStages('cyber');
  }

  unlockAllWorlds(): void {
    this.introCleared = true;
    for (const id of ALL_STAGE_IDS) {
      if (!this.clearedStages.includes(id)) this.clearedStages.push(id);
    }
    this.finalCleared = true;
    this.omegaAwakened = true;
    for (const w of WORLD_ORDER) {
      if (!this.awakenedWorlds.includes(w)) this.awakenedWorlds.push(w);
    }
    // Leave space_final uncleared only? No, unlock everything so dev can inspect all 4 worlds freely
    void getWorldGrid;
    this.save();
  }

  markOmegaAwakened(): void {
    this.markWorldAwakened('cyber');
  }

  unlockUpgrade(id: UpgradeId): boolean {
    if (this.unlockedUpgrades.includes(id)) return false;
    this.unlockedUpgrades.push(id);
    this.save();
    return true;
  }

  hasUpgrade(id: UpgradeId): boolean {
    return this.unlockedUpgrades.includes(id);
  }

  resetCampaign(): void {
    this.introCleared = false;
    this.clearedStages = [];
    this.omegaAwakened = false;
    this.awakenedWorlds = [];
    this.finalCleared = false;
    this.unlockedUpgrades = [];
    this.save();
  }
}

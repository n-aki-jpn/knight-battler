import { EIGHT_STAGE_IDS } from './StagesCatalog';
import { StageId, UPGRADE_IDS, UpgradeId } from './types';

const STORAGE_KEY = 'chromeVanguard.campaign.v1';

interface PersistedCampaign {
  introCleared: boolean;
  clearedStages: StageId[];
  omegaAwakened: boolean;
  finalCleared: boolean;
  unlockedUpgrades: UpgradeId[];
}

const VALID_STAGE_IDS = new Set<StageId>(['intro', ...EIGHT_STAGE_IDS, 'final']);
const VALID_UPGRADE_IDS = new Set<UpgradeId>(UPGRADE_IDS);

export class CampaignState {
  public introCleared = false;
  public clearedStages: StageId[] = [];
  public omegaAwakened = false;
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
        omegaAwakened: this.omegaAwakened,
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
    let count = 0;
    for (const id of EIGHT_STAGE_IDS) {
      if (this.clearedStages.includes(id)) count++;
    }
    return count;
  }

  isFinalUnlocked(): boolean {
    return this.getEightClearedCount() >= EIGHT_STAGE_IDS.length;
  }

  unlockAllEightStages(): void {
    this.introCleared = true;
    if (!this.clearedStages.includes('intro')) {
      this.clearedStages.push('intro');
    }
    for (const id of EIGHT_STAGE_IDS) {
      if (!this.clearedStages.includes(id)) {
        this.clearedStages.push(id);
      }
    }
    this.save();
  }

  markOmegaAwakened(): void {
    this.omegaAwakened = true;
    this.save();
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
    this.finalCleared = false;
    this.unlockedUpgrades = [];
    this.save();
  }
}

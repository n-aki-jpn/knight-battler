import { DialogueLine, StorySpeaker } from './types';

interface SpeakerVoiceProfile {
  rate: number;
  pitch: number;
  volume: number;
}

const SPEAKER_PROFILES: Record<StorySpeaker, SpeakerVoiceProfile> = {
  narration: { rate: 1.0, pitch: 0.88, volume: 0.64 },
  hq: { rate: 1.12, pitch: 1.15, volume: 0.62 },
  ray: { rate: 1.08, pitch: 0.96, volume: 0.64 },
  axel: { rate: 1.03, pitch: 0.82, volume: 0.64 },
  iris: { rate: 1.16, pitch: 1.28, volume: 0.64 },
  kai: { rate: 1.14, pitch: 0.92, volume: 0.64 },
  aegis: { rate: 0.98, pitch: 0.8, volume: 0.64 },
  luna: { rate: 1.05, pitch: 1.24, volume: 0.64 },
  boss: { rate: 0.94, pitch: 0.68, volume: 0.66 },
  omega: { rate: 0.88, pitch: 0.58, volume: 0.68 },
};

const PREFERRED_JA_VOICES = [
  'Nanami',
  'Google 日本語',
  'Haruka',
  'Ayumi',
  'Ichiro',
  'Keita',
  'Kyoko',
  'O-Ren',
];

const PRONUNCIATION_MAP: ReadonlyArray<[RegExp, string]> = [
  [/\[[^\]]*\]/g, ''],
  [/CHROME VANGUARD/gi, 'クローム・ヴァンガード'],
  [/OMEGA SOVEREIGN/gi, 'オメガ・ソブリン'],
  [/OMEGA CITADEL/gi, 'オメガ・シタデル'],
  [/OMEGA GENESIS/gi, 'オメガ・ジェネシス'],
  [/OMEGA/gi, 'オメガ'],
  [/RECON TITAN/gi, 'リーコン・タイタン'],
  [/CRIMSON TITAN/gi, 'クリムゾン・タイタン'],
  [/FROST VALKYRIE/gi, 'フロスト・ワルキューレ'],
  [/VOLT GRIFFON/gi, 'ボルト・グリフォン'],
  [/ACID HYDRA/gi, 'アシッド・ヒュドラ'],
  [/GRAV PHANTOM/gi, 'グラヴ・ファントム'],
  [/SOLAR PHOENIX/gi, 'ソーラー・フェニックス'],
  [/ABYSS LEVIATHAN/gi, 'アビス・リヴァイアサン'],
  [/MIRAGE SHOGUN/gi, 'ミラージュ・ショーグン'],
  [/VANGUARD/gi, 'ヴァンガード'],
  [/LINK/gi, 'リンク'],
  [/SECTOR-0(\d)/gi, 'セクター$1'],
  [/SECTOR-(\d+)/gi, 'セクター$1'],
  [/――+/g, '、'],
  [/……+/g, '、'],
  [/…+/g, '、'],
  [/[「」【】『』]/g, ''],
];

function normalizeForSpeech(text: string): string {
  let out = text;
  for (const [pattern, replacement] of PRONUNCIATION_MAP) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Japanese voice narration & dialogue controller backed by the browser's
 * Web Speech API (`window.speechSynthesis`). Gracefully no-ops in restricted
 * or headless environments and automatically signals ducking state to BgmManager.
 */
export class NarrationManager {
  private readonly supported: boolean;
  private enabled = true;
  private speaking = false;
  private speakToken = 0;
  private safetyTimer: number | null = null;
  private jaVoice: SpeechSynthesisVoice | null = null;
  private onSpeakingChange: ((speaking: boolean) => void) | null = null;

  constructor() {
    this.supported =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance !== 'undefined';

    if (this.supported) {
      try {
        this.refreshVoice();
        window.speechSynthesis.addEventListener?.('voiceschanged', () => this.refreshVoice());
      } catch {
        // Ignore in restricted environments
      }
    }
  }

  public isSupported(): boolean {
    return this.supported;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stop();
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public setOnSpeakingChange(cb: ((speaking: boolean) => void) | null): void {
    this.onSpeakingChange = cb;
  }

  public speakLine(line: DialogueLine): void {
    this.speak(line.text, line.speaker);
  }

  public announce(text: string, speaker: StorySpeaker = 'hq'): void {
    this.speak(text, speaker);
  }

  public stop(): void {
    this.speakToken++;
    this.clearSafetyTimer();
    if (this.supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.setSpeaking(false);
  }

  private speak(rawText: string, speaker: StorySpeaker): void {
    if (!this.enabled || !this.supported) return;
    const cleanText = normalizeForSpeech(rawText);
    if (!cleanText) return;

    const token = ++this.speakToken;
    this.clearSafetyTimer();

    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      const profile = SPEAKER_PROFILES[speaker] ?? SPEAKER_PROFILES.narration;
      const utt = new window.SpeechSynthesisUtterance(cleanText);
      utt.lang = 'ja-JP';
      utt.rate = profile.rate;
      utt.pitch = profile.pitch;
      utt.volume = profile.volume;
      if (this.jaVoice) {
        utt.voice = this.jaVoice;
      }

      const finish = () => {
        if (this.speakToken !== token) return;
        this.clearSafetyTimer();
        this.setSpeaking(false);
      };

      utt.onstart = () => {
        if (this.speakToken !== token) return;
        this.setSpeaking(true);
      };
      utt.onend = finish;
      utt.onerror = finish;

      this.setSpeaking(true);
      // Safety fallback timer in case Chrome/Edge drops `onend` after rapid cancel/speak
      const timeoutMs = Math.max(4000, cleanText.length * 260 + 2500);
      this.safetyTimer = window.setTimeout(finish, timeoutMs);

      synth.speak(utt);
    } catch {
      this.clearSafetyTimer();
      this.setSpeaking(false);
    }
  }

  private refreshVoice(): void {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return;

      for (const preferred of PREFERRED_JA_VOICES) {
        const match = voices.find((v) => v.name.includes(preferred));
        if (match) {
          this.jaVoice = match;
          return;
        }
      }
      this.jaVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ja')) ?? null;
    } catch {
      // ignore
    }
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    this.onSpeakingChange?.(next);
  }

  private clearSafetyTimer(): void {
    if (this.safetyTimer !== null) {
      window.clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
  }
}

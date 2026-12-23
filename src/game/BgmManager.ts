export type BgmTrackId =
  | 'title'
  | 'select'
  | 'stage_cyber'
  | 'stage_heat'
  | 'stage_cool'
  | 'stage_sky'
  | 'stage_ocean'
  | 'stage_space'
  | 'boss'
  | 'final_boss'
  | 'final_boss_p2'
  | 'victory'
  | 'gameover'
  | 'ending';

export const BGM_TRACK_LABELS: Record<BgmTrackId, string> = {
  title: 'CHROME OVERTURE',
  select: 'HANGAR BRIEFING',
  stage_cyber: 'NEO ARCADIA DRIVE',
  stage_heat: 'BLAZING SECTOR',
  stage_cool: 'FROST & ABYSS',
  stage_sky: 'SKY ARCHIPELAGO',
  stage_ocean: 'ABYSSAL CURRENT',
  stage_space: 'COSMIC FRONTIER',
  boss: 'BOSS ENCOUNTER',
  final_boss: 'OMEGA SOVEREIGN',
  final_boss_p2: 'OMEGA OVERDRIVE',
  victory: 'MISSION CLEAR',
  gameover: 'SIGNAL LOST',
  ending: 'DAWN OF ARCADIA',
};

type DrumChar = '.' | 'K' | 'S' | 'H' | 'O' | 'B';

interface TrackPattern {
  bpm: number;
  steps: number;
  /** Lead melody MIDI notes (null = rest) */
  lead: ReadonlyArray<number | null>;
  /** Lead note lengths in steps (default 2) */
  leadLen?: ReadonlyArray<number>;
  /** Crisp 16th-note cyberpunk arpeggio MIDI notes (null = rest) */
  arp: ReadonlyArray<number | null>;
  /** Driving synth bassline MIDI notes (null = rest) */
  bass: ReadonlyArray<number | null>;
  /** Pad chords triggered every `padInterval` steps */
  pads: ReadonlyArray<ReadonlyArray<number> | null>;
  padInterval: number;
  /** Drum pattern string: K=kick, S=snare, H=closed hat, O=open hat, B=kick+hat */
  drums: string;
  leadGain: number;
  arpGain: number;
  bassGain: number;
  padGain: number;
  drumGain: number;
  leadType?: OscillatorType;
  arpType?: OscillatorType;
  loop?: boolean;
}

const NORMAL_VOLUME = 0.46;
const DUCKED_VOLUME = 0.28;
const SCHEDULE_AHEAD_SEC = 0.12;
const SCHEDULER_INTERVAL_MS = 25;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Procedural Mega Man X / Synthwave sci-fi action BGM tracks.
 * All patterns are 32 steps (2 bars of 16th notes) except ending/victory fanfares.
 */
const TRACKS: Record<BgmTrackId, TrackPattern> = {
  // Am -> F -> C -> G heroic overture
  title: {
    bpm: 124,
    steps: 32,
    lead: [
      69, null, 72, null, 76, null, null, 74,
      72, null, 71, null, 69, null, null, null,
      65, null, 69, null, 72, null, null, 76,
      79, null, 76, null, 74, null, null, null,
    ],
    arp: [
      57, 60, 64, 69, 57, 60, 64, 69,
      53, 57, 60, 65, 53, 57, 60, 65,
      48, 52, 55, 60, 48, 52, 55, 60,
      55, 59, 62, 67, 55, 59, 62, 67,
    ],
    bass: [
      45, null, 45, 57, 45, null, 45, null,
      41, null, 41, 53, 41, null, 41, null,
      48, null, 48, 60, 48, null, 48, null,
      43, null, 43, 55, 43, null, 43, null,
    ],
    pads: [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [55, 59, 62],
    ],
    padInterval: 8,
    drums: 'K.H.S.H.K.KHS.H.K.H.S.H.K.KHS.O.',
    leadGain: 0.22,
    arpGain: 0.11,
    bassGain: 0.28,
    padGain: 0.13,
    drumGain: 0.34,
    leadType: 'sawtooth',
    arpType: 'triangle',
    loop: true,
  },

  // Em -> C -> D -> Bm sleek hangar briefing pulse
  select: {
    bpm: 128,
    steps: 32,
    lead: [
      64, null, null, 67, null, 71, null, null,
      72, null, 71, null, 67, null, null, null,
      62, null, null, 66, null, 69, null, null,
      71, null, 69, null, 66, null, 62, null,
    ],
    arp: [
      52, 55, 59, 64, 59, 55, 52, 55,
      48, 52, 55, 60, 55, 52, 48, 52,
      50, 54, 57, 62, 57, 54, 50, 54,
      47, 50, 54, 59, 54, 50, 47, 50,
    ],
    bass: [
      40, null, 40, null, 40, null, 52, null,
      36, null, 36, null, 36, null, 48, null,
      38, null, 38, null, 38, null, 50, null,
      35, null, 35, null, 47, null, 35, null,
    ],
    pads: [
      [52, 55, 59],
      [48, 52, 55],
      [50, 54, 57],
      [47, 50, 54],
    ],
    padInterval: 8,
    drums: 'K.H.S.H.K.H.S.H.K.H.S.H.K.H.S.O.',
    leadGain: 0.16,
    arpGain: 0.12,
    bassGain: 0.26,
    padGain: 0.12,
    drumGain: 0.30,
    leadType: 'triangle',
    arpType: 'square',
    loop: true,
  },

  // High-energy Mega Man X highway drive (Em -> C -> G -> D)
  stage_cyber: {
    bpm: 146,
    steps: 32,
    lead: [
      76, null, 74, 71, null, 74, 76, null,
      79, null, 76, 74, 71, null, null, null,
      72, null, 74, 76, null, 79, 81, null,
      79, null, 76, 74, 74, null, 71, null,
    ],
    arp: [
      64, 59, 64, 67, 64, 59, 64, 67,
      60, 55, 60, 64, 60, 55, 60, 64,
      67, 62, 67, 71, 67, 62, 67, 71,
      62, 57, 62, 66, 62, 57, 62, 66,
    ],
    bass: [
      40, 52, 40, 40, 52, 40, 40, 52,
      36, 48, 36, 36, 48, 36, 36, 48,
      43, 55, 43, 43, 55, 43, 43, 55,
      38, 50, 38, 38, 50, 38, 43, 42,
    ],
    pads: [
      [52, 55, 59],
      [48, 52, 55],
      [55, 59, 62],
      [50, 54, 57],
    ],
    padInterval: 8,
    drums: 'K.H.S.H.K.KHS.O.K.H.S.H.K.KHS.SS',
    leadGain: 0.24,
    arpGain: 0.11,
    bassGain: 0.30,
    padGain: 0.09,
    drumGain: 0.38,
    leadType: 'sawtooth',
    arpType: 'square',
    loop: true,
  },

  // Blazing aggressive riff (Dm -> Bb -> Gm -> A)
  stage_heat: {
    bpm: 150,
    steps: 32,
    lead: [
      74, 74, null, 77, null, 76, 74, null,
      70, null, 74, null, 77, 79, null, null,
      79, null, 77, 74, 70, null, 74, null,
      73, null, 69, null, 73, 76, 77, null,
    ],
    arp: [
      62, 57, 65, 62, 62, 57, 65, 62,
      58, 53, 62, 58, 58, 53, 62, 58,
      55, 50, 58, 55, 55, 50, 58, 55,
      57, 52, 61, 57, 61, 64, 61, 57,
    ],
    bass: [
      38, 38, 50, 38, 38, 50, 38, 50,
      34, 34, 46, 34, 34, 46, 34, 46,
      31, 31, 43, 31, 31, 43, 31, 43,
      33, 33, 45, 33, 45, 33, 40, 41,
    ],
    pads: [
      [50, 53, 57],
      [46, 50, 53],
      [55, 58, 62],
      [57, 61, 64],
    ],
    padInterval: 8,
    drums: 'KBH.S.H.K.KBS.H.KBH.S.H.K.KHS.SS',
    leadGain: 0.24,
    arpGain: 0.11,
    bassGain: 0.32,
    padGain: 0.08,
    drumGain: 0.40,
    leadType: 'sawtooth',
    arpType: 'square',
    loop: true,
  },

  // Crystalline cool pulse (Fm -> Db -> Ab -> Eb)
  stage_cool: {
    bpm: 132,
    steps: 32,
    lead: [
      72, null, 75, null, 80, null, 79, null,
      75, null, 77, null, 73, null, null, null,
      72, null, 75, 77, 80, null, 82, null,
      79, null, 75, null, 72, null, null, null,
    ],
    arp: [
      65, 68, 72, 75, 72, 68, 65, 68,
      61, 65, 68, 73, 68, 65, 61, 65,
      68, 72, 75, 80, 75, 72, 68, 72,
      63, 67, 70, 75, 70, 67, 63, 67,
    ],
    bass: [
      41, null, 53, 41, null, 41, 53, null,
      37, null, 49, 37, null, 37, 49, null,
      44, null, 56, 44, null, 44, 56, null,
      39, null, 51, 39, null, 39, 51, null,
    ],
    pads: [
      [53, 56, 60],
      [49, 53, 56],
      [56, 60, 63],
      [51, 55, 58],
    ],
    padInterval: 8,
    drums: 'K.H.S.H.K.H.S.O.K.H.S.H.K.KHS.H.',
    leadGain: 0.20,
    arpGain: 0.13,
    bassGain: 0.27,
    padGain: 0.14,
    drumGain: 0.34,
    leadType: 'triangle',
    arpType: 'triangle',
    loop: true,
  },

  // Uplifting soaring major-key sky archipelago anthem (C -> G -> Am -> F)
  stage_sky: {
    bpm: 146,
    steps: 32,
    lead: [
      72, null, 76, 79, 81, null, 79, 76,
      74, null, 71, null, 74, null, 79, null,
      76, null, 79, 81, 84, null, 81, 79,
      77, null, 74, null, 72, null, null, null,
    ],
    arp: [
      60, 64, 67, 72, 60, 64, 67, 72,
      55, 59, 62, 67, 55, 59, 62, 67,
      57, 60, 64, 69, 57, 60, 64, 69,
      53, 57, 60, 65, 53, 57, 60, 65,
    ],
    bass: [
      48, 48, null, 48, 52, null, 55, null,
      43, 43, null, 43, 47, null, 50, null,
      45, 45, null, 45, 48, null, 52, null,
      41, 41, null, 41, 45, null, 48, null,
    ],
    pads: [
      [60, 64, 67],
      [55, 59, 62],
      [57, 60, 64],
      [53, 57, 60],
    ],
    padInterval: 8,
    drums: 'K.H.S.O.K.KHS.H.K.H.S.O.K.H.S.O.',
    leadGain: 0.21,
    arpGain: 0.13,
    bassGain: 0.25,
    padGain: 0.14,
    drumGain: 0.31,
    leadType: 'sawtooth',
    arpType: 'triangle',
    loop: true,
  },

  // Flowing aquatic minor groove (Dm -> Bb -> C -> Am)
  stage_ocean: {
    bpm: 126,
    steps: 32,
    lead: [
      62, null, null, 65, 69, null, 67, null,
      65, null, 62, null, 58, null, null, null,
      60, null, null, 64, 67, null, 69, null,
      67, null, 64, null, 60, null, 62, null,
    ],
    arp: [
      50, 53, 57, 62, 57, 53, 50, 53,
      46, 50, 53, 58, 53, 50, 46, 50,
      48, 52, 55, 60, 55, 52, 48, 52,
      45, 48, 52, 57, 52, 48, 45, 48,
    ],
    bass: [
      38, null, 38, null, 50, null, 45, null,
      34, null, 34, null, 46, null, 41, null,
      36, null, 36, null, 48, null, 43, null,
      33, null, 33, null, 45, null, 40, null,
    ],
    pads: [
      [50, 53, 57],
      [46, 50, 53],
      [48, 52, 55],
      [45, 48, 52],
    ],
    padInterval: 8,
    drums: 'K..H..S.K..H..S.K..H..S.K.KH.OS.',
    leadGain: 0.21,
    arpGain: 0.14,
    bassGain: 0.28,
    padGain: 0.16,
    drumGain: 0.29,
    leadType: 'triangle',
    arpType: 'sine',
    loop: true,
  },

  // Sweeping galactic frontier synthwave (Em -> G -> D -> C)
  stage_space: {
    bpm: 138,
    steps: 32,
    lead: [
      64, null, 71, null, 74, null, 76, null,
      79, null, 76, null, 74, null, 71, null,
      74, null, 78, null, 81, null, 78, null,
      76, null, 72, null, 71, null, 67, null,
    ],
    arp: [
      52, 55, 59, 64, 67, 64, 59, 55,
      55, 59, 62, 67, 71, 67, 62, 59,
      50, 54, 57, 62, 66, 62, 57, 54,
      48, 52, 55, 60, 64, 60, 55, 52,
    ],
    bass: [
      40, null, 40, 52, 40, null, 40, 47,
      43, null, 43, 55, 43, null, 43, 50,
      38, null, 38, 50, 38, null, 38, 45,
      36, null, 36, 48, 36, null, 36, 43,
    ],
    pads: [
      [52, 55, 59],
      [55, 59, 62],
      [50, 54, 57],
      [48, 52, 55],
    ],
    padInterval: 8,
    drums: 'K.H.S.H.K.KHS.O.K.H.S.H.K.KHS.OH',
    leadGain: 0.22,
    arpGain: 0.14,
    bassGain: 0.28,
    padGain: 0.15,
    drumGain: 0.34,
    leadType: 'sawtooth',
    arpType: 'triangle',
    loop: true,
  },

  // Urgent boss battle theme (F#m -> D -> E -> C#7)
  boss: {
    bpm: 162,
    steps: 32,
    lead: [
      78, 78, null, 76, 73, null, 78, 81,
      80, null, 76, null, 73, null, null, null,
      74, 74, null, 76, 78, null, 80, 81,
      79, null, 78, null, 76, 73, 71, null,
    ],
    arp: [
      66, 69, 73, 66, 69, 73, 78, 73,
      62, 66, 69, 62, 66, 69, 74, 69,
      64, 68, 71, 64, 68, 71, 76, 71,
      61, 65, 68, 61, 65, 68, 73, 68,
    ],
    bass: [
      42, 42, 54, 42, 42, 54, 42, 54,
      38, 38, 50, 38, 38, 50, 38, 50,
      40, 40, 52, 40, 40, 52, 40, 52,
      37, 37, 49, 37, 49, 37, 42, 40,
    ],
    pads: [
      [54, 57, 61],
      [50, 54, 57],
      [52, 56, 59],
      [49, 53, 56],
    ],
    padInterval: 8,
    drums: 'KBKBS.H.KBKBS.O.KBKBS.H.K.KHS.SS',
    leadGain: 0.26,
    arpGain: 0.12,
    bassGain: 0.32,
    padGain: 0.10,
    drumGain: 0.42,
    leadType: 'sawtooth',
    arpType: 'square',
    loop: true,
  },

  // Majestic final boss Phase 1 (Cm -> Ab -> Fm -> G)
  final_boss: {
    bpm: 170,
    steps: 32,
    lead: [
      72, null, 75, 79, 80, null, 79, 75,
      74, null, 72, null, 71, null, null, null,
      80, null, 79, 77, 75, null, 72, 75,
      79, null, 77, 74, 71, null, 74, null,
    ],
    arp: [
      60, 63, 67, 72, 75, 72, 67, 63,
      56, 60, 63, 68, 72, 68, 63, 60,
      53, 56, 60, 65, 68, 65, 60, 56,
      55, 59, 62, 67, 71, 67, 62, 59,
    ],
    bass: [
      36, 48, 36, 48, 36, 48, 36, 48,
      32, 44, 32, 44, 32, 44, 32, 44,
      29, 41, 29, 41, 29, 41, 29, 41,
      31, 43, 31, 43, 43, 31, 43, 47,
    ],
    pads: [
      [48, 51, 55],
      [44, 48, 51],
      [53, 56, 60],
      [55, 59, 62],
    ],
    padInterval: 8,
    drums: 'KBK.S.B.KBKBS.O.KBK.S.B.K.KHS.SS',
    leadGain: 0.27,
    arpGain: 0.13,
    bassGain: 0.34,
    padGain: 0.14,
    drumGain: 0.44,
    leadType: 'sawtooth',
    arpType: 'square',
    loop: true,
  },

  // Climax final boss Phase 2 Overdrive (C#m -> A -> B -> G#7)
  final_boss_p2: {
    bpm: 180,
    steps: 32,
    lead: [
      85, 85, 84, 80, 81, null, 80, 76,
      83, null, 80, 78, 76, null, 80, null,
      85, 83, 81, 80, 78, null, 80, 83,
      87, null, 85, 83, 80, null, 75, null,
    ],
    arp: [
      61, 64, 68, 73, 76, 73, 68, 64,
      57, 61, 64, 69, 73, 69, 64, 61,
      59, 63, 66, 71, 75, 71, 66, 63,
      56, 60, 63, 68, 72, 68, 63, 60,
    ],
    bass: [
      37, 37, 49, 37, 49, 37, 49, 37,
      33, 33, 45, 33, 45, 33, 45, 33,
      35, 35, 47, 35, 47, 35, 47, 35,
      32, 32, 44, 32, 44, 32, 44, 48,
    ],
    pads: [
      [49, 52, 56],
      [45, 49, 52],
      [47, 51, 54],
      [44, 48, 51],
    ],
    padInterval: 8,
    drums: 'KBKBSBKBKBKBS.SSKBKBSBKBKBKBSBSS',
    leadGain: 0.28,
    arpGain: 0.14,
    bassGain: 0.35,
    padGain: 0.13,
    drumGain: 0.46,
    leadType: 'sawtooth',
    arpType: 'square',
    loop: true,
  },

  // Triumphant victory fanfare loop (C -> G -> Am -> F)
  victory: {
    bpm: 136,
    steps: 32,
    lead: [
      72, null, 76, null, 79, null, 84, null,
      83, null, 79, null, 74, null, null, null,
      76, null, 79, null, 81, null, 84, null,
      81, null, 77, null, 72, null, null, null,
    ],
    arp: [
      60, 64, 67, 72, 67, 64, 60, 64,
      55, 59, 62, 67, 62, 59, 55, 59,
      57, 60, 64, 69, 64, 60, 57, 60,
      53, 57, 60, 65, 60, 57, 53, 57,
    ],
    bass: [
      48, null, 48, null, 55, null, 48, null,
      43, null, 43, null, 50, null, 43, null,
      45, null, 45, null, 52, null, 45, null,
      41, null, 41, null, 48, null, 41, null,
    ],
    pads: [
      [60, 64, 67],
      [55, 59, 62],
      [57, 60, 64],
      [53, 57, 60],
    ],
    padInterval: 8,
    drums: 'K.H.S.H.K.KHS.O.K.H.S.H.K.KHS.SS',
    leadGain: 0.23,
    arpGain: 0.12,
    bassGain: 0.24,
    padGain: 0.15,
    drumGain: 0.30,
    leadType: 'triangle',
    arpType: 'triangle',
    loop: true,
  },

  // Somber slow game over motif (Dm -> Bb -> A -> Dm)
  gameover: {
    bpm: 92,
    steps: 32,
    lead: [
      69, null, null, null, 65, null, null, null,
      62, null, null, null, null, null, null, null,
      65, null, null, null, 64, null, null, null,
      61, null, null, null, 62, null, null, null,
    ],
    arp: [
      50, null, 53, null, 57, null, 53, null,
      46, null, 50, null, 53, null, 50, null,
      45, null, 49, null, 52, null, 49, null,
      50, null, 53, null, 57, null, null, null,
    ],
    bass: [
      38, null, null, null, 38, null, null, null,
      34, null, null, null, 34, null, null, null,
      33, null, null, null, 33, null, null, null,
      38, null, null, null, null, null, null, null,
    ],
    pads: [
      [50, 53, 57],
      [46, 50, 53],
      [45, 49, 52],
      [50, 53, 57],
    ],
    padInterval: 8,
    drums: 'K.......H.......K.......S.......',
    leadGain: 0.18,
    arpGain: 0.08,
    bassGain: 0.22,
    padGain: 0.18,
    drumGain: 0.20,
    leadType: 'triangle',
    arpType: 'sine',
    loop: true,
  },

  // Warm uplifting true ending theme (F -> C -> Dm -> Bb)
  ending: {
    bpm: 108,
    steps: 32,
    lead: [
      72, null, 74, null, 77, null, 81, null,
      79, null, 76, null, 72, null, null, null,
      74, null, 77, null, 81, null, 79, null,
      77, null, 74, null, 70, null, null, null,
    ],
    arp: [
      53, 57, 60, 65, 60, 57, 53, 57,
      48, 52, 55, 60, 55, 52, 48, 52,
      50, 53, 57, 62, 57, 53, 50, 53,
      46, 50, 53, 58, 53, 50, 46, 50,
    ],
    bass: [
      41, null, null, 41, 48, null, null, null,
      36, null, null, 36, 43, null, null, null,
      38, null, null, 38, 45, null, null, null,
      34, null, null, 34, 41, null, null, null,
    ],
    pads: [
      [53, 57, 60],
      [48, 52, 55],
      [50, 53, 57],
      [46, 50, 53],
    ],
    padInterval: 8,
    drums: 'K...H...S...H...K...H...S...O...',
    leadGain: 0.19,
    arpGain: 0.10,
    bassGain: 0.22,
    padGain: 0.16,
    drumGain: 0.22,
    leadType: 'triangle',
    arpType: 'triangle',
    loop: true,
  },
};

/**
 * Procedural Web Audio API step-sequencer BGM engine.
 * Shares AudioContext and noise buffer with SoundManager.
 * Supports smooth per-track switching and automatic ducking during voice narration.
 */
export class BgmManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgmGain: GainNode | null = null;
  private enabled = true;
  private ducked = false;
  private currentTrack: BgmTrackId | null = null;
  private stepIndex = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;

  public attach(ctx: AudioContext, noiseBuffer: AudioBuffer | null): void {
    if (this.ctx === ctx && this.bgmGain) {
      if (noiseBuffer) this.noiseBuffer = noiseBuffer;
      this.ensureScheduler();
      return;
    }
    this.ctx = ctx;
    this.noiseBuffer = noiseBuffer;
    this.bgmGain = ctx.createGain();
    this.bgmGain.gain.value = this.targetVolume();
    this.bgmGain.connect(ctx.destination);
    this.updateGainSmooth();
    if (this.currentTrack) {
      this.stepIndex = 0;
      this.nextNoteTime = ctx.currentTime + 0.04;
      this.ensureScheduler();
    }
  }

  public playTrack(track: BgmTrackId): void {
    if (this.currentTrack === track) return;
    this.currentTrack = track;
    this.stepIndex = 0;
    if (this.ctx && this.ctx.state === 'running') {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
      this.ensureScheduler();
    }
  }

  public stop(): void {
    this.currentTrack = null;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.updateGainSmooth();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public setDucked(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    this.updateGainSmooth();
  }

  public getCurrentTrack(): BgmTrackId | null {
    return this.currentTrack;
  }

  public getCurrentTrackLabel(): string {
    return this.currentTrack ? BGM_TRACK_LABELS[this.currentTrack] : '-';
  }

  public dispose(): void {
    this.stop();
    if (this.bgmGain) {
      try {
        this.bgmGain.disconnect();
      } catch {
        // ignore
      }
      this.bgmGain = null;
    }
    this.ctx = null;
  }

  private targetVolume(): number {
    if (!this.enabled) return 0;
    return this.ducked ? DUCKED_VOLUME : NORMAL_VOLUME;
  }

  private updateGainSmooth(): void {
    if (!this.ctx || !this.bgmGain) return;
    try {
      this.bgmGain.gain.setTargetAtTime(this.targetVolume(), this.ctx.currentTime, 0.08);
    } catch {
      // ignore
    }
  }

  private ensureScheduler(): void {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => this.schedulerTick(), SCHEDULER_INTERVAL_MS);
  }

  private schedulerTick(): void {
    const ctx = this.ctx;
    const out = this.bgmGain;
    const trackId = this.currentTrack;
    if (!ctx || !out || !trackId || ctx.state !== 'running') return;

    const pattern = TRACKS[trackId];
    const stepDur = 60 / pattern.bpm / 4; // 16th note

    // Guard against huge drift (e.g. tab backgrounded)
    if (this.nextNoteTime < ctx.currentTime - 0.2) {
      this.nextNoteTime = ctx.currentTime + 0.03;
    }

    while (this.nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      if (this.enabled) {
        this.scheduleStep(ctx, out, pattern, this.stepIndex, this.nextNoteTime, stepDur);
      }
      this.nextNoteTime += stepDur;
      this.stepIndex++;
      if (this.stepIndex >= pattern.steps) {
        if (pattern.loop === false) {
          this.stop();
          return;
        }
        this.stepIndex = 0;
      }
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    out: AudioNode,
    pattern: TrackPattern,
    step: number,
    time: number,
    stepDur: number,
  ): void {
    // Lead melody
    const leadNote = pattern.lead[step];
    if (leadNote !== null && leadNote !== undefined) {
      const lenSteps = pattern.leadLen?.[step] ?? 2;
      this.playLead(
        ctx,
        out,
        midiToHz(leadNote),
        time,
        stepDur * lenSteps * 1.15,
        pattern.leadGain,
        pattern.leadType ?? 'sawtooth',
      );
    }

    // Arpeggio
    const arpNote = pattern.arp[step];
    if (arpNote !== null && arpNote !== undefined) {
      this.playArp(
        ctx,
        out,
        midiToHz(arpNote),
        time,
        stepDur * 0.85,
        pattern.arpGain,
        pattern.arpType ?? 'triangle',
      );
    }

    // Bass
    const bassNote = pattern.bass[step];
    if (bassNote !== null && bassNote !== undefined) {
      this.playBass(ctx, out, midiToHz(bassNote), time, stepDur * 1.05, pattern.bassGain);
    }

    // Pad chords
    if (step % pattern.padInterval === 0) {
      const chordIdx = Math.floor(step / pattern.padInterval) % pattern.pads.length;
      const chord = pattern.pads[chordIdx];
      if (chord) {
        this.playPad(
          ctx,
          out,
          chord.map(midiToHz),
          time,
          stepDur * pattern.padInterval * 1.02,
          pattern.padGain,
        );
      }
    }

    // Drums
    const drumChar = (pattern.drums[step % pattern.drums.length] ?? '.') as DrumChar;
    if (drumChar === 'K' || drumChar === 'B') {
      this.playKick(ctx, out, time, pattern.drumGain);
    }
    if (drumChar === 'B' || drumChar === 'H') {
      this.playHiHat(ctx, out, time, false, pattern.drumGain * 0.45);
    }
    if (drumChar === 'O') {
      this.playHiHat(ctx, out, time, true, pattern.drumGain * 0.5);
    }
    if (drumChar === 'S') {
      this.playSnare(ctx, out, time, pattern.drumGain * 0.78);
    }
  }

  private playLead(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol: number,
    type: OscillatorType,
  ): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = type;
    osc2.type = type === 'triangle' ? 'sine' : 'square';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc2.detune.setValueAtTime(6, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, time);
    filter.frequency.exponentialRampToValueAtTime(1100, time + dur);
    filter.Q.value = 1.2;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol * 0.6, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    const g2 = ctx.createGain();
    g2.gain.value = 0.45;

    osc1.connect(filter);
    osc2.connect(g2);
    g2.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private playArp(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, time);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playBass(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    time: number,
    dur: number,
    vol: number,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, time);
    filter.frequency.exponentialRampToValueAtTime(280, time + dur);
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playPad(
    ctx: AudioContext,
    out: AudioNode,
    freqs: number[],
    time: number,
    dur: number,
    vol: number,
  ): void {
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, time);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol / Math.max(1, freqs.length), time + 0.06);
    gain.gain.setValueAtTime(vol / Math.max(1, freqs.length), Math.max(time + 0.08, time + dur - 0.1));
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    filter.connect(gain);
    gain.connect(out);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }
  }

  private playKick(ctx: AudioContext, out: AudioNode, time: number, vol: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    gain.gain.setValueAtTime(vol * 1.15, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);

    osc.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + 0.16);
  }

  private playSnare(ctx: AudioContext, out: AudioNode, time: number, vol: number): void {
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1850, time);
      filter.Q.value = 0.9;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol * 0.75, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(time);
      src.stop(time + 0.13);
    }

    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, time);
    body.frequency.exponentialRampToValueAtTime(95, time + 0.07);
    bGain.gain.setValueAtTime(vol * 0.45, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    body.connect(bGain);
    bGain.connect(out);
    body.start(time);
    body.stop(time + 0.09);
  }

  private playHiHat(ctx: AudioContext, out: AudioNode, time: number, open: boolean, vol: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(open ? 6200 : 8200, time);
    const dur = open ? 0.12 : 0.04;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(time);
    src.stop(time + dur + 0.01);
  }
}

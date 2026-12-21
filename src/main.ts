import './style.css';
import { GameEngine } from './game/GameEngine';
import { GameSnapshot } from './game/types';
import { AssetStudio } from './ui/AssetStudio';
import { GamepadGuide } from './ui/GamepadGuide';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Missing #game-canvas element');
}

const playerCountButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('#player-count-group button'),
);
const btnPhase = document.getElementById('btn-phase') as HTMLButtonElement;
const btnStages = document.getElementById('btn-stages') as HTMLButtonElement | null;
const btnUnlockAll = document.getElementById('btn-unlock-all') as HTMLButtonElement | null;
const btnSfx = document.getElementById('btn-sfx') as HTMLButtonElement;
const btnBgm = document.getElementById('btn-bgm') as HTMLButtonElement | null;
const btnVoice = document.getElementById('btn-voice') as HTMLButtonElement | null;
const btnAi = document.getElementById('btn-ai') as HTMLButtonElement;
const btnSplit = document.getElementById('btn-split') as HTMLButtonElement;
const btnSpread = document.getElementById('btn-spread') as HTMLButtonElement;
const btnGather = document.getElementById('btn-gather') as HTMLButtonElement;
const btnWarp = document.getElementById('btn-warp') as HTMLButtonElement;
const btnLink = document.getElementById('btn-link') as HTMLButtonElement;
const btnBoss = document.getElementById('btn-boss') as HTMLButtonElement;
const btnDown = document.getElementById('btn-down') as HTMLButtonElement;
const btnPad = document.getElementById('btn-pad') as HTMLButtonElement | null;
const btnStudio = document.getElementById('btn-studio') as HTMLButtonElement;
const statusReadout = document.getElementById('status-readout') as HTMLSpanElement;

let engine: GameEngine | null = null;

function syncHud(state: GameSnapshot): void {
  for (const btn of playerCountButtons) {
    const c = Number(btn.dataset.count);
    btn.classList.toggle('active', c === state.playerCount);
  }
  btnPhase.textContent = state.phase === 'playing' ? 'Select' : 'Play';
  btnPhase.classList.toggle('active', state.phase === 'select' || state.phase === 'title');
  btnStages?.classList.toggle('active', state.phase === 'stage_select');
  const muted = engine ? engine.isMuted() : false;
  btnSfx.textContent = `SFX: ${muted ? 'OFF' : 'ON'}`;
  btnSfx.classList.toggle('active', !muted);
  if (btnBgm) {
    const bgmOn = state.bgmEnabled ?? true;
    btnBgm.textContent = `BGM: ${bgmOn ? 'ON' : 'OFF'}`;
    btnBgm.classList.toggle('active', bgmOn);
  }
  if (btnVoice) {
    const voiceOn = state.voiceEnabled ?? true;
    btnVoice.textContent = `VOICE: ${voiceOn ? 'ON' : 'OFF'}`;
    btnVoice.classList.toggle('active', voiceOn);
  }
  btnAi.textContent = `AI: ${state.aiEnabled ? 'ON' : 'OFF'}`;
  btnAi.classList.toggle('active', state.aiEnabled);
  btnSplit.textContent = `2P Split: ${state.splitMode === 'horizontal' ? 'H' : 'V'}`;
  btnLink.classList.toggle('active', state.linkGauge >= 100);
  if (btnPad) {
    btnPad.textContent = state.hasSwitchPro
      ? `PAD: ${state.connectedPads} PRO`
      : `PAD: ${state.connectedPads}`;
    btnPad.classList.toggle('active', state.connectedPads > 0);
  }
  const bgmLabel = state.bgmTrackLabel ?? '-';
  const voiceTag = state.voiceSpeaking ? ' | VOICE' : '';
  statusReadout.textContent = `PHASE: ${state.phase.toUpperCase()} | MODE: ${state.cameraLayout.toUpperCase()} (${state.viewportCount}) | LINK: ${Math.round(state.linkGauge)}% | BGM: ${bgmLabel}${voiceTag} | FPS: ${state.fps}`;
}

const instance = new GameEngine(canvas, syncHud);
engine = instance;
const assetStudio = new AssetStudio(instance.getAssetManager(), () => {
  btnStudio.classList.remove('active');
});

for (const btn of playerCountButtons) {
  btn.addEventListener('click', () => {
    const count = Number(btn.dataset.count);
    instance.setPlayerCount(count);
  });
}

btnPhase.addEventListener('click', () => {
  const cur = instance.getState().phase;
  instance.setPhase(cur === 'playing' ? 'select' : 'playing');
});

btnStages?.addEventListener('click', () => {
  instance.setPhase('stage_select');
});

btnUnlockAll?.addEventListener('click', () => {
  instance.unlockAllStages();
});

btnSfx.addEventListener('click', () => {
  instance.toggleMute();
});

btnBgm?.addEventListener('click', () => {
  instance.toggleBgm();
});

btnVoice?.addEventListener('click', () => {
  instance.toggleVoice();
});

btnAi.addEventListener('click', () => {
  const cur = instance.getState().aiEnabled;
  instance.setAiEnabled(!cur);
});

btnSplit.addEventListener('click', () => {
  const cur = instance.getState().splitMode;
  instance.setSplitMode(cur === 'horizontal' ? 'vertical' : 'horizontal');
});

btnSpread.addEventListener('click', () => {
  instance.spreadPlayers();
});

btnGather.addEventListener('click', () => {
  instance.gatherPlayers();
});

btnWarp.addEventListener('click', () => {
  instance.forceWarp(1, 0);
});

btnLink.addEventListener('click', () => {
  instance.fillLinkGauge();
});

btnBoss.addEventListener('click', () => {
  instance.triggerBossGate();
});

btnDown.addEventListener('click', () => {
  instance.downPlayer(1);
});

const gamepadGuide = new GamepadGuide(
  () => instance.getGamepadInfos(),
  () => btnPad?.classList.remove('active-modal'),
);

btnPad?.addEventListener('click', () => {
  gamepadGuide.toggle();
  btnPad.classList.toggle('active-modal', gamepadGuide.isOpen());
});

btnStudio.addEventListener('click', () => {
  assetStudio.toggle();
  btnStudio.classList.toggle('active', assetStudio.isOpen());
});

const btnWeapons = document.getElementById('btn-weapons') as HTMLButtonElement | null;
btnWeapons?.addEventListener('click', () => {
  instance.unlockWeapon();
});

instance.start();

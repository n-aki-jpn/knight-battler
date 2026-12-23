import './style.css';
import { GameEngine } from './game/GameEngine';
import { GameSnapshot } from './game/types';
import { AssetStudio } from './ui/AssetStudio';
import { GamepadGuide } from './ui/GamepadGuide';
import { OnlineModal } from './ui/OnlineModal';
import { TouchControls } from './ui/TouchControls';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Missing #game-canvas element');
}

const debugBar = document.getElementById('debug-bar');
const playerBar = document.getElementById('player-bar');
const showDebug =
  import.meta.env.DEV || new URLSearchParams(window.location.search).get('debug') === '1';

if (debugBar && playerBar) {
  debugBar.classList.toggle('hidden', !showDebug);
  playerBar.classList.toggle('hidden', showDebug);
}

const playerCountButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('#player-count-group button, #player-count-group-pub button'),
);
const btnPhase = document.getElementById('btn-phase') as HTMLButtonElement | null;
const btnPause = document.getElementById('btn-pause') as HTMLButtonElement | null;
const btnPausePub = document.getElementById('btn-pause-pub') as HTMLButtonElement | null;
const btnStages = document.getElementById('btn-stages') as HTMLButtonElement | null;
const btnUnlockAll = document.getElementById('btn-unlock-all') as HTMLButtonElement | null;
const btnSfx = document.getElementById('btn-sfx') as HTMLButtonElement | null;
const btnSfxPub = document.getElementById('btn-sfx-pub') as HTMLButtonElement | null;
const btnBgm = document.getElementById('btn-bgm') as HTMLButtonElement | null;
const btnBgmPub = document.getElementById('btn-bgm-pub') as HTMLButtonElement | null;
const btnVoice = document.getElementById('btn-voice') as HTMLButtonElement | null;
const btnVoicePub = document.getElementById('btn-voice-pub') as HTMLButtonElement | null;
const btnAi = document.getElementById('btn-ai') as HTMLButtonElement | null;
const btnSplit = document.getElementById('btn-split') as HTMLButtonElement | null;
const btnSplitPub = document.getElementById('btn-split-pub') as HTMLButtonElement | null;
const btnSpread = document.getElementById('btn-spread') as HTMLButtonElement | null;
const btnGather = document.getElementById('btn-gather') as HTMLButtonElement | null;
const btnWarp = document.getElementById('btn-warp') as HTMLButtonElement | null;
const btnLink = document.getElementById('btn-link') as HTMLButtonElement | null;
const btnBoss = document.getElementById('btn-boss') as HTMLButtonElement | null;
const btnSecret = document.getElementById('btn-secret') as HTMLButtonElement | null;
const btnDown = document.getElementById('btn-down') as HTMLButtonElement | null;
const btnPad = document.getElementById('btn-pad') as HTMLButtonElement | null;
const btnPadPub = document.getElementById('btn-pad-pub') as HTMLButtonElement | null;
const btnOnline = document.getElementById('btn-online') as HTMLButtonElement | null;
const btnOnlinePub = document.getElementById('btn-online-pub') as HTMLButtonElement | null;
const btnTouch = document.getElementById('btn-touch') as HTMLButtonElement | null;
const btnTouchPub = document.getElementById('btn-touch-pub') as HTMLButtonElement | null;
const btnFullPub = document.getElementById('btn-full-pub') as HTMLButtonElement | null;
const btnPortraitFull = document.getElementById('btn-portrait-full') as HTMLButtonElement | null;
const btnPortraitDismiss = document.getElementById('btn-portrait-dismiss') as HTMLButtonElement | null;
const portraitGuard = document.getElementById('portrait-guard') as HTMLElement | null;
const stageWrap = document.getElementById('stage-wrap') as HTMLElement | null;
const btnStudio = document.getElementById('btn-studio') as HTMLButtonElement | null;
const controlsBar = document.getElementById('controls-bar') as HTMLElement | null;

let engine: GameEngine | null = null;
let touchControls: TouchControls | null = null;

async function toggleFullscreenLandscape(): Promise<void> {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      const orient = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      await orient?.lock?.('landscape')?.catch(() => {});
    } else {
      await document.exitFullscreen();
    }
  } catch {
    /* fullscreen not supported or blocked */
  }
}

function syncPair(a: HTMLButtonElement | null, b: HTMLButtonElement | null, text: string, active: boolean): void {
  for (const el of [a, b]) {
    if (!el) continue;
    el.textContent = text;
    el.classList.toggle('active', active);
  }
}

function syncHud(state: GameSnapshot): void {
  for (const btn of playerCountButtons) {
    const c = Number(btn.dataset.count);
    btn.classList.toggle('active', c === state.playerCount);
  }
  if (btnPhase) {
    btnPhase.textContent = state.phase === 'playing' ? 'Select' : 'Play';
    btnPhase.classList.toggle('active', state.phase === 'select' || state.phase === 'title');
  }
  syncPair(btnPause, btnPausePub, state.paused ? 'Resume' : 'Pause', Boolean(state.paused));
  btnStages?.classList.toggle('active', state.phase === 'stage_select');

  const muted = engine ? engine.isMuted() : false;
  syncPair(btnSfx, btnSfxPub, `SFX: ${muted ? 'OFF' : 'ON'}`, !muted);

  const bgmOn = state.bgmEnabled ?? true;
  syncPair(btnBgm, btnBgmPub, `BGM: ${bgmOn ? 'ON' : 'OFF'}`, bgmOn);

  const voiceOn = state.voiceEnabled ?? true;
  syncPair(btnVoice, btnVoicePub, `VOICE: ${voiceOn ? 'ON' : 'OFF'}`, voiceOn);

  if (btnAi) {
    btnAi.textContent = `AI: ${state.aiEnabled ? 'ON' : 'OFF'}`;
    btnAi.classList.toggle('active', state.aiEnabled);
  }
  const splitLabel = `2P Split: ${state.splitMode === 'horizontal' ? 'H' : 'V'}`;
  syncPair(btnSplit, btnSplitPub, splitLabel, false);

  btnLink?.classList.toggle('active', state.linkGauge >= 100);

  const padText = state.hasSwitchPro
    ? `PAD: ${state.connectedPads} PRO`
    : `PAD: ${state.connectedPads}`;
  syncPair(btnPad, btnPadPub, padText, state.connectedPads > 0);

  if (touchControls) {
    const modeLabel = touchControls.getMode().toUpperCase();
    syncPair(btnTouch, btnTouchPub, `Touch: ${modeLabel}`, touchControls.isVisible());
    touchControls.syncState(state, muted);
  }

  // Dynamic controls bar: show Switch Pro Controller button guide clearly when connected!
  if (controlsBar) {
    const bgmLabel = state.bgmTrackLabel ?? '-';
    const voiceTag = state.voiceSpeaking ? ' | VOICE' : '';
    const statusText = `PHASE: ${state.phase.toUpperCase()} | MODE: ${state.cameraLayout.toUpperCase()} (${state.viewportCount}) | LINK: ${Math.round(state.linkGauge)}% | BGM: ${bgmLabel}${voiceTag} | FPS: ${state.fps}`;
    if (state.connectedPads > 0) {
      controlsBar.innerHTML =
        `<span><b class="p1">PROCON / PAD</b> Lスティック・十字:移動 <b>B</b>ジャンプ <b>Y</b>攻撃/溜め <b>A/ZR</b>ダッシュ <b>X</b>武器 <b>R</b>ワープ <b>L</b>切替 <b>ZL</b>連携 <b>+</b>ポーズ</span>` +
        `<span><b class="p2">KB</b> 1P:A/D/W/F/G/E/R/T・Escポーズ</span>` +
        `<span id="status-readout">${statusText}</span>`;
    } else {
      controlsBar.innerHTML =
        `<span><b class="p1">1P</b> A/D移動 Wジャンプ F攻撃 Gダッシュ Rワープ Q切替 E武器 T連携 Esc/Pポーズ</span>` +
        `<span><b class="p2">2P</b> ←/→移動 ↑ジャンプ J攻撃 Kダッシュ Uワープ O切替 L武器 I連携</span>` +
        `<span id="status-readout">${statusText}</span>`;
    }
  }
}

const instance = new GameEngine(canvas, syncHud);
engine = instance;
const onlineModal = new OnlineModal(instance.getCoopClient(), () => {
  const st = instance.getOnlineStatus();
  btnOnline?.classList.toggle('active', st.connected);
  btnOnlinePub?.classList.toggle('active', st.connected);
});
instance.getCoopClient().addStatusListener((st) => {
  const label = st.connected
    ? `🌐 ${st.roomCode} (${st.slots.length}P${st.pingMs > 0 ? ` · ${st.pingMs}ms` : ''})`
    : st.connecting
      ? `🌐 Connecting...`
      : '🌐 Online';
  syncPair(btnOnline, btnOnlinePub, label, st.connected);
});
for (const b of [btnOnline, btnOnlinePub]) {
  b?.addEventListener('click', () => {
    onlineModal.toggle();
  });
}
if (stageWrap) {
  touchControls = new TouchControls(stageWrap, instance.getInputManager(), {
    onPause: () => instance.togglePause(),
    onFullscreen: () => void toggleFullscreenLandscape(),
    onMute: () => instance.toggleMute(),
    onOnline: () => onlineModal.open(),
  });
}
for (const b of [btnTouch, btnTouchPub]) {
  b?.addEventListener('click', () => {
    if (!touchControls) return;
    const mode = touchControls.toggleMode();
    syncPair(btnTouch, btnTouchPub, `Touch: ${mode.toUpperCase()}`, touchControls.isVisible());
  });
}
btnFullPub?.addEventListener('click', () => void toggleFullscreenLandscape());
btnPortraitFull?.addEventListener('click', () => {
  portraitGuard?.classList.add('dismissed');
  void toggleFullscreenLandscape();
});
btnPortraitDismiss?.addEventListener('click', () => {
  portraitGuard?.classList.add('dismissed');
});
const assetStudio = new AssetStudio(instance.getAssetManager(), () => {
  btnStudio?.classList.remove('active');
});

for (const btn of playerCountButtons) {
  btn.addEventListener('click', () => {
    const count = Number(btn.dataset.count);
    instance.setPlayerCount(count);
  });
}

btnPhase?.addEventListener('click', () => {
  const cur = instance.getState().phase;
  instance.setPhase(cur === 'playing' ? 'select' : 'playing');
});

for (const b of [btnPause, btnPausePub]) {
  b?.addEventListener('click', () => instance.togglePause());
}

btnStages?.addEventListener('click', () => {
  instance.setPhase('stage_select');
});

btnUnlockAll?.addEventListener('click', () => {
  instance.unlockAllStages();
});

for (const b of [btnSfx, btnSfxPub]) {
  b?.addEventListener('click', () => instance.toggleMute());
}
for (const b of [btnBgm, btnBgmPub]) {
  b?.addEventListener('click', () => instance.toggleBgm());
}
for (const b of [btnVoice, btnVoicePub]) {
  b?.addEventListener('click', () => instance.toggleVoice());
}

btnAi?.addEventListener('click', () => {
  const cur = instance.getState().aiEnabled;
  instance.setAiEnabled(!cur);
});

for (const b of [btnSplit, btnSplitPub]) {
  b?.addEventListener('click', () => {
    const cur = instance.getState().splitMode;
    instance.setSplitMode(cur === 'horizontal' ? 'vertical' : 'horizontal');
  });
}

btnSpread?.addEventListener('click', () => {
  instance.spreadPlayers();
});

btnGather?.addEventListener('click', () => {
  instance.gatherPlayers();
});

btnWarp?.addEventListener('click', () => {
  instance.forceWarp(1, 0);
});

btnLink?.addEventListener('click', () => {
  instance.fillLinkGauge();
});

btnBoss?.addEventListener('click', () => {
  instance.triggerBossGate();
});

btnSecret?.addEventListener('click', () => {
  instance.warpToSecretRoom();
});

btnDown?.addEventListener('click', () => {
  instance.downPlayer(1);
});

const gamepadGuide = new GamepadGuide(
  () => instance.getGamepadInfos(),
  () => {
    btnPad?.classList.remove('active-modal');
    btnPadPub?.classList.remove('active-modal');
  },
);

for (const b of [btnPad, btnPadPub]) {
  b?.addEventListener('click', () => {
    gamepadGuide.toggle();
    const isOpen = gamepadGuide.isOpen();
    btnPad?.classList.toggle('active-modal', isOpen);
    btnPadPub?.classList.toggle('active-modal', isOpen);
  });
}

btnStudio?.addEventListener('click', () => {
  assetStudio.toggle();
  btnStudio.classList.toggle('active', assetStudio.isOpen());
});

const btnWeapons = document.getElementById('btn-weapons') as HTMLButtonElement | null;
btnWeapons?.addEventListener('click', () => {
  instance.unlockWeapon();
});

instance.start();

// Auto-join room when opening a shared invite link (?room=XXXX)
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom && /^[A-Za-z0-9]{4,8}$/.test(urlRoom.trim())) {
  onlineModal.openAndJoin(urlRoom.trim().toUpperCase());
}

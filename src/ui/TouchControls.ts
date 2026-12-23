import { InputManager } from '../game/InputManager';
import { GameSnapshot } from '../game/types';

export type TouchMode = 'auto' | 'on' | 'off';

const TOUCH_PREF_KEY = 'chromeVanguard.touch.v1';
const AUTO_CHARGE_PREF_KEY = 'chromeVanguard.autoCharge.v1';

interface TouchCallbacks {
  onPause: () => void;
  onFullscreen: () => void;
  onMute: () => void;
  onOnline?: () => void;
}

export class TouchControls {
  private root: HTMLDivElement;
  private stickZone: HTMLDivElement;
  private stickKnob: HTMLDivElement;
  private btnWarp: HTMLButtonElement;
  private btnLink: HTMLButtonElement;
  private btnAttack: HTMLButtonElement;
  private btnJump: HTMLButtonElement;
  private btnMute: HTMLButtonElement;
  private btnAutoCharge: HTMLButtonElement;
  private input: InputManager;
  private callbacks: TouchCallbacks;
  private mode: TouchMode = 'auto';
  private autoCharge = true;
  private lastPlayingActive = false;
  private visible = false;
  private isTouchDevice: boolean;
  private stickPointerId: number | null = null;
  private stickCenterX = 0;
  private stickCenterY = 0;
  private activePointers = new Map<string, Set<number>>();
  private slidePointers = new Map<number, 'attack' | 'jump'>();
  private attackChargeTimer: number | null = null;

  constructor(container: HTMLElement, input: InputManager, callbacks: TouchCallbacks) {
    this.input = input;
    this.callbacks = callbacks;
    this.isTouchDevice =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(pointer: coarse)').matches;

    try {
      const saved = localStorage.getItem(TOUCH_PREF_KEY);
      if (saved === 'auto' || saved === 'on' || saved === 'off') {
        this.mode = saved;
      }
      const savedChg = localStorage.getItem(AUTO_CHARGE_PREF_KEY);
      if (savedChg === '0') this.autoCharge = false;
      else if (savedChg === '1') this.autoCharge = true;
    } catch {
      /* ignore storage errors */
    }

    this.root = document.createElement('div');
    this.root.className = 'touch-overlay';
    this.root.setAttribute('aria-label', 'Touch Controls');
    this.root.innerHTML = `
      <div class="touch-top-bar">
        <button type="button" class="touch-mini-btn touch-chg-btn" data-meta="autoCharge" aria-label="Auto Charge">⚡AUTO</button>
        <button type="button" class="touch-mini-btn" data-meta="online" aria-label="Online Co-Op">🌐</button>
        <button type="button" class="touch-mini-btn" data-meta="mute" aria-label="Sound">🔊</button>
        <button type="button" class="touch-mini-btn" data-meta="full" aria-label="Fullscreen">⛶</button>
        <button type="button" class="touch-mini-btn" data-meta="pause" aria-label="Pause">❚❚</button>
      </div>

      <div class="touch-stick-zone" role="application" aria-label="Virtual Joystick">
        <div class="touch-stick-base">
          <div class="touch-stick-knob"></div>
        </div>
      </div>

      <div class="touch-actions">
        <button type="button" class="touch-btn touch-wpn" data-action="weaponSwitch">WPN</button>
        <button type="button" class="touch-btn touch-wrp" data-action="warp">WRP</button>
        <button type="button" class="touch-btn touch-lnk" data-action="link">LNK</button>
        <button type="button" class="touch-btn touch-dsh" data-action="dash">DSH</button>
        <button type="button" class="touch-btn touch-atk" data-action="attack">ATK</button>
        <button type="button" class="touch-btn touch-jmp" data-action="jump">JMP</button>
      </div>
    `;

    this.stickZone = this.root.querySelector('.touch-stick-zone') as HTMLDivElement;
    this.stickKnob = this.root.querySelector('.touch-stick-knob') as HTMLDivElement;
    this.btnWarp = this.root.querySelector('[data-action="warp"]') as HTMLButtonElement;
    this.btnLink = this.root.querySelector('[data-action="link"]') as HTMLButtonElement;
    this.btnAttack = this.root.querySelector('[data-action="attack"]') as HTMLButtonElement;
    this.btnJump = this.root.querySelector('[data-action="jump"]') as HTMLButtonElement;
    this.btnMute = this.root.querySelector('[data-meta="mute"]') as HTMLButtonElement;
    this.btnAutoCharge = this.root.querySelector('[data-meta="autoCharge"]') as HTMLButtonElement;

    container.appendChild(this.root);

    this.bindJoystick();
    this.bindActionButtons();
    this.bindMetaButtons();
    this.applyVisibility();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
  }

  private handleResize = (): void => {
    this.updateCompactBodyClass();
  };

  private updateCompactBodyClass(): void {
    const compact = this.visible && window.innerHeight <= 540 && window.innerWidth > window.innerHeight;
    document.body.classList.toggle('touch-compact', compact);
  }

  public getMode(): TouchMode {
    return this.mode;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public toggleMode(): TouchMode {
    this.mode = this.mode === 'auto' ? 'on' : this.mode === 'on' ? 'off' : 'auto';
    try {
      localStorage.setItem(TOUCH_PREF_KEY, this.mode);
    } catch {
      /* ignore */
    }
    this.applyVisibility();
    return this.mode;
  }

  private applyVisibility(): void {
    this.visible = this.mode === 'on' || (this.mode === 'auto' && this.isTouchDevice);
    this.root.classList.toggle('hidden', !this.visible);
    if (!this.visible) {
      this.releaseAll();
      this.input.resetTouchState();
    } else {
      this.input.setTouchState({ active: true });
    }
    this.updateCompactBodyClass();
  }

  private releaseAll(): void {
    this.stickPointerId = null;
    this.stickKnob.style.transform = 'translate(0px, 0px)';
    this.activePointers.clear();
    this.slidePointers.clear();
    if (this.attackChargeTimer !== null) {
      window.clearTimeout(this.attackChargeTimer);
      this.attackChargeTimer = null;
    }
    this.root.querySelectorAll('.pressed, .charging, .slide-combo, .auto-ready').forEach((el) => {
      el.classList.remove('pressed', 'charging', 'slide-combo', 'auto-ready');
    });
  }

  public syncState(state: GameSnapshot, muted: boolean): void {
    if (!this.visible) return;
    const isPlaying = state.phase === 'playing';
    const playingActive = isPlaying && !state.paused;
    this.lastPlayingActive = playingActive;
    this.input.setTouchState({ autoCharge: this.autoCharge && playingActive });
    this.root.classList.toggle('is-menu', !isPlaying);
    this.btnWarp.classList.toggle('is-dim', state.playerCount <= 1);
    this.btnLink.classList.toggle('is-ready', state.linkGauge >= 100 && state.playerCount >= 2);
    this.btnMute.textContent = muted ? '🔇' : '🔊';
    this.btnAutoCharge.textContent = this.autoCharge ? '⚡AUTO' : '⚡MAN';
    this.btnAutoCharge.classList.toggle('is-on', this.autoCharge);
    this.btnAttack.classList.toggle('auto-ready', this.autoCharge && playingActive);
  }

  private bindJoystick(): void {
    const MAX_RADIUS = 42;
    const DEADZONE = 0.16;

    const updateStick = (clientX: number, clientY: number): void => {
      const dx = clientX - this.stickCenterX;
      const dy = clientY - this.stickCenterY;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(MAX_RADIUS, dist);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clampedDist;
      const ky = Math.sin(angle) * clampedDist;
      this.stickKnob.style.transform = `translate(${kx}px, ${ky}px)`;

      const nx = clampedDist / MAX_RADIUS;
      if (nx < DEADZONE) {
        this.input.setTouchState({ moveX: 0, moveY: 0 });
      } else {
        const scaled = (nx - DEADZONE) / (1 - DEADZONE);
        this.input.setTouchState({
          moveX: Math.max(-1, Math.min(1, Math.cos(angle) * scaled * 1.15)),
          moveY: Math.max(-1, Math.min(1, Math.sin(angle) * scaled * 1.15)),
        });
      }
    };

    const endStick = (e: PointerEvent): void => {
      if (e.pointerId !== this.stickPointerId) return;
      this.stickPointerId = null;
      this.stickKnob.style.transform = 'translate(0px, 0px)';
      this.stickZone.classList.remove('active');
      this.input.setTouchState({ moveX: 0, moveY: 0 });
    };

    this.stickZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.stickPointerId !== null) return;
      this.stickPointerId = e.pointerId;
      this.stickZone.setPointerCapture(e.pointerId);
      const rect = this.stickZone.getBoundingClientRect();
      this.stickCenterX = rect.left + rect.width * 0.5;
      this.stickCenterY = rect.top + rect.height * 0.5;
      this.stickZone.classList.add('active');
      updateStick(e.clientX, e.clientY);
    });

    this.stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });

    this.stickZone.addEventListener('pointerup', endStick);
    this.stickZone.addEventListener('pointercancel', endStick);
  }

  private hitTestButton(btn: HTMLButtonElement, x: number, y: number, pad: number): boolean {
    const r = btn.getBoundingClientRect();
    return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  }

  private updateActionPressed(action: 'attack' | 'jump'): void {
    const pressed = (this.activePointers.get(action)?.size ?? 0) > 0;
    const btn = action === 'attack' ? this.btnAttack : this.btnJump;
    btn.classList.toggle('pressed', pressed);
    this.input.setTouchState({ [action]: pressed });
  }

  private bindActionButtons(): void {
    const buttons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-action]'));
    for (const btn of buttons) {
      const action = btn.dataset.action as
        | 'jump'
        | 'attack'
        | 'dash'
        | 'warp'
        | 'link'
        | 'weaponSwitch';
      this.activePointers.set(action, new Set());

      if (action === 'attack' || action === 'jump') {
        const otherAction: 'attack' | 'jump' = action === 'attack' ? 'jump' : 'attack';
        const otherBtn = otherAction === 'attack' ? this.btnAttack : this.btnJump;

        const onDown = (e: PointerEvent): void => {
          e.preventDefault();
          e.stopPropagation();
          this.activePointers.get(action)!.add(e.pointerId);
          this.slidePointers.set(e.pointerId, action);
          try {
            btn.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
          this.updateActionPressed(action);
          if (action === 'attack' && !this.autoCharge && this.attackChargeTimer === null) {
            this.attackChargeTimer = window.setTimeout(() => {
              if ((this.activePointers.get('attack')?.size ?? 0) > 0) {
                this.btnAttack.classList.add('charging');
              }
            }, 350);
          }
        };

        const onMove = (e: PointerEvent): void => {
          if (this.slidePointers.get(e.pointerId) !== action) return;
          e.preventDefault();
          const otherSet = this.activePointers.get(otherAction)!;
          if (this.hitTestButton(otherBtn, e.clientX, e.clientY, 16)) {
            if (!otherSet.has(e.pointerId)) {
              otherSet.add(e.pointerId);
              this.updateActionPressed(otherAction);
            }
            this.btnAttack.classList.add('slide-combo');
            this.btnJump.classList.add('slide-combo');
          } else if (!this.hitTestButton(otherBtn, e.clientX, e.clientY, 22)) {
            if (otherSet.has(e.pointerId)) {
              otherSet.delete(e.pointerId);
              this.updateActionPressed(otherAction);
              this.btnAttack.classList.remove('slide-combo');
              this.btnJump.classList.remove('slide-combo');
            }
          }
        };

        const onUp = (e: PointerEvent): void => {
          e.preventDefault();
          e.stopPropagation();
          this.slidePointers.delete(e.pointerId);
          this.activePointers.get('attack')?.delete(e.pointerId);
          this.activePointers.get('jump')?.delete(e.pointerId);
          this.btnAttack.classList.remove('slide-combo');
          this.btnJump.classList.remove('slide-combo');
          this.updateActionPressed('attack');
          this.updateActionPressed('jump');
          if ((this.activePointers.get('attack')?.size ?? 0) === 0) {
            if (this.attackChargeTimer !== null) {
              window.clearTimeout(this.attackChargeTimer);
              this.attackChargeTimer = null;
            }
            this.btnAttack.classList.remove('charging');
          }
        };

        btn.addEventListener('pointerdown', onDown);
        btn.addEventListener('pointermove', onMove);
        btn.addEventListener('pointerup', onUp);
        btn.addEventListener('pointercancel', onUp);
        continue;
      }

      const setDown = (e: PointerEvent): void => {
        e.preventDefault();
        e.stopPropagation();
        const set = this.activePointers.get(action)!;
        set.add(e.pointerId);
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        btn.classList.add('pressed');
        this.input.setTouchState({ [action]: true });
      };

      const setUp = (e: PointerEvent): void => {
        e.preventDefault();
        e.stopPropagation();
        const set = this.activePointers.get(action)!;
        set.delete(e.pointerId);
        if (set.size === 0) {
          btn.classList.remove('pressed');
          this.input.setTouchState({ [action]: false });
        }
      };

      btn.addEventListener('pointerdown', setDown);
      btn.addEventListener('pointerup', setUp);
      btn.addEventListener('pointercancel', setUp);
    }
  }

  private bindMetaButtons(): void {
    const onlineBtn = this.root.querySelector('[data-meta="online"]') as HTMLButtonElement | null;
    const pauseBtn = this.root.querySelector('[data-meta="pause"]') as HTMLButtonElement;
    const fullBtn = this.root.querySelector('[data-meta="full"]') as HTMLButtonElement;

    this.btnAutoCharge.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.autoCharge = !this.autoCharge;
      try {
        localStorage.setItem(AUTO_CHARGE_PREF_KEY, this.autoCharge ? '1' : '0');
      } catch {
        /* ignore */
      }
      this.btnAutoCharge.textContent = this.autoCharge ? '⚡AUTO' : '⚡MAN';
      this.btnAutoCharge.classList.toggle('is-on', this.autoCharge);
      this.btnAttack.classList.toggle('auto-ready', this.autoCharge && this.lastPlayingActive);
      this.input.setTouchState({ autoCharge: this.autoCharge && this.lastPlayingActive });
    });
    onlineBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onOnline?.();
    });
    pauseBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onPause();
    });
    fullBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onFullscreen();
    });
    this.btnMute.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onMute();
    });
  }

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    this.releaseAll();
    this.root.remove();
  }
}

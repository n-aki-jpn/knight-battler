import { InputManager } from '../game/InputManager';
import { GameSnapshot } from '../game/types';

export type TouchMode = 'auto' | 'on' | 'off';

const TOUCH_PREF_KEY = 'chromeVanguard.touch.v1';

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
  private btnMute: HTMLButtonElement;
  private input: InputManager;
  private callbacks: TouchCallbacks;
  private mode: TouchMode = 'auto';
  private visible = false;
  private isTouchDevice: boolean;
  private stickPointerId: number | null = null;
  private stickCenterX = 0;
  private stickCenterY = 0;
  private activePointers = new Map<string, Set<number>>();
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
    } catch {
      /* ignore storage errors */
    }

    this.root = document.createElement('div');
    this.root.className = 'touch-overlay';
    this.root.setAttribute('aria-label', 'Touch Controls');
    this.root.innerHTML = `
      <div class="touch-top-bar">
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
    this.btnMute = this.root.querySelector('[data-meta="mute"]') as HTMLButtonElement;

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
    if (this.attackChargeTimer !== null) {
      window.clearTimeout(this.attackChargeTimer);
      this.attackChargeTimer = null;
    }
    this.root.querySelectorAll('.pressed, .charging').forEach((el) => {
      el.classList.remove('pressed', 'charging');
    });
  }

  public syncState(state: GameSnapshot, muted: boolean): void {
    if (!this.visible) return;
    const isPlaying = state.phase === 'playing';
    this.root.classList.toggle('is-menu', !isPlaying);
    this.btnWarp.classList.toggle('is-dim', state.playerCount <= 1);
    this.btnLink.classList.toggle('is-ready', state.linkGauge >= 100 && state.playerCount >= 2);
    this.btnMute.textContent = muted ? '🔇' : '🔊';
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
        if (action === 'attack' && this.attackChargeTimer === null) {
          this.attackChargeTimer = window.setTimeout(() => {
            if ((this.activePointers.get('attack')?.size ?? 0) > 0) {
              this.btnAttack.classList.add('charging');
            }
          }, 350);
        }
      };

      const setUp = (e: PointerEvent): void => {
        e.preventDefault();
        e.stopPropagation();
        const set = this.activePointers.get(action)!;
        set.delete(e.pointerId);
        if (set.size === 0) {
          btn.classList.remove('pressed');
          this.input.setTouchState({ [action]: false });
          if (action === 'attack') {
            if (this.attackChargeTimer !== null) {
              window.clearTimeout(this.attackChargeTimer);
              this.attackChargeTimer = null;
            }
            this.btnAttack.classList.remove('charging');
          }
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

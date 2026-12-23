import { InputSnapshot, PlayerState } from './types';

function emptyInput(): InputSnapshot {
  return {
    moveX: 0,
    moveY: 0,
    jumpHeld: false,
    jumpPressed: false,
    attackHeld: false,
    attackPressed: false,
    attackReleased: false,
    dashPressed: false,
    warpPressed: false,
    linkPressed: false,
    targetSwitchPressed: false,
    weaponSwitchPressed: false,
  };
}

interface ButtonMemory {
  jump: boolean;
  attack: boolean;
  dash: boolean;
  warp: boolean;
  link: boolean;
  targetSwitch: boolean;
  weaponSwitch: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  confirm: boolean;
  cancel: boolean;
  pause: boolean;
  any: boolean;
}

function makeButtonMemory(): ButtonMemory {
  return {
    jump: false,
    attack: false,
    dash: false,
    warp: false,
    link: false,
    targetSwitch: false,
    weaponSwitch: false,
    left: false,
    right: false,
    up: false,
    down: false,
    confirm: false,
    cancel: false,
    pause: false,
    any: false,
  };
}

export interface TouchInputState {
  active: boolean;
  moveX: number;
  moveY: number;
  jump: boolean;
  attack: boolean;
  dash: boolean;
  warp: boolean;
  targetSwitch: boolean;
  link: boolean;
  weaponSwitch: boolean;
  pause: boolean;
  autoCharge: boolean;
}

function emptyTouchState(): TouchInputState {
  return {
    active: false,
    moveX: 0,
    moveY: 0,
    jump: false,
    attack: false,
    dash: false,
    warp: false,
    targetSwitch: false,
    link: false,
    weaponSwitch: false,
    pause: false,
    autoCharge: false,
  };
}

export interface GamepadInfo {
  slot: number;
  index: number;
  id: string;
  shortName: string;
  isSwitchPro: boolean;
  mapping: string;
  moveX: number;
  moveY: number;
  pressedButtons: number[];
}

export interface MenuPadAction {
  slot: number;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  confirm: boolean;
  cancel: boolean;
  prevTab: boolean;
  nextTab: boolean;
  anyPressed: boolean;
}

interface DecodedPad {
  moveX: number;
  moveY: number;
  jump: boolean;
  attack: boolean;
  dash: boolean;
  warp: boolean;
  targetSwitch: boolean;
  link: boolean;
  weaponSwitch: boolean;
  confirm: boolean;
  cancel: boolean;
  pause: boolean;
  any: boolean;
  pressedButtons: number[];
}

const SWITCH_PRO_RE = /057e|2009|pro controller|nintendo|switch/i;

export function isSwitchProController(gp: Gamepad): boolean {
  return SWITCH_PRO_RE.test(gp.id);
}

function formatPadShortName(gp: Gamepad): string {
  if (isSwitchProController(gp)) return 'Switch Pro Con';
  if (/xbox|xinput/i.test(gp.id)) return 'Xbox Pad';
  if (/dualsense|dualshock|playstation|054c/i.test(gp.id)) return 'PlayStation Pad';
  const clean = gp.id.replace(/\s*\(.*?\)\s*/g, '').trim();
  return clean.slice(0, 18) || 'Gamepad';
}

export class InputManager {
  private keysHeld = new Set<string>();
  private keysPressed = new Set<string>();
  private keysReleased = new Set<string>();
  private touchState: TouchInputState = emptyTouchState();
  private touchPrev: ButtonMemory = makeButtonMemory();
  private touchAutoChargeSec = 0;
  private lastTouchTickMs = 0;
  private padPrev: ButtonMemory[] = [
    makeButtonMemory(),
    makeButtonMemory(),
    makeButtonMemory(),
    makeButtonMemory(),
  ];
  private aiTimers: number[] = [0, 0, 0, 0];
  private aiDir: number[] = [1, 1, -1, 1];
  private remoteInputs = new Map<number, InputSnapshot>();
  private remoteOwnedSlots = new Set<number>();
  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;
  private blurHandler: () => void;
  private padConnectHandler: (e: GamepadEvent) => void;
  private padDisconnectHandler: (e: GamepadEvent) => void;
  private onAnyPadInput?: () => void;

  public aiEnabled = false;
  public spreadMode = false;

  constructor(onAnyPadInput?: () => void) {
    this.onAnyPadInput = onAnyPadInput;

    this.keyDownHandler = (e: KeyboardEvent) => {
      const code = e.code;
      // Prevent page scroll on gameplay keys
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }
      if (!this.keysHeld.has(code)) {
        this.keysPressed.add(code);
      }
      this.keysHeld.add(code);
    };

    this.keyUpHandler = (e: KeyboardEvent) => {
      const code = e.code;
      if (this.keysHeld.has(code)) {
        this.keysReleased.add(code);
      }
      this.keysHeld.delete(code);
    };

    this.blurHandler = () => {
      this.keysHeld.clear();
      this.keysPressed.clear();
      this.keysReleased.clear();
      this.resetTouchState();
    };

    this.padConnectHandler = () => {
      // Reset memory when controllers change so edges never stick
      this.padPrev = [
        makeButtonMemory(),
        makeButtonMemory(),
        makeButtonMemory(),
        makeButtonMemory(),
      ];
    };

    this.padDisconnectHandler = () => {
      this.padPrev = [
        makeButtonMemory(),
        makeButtonMemory(),
        makeButtonMemory(),
        makeButtonMemory(),
      ];
    };

    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    window.addEventListener('blur', this.blurHandler);
    window.addEventListener('gamepadconnected', this.padConnectHandler);
    window.addEventListener('gamepaddisconnected', this.padDisconnectHandler);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    window.removeEventListener('blur', this.blurHandler);
    window.removeEventListener('gamepadconnected', this.padConnectHandler);
    window.removeEventListener('gamepaddisconnected', this.padDisconnectHandler);
  }

  /**
   * Returns connected gamepads compacted and sorted by OS index so a controller
   * assigned to OS slot 1/2/3 still binds cleanly to 1P (slot 0).
   */
  public getConnectedGamepads(): Gamepad[] {
    if (typeof navigator.getGamepads !== 'function') return [];
    const raw = navigator.getGamepads();
    const list: Gamepad[] = [];
    for (let i = 0; i < raw.length; i++) {
      const gp = raw[i];
      if (gp && gp.connected && gp.buttons.length >= 8) {
        list.push(gp);
      }
    }
    list.sort((a, b) => a.index - b.index);
    return list.slice(0, 4);
  }

  public getGamepadInfos(): GamepadInfo[] {
    const pads = this.getConnectedGamepads();
    return pads.map((gp, slot) => {
      const dec = this.decodeGamepad(gp);
      return {
        slot,
        index: gp.index,
        id: gp.id,
        shortName: formatPadShortName(gp),
        isSwitchPro: isSwitchProController(gp),
        mapping: gp.mapping || 'DirectInput',
        moveX: dec.moveX,
        moveY: dec.moveY,
        pressedButtons: dec.pressedButtons,
      };
    });
  }

  public rumble(playerId: number, weak: number, strong: number, durationMs: number): void {
    const pads = this.getConnectedGamepads();
    const gp = pads[playerId] as (Gamepad & {
      vibrationActuator?: {
        playEffect?: (
          type: string,
          params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number },
        ) => Promise<string>;
      };
    }) | undefined;
    if (!gp?.vibrationActuator?.playEffect) return;
    try {
      void gp.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: Math.max(0, Math.min(1, weak)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
      });
    } catch {
      // Ignore unsupported haptic actuators
    }
  }

  public getSlotHasGamepad(slot: number): boolean {
    const pads = this.getConnectedGamepads();
    return Boolean(pads[slot]);
  }

  public setTouchState(partial: Partial<TouchInputState>): void {
    Object.assign(this.touchState, partial);
    if (partial.active !== false) {
      this.touchState.active = true;
    }
  }

  public resetTouchState(): void {
    this.touchState = emptyTouchState();
    this.touchPrev = makeButtonMemory();
    this.touchAutoChargeSec = 0;
    this.lastTouchTickMs = 0;
  }

  public pollPausePressed(): boolean {
    const pads = this.getConnectedGamepads();
    let pressed = false;
    for (let slot = 0; slot < pads.length; slot++) {
      const dec = this.decodeGamepad(pads[slot]);
      const prev = this.padPrev[slot];
      if (dec.pause && !prev.pause) {
        pressed = true;
      }
      prev.pause = dec.pause;
      if (dec.pause) {
        // Prevent the same '+' press (buttons[9]) from firing menu confirm on the same/next frame
        prev.confirm = true;
      }
    }
    if (this.touchState.active) {
      if (this.touchState.pause && !this.touchPrev.pause) {
        pressed = true;
      }
      this.touchPrev.pause = this.touchState.pause;
    }
    return pressed;
  }

  public pollMenuActions(): MenuPadAction[] {
    const pads = this.getConnectedGamepads();
    const actions: MenuPadAction[] = [];

    for (let slot = 0; slot < pads.length; slot++) {
      const gp = pads[slot];
      const dec = this.decodeGamepad(gp);
      const prev = this.padPrev[slot];

      const leftNow = dec.moveX < -0.5;
      const rightNow = dec.moveX > 0.5;
      const upNow = dec.moveY < -0.5;
      const downNow = dec.moveY > 0.5;

      const left = leftNow && !prev.left;
      const right = rightNow && !prev.right;
      const up = upNow && !prev.up;
      const down = downNow && !prev.down;
      const confirm = dec.confirm && !prev.confirm;
      const cancel = dec.cancel && !prev.cancel;
      const prevTab = dec.targetSwitch && !prev.targetSwitch;
      const nextTab = dec.warp && !prev.warp;
      const anyPressed = dec.any && !prev.any;

      if (anyPressed && this.onAnyPadInput) {
        this.onAnyPadInput();
      }

      prev.left = leftNow;
      prev.right = rightNow;
      prev.up = upNow;
      prev.down = downNow;
      prev.confirm = dec.confirm;
      prev.cancel = dec.cancel;
      prev.pause = dec.pause;
      prev.any = dec.any;
      prev.jump = dec.jump;
      prev.attack = dec.attack;
      prev.dash = dec.dash;
      prev.warp = dec.warp && !dec.link;
      prev.link = dec.link;
      prev.targetSwitch = dec.targetSwitch && !dec.link;
      prev.weaponSwitch = dec.weaponSwitch;

      if (left || right || up || down || confirm || cancel || prevTab || nextTab || anyPressed) {
        actions.push({ slot, left, right, up, down, confirm, cancel, prevTab, nextTab, anyPressed });
      }
    }

    if (this.touchState.active) {
      const t = this.touchState;
      const p = this.touchPrev;
      const leftNow = t.moveX < -0.5;
      const rightNow = t.moveX > 0.5;
      const upNow = t.moveY < -0.5;
      const downNow = t.moveY > 0.5;
      const confirmNow = t.attack || t.jump;
      const cancelNow = t.dash;
      const anyNow = leftNow || rightNow || upNow || downNow || confirmNow || cancelNow || t.warp || t.targetSwitch;

      const left = leftNow && !p.left;
      const right = rightNow && !p.right;
      const up = upNow && !p.up;
      const down = downNow && !p.down;
      const confirm = confirmNow && !p.confirm;
      const cancel = cancelNow && !p.cancel;
      const prevTab = t.targetSwitch && !p.targetSwitch;
      const nextTab = t.warp && !p.warp;
      const anyPressed = anyNow && !p.any;

      p.left = leftNow;
      p.right = rightNow;
      p.up = upNow;
      p.down = downNow;
      p.confirm = confirmNow;
      p.cancel = cancelNow;
      p.targetSwitch = t.targetSwitch;
      p.warp = t.warp;
      p.pause = t.pause;
      p.any = anyNow;

      if (left || right || up || down || confirm || cancel || prevTab || nextTab || anyPressed) {
        actions.push({ slot: 0, left, right, up, down, confirm, cancel, prevTab, nextTab, anyPressed });
      }
    }

    return actions;
  }

  public setRemoteInput(playerId: number, pkt: InputSnapshot): void {
    this.remoteOwnedSlots.add(playerId);
    const prev = this.remoteInputs.get(playerId);
    if (!prev) {
      this.remoteInputs.set(playerId, { ...pkt });
      return;
    }
    prev.moveX = pkt.moveX;
    prev.moveY = pkt.moveY;
    prev.jumpHeld = pkt.jumpHeld;
    prev.attackHeld = pkt.attackHeld;
    prev.jumpPressed = prev.jumpPressed || pkt.jumpPressed;
    prev.attackPressed = prev.attackPressed || pkt.attackPressed;
    prev.attackReleased = prev.attackReleased || pkt.attackReleased;
    prev.dashPressed = prev.dashPressed || pkt.dashPressed;
    prev.warpPressed = prev.warpPressed || pkt.warpPressed;
    prev.linkPressed = prev.linkPressed || pkt.linkPressed;
    prev.targetSwitchPressed = prev.targetSwitchPressed || pkt.targetSwitchPressed;
    prev.weaponSwitchPressed = prev.weaponSwitchPressed || pkt.weaponSwitchPressed;
  }

  public clearRemoteInput(playerId: number): void {
    this.remoteOwnedSlots.delete(playerId);
    this.remoteInputs.delete(playerId);
  }

  public clearAllRemoteInputs(): void {
    this.remoteOwnedSlots.clear();
    this.remoteInputs.clear();
  }

  public sampleLocalSlot0Input(): InputSnapshot {
    const input = emptyInput();
    const left = this.isHeld('KeyA');
    const right = this.isHeld('KeyD');
    input.moveX = (right ? 1 : 0) - (left ? 1 : 0);
    input.moveY = (this.isHeld('KeyS') ? 1 : 0) - (this.isHeld('KeyW') ? 1 : 0);
    input.jumpHeld = this.isHeld('KeyW');
    input.jumpPressed = this.wasPressed('KeyW');
    input.attackHeld = this.isHeld('KeyF');
    input.attackPressed = this.wasPressed('KeyF');
    input.attackReleased = this.wasReleased('KeyF');
    input.dashPressed = this.wasPressed('KeyG');
    input.warpPressed = this.wasPressed('KeyR');
    input.linkPressed = this.wasPressed('KeyT');
    input.targetSwitchPressed = this.wasPressed('KeyQ');
    input.weaponSwitchPressed = this.wasPressed('KeyE');

    this.mergeGamepad(0, input);
    this.mergeTouchSlot0(input);
    return input;
  }

  private mergeTouchSlot0(input: InputSnapshot): void {
    if (!this.touchState.active) return;
    const t = this.touchState;
    const p = this.touchPrev;
    const now = performance.now();
    const dtSec = this.lastTouchTickMs > 0 ? Math.min(0.1, (now - this.lastTouchTickMs) / 1000) : 1 / 60;
    this.lastTouchTickMs = now;

    if (Math.abs(t.moveX) > 0.05) input.moveX = t.moveX;
    if (Math.abs(t.moveY) > 0.05) input.moveY = t.moveY;
    if (t.jump) input.jumpHeld = true;
    if (t.jump && !p.jump) input.jumpPressed = true;

    if (t.autoCharge) {
      const rawDown = t.attack;
      const rawJustPressed = rawDown && !p.attack;
      const rawJustReleased = !rawDown && p.attack;
      if (rawJustPressed) {
        if (this.touchAutoChargeSec >= 0.52) {
          input.attackHeld = false;
          input.attackReleased = true;
        } else {
          input.attackHeld = false;
          input.attackPressed = true;
        }
        this.touchAutoChargeSec = 0;
      } else if (rawJustReleased) {
        if (this.touchAutoChargeSec >= 0.52) {
          input.attackHeld = false;
          input.attackReleased = true;
          this.touchAutoChargeSec = 0;
        } else {
          input.attackHeld = true;
          this.touchAutoChargeSec = Math.min(2.0, this.touchAutoChargeSec + dtSec);
        }
      } else {
        input.attackHeld = true;
        this.touchAutoChargeSec = Math.min(2.0, this.touchAutoChargeSec + dtSec);
      }
    } else {
      this.touchAutoChargeSec = 0;
      if (t.attack) input.attackHeld = true;
      if (t.attack && !p.attack) input.attackPressed = true;
      if (!t.attack && p.attack) input.attackReleased = true;
    }

    if (t.dash && !p.dash) input.dashPressed = true;
    if (t.warp && !p.warp) input.warpPressed = true;
    if (t.targetSwitch && !p.targetSwitch) input.targetSwitchPressed = true;
    if (t.link && !p.link) input.linkPressed = true;
    if (t.weaponSwitch && !p.weaponSwitch) input.weaponSwitchPressed = true;

    p.jump = t.jump;
    p.attack = t.attack;
    p.dash = t.dash;
    p.warp = t.warp;
    p.targetSwitch = t.targetSwitch;
    p.link = t.link;
    p.weaponSwitch = t.weaponSwitch;
    p.pause = t.pause;
    p.left = t.moveX < -0.5;
    p.right = t.moveX > 0.5;
    p.up = t.moveY < -0.5;
    p.down = t.moveY > 0.5;
    p.confirm = t.attack || t.jump;
    p.cancel = t.dash;
  }

  public pollPlayer(
    playerId: number,
    player: PlayerState,
    allPlayers: PlayerState[],
    dt: number,
  ): InputSnapshot {
    // Online Guest input forwarded to Host
    if (this.remoteOwnedSlots.has(playerId)) {
      const stored = this.remoteInputs.get(playerId);
      if (!stored) return emptyInput();
      const out = { ...stored };
      stored.jumpPressed = false;
      stored.attackPressed = false;
      stored.attackReleased = false;
      stored.dashPressed = false;
      stored.warpPressed = false;
      stored.linkPressed = false;
      stored.targetSwitchPressed = false;
      stored.weaponSwitchPressed = false;
      return out;
    }

    // Debug AI controls 2P-4P when enabled
    if (this.aiEnabled && playerId > 0) {
      return this.pollAi(playerId, player, allPlayers, dt);
    }

    const input = emptyInput();

    // 1P Keyboard (left hand)
    if (playerId === 0) {
      const left = this.isHeld('KeyA');
      const right = this.isHeld('KeyD');
      input.moveX = (right ? 1 : 0) - (left ? 1 : 0);
      input.moveY = (this.isHeld('KeyS') ? 1 : 0) - (this.isHeld('KeyW') ? 1 : 0);
      input.jumpHeld = this.isHeld('KeyW');
      input.jumpPressed = this.wasPressed('KeyW');
      input.attackHeld = this.isHeld('KeyF');
      input.attackPressed = this.wasPressed('KeyF');
      input.attackReleased = this.wasReleased('KeyF');
      input.dashPressed = this.wasPressed('KeyG');
      input.warpPressed = this.wasPressed('KeyR');
      input.linkPressed = this.wasPressed('KeyT');
      input.targetSwitchPressed = this.wasPressed('KeyQ');
      input.weaponSwitchPressed = this.wasPressed('KeyE');
    }

    // 2P Keyboard (right hand / numpad)
    if (playerId === 1) {
      const left = this.isHeld('ArrowLeft');
      const right = this.isHeld('ArrowRight');
      input.moveX = (right ? 1 : 0) - (left ? 1 : 0);
      input.moveY = (this.isHeld('ArrowDown') ? 1 : 0) - (this.isHeld('ArrowUp') ? 1 : 0);
      input.jumpHeld = this.isHeld('ArrowUp');
      input.jumpPressed = this.wasPressed('ArrowUp');
      input.attackHeld = this.isHeld('KeyJ') || this.isHeld('Numpad1');
      input.attackPressed = this.wasPressed('KeyJ') || this.wasPressed('Numpad1');
      input.attackReleased = this.wasReleased('KeyJ') || this.wasReleased('Numpad1');
      input.dashPressed = this.wasPressed('KeyK') || this.wasPressed('Numpad2');
      input.warpPressed = this.wasPressed('KeyU') || this.wasPressed('Numpad3');
      input.linkPressed = this.wasPressed('KeyI') || this.wasPressed('Numpad0');
      input.targetSwitchPressed = this.wasPressed('KeyO') || this.wasPressed('Numpad7');
      input.weaponSwitchPressed = this.wasPressed('KeyL') || this.wasPressed('Numpad8');
    }

    // Gamepad API auto-detect for 1P-4P (including Nintendo Switch Pro Controller)
    this.mergeGamepad(playerId, input);

    // Virtual multi-touch gamepad (controls 1P on touch devices with zero click delay)
    if (playerId === 0) {
      this.mergeTouchSlot0(input);
    }

    return input;
  }

  public endFrame(): void {
    this.keysPressed.clear();
    this.keysReleased.clear();
  }

  private isHeld(code: string): boolean {
    return this.keysHeld.has(code);
  }

  private wasPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  private wasReleased(code: string): boolean {
    return this.keysReleased.has(code);
  }

  private normalizeAxis(raw: number, isProCon: boolean): number {
    const deadzone = 0.22;
    const abs = Math.abs(raw);
    if (abs < deadzone) return 0;
    // Windows DirectInput Switch Pro sticks commonly max out near ~0.75
    const maxRange = isProCon ? 0.76 : 1.0;
    const scaled = Math.min(1, (abs - deadzone) / (maxRange - deadzone));
    return Math.sign(raw) * scaled;
  }

  private decodeGamepad(gp: Gamepad): DecodedPad {
    const proCon = isSwitchProController(gp);
    const pressedButtons: number[] = [];
    for (let i = 0; i < gp.buttons.length; i++) {
      if (gp.buttons[i]?.pressed) pressedButtons.push(i);
    }

    let moveX = this.normalizeAxis(gp.axes[0] ?? 0, proCon);
    let moveY = this.normalizeAxis(gp.axes[1] ?? 0, proCon);

    // Standard D-pad (buttons 12-15)
    if (gp.buttons[14]?.pressed) moveX = -1;
    if (gp.buttons[15]?.pressed) moveX = 1;
    if (gp.buttons[12]?.pressed) moveY = -1;
    if (gp.buttons[13]?.pressed) moveY = 1;

    // Windows DirectInput Switch Pro Controller POV hat (axes[9])
    if (gp.mapping !== 'standard' && gp.axes.length >= 10) {
      const hat = gp.axes[9];
      if (Number.isFinite(hat) && Math.abs(hat) <= 1.15) {
        if (hat <= -0.85) {
          moveY = -1;
        } else if (hat <= -0.57) {
          moveY = -1;
          moveX = 1;
        } else if (hat <= -0.28) {
          moveX = 1;
        } else if (hat <= 0.0) {
          moveY = 1;
          moveX = 1;
        } else if (hat <= 0.28) {
          moveY = 1;
        } else if (hat <= 0.57) {
          moveY = 1;
          moveX = -1;
        } else if (hat <= 0.85) {
          moveX = -1;
        } else {
          moveY = -1;
          moveX = -1;
        }
      }
    }

    // Standard / Switch Pro layout:
    // buttons[0]=B (Jump), [2]=Y (Attack/Charge), [1]=A / [7]=ZR (Dash),
    // [3]=X (Weapon Switch), [5]=R (Warp), [4]=L (Target Switch),
    // [6]=ZL or L+R (Link Burst), [9]=+ (Confirm), [8]=- (Cancel)
    const jump = Boolean(gp.buttons[0]?.pressed);
    const dash = Boolean(gp.buttons[1]?.pressed) || Boolean(gp.buttons[7]?.pressed);
    const attack = Boolean(gp.buttons[2]?.pressed);
    const weaponSwitch = Boolean(gp.buttons[3]?.pressed);
    const lb = Boolean(gp.buttons[4]?.pressed);
    const rb = Boolean(gp.buttons[5]?.pressed);
    const zl = Boolean(gp.buttons[6]?.pressed);
    const link = zl || (lb && rb);
    const warp = rb && !link;
    const targetSwitch = lb && !link;
    const confirm = Boolean(gp.buttons[9]?.pressed) || Boolean(gp.buttons[1]?.pressed);
    const cancel = Boolean(gp.buttons[8]?.pressed) || Boolean(gp.buttons[0]?.pressed);
    const pause = Boolean(gp.buttons[9]?.pressed);
    const any = pressedButtons.length > 0;

    return {
      moveX: Math.max(-1, Math.min(1, moveX)),
      moveY: Math.max(-1, Math.min(1, moveY)),
      jump,
      attack,
      dash,
      warp,
      targetSwitch,
      link,
      weaponSwitch,
      confirm,
      cancel,
      pause,
      any,
      pressedButtons,
    };
  }

  private mergeGamepad(playerId: number, out: InputSnapshot): void {
    const pads = this.getConnectedGamepads();
    const gp = pads[playerId];
    if (!gp) return;

    const dec = this.decodeGamepad(gp);
    if (dec.moveX !== 0) out.moveX = dec.moveX;
    if (dec.moveY !== 0) out.moveY = dec.moveY;

    const prev = this.padPrev[playerId];
    if (dec.any && !prev.any && this.onAnyPadInput) {
      this.onAnyPadInput();
    }

    if (dec.weaponSwitch && !prev.weaponSwitch) out.weaponSwitchPressed = true;
    if (dec.jump) out.jumpHeld = true;
    if (dec.jump && !prev.jump) out.jumpPressed = true;
    if (dec.attack) out.attackHeld = true;
    if (dec.attack && !prev.attack) out.attackPressed = true;
    if (!dec.attack && prev.attack) out.attackReleased = true;
    if (dec.dash && !prev.dash) out.dashPressed = true;

    if (dec.link && !prev.link) {
      out.linkPressed = true;
    } else if (!dec.link) {
      if (dec.warp && !prev.warp) out.warpPressed = true;
      if (dec.targetSwitch && !prev.targetSwitch) out.targetSwitchPressed = true;
    }

    prev.jump = dec.jump;
    prev.attack = dec.attack;
    prev.dash = dec.dash;
    prev.warp = dec.warp;
    prev.link = dec.link;
    prev.targetSwitch = dec.targetSwitch;
    prev.weaponSwitch = dec.weaponSwitch;
    prev.left = dec.moveX < -0.5;
    prev.right = dec.moveX > 0.5;
    prev.up = dec.moveY < -0.5;
    prev.down = dec.moveY > 0.5;
    prev.confirm = dec.confirm;
    prev.cancel = dec.cancel;
    prev.pause = dec.pause;
    prev.any = dec.any;
  }

  private pollAi(
    playerId: number,
    player: PlayerState,
    allPlayers: PlayerState[],
    dt: number,
  ): InputSnapshot {
    const input = emptyInput();
    this.aiTimers[playerId] += dt;
    const t = this.aiTimers[playerId];

    // Spread mode sends AI players to distinct regions to test 2-split / 4-split
    if (this.spreadMode) {
      const targets = [240, 1280, 2240, 3140];
      const targetX = targets[playerId] ?? 1200 + playerId * 600;
      const dx = targetX - player.x;
      if (Math.abs(dx) > 60) {
        input.moveX = dx > 0 ? 1 : -1;
      } else {
        if (Math.floor(t * 0.6) % 2 === 0) input.moveX = 0.45;
        else input.moveX = -0.45;
      }
      if (player.grounded && Math.sin(t * 2.1 + playerId * 1.7) > 0.88) {
        input.jumpPressed = true;
        input.jumpHeld = true;
      }
      return input;
    }

    // Normal AI explore mode: fan out from 1P gently and hop around
    const p1 = allPlayers[0];
    if (p1) {
      const offset = playerId * 210;
      const desiredX = p1.x + offset;
      const dx = desiredX - player.x;
      if (Math.abs(dx) > 55) {
        input.moveX = dx > 0 ? 0.9 : -0.9;
        this.aiDir[playerId] = dx > 0 ? 1 : -1;
      } else {
        input.moveX = 0.35 * Math.sin(t * 1.3 + playerId);
      }
    } else {
      input.moveX = this.aiDir[playerId] * 0.7;
    }

    if (player.grounded && Math.sin(t * 1.9 + playerId * 2.3) > 0.9) {
      input.jumpPressed = true;
      input.jumpHeld = true;
    } else if (!player.grounded && player.vy > 0 && player.jumpsRemaining > 0 && Math.sin(t * 3.1 + playerId) > 0.94) {
      input.jumpPressed = true;
      input.jumpHeld = true;
    }

    if (Math.sin(t * 0.9 + playerId * 1.5) > 0.985) {
      input.dashPressed = true;
    }

    return input;
  }
}

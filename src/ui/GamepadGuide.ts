import { GamepadInfo } from '../game/InputManager';

const BUTTON_LABELS: Record<number, string> = {
  0: 'B',
  1: 'A',
  2: 'Y',
  3: 'X',
  4: 'L',
  5: 'R',
  6: 'ZL',
  7: 'ZR',
  8: '-',
  9: '+',
  10: 'LS',
  11: 'RS',
  12: '↑',
  13: '↓',
  14: '←',
  15: '→',
  16: 'HOME',
  17: 'CAP',
};

export class GamepadGuide {
  private overlay: HTMLDivElement;
  private listEl: HTMLDivElement;
  private rafId: number | null = null;
  private opened = false;
  private getInfos: () => GamepadInfo[];
  private onClose?: () => void;

  constructor(getInfos: () => GamepadInfo[], onClose?: () => void) {
    this.getInfos = getInfos;
    this.onClose = onClose;

    this.overlay = document.createElement('div');
    this.overlay.className = 'pad-modal-backdrop';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `
      <div class="pad-modal" role="dialog" aria-modal="true" aria-label="Switch Pro Controller Guide">
        <header class="pad-modal-header">
          <div>
            <h2>CONTROLLER &amp; SWITCH PRO CON</h2>
            <p class="pad-modal-sub">USB / Bluetooth 自動認識・最大4人対応（DirectInput 十字ボタン &amp; スティック補正済み）</p>
          </div>
          <button type="button" class="pad-close-btn" aria-label="Close">閉じる</button>
        </header>

        <section class="pad-section">
          <h3>接続中のコントローラー（リアルタイム入力テスト）</h3>
          <div class="pad-list"></div>
        </section>

        <section class="pad-section">
          <h3>Nintendo Switch Proコントローラー 操作一覧</h3>
          <div class="pad-map-grid">
            <div class="pad-map-item"><kbd>Lスティック / 十字</kbd><span>移動・キャラ選択</span></div>
            <div class="pad-map-item"><kbd>B</kbd><span>ジャンプ / 2段ジャンプ</span></div>
            <div class="pad-map-item"><kbd>Y</kbd><span>攻撃 / 長押しで溜め撃ち</span></div>
            <div class="pad-map-item"><kbd>A / ZR</kbd><span>ダッシュ（溜めながら可）</span></div>
            <div class="pad-map-item"><kbd>X</kbd><span>武器切替（BASE ⇔ TITAN）</span></div>
            <div class="pad-map-item"><kbd>R</kbd><span>ワープ（味方へ合流）</span></div>
            <div class="pad-map-item"><kbd>L</kbd><span>ワープ先ターゲット切替</span></div>
            <div class="pad-map-item"><kbd>ZL / L+R</kbd><span>連携必殺技（LINK BURST）</span></div>
            <div class="pad-map-item"><kbd>+</kbd><span>決定 / ミッション開始</span></div>
            <div class="pad-map-item"><kbd>-</kbd><span>ステージリスタート（クリア時）</span></div>
          </div>
        </section>

        <footer class="pad-tip">
          <strong>接続のコツ:</strong> WindowsでプロコンをUSBまたはBluetooth接続した後、この画面を開いた状態で<strong>任意のボタンを1回押す</strong>とブラウザに認識されます。認識されない場合や誤動作する場合は、<strong>Steamのデスクトップコントローラー設定</strong>が競合していないか確認してください。
        </footer>
      </div>
    `;

    this.listEl = this.overlay.querySelector('.pad-list') as HTMLDivElement;
    const closeBtn = this.overlay.querySelector('.pad-close-btn') as HTMLButtonElement;

    closeBtn.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
    this.overlay.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') this.close();
    });

    document.body.appendChild(this.overlay);
  }

  public isOpen(): boolean {
    return this.opened;
  }

  public toggle(): void {
    if (this.opened) this.close();
    else this.open();
  }

  public open(): void {
    if (this.opened) return;
    this.opened = true;
    this.overlay.hidden = false;
    this.tick();
  }

  public close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.overlay.hidden = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.onClose?.();
  }

  private tick = (): void => {
    if (!this.opened) return;
    this.renderList(this.getInfos());
    this.rafId = requestAnimationFrame(this.tick);
  };

  private renderList(infos: GamepadInfo[]): void {
    if (infos.length === 0) {
      this.listEl.innerHTML =
        '<div class="pad-empty">未接続です。プロコンをPCにつないで任意のボタンを押してください。</div>';
      return;
    }

    this.listEl.innerHTML = infos
      .map((info) => {
        const badge = info.isSwitchPro ? 'SWITCH PRO' : 'GAMEPAD';
        const btnChips =
          info.pressedButtons.length > 0
            ? info.pressedButtons
                .map((b) => `<span class="pad-btn-on">${BUTTON_LABELS[b] ?? `B${b}`}</span>`)
                .join('')
            : '<span class="pad-btn-idle">ボタン待機中</span>';
        const stickX = Math.round(info.moveX * 100);
        const stickY = Math.round(info.moveY * 100);
        return `
          <div class="pad-card ${info.isSwitchPro ? 'is-pro' : ''}">
            <div class="pad-card-top">
              <span class="pad-slot">${info.slot + 1}P</span>
              <strong class="pad-name">${info.shortName}</strong>
              <span class="pad-badge">${badge}</span>
              <span class="pad-meta">${info.mapping} (idx ${info.index})</span>
            </div>
            <div class="pad-card-live">
              <span class="pad-stick">Stick: X ${stickX}% / Y ${stickY}%</span>
              <span class="pad-btns">${btnChips}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }
}

import { CoopClient, OnlineStatus } from '../net/CoopClient';

export class OnlineModal {
  private overlay: HTMLDivElement;
  private bodyEl: HTMLDivElement;
  private opened = false;
  private coop: CoopClient;
  private onClose?: () => void;
  private unsub: (() => void) | null = null;
  private copiedToastTimer: number | null = null;
  private copied = false;

  constructor(coop: CoopClient, onClose?: () => void) {
    this.coop = coop;
    this.onClose = onClose;

    this.overlay = document.createElement('div');
    this.overlay.className = 'pad-modal-backdrop';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `
      <div class="online-modal" role="dialog" aria-modal="true" aria-label="Online Co-Op">
        <header class="pad-modal-header">
          <div>
            <h2>ONLINE 4P CO-OP</h2>
            <p class="pad-modal-sub">Cloudflare Workers + Durable Objects（無料枠対応・PC / スマホ クロスプレイ）</p>
          </div>
          <button type="button" class="pad-close-btn" aria-label="Close">閉じる</button>
        </header>
        <div class="online-body"></div>
      </div>
    `;

    this.bodyEl = this.overlay.querySelector('.online-body') as HTMLDivElement;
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
    this.unsub = this.coop.addStatusListener((st) => this.render(st));
  }

  public isOpen(): boolean {
    return this.opened;
  }

  public toggle(): void {
    if (this.opened) this.close();
    else this.open();
  }

  public open(): void {
    this.opened = true;
    this.overlay.hidden = false;
    this.render(this.coop.getStatus());
  }

  public openAndJoin(roomCode: string): void {
    this.open();
    this.coop.joinRoom(roomCode);
  }

  public close(): void {
    this.opened = false;
    this.overlay.hidden = true;
    this.onClose?.();
  }

  public dispose(): void {
    this.unsub?.();
    this.overlay.remove();
  }

  private render(st: OnlineStatus): void {
    if (!st.connected && !st.connecting) {
      this.bodyEl.innerHTML = `
        <div class="online-offline-grid">
          <div class="online-card">
            <h3>新規ルームを作成</h3>
            <p>あなたが <strong>1P (HOST)</strong> になります。発行されたURLや4文字コードを友達に送るだけ！</p>
            <button type="button" class="online-btn online-btn-primary" data-action="create">部屋を作る (HOST / 1P)</button>
          </div>
          <div class="online-card">
            <h3>友達の部屋に入る</h3>
            <p>教えてもらった4文字の部屋コードを入力してください。</p>
            <div class="online-join-row">
              <input type="text" class="online-code-input" maxlength="8" placeholder="例: K7M4" autocomplete="off" spellcheck="false" />
              <button type="button" class="online-btn" data-action="join">参加 (JOIN)</button>
            </div>
          </div>
        </div>
        ${st.error ? `<div class="online-error">${this.escape(st.error)}</div>` : ''}
        <div class="online-note">
          <strong>特徴:</strong> オンライン中は全員が<strong>フル画面（画面分割なし）</strong>で自分のキャラクターを追従します。PCキーボード・Switchプロコン・横持ちスマホで同時に最大4人協力プレイが可能です。
        </div>
      `;

      const createBtn = this.bodyEl.querySelector('[data-action="create"]') as HTMLButtonElement | null;
      const joinBtn = this.bodyEl.querySelector('[data-action="join"]') as HTMLButtonElement | null;
      const input = this.bodyEl.querySelector('.online-code-input') as HTMLInputElement | null;

      createBtn?.addEventListener('click', () => {
        this.coop.createRoom();
      });

      const doJoin = (): void => {
        const val = input?.value ?? '';
        this.coop.joinRoom(val);
      };

      joinBtn?.addEventListener('click', doJoin);
      input?.addEventListener('input', () => {
        input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      });
      input?.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Enter') doJoin();
      });
      return;
    }

    if (st.connecting && !st.connected) {
      this.bodyEl.innerHTML = `
        <div class="online-connecting">
          <div class="online-spinner"></div>
          <div>部屋 <strong>${this.escape(st.roomCode ?? '')}</strong> に接続中...</div>
          <button type="button" class="online-btn online-btn-danger" data-action="leave">キャンセル</button>
        </div>
      `;
      this.bodyEl.querySelector('[data-action="leave"]')?.addEventListener('click', () => {
        this.coop.leaveRoom();
      });
      return;
    }

    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(st.roomCode ?? '')}`;
    const roleLabel = st.role === 'host' ? 'HOST (1P)' : `GUEST (${st.slot + 1}P)`;
    const slotCards = [0, 1, 2, 3]
      .map((s) => {
        const joined = st.slots.includes(s);
        const isMe = s === st.slot;
        const badge = s === 0 ? 'HOST' : 'GUEST';
        return `
          <div class="online-slot ${joined ? 'is-joined' : ''} ${isMe ? 'is-me' : ''}">
            <div class="online-slot-num">${s + 1}P</div>
            <div class="online-slot-role">${joined ? `${badge}${isMe ? ' · YOU' : ''}` : '待機中...'}</div>
          </div>
        `;
      })
      .join('');

    this.bodyEl.innerHTML = `
      <div class="online-room-head">
        <div>
          <div class="online-room-label">ROOM CODE</div>
          <div class="online-room-code">${this.escape(st.roomCode ?? '')}</div>
        </div>
        <div class="online-room-meta">
          <span class="online-badge ${st.role === 'host' ? 'is-host' : ''}">${roleLabel}</span>
          <span class="online-ping">RTT: ${st.pingMs > 0 ? `${st.pingMs} ms` : '...'}</span>
        </div>
      </div>

      <div class="online-share-row">
        <input type="text" class="online-share-url" readonly value="${this.escape(shareUrl)}" />
        <button type="button" class="online-btn online-btn-primary" data-action="copy">
          ${this.copied ? '✓ コピー完了' : '招待URLをコピー'}
        </button>
      </div>

      <div class="online-roster-grid">${slotCards}</div>

      <div class="online-footer">
        <span class="online-footer-hint">
          ${st.role === 'host' ? 'ホストがステージ選択・開始を操作できます。' : 'キャラ選択（A/D/←/→・↑/↓で色変更）や操作が可能です。'}
        </span>
        <button type="button" class="online-btn online-btn-danger" data-action="leave">退出（オフラインへ）</button>
      </div>
    `;

    this.bodyEl.querySelector('[data-action="copy"]')?.addEventListener('click', () => {
      void this.copyShareUrl(shareUrl);
    });
    this.bodyEl.querySelector('[data-action="leave"]')?.addEventListener('click', () => {
      this.coop.leaveRoom();
    });
  }

  private async copyShareUrl(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      ta.remove();
    }
    this.copied = true;
    this.render(this.coop.getStatus());
    if (this.copiedToastTimer !== null) window.clearTimeout(this.copiedToastTimer);
    this.copiedToastTimer = window.setTimeout(() => {
      this.copied = false;
      this.render(this.coop.getStatus());
    }, 1800);
  }

  private escape(s: string): string {
    return s.replace(/[&<>"']/g, (c) => {
      switch (c) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        case "'": return '&#39;';
        default: return c;
      }
    });
  }
}

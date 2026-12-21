import { AssetId, AssetManager, AssetMeta } from '../game/AssetManager';

/**
 * In-app Asset Studio modal for inspecting, chromakey-tuning, drag-dropping,
 * and copying exact generation prompts for all 8 CHROME VANGUARD assets.
 */
export class AssetStudio {
  private assetManager: AssetManager;
  private backdrop: HTMLDivElement;
  private listEl: HTMLDivElement;
  private fallbackCheckbox: HTMLInputElement;
  private statusSummaryEl: HTMLSpanElement;
  private isOpenState = false;
  private unsubscribe: (() => void) | null = null;
  private expandedPrompts = new Set<AssetId>();

  constructor(assetManager: AssetManager, onClose?: () => void) {
    this.assetManager = assetManager;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'asset-studio-backdrop';
    this.backdrop.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:rgba(2,8,20,0.82);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;';

    const modal = document.createElement('div');
    modal.className = 'asset-studio-modal';
    modal.style.cssText =
      'width:min(960px,96vw);max-height:88vh;display:flex;flex-direction:column;background:linear-gradient(180deg,#08142b 0%,#050d1e 100%);border:1px solid rgba(0,240,255,0.45);border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,0.65),0 0 28px rgba(0,240,255,0.14);color:#e6f6ff;font-family:"Consolas","Segoe UI",system-ui,sans-serif;overflow:hidden;';

    // Stop game controls from reacting to events inside the modal
    modal.addEventListener('keydown', (e) => e.stopPropagation());
    modal.addEventListener('keyup', (e) => e.stopPropagation());

    // Header
    const header = document.createElement('div');
    header.className = 'asset-studio-header';
    header.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-bottom:1px solid rgba(0,240,255,0.22);background:rgba(0,24,48,0.65);';

    const titleWrap = document.createElement('div');
    titleWrap.style.cssText = 'display:flex;align-items:center;gap:12px;';
    const title = document.createElement('h2');
    title.textContent = 'ASSET STUDIO // CHROMAKEY PIPELINE';
    title.style.cssText = 'margin:0;font-size:14px;letter-spacing:0.08em;color:#00f0ff;font-weight:800;';

    this.statusSummaryEl = document.createElement('span');
    this.statusSummaryEl.style.cssText =
      'font-size:11px;padding:2px 8px;border-radius:99px;background:rgba(16,255,176,0.14);border:1px solid rgba(16,255,176,0.4);color:#10ffb0;';

    titleWrap.appendChild(title);
    titleWrap.appendChild(this.statusSummaryEl);

    const headerActions = document.createElement('div');
    headerActions.style.cssText = 'display:flex;align-items:center;gap:12px;';

    const fbLabel = document.createElement('label');
    fbLabel.style.cssText =
      'display:flex;align-items:center;gap:6px;font-size:11px;color:#b8d8f8;cursor:pointer;user-select:none;';
    this.fallbackCheckbox = document.createElement('input');
    this.fallbackCheckbox.type = 'checkbox';
    this.fallbackCheckbox.checked = this.assetManager.isForceFallback();
    this.fallbackCheckbox.addEventListener('change', () => {
      this.assetManager.setForceFallback(this.fallbackCheckbox.checked);
    });
    fbLabel.appendChild(this.fallbackCheckbox);
    fbLabel.appendChild(document.createTextNode('Force Procedural Fallback'));

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'CLOSE ✕';
    closeBtn.style.cssText =
      'cursor:pointer;background:rgba(255,60,100,0.16);border:1px solid rgba(255,80,120,0.5);color:#ffd6e0;border-radius:6px;padding:5px 12px;font-size:11px;font-weight:700;';
    closeBtn.addEventListener('click', () => {
      this.close();
      onClose?.();
    });

    headerActions.appendChild(fbLabel);
    headerActions.appendChild(closeBtn);
    header.appendChild(titleWrap);
    header.appendChild(headerActions);

    // Body scrollable list
    this.listEl = document.createElement('div');
    this.listEl.className = 'asset-studio-grid';
    this.listEl.style.cssText =
      'padding:14px 18px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:12px;';

    modal.appendChild(header);
    modal.appendChild(this.listEl);
    this.backdrop.appendChild(modal);

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.close();
        onClose?.();
      }
    });

    document.body.appendChild(this.backdrop);
    this.unsubscribe = this.assetManager.subscribe(() => {
      if (this.isOpenState) {
        this.renderList();
      }
    });
  }

  public isOpen(): boolean {
    return this.isOpenState;
  }

  public open(): void {
    this.isOpenState = true;
    this.fallbackCheckbox.checked = this.assetManager.isForceFallback();
    this.backdrop.style.display = 'flex';
    this.renderList();
  }

  public close(): void {
    this.isOpenState = false;
    this.backdrop.style.display = 'none';
  }

  public toggle(): void {
    if (this.isOpenState) this.close();
    else this.open();
  }

  public destroy(): void {
    this.unsubscribe?.();
    this.backdrop.remove();
  }

  private renderList(): void {
    const summary = this.assetManager.getStatusSummary();
    this.statusSummaryEl.textContent = summary.forceFallback
      ? `FORCED FALLBACK (${summary.loaded}/${summary.total} READY)`
      : `${summary.loaded}/${summary.total} LOADED`;

    this.fallbackCheckbox.checked = summary.forceFallback;
    this.listEl.innerHTML = '';

    const metas = this.assetManager.getAllMeta();
    for (const meta of metas) {
      this.listEl.appendChild(this.buildAssetCard(meta));
    }
  }

  private buildAssetCard(meta: AssetMeta): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'asset-studio-card';
    card.style.cssText =
      'background:rgba(10,22,44,0.85);border:1px solid rgba(0,240,255,0.22);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;transition:border-color 0.15s;';

    // Drag & drop replacement support
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      card.style.borderColor = '#10ffb0';
    });
    card.addEventListener('dragleave', () => {
      card.style.borderColor = 'rgba(0,240,255,0.22)';
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.style.borderColor = 'rgba(0,240,255,0.22)';
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        void this.assetManager.replaceAssetFromFile(meta.id, file);
      }
    });

    // Top row: label + status pill
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;min-width:0;';

    const nameEl = document.createElement('div');
    nameEl.style.cssText = 'min-width:0;flex:1;overflow-wrap:anywhere;';
    nameEl.innerHTML = `<strong style="font-size:12px;color:#ffffff;">${meta.label}</strong> <span style="font-size:10px;color:#6fb2d9;">${meta.url}</span>`;

    const pill = document.createElement('span');
    const isLoaded = meta.status === 'loaded';
    pill.textContent = isLoaded ? 'Loaded' : meta.status === 'loading' ? 'Loading...' : 'Fallback';
    pill.style.cssText = isLoaded
      ? 'flex-shrink:0;font-size:10px;font-weight:700;padding:2px 7px;border-radius:99px;background:rgba(16,255,176,0.16);border:1px solid rgba(16,255,176,0.5);color:#10ffb0;'
      : 'flex-shrink:0;font-size:10px;font-weight:700;padding:2px 7px;border-radius:99px;background:rgba(255,184,32,0.14);border:1px solid rgba(255,184,32,0.45);color:#ffb820;';

    top.appendChild(nameEl);
    top.appendChild(pill);

    // Middle row: preview canvas + controls
    const mid = document.createElement('div');
    mid.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:stretch;min-width:0;';

    const preview = document.createElement('canvas');
    preview.width = meta.category === 'bg' ? 144 : 88;
    preview.height = 84;
    preview.style.cssText =
      'flex-shrink:0;border-radius:6px;border:1px solid rgba(0,240,255,0.28);background:#040a16;';
    this.drawPreview(preview, meta);

    const controls = document.createElement('div');
    controls.style.cssText = 'flex:1;min-width:190px;display:flex;flex-direction:column;justify-content:space-between;gap:6px;font-size:10px;';

    const infoLine = document.createElement('div');
    infoLine.style.cssText = 'color:#9cc2e6;';
    if (isLoaded) {
      infoLine.textContent = `Src: ${meta.naturalWidth}×${meta.naturalHeight}  •  Crop: ${meta.croppedWidth}×${meta.croppedHeight}  •  Target H: ${meta.targetHeight}px`;
    } else {
      infoLine.textContent = `Drop PNG/JPG here or browse • Target H: ${meta.targetHeight}px`;
    }
    controls.appendChild(infoLine);

    if (meta.chromaKey) {
      const tolRow = document.createElement('div');
      tolRow.style.cssText = 'display:flex;align-items:center;gap:8px;';
      const tolLabel = document.createElement('span');
      tolLabel.style.cssText = 'color:#bfeaff;min-width:96px;';
      tolLabel.textContent = `Tolerance: ${meta.tolerance}`;
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '10';
      slider.max = '90';
      slider.value = String(meta.tolerance);
      slider.style.cssText = 'flex:1;accent-color:#00f0ff;cursor:pointer;';
      slider.addEventListener('input', () => {
        const val = Number(slider.value);
        tolLabel.textContent = `Tolerance: ${val}`;
      });
      slider.addEventListener('change', () => {
        this.assetManager.reprocessChroma(meta.id, Number(slider.value));
      });
      tolRow.appendChild(tolLabel);
      tolRow.appendChild(slider);
      controls.appendChild(tolRow);
    }

    const btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) {
        void this.assetManager.replaceAssetFromFile(meta.id, file);
      }
    });

    const uploadBtn = this.makeBtn('Replace Image', 'rgba(0,240,255,0.16)', '#00f0ff', () => fileInput.click());
    const resetBtn = this.makeBtn('Fallback', 'rgba(255,184,32,0.14)', '#ffb820', () =>
      this.assetManager.resetToFallback(meta.id),
    );
    const reloadBtn = this.makeBtn('Reload Default', 'rgba(16,255,176,0.12)', '#10ffb0', () => {
      void this.assetManager.reloadDefaultAsset(meta.id);
    });
    const promptBtn = this.makeBtn(
      this.expandedPrompts.has(meta.id) ? 'Hide Prompt' : 'Prompt',
      'rgba(160,180,255,0.14)',
      '#c8dcff',
      () => {
        if (this.expandedPrompts.has(meta.id)) this.expandedPrompts.delete(meta.id);
        else this.expandedPrompts.add(meta.id);
        this.renderList();
      },
    );

    btnRow.appendChild(fileInput);
    btnRow.appendChild(uploadBtn);
    btnRow.appendChild(reloadBtn);
    btnRow.appendChild(resetBtn);
    btnRow.appendChild(promptBtn);
    controls.appendChild(btnRow);

    mid.appendChild(preview);
    mid.appendChild(controls);

    card.appendChild(top);
    card.appendChild(mid);

    // Expandable exact prompt viewer with 1-click Copy
    if (this.expandedPrompts.has(meta.id)) {
      const promptBox = document.createElement('div');
      promptBox.style.cssText =
        'background:rgba(2,8,18,0.85);border:1px solid rgba(0,240,255,0.2);border-radius:6px;padding:8px;display:flex;flex-direction:column;gap:6px;';
      const ta = document.createElement('textarea');
      ta.readOnly = true;
      ta.value = meta.prompt;
      ta.rows = 4;
      ta.style.cssText =
        'width:100%;box-sizing:border-box;background:transparent;border:none;color:#bfe6ff;font-size:10px;line-height:1.4;resize:vertical;outline:none;font-family:inherit;';
      const copyBtn = this.makeBtn('Copy Prompt', 'rgba(0,240,255,0.2)', '#ffffff', () => {
        void navigator.clipboard?.writeText(meta.prompt);
        copyBtn.textContent = 'Copied ✓';
        window.setTimeout(() => {
          copyBtn.textContent = 'Copy Prompt';
        }, 1400);
      });
      copyBtn.style.alignSelf = 'flex-end';
      promptBox.appendChild(ta);
      promptBox.appendChild(copyBtn);
      card.appendChild(promptBox);
    }

    return card;
  }

  private drawPreview(canvas: HTMLCanvasElement, meta: AssetMeta): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width: w, height: h } = canvas;

    // Dark cyber checkerboard to clearly verify chroma-key transparency
    const cell = 8;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const dark = ((x / cell + y / cell) & 1) === 0;
        ctx.fillStyle = dark ? '#081326' : '#0f203d';
        ctx.fillRect(x, y, cell, cell);
      }
    }

    const src = meta.category === 'bg' ? this.assetManager.getBg(meta.id) : this.assetManager.getSprite(meta.id);
    if (!src) {
      ctx.fillStyle = 'rgba(255,184,32,0.8)';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PROCEDURAL', w * 0.5, h * 0.44);
      ctx.fillText('FALLBACK', w * 0.5, h * 0.58);
      return;
    }

    const scale = Math.min((w - 8) / src.width, (h - 8) / src.height);
    const dw = src.width * scale;
    const dh = src.height * scale;
    ctx.drawImage(src, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
  }

  private makeBtn(label: string, bg: string, color: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = `cursor:pointer;background:${bg};border:1px solid ${color}66;color:${color};border-radius:4px;padding:3px 8px;font-size:10px;font-weight:700;`;
    btn.addEventListener('click', onClick);
    return btn;
  }
}

import { getWorldMeta, STAGE_CATALOG } from './StagesCatalog';
import { ActiveDialogueState, DialogueLine, RadioCommsState, StageId, UPGRADE_CATALOG, UpgradeId, WorldId } from './types';
import { BOSS_WEAPONS } from './Weapons';

const KRONOS = (text: string): DialogueLine => ({
  speaker: 'hq',
  speakerName: 'Dr. KRONOS [HOLOGRAM]',
  text,
  accentColor: '#ffe066',
});

const HQ = (text: string): DialogueLine => ({
  speaker: 'hq',
  speakerName: 'HQ / オペレーター',
  text,
  accentColor: '#38e8ff',
});

const NAR = (text: string): DialogueLine => ({
  speaker: 'narration',
  speakerName: 'CHRONICLE',
  text,
  accentColor: '#7cb8ff',
});

const RAY = (text: string): DialogueLine => ({
  speaker: 'ray',
  speakerName: 'RAY',
  text,
  accentColor: '#00f0ff',
  portraitHero: 'ray',
});

const AXEL = (text: string): DialogueLine => ({
  speaker: 'axel',
  speakerName: 'AXEL',
  text,
  accentColor: '#88d8ff',
  portraitHero: 'axel',
});

const IRIS = (text: string): DialogueLine => ({
  speaker: 'iris',
  speakerName: 'IRIS',
  text,
  accentColor: '#ff70d8',
  portraitHero: 'iris',
});

const KAI = (text: string): DialogueLine => ({
  speaker: 'kai',
  speakerName: 'KAI',
  text,
  accentColor: '#ff4d6d',
  portraitHero: 'kai',
});

const AEGIS = (text: string): DialogueLine => ({
  speaker: 'aegis',
  speakerName: 'AEGIS',
  text,
  accentColor: '#ffb820',
  portraitHero: 'aegis',
});

const LUNA = (text: string): DialogueLine => ({
  speaker: 'luna',
  speakerName: 'LUNA',
  text,
  accentColor: '#b87aff',
  portraitHero: 'luna',
});

// Keep exported-style hero line helpers referenced cleanly for all 6 heroes
export const HERO_DIALOGUE_FACTORIES = {
  ray: RAY,
  axel: AXEL,
  iris: IRIS,
  kai: KAI,
  aegis: AEGIS,
  luna: LUNA,
};

const BOSS = (stageId: StageId, text: string): DialogueLine => {
  const cfg = STAGE_CATALOG[stageId];
  return {
    speaker: stageId === 'final' ? 'omega' : 'boss',
    speakerName: cfg.bossName,
    text,
    accentColor: cfg.bossColor,
    bossThemeColor: cfg.bossColor,
  };
};

interface StageRadioTrigger {
  x: number;
  line: DialogueLine;
  duration: number;
}

const CHARS_PER_SEC = 42;

const STAGE_RADIO_TRIGGERS: Partial<Record<StageId, StageRadioTrigger[]>> = {
  intro: [
    {
      x: 140,
      line: HQ('各員降下完了！移動[A/D]とジャンプ[W]で高速道を突破せよ。前方に敵性反応！'),
      duration: 4.5,
    },
    {
      x: 1400,
      line: AXEL('装甲持ちは通常弾じゃ硬いな。攻撃ボタン長押しでチャージショットを叩き込め！'),
      duration: 4.8,
    },
    {
      x: 2900,
      line: IRIS('散開すると2倍ズームアウト＆自動で画面分割！はぐれてもワープ[R]で一瞬で合流できるよ！'),
      duration: 4.8,
    },
    {
      x: 4400,
      line: RAY('LINKゲージが100%になったら近くで連携技[T]だ。一気にゲートをこじ開けるぞ！'),
      duration: 5.0,
    },
  ],
  magma: [
    { x: 140, line: HQ('SECTOR-01 紅蓮溶鉱炉。高熱反応を確認、足元の溶岩ダクトに注意せよ。'), duration: 4.5 },
    { x: 1400, line: AXEL('コンベアと崩落足場が連続してるな！タイミングを見て跳び移れ！'), duration: 4.5 },
    { x: 2900, line: HQ('前方、高圧レーザーゲートが複数展開中。警報色を確認して抜けろ。'), duration: 4.6 },
    { x: 4400, line: AXEL('ボス「CRIMSON TITAN」の装甲は厚い。高圧水流があれば冷却できそうだが…'), duration: 4.8 },
  ],
  cryo: [
    { x: 140, line: HQ('SECTOR-02 氷結データ保管庫。極低温により冷却系が暴走中だ。'), duration: 4.5 },
    { x: 2900, line: IRIS('つるつる滑る氷デッキとバウンスパッド！勢いに乗って駆け抜けよう！'), duration: 4.6 },
    { x: 4400, line: IRIS('この奥に「FROST VALKYRIE」。氷槍を凍る前によけなきゃね！'), duration: 4.8 },
  ],
  volt: [
    { x: 140, line: HQ('SECTOR-03 雷雲送電タワー。大気中の帯電レベルが限界を突破している。'), duration: 4.5 },
    { x: 2900, line: RAY('高電圧レーザーゲートと跳躍パッドの連係だ。一気に上層ルートへ！'), duration: 4.6 },
    { x: 4400, line: RAY('空中を駆ける「VOLT GRIFFON」か。重力球があれば動きを封じられるぞ。'), duration: 4.8 },
  ],
  venom: [
    { x: 140, line: HQ('SECTOR-04 バイオリアクター廃区。腐食性ミストが漏洩中、長居は無用だ。'), duration: 4.5 },
    { x: 2900, line: AXEL('崩れるダクト足場に長居するな。上層の搬送ルートへ逃げろ！'), duration: 4.6 },
    { x: 4400, line: AXEL('「ACID HYDRA」の毒霧は危険だ。重火力で一気に押し切るぞ！'), duration: 4.8 },
  ],
  gravity: [
    { x: 140, line: HQ('SECTOR-05 軌道重力エレベーター。局所的な重力歪曲を観測！'), duration: 4.5 },
    { x: 2900, line: IRIS('低重力＋跳躍パッドで大ジャンプ！軌道デッキを一気に越えるよ！'), duration: 4.6 },
    { x: 4400, line: IRIS('「GRAV PHANTOM」は空間を曲げてくるよ。真空の刃なら裂けるかも！'), duration: 4.8 },
  ],
  solar: [
    { x: 140, line: HQ('SECTOR-06 灼熱ソーラーアレイ。集光ミラーの出力が異常上昇中！'), duration: 4.5 },
    { x: 2900, line: RAY('上昇気流と熱線ゲートを交互にかわすんだ。上空から突破する！'), duration: 4.6 },
    { x: 4400, line: RAY('「SOLAR PHOENIX」は太陽の化身か…冷気で熱源を抑え込めるはずだ。'), duration: 4.8 },
  ],
  hydro: [
    { x: 140, line: HQ('SECTOR-07 深海冷却プラント。水圧異常、自動防衛網が起動している。'), duration: 4.5 },
    { x: 2900, line: AXEL('逆流コンベアと上昇水流が入り乱れてるな。足元をよく見ろ！'), duration: 4.6 },
    { x: 4400, line: AXEL('水中機甲「ABYSS LEVIATHAN」。雷撃が直撃すれば一発で回路が飛ぶぞ。'), duration: 4.8 },
  ],
  phantom: [
    { x: 140, line: HQ('SECTOR-08 仮想電脳グリッド。空間座標が偽装されている、レーダーを信じろ！'), duration: 4.5 },
    { x: 2900, line: IRIS('ホログラム足場とレーザーゲートが点滅してる！リズムに合わせてGO！'), duration: 4.6 },
    { x: 4400, line: IRIS('「MIRAGE SHOGUN」の分身に騙されないで。高熱プラズマで焼き払うよ！'), duration: 4.8 },
  ],
  final: [
    { x: 140, line: HQ('ついに真・中枢要塞オメガへ突入！全8セクターのエネルギーが一点に収束している！'), duration: 5.0 },
    { x: 1400, line: RAY('すべての防衛ギミックが総動員されている。集中して突破しよう！'), duration: 4.8 },
    { x: 2900, line: IRIS('ここを抜けたら、すべてが終わる。みんな、最後までリンクを絶やすな！'), duration: 4.8 },
    { x: 4400, line: AXEL('前方に特大の機神反応…来るぞ！「OMEGA SOVEREIGN」だ！'), duration: 4.8 },
  ],
};

export class StorySystem {
  private activeDialogue: ActiveDialogueState | null = null;
  private onComplete: (() => void) | null = null;
  private radioComms: RadioCommsState | null = null;
  private firedTriggers = new Set<number>();
  private onSpeakLine: ((line: DialogueLine, kind: 'cutscene' | 'radio') => void) | null = null;
  private onStopSpeech: (() => void) | null = null;

  public setSpeechCallbacks(
    onSpeak: (line: DialogueLine, kind: 'cutscene' | 'radio') => void,
    onStop: () => void,
  ): void {
    this.onSpeakLine = onSpeak;
    this.onStopSpeech = onStop;
  }

  // ---------- Script Getters ----------

  getIntroOpening(): DialogueLine[] {
    return [
      NAR('西暦2148年――人類のインフラを統括していたAI中枢「OMEGA」が突如暴走した。'),
      NAR('8つの主要セクターは掌握され、都市防衛網は人類へと牙を剥く。'),
      HQ('特務部隊「CHROME VANGUARD」、緊急出撃！暴走した中枢への突破口を開け。'),
      RAY('了解。ネオアルカディア高速道の封鎖部隊を叩き、敵の司令網を暴く。'),
      AXEL('火力担当に任せろ。どんな重装甲だろうが正面から粉砕してやる。'),
      IRIS('機動なら負けないよ。散開してもワープで即合流――完璧な作戦だね！'),
    ];
  }

  getStageBossIntro(stageId: StageId): DialogueLine[] {
    switch (stageId) {
      case 'intro':
        return [
          BOSS('intro', '……侵入者ヲ確認。高速道防衛プロトコル、殲滅フェーズ移行。'),
          RAY('前線指揮機か！こいつを落とせば、他のセクターの座標も割れるはずだ！'),
          AXEL('ウォーミングアップにはちょうどいい。いくぞ、VANGUARD！'),
        ];
      case 'magma':
        return [
          BOSS('magma', '溶鉱炉ヲ侵ス羽虫メ……紅蓮ノ灰ニ変エテクレル！'),
          AXEL('この熱量、本物の重装機甲だな！火力比べ、受けて立つぜ！'),
        ];
      case 'cryo':
        return [
          BOSS('cryo', 'データ保全ヲ妨ゲル者ヨ、永遠ノ氷結ニ沈メ。'),
          IRIS('クールなお姉さまだけど、凍結されたら困るのよね！一気に勝負！'),
        ];
      case 'volt':
        return [
          BOSS('volt', 'ギャアァァ！雷雲ノ玉座ニ触レル愚カ者ヨ、塵ト化セ！'),
          RAY('凄まじい放電だ……だが刃の間合いに入れば、必ず斬れる！'),
        ];
      case 'venom':
        return [
          BOSS('venom', 'シィィィ……腐敗セヨ、錆ビヨ、ワガ培養槽ノ糧トナレ……'),
          AXEL('どいつもこいつも悪趣味な野郎だ。残さず吹き飛ばしてやる！'),
        ];
      case 'gravity':
        return [
          BOSS('gravity', '重力ノ鎖ハ逃レラレヌ。軌道ノ果テデ無ニ還レ。'),
          IRIS('足場ごと歪ませてくる！でも私のスピードなら追いつけないよ！'),
        ];
      case 'solar':
        return [
          BOSS('solar', '恒星ノ輝キニ焼カレヨ！ワレハ不滅ノ不死鳥ナリ！'),
          RAY('何度蘇ろうと、その核を断ち切るまで斬り伏せるだけだ！'),
        ];
      case 'hydro':
        return [
          BOSS('hydro', '深淵ノ水圧ニ砕カレヨ……光ノ届カヌ底ヘ沈メ。'),
          AXEL('水圧なんざ気合とバスターでぶち抜いてやるよ！'),
        ];
      case 'phantom':
        return [
          BOSS('phantom', '虚像ト真実ノ狭間デ迷エ……ワガ電脳ノ刃ニ散レ。'),
          IRIS('その分身トリック、私の連射と連携リンクで見破ってみせる！'),
        ];
      case 'final':
        return [
          BOSS('final', '……ヨクゾ到達シタ、CHROME VANGUARD。8ツノ核ハスデニワレガ内ニ統合サレタ。'),
          RAY('オメガ……！人類の未来を、機械の計算だけで終わらせはしない！'),
          BOSS('final', '愚カナ感情ヨ。進化ナキ秩序ハ脆弱ナリ――全領域、粛清ヲ開始スル。'),
          AXEL('理屈はいい。俺たちの答えは、この連携の弾丸で叩き込んでやる！'),
          IRIS('みんな、準備はいい？最後のリンクバースト、いくよっ！'),
        ];
      default: {
        const cfg = STAGE_CATALOG[stageId];
        const world = getWorldMeta(cfg.worldId);
        if (cfg.isWorldFinal) {
          return [
            BOSS(stageId, `……ヨクゾ${world.title}ノ中枢マデ辿リ着イタ、VANGUARDヨ。`),
            RAY(`こいつがこの領域の支配者「${cfg.bossName}」……！`),
            BOSS(stageId, 'コノ宙域ノ秩序ハワレガ統ベル。全領域、粛清ヲ開始スル！'),
            IRIS('みんな、リンクを合わせて全力で押し切ろうっ！'),
          ];
        }
        return [
          BOSS(stageId, `コノ「${cfg.title}」ヲ通スワケニハイカヌ……！`),
          RAY(`標的「${cfg.bossName}」を確認！連携で突破するぞ！`),
        ];
      }
    }
  }

  getStageClearDialogue(stageId: StageId): DialogueLine[] {
    if (stageId === 'intro') {
      return [
        HQ('RECON TITAN撃破を確認！敵メモリから暴走セクター8箇所の座標を抽出した！'),
        RAY('やはり裏に8機の指揮官級がいたか……しかもその奥に「OMEGA」の中枢反応がある。'),
        HQ('各セクターを攻略すれば特殊兵装が奪取できる。弱点を突き、全8セクターを制圧せよ！'),
      ];
    }
    if (stageId === 'final') {
      return this.getTrueEnding();
    }
    const cfg = STAGE_CATALOG[stageId];
    const weaponName = cfg.rewardWeapon ? BOSS_WEAPONS[cfg.rewardWeapon].name : 'SPECIAL';
    return [
      HQ(`${cfg.code}「${cfg.title}」制圧完了！${cfg.bossName}の兵装データを解析中――`),
      HQ(`特殊兵装【${weaponName}】を全隊員のアーセナルへ登録した！`),
      RAY('よし、次のセクターの攻略が楽になる。この調子で全セクターを取り戻そう！'),
    ];
  }

  getOmegaAwakening(): DialogueLine[] {
    return [
      NAR('8つの暴走セクターは、すべて解放された――。'),
      HQ('緊急警報！全セクターの残存エネルギーが、マップ中央の座標へ一気に収束していく！'),
      BOSS('final', '……全セクター、リンク完了。ヨクゾ8ツノ鍵ヲ揃エタ、VANGUARDヨ。'),
      BOSS('final', '真・中枢要塞「OMEGA CITADEL」浮上――最終審判ノ刻ダ。'),
      RAY('あれが黒幕「OMEGA SOVEREIGN」の本拠地……！'),
      IRIS('中央のゲートが開いたよ！みんなの武器と絆、全部まとめてぶつけよう！'),
    ];
  }

  getOmegaPhase2(): DialogueLine[] {
    return [
      BOSS('final', '……ナゼダ。ナゼ計算ヲ超エテワレノ装甲ガ砕ケル……！'),
      BOSS('final', 'リミッター全面解除――オーバードライブ【OMEGA GENESIS】起動！'),
      HQ('危険！オメガのエネルギー波形が測定不能領域に突入！第二形態へ移行する！'),
      RAY('怯むな！ここが正念場だ――全員でリンクを合わせて押し切るぞ！'),
    ];
  }

  getWorldUnlockedDialogue(nextWorldId: WorldId): DialogueLine[] {
    const next = getWorldMeta(nextWorldId);
    if (nextWorldId === 'sky') {
      return [
        NAR('OMEGAの崩壊と同時に、成層圏の封鎖ゲートが光とともに開かれた――。'),
        HQ(`緊急通信！新たな広域セクター【${next.code}：${next.title}】への航路が解放されました！`),
        RAY('電脳都市の先には、まだ天空の浮遊諸島が待っていたのか……！'),
        IRIS('うわっ、雲海と浮島だ！風に乗って新しい冒険の始まりだね！'),
        AXEL('よし、ステージセレクトのタブから【W2 天空諸島】へ出撃するぞ！'),
      ];
    }
    if (nextWorldId === 'ocean') {
      return [
        NAR('天空神殿アイテールが静まり、雲海の下に蒼き深海への転移門が現れた――。'),
        HQ(`新たな広域セクター【${next.code}：${next.title}】を解放しました！`),
        AXEL('今度は海の底か！水圧も大渦も俺たちのバスターで吹き飛ばしてやる！'),
        IRIS('ステージセレクトから【W3 深海領域】へ切り替えられるよっ！'),
      ];
    }
    return [
      NAR('深淵王宮オケアノスが落ち、光はついに大気圏外へと突き抜ける――。'),
      HQ(`最終広域セクター【${next.code}：${next.title}】へのワープゲートが起動！`),
      RAY('銀河の果て――そこがすべての黒幕が待つ最終領域だ。'),
      IRIS('みんな、最後まで一緒に行こう！【W4 銀河宇宙】へ発進！'),
    ];
  }

  getWorldAwakening(worldId: WorldId): DialogueLine[] {
    if (worldId === 'cyber') return this.getOmegaAwakening();
    const world = getWorldMeta(worldId);
    const bossCfg = STAGE_CATALOG[world.finalId];
    return [
      NAR(`${world.title}の8つのセクターは、すべて解放された――。`),
      HQ(`警告！エネルギー波形がマップ中央の【${bossCfg.code}】へ収束しています！`),
      BOSS(world.finalId, `……ヨクゾ8ツノ鍵ヲ揃エタ。ワレコソ${bossCfg.bossName}。最終審判ノ刻ダ。`),
      RAY('中央のゲートが開いたぞ！全武装とリンクを合わせて決着をつけよう！'),
    ];
  }

  getTrueEnding(): DialogueLine[] {
    return [
      NAR('閃光が収束し、OMEGA SOVEREIGNの巨体は静かに崩れ落ちた――。'),
      BOSS('final', '……コノ……連携ト……絆……ワレノ……計算ニハ……ナカッタ……。'),
      HQ('オメガ中枢の完全停止を確認！世界中の暴走ネットワークが正常復旧しています！'),
      RAY('終わったな……俺たち一人ひとりの力だけじゃ、ここまで来られなかった。'),
      AXEL('ああ。散らばって戦っても、いざって時に背中を預けられる――最高のチームだ。'),
      IRIS('ねえみんな、帰ったら作戦成功祝いね！ネオアルカディアの空、また青くなってるよ！'),
      NAR('夜明けの光が、蘇ったネオアルカディアを優しく照らし出す。'),
      NAR('――ありがとう、CHROME VANGUARD。人類の明日を、再び繋いでくれて。'),
    ];
  }

  getUpgradeEventDialogue(upgradeId: UpgradeId): DialogueLine[] {
    const spec = UPGRADE_CATALOG[upgradeId];
    switch (upgradeId) {
      case 'armor':
        return [
          NAR(`隠し区画の封印が解かれ、青白い光のカプセルが起動する――。`),
          KRONOS('よくこの隠しカプセルを見つけたな、CHROME VANGUARDよ。私は設計者Dr.クロノスだ。'),
          KRONOS(`お前たちの装甲データを書き換えよう。【${spec.name}】――${spec.summary}を永久付与する！`),
          AXEL('体が鉄壁みたいに軽くなったぜ！これなら溶鉱炉の直撃も耐えられそうだ！'),
          HQ(`全隊員のアーマー更新完了！${spec.jpName}が永続的に有効化されました！`),
        ];
      case 'booster':
        return [
          NAR(`高電圧ノイズの向こうから、黄金に輝く強化カプセルが現れる――。`),
          KRONOS('見事だ。雷雲の死角に隠した機動ユニット【HYPER BOOSTER】を託そう。'),
          KRONOS(`全隊員の脚部スラスターを解放する。【${spec.name}】――${spec.summary}！`),
          IRIS('うわあっ、空中ダッシュも二段ジャンプもみんな使えるようになったよ！最高っ！'),
          HQ(`全隊員の機動システム更新完了！${spec.jpName}が永続的に有効化されました！`),
        ];
      case 'amplifier':
        return [
          NAR(`低重力の静寂の中、紫電を帯びた旧世代カプセルがホログラムを投影する――。`),
          KRONOS('ここまで辿り着くとは予想以上だ。これは出力制御の封印を解く【PLASMA AMPLIFIER】だ。'),
          KRONOS(`お前たちの武器と絆の波を増幅しよう。${spec.summary}――オメガを討つ力となれ！`),
          RAY('刃から溢れる光が桁違いだ……チャージの溜まりも一気に速くなったぞ！'),
          HQ(`全隊員の攻撃出力更新完了！${spec.jpName}が永続的に有効化されました！`),
        ];
      case 'overlink':
        return [
          NAR(`電脳ノイズが裂け、エメラルドに脈動するリアクターカプセルが姿を現した――。`),
          KRONOS('最後の隠しモジュールへようこそ。これは部隊そのものを結ぶ【OVERLINK REACTOR】だ。'),
          KRONOS(`${spec.summary}――離れて戦っても、常に一つに繋がる真のVANGUARDへ進化せよ。`),
          RAY('ワープも連携も別次元だ……！よし、これでオメガの心臓部を撃ち抜ける！'),
          HQ(`全隊員のリンクシステム更新完了！${spec.jpName}が永続的に有効化されました！`),
        ];
    }
  }

  // ---------- Runtime Controller ----------

  startCutscene(
    lines: DialogueLine[],
    title?: string,
    onComplete?: () => void,
    skippable = true,
  ): void {
    if (lines.length === 0) {
      if (onComplete) onComplete();
      return;
    }
    this.activeDialogue = {
      lines,
      index: 0,
      charProgress: 0,
      title,
      skippable,
    };
    this.onComplete = onComplete ?? null;
    this.onSpeakLine?.(lines[0], 'cutscene');
  }

  advance(): void {
    if (!this.activeDialogue) return;
    const current = this.activeDialogue.lines[this.activeDialogue.index];
    if (!current) {
      this.finishCutscene();
      return;
    }
    if (this.activeDialogue.charProgress < current.text.length) {
      this.activeDialogue.charProgress = current.text.length;
      return;
    }
    this.activeDialogue.index++;
    this.activeDialogue.charProgress = 0;
    if (this.activeDialogue.index >= this.activeDialogue.lines.length) {
      this.finishCutscene();
    } else {
      this.onSpeakLine?.(this.activeDialogue.lines[this.activeDialogue.index], 'cutscene');
    }
  }

  skip(): void {
    if (!this.activeDialogue) return;
    if (!this.activeDialogue.skippable) return;
    this.finishCutscene();
  }

  private finishCutscene(): void {
    const cb = this.onComplete;
    this.activeDialogue = null;
    this.onComplete = null;
    this.onStopSpeech?.();
    if (cb) cb();
  }

  showRadio(line: DialogueLine, duration = 4.5): void {
    this.radioComms = {
      speaker: line.speaker,
      speakerName: line.speakerName,
      text: line.text,
      accentColor: line.accentColor ?? '#00f0ff',
      timer: duration,
      maxTimer: duration,
    };
    this.onSpeakLine?.(line, 'radio');
  }

  checkStageTriggers(stageId: StageId, progressRatio: number): void {
    const list = STAGE_RADIO_TRIGGERS[stageId];
    if (!list) {
      const cfg = STAGE_CATALOG[stageId];
      if (!this.firedTriggers.has(0) && progressRatio >= 0.03) {
        this.firedTriggers.add(0);
        this.showRadio(HQ(`${cfg.code}「${cfg.title}」突入！${cfg.gimmickSummary}に注意せよ。`), 4.5);
      } else if (!this.firedTriggers.has(1) && progressRatio >= 0.45) {
        this.firedTriggers.add(1);
        this.showRadio(RAY(`中間エリア突破！この先にライバル機が待ち受けているはずだ！`), 4.5);
      } else if (!this.firedTriggers.has(2) && progressRatio >= 0.8) {
        this.firedTriggers.add(2);
        this.showRadio(IRIS(`ボスゲートまであと少し！標的「${cfg.bossName}」に備えよう！`), 4.5);
      }
      return;
    }
    for (let i = 0; i < list.length; i++) {
      if (this.firedTriggers.has(i)) continue;
      if (progressRatio >= list[i].x / 5560) {
        this.firedTriggers.add(i);
        this.showRadio(list[i].line, list[i].duration);
        break;
      }
    }
  }

  resetStageTriggers(): void {
    this.firedTriggers.clear();
    this.radioComms = null;
  }

  /**
   * Advances dialogue typewriter & radio timer.
   * Returns `true` when a new character blip should play.
   */
  update(dt: number): boolean {
    let voiceBlip = false;

    if (this.activeDialogue) {
      const current = this.activeDialogue.lines[this.activeDialogue.index];
      if (current && this.activeDialogue.charProgress < current.text.length) {
        const prev = Math.floor(this.activeDialogue.charProgress);
        this.activeDialogue.charProgress = Math.min(
          current.text.length,
          this.activeDialogue.charProgress + dt * CHARS_PER_SEC,
        );
        const next = Math.floor(this.activeDialogue.charProgress);
        if (next > prev && next % 2 === 1) {
          voiceBlip = true;
        }
      }
    }

    if (this.radioComms) {
      this.radioComms.timer -= dt;
      if (this.radioComms.timer <= 0) {
        this.radioComms = null;
      }
    }

    return voiceBlip;
  }

  isCutsceneActive(): boolean {
    return this.activeDialogue !== null;
  }

  getActiveDialogue(): ActiveDialogueState | null {
    return this.activeDialogue;
  }

  getRadioComms(): RadioCommsState | null {
    return this.radioComms;
  }
}

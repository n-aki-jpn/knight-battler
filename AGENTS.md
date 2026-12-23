# CHROME VANGUARD — マスター開発仕様書（最大4人協力・動的分割・連携技対応）

## 1. プロジェクト概要
ロックマン風の爽快な操作感と、美形アニメ調3Dキャラクター（RAY / AXEL / IRIS）が戦う2.5D SF横スクロールアクションゲーム。
従来の協力アクションの制約を撤廃し、**最大4人のプレイヤーが完全に独立して先行・探索でき、離れると自動で最大4分割、ワンボタンで相互ワープ＆合流連携技を決められる**マルチプレイ体験を実現する。

## 2. 技術スタック・基本スケール
- **構成**: Vite + TypeScript + HTML5 Canvas 2D（外部ゲームエンジン不使用、60FPS固定タイムステップ）
- **論理解像度**: `800 x 450`（16:9比率を維持してウィンドウへレスポンシブ拡大）
- **サイズ感（厳守）**: キャラクター描画高さは **約58px** のコンパクトなスケールを維持し、ジャンプ軌道・弾幕・足場の見通しを良くする。

---

## 3. プレイアブルキャラクター（最大4人・同キャラ重複可）
タイトル後のキャラ選択画面で1〜4人（1P〜4P）が以下3名から自由に選択可能。同キャラを選んだ場合はアクセントカラー（発光色・コート裏地色）を自動変更して視認性を確保する（1P:シアン / 2P:エメラルド / 3P:アンバー / 4P:マゼンタ）。

1. **RAY（蒼炎のガンブレード）**
   - 性能: 近接斬撃（敵弾の斬り落とし可能）＋中距離斬撃波。チャージで貫通三日月波。
2. **AXEL（白銀のバスター・ストライカー）**
   - 性能: 遠距離プラズマ連射＋2段階チャージの極太貫通ビーム。出始め無敵付き高速ダッシュ。
3. **IRIS（漆黒のデュアルガンナー）**
   - 性能: 2段ジャンプ＆空中ダッシュ。超高速二丁拳銃連射＋チャージで4連追尾電撃弾。

---

## 4. 最大4人マルチプレイ＆ダイナミック画面分割仕様（最重要）
### 4.1 完全フラットな進行ルール
- プレイヤーは `players: Player[]`（最大4名）で管理し、**1Pを特別扱いしない**。
- 誰が先行してもステージは進行する。敵AIの起動・スポーン判定は「**全アクティブカメラ矩形の和集合＋余白**」で行う。
- 誰かが画面外へ移動しても強制引き戻しや移動制限を行わない。

### 4.2 ダイナミック画面分割カメラ（Dynamic Split-Screen）
ワールドの物理・AI・弾丸更新は1フレームに1回だけ行い、描画フェーズのみ各ビューポートごとに `ctx.save() -> ctx.rect() -> ctx.clip()` で独立レンダリングする。

- **統合状態（1画面モード）**:
  - 全生存プレイヤーの包含矩形が `幅 <= 520px` かつ `高さ <= 260px` に収まっている場合、全プレイヤーの重心を追従する単一カメラで `800 x 450` 全体を描画。
- **2人プレイ時の分割（2分割）**:
  - 距離が `幅 > 520px` または `高さ > 260px` を超えたら自動的に2分割（デフォルト: 視界の広い**上下2分割**、設定で**左右2分割**へ切替可）。
  - 再統合（ヒステリシス）: `幅 < 400px` かつ `高さ < 200px` で滑らかに1画面へ再統合。
- **3〜4人プレイ時の分割（2x2 4分割）**:
  - 3人または4人プレイ時にプレイヤー間の包含矩形が閾値を超えた場合、**画面を2x2の4分割グリッド（各400x225）**へ移行する。
  - **4人プレイ**: 左上=1P / 右上=2P / 左下=3P / 右下=4P の独立カメラを表示。
  - **3人プレイ**: 左上=1P / 右上=2P / 左下=3P を表示し、**空いた右下枠は「タクティカル・レーダーパネル」**（ステージ全体のミニマップ、全プレイヤーの現在位置、ボス位置、連携ゲージ詳細）を表示して有効活用する。
  - 3〜4人プレイ時も、全員が再統合距離（`幅 < 400px` かつ `高さ < 200px`）に集まれば自動的に1画面へ再統合される。
- 分割境界には発光シアンラインと各枠のプレイヤー識別バッジ（`1P`〜`4P`＋HP/ワープ状態）を表示する。

### 4.3 相互ワープ機能
- **2人プレイ**: ワープボタン単押しで相手プレイヤーの位置へ即ワープ（1P→2P、2P→1P）。
- **3〜4人プレイ**:
  - 単押し: 現在のターゲット味方（デフォルトは**最も先行している味方**）へ即ワープ。
  - ターゲット切替キー（またはワープボタン長押し＋方向キー）で任意の生存味方（1P〜4P）を指定可能。HUD上に現在のワープ先番号を表示。
- **演出・安全機構**:
  - 出発点・到着点にシアン発光のテレポート柱エフェクト＋専用SE。
  - 到着後 **1.5秒間の無敵（点滅）** と **0.3秒の空中ホバリング猶予** を付与し、穴上や敵密集地でのワープ事故死を防ぐ。
  - クールダウンは **3秒**。ワープによって全員が近距離に収まった場合、速やかに単一画面へ再統合する。

### 4.4 ボス戦の自動合流
- いずれか1人がステージ奥のボスゲートに到達したら警告演出を開始し、別エリアにいる味方全員に3秒カウントダウンを表示してボス部屋へ自動転送する。ボス部屋内は固定の単一画面とする。

---

## 5. 連携技（VANGUARD LINK）＆協力アクション仕様
自由行動とワープ合流を戦術的に活かすため、以下の3つの協力システムを実装する。

### 5.1 ワープ・ストライク（合流即時コンボ）
- 味方の近くへワープした直後 **2.0秒以内** に攻撃を行うと、ワープエネルギーを纏った強化版攻撃（ダメージ1.5倍・貫通付与・青い衝撃波エフェクト）が発動する。
- ワープ先で味方と同時に同じ敵へ攻撃を当てると「**SYNC HIT!**」表示とともに連携ゲージが大きく上昇する。

### 5.2 連携必殺技「VANGUARD LINK BURST」
- 画面共有の **LINKゲージ（0〜100%）** を設置（敵撃破、SYNC HIT、ワープ・ストライクで蓄積）。
- ゲージ100%時に、**互いに距離260px以内にいる2人以上** のうち誰かが「連携技ボタン」を押す（または同時にチャージMAX解放する）と、近隣の参加可能メンバー全員を巻き込んで発動。
- 発動時は0.5秒のヒットストップ＋キャラクターカットイン帯演出を挿入し、参加メンバーの組み合わせに応じた大技を放つ：
  - **RAY × AXEL（クロス・ブレードキャノン）**: AXELの極太貫通ビームにRAYの巨大な青い斬撃波を重ね、前方一直線を焼き払う特大レーザー斬撃。
  - **AXEL × IRIS（プリズム・オーバードライブ）**: AXELが撃ち出したプラズマコアをIRISの電撃弾が撃ち抜き、画面内の全敵へ自動追尾する無数の高出力雷撃レーザーへ分裂。
  - **RAY × IRIS（テンペスト・ファントム）**: 2人が残像を連ねて高速交差し、画面内の敵を連続斬撃＋電撃爆発で一掃。
  - **同キャラ連携（ダブル・レゾナンス）**: 選択キャラのチャージ技がサイズ2倍・多段ヒットの超強化版として同時発射。
  - **3人・4人フルリンク（CHROME VANGUARD BURST）**: 参加メンバー全員が光のリンクラインで結ばれ、画面全体を覆う超広範囲プラズマ・クロスバーストを発動（3人で威力1.5倍、4人で2.2倍＋全画面フィニッシュ演出）。

### 5.3 レスキュー・リバイブ（ダウン蘇生）
- HPが0になったプレイヤーは即退場せず **15秒間のダウン状態** になる。
- 生存している味方が近づく（またはワープで駆けつけて）**1.5秒間重なる** ことでHP50%状態で即時蘇生できる。

---

## 6. 操作系（キーボード＋Gamepad API 最大4人対応）
- **1P（キーボード左）**: 移動 `A/D`、ジャンプ `W`、攻撃/チャージ `F`、ダッシュ `G`、ワープ `R`、連携技 `T`
- **2P（キーボード右）**: 移動 `←/→`、ジャンプ `↑`、攻撃/チャージ `J`（or `Num1`）、ダッシュ `K`（or `Num2`）、ワープ `U`（or `Num3`）、連携技 `I`（or `Num0`）
- **1P〜4P（Gamepad API）**: 接続されたゲームパッドを自動検出して最大4人まで割り当て（左スティック/十字キー移動、A/×ジャンプ、X/□攻撃、B/○ダッシュ、RB/R1ワープ、LB/L1ワープ先切替、LB+RB同時押し連携技）。
- **開発・テスト用デバッグ機能**: 1人でも4人分割・ワープ・連携技を検証できるよう、画面上部のデバッグバーで「参加人数（1〜4人）」「2P〜4Pの自動AIテスト歩行 ON/OFF」「強制ワープ」「連携ゲージMAX」を切り替え可能にする。

---

## 7. ビジュアルアセット生成プロンプト＆パイプライン仕様
本プロジェクトでは、美形アニメ調3D（現代日本産ハイエンド3Dアクションゲーム調・5.5頭身・シアン発光リムライト）で世界観を統一する。
画像生成ツール（Nano Banana / Gemini Image Generation 等）を使って以下のアセットを生成し、`public/assets/` に配置してゲーム内で読み込むこと。

### 7.1 アセット共通ルール
- **キャラ・敵スプライト**: 必ず **単色の純粋な白またはマゼンタ/グリーン背景（または透過PNG）** で生成し、クライアント側の `ChromaKeyProcessor` で背景透過＆自動トリミングを行ってゲーム内58pxスケール（ボスは110pxスケール）へ描画する。
- **画風統一キーワード**: `stylized 3D anime-action game model like Super Smash Bros. Ultimate and Final Fantasy VII Ever Crisis battle models, pure 3D sculpted PBR shaders, NO 2D black ink outlines, compact heroic 5.5-head-tall gameplay proportions, bold crisp silhouette, strong cyan rim lighting`.
- 画像が未配置の場合でもゲームが動作するよう、同等のデザイン・配色によるプロシージャル3D風フォールバック描画を必ず実装する。

### 7.2 必須アセット別・画像生成プロンプト一覧

#### ① RAY（蒼炎のガンブレード）— プレイヤー用スプライト
- 保存先: `public/assets/heroes/ray_idle.png`（必要に応じて `ray_run.png`, `ray_attack.png` も同一キャラ参照で展開）
- プロンプト:
  > Full-body in-game 3D character model render of a cool handsome young male action hero in stylized Japanese 3D game aesthetic (Super Smash Bros. Ultimate and Final Fantasy VII Ever Crisis battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact heroic 5.5-head-tall gameplay proportions, dark midnight-blue spiky 3D hair, bright cyan eyes, sleek navy-and-silver futuristic combat coat with flowing split coattails, armored left gauntlet with glowing cyan lines, sturdy tactical boots. Full body facing right in a dynamic 3/4 side-profile side-scrolling combat stance, holding a bold glowing cyan magitek gunblade forward to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.

#### ② AXEL（白銀のバスター・ストライカー）— プレイヤー用スプライト
- 保存先: `public/assets/heroes/axel_idle.png`
- プロンプト:
  > Full-body in-game 3D character model render of a cool stoic handsome young male action hero in stylized Japanese 3D game aesthetic (Super Smash Bros. Ultimate and Final Fantasy VII Ever Crisis battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact heroic 5.5-head-tall gameplay proportions, layered silver-white 3D hair, sharp crimson eyes, bold white-and-black futuristic long trench coat with bright blue inner lining, sleek silver armor pads, sturdy sci-fi boots with cyan soles. Full body facing right in a dynamic 3/4 side-profile side-scrolling combat stance, aiming a sleek transforming glowing cyan energy buster cannon integrated onto his forward arm straight to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.

#### ③ IRIS（漆黒のデュアルガンナー）— プレイヤー用スプライト
- 保存先: `public/assets/heroes/iris_idle.png`
- プロンプト:
  > Full-body in-game 3D character model render of a cool beautiful young female action hero in stylized Japanese 3D game aesthetic (Super Smash Bros. Ultimate and Final Fantasy VII Ever Crisis battle model style), pure 3D PBR sculpted shaders with NO 2D black outlines. Compact heroic 5.5-head-tall gameplay proportions, glossy flowing long black 3D hair, bright golden eyes, sleek monochrome white-and-black cropped futuristic combat jacket with flowing ribbon coattails, tactical boots with glowing cyan accents. Full body facing right in an agile 3/4 side-profile side-scrolling combat stance, aiming two futuristic energy handguns crackling with azure plasma energy forward to the right. Strong 3D specular highlights and bright cyan rim lighting. Isolated on a solid pure bright green (#00FF00) background with no floor, no shadows, and generous margin around the character.

#### ④ 敵キャラA：重装甲メカトルーパー
- 保存先: `public/assets/enemies/trooper.png`
- プロンプト:
  > Full-body in-game 3D character model render of a menacing heavy-armored sci-fi enemy mecha trooper in stylized Japanese 3D action game aesthetic, dark gunmetal and crimson red metallic armor plating, glowing red visor, wielding a heavy sci-fi pulse rifle. Facing left in a 3/4 side-profile combat stance, compact readable 5.5-head-tall silhouette, pure 3D PBR metallic shading with NO 2D outlines. Isolated on a solid pure bright green (#00FF00) background with no floor and no shadows.

#### ⑤ 敵キャラB：高速セキュリティドローン
- 保存先: `public/assets/enemies/drone.png`
- プロンプト:
  > In-game 3D model render of a sleek hovering sci-fi security combat drone in stylized Japanese 3D action game aesthetic, angular crimson red and dark titanium shell, single glowing red optic sensor eye, twin blue thruster vents underneath, facing left. Pure 3D PBR metallic shading with NO 2D outlines. Isolated on a solid pure bright green (#00FF00) background with no shadows.

#### ⑥ ステージボス：紅蓮の重装四脚タイタン
- 保存先: `public/assets/enemies/boss_titan.png`
- プロンプト:
  > Full-body in-game 3D model render of a massive imposing crimson-red and dark gunmetal four-legged armored mecha boss robot for a 2.5D sci-fi action game, shoulder-mounted missile pods, twin heavy gatling energy cannons, glowing red core and visor, facing left in an intimidating battle pose. Stylized Japanese AAA 3D PBR metallic shading with crisp highlights and NO 2D outlines. Isolated on a solid pure bright green (#00FF00) background with no floor and no shadows.

#### ⑦ ステージ背景（2.5D サイバー都市・16:9）
- 保存先: `public/assets/bg/cyber_city_bg.png`
- プロンプト:
  > Wide 16:9 side-scrolling 2.5D video game stage background of a moody dark navy futuristic cyberpunk metropolis at night, towering neon skyscrapers with subtle cyan and magenta lights, distant suspended monorail track, searchlights cutting through volumetric atmospheric mist, Unreal Engine 5 stylized 3D game environment art. Clean open horizon composition without foreground characters, UI, or platforms.

#### ⑧ キャラクター選択画面背景（格納庫・16:9）
- 保存先: `public/assets/bg/hangar_select_bg.png`
- プロンプト:
  > Wide 16:9 futuristic sci-fi military hangar bay interior background for a video game character select screen, dark metallic architecture with glowing cyan overhead strips, atmospheric volumetric light beams and subtle floor haze, Unreal Engine 5 stylized 3D game environment art. Empty center stage with no characters and no text.

---

## 8. 段階的実装マイルストーン
- **Phase 1**: プロジェクト基盤（Vite+TS+Canvas 800x450）、最大4人分のPlayerエンティティ、入力管理（キーボード2人＋Gamepad 4人＋デバッグAI制御）。
- **Phase 2**: ダイナミック画面分割カメラ（1画面 ⇔ 2分割 ⇔ 2x2の4分割＋3人時右下レーダーパネル）と相互ワープ（ターゲット選択＋安全無敵＋エフェクト）。
- **Phase 3**: 3ヒーロー（RAY / AXEL / IRIS）の選択画面・固有攻撃・チャージ技・色違い識別とサウンド（Web Audio API）。
- **Phase 4**: 連携技システム（ワープ・ストライク、LINKゲージ、組み合わせ別VANGUARD LINK BURST、ダウン蘇生）と、和集合AI敵・多層ステージ・ボス自動合流戦。
- **Phase 5**: `public/assets/` の画像自動読み込み（クロマキー透過・58pxスケーリング）＋アプリ内からの画像差し替え＆プロンプト参照スタジオ機能。

## 9. 検証・受け入れテスト（内蔵ブラウザで必須確認）
1. 2人プレイ時、1P・2Pのどちらが先行しても進行でき、距離超過で2分割→ワープ合流で1画面へ戻ること。
2. 3人プレイ時、離れると2x2の4分割になり、右下枠に全体レーダー＆味方位置が正常描画されること。
3. 4人プレイ時、4枠すべてが独立して60FPSで描画され、任意のプレイヤーから別プレイヤーへのワープが機能すること。
4. 2人以上が合流した状態でLINKゲージ100%時に連携技が発動し、カットインと固有エフェクトが動作すること。
5. `public/assets/` に生成画像を配置した際、クロマキー透過されて約58pxスケールで違和感なく表示されること。

---

## 10. Git運用ルール
- 実装・修正が完了し、ビルド（`npm run build`）および動作確認が通ったら、**ユーザーの都度の指示を待たずに `git add` / `git commit` / `git push origin main` を実施すること**。
- コミット前に `git status` を確認し、不要な一時ファイルや機密情報が含まれていないことを確認すること。
- コミットメッセージは変更内容が簡潔に分かる内容にし、プッシュ完了後にコミットハッシュと GitHub Pages URL（https://n-aki-jpn.github.io/knight-battler/）を報告すること。

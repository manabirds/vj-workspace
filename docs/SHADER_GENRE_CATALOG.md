# VJ Shader ジャンル・定義カタログ（ISF 2.0 → FFGL 2.0 量産ガイド）

`manabirds/resolume-vj-shaders` へ定期生成・Push する ISF 2.0 シェーダー（`.fs`）のジャンル・レイヤー・表現バリエーションを広げるための定義集です。

---

## 1. ファイル命名規則
`<Category>_<No>_<YYYYMMDD_HHMM>.fs`

- **例**:
  - `Geometric_001_20261128_0800.fs`
  - `Techno_001_20261128_0900.fs`
  - `Cyberpunk_001_20261128_1000.fs`

---

## 2. レイヤー別設計ルール（Resolume 合成前提）

| レイヤー | 役割 | 背景・アルファ出力の指針 | 推奨ブレンド |
| :--- | :--- | :--- | :--- |
| **L1 / L2** | 背景・空間・テクスチャ | 全面描画（`alpha = 1.0`）。うねり・流体・星雲・ノイズ | Normal / Alpha |
| **L3** | アクセント・レーザー・UI | **黒背景ベース**＋輝度に応じたアルファ出力（`luma`） | Add / Screen / Alpha |
| **L4** | メイン幾何学・3D トンネル | 高コントラスト・センターフォーカス・ビート同期感 | Add / Lighten / Alpha |

---

## 3. ジャンル＆モチーフ拡張カタログ

- **Trance / Psytrance**:
  - Sacred Geometry（神聖幾何学）、Mandala、Lotus Tunnel、FractalKaleido、Aurora Prism
- **Techno / Industrial**:
  - Brutalist Concrete Raymarching、Monochrome Strobe Grid、Oscilloscope Wave、Hydraulic Pistons
- **Cyberpunk / Glitch / Bass**:
  - Cyber HUD Telemetry、CRT Scanline Matrix、Hexagonal Shield、Digital Rain、Chromatic Laser Grid
- **Ambient / Chill / Organic**:
  - Liquid Metal / Ferrofluid、Bioluminescent Coral、Voronoi Caustics（水面反射）、Nebula Dust
- **Minimal / Kinetic Typography / Optical**:
  - Op-Art Moire（モアレ干渉縞）、Kinetic Stripes、Pendulum Wave、Lissajous Curves
- **Pop / Kawaii / Motifs**:
  - Glowing Hearts（ハート）、Twinkling Stars（星）、Sparkle / Bokeh Particles（パーティクル）、Falling Snowflakes（雪）、Butterfly Silhouettes（蝶）、Flying Birds（鳥）、Neon Cat（猫）

---

## 4. ISF 2.0 記述テンプレート（`sync_and_build.ps1` 完全互換）

- `ISFVSN`: `"2.0"`
- `INPUTS`: `"TYPE": "float"`（`NAME`, `DEFAULT`, `MIN`, `MAX`）、`"TYPE": "bool"`、`"TYPE": "long"` をサポート
- 利用可能ビルトイン変数: `RENDERSIZE` (`vec2`), `TIME` (`float`), `TIMEDELTA` (`float`), `FRAMEINDEX` (`int`), `gl_FragColor` (`vec4`)
- ※ 今後 `bpm` / `phase`（Resolume の BPM 同期値）や `FF_EFFECT`（映像入力フィルター）も必要に応じて拡張可能。

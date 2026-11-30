/**
 * Resolume Multi-Genre VJ Shader Auto-Generator & GitHub Pusher
 * Target Repo: https://github.com/manabirds/resolume-vj-shaders
 */

const CONFIG = {
  GITHUB_OWNER: 'manabirds',
  GITHUB_REPO: 'resolume-vj-shaders',
  GITHUB_BRANCH: 'main',
  TARGET_DIR: 'shaders/inbox',
  GEMINI_MODELS: [
    'gemini-4-hydrogen',   // 最優先モデル
    'gemini-3.5-flash',    // 混雑時フォールバック1
    'gemini-3.5-flash-lite'// 混雑時フォールバック2
  ]
};

/**
 * ジャンル・モチーフ定義カタログ（重み付き抽選）
 * 必要に応じてここに新しいジャンルやモチーフを追加してください
 */
const SHADER_CATEGORIES = [
  {
    code: 'Geometric',
    name: '幾何学（マンダラ・トンネル・神聖幾何学・フラクタル）',
    weight: 25,
    layers: [3, 4],
    prompt: 'Sacred geometry, kaleidoscopic mandala, infinite polygonal tunnel, or glowing wireframe fractal with rich depth and symmetry.'
  },
  {
    code: 'Techno',
    name: 'テクノ（ブルータリスト・モノクロ構造・インダストリアル）',
    weight: 20,
    layers: [2, 3, 4],
    prompt: 'Minimalist brutalist architecture raymarching, industrial hydraulic grids, stark high-contrast monochrome/accent geometric structures, or oscilloscope waves suitable for Techno / Industrial.'
  },
  {
    code: 'Cyberpunk',
    name: 'サイバーパンク（ネオン・HUD・ホログラム・レーザー）',
    weight: 15,
    layers: [3, 4],
    prompt: 'Cyberpunk neon laser grid, futuristic HUD telemetry scanner, high-tech hologram rings, or digital matrix beam effects.'
  },
  {
    code: 'Abstract',
    name: 'アブストラクト（流体・フェロフルード・水面・星雲）',
    weight: 15,
    layers: [2, 4],
    prompt: 'Organic ferrofluid, bioluminescent liquid, Voronoi water caustics, luminous aurora waves, or drifting nebula dust.'
  },
  {
    code: 'Glitch',
    name: 'グリッチ（CRT・スキャンライン・デジタルノイズ）',
    weight: 15,
    layers: [3, 4],
    prompt: 'Controlled digital glitch blocks, CRT scanline interference, chromatic aberration bars, or fragmented data streams (keep motion readable and non-seizure inducing).'
  },
  {
    code: 'Optical',
    name: 'オプティカル（モアレ干渉・リサージュ・キネティック）',
    weight: 10,
    layers: [2, 3, 4],
    prompt: 'Op-Art moire interference patterns, kinetic rotating stripes, pendulum waves, or hypnotic Lissajous curves.'
  }
];

/**
 * メイン実行関数（トリガーに登録する関数）
 */
function generateAndPushVJShader() {
  const props = PropertiesService.getScriptProperties();
  const geminiApiKey = props.getProperty('GEMINI_API_KEY');
  const githubToken = props.getProperty('GITHUB_TOKEN');

  if (!geminiApiKey || !githubToken) {
    throw new Error('スクリプトプロパティに GEMINI_API_KEY と GITHUB_TOKEN を設定してください。');
  }

  // 1. ジャンルとターゲットレイヤーを抽選
  const spec = selectShaderSpec();
  console.log(`Selected Spec: ${JSON.stringify(spec)}`);

  // 2. Gemini API で ISF/GLSL シェーダーと運用ガイドを生成
  const generated = callGeminiForShader(geminiApiKey, spec);

  // 3. ファイル名生成 (例: Geometric_001_20261128_0800.fs)
  const timestamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd_HHmm');
  const seqNo = getNextCategoryNumber(githubToken, spec.categoryCode);
  const baseName = `${spec.categoryCode}_${seqNo}_${timestamp}`;

  const shaderPath = `${CONFIG.TARGET_DIR}/${baseName}.fs`;
  const readmePath = `${CONFIG.TARGET_DIR}/${baseName}.md`;

  // 4. GitHub API で .fs（シェーダー本体）と .md（Resolumeパラメーター解説）をPush
  pushFileToGitHub(
    githubToken,
    shaderPath,
    generated.shaderCode,
    `feat(shader): add ${baseName}.fs [${generated.slug} / Layer ${spec.layer}]`
  );

  pushFileToGitHub(
    githubToken,
    readmePath,
    generated.guideMarkdown,
    `docs(shader): add parameter guide for ${baseName}`
  );

  console.log(`Successfully pushed: ${shaderPath}`);
}

/**
 * 重み付きジャンル抽選とレイヤー選出
 */
function selectShaderSpec() {
  const totalWeight = SHADER_CATEGORIES.reduce((sum, c) => sum + c.weight, 0);
  let roll = Math.random() * totalWeight;
  let chosen = SHADER_CATEGORIES[0];

  for (const cat of SHADER_CATEGORIES) {
    roll -= cat.weight;
    if (roll <= 0) {
      chosen = cat;
      break;
    }
  }

  const layer = chosen.layers[Math.floor(Math.random() * chosen.layers.length)];
  let layerRole = '';

  if (layer === 2) {
    layerRole = 'Layer 2 (Background / Texture): Full-frame atmospheric or organic background visual (alpha = 1.0) that sits cleanly behind logos and foreground geometry without overwhelming the center.';
  } else if (layer === 3) {
    layerRole = 'Layer 3 (Overlay / LED / Lighting effect): Keep a pure black (RGB 0,0,0) background with sharp high-contrast light elements and center framing so it blends cleanly via Add/Screen over Layer 4 visuals and Layer 2 logos.';
  } else {
    layerRole = 'Layer 4 (Main Visual Loop): Full-frame immersive main visual loop with rich depth, strong composition, and luminous aesthetics.';
  }

  return {
    categoryCode: chosen.code,
    categoryName: chosen.name,
    stylePrompt: chosen.prompt,
    layer: layer,
    layerRole: layerRole
  };
}

/**
 * Gemini API 呼び出し（Structured Output でコードと解説を分離取得）
 */
function callGeminiForShader(apiKey, spec) {
  const prompt = `
You are an expert VJ shader programmer specializing in Resolume Arena 7 (ISF 2.0 / GLSL / FFGL).
Create one original, production-ready ISF 2.0 fragment shader (.fs) for live VJ performances.

[Target Specification]
- Genre / Visual Style: ${spec.stylePrompt}
- Target Layer: ${spec.layerRole}
- Technical Requirements:
  1. Must be valid ISF 2.0 format starting with /*{ "ISFVSN": "2.0", "INPUTS": [ { "NAME": "speed", "TYPE": "float", "DEFAULT": 0.8, "MIN": 0.0, "MAX": 3.0 }, ... ] }*/ strict JSON metadata header (all keys MUST be double-quoted uppercase like "INPUTS", "NAME", "TYPE", "DEFAULT", "MIN", "MAX" — never use "parameters").
  2. Include 6 to 8 float INPUT parameters (always include "speed" with DEFAULT 0.6~1.0 and "hueShift", plus musical pulse/intensity/geometry controls). Do NOT define "reverse", "blackCut", or "outputGain" (those are injected automatically by the FFGL host wrapper).
  3. SAFETY & COMFORT: Do NOT create harsh high-frequency strobes or rapid full-screen flashing (avoid fast oscillating blackouts like sin(TIME * 15.0) or abrupt step() flickers). Prefer smooth, hypnotic, musical motion. If you include any "strobe", "flash", or "blink" parameter, its DEFAULT MUST be 0.0 (off by default).
  4. ANTI-WHITEOUT & LAYERING: Keep background areas dark/deep (RGB < 0.05 or pure black 0,0,0) with generous dark negative space so clips stack cleanly via Add/Screen without washing out lower layers. Keep glowIntensity DEFAULT modest (0.4~0.8, MAX <= 1.5) and apply soft highlight compression (e.g. col / (1.0 + col * 0.5)) instead of unbounded additive accumulation that clips to white.
  5. Standard ISF uniforms: RENDERSIZE, TIME, gl_FragCoord, gl_FragColor. Do NOT use external textures or multipass buffers so it compiles cleanly into a single-pass FFGL plugin (.dll).
  6. Avoid syntax errors, undefined functions, or WebGL2-only constructs that fail in standard OpenGL 2.1/3.3/4.1 FFGL compilers.
  7. Output luminance into alpha channel for Layer 3 overlays (gl_FragColor = vec4(col, luma);), or 1.0 for Layer 2 backgrounds.
  8. Keep shaderCode clean and concise (around 70-130 lines) and guideMarkdown concise (under 25 lines) so the JSON response never truncates.

Return a JSON object with:
- "slug": Short PascalCase English title (max 24 chars, e.g., "BrutalistMonolith").
- "shaderCode": Complete raw ISF .fs shader code (no markdown fences).
- "guideMarkdown": Concise Japanese documentation explaining the theme, target layer (${spec.layer}), recommended Resolume blend mode (Add/Screen/Alpha), and parameter mapping table in Markdown.
`;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.85,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          slug: { type: 'STRING' },
          shaderCode: { type: 'STRING' },
          guideMarkdown: { type: 'STRING' }
        },
        required: ['slug', 'shaderCode', 'guideMarkdown']
      }
    }
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  let lastError = null;

  for (let i = 0; i < CONFIG.GEMINI_MODELS.length; i++) {
    const model = CONFIG.GEMINI_MODELS[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    // 上位モデル(先頭)は1回のみ試行し、失敗時は即フォールバックする
    const maxAttempts = (i === 0) ? 1 : 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const response = UrlFetchApp.fetch(url, options);
      const status = response.getResponseCode();
      const body = response.getContentText();

      if (status !== 200) {
        lastError = new Error(`[${model}] Gemini API Error (${status}): ${body}`);
        console.warn(`Attempt ${attempt} (${model}) failed: ${lastError.message}`);
        // 429(レート制限)や503(混雑)は同モデルで粘らず即座に次モデルへフォールバック
        if (status === 429 || status === 503) {
          Utilities.sleep(1000);
          break;
        }
        Utilities.sleep(2000);
        continue;
      }

      try {
        const json = JSON.parse(body);
        const candidate = json.candidates && json.candidates[0];
        if (!candidate || !candidate.content || !candidate.content.parts || !candidate.content.parts[0]) {
          throw new Error(`Empty candidate (finishReason: ${candidate ? candidate.finishReason : 'unknown'})`);
        }
        if (candidate.finishReason === 'MAX_TOKENS') {
          throw new Error('Response truncated due to MAX_TOKENS');
        }
        const text = candidate.content.parts[0].text;
        const parsed = JSON.parse(text);
        if (model !== CONFIG.GEMINI_MODELS[0]) {
          console.log(`Succeeded with fallback model: ${model}`);
        }
        return parsed;
      } catch (e) {
        lastError = new Error(`[${model}] JSON parse failed on attempt ${attempt}: ${e.message}`);
        console.warn(lastError.message);
        Utilities.sleep(1500);
      }
    }
  }

  throw lastError;
}

/**
 * GitHub REST API でファイルを作成・更新（UTF-8 Base64変換対応）
 */
function pushFileToGitHub(token, filePath, contentText, commitMessage) {
  const url = `https://api.github.com/repos/${CONFIG.GITHUB_OWNER}/${CONFIG.GITHUB_REPO}/contents/${filePath}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };

  let sha = null;
  const getRes = UrlFetchApp.fetch(url + `?ref=${CONFIG.GITHUB_BRANCH}`, {
    method: 'get',
    headers: headers,
    muteHttpExceptions: true
  });
  if (getRes.getResponseCode() === 200) {
    sha = JSON.parse(getRes.getContentText()).sha;
  }

  const encodedContent = Utilities.base64Encode(Utilities.newBlob(contentText, 'text/plain', 'UTF-8').getBytes());

  const payload = {
    message: commitMessage,
    content: encodedContent,
    branch: CONFIG.GITHUB_BRANCH
  };
  if (sha) {
    payload.sha = sha;
  }

  const putRes = UrlFetchApp.fetch(url, {
    method: 'put',
    headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const putStatus = putRes.getResponseCode();
  if (putStatus !== 200 && putStatus !== 201) {
    throw new Error(`GitHub API Error (${putStatus}): ${putRes.getContentText()}`);
  }
}

/**
 * GitHub の TARGET_DIR を確認し、指定カテゴリーの次の連番（3桁ゼロ埋め: 001, 002...）を返す
 */
function getNextCategoryNumber(token, categoryCode) {
  const url = `https://api.github.com/repos/${CONFIG.GITHUB_OWNER}/${CONFIG.GITHUB_REPO}/contents/${CONFIG.TARGET_DIR}?ref=${CONFIG.GITHUB_BRANCH}`;
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    muteHttpExceptions: true
  });

  if (res.getResponseCode() !== 200) {
    return '001';
  }

  const files = JSON.parse(res.getContentText());
  if (!Array.isArray(files)) {
    return '001';
  }

  const pattern = new RegExp(`^${categoryCode}_(\\d+)_.*\\.fs$`);
  let maxNum = 0;

  for (const f of files) {
    const m = f.name && f.name.match(pattern);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) {
        maxNum = n;
      }
    }
  }

  return String(maxNum + 1).padStart(3, '0');
}

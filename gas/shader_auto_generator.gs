/**
 * Resolume Multi-Genre VJ Shader Auto-Generator & GitHub Pusher
 * Target Repo: https://github.com/manabirds/resolume-vj-shaders
 */

const CONFIG = {
  GITHUB_OWNER: 'manabirds',
  GITHUB_REPO: 'resolume-vj-shaders',
  GITHUB_BRANCH: 'main',
  TARGET_DIR: 'shaders/inbox',
  THINKING_LEVEL: 'LOW',     // 'LOW' (高品質・高速・低トークン) / 'MINIMAL' (最速)
  GEMINI_MODELS: [
    'gemini-3.8-flash',      // メイン（最新・高コーディング品質・RPD 20）
    'gemini-3.5-flash',      // フォールバック1
    'gemini-3.5-flash-lite'  // フォールバック2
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
    weight: 20,
    layers: [3, 4],
    prompt: 'Sacred geometry, kaleidoscopic mandala, infinite polygonal tunnel, or glowing wireframe fractal with rich depth and symmetry.'
  },
  {
    code: 'Techno',
    name: 'テクノ（3D光源ブルータリスト・金属ゲート・インダストリアル構造）',
    weight: 15,
    layers: [3, 4],
    prompt: 'Heavy, architectural Techno & Industrial VJ visual using 2.5D SDF normal lighting (orbiting 3D point light, brushed-metal specular highlights, and sharp neon rim edges) or safe <=40-step raymarching (keep camera ray path empty at length(p.xy) < 1.0). Build bold, high-contrast structures: interlocking brutalist monoliths, sliding heavy blast gates, structural wireframe trusses, and rhythmic industrial circuit panels in stark monochrome/gunmetal with vivid laser-red or electric-cyan accents. Avoid empty dark rooms or plain flat gray walls.'
  },
  {
    code: 'Mecha',
    name: 'メカ・マシン（SFリアクター・多重ギア・3D光源メタリック・エネルギーコア）',
    weight: 15,
    layers: [3, 4],
    prompt: 'Flashy, high-detail Sci-Fi Mecha & Reactor Core visual using 2.5D SDF normal lighting (orbiting 3D point light, metallic specular highlights, and neon rim light) or lightweight 3D raymarching (<= 40 steps, camera outside at radius >= 4.0). Combine multiple interlocking elements: counter-rotating toothed gears, glowing plasma reactor rings, radial turbine blades, sweeping laser lock-on reticles, and energetic power-surge pulses. Do NOT generate plain empty square grids or dull flat wireframes.'
  },
  {
    code: 'Cyberpunk',
    name: 'EDMフェス＆サイバー（ネオンゲート・対称レーザー・3Dキューブ・光跡リボン）',
    weight: 20,
    layers: [3, 4],
    prompt: 'Mainstage EDM Festival VJ Loop (Ultra / Tomorrowland / EDC LED wall aesthetic) using crisp 2D/2.5D perspective math & thick volumetric neon bloom (avoid Cyberpunk HUDs, thin telemetry lines, or dark empty scenes). Pick ONE high-impact EDM motif: (1) high-speed 3D perspective neon tunnel of glowing hexagon/triangle/diamond gates rushing toward the camera with mirror symmetry, (2) mirror-symmetric X-wing / V-shaped concert laser fans & spotlights with smoky volumetric glow, (3) 3D perspective neon equalizer cubes/bars bouncing on a reflective floor & ceiling, or (4) fast curving warp-speed neon light ribbons flying outward from the center. Use vivid complementary neon palettes (Electric Cyan + Hot Magenta, Laser Red + Deep Blue, or Acid Lime + Violet) on a deep black background with thick, punchy glow.'
  },
  {
    code: 'Abstract',
    name: 'アブストラクト（極彩色プラズマ渦・ネオン流体・オーロラ）',
    weight: 15,
    layers: [2, 4],
    prompt: 'Vibrant, high-saturation, dynamic full-frame abstract motion like swirling neon plasma vortexes, fast-flowing iridescent liquid ribbons, or vivid psychedelic domain-warped aurora waves with strong movement and rich color contrast.'
  },
  {
    code: 'Glitch',
    name: 'グリッチ（ダイナミックRGBシフト・ネオンデータストリーム）',
    weight: 10,
    layers: [3, 4],
    prompt: 'Bold, dynamic full-screen RGB chromatic split waves, fast scrolling neon cyber data-streams, and energetic horizontal slice displacements with strong contrast and clear motion.'
  },
  {
    code: 'Optical',
    name: 'オプティカル（一時停止中）',
    weight: 0,
    layers: [2, 3, 4],
    prompt: 'Op-Art moire interference patterns, kinetic rotating stripes, pendulum waves, or hypnotic Lissajous curves.'
  },
  {
    code: 'Pop',
    name: 'ポップ＆キュート（キャンディ星・ハート・キラキラ・ツヤ感3Dボケ）',
    weight: 10,
    layers: [3, 4],
    prompt: 'Bright, cute, vibrant Pop festival VJ visual with glossy 2.5D candy/jewel 3D lighting (specular highlights & rim glow on SDFs). Combine rich lively layers: plump symmetric hearts (exact cardioid/circle-union SDF), crisp 5-point stars, 4-point twinkling diamond sparkles, colorful pastel/neon bokeh bubbles, and rainbow gradient waves bouncing smoothly. Do NOT generate dim, sparse, or distorted shapes — keep foreground shapes bright, plump, glossy, and joyful.'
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

  // 2. Gemini API で ISF/GLSL シェーダーを生成（高品質・低トークン設定）
  const generated = callGeminiForShader(geminiApiKey, spec);

  // 3. GitHub へ .fs と .md を Push
  pushShaderToGitHub(githubToken, spec, generated);
}

/**
 * Flash Lite (500回/日枠) を使って全ジャンル横断で10本まとめてテスト生成する関数
 * GASエディタから手動で1回実行してください
 */
function generateLiteBatch10() {
  const props = PropertiesService.getScriptProperties();
  const geminiApiKey = props.getProperty('GEMINI_API_KEY');
  const githubToken = props.getProperty('GITHUB_TOKEN');

  if (!geminiApiKey || !githubToken) {
    throw new Error('スクリプトプロパティに GEMINI_API_KEY と GITHUB_TOKEN を設定してください。');
  }

  // 全7ジャンル＋人気ジャンルで10本バランスよく生成
  const sampleOrder = [0, 1, 2, 3, 4, 5, 6, 6, 0, 2];
  let ok = 0;

  for (let idx = 0; idx < sampleOrder.length; idx++) {
    const cat = SHADER_CATEGORIES[sampleOrder[idx] % SHADER_CATEGORIES.length];
    const layer = cat.layers[Math.floor(Math.random() * cat.layers.length)];
    const layerRole = (layer === 2)
      ? 'Layer 2 (Background / Texture): Full-frame atmospheric or organic background visual (alpha = 1.0) that sits cleanly behind logos and foreground geometry without overwhelming the center.'
      : (layer === 3)
        ? 'Layer 3 (Overlay / LED / Lighting effect): Keep a pure black (RGB 0,0,0) background with sharp high-contrast light elements and center framing so it blends cleanly via Add/Screen over Layer 4 visuals and Layer 2 logos.'
        : 'Layer 4 (Main Visual Loop): Full-frame immersive main visual loop with rich depth, strong composition, and luminous aesthetics.';

    const spec = {
      categoryCode: cat.code,
      categoryName: cat.name,
      stylePrompt: cat.prompt,
      layer: layer,
      layerRole: layerRole
    };

    try {
      const generated = callGeminiForShader(geminiApiKey, spec, 'gemini-3.5-flash-lite');
      pushShaderToGitHub(githubToken, spec, generated);
      ok++;
      console.log(`[Batch ${idx + 1}/10] OK: ${cat.code} (${generated.slug})`);
    } catch (e) {
      console.warn(`[Batch ${idx + 1}/10] FAILED (${cat.code}): ${e.message}`);
    }

    if (idx < sampleOrder.length - 1) {
      Utilities.sleep(1500);
    }
  }

  console.log(`generateLiteBatch10 complete: ${ok}/10 succeeded.`);
}

/**
 * 生成済みシェーダーと .md ガイドを GitHub へ Push
 */
function pushShaderToGitHub(githubToken, spec, generated) {
  const timestamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd_HHmm');
  const seqNo = getNextCategoryNumber(githubToken, spec.categoryCode);
  const baseName = `${spec.categoryCode}_${seqNo}_${timestamp}`;

  const shaderPath = `${CONFIG.TARGET_DIR}/${baseName}.fs`;
  const readmePath = `${CONFIG.TARGET_DIR}/${baseName}.md`;
  const guideMarkdown = buildGuideMarkdown(baseName, spec, generated);

  pushFileToGitHub(
    githubToken,
    shaderPath,
    generated.shaderCode,
    `feat(shader): add ${baseName}.fs [${generated.slug} / Layer ${spec.layer}]`,
    true
  );

  pushFileToGitHub(
    githubToken,
    readmePath,
    guideMarkdown,
    `docs(shader): add parameter guide for ${baseName}`,
    true
  );

  console.log(`Successfully pushed: ${shaderPath}`);
}

/**
 * .md ガイドを GAS 側でテンプレート生成（Gemini の出力トークン削減用）
 */
function buildGuideMarkdown(baseName, spec, generated) {
  const blend = spec.layer === 2 ? 'Normal / Alpha' : (spec.layer === 3 ? 'Add / Screen' : 'Add / Lighten / Alpha');
  const lines = [
    `# ${baseName} (${generated.slug})`,
    '',
    `- **ジャンル**: ${spec.categoryName}`,
    `- **推奨レイヤー**: Layer ${spec.layer}（推奨ブレンド: ${blend}）`,
    `- **概要**: ${generated.summary || ''}`,
    '',
    '## パラメーター一覧',
    '| パラメーター | デフォルト | 最小 | 最大 |',
    '| :--- | :---: | :---: | :---: |'
  ];

  const m = generated.shaderCode.match(/\/\*\s*(\{[\s\S]*?\})\s*\*\//);
  if (m) {
    try {
      const meta = JSON.parse(m[1]);
      const inputs = meta.INPUTS || meta.inputs || [];
      for (const p of inputs) {
        const name = p.NAME || p.name || '';
        if (!name) continue;
        lines.push(`| \`${name}\` | ${p.DEFAULT ?? p.default ?? '-'} | ${p.MIN ?? p.min ?? '-'} | ${p.MAX ?? p.max ?? '-'} |`);
      }
    } catch (e) {
      lines.push('| *(ISFメタデータ解析スキップ)* | - | - | - |');
    }
  }

  lines.push('| `reverse` | `false` | - | - |');
  lines.push('| `timeline` | `0.0` | `0.0` | `3600.0` |');
  lines.push('| `blackCut` | `0.02` | `0.0` | `0.6` |');
  lines.push('| `outputGain` | `1.0` | `0.1` | `3.0` |');
  return lines.join('\n');
}

/**
 * 重み付きジャンル抽選とレイヤー選出
 */
function selectShaderSpec() {
  const totalWeight = SHADER_CATEGORIES.reduce((sum, c) => sum + c.weight, 0);
  let roll = Math.random() * totalWeight;
  let chosen = SHADER_CATEGORIES[0];

  for (const cat of SHADER_CATEGORIES) {
    if (cat.weight <= 0) continue;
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
 * 日本時間（JST）に応じてモデル優先順を自動切替
 * - 昼間 (06:00〜20:59): gemini-3.8-flash 優先（高品質・RPD 20枠を節約運用）
 * - 夜間 (21:00〜05:59): gemini-3.5-flash-lite 優先（混雑帯の503による上位枠浪費を防止）
 */
function getModelsForCurrentTime() {
  const hour = parseInt(Utilities.formatDate(new Date(), 'Asia/Tokyo', 'H'), 10);
  if (hour >= 6 && hour < 21) {
    console.log(`Time-based model routing (JST ${hour}:xx Day): prioritizing gemini-3.8-flash`);
    return CONFIG.GEMINI_MODELS;
  }
  console.log(`Time-based model routing (JST ${hour}:xx Night): prioritizing gemini-3.5-flash-lite`);
  return [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash'
  ];
}

/**
 * Gemini API 呼び出し（generateContent / Structured Output）
 */
function callGeminiForShader(apiKey, spec, forcedModel) {
  const prompt = `Expert Resolume Arena 7 (ISF 2.0 / GLSL / FFGL) VJ shader programmer.
Create 1 original ISF 2.0 fragment shader (.fs).
- Style: ${spec.stylePrompt}
- Layer: ${spec.layerRole}
Rules:
1. Start with strict ISF 2.0 JSON: /*{ "ISFVSN": "2.0", "INPUTS": [ { "NAME": "speed", "TYPE": "float", "DEFAULT": 0.8, "MIN": 0.0, "MAX": 3.0 }, ... ] }*/ (double-quoted uppercase keys only, never "parameters").
2. 7-8 rich, meaningful float INPUTS (include "speed" DEFAULT 0.6~1.0 and "hueShift", plus controls for scale/size, density/complexity, glow/specular, pulse, rotation/twist, or lightAngle; do NOT define "reverse", "timeline", "blackCut", or "outputGain").
3. No harsh strobes/flashing; if any "strobe"/"flash"/"blink" param exists, DEFAULT must be 0.0.
4. Anti-whiteout & 3D Depth: dark/black background (RGB < 0.05) with negative space, BOLD bright visible foreground shapes/beams (peak RGB 0.8~1.0, never dim/faint) even at TIME=0 for thumbnails, modest glowIntensity (DEFAULT 0.7~1.0, MAX <= 1.5), soft highlight compression. Where appropriate (Mecha, Techno, Pop, Geometric), use lightweight 2.5D SDF normal lighting (moving 3D point light, specular highlight, rim light) or <=40-step raymarching for rich 3D depth without heavy GPU load.
5. 3D Raymarching camera safety: NEVER place any geometry/cylinder/wall along the camera ray origin! If ro is at (0,0,z), keep length(p.xy) < 1.0 completely EMPTY (never subtract/union a central cylinder at (0,0)), OR orbit camera outside at radius >= 4.0 looking at origin.
6. Single-pass only (RENDERSIZE, TIME, gl_FragCoord, gl_FragColor). Do NOT re-declare uniform RENDERSIZE or TIME. Double-check every variable name and syntax (no typos, no stray labels like "state:", no undeclared variables). Valid OpenGL 2.1/3.3/4.1 GLSL.
7. Layer 3 alpha MUST use max channel: float alpha = clamp(max(col.r, max(col.g, col.b)) * 1.3, 0.0, 1.0); (NEVER use dot() luminance for alpha, which makes blue/red lasers too faint). Layer 2 alpha = 1.0.
8. Keep shaderCode concise (60-130 lines).

Return JSON:
- "slug": Short PascalCase English title (max 24 chars).
- "summary": 1 concise Japanese sentence describing the visual.
- "shaderCode": Raw ISF .fs code (no markdown fences).`;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.85,
      maxOutputTokens: 8192,
      thinkingConfig: { thinkingLevel: CONFIG.THINKING_LEVEL },
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          slug: { type: 'STRING' },
          summary: { type: 'STRING' },
          shaderCode: { type: 'STRING' }
        },
        required: ['slug', 'summary', 'shaderCode']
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
  const models = forcedModel ? [forcedModel] : getModelsForCurrentTime();
  const startedAtMs = Date.now();
  const MAX_ELAPSED_MS = 240000; // GAS 6分上限対策（4分で生成ループを打ち切り）

  for (let i = 0; i < models.length; i++) {
    if (Date.now() - startedAtMs > MAX_ELAPSED_MS) {
      throw lastError || new Error('Gemini API 呼び出しの合計経過時間が上限（240秒）に達しました。');
    }
    const model = models[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const maxAttempts = 1;

    // モデル世代に合わせて generationConfig を構築（thinkingLevel は Gemini 3.x 系のみ付与）
    const genConfig = {
      temperature: 0.85,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: payload.generationConfig.responseSchema
    };
    if (model.indexOf('gemini-3') === 0) {
      genConfig.thinkingConfig = { thinkingLevel: CONFIG.THINKING_LEVEL };
    }
    const modelOptions = {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ contents: payload.contents, generationConfig: genConfig }),
      muteHttpExceptions: true
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let response;
      try {
        response = UrlFetchApp.fetch(url, modelOptions);
      } catch (fetchErr) {
        const safeMsg = String(fetchErr.message || fetchErr).replace(/key=[^&\s]+/g, 'key=***');
        lastError = new Error(`[${model}] Fetch failed: ${safeMsg}`);
        console.warn(`Attempt ${attempt} (${model}) network/timeout error: ${lastError.message}`);
        Utilities.sleep(2000);
        break;
      }

      const status = response.getResponseCode();
      const body = response.getContentText();

      if (status !== 200) {
        lastError = new Error(`[${model}] Gemini API Error (${status}): ${body}`);
        console.warn(`Attempt ${attempt} (${model}) failed: ${lastError.message}`);
        if (status === 404 || status === 429 || status === 503) {
          Utilities.sleep(1500);
          break;
        }
        Utilities.sleep(1000);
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
        Utilities.sleep(500);
      }
    }
  }

  throw lastError;
}

/**
 * リトライ付き UrlFetchApp ラッパー（Address unavailable 等の一時エラー対策）
 */
function fetchWithRetry(url, options, maxRetries) {
  const retries = maxRetries || 3;
  let lastErr = null;
  for (let i = 1; i <= retries; i++) {
    try {
      return UrlFetchApp.fetch(url, options);
    } catch (e) {
      lastErr = e;
      console.warn(`Fetch attempt ${i}/${retries} failed: ${e.message}`);
      if (i < retries) Utilities.sleep(2000 * i);
    }
  }
  throw lastErr;
}

/**
 * GitHub REST API でファイルを作成・更新（UTF-8 Base64変換・リトライ対応）
 */
function pushFileToGitHub(token, filePath, contentText, commitMessage, skipExistingCheck) {
  const url = `https://api.github.com/repos/${CONFIG.GITHUB_OWNER}/${CONFIG.GITHUB_REPO}/contents/${filePath}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };

  let sha = null;
  if (!skipExistingCheck) {
    const getRes = fetchWithRetry(url + `?ref=${CONFIG.GITHUB_BRANCH}`, {
      method: 'get',
      headers: headers,
      muteHttpExceptions: true
    }, 3);
    if (getRes.getResponseCode() === 200) {
      sha = JSON.parse(getRes.getContentText()).sha;
    }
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

  const putRes = fetchWithRetry(url, {
    method: 'put',
    headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  }, 3);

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
  const res = fetchWithRetry(url, {
    method: 'get',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    muteHttpExceptions: true
  }, 3);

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

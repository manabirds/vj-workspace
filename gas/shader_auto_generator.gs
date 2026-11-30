/**
 * Resolume Multi-Genre VJ Shader Auto-Generator & GitHub Pusher
 * Target Repo: https://github.com/manabirds/resolume-vj-shaders
 */

const CONFIG = {
  GITHUB_OWNER: 'manabirds',
  GITHUB_REPO: 'resolume-vj-shaders',
  GITHUB_BRANCH: 'main',
  TARGET_DIR: 'shaders/inbox',
  PENDING_JOB_KEY: 'PENDING_INTERACTION_JOB',
  SERVICE_TIER: 'standard',  // 'standard' (安定) / 'flex' (50%半額だが混雑・制限時はUNAVAILABLEになりやすい)
  THINKING_LEVEL: 'low',     // 'low' で思考トークン消費を抑えつつ高品質を維持
  GEMINI_MODELS: [
    'gemini-3.8-flash',      // 最優先（高品質・混雑に強い・background & flex対応）
    'gemini-3.5-flash-lite'  // フォールバック（超高速・flex対応）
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
    name: 'テクノ（ブルータリスト・モノクロ構造・インダストリアル）',
    weight: 15,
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
    weight: 10,
    layers: [3, 4],
    prompt: 'Controlled digital glitch blocks, CRT scanline interference, chromatic aberration bars, or fragmented data streams (keep motion readable and non-seizure inducing).'
  },
  {
    code: 'Optical',
    name: 'オプティカル（モアレ干渉・リサージュ・キネティック）',
    weight: 10,
    layers: [2, 3, 4],
    prompt: 'Op-Art moire interference patterns, kinetic rotating stripes, pendulum waves, or hypnotic Lissajous curves.'
  },
  {
    code: 'Pop',
    name: 'ポップ＆キュート（ハート・星・雪・パーティクル・鳥・蝶・猫）',
    weight: 15,
    layers: [3, 4],
    prompt: 'Playful, stylish Pop / Kawaii neon VJ visual using clean 2D GLSL SDFs. Pick ONE distinct motif from: floating glowing hearts, twinkling 5-point stars, drifting sparkle/bokeh particles, gentle falling snowflakes, flapping butterfly silhouettes, flying bird silhouettes, or cute neon cat face/ears silhouette. Keep dark negative space for clean Layer 3/4 compositing.'
  }
];

/**
 * メイン実行関数（トリガーに登録する関数）
 * 非同期2フェーズ方式:
 *   1. 前回投入したジョブが完了していれば回収して GitHub へ Push
 *   2. 次の生成ジョブを background=true & service_tier=flex で投入して即終了（1〜3秒）
 */
function generateAndPushVJShader() {
  const props = PropertiesService.getScriptProperties();
  const geminiApiKey = props.getProperty('GEMINI_API_KEY');
  const githubToken = props.getProperty('GITHUB_TOKEN');

  if (!geminiApiKey || !githubToken) {
    throw new Error('スクリプトプロパティに GEMINI_API_KEY と GITHUB_TOKEN を設定してください。');
  }

  // 1. 保留中のジョブがあれば結果を確認・回収
  const pendingRaw = props.getProperty(CONFIG.PENDING_JOB_KEY);
  if (pendingRaw) {
    let pendingJob = null;
    try {
      pendingJob = JSON.parse(pendingRaw);
    } catch (e) {
      pendingJob = null;
    }

    if (!pendingJob || !pendingJob.id) {
      console.warn(`Invalid PENDING_INTERACTION_JOB value ("${pendingRaw}"). Clearing and continuing.`);
      props.deleteProperty(CONFIG.PENDING_JOB_KEY);
    } else {
      const res = fetchShaderJobResult(geminiApiKey, pendingJob);

      if (res.state === 'pending') {
        console.log(`Job still running (${pendingJob.id}, status=${res.status}). Will collect on next run.`);
        return;
      }

      if (res.state === 'completed') {
        pushShaderToGitHub(githubToken, pendingJob.spec, res.generated);
      } else {
        console.warn(`Previous job did not complete (${pendingJob.id}, state=${res.state}, detail=${res.detail}). Resetting queue.`);
      }
      props.deleteProperty(CONFIG.PENDING_JOB_KEY);
    }
  }

  // 2. 次のジョブをバックグラウンド投入して即終了
  const spec = selectShaderSpec();
  console.log(`Selected Spec: ${JSON.stringify(spec)}`);

  const newJob = submitShaderJob(geminiApiKey, spec);
  props.setProperty(CONFIG.PENDING_JOB_KEY, JSON.stringify(newJob));
  console.log(`Submitted background job: ${newJob.id} (model=${newJob.model}, tier=${newJob.tier})`);
}

/**
 * 保留中のジョブの結果だけを回収して GitHub へ Push する（手動回収用）
 */
function collectPendingShader() {
  const props = PropertiesService.getScriptProperties();
  const geminiApiKey = props.getProperty('GEMINI_API_KEY');
  const githubToken = props.getProperty('GITHUB_TOKEN');
  const pendingRaw = props.getProperty(CONFIG.PENDING_JOB_KEY);

  if (!pendingRaw) {
    console.log('No pending job.');
    return;
  }

  const pendingJob = JSON.parse(pendingRaw);
  const res = fetchShaderJobResult(geminiApiKey, pendingJob);
  if (res.state === 'pending') {
    console.log(`Still running: ${pendingJob.id} (status=${res.status})`);
    return;
  }

  if (res.state === 'completed') {
    pushShaderToGitHub(githubToken, pendingJob.spec, res.generated);
  } else {
    console.warn(`Job failed: ${pendingJob.id} (${res.detail})`);
  }
  props.deleteProperty(CONFIG.PENDING_JOB_KEY);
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
  lines.push('| `blackCut` | `0.10` | `0.0` | `0.6` |');
  lines.push('| `outputGain` | `0.85` | `0.1` | `2.0` |');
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
 * Interactions API で非同期バックグラウンドジョブを投入（待ち時間ほぼゼロ）
 */
function submitShaderJob(apiKey, spec) {
  const prompt = `Expert Resolume Arena 7 (ISF 2.0 / GLSL / FFGL) VJ shader programmer.
Create 1 original ISF 2.0 fragment shader (.fs).
- Style: ${spec.stylePrompt}
- Layer: ${spec.layerRole}
Rules:
1. Start with strict ISF 2.0 JSON: /*{ "ISFVSN": "2.0", "INPUTS": [ { "NAME": "speed", "TYPE": "float", "DEFAULT": 0.8, "MIN": 0.0, "MAX": 3.0 }, ... ] }*/ (double-quoted uppercase keys only, never "parameters").
2. 6-8 float INPUTS (include "speed" DEFAULT 0.6~1.0 and "hueShift"; do NOT define "reverse", "blackCut", or "outputGain").
3. No harsh strobes/flashing; if any "strobe"/"flash"/"blink" param exists, DEFAULT must be 0.0.
4. Anti-whiteout: dark/black background (RGB < 0.05) with negative space, modest glowIntensity (DEFAULT 0.4~0.8, MAX <= 1.5), soft highlight compression.
5. Single-pass only (RENDERSIZE, TIME, gl_FragCoord, gl_FragColor). Valid OpenGL 2.1/3.3/4.1 GLSL (no external textures/multipass/WebGL2-only syntax).
6. Layer 3 alpha = luma; Layer 2 alpha = 1.0.
7. Keep shaderCode concise (60-130 lines).

Return JSON:
- "slug": Short PascalCase English title (max 24 chars).
- "summary": 1 concise Japanese sentence describing the visual.
- "shaderCode": Raw ISF .fs code (no markdown fences).`;

  const url = 'https://generativelanguage.googleapis.com/v1beta/interactions';
  let lastError = null;

  for (let i = 0; i < CONFIG.GEMINI_MODELS.length; i++) {
    const model = CONFIG.GEMINI_MODELS[i];
    const tiers = (CONFIG.SERVICE_TIER === 'flex') ? ['flex', 'standard'] : ['standard'];

    for (const tier of tiers) {
      const payload = {
        model: model,
        input: prompt,
        background: true,
        generation_config: {
          temperature: 0.85,
          max_output_tokens: 16384,
          thinking_level: CONFIG.THINKING_LEVEL
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              slug: { type: 'string' },
              summary: { type: 'string' },
              shaderCode: { type: 'string' }
            },
            required: ['slug', 'summary', 'shaderCode']
          }
        }
      };
      if (tier !== 'standard') {
        payload.service_tier = tier;
      }

      const res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        headers: {
          'x-goog-api-key': apiKey,
          'Api-Revision': '2026-05-20'
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });

      const status = res.getResponseCode();
      const body = res.getContentText();

      if (status === 200 || status === 201) {
        const json = JSON.parse(body);
        if (!json.id) {
          throw new Error(`Missing interaction id in response: ${body}`);
        }
        return {
          id: json.id,
          model: model,
          tier: tier,
          spec: spec,
          submittedAt: new Date().toISOString()
        };
      }

      lastError = new Error(`[${model}/${tier}] Interactions API Error (${status}): ${body}`);
      console.warn(lastError.message);
      if (status !== 429 && status !== 503) {
        break;
      }
      Utilities.sleep(300);
    }
  }

  throw lastError;
}

/**
 * Interactions API でバックグラウンドジョブの結果を非ブロッキング取得
 */
function fetchShaderJobResult(apiKey, job) {
  const url = `https://generativelanguage.googleapis.com/v1beta/interactions/${job.id}`;
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'x-goog-api-key': apiKey,
      'Api-Revision': '2026-05-20'
    },
    muteHttpExceptions: true
  });

  const code = res.getResponseCode();
  const body = res.getContentText();

  if (code !== 200) {
    return { state: 'failed', status: String(code), detail: body };
  }

  const json = JSON.parse(body);
  const status = json.status || 'unknown';

  if (status === 'in_progress' || status === 'queued') {
    return { state: 'pending', status: status };
  }

  if (status !== 'completed') {
    return { state: 'failed', status: status, detail: JSON.stringify(json.error || json) };
  }

  let outputText = json.output_text || '';
  if (!outputText && Array.isArray(json.outputs)) {
    for (let i = json.outputs.length - 1; i >= 0; i--) {
      if (json.outputs[i] && json.outputs[i].text) {
        outputText = json.outputs[i].text;
        break;
      }
    }
  }

  if (!outputText) {
    return { state: 'failed', status: status, detail: `Empty outputs: ${body.slice(0, 600)}` };
  }

  try {
    const parsed = JSON.parse(outputText);
    if (!parsed.shaderCode || !parsed.slug) {
      return { state: 'failed', status: status, detail: 'Missing shaderCode or slug in JSON output' };
    }
    return { state: 'completed', generated: parsed };
  } catch (e) {
    return { state: 'failed', status: status, detail: `JSON parse failed: ${e.message}` };
  }
}

/**
 * GitHub REST API でファイルを作成・更新（UTF-8 Base64変換対応）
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
    const getRes = UrlFetchApp.fetch(url + `?ref=${CONFIG.GITHUB_BRANCH}`, {
      method: 'get',
      headers: headers,
      muteHttpExceptions: true
    });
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

/**
 * 現在APIキーで利用可能なGeminiモデル一覧を取得してログ出力する確認用関数
 */
function listAvailableGeminiModels() {
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('GEMINI_API_KEY');

  if (!apiKey) {
    throw new Error('スクリプトプロパティに GEMINI_API_KEY が設定されていません。');
  }

  // v1beta エンドポイントから全モデルリストを取得（pageSize=100で全件取得）
  const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${apiKey}`;

  const response = UrlFetchApp.fetch(url, {
    method: 'get',
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  const body = response.getContentText();

  if (status !== 200) {
    throw new Error(`ListModels Error (${status}): ${body}`);
  }

  const data = JSON.parse(body);
  const models = data.models || [];

  // テキスト/コード生成（generateContent）に対応しているモデルのみ抽出
  const generativeModels = models.filter(m =>
    m.supportedGenerationMethods && m.supportedGenerationMethods.includes('generateContent')
  );

  console.log(`=== 利用可能な generateContent 対応モデル (${generativeModels.length}件) ===`);

  generativeModels.forEach(m => {
    const cleanId = m.name.replace(/^models\//, '');
    console.log(
      `ID: ${cleanId} | 表示名: ${m.displayName} | 入力上限: ${m.inputTokenLimit} tokens`
    );
  });
}

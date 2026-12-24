// ГИММИ 164.3.90 (аудит, п. 279 и 292): модели Яндекса (Yandex AI Studio, серверы в России) — векторы текстов и описание снимка.
// Ключ и каталог — в секретах функций: YANDEX_AI_API_KEY, YANDEX_FOLDER_ID. Заголовок x-data-logging-enabled: false просит поставщика
// не сохранять запросы. Адреса и вид запросов — по официальной библиотеке yandex-ai-studio-sdk 0.22; вживую не проверено: ключа ещё нет.
const headers = key => ({ Authorization: `Api-Key ${key}`, 'Content-Type': 'application/json', 'x-data-logging-enabled': 'false' });

export class ModelError extends Error {
  /** stop — повторять нет смысла: ключ не подходит или исчерпан предел. */
  constructor(status) { super('model ' + status); this.status = status; this.stop = [401, 403, 429].includes(status); }
}
async function post(url, key, body, timeout, fetcher) {
  let res;
  try { res = await fetcher(url, { method: 'POST', headers: headers(key), body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) }); }
  catch { throw new ModelError(0); /* сеть или тайм-аут; текст ошибки не нужен */ }
  if (!res.ok) throw new ModelError(res.status);
  return res.json();
}

/** Вектор текста: kind 'doc' — желание, 'query' — специализация продавца. */
export async function embed({ key, folder, text, kind, fetcher = fetch }) {
  const data = await post('https://llm.api.cloud.yandex.net/foundationModels/v1/textEmbedding', key,
    { modelUri: `emb://${folder}/text-search-${kind}/latest`, text }, 10000, fetcher);
  const vec = (Array.isArray(data?.embedding) ? data.embedding : []).map(Number);
  if (vec.length < 64 || vec.some(x => !Number.isFinite(x))) throw new ModelError(502);
  return vec;
}

/** Ответ мультимодальной модели на вопрос о снимке (JPEG в base64). */
export async function look({ key, folder, model, image, prompt, fetcher = fetch }) {
  const data = await post('https://ai.api.cloud.yandex.net/v1/chat/completions', key, {
    model: `gpt://${folder}/${model}`, temperature: 0, max_tokens: 500,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } }] }]
  }, 25000, fetcher);
  return String(data?.choices?.[0]?.message?.content || '');
}

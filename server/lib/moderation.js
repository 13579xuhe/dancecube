const DEFAULT_BANNED_WORDS = [
  '加微信',
  '加QQ',
  '加q',
  '加群',
  '代练',
  '外挂',
  '私服',
  '博彩',
  '赌博',
  '裸聊',
  '色情',
  '诈骗',
  '洗钱',
  '出售外挂',
  '刷钻',
  '刷币',
  '免费领',
  '扫码领',
  '点击链接',
  'telegram',
  'whatsapp',
];

const NOISE_RE = /[\s\u200b-\u200f\u202a-\u202e\ufeff._\-*~`'"!@#$%^&()+=[\]{}|\\:;,.?/<>，。！？、；：“”‘’（）【】《》…·]/g;

export function normalizeModerationText(value) {
  return String(value ?? '').toLowerCase().replace(NOISE_RE, '');
}

export function normalizeBannedWords(words) {
  if (!Array.isArray(words)) return [];
  const seen = new Set();
  const result = [];
  for (const item of words) {
    const word = String(item ?? '').trim().slice(0, 50);
    if (!word) continue;
    const key = normalizeModerationText(word);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(word);
    if (result.length >= 500) break;
  }
  return result;
}

export function findViolation(content, words) {
  const text = normalizeModerationText(content);
  if (!text) return '';
  for (const word of normalizeBannedWords(words)) {
    const key = normalizeModerationText(word);
    if (key && text.includes(key)) return word;
  }
  return '';
}

export { DEFAULT_BANNED_WORDS };

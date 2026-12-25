// Canlı zəng: Soniox nitqi mətnə çevirir, Anam agentin üzünü göstərir. Əsas açarlar serverdən çıxmır,
// telefon yalnız qısamüddətli açar alır. Açar yoxdursa və ya xəta olsa, zəng əvvəlki kimi (telefonun eşitməsi, avatarsız) davam edir.
import { Fail } from "./ai.mjs";
const SX = () => process.env.SONIOX_API_KEY || "", AN = () => process.env.ANAM_API_KEY || "";
const MODEL = () => process.env.SONIOX_MODEL || "stt-rt-v6";
// Avatar dəqiqə ilə ödənilir: unudulmuş zəng bu müddətdən sonra özü bağlanır (1-30 dəqiqə)
const maxSecs = () => Math.min(1800, Math.max(60, Number(process.env.AVATAR_MAX_SECONDS) || 600));
const err = { stt: "", avatar: "" };
export const liveState = () => ({ stt: { on: !!SX(), err: SX() ? err.stt : "" }, avatar: { on: !!AN(), err: AN() ? err.avatar : "" } });

async function api(kind, url, key, body) {
  const who = kind === "stt" ? "Soniox" : "Anam"; let r;
  try { r = await fetch(url, { method: body ? "POST" : "GET", signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
  catch { err[kind] = `${who} xidmətinə qoşulmaq olmadı`; throw new Fail(err[kind]); }
  const d = await r.json().catch(() => null);
  if (r.ok && d) { err[kind] = ""; return d; }
  console.error(who.toLowerCase(), r.status);
  err[kind] = r.status === 401 ? `${who} açarı yanlışdır` : r.status === 402 ? `${who} balansı bitib` : r.status === 403 ? `${who} açarının və ya planının buna icazəsi yoxdur` : r.status === 429 ? `${who} limiti dolub və ya məşğuldur` : `${who} cavab vermədi (${r.status})`;
  throw new Fail(err[kind]);
}

// Telefon bu cavabla birbaşa Soniox-a qoşulur. Şirkət və komanda adları lüğət kimi verilir ki, düzgün yazılsın.
export async function listenKey(terms) {
  if (!SX()) throw new Fail("Serverdə SONIOX_API_KEY yoxdur");
  const d = await api("stt", "https://api.soniox.com/v1/auth/temporary-api-key", SX(), { usage_type: "transcribe_websocket", expires_in_seconds: 120, single_use: true, max_session_duration_seconds: 3600 });
  if (!d.api_key) throw new Fail("Soniox açar vermədi");
  return { url: "wss://stt-rt.soniox.com/transcribe-websocket", key: d.api_key, protocols: ["soniox-api-key", d.api_key], expires: d.expires_at || null,
    config: { model: MODEL(), audio_format: "pcm_s16le", sample_rate: 16000, num_channels: 1, language_hints: ["az"], enable_endpoint_detection: true, context: { terms: [...new Set(terms.filter(Boolean))].slice(0, 60) } } };
}

const sexOf = (a) => { const t = `${a.description || ""} ${(a.displayTags || []).join(" ")}`; return /\b(woman|female|lady|girl)\b/i.test(t) ? "q" : /\b(man|male|gentleman|guy)\b/i.test(t) ? "k" : ""; };
let list = null, listAt = 0; // şəkil linkləri vaxtı bitəndir, ona görə siyahı 20 dəqiqə saxlanır
export async function faces() {
  if (!AN()) throw new Fail("Serverdə ANAM_API_KEY yoxdur");
  if (list?.length && Date.now() - listAt < 1_200_000) return list;
  const d = await api("avatar", "https://api.anam.ai/v1/avatars?perPage=100&renderStyle=realistic", AN());
  list = (d.data || []).filter((a) => /^[\w-]{8,64}$/.test(a.id || "")).map((a) => ({ id: a.id, name: [a.displayName, a.variantName].filter(Boolean).join(" · ").slice(0, 60) || "Avatar", sex: sexOf(a), img: a.portraitImageUrl || a.imageUrl || "", model: a.activeVersion || "" }));
  listAt = Date.now(); return list;
}
// Seçilmiş üz varsa o, yoxdursa agentin cinsindən hələ tutulmamış üz. Nəticə hər zəngdə eynidir.
export function pickFace(all, agents, who) {
  const taken = new Set(agents.map((a) => a.face).filter(Boolean));
  for (const a of agents) {
    let f = a.face && all.find((x) => x.id === a.face);
    if (!f) { const same = all.filter((x) => x.sex === a.sex), pool = same.length ? same : all; f = pool.find((x) => !taken.has(x.id)) || pool[a.id.charCodeAt(0) % (pool.length || 1)]; if (f) taken.add(f.id); }
    if (a.id === who) return f || null;
  }
  return null;
}
// Üz yalnız serverin göndərdiyi səsi oxuyur (audio passthrough): söz Claude-dan, səs ElevenLabs-dan gəlir
export async function avatarKey(agents, who) {
  const f = pickFace(await faces(), agents, who);
  if (!f) throw new Fail("Anam hesabında avatar tapılmadı");
  const open = (secs) => api("avatar", "https://api.anam.ai/v1/auth/session-token", AN(), { clientLabel: "agent-office", expiresInSeconds: 120, maxSessions: 1, personaConfig: { avatarId: f.id, ...(f.model ? { avatarModel: f.model } : {}), enableAudioPassthrough: true, maxSessionLengthSeconds: secs } });
  // Pulsuz planda söhbət 3 dəqiqə ilə məhduddur: uzun müddət qəbul olunmasa, qısası istənir
  let secs = maxSecs(), d; try { d = await open(secs); } catch (e) { if (secs <= 180 || /yanlışdır|bitib|limiti/.test(e.message)) throw e; secs = 180; d = await open(secs); }
  if (!d.sessionToken) throw new Fail("Anam açar vermədi");
  return { token: d.sessionToken, face: { id: f.id, name: f.name, img: f.img }, maxSecs: secs, audio: { encoding: "pcm_s16le", sampleRate: 24000, channels: 1 } };
}

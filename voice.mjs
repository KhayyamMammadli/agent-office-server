// ElevenLabs səsləri. Açar yoxdursa və ya xəta olsa, app telefonun öz səsi ilə davam edir.
import { Fail } from "./ai.mjs";
const API = "https://api.elevenlabs.io", key = () => process.env.ELEVENLABS_API_KEY || "";
const MODELS = () => [...new Set([process.env.ELEVENLABS_MODEL || "eleven_v4_turbo", "eleven_v3"])];
let blocked = 0; // plan çatmırsa, hər cümlədə ElevenLabs gözlənilmir
let trouble = "", list = null, listAt = 0, loading = null, libOff = 0;
export const voiceState = () => (key() ? { on: true, err: trouble } : { on: false, err: "" });
export const guessSex = (name) => (/^(musa|isa|mustafa|murtuza|rza|ata|baba|ağa|zöhrab|orxan|nurlan|elgün)$/i.test(name) ? "k" : /([aə]|aysu|nigar|gül|gün|nur|aytən|nərmin|sevinc|günel|aygün|könül|arzu|sevil|ayşən|gülnar|nuray|aysel|leyli|lalə)$/i.test(name) ? "q" : "k");

function explain(status, d) {
  const x = d?.detail || {}, code = String(x.status || x.code || x.type || ""), msg = String(x.message || (typeof x === "string" ? x : ""));
  if (/quota|credit/i.test(code + msg)) return "ElevenLabs krediti bitib";
  if (/missing_permissions/.test(code) || /permission/i.test(msg)) return "ElevenLabs açarına Text to Speech və Voices (read) icazəsi lazımdır";
  if (status === 401) return "ElevenLabs açarı yanlışdır";
  if (status === 429) return "ElevenLabs məşğuldur, bir az sonra yoxla";
  return `ElevenLabs cavab vermədi (${status})`;
}
async function el(path, body, n = 0) {
  let r; try { r = await fetch(API + path, { method: body ? "POST" : "GET", signal: AbortSignal.timeout(25_000), headers: { "xi-api-key": key(), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
  catch { throw Object.assign(new Fail("ElevenLabs-a qoşulmaq olmadı"), { code: 0 }); }
  if (r.ok) return r;
  if (r.status === 409 && n < 3) { await new Promise((k) => setTimeout(k, 500 * (n + 1))); return el(path, body, n + 1); } // eyni səs iki sorğuda birdən qoşulanda
  const d = await r.json().catch(() => ({})); console.error("elevenlabs", r.status, JSON.stringify(d).slice(0, 300));
  throw Object.assign(new Fail(explain(r.status, d)), { code: r.status });
}
const sexOf = (g) => (g === "female" ? "q" : g === "male" ? "k" : "");
const nameSex = (n) => (/qad[ıi]n|female|woman/i.test(n || "") ? "q" : /ki[şs]i|\bmale|\bman\b/i.test(n || "") ? "k" : guessSex(String(n || "").trim().split(/\s+/)[0]));
const isAz = (v) => /^az/i.test(v.labels?.language || v.language || "") || (v.verified_languages || []).some((l) => /^az/i.test(l.language || ""));
// Sıra: Azərbaycan dilinin öz səsləri, sonra hesabdakı səslər, sonra kitabxanadakı türk səsləri
async function load() {
  const own = (await (await el("/v2/voices?page_size=100&include_total_count=false")).json()).voices || [];
  const out = own.map((v) => ({ id: v.voice_id, name: v.name, sex: sexOf(v.labels?.gender) || nameSex(v.name), az: isAz(v), lib: false, rank: isAz(v) ? 0 : 2 }));
  if (Date.now() - libOff > 300_000) {
    const q = ["az", "tr"].flatMap((l) => ["female", "male"].map((g) => [l, g]));
    const got = await Promise.all(q.map(async ([l, g]) => { try { return ((await (await el(`/v1/shared-voices?page_size=12&language=${l}&gender=${g}`)).json()).voices || []).map((v) => ({ id: v.voice_id, name: v.name, sex: sexOf(v.gender) || sexOf(g), az: l === "az", lib: true, rank: l === "az" ? 1 : 3 })); } catch { return []; } }));
    out.push(...got.flat());
  }
  const seen = new Set();
  list = out.filter((v) => /^\w{8,40}$/.test(v.id || "") && v.sex && !seen.has(v.id) && seen.add(v.id)).map((v) => ({ ...v, name: String(v.name || "Səs").split(" - ")[0].slice(0, 40) })).sort((a, b) => a.rank - b.rank);
  listAt = Date.now(); return list;
}
export async function voices() {
  blocked = 0;
  if (!key()) throw new Fail("Serverdə ELEVENLABS_API_KEY yoxdur");
  if (list?.length && Date.now() - listAt < 3_600_000) return list;
  loading ||= load().finally(() => { loading = null; });
  try { return await loading; } catch (e) { trouble = e.message; throw e; }
}
// Hər agentə öz cinsindən ayrı səs: seçilmiş səs varsa o, yoxdursa sıradakı boş səs
export function assign(all, agents, who) {
  const taken = new Set(agents.map((a) => a.voice).filter(Boolean));
  for (const a of agents) {
    let v = a.voice && all.find((x) => x.id === a.voice);
    if (!v) { const same = all.filter((x) => x.sex === a.sex); v = same.find((x) => !taken.has(x.id)) || same[a.id.charCodeAt(0) % (same.length || 1)] || all[0]; if (v) taken.add(v.id); }
    if (a.id === who) return v || null;
  }
  return null;
}
const cache = new Map(); // təkrar cümlələr (salamlaşma) üçün kredit xərclənmir
// pcm: canlı avatar üçün xam səs (16 bit, 24 kHz, mono)
export async function speech(agents, who, text, pcm) {
  text = String(text || "").trim().slice(0, 800); if (!text) throw new Fail("Mətn boşdur");
  if (Date.now() < blocked) throw new Fail(trouble);
  for (let round = 0; round < 2; round++) {
    const v = assign(await voices(), agents, who);
    if (!v) { trouble = "ElevenLabs hesabında səs yoxdur. My Voices-ə qadın və kişi səsi əlavə et."; throw new Fail(trouble); }
    const k = v.id + (pcm ? "|pcm|" : "|") + text; if (cache.has(k)) return cache.get(k);
    let last;
    for (const model_id of MODELS()) {
      try {
        const r = await el(`/v1/text-to-speech/${v.id}?output_format=${pcm ? "pcm_24000" : "mp3_44100_64"}`, { text, model_id, language_code: "az" });
        const type = (r.headers.get("content-type") || "").split(";")[0], out = { voice: v.name, type: pcm ? "audio/pcm" : /^audio\/[\w-]+$/.test(type) ? type : "audio/mpeg", audio: Buffer.from(await r.arrayBuffer()).toString("base64") };
        if (!pcm || text.length < 120) cache.set(k, out); if (cache.size > 40) cache.delete(cache.keys().next().value);
        trouble = ""; return out;
      } catch (e) { last = e; if (![400, 422].includes(e.code)) break; }
    }
    // Pulsuz planda kitabxana səsləri API ilə bağlıdır: yalnız hesabın öz səsləri ilə bir də yoxlanır
    if (v.lib && [400, 401, 402, 403].includes(last.code) && !/krediti|icazəsi|yanlışdır/.test(last.message)) {
      list = list.filter((x) => !x.lib);
      // Plan alınandan sonra kitabxana tez açılsın: 5 dəqiqəyə yenidən yoxlanır, öz səsi yoxdursa dərhal
      if (list.length) { libOff = Date.now(); listAt = Date.now() - 3_300_000; continue; }
      trouble = "Bu səslər üçün ElevenLabs-da Starter planı lazımdır"; list = null; blocked = Date.now() + 120_000; throw new Fail(trouble);
    }
    trouble = last.message; throw last;
  }
  throw new Fail("Səs alınmadı");
}

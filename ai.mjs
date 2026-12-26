// AI provayderləri. Xəta mətnləri birbaşa founderə göstərilir.
export class Fail extends Error {}
export const providers = () => ({ claude: Boolean(process.env.ANTHROPIC_API_KEY), openai: Boolean(process.env.OPENAI_API_KEY) });
const MAX_TOKENS = 6000, TIMEOUT = 150_000;
let sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const setSleep = (f) => { sleep = f; };

let webOff = 0; // Console-da veb axtarışı bağlıdırsa, 10 dəqiqədən bir yenidən yoxlanır
export const webState = () => (!process.env.ANTHROPIC_API_KEY || process.env.WEB_SEARCH === "off" || Date.now() - webOff < 600_000 ? "off" : "on");
const NO_WEB = "\n\nBu sorğuda internetə çıxış yoxdur. Yoxlamadığın saytı yoxlanmış kimi göstərmə.";

async function claudeCall(model, system, messages, tools) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(tools ? 280_000 : TIMEOUT),
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: MAX_TOKENS, system, messages, ...(tools ? { tools } : {}) })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(String(d?.error?.message || r.status)), { status: r.status });
  return d;
}
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
// Son alət nəticəsindən sonrakı mətn cavabdır; əvvəlki "indi axtarıram" kimi cümlələr atılır
export function readAnswer(content) {
  let cut = -1; content.forEach((b, i) => { if (/_tool_result$/.test(b.type)) cut = i; });
  const texts = (list) => list.filter((b) => b.type === "text"), join = (l) => l.map((b) => b.text).join("");
  let used = texts(content.slice(cut + 1)); if (!join(used).trim()) used = texts(content);
  const src = new Map(), add = (url, title) => { if (/^https?:\/\/[^\s()]+$/.test(url || "") && !src.has(url)) src.set(url, String(title || "").replace(/[\[\]\n]/g, " ").trim().slice(0, 90)); };
  for (const b of used) for (const c of b.citations || []) add(c.url, c.title);
  for (const b of content) if (b.type === "web_fetch_tool_result" && b.content?.type === "web_fetch_result") add(b.content.url, b.content.content?.title);
  const list = [...src].slice(0, 10).map(([u, t]) => `- [${t && t !== host(u) ? `${t} (${host(u)})` : host(u)}](${u})`);
  return join(used).trim() + (list.length ? `\n\n**Mənbələr**\n${list.join("\n")}` : "");
}
async function claude(system, prompt, { lead, web, image, onSearch, noWeb = NO_WEB }) {
  const user = { role: "user", content: image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } }, { type: "text", text: prompt }] : prompt };
  const model = (lead && process.env.CLAUDE_LEAD_MODEL) || process.env.CLAUDE_MODEL || "claude-haiku-5-5";
  if (!web || webState() === "off") { const d = await claudeCall(model, system + (webState() === "off" ? NO_WEB : noWeb), [user]); return readAnswer(d.content || []); }
  const tools = [{ type: "web_search_20250305", name: "web_search", max_uses: web }, { type: "web_fetch_20250910", name: "web_fetch", max_uses: web, max_content_tokens: 12_000, citations: { enabled: true } }];
  const messages = [user], all = [];
  try {
    for (let i = 0; i < 5; i++) {
      const d = await claudeCall(model, system, messages, tools);
      all.push(...(d.content || [])); onSearch?.(d.usage?.server_tool_use?.web_search_requests || 0);
      if (d.stop_reason !== "pause_turn") break;
      messages.splice(1, 1, { role: "assistant", content: [...all] });
    }
  } catch (e) {
    if ([400, 403].includes(e.status) && /web.?(search|fetch)|tool/i.test(e.message)) {
      webOff = Date.now(); console.error("web", e.message.slice(0, 200));
      return claude(system, prompt, { lead, image });
    }
    throw e;
  }
  return readAnswer(all);
}
async function openai(system, prompt) {
  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT),
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-5-mini", instructions: system, input: prompt, max_output_tokens: MAX_TOKENS * 2, store: false })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(String(d?.error?.message || r.status)), { status: r.status });
  return (d.output || []).flatMap((x) => x.content || []).filter((x) => x.type === "output_text").map((x) => x.text).join("");
}

// Canlı zəng: mətn yazıldıqca onText-ə gəlir. Haiku 5.5 standart olaraq cavabdan əvvəl düşünür, danışıqda bu söndürülür.
let noThink = true;
export async function askLive({ lead, image, system, prompt, max = 700, onText }) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Fail("Serverdə Claude açarı yoxdur");
  const model = process.env.CLAUDE_TALK_MODEL || (lead && process.env.CLAUDE_LEAD_MODEL) || process.env.CLAUDE_MODEL || "claude-haiku-5-5";
  for (let i = 0; ; i++) {
    let out = "", stop = "";
    try {
      const off = noThink && /haiku-5-5/.test(model);
      const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(45_000), headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: off ? max : max + 3000, stream: true, ...(off ? { thinking: { type: "disabled" } } : {}), system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } }, { type: "text", text: prompt }] : prompt }] }) });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw Object.assign(new Error(String(d?.error?.message || r.status)), { status: r.status }); }
      const dec = new TextDecoder(); let buf = "";
      for await (const c of r.body) { buf += dec.decode(c, { stream: true }); let k; while ((k = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, k); buf = buf.slice(k + 1); if (!l.startsWith("data:")) continue; let e; try { e = JSON.parse(l.slice(5)); } catch { continue; }
        if (e.type === "content_block_delta" && e.delta?.type === "text_delta") { out += e.delta.text; onText(e.delta.text); } else if (e.type === "message_delta") stop = e.delta?.stop_reason || stop; else if (e.type === "error") throw Object.assign(new Error(e.error?.message || "stream"), { status: 529 }); } }
      if (out.trim()) return { text: out, cut: stop === "max_tokens" }; throw new Error("boş cavab");
    } catch (e) {
      console.error("ai live", e.status || e.name, String(e.message).slice(0, 200));
      if (out) return { text: out, cut: true }; // başlanmış cavab təkrar oxunmasın
      if (e.status === 400 && /thinking/i.test(e.message) && noThink) { noThink = false; continue; }
      if (/credit|balance|quota|billing/i.test(e.message)) throw new Fail("Claude hesabının krediti bitib. Balansı artır və yenidən cəhd et.");
      if ([401, 403].includes(e.status)) throw new Fail("Claude açarı etibarsızdır. Render-də yenilə.");
      if (i >= 1 || [400, 404, 413].includes(e.status)) throw new Fail("Claude hazırda cavab vermir. Bir az sonra yenidən cəhd et."); await sleep(500);
    }
  }
}

export async function ask({ brain, lead, web, noWeb, image, system, prompt, onCall, onSearch }) {
  const has = providers();
  const order = [brain === "openai" ? "openai" : "claude", brain === "openai" ? "claude" : "openai"].filter((k) => has[k]);
  if (!order.length) throw new Fail("Serverdə AI açarı yoxdur. Render-də ANTHROPIC_API_KEY əlavə et.");
  let last = "";
  for (const name of order) {
    const title = name === "claude" ? "Claude" : "OpenAI";
    for (let i = 0; i < 3; i++) {
      if (i) await sleep(i * 6000);
      try {
        onCall?.();
        const out = (await (name === "claude" ? claude(system, prompt, { lead, web, noWeb, image, onSearch }) : openai(system + NO_WEB, prompt))).trim();
        if (out) return out;
        last = `${title} boş cavab qaytardı.`;
      } catch (e) {
        console.error("ai", name, e.status || e.name, String(e.message).slice(0, 200));
        if (/credit|balance|quota|billing/i.test(e.message)) { last = `${title} hesabının krediti bitib. Balansı artır və yenidən cəhd et.`; break; }
        if (e.status === 401 || e.status === 403) { last = `${title} açarı etibarsızdır. Render-də yenilə.`; break; }
        if (e.status === 404) { last = `${title} modeli tapılmadı. Render-də model adını yoxla.`; break; }
        if (e.status === 400 || e.status === 413) { last = `${title} sorğunu qəbul etmədi: ${String(e.message).slice(0, 140)}`; break; }
        last = e.name === "TimeoutError" ? `${title} cavabı çox gecikdi. Yenidən cəhd et.` : `${title} hazırda cavab vermir. Bir az sonra yenidən cəhd et.`;
      }
    }
  }
  throw new Fail(last);
}

// Bir böyük cavab (dizayn): kod modeli ilə, alətsiz
export async function make({ system, prompt, max = 12_000, onCall }) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Fail("Dizayn üçün serverdə Claude açarı lazımdır");
  let model = process.env.CLAUDE_DESIGN_MODEL || process.env.CLAUDE_CODE_MODEL || "claude-sonnet-5-6"; const small = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
  for (let i = 0; ; i++) {
    try {
      onCall?.();
      const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(280_000), headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model, max_tokens: max + 4000, system, messages: [{ role: "user", content: prompt }] }) });
      const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(String(d?.error?.message || r.status)), { status: r.status });
      const t = (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim(); if (t) return t; throw new Error("boş cavab");
    } catch (e) {
      console.error("make", e.status || e.name, String(e.message).slice(0, 200));
      if (e.status === 404 && model !== small) { model = small; continue; }
      if (/credit|balance|quota|billing/i.test(e.message)) throw new Fail("Claude hesabının krediti bitib. Balansı artır və yenidən cəhd et.");
      if ([400, 401, 403, 413].includes(e.status)) throw new Fail(`Claude sorğunu qəbul etmədi: ${String(e.message).slice(0, 140)}`);
      if (i >= 2) throw new Fail("Claude hazırda cavab vermir. Bir az sonra yenidən cəhd et."); await sleep((i + 1) * 6000);
    }
  }
}

/* Kod işi: Claude alətlərlə addım-addım işləyir. Xərc limiti var ki, ilişmiş iş krediti yeməsin. */
const BUDGET = () => Number(process.env.CODE_BUDGET) || 1_500_000, STEPS = 70;
export async function toolLoop({ system, prompt, tools, run, finished, onUsage }) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Fail("Kod yazmaq üçün serverdə Claude açarı lazımdır");
  let model = process.env.CLAUDE_CODE_MODEL || "claude-sonnet-5-6", spent = 0, idle = 0;
  const messages = [{ role: "user", content: [{ type: "text", text: prompt }] }];
  for (let n = 0; n < STEPS; n++) {
    let d; const last = messages.at(-1).content.at(-1);
    for (let i = 0; ; i++) {
      last.cache_control = { type: "ephemeral" };
      try {
        const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(280_000), headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model, max_tokens: 14_000, system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], tools, messages }) });
        d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(String(d?.error?.message || r.status)), { status: r.status }); break;
      } catch (e) {
        console.error("code", e.status || e.name, String(e.message).slice(0, 200)); const small = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
        if (e.status === 404 && model !== small) { model = small; continue; }
        if (/credit|balance|quota|billing/i.test(e.message)) throw new Fail("Claude hesabının krediti bitib. Balansı artır və yenidən cəhd et.");
        if ([400, 401, 403, 413].includes(e.status)) throw new Fail(`Claude sorğunu qəbul etmədi: ${String(e.message).slice(0, 140)}`);
        if (i >= 3) throw new Fail("Claude hazırda cavab vermir. Bir az sonra yenidən cəhd et."); await sleep((i + 1) * 8000);
      } finally { delete last.cache_control; }
    }
    const u = d.usage || {}; spent += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * .1 + (u.output_tokens || 0) * 5; onUsage?.(u);
    messages.push({ role: "assistant", content: d.content?.length ? d.content : [{ type: "text", text: "..." }] });
    const calls = (d.content || []).filter((c) => c.type === "tool_use"), out = [];
    for (const c of calls) { let text, bad = false; if (d.stop_reason === "max_tokens" && c === calls.at(-1)) { text = "Cavab uzun oldu və kəsildi, bu çağırış icra olunmadı. Faylı hissə-hissə yaz: əvvəl write_file, sonra edit_file."; bad = true; } else try { text = String(await run(c.name, c.input || {})); } catch (e) { if (!(e instanceof Fail) || e.status === 401 || e.status === 403) throw e; text = e.message; bad = true; } out.push({ type: "tool_result", tool_use_id: c.id, content: text.slice(0, 30_000) || "boş", ...(bad ? { is_error: true } : {}) }); }
    if (finished()) return;
    if (spent > BUDGET()) throw new Fail("İş nəzərdə tutulandan böyük çıxdı və xərc limiti doldu. Onu daha kiçik hissəyə böl.");
    if (!calls.length) { if (++idle > 2) throw new Fail("Agent işi bitirə bilmədi. Tapşırığı daha konkret yaz."); out.push({ type: "text", text: "Davam et. İş hazırdırsa, finish alətini çağır." }); }
    if (n === STEPS - 12) out.push({ type: "text", text: "Az addım qalıb: işi yekunlaşdır və finish çağır." });
    messages.push({ role: "user", content: out });
  }
  throw new Fail("Agent işi vaxtında bitirmədi. Tapşırığı daha kiçik hissəyə böl.");
}

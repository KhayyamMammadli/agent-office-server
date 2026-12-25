// AI provayderləri. Xəta mətnləri birbaşa founderə göstərilir.
export class Fail extends Error {}
export const providers = () => ({ claude: Boolean(process.env.ANTHROPIC_API_KEY), openai: Boolean(process.env.OPENAI_API_KEY) });
const MAX_TOKENS = 5000, TIMEOUT = 150_000;
let sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const setSleep = (f) => { sleep = f; };

async function claude(system, prompt, lead) {
  const model = (lead && process.env.CLAUDE_LEAD_MODEL) || process.env.CLAUDE_MODEL || "claude-haiku-5-5";
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(TIMEOUT),
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: MAX_TOKENS, system, messages: [{ role: "user", content: prompt }] })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(String(d?.error?.message || r.status)), { status: r.status });
  return (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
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

export async function ask({ brain, lead, system, prompt, onCall }) {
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
        const out = (await (name === "claude" ? claude : openai)(system, prompt, lead)).trim();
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

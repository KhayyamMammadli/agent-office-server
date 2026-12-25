// Layihəyə əlavə olunan linkin oxunması və GitHub.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Fail } from "./ai.mjs";
const clip = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n) + "…" : s; };
export const repoOf = (l) => { const m = /github\.com\/([\w.-]+)\/([\w.-]+)/i.exec(l || ""); return m ? `${m[1]}/${m[2].replace(/\.git$/, "")}` : null; };

export function isPrivate(ip) {
  ip = ip.toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  if (isIP(ip) === 6) return !/^[23]/.test(ip); // yalnız qlobal unicast
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
}
export async function publicUrl(u) {
  const url = new URL(u);
  if (!/^https?:$/.test(url.protocol) || url.username || (url.port && !["80", "443"].includes(url.port))) throw new Error("ünvan");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!ips.length || ips.some((x) => isPrivate(x.address))) throw new Error("daxili ünvan");
  return url;
}
async function body(r, max = 1_500_000) { const out = []; let n = 0; for await (const c of r.body || []) { out.push(c); if ((n += c.length) > max) break; } return Buffer.concat(out).toString("utf8"); }
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };
export function htmlText(h) {
  const title = clip((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h) || [])[1]?.trim(), 200);
  const text = h.replace(/<(script|style|svg|noscript|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/&(#39|\w+);/g, (m, k) => ENT[k] ?? " ").replace(/\s+/g, " ").trim();
  return { title, text };
}
export async function gh(path, token, { method = "GET", data, raw } = {}) {
  return fetch(`https://api.github.com${path}`, { method, signal: AbortSignal.timeout(20_000), headers: { accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "user-agent": "agent-office", "x-github-api-version": "2022-11-28", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
}
// {ctx, err}: ctx komandaya gedir, err founderə göstərilir
export async function readSource(link, token) {
  if (!link) return {};
  const repo = repoOf(link);
  try {
    if (repo) {
      const r = await gh(`/repos/${repo}`, token);
      if (!r.ok) return { err: r.status === 404 ? "Repo tapılmadı və ya bağlıdır. Bağlı repo üçün Ayarlarda GitHub-ı qoş." : r.status === 401 ? "GitHub açarı etibarsızdır. Ayarlarda yenilə." : `GitHub oxunmadı (${r.status}).` };
      const d = await r.json(), [c, m] = await Promise.all([gh(`/repos/${repo}/contents/`, token), gh(`/repos/${repo}/readme`, token, { raw: true })]);
      const files = c.ok ? (await c.json()).map((f) => f.name + (f.type === "dir" ? "/" : "")).join(", ") : "";
      return { ctx: `GitHub repo ${repo}. Təsvir: ${d.description || "yoxdur"}. Əsas dil: ${d.language || "məlum deyil"}.\nKök qovluq: ${clip(files, 1200)}\nREADME:\n${m.ok ? clip(await m.text(), 6000) : "yoxdur"}` };
    }
    let url = /^https?:/i.test(link) ? link : `https://${link}`, r;
    for (let i = 0; i < 5; i++) {
      r = await fetch(await publicUrl(url), { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; AgentOffice)" } });
      if (r.status < 300 || r.status >= 400 || !r.headers.get("location")) break;
      url = new URL(r.headers.get("location"), url).href;
    }
    if (!r.ok) return { err: `Link açılmadı (${r.status}). Komanda yalnız sənin təsvirinlə işləyir.` };
    const { title, text } = htmlText(await body(r));
    return { ctx: `Sayt: ${link}\nBaşlıq: ${title}\nMətn: ${clip(text, 6000)}`, err: text.length < 80 ? "Saytda oxuna bilən mətn az idi. Komanda əsasən sənin təsvirinlə işləyir." : "" };
  } catch (e) { console.error("source", e.message); return { err: "Link açılmadı. Komanda yalnız sənin təsvirinlə işləyir." }; }
}
export async function createIssue(repo, token, title, text) {
  const r = await gh(`/repos/${repo}/issues`, token, { method: "POST", data: { title, body: text } });
  if (r.status !== 201) throw new Fail([403, 404, 410].includes(r.status) ? "GitHub açarının bu repoda issue yaratmaq icazəsi yoxdur." : `GitHub cavab vermədi (${r.status}).`);
  return (await r.json()).html_url;
}

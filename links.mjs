// Founderin qoşduğu iş platformaları. Açarlar şifrəli saxlanır, agentlərə və app-ə heç vaxt göndərilmir.
import { Fail } from "./ai.mjs";
import { publicUrl } from "./source.mjs";
const B = ["authorization", "Bearer "];
export const KINDS = {
  render: { name: "Render", base: "https://api.render.com/v1", auth: B, check: "/services?limit=1" },
  supabase: { name: "Supabase", base: "https://api.supabase.com/v1", auth: B, check: "/projects" },
  vercel: { name: "Vercel", base: "https://api.vercel.com", auth: B, check: "/v9/projects?limit=1" },
  netlify: { name: "Netlify", base: "https://api.netlify.com/api/v1", auth: B, check: "/sites?per_page=1" },
  cloudflare: { name: "Cloudflare", base: "https://api.cloudflare.com/client/v4", auth: B, check: "/user/tokens/verify" },
  resend: { name: "Resend", base: "https://api.resend.com", auth: B, check: "/domains" },
  figma: { name: "Figma", base: "https://api.figma.com/v1", auth: ["x-figma-token", ""], check: "/me" }
};
// Ünvan platformanın öz ünvanından kənara çıxa bilməz
export function target(base, path) {
  const b = new URL(base), root = b.pathname.replace(/\/$/, "");
  if (!/^\/([^/\\]|$)/.test(path || "") || /[\\\r\n]|%2e|%2f|%5c/i.test(path)) throw new Fail("Ünvan düzgün deyil");
  const u = new URL(root + path, b.origin);
  if (u.origin !== b.origin || !(u.pathname + "/").startsWith(root + "/")) throw new Fail("Ünvan platformadan kənardır");
  return u;
}
export async function api(link, key, path, { method = "GET", data, max = 300_000 } = {}) {
  const k = KINDS[link.kind], u = target(k ? k.base : link.base, path), [h, pre] = k ? k.auth : [link.header || "authorization", link.header && link.header !== "authorization" ? "" : "Bearer "];
  if (u.protocol !== "https:") throw new Fail("Yalnız https ünvanı olar");
  let r; try { if (!k) await publicUrl(u.href); r = await fetch(u, { method, redirect: "manual", signal: AbortSignal.timeout(30_000), headers: { accept: "application/json", "user-agent": "agent-office", [h]: pre + key, ...(data !== undefined ? { "content-type": "application/json" } : {}) }, ...(data !== undefined ? { body: JSON.stringify(data) } : {}) }); }
  catch (e) { throw e instanceof Fail ? e : new Fail(`${link.name} ünvanına qoşulmaq olmadı`); }
  const text = (await r.text()).slice(0, max).split(key).join("***"); let json = null; try { json = JSON.parse(text); } catch {}
  return { ok: r.ok, status: r.status, text, json };
}
export const why = (name, r, need) => new Fail(r.status === 401 ? `${name} açarı etibarsızdır` : r.status === 403 ? `${name} açarının icazəsi çatmır${need ? ": " + need : ""}` : r.status === 402 ? `${name} ödəniş tələb edir` : r.status === 429 ? `${name} limiti dolub, bir az sonra yoxla` : `${name} cavab vermədi (${r.status})${r.json?.message ? ": " + String(r.json.message).slice(0, 160) : ""}`);
export async function check(link, key) {
  const k = KINDS[link.kind], r = await api(link, key, k ? k.check : "/");
  // Tək layihə üçün yaradılmış Supabase açarı siyahını oxuya bilməyə bilər, bu normaldır
  if (r.status === 401 || (k && !r.ok && !(link.kind === "supabase" && r.status === 403))) throw why(link.name, r);
}
// Agentin oxuya bilməyəcəyi ünvanlar: cavabında açar və parol ola bilər
export const SECRET_PATH = /env|secret|api.?key|token|credential|password|private|webhook|connection|billing|invoice/i;

/* Render */
export async function renderList(link, key) {
  const r = await api(link, key, "/services?limit=100"); if (!r.ok) throw why("Render", r, "Services oxumaq");
  return (r.json || []).map((x) => x.service || x).filter((s) => /^srv-\w+$/.test(s.id || "")).map((s) => ({ id: s.id, name: s.name, info: [s.type, s.branch].filter(Boolean).join(", "), url: s.serviceDetails?.url || "", auto: s.autoDeploy === "yes" }));
}
export async function renderDeploy(link, key, id, commitId) {
  const r = await api(link, key, `/services/${id}/deploys`, { method: "POST", data: commitId ? { commitId } : {} }); if (!r.ok) throw why("Render", r, "Deploys: Run");
  return r.json?.id ? r.json : { id: "", status: "queued" };
}
export async function renderLatest(link, key, id) { const r = await api(link, key, `/services/${id}/deploys?limit=10`); if (!r.ok) throw why("Render", r, "Deploys oxumaq"); return (r.json || []).map((x) => x.deploy || x); }

/* Supabase */
export async function supaList(link, key) {
  const r = await api(link, key, "/projects"); if (r.status === 403) return []; if (!r.ok) throw why("Supabase", r);
  return (r.json || []).map((p) => ({ id: p.ref || p.id, name: p.name, info: [p.region, p.status === "ACTIVE_HEALTHY" ? "" : p.status].filter(Boolean).join(", ") }));
}
const SCHEMA = `select c.table_schema||'.'||c.table_name as t, string_agg(c.column_name||' '||c.data_type||case when c.is_nullable='NO' then ' not null' else '' end, ', ' order by c.ordinal_position) as cols from information_schema.columns c where c.table_schema not in ('pg_catalog','information_schema','auth','storage','vault','realtime','extensions','graphql','graphql_public','supabase_migrations','net','cron','pgsodium') group by 1 order by 1 limit 150`;
export async function supaSchema(link, key, ref) {
  const r = await api(link, key, `/projects/${ref}/database/query/read-only`, { method: "POST", data: { query: SCHEMA } }); if (!r.ok) throw why("Supabase", r, "Database oxumaq");
  return (Array.isArray(r.json) ? r.json : r.json?.result || []).map((x) => `${x.t}: ${x.cols}`).join("\n") || "Cədvəl yoxdur";
}
export async function supaRun(link, key, ref, sql) { safeSql(sql); const r = await api(link, key, `/projects/${ref}/database/query`, { method: "POST", data: { query: sql } }); if (!r.ok) throw why("Supabase", r, "Database yazmaq"); }
// Məlumat itirən əmrlər həm yazılanda, həm işə salınanda rədd olunur
export function safeSql(sql) {
  const s = String(sql || "").replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");
  if (!s.trim()) throw new Fail("SQL boşdur"); if (s.length > 30_000) throw new Fail("SQL çox uzundur");
  if (/\btruncate\b|\bdelete\s+from\b|\bdrop\s+(?!policy|trigger|index|constraint|default|not\s+null)\w+|\bdo\s*(\$|language|')|\bexecute\s+(?!function|procedure|on)|\b(alter|create|drop)\s+(role|user|database|system)\b|\bset\s+(session|local)?\s*(role|authorization)\b|\bcopy\b|\bthen\s+delete\b|\bdisable\s+row\s+level\b|\bbypassrls\b/i.test(s)) throw new Fail("Bu SQL məlumat silə və ya qorunmanı söndürə bilər, ona görə icazə verilmir");
  if (s.split(";").some((q) => /^\s*update\s/i.test(q) && !/\bwhere\b/i.test(q))) throw new Fail("Şərtsiz UPDATE bütün sətirləri dəyişər, ona görə icazə verilmir");
  return sql;
}

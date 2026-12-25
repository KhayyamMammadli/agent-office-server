// Agent repoda işləyir: faylları oxuyur, dəyişikliyi yaddaşda yığır, sonra ayrıca budaqda pull request açılır.
// Əsas budağa heç vaxt birbaşa yazılmır; birləşdirməni yalnız founder edir.
import { Fail, toolLoop } from "./ai.mjs";
import { gh } from "./source.mjs";
const clip = (s, n) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n) + "\n[qısaldıldı]" : s; };
const NEED = "Tokenə Contents və Pull requests üçün yazmaq icazəsi ver (Ayarlar → Platformalar → GitHub).";
export async function git(repo, token, path, o) {
  const r = await gh(`/repos/${repo}${path}`, token, o), d = await r.json().catch(() => null);
  if (r.ok) return d;
  throw Object.assign(new Fail(r.status === 401 ? "GitHub açarı etibarsızdır. Platformalarda yenilə." : r.status === 403 ? (/rate limit/i.test(d?.message || "") ? "GitHub limiti dolub, bir az sonra yenidən cəhd et." : `GitHub açarının bu işə icazəsi yoxdur. ${NEED}`) : r.status === 404 ? `GitHub-da tapılmadı və ya açarın bu repoya girişi yoxdur. ${NEED}` : `GitHub cavab vermədi (${r.status})${d?.message ? ": " + String(d.message).slice(0, 160) : ""}`), { status: r.status });
}
export async function repos(token) {
  const r = await gh("/user/repos?per_page=100&sort=pushed", token); if (!r.ok) throw new Fail(r.status === 401 ? "GitHub açarı etibarsızdır" : `GitHub cavab vermədi (${r.status})`);
  return (await r.json()).map((x) => ({ id: x.full_name, name: x.full_name, info: [x.private ? "bağlı" : "açıq", x.language].filter(Boolean).join(", ") }));
}
export function safePath(p, write) {
  p = String(p || "").replace(/^\.?\//, "");
  if (!p || p.length > 240 || /[\0\\]/.test(p) || p.split("/").some((x) => !x || x === "." || x === ".." || x.toLowerCase() === ".git")) throw new Fail("Fayl yolu düzgün deyil");
  const name = p.split("/").pop().toLowerCase();
  if ((/^\.env/.test(name) && !/example|sample|template/.test(name)) || /\.(pem|p12|pfx|keystore|jks)$|^id_(rsa|ed25519)/.test(name)) throw new Fail("Məxfi fayla toxunmaq olmaz");
  if (write && /^\.github\/(workflows|actions)\//i.test(p)) throw new Fail("GitHub Actions faylını agent dəyişə bilməz, founder özü etməlidir");
  return p;
}
const T = (name, description, properties, required = Object.keys(properties)) => ({ name, description, input_schema: { type: "object", properties, required } });
const S = { type: "string" };
const TOOLS = [
  T("list_files", "Repodakı faylların siyahısı. prefix ilə qovluğu daralt.", { prefix: S }, []),
  T("read_file", "Faylı oxu. Uzun fayl üçün from (sətir nömrəsi) ver.", { path: S, from: { type: "integer" } }, ["path"]),
  T("search", "Fayllarda mətn axtar (böyük-kiçik hərf fərqi yoxdur). prefix ilə qovluğu daralt.", { text: S, prefix: S }, ["text"]),
  T("write_file", "Yeni fayl yarat və ya faylı tam yenidən yaz.", { path: S, content: S }),
  T("edit_file", "Mövcud faylda bir hissəni dəyiş. old faylda yalnız bir dəfə rast gəlməlidir.", { path: S, old: S, new: S }),
  T("delete_file", "Faylı bu budaqda sil.", { path: S }),
  T("finish", "İş bitəndə çağır. summary founder üçün Azərbaycan dilindədir.", { title: S, summary: S, how_to_test: S })
];
// extra: [{tool, run}] — baza sxemi, SQL təklifi və digər platformalar
export async function work({ repo, token, base, branch, prompt, system, extra = [], step, stop, onUsage }) {
  const info = await git(repo, token, ""), main = base || info.default_branch, from = branch || main;
  let head; try { head = (await git(repo, token, `/git/ref/heads/${from}`)).object.sha; } catch (e) { if (e.status === 409) throw new Fail("Repo boşdur. GitHub-da README faylı ilə yarat."); throw e; }
  const commit = await git(repo, token, `/git/commits/${head}`), tree = await git(repo, token, `/git/trees/${commit.tree.sha}?recursive=1`);
  const files = new Map(tree.tree.filter((x) => x.type === "blob").map((x) => [x.path, x])), cache = new Map(), change = new Map();
  const orig = async (p) => { const f = files.get(p); if (!f) return null; if (!cache.has(p)) { if (f.size > 400_000) throw new Fail("Fayl çox böyükdür"); const b = Buffer.from((await git(repo, token, `/git/blobs/${f.sha}`)).content, "base64"); cache.set(p, b.includes(0) ? null : b.toString("utf8")); } const t = cache.get(p); if (t === null) throw new Fail("Mətn faylı deyil"); return t; };
  const get = async (p) => (change.has(p) ? change.get(p) : orig(p));
  const all = (pre) => [...new Set([...files.keys(), ...change.keys()])].filter((p) => change.get(p) !== null && p.startsWith(String(pre || "").replace(/^\.?\//, ""))).sort();
  let done = null;
  const run = async (name, i) => {
    if (stop()) throw new Stopped();
    const x = extra.find((e) => e.tool.name === name); if (x) return x.run(i);
    if (name === "list_files") { const l = all(i.prefix).filter((p) => !/(^|\/)(node_modules|dist|build|vendor|\.next)\//.test(p)); step(i.prefix ? `${i.prefix} qovluğuna baxır` : "Faylların siyahısına baxır"); return l.slice(0, 600).join("\n") + (l.length > 600 ? `\n... və daha ${l.length - 600} fayl. prefix ilə daralt.` : "") || "Fayl yoxdur"; }
    if (name === "search") { const q = String(i.text || "").toLowerCase(); if (!q) throw new Fail("Mətn boşdur"); step("Kodda axtarır"); const c = all(i.prefix).filter((p) => !/(^|\/)(node_modules|dist|build|vendor)\/|\.(png|jpe?g|webp|gif|ico|woff2?|ttf|pdf|zip|lock|map|svg)$|package-lock/.test(p) && (files.get(p)?.size || 0) < 120_000), use = c.slice(0, 120), out = [];
      for (let k = 0; k < use.length && out.length < 60; k += 10) (await Promise.all(use.slice(k, k + 10).map(async (p) => { try { return [p, await get(p)]; } catch (e) { if (e.status) throw e; return [p, ""]; } }))).forEach(([p, t]) => String(t || "").split("\n").forEach((l, n) => { if (out.length < 60 && l.toLowerCase().includes(q)) out.push(`${p}:${n + 1}: ${l.trim().slice(0, 200)}`); }));
      return (out.join("\n") || "Tapılmadı") + (c.length > use.length ? `\nYalnız ilk ${use.length} fayla baxıldı, prefix ilə daralt.` : ""); }
    if (name === "finish") { if (!change.size) throw new Fail("Hələ heç bir fayl dəyişməyib"); done = { title: clip(i.title, 100).split("\n")[0], summary: clip(i.summary, 2500), test: clip(i.how_to_test, 1200) }; return "Qəbul olundu"; }
    const p = safePath(i.path, name !== "read_file");
    if (name === "read_file") { const t = await get(p); if (t === null) throw new Fail("Fayl yoxdur"); step(`Oxuyur: ${p}`); const l = t.split("\n"), a = Math.max(1, i.from || 1); let o = "", n = a; for (; n <= l.length && o.length < 24_000; n++) o += l[n - 1].slice(0, 2000) + "\n"; return o + (n <= l.length ? `[davamı var, from=${n}]` : ""); }
    if (name === "write_file") { if (String(i.content).length > 200_000) throw new Fail("Fayl çox böyükdür"); change.set(p, String(i.content ?? "")); step(`Yazır: ${p}`); return "Yazıldı"; }
    if (name === "edit_file") { const t = await get(p); if (t === null) throw new Fail("Fayl yoxdur"); const n = i.old ? t.split(i.old).length - 1 : 0; if (n !== 1) throw new Fail(n ? `Bu mətn faylda ${n} dəfə var, daha uzun hissə ver` : "Bu mətn faylda tapılmadı"); change.set(p, t.replace(i.old, () => i.new)); step(`Dəyişir: ${p}`); return "Dəyişdi"; }
    if (name === "delete_file") { if (!files.has(p) && !change.has(p)) throw new Fail("Fayl yoxdur"); if (files.has(p)) change.set(p, null); else change.delete(p); step(`Silir: ${p}`); return "Silindi"; }
    throw new Fail("Belə alət yoxdur");
  };
  await toolLoop({ system, prompt: `Repo: ${repo}. Budaq: ${from}. ${info.description || ""}\nKök fayllar: ${all("").filter((p) => !p.includes("/")).slice(0, 60).join(", ")}\n\n${prompt}`, tools: [...TOOLS, ...extra.map((e) => e.tool)], run, finished: () => !!done, onUsage });
  if (stop()) throw new Stopped();
  const list = []; for (const [p, t] of change) { const o = files.has(p) ? await orig(p).catch(() => "") : null; if (o === t) continue; const a = new Set((o || "").split("\n")), b = new Set((t || "").split("\n")); list.push({ path: p, kind: o === null ? "new" : t === null ? "del" : "edit", add: (t || "").split("\n").filter((l) => l.trim() && !a.has(l)).length, del: (o || "").split("\n").filter((l) => l.trim() && !b.has(l)).length, before: o, after: t }); }
  if (!list.length) throw new Fail("Agent heç bir dəyişiklik etmədi");
  return { ...done, main, head, treeSha: commit.tree.sha, files: list };
}
export class Stopped extends Error {}
export async function publish({ repo, token, res, branch, isNew, pr, author }) {
  const tree = [];
  for (const f of res.files) tree.push({ path: f.path, mode: "100644", type: "blob", sha: f.after === null ? null : (await git(repo, token, "/git/blobs", { method: "POST", data: { content: Buffer.from(f.after).toString("base64"), encoding: "base64" } })).sha });
  const t = await git(repo, token, "/git/trees", { method: "POST", data: { base_tree: res.treeSha, tree } });
  const c = await git(repo, token, "/git/commits", { method: "POST", data: { message: `${res.title}\n\nHazırlayan: ${author} (Agent Office)`, tree: t.sha, parents: [res.head] } });
  if (isNew) await git(repo, token, "/git/refs", { method: "POST", data: { ref: `refs/heads/${branch}`, sha: c.sha } }); else await git(repo, token, `/git/refs/heads/${branch}`, { method: "PATCH", data: { sha: c.sha, force: false } });
  if (pr) return { sha: c.sha, ...pr };
  const p = await git(repo, token, "/pulls", { method: "POST", data: { title: res.title, head: branch, base: res.main, body: `${res.summary}\n\n### Necə yoxlamalı\n${res.test}\n\n---\n${author} hazırlayıb · Agent Office` } });
  return { sha: c.sha, pr: p.number, url: p.html_url };
}
export async function ci(repo, token, sha) {
  try { const l = (await git(repo, token, `/actions/runs?head_sha=${sha}&per_page=20`)).workflow_runs || []; if (!l.length) return "none"; return l.some((r) => r.status !== "completed") ? "run" : l.every((r) => ["success", "skipped", "neutral"].includes(r.conclusion)) ? "ok" : "bad"; } catch { return ""; }
}

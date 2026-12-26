// Agent Office serveri. /api ünvanları bağlı telefonun açarını və ya ehtiyat OFFICE_TOKEN kodunu tələb edir.
import { createServer } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { gzipSync } from "node:zlib";
import { openStore } from "./store.mjs";
import { providers } from "./ai.mjs";
import { start, flush, view, tag, waitChange, perform, listVoices, sayText, options, liveStart, liveNext, listen, listFaces, openAvatar, isBusy, news, designOf, plugin, knownDevice, pair, unpair, Fail } from "./engine.mjs";

const TOKEN = process.env.OFFICE_TOKEN || "";
const port = Number(process.env.PORT || 3000);
if (TOKEN.length < 16) { console.error("OFFICE_TOKEN ən azı 16 simvol olmalıdır"); process.exit(1); }

if (process.env.RENDER && !process.env.DATABASE_URL) { console.error("DATABASE_URL yoxdur: Render-də fayl qalmır, məlumat itərdi"); process.exit(1); }

let used = 0; // founderin son sorğusu
const sha = (s) => createHash("sha256").update(s).digest(), want = sha(TOKEN);
const given = (req) => String(req.headers.authorization || "").replace(/^Bearer /, "");
const authorized = (req) => { const h = sha(given(req)); return timingSafeEqual(h, want) || knownDevice(h.toString("hex")); };
// Yanlış kod cəhdləri: bütün server üçün dəqiqədə 30-dan sonra yanlış cəhdlər gözlədilir; düzgün kod həmişə keçir
let bad = 0; setInterval(() => { bad = 0; }, 60_000).unref();

async function readBody(req, limit = 40_000) {
  const out = []; let n = 0;
  for await (const c of req) { if ((n += c.length) > limit) throw Object.assign(new Fail("Məlumat çox böyükdür"), { status: 413 }); out.push(c); }
  try { const d = JSON.parse(Buffer.concat(out).toString("utf8") || "{}"); if (d && typeof d === "object") return d; } catch {}
  throw Object.assign(new Fail("Sorğu oxunmadı"), { status: 400 });
}

async function handle(req, res) {
  const cors = req.url.startsWith("/api/plugin/") ? { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-max-age": "600" } : {};
  if (req.method === "OPTIONS" && cors["access-control-max-age"]) { res.writeHead(204, cors); return res.end(); }
  const send = (status, body) => {
    let data = Buffer.from(JSON.stringify(body)); const h = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...cors };
    if (data.length > 1400 && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) { data = gzipSync(data); h["content-encoding"] = "gzip"; }
    res.writeHead(status, h); res.end(data);
  };
  const url = new URL(req.url, "http://x"), at = `${req.method} ${url.pathname}`;
  if (at === "GET /health") return send(200, { ok: true });
  if (at === "POST /api/pair") {
    if (authorized(req)) return send(200, { ok: true });
    if (!/^[0-9a-f]{64}$/.test(given(req))) return send(400, { ok: false, error: "Telefon açarı yanlışdır" });
    if (await pair(sha(given(req)).toString("hex"))) return send(200, { ok: true });
    return send(409, { ok: false, code: "TAKEN", error: "Server başqa telefona bağlıdır" });
  }
  // Figma plugini: öz açarı var, yalnız hazır dizaynları oxuyur
  if (cors["access-control-max-age"]) {
    const r = await plugin(at, sha(given(req)).toString("hex"), req.method === "POST" ? await readBody(req) : {}, url.searchParams.get("id"));
    if (!r) { if (++bad > 30) await new Promise((k) => setTimeout(k, 3000)); return send(401, { ok: false, error: "Bağlantı kodu yanlışdır və ya vaxtı keçib" }); }
    return send(200, { ok: true, ...r });
  }
  if (!authorized(req)) { if (++bad > 30) await new Promise((r) => setTimeout(r, 3000)); return send(401, { ok: false, code: "UNAUTHORIZED", error: "Giriş kodu yanlışdır" }); }
  used = Date.now();
  if (at === "GET /api/state") {
    const t = url.searchParams.get("tag") || "";
    if (t) { await waitChange(t, 25_000); if (t === tag()) return send(200, { ok: true, tag: t }); }
    return send(200, { ok: true, tag: tag(), state: view() });
  }
  if (at === "GET /api/news") return send(200, { ok: true, ...(await news(Number(url.searchParams.get("after")) || 0, url.searchParams.get("wait") ? 25_000 : 0)) });
  if (at === "GET /api/design") return send(200, { ok: true, ...designOf(String(url.searchParams.get("id") || "")) });
  if (at === "POST /api/unpair") { await unpair(sha(given(req)).toString("hex")); return send(200, { ok: true }); }
  if (at === "POST /api/act") {
    const d = await readBody(req, 600_000);
    const result = await perform(String(d.act || ""), d.data);
    return send(200, { ok: true, result: result ?? null, tag: tag(), state: view() });
  }
  if (at === "POST /api/diag") { const d = await readBody(req); console.log("zəng", String(d.m || "").replace(/[^\w@. -]/g, "").slice(0, 1200)); return send(200, { ok: true }); }
  if (at === "GET /api/options") return send(200, { ok: true, list: await options({ repos: "repos", render: "render", supabase: "supabase" }[url.searchParams.get("kind")] || "repos") });
  if (at === "GET /api/voices") return send(200, { ok: true, voices: await listVoices() });
  if (at === "POST /api/say") { const d = await readBody(req); return send(200, { ok: true, ...(await sayText(String(d.who || ""), d.text, d.pcm === true)) }); }
  if (at === "POST /api/live") return send(200, { ok: true, ...(await liveStart(await readBody(req, 600_000))) });
  if (at === "GET /api/live") return send(200, { ok: true, ...(await liveNext(url.searchParams.get("id"), Number(url.searchParams.get("i")))) });
  if (at === "POST /api/listen") return send(200, { ok: true, ...(await listen((await readBody(req)).alt === true)) });
  if (at === "GET /api/faces") return send(200, { ok: true, ...(await listFaces()) });
  if (at === "POST /api/avatar") { const d = await readBody(req); return send(200, { ok: true, ...(await openAvatar(String(d.who || ""))) }); }
  return send(404, { ok: false, error: "Tapılmadı" });
}

const store = await openStore();
await start(store);
const server = createServer((req, res) => handle(req, res).catch((e) => {
  if (!(e instanceof Fail)) console.error("request", req.method, e.message);
  if (!res.headersSent) res.writeHead(e.status || (e instanceof Fail ? 422 : 500), { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ ok: false, error: e instanceof Fail ? e.message : "Server xətası" }));
}));
server.listen(port, "0.0.0.0", () => console.log(`Agent Office :${port} · baza: ${store.kind} · AI: ${Object.entries(providers()).filter((x) => x[1]).map((x) => x[0]).join(", ") || "yoxdur"}`));

// Render-in pulsuz planı 15 dəqiqə sorğu gəlməyəndə yatır. Server iş gedərkən və son istifadədən sonra 1 saat özünü oyaq saxlayır.
const self = process.env.RENDER_EXTERNAL_URL;
if (self) setInterval(() => { if (isBusy() || Date.now() - used < 3_600_000) fetch(`${self}/health`).catch(() => {}); }, 5 * 60_000).unref();

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, async () => { setTimeout(() => process.exit(1), 8000).unref(); await flush(); await store.close(); process.exit(0); });
process.on("unhandledRejection", (e) => console.error("unhandled", e));

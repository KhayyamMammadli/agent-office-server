import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isPrivate, htmlText, readSource } from "../source.mjs";

const PORT = 34600, base = `http://127.0.0.1:${PORT}`, TOKEN = "sinaq-kodu-1234567890", dir = mkdtempSync(tmpdir() + "/office-");
let child;
async function boot(env = {}) {
  child = spawn(process.execPath, ["--import", "./test/mock.mjs", "server.mjs"], { env: { PATH: process.env.PATH, PORT, OFFICE_TOKEN: TOKEN, ANTHROPIC_API_KEY: "x", DATA_DIR: dir, ...env }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/health")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 40)); }
  throw new Error("server açılmadı");
}
const stop = () => new Promise((r) => { child.once("exit", r); child.kill("SIGTERM"); });
const call = async (path, o = {}, token = TOKEN) => { const r = await fetch(base + path, { ...o, headers: { authorization: `Bearer ${token}` } }); return { status: r.status, ...(await r.json()) }; };
const act = (name, data) => call("/api/act", { method: "POST", body: JSON.stringify({ act: name, data }) });
async function until(fn) { for (let i = 0; i < 400; i++) { const s = (await call("/api/state")).state; if (fn(s)) return s; await new Promise((r) => setTimeout(r, 25)); } throw new Error("vaxt bitdi"); }
after(() => child?.kill("SIGKILL"));

test("giriş kodu olmadan heç nə açılmır", async () => {
  await boot();
  assert.equal((await call("/api/state", {}, "yanlis")).status, 401);
  assert.equal((await call("/api/act", { method: "POST", body: "{}" }, "")).status, 401);
  assert.equal((await call("/api/state")).status, 200);
});
test("layihə iclasdan yekuna qədər gedir, app iştirakı olmadan", async () => {
  await act("setup", { co: "Noventra", founder: "Xəyyam" });
  const id = (await act("newProject", { name: "Asimos", brief: "Xəritəli vakansiya saytı" })).result;
  let s = await until((s) => s.projects[0].stage === "plan");
  assert.equal(s.projects[0].minutes.length, 5);
  await act("revisePlan", { id, note: "DAHA QISA" });
  s = await until((s) => s.projects[0].stage === "plan");
  assert.match(s.projects[0].plan.xulase, /düzəldildi/);
  assert.equal((await act("approvePlan", { id })).status, 200);
  assert.equal((await act("approvePlan", { id })).status, 422, "ikinci toxunuş qəbul olunmur");
  s = await until((s) => s.projects[0].stage === "final");
  assert.ok(s.projects[0].tasks.every((t) => t.st === "done" && t.out));
  assert.equal(s.projects[0].tasks[0].fixed, true);
  await act("redoTask", { id, task: s.projects[0].tasks[1].id, note: "Filtr əlavə et" });
  await until((s) => s.projects[0].stage === "final" && !s.projects[0].live);
  await act("accept", { id });
  assert.equal((await call("/api/state")).state.projects[0].stage, "done");
});
test("server iş ortasında bağlanıb açılanda iş davam edir", async () => {
  await stop(); await boot({ LAT: "250" });
  const id = (await act("newProject", { name: "Yarımçıq", brief: "test" })).result;
  await until((s) => s.projects[0].minutes.length >= 1);
  await stop(); await boot();
  const s = await until((s) => s.projects.find((p) => p.id === id).stage === "plan");
  assert.equal(s.projects.find((p) => p.id === id).minutes.length, 5, "çıxışlar nə itib, nə təkrarlanıb");
});
test("fasilə, xəta və yenidən cəhd", async () => {
  await act("newProject", { name: "Kredit", brief: "KREDITSIZ" });
  const s = await until((s) => s.projects[0].err);
  assert.match(s.projects[0].err, /krediti bitib/);
  assert.equal(s.projects[0].calls, 1, "kredit yoxdursa təkrar cəhd etmir");
  const r = await act("hire", { name: "Elvin", role: "Hüquqşünas", dept: "diger", task: "Razılaşma yaz" });
  const t = await until((s) => s.direct[0].st === "review");
  assert.equal(t.direct[0].who, r.result.agent);
  assert.equal((await act("hire", { name: "elvin", role: "x" })).status, 422);
  assert.equal((await act("newProject", { name: "x", brief: "y".repeat(3001) })).status, 422);
  assert.equal((await act("constructor", {})).status, 422);
});
test("ilk telefon kodsuz bağlanır, ikincisi bağlana bilmir", async () => {
  const a = "a".repeat(64), b = "b".repeat(64), pair = (k) => call("/api/pair", { method: "POST" }, k);
  assert.equal((await call("/api/state", {}, a)).status, 401);
  assert.equal((await pair("qisa")).status, 400);
  assert.equal((await pair(a)).status, 409, "şirkət açılıbsa kənar telefon bağlana bilmir");
  await call("/api/unpair", { method: "POST" });
  assert.equal((await pair(a)).status, 200);
  assert.equal((await pair(b)).status, 409);
  assert.equal((await call("/api/state", {}, b)).status, 401);
  await stop(); await boot();
  const s = await call("/api/state", {}, a);
  assert.equal(s.status, 200, "server yenidən açılanda telefon tanınır");
  assert.equal(s.state.devices, undefined);
  assert.equal((await call("/api/state")).status, 200, "ehtiyat kod işləyir");
  await call("/api/unpair", { method: "POST" }, a);
  assert.equal((await call("/api/state", {}, a)).status, 401);
  assert.equal((await pair(b)).status, 200);
});
test("dəyişiklik gözləyən sorğu dərhal cavab alır", async () => {
  const { tag } = await call("/api/state"); const t0 = Date.now(), wait = call(`/api/state?tag=${tag}`);
  setTimeout(() => act("setup", { co: "Noventra 2", founder: "Xəyyam" }), 100);
  assert.equal((await wait).state.co, "Noventra 2"); assert.ok(Date.now() - t0 < 3000);
});
test("diskdə açar açıq saxlanmır, daxili ünvanlar oxunmur", async () => {
  await stop(); assert.ok(!readFileSync(dir + "/office.json", "utf8").includes(TOKEN));
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.1.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) assert.ok(isPrivate(ip), ip);
  assert.ok(!isPrivate("140.82.112.3"));
  assert.ok((await readSource("http://127.0.0.1:34600/health")).err); assert.ok((await readSource("http://localhost/")).err);
  assert.equal(htmlText("<title>A</title><script>x</script><p>Salam &amp; hə</p>").text, "A Salam & hə");
});

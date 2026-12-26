import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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
// Rəhbərliklə müzakirədən komandanın təsdiqinə qədər
async function begin(data, plan = true) { const id = (await act("newProject", data)).result, on = (st) => until((s) => s.projects.find((p) => p.id === id)?.stage === st); await on("talk"); await act("staffAsk", { id }); await on("staff"); assert.equal((await act("staffOk", { id, plan })).status, 200); return id; }
after(() => child?.kill("SIGKILL"));

test("giriş kodu olmadan heç nə açılmır", async () => {
  await boot();
  assert.equal((await call("/api/state", {}, "yanlis")).status, 401);
  assert.equal((await call("/api/act", { method: "POST", body: "{}" }, "")).status, 401);
  assert.equal((await call("/api/state")).status, 200);
});
test("şirkət CEO və CTO ilə başlayır, komandanı founder təsdiqləyir, sonra özləri işləyir", async () => {
  await act("setup", { co: "Noventra", founder: "Xəyyam" });
  let s = (await call("/api/state")).state; assert.deepEqual(s.agents.map((a) => a.role), ["CEO", "CTO"]);
  const id = (await act("newProject", { name: "İlk", brief: "Xəritəli vakansiya saytı SUALLI" })).result; s = await until((s) => s.projects[0].stage === "talk");
  assert.deepEqual(s.projects[0].minutes.map((m) => m.role), ["CEO", "CTO"]); assert.equal(s.agents.length, 2, "təsdiqsiz heç kim işə götürülmür");
  assert.match((await act("assign", { id, who: s.agents[0].id, what: "x" })).error, /komandasını təsdiqlə/); assert.equal((await act("staffOk", { id })).status, 422);
  await act("discuss", { id, note: "Bakıdan başlayaq" }); s = await until((s) => s.projects[0].stage === "talk"); assert.deepEqual(s.projects[0].minutes.map((m) => m.who === "founder" ? "F" : m.role), ["CEO", "CTO", "F", "CEO", "CTO"]);
  const c = (await act("endCall", { who: "lead", project: id, video: true, secs: 9, turns: [{ me: true, text: "Hüquqşünas da lazımdır" }] })).result; s = (await call("/api/state")).state; assert.equal(s.talks[0].id, c); assert.equal(s.talks[0].name, "CEO və CTO"); assert.equal(s.talks[0].todo.length, 0, "komanda yoxdursa iş paylanmır");
  await act("staffAsk", { id }); s = await until((s) => s.projects[0].stage === "staff"); assert.equal(s.projects[0].offer.list.length, 5);
  await act("staffAsk", { id, note: "HÜQUQ üzrə adam da olsun" }); s = await until((s) => s.projects[0].stage === "staff"); let l = s.projects[0].offer.list; assert.equal(l.length, 6); assert.notEqual(l[5].name, "Kamran", "ad təkrarlanmır"); assert.equal(s.agents.length, 2);
  assert.equal((await act("staffOk", { id, ids: [] })).status, 422); await act("staffOk", { id, ids: l.slice(0, 5).map((x) => x.id) });
  let seen = false; s = await until((s) => { if (s.projects[0].stage === "work" && s.projects[0].live) seen = true; return s.projects[0].stage === "final"; }); const p = s.projects[0]; assert.equal(s.agents.length, 7); assert.equal(p.auto, true); assert.equal(p.offer, undefined);
  assert.equal(p.minutes.filter((m) => m.r === 2).length, 6, "CTO və beş əməkdaş"); assert.equal(p.minutes.find((m) => m.r === 2).role, "CTO");
  assert.ok(p.tasks.every((t) => t.st === "done" && t.answers === "Bakıdan başlayın." && t.answeredBy), "sualı rəhbərlik cavablandırır");
  assert.ok(!seen, "iş gedəndə CEO iclasda görünmür");
  await act("remove", { id });
  // ikinci layihə mövcud əməkdaşlardan istifadə edir; şəxsi seçim founderə gəlir
  const id2 = await begin({ name: "İkinci", brief: "SUALLI ŞƏXSİ" }, false); s = await until((s) => s.projects[0].tasks.some((t) => t.st === "ask") && !s.projects[0].tasks.some((t) => t.live)); assert.equal(s.agents.length, 7); await act("remove", { id: id2 });
  const g = s.agents.find((a) => a.name === "Tural"); assert.equal((await act("fire", { id: s.agents[1].id })).status, 422, "CTO qalır");
  assert.equal((await act("fire", { id: g.id })).status, 200); s = (await call("/api/state")).state; assert.equal(s.past[0].name, "Tural"); await act("rehire", { id: g.id }); assert.ok((await call("/api/state")).state.agents.some((a) => a.id === g.id));
});
test("köhnə hazır komanda keçmişə keçir, yarımçıq işi olan qalır", async () => {
  await stop(); const f = dir + "/office.json", keep = readFileSync(f, "utf8"), old = [["Kamran", "CEO", "rehber"], ["Leyla", "Biznes analitik", "biznes"], ["Aysu", "Məhsul dizayneri", "dizayn"], ["Tural", "Proqram mühəndisi", "kod"], ["Orxan", "Hüquqşünas", "diger"]].map(([name, role, dept], i) => ({ id: "a" + i, name, role, dept, brief: role, brain: "claude" }));
  const st = (more) => ({ v: 1, co: "N", founder: "X", agents: old, direct: [], log: [], calls: 0, projects: [{ id: "p1", name: "Köhnə", brief: "b", stage: "plan", minutes: [], plan: { xulase: "q", riskler: [] }, tasks: [{ id: "t1", n: 1, title: "İş", who: "a1", what: "x", crit: "", after: [], st: "wait", out: "" }], at: 1 }], ...more });
  writeFileSync(f, JSON.stringify(st())); await boot(); let s = (await call("/api/state")).state;
  assert.deepEqual(s.agents.map((a) => a.name), ["Kamran", "Murad", "Leyla", "Orxan"].map((n, i) => i === 1 ? s.agents[1].name : n)); assert.equal(s.agents[1].role, "CTO"); assert.notEqual(s.agents[1].name, "Orxan"); assert.deepEqual(s.past.map((a) => a.name).sort(), ["Aysu", "Tural"]);
  await act("approvePlan", { id: "p1" }); s = await until((s) => s.projects[0].stage === "final" && s.past.length === 3); assert.ok(!s.agents.some((a) => a.name === "Leyla")); assert.equal(s.projects[0].tasks[0].who, "a1");
  await act("accept", { id: "p1" }); await stop(); writeFileSync(f, keep); await boot();
});
test("layihə iclasdan yekuna qədər gedir, app iştirakı olmadan", async () => {
  const id = await begin({ name: "Asimos", brief: "Xəritəli vakansiya saytı" });
  let s = await until((s) => s.projects[0].stage === "plan");
  assert.equal(s.projects[0].minutes.length, 8);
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
  const id = await begin({ name: "Yarımçıq", brief: "test" });
  await until((s) => s.projects[0].minutes.length >= 3);
  await stop(); await boot();
  const s = await until((s) => s.projects.find((p) => p.id === id).stage === "plan");
  assert.equal(s.projects.find((p) => p.id === id).minutes.length, 8, "çıxışlar nə itib, nə təkrarlanıb");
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
test("suallar seçimlidir: plan və iş cavabdan sonra davam edir", async () => {
  const id = await begin({ name: "Sual", brief: "CAVABSIZ" }), get = (s) => s.projects.find((p) => p.id === id);
  let s = await until((s) => get(s).stage === "plan");
  assert.deepEqual(get(s).qs[0].o, ["Bəli", "Xeyr", "Bilmirəm"]);
  assert.equal((await act("answer", { id, answers: [] })).status, 422);
  await act("answer", { id, answers: [{ q: get(s).qs[0].q, a: "Bəli" }] });
  s = await until((s) => get(s).stage === "plan" && !get(s).live);
  assert.equal(get(s).qs.length, 0); assert.match(get(s).minutes.at(-1).text, /Cavab: Bəli/);
  // founder planı özü dəyişir və ayrıca iş verir
  const leyla = s.agents.find((a) => a.name === "Leyla").id, rasad = s.agents.find((a) => a.name === "Rəşad").id;
  await act("dropTask", { id, task: get(s).tasks[0].id });
  await act("moveTask", { id, task: get((await call("/api/state")).state).tasks[0].id, who: leyla });
  const own = (await act("assign", { id, who: rasad, what: "SUALLI elan mətni yaz" })).result;
  s = (await call("/api/state")).state;
  assert.deepEqual(get(s).tasks.map((t) => t.n), [1, 2, 3]); assert.deepEqual(get(s).tasks[0].after, []); assert.equal(get(s).tasks[0].who, leyla);
  await act("approvePlan", { id });
  s = await until((s) => get(s).tasks.filter((t) => t.st === "done").length === 2 && get(s).tasks[2].st === "ask" && !get(s).tasks.some((t) => t.live));
  assert.equal(get(s).stage, "work"); assert.deepEqual(get(s).tasks[2].qs[0].o, ["Bakı", "Gəncə", "Hamısı"]);
  await stop(); await boot();
  assert.equal(get((await call("/api/state")).state).tasks[2].st, "ask", "sual server açılanda da qalır");
  await act("answer", { id, task: own, answers: [{ q: "Hansı şəhərdən başlayaq?", a: "Bakı" }] });
  s = await until((s) => get(s).stage === "final");
  assert.ok(get(s).tasks[2].out);
  assert.equal((await act("questions", { id, task: own })).result.length, 2);
});
test("founderin fikrindən sonra yeni iclas olur, hazır işlər qalır", async () => {
  let s = (await call("/api/state")).state; const p0 = s.projects[0], id = p0.id, get = (s) => s.projects.find((p) => p.id === id), outs = p0.tasks.map((t) => t.out);
  await act("newRound", { id, note: "Mobil app da olsun" });
  s = await until((s) => get(s).stage === "plan");
  const r2 = get(s).minutes.filter((m) => m.r === 3);
  assert.equal(r2[0].who, "founder"); assert.equal(r2.length, 7, "founder, CTO və beş agent yenidən danışır");
  assert.deepEqual(get(s).tasks.slice(0, 3).map((t) => t.out), outs); assert.equal(get(s).tasks.length, 6);
  assert.deepEqual(get(s).tasks.map((t) => t.n), [1, 2, 3, 4, 5, 6]);
  await act("approvePlan", { id }); await until((s) => get(s).stage === "final"); await act("accept", { id });
  const who = s.agents[3].id; await act("assign", { id, who, what: "Banner mətni" });
  s = await until((s) => get(s).stage === "final"); assert.equal(get(s).tasks.at(-1).who, who); assert.ok(get(s).tasks.at(-1).out);
  await act("remove", { id }); assert.equal(get((await call("/api/state")).state), undefined);
});
test("agentlər vebdə axtarır, mənbə yazır; axtarış bağlıdırsa iş dayanmır", async () => {
  let s = (await call("/api/state")).state; const id = s.agents[2].id;
  await act("direct", { id, what: "RƏQİB saytları yoxla" });
  s = await until((s) => s.direct[0].st === "review");
  assert.equal(s.direct[0].out, "Saytda xəritə yoxdur.\n\n**Mənbələr**\n- [Rəqib (rival.example.com)](https://rival.example.com/a)\n- [Jobs  AZ (jobs.example.az)](https://jobs.example.az/)".replace("Jobs  AZ", "Jobs  AZ"));
  assert.equal(s.searches, 3); assert.equal(s.ai.web, "on");
  await act("direct", { id, what: "VEBSIZ iş" });
  s = await until((s) => s.direct[0].st === "review");
  assert.ok(s.direct[0].out); assert.equal(s.ai.web, "off");
});
test("zəng: agent danışır, kameranı görür, yekundan iş verilir", async () => {
  let s = (await call("/api/state")).state; const who = s.agents[2].id;
  const r = await act("talk", { who, text: "Rəqiblərə baxa bilərsən?", turns: [] });
  assert.ok(r.result.startsWith("Bəli, mən")); assert.match((await act("talk", { who, text: "Bax", turns: [], image: "AAAA" })).result, /eskizi görürəm/);
  assert.equal((await act("endCall", { who, turns: [] })).result, null);
  const id = (await act("endCall", { who, turns: [{ me: true, text: "Cədvəl lazımdır" }, { me: false, text: "Hazırlayaram" }], secs: 42 })).result;
  s = (await call("/api/state")).state; assert.equal(s.talks[0].id, id); assert.equal(s.talks[0].todo[0].who, who);
  assert.deepEqual(await act("callTask", { id, i: 0 }).then((x) => [x.status, x.error]), [200, undefined]); assert.equal((await act("callTask", { id, i: 0 })).status, 422);
  s = await until((s) => s.direct[0].st === "review"); assert.match(s.direct[0].what, /müqayisə cədvəlini/);
});
test("bütün komanda ilə zəng: bir neçə agent növbə ilə danışır", async () => {
  let s = (await call("/api/state")).state; const by = (n) => s.agents.find((a) => a.name === n).id;
  const r = (await act("groupTalk", { text: "Nə düşünürsünüz?", turns: [{ me: true, text: "Salam" }, { who: by("Tural"), text: "Salam" }] })).result;
  assert.deepEqual(r.map((x) => x.who), [by("Leyla"), by("Nigar")]);
  const id = (await act("endCall", { who: "all", video: true, secs: 60, turns: [{ me: true, text: "Cədvəl" }, ...r] })).result;
  s = (await call("/api/state")).state; assert.equal(s.talks[0].id, id); assert.equal(s.talks[0].name, "Bütün komanda"); assert.equal(s.talks[0].turns[1].name, "Leyla");
});
const say = (who, text) => call("/api/say", { method: "POST", body: JSON.stringify({ who, text }) });
test("ElevenLabs: hər agentə öz səsi, xətada aydın səbəb", async () => {
  assert.equal((await say("x", "Salam")).status, 422, "açar olmadan app telefon səsinə keçir");
  await stop(); await boot({ ELEVENLABS_API_KEY: "k" });
  let s = (await call("/api/state")).state; const by = (n) => s.agents.find((a) => a.name === n);
  assert.deepEqual(["Leyla", "Aysu", "Nigar", "Kamran", "Tural", "Rəşad"].map((n) => by(n).sex).join(""), "qqqkkk");
  const names = []; for (const a of s.agents) { const r = await say(a.id, "Salam"); assert.equal(r.status, 200); assert.equal(r.type, "audio/wav"); names.push(r.voice); }
  assert.equal(new Set(names).size, s.agents.length, "hamıda fərqli səs"); assert.match((await say(by("Leyla").id, "Salam")).voice, /qadın/);
  await act("setVoice", { id: by("Leyla").id, voice: "ownfemale1" }); assert.equal((await say(by("Leyla").id, "Salam")).voice, "Sarah");
  assert.equal((await say(by("Leyla").id, "KREDITSIZ")).error, "ElevenLabs krediti bitib"); assert.match((await call("/api/state")).state.ai.voice.err, /krediti/);
  assert.equal((await call("/api/voices", {}, "yanlis")).status, 401);
  await stop(); await boot({ ELEVENLABS_API_KEY: "k", EL: "free" }); assert.equal((await say(by("Aysu").id, "Salam")).voice, "Sarah", "pulsuz planda hesabın öz səsi");
  await stop(); await boot({ ELEVENLABS_API_KEY: "k", EL: "none" }); assert.match((await say(by("Aysu").id, "Salam")).error, /Starter/);
  assert.match((await say(by("Aysu").id, "Salam")).error, /Starter/, "ikinci cəhd də eyni aydın səbəbi deyir");
});
test("canlı zəng: Soniox və avatar üçün qısamüddətli açar, əsas açar çıxmır", async () => {
  const post = (p, d = {}, t) => call(p, { method: "POST", body: JSON.stringify(d) }, t);
  await stop(); await boot(); assert.match((await post("/api/listen")).error, /nitq tanıma açarı/);
  assert.deepEqual((await call("/api/state")).state.ai.stt, { on: false, err: "" });
  await stop(); await boot({ SONIOX_API_KEY: "live", ANAM_API_KEY: "live", ELEVENLABS_API_KEY: "k" });
  const s = (await call("/api/state")).state, by = (n) => s.agents.find((a) => a.name === n).id;
  for (const p of ["/api/listen", "/api/avatar"]) assert.equal((await post(p, {}, "yanlis")).status, 401);
  const l = await post("/api/listen"); assert.equal(l.key, "temp-1"); assert.deepEqual(l.protocols, ["soniox-api-key", "temp-1"]); assert.ok(l.config.context.terms.includes("Leyla")); assert.ok(!JSON.stringify(l).includes('"live"'));
  const f = (await call("/api/faces")).faces; assert.deepEqual(f.map((x) => x.sex).join(""), "qkqk");
  const a = await post("/api/avatar", { who: by("Leyla") }), b = await post("/api/avatar", { who: by("Aysu") });
  assert.equal(f.find((x) => x.id === a.face.id).sex, "q"); assert.notEqual(a.face.id, b.face.id); assert.equal(a.token, "jwt-" + a.face.id);
  await act("setFace", { id: by("Leyla"), face: "avatar-003" }); assert.equal((await post("/api/avatar", { who: by("Leyla") })).face.id, "avatar-003");
  assert.equal((await post("/api/avatar", { who: "x" })).status, 422);
  const v = await post("/api/say", { who: by("Leyla"), text: "Salam", pcm: true }); assert.equal(v.type, "audio/pcm"); assert.equal((await say(by("Leyla"), "Salam")).type, "audio/wav");
  await stop(); await boot({ SONIOX_API_KEY: "sehv" }); assert.match((await post("/api/listen")).error, /yanlışdır/); assert.match((await call("/api/state")).state.ai.stt.err, /yanlışdır/);
});
test("zəngdə veb yalnız istənəndə açılır, jurnala yalnız kodlar düşür", async () => {
  const leyla = (await call("/api/state")).state.agents.find((a) => a.name === "Leyla").id, n = async () => (await call("/api/state")).state.searches || 0;
  const a = await n(); await act("talk", { who: leyla, text: "Salam, necəsən?" }); assert.equal(await n(), a);
  await act("talk", { who: leyla, text: "RƏQİB saytlarını yoxla" }); 
  assert.equal((await call("/api/diag", { method: "POST", body: JSON.stringify({ m: "google@0.1 <x>" }) })).status, 200);
  assert.equal((await call("/api/diag", { method: "POST", body: "{}" }, "yanlis")).status, 401);
});
test("CEO zəngdə agent yaradır, iş və təlimat paylayır, sonra məruzə edir", async () => {
  let s = (await call("/api/state")).state; const ceo = s.agents.find((a) => a.dept === "rehber").id, n = s.agents.length;
  assert.match((await act("talk", { who: ceo, text: "Vəziyyət necədir?" })).result, /qaydasındadır/); assert.equal((await call("/api/state")).state.agents.length, n, "sual əmr deyil");
  assert.match((await act("talk", { who: ceo, text: "Agent yarat, SMM üzrə" })).result, /Günay işə başladı/);
  s = await until((s) => s.orders?.[0]?.st === "done"); const o = s.orders[0], g = s.agents.find((a) => a.name === "Günay");
  assert.equal(g.sex, "q"); assert.equal(g.dept, "marketinq"); assert.deepEqual(o.items.map((i) => i.k), ["agent", "task", "task", "rule"]);
  assert.match(o.report, /Günay komandaya/); assert.equal(o.unread, true); assert.ok(o.items.filter((i) => i.task).every((i) => s.direct.find((t) => t.id === i.task).st === "done"));
  assert.match((await act("talk", { who: ceo, text: "Nə yenilik var?" })).result, /Yeni məruzəm/); assert.ok(!(await call("/api/state")).state.orders[0].unread);
  const r = (await act("talk", { who: ceo, text: "Səhv ad" })).result; assert.match(r, /Elçin tapılmadı/); assert.ok((await call("/api/state")).state.agents.some((a) => a.name === "Leyla"), "silmə əmri icra olunmur");
  await act("endCall", { who: ceo, secs: 30, turns: [{ me: true, text: "Agent yarat" }] }); s = (await call("/api/state")).state; assert.deepEqual(s.talks[0].orders, [o.id]); assert.equal(s.talks[0].todo.length, 0);
  await act("dropRule", { id: s.rules[0].id }); assert.equal((await call("/api/state")).state.rules.length, 0);
  assert.equal((await act("fire", { id: g.id })).status, 200);
});
test("texniki iş: kod, yoxlama, pull request, SQL, API və yayım yalnız təsdiqlə", async () => {
  let s = (await call("/api/state")).state; await begin({ name: "Asimos Kod", brief: "Xəritəli vakansiya saytı" });
  s = await until((s) => ["plan", "final", "done"].includes(s.projects[0].stage)); const id = s.projects[0].id, tural = s.agents.find((a) => a.name === "Tural").id, B = async () => (await call("/api/state")).state.projects.find((p) => p.id === id).builds[0];
  assert.match((await act("code", { id, who: tural, what: "x" })).error, /repo seçilməyib/);
  await act("github", { token: "ghp_x" });
  assert.equal((await call("/api/options?kind=repos")).list[0].id, "me/asimos"); assert.match((await act("connect", { id, repo: "me/yox" })).error, /tapılmadı/); assert.equal((await act("connect", { id, repo: "me/asimos" })).status, 200);
  assert.match((await act("link", { kind: "render", key: "sehv" })).error, /etibarsızdır/); assert.match((await act("link", { kind: "custom", name: "X", base: "http://10.0.0.1", key: "k" })).error, /https/); assert.match((await act("link", { kind: "custom", name: "X", base: "https://127.0.0.1", key: "k" })).error, /olmadı/);
  for (const k of ["render", "supabase", "vercel"]) assert.equal((await act("link", { kind: k, key: "vkey" })).status, 200);
  const raw = JSON.stringify((await call("/api/state")).state); assert.ok(!raw.includes("vkey") && !/"key":/.test(raw), "açar app-ə göndərilmir");
  const r = (await call("/api/options?kind=render")).list[0], db = (await call("/api/options?kind=supabase")).list[0]; s = (await call("/api/state")).state;
  await act("connect", { id, render: r, supa: db, apis: [s.links.find((l) => l.kind === "vercel").id, "yalan"] });
  await act("code", { id, who: tural, what: "Xəritə ekranını yaz" }); await until((s) => s.projects.find((p) => p.id === id).builds[0].st !== "work"); let b = await B();
  assert.equal(b.err, ""); assert.equal(b.st, "review"); assert.equal(b.pr, 7); assert.equal(b.fixed, true); assert.equal(b.ci, "ok"); assert.deepEqual(b.files.map((f) => f.path).sort(), ["src/app.js", "src/map.js"]); assert.equal(b.sql.length, 1); assert.equal(b.ops.length, 1); assert.ok(b.tok > 0);
  assert.match((await act("codeDeploy", { id, b: b.id })).error, /Əvvəl kodu/);
  await act("codeFix", { id, b: b.id, note: "Bir də bax" }); await until((s) => s.projects.find((p) => p.id === id).builds[0].st === "review"); assert.equal((await B()).sql.length, 1);
  await act("codeFix", { id, b: b.id, note: "Bir də bax" }); await until((s) => s.projects.find((p) => p.id === id).builds[0].st === "review"); assert.match((await B()).err, /əvvəlki versiya qalır/);
  assert.equal((await act("codeSql", { id, b: b.id, i: 0 })).status, 200); assert.equal((await act("codeSql", { id, b: b.id, i: 0 })).status, 422); assert.equal((await act("codeCall", { id, b: b.id, i: 0 })).status, 200);
  assert.equal((await act("codeMerge", { id, b: b.id })).status, 200); assert.equal((await act("codeMerge", { id, b: b.id })).status, 422); assert.equal((await act("codeDeploy", { id, b: b.id })).status, 200); await act("codeCheck", { id, b: b.id }); b = await B(); assert.equal(b.st, "done"); assert.equal(b.deploy.st, "live");
  await act("code", { id, who: tural, what: "BOŞ İŞ" }); await until((s) => s.projects.find((p) => p.id === id).builds[0].st === "error"); assert.match((await B()).err, /konkret/);
  await act("talk", { who: s.agents.find((a) => a.dept === "rehber").id, text: "Kodu yazsın" }); s = await until((s) => s.orders[0].st === "done" && s.orders[0].items[0].k === "code"); assert.equal(s.projects.find((p) => p.id === id).builds[0].st, "review");
  assert.equal((await act("codeClose", { id, b: s.projects.find((p) => p.id === id).builds[0].id })).status, 200);
  await act("unlink", { id: s.links.find((l) => l.kind === "supabase").id }); assert.ok(!(await call("/api/state")).state.projects.find((p) => p.id === id).dev.supa);
});
test("canlı danışıq: cümlə-cümlə səs, təkrar salam yoxdur, CEO əmri işləyir", async () => {
  await stop(); await boot({ ELEVENLABS_API_KEY: "k" });
  const post = (p, b) => call(p, { method: "POST", body: JSON.stringify(b) }); let s = (await call("/api/state")).state; const by = (n) => s.agents.find((a) => a.name === n).id;
  const all = async (b) => { let r = await post("/api/live", b); if (r.error) return r; const l = [r.seg]; for (let i = 1; !r.done; i++) { r = await call(`/api/live?id=${r.id}&i=${i}`); if (r.seg) l.push(r.seg); } return { l, did: r.did }; };
  const turns = [{ me: false, who: by("Leyla"), text: "Salam. Eşidirəm." }];
  let r = await all({ who: by("Leyla"), text: "Büdcə necə olsun?", turns }); assert.ok(r.l.length >= 2, "cümlələrə bölünür"); assert.ok(!/salam/i.test(r.l.map((x) => x.text).join(" ")), "yenidən salam vermir"); assert.match(r.l[0].text, /^Bəli/); assert.ok(r.l.every((x) => x.audio && x.type === "audio/wav" && !/\*/.test(x.text)));
  r = await all({ who: "all", text: "Nə düşünürsünüz?", turns }); assert.deepEqual(r.l.map((x) => x.who), [by("Leyla"), by("Nigar")]); assert.ok(!/^Leyla/.test(r.l[0].text));
  const n = s.agents.length; r = await all({ who: s.agents.find((a) => a.dept === "rehber").id, text: "Agent yarat", turns }); assert.match(r.did, /Yeni agent: Günay/); assert.ok(!/###|nov/.test(r.l.map((x) => x.text).join(" "))); s = (await call("/api/state")).state; assert.equal(s.agents.length, n + 1);
  r = await all({ who: by("Leyla"), text: "RƏQİB saytlarını yoxla", turns }); assert.match(r.l[0].text, /yoxlayıram/); assert.ok(r.l.length >= 2);
  assert.equal((await call("/api/live?id=yox&i=0")).status, 422); assert.equal((await call("/api/live?id=yox&i=0", {}, "yanlis")).status, 401);
  const l = await post("/api/listen", {}); assert.equal(l.kind, "scribe"); assert.match(l.url, /token=sutkn_1/); assert.match(l.url, /keyterms=Leyla/); assert.ok(!l.url.includes("xi-api"));
  await stop(); await boot({ ELEVENLABS_API_KEY: "k", EL: "nostt" }); assert.match((await post("/api/listen", {})).error, /Speech to Text/); assert.match((await call("/api/state")).state.ai.stt.err, /Speech to Text/);
  await until((s) => s.orders[0].st === "done"); await act("fire", { id: s.agents.find((a) => a.name === "Günay").id }); await stop(); await boot();
});
test("Figma girişi və dizayn müzakirənin içindən işləyir, bildiriş gedir, plugin yalnız kodla qoşulur", async () => {
  const id = (await act("newProject", { name: "Dizaynlı", brief: "Xəritəli sayt, ekranlar ÇƏKİLSİN" })).result, get = (s) => s.projects.find((p) => p.id === id); let s = await until((s) => get(s).stage === "talk");
  const from = s.news[0].id; assert.match(s.news[0].title, /fikrini gözləyir/); assert.deepEqual((await call(`/api/news?after=${from}`)).news, []); assert.equal((await call("/api/news", {}, "yanlis")).status, 401);
  assert.match((await act("connect", { id, figma: "https://www.figma.com/design/AbCdEf1234567890/Asimos" })).error, /Figma qoşulmayıb/); assert.match((await act("link", { kind: "figma", key: "sehv" })).error, /etibarsızdır/); assert.equal((await act("link", { kind: "figma", key: "figd_x" })).status, 200);
  assert.match((await act("connect", { id, figma: "https://example.com/x" })).error, /linki deyil/); assert.match((await act("connect", { id, figma: "https://www.figma.com/design/yoxdurYoxdur99/x" })).error, /tapılmadı/);
  assert.equal((await act("connect", { id, figma: "https://www.figma.com/design/AbCdEf1234567890/Asimos?node-id=1-2" })).status, 200);
  s = await until((s) => get(s).stage === "talk" && get(s).minutes.length === 5); assert.equal(get(s).dev.figma.name, "Asimos UI"); assert.equal(get(s).dev.figma.ctx, undefined, "faylın məzmunu app-ə təkrar göndərilmir"); assert.match(get(s).minutes[2].text, /Figma faylına giriş verdim/);
  await act("discuss", { id, note: "Dizayn çəkin, mənə bildiriş atın" }); s = await until((s) => get(s).designs?.[0]?.st === "review" && get(s).stage === "talk"); const d = get(s).designs[0];
  assert.ok(!JSON.stringify(get(s).minutes).includes("###")); assert.deepEqual(d.screens.map((x) => x.name), ["Xəritə", "Elan", "Müraciət"]); assert.ok(!JSON.stringify(s).includes("<div class"), "HTML ümumi vəziyyətə düşmür");
  const n = (await call(`/api/news?after=${from}`)).news.map((x) => x.title + "|" + x.text); assert.ok(n.some((x) => /CEO\|Dizayna başladıq/.test(x))); assert.ok(n.some((x) => /^Dizayn hazırdır/.test(x)));
  const h = await call(`/api/design?id=${id}:${d.id}`); assert.equal(h.screens.length, 3); assert.equal(h.w, 390); assert.ok(!/<script|onclick|https?:|@import/.test(JSON.stringify(h.screens) + h.css), "skript və kənar fayl atılır"); assert.match(h.screens[0].html, /class="screen"/);
  await act("designFix", { id, d: d.id, note: "Elanı sadələşdir, profil əlavə et" }); s = await until((s) => get(s).designs[0].st === "review"); assert.equal(get(s).designs[0].screens.length, 4); const h2 = await call(`/api/design?id=${id}:${d.id}`); assert.match(h2.screens[1].html, /Elan yeni/); assert.equal(h2.screens[0].html, h.screens[0].html, "qalan ekranlar dəyişmir");
  await act("designFix", { id, d: d.id, screen: d.screens[0].id, note: "Böyüt" }); await until((s) => get(s).designs[0].st === "review"); assert.match((await call(`/api/design?id=${id}:${d.id}`)).screens[0].html, /Xəritə yeni/);
  const pl = (p, o, k = "") => call("/api/plugin/" + p, o, k), post = (b) => ({ method: "POST", body: JSON.stringify(b) }); assert.equal((await pl("designs")).status, 401); assert.equal((await pl("designs", {}, TOKEN)).status, 401, "app açarı pluginə aid deyil"); assert.equal((await pl("pair", post({ code: "" }))).status, 401);
  const code = (await act("figmaCode")).result; assert.match(code, /^[A-Z2-9]{8}$/); assert.equal((await pl("pair", post({ code: "AAAAAAAA" }))).status, 401); const k = (await pl("pair", post({ code: code.toLowerCase() }))).key; assert.ok(k); assert.equal((await pl("pair", post({ code }))).status, 401, "kod bir dəfəlikdir"); assert.equal((await call("/api/state", {}, k)).status, 401, "plugin açarı app-i aça bilmir");
  const list = (await pl("designs", {}, k)).list; assert.equal(list[0].n, 4); assert.equal((await pl("design?id=" + encodeURIComponent(list[0].id), {}, k)).screens.length, 4); await pl("placed", post({ id: list[0].id, file: "Asimos UI" }), k); s = (await call("/api/state")).state; assert.equal(get(s).designs[0].figma.file, "Asimos UI"); assert.ok(!JSON.stringify(s).includes(k)); assert.equal(s.plug, 1);
  assert.equal((await fetch(base + "/api/plugin/designs", { method: "OPTIONS" })).headers.get("access-control-allow-origin"), "*"); assert.equal((await fetch(base + "/api/state")).headers.get("access-control-allow-origin"), null);
  await act("figmaOff"); assert.equal((await pl("designs", {}, k)).status, 401); assert.equal((await act("designOk", { id, d: d.id })).status, 200); assert.equal((await act("designOk", { id, d: d.id })).status, 422);
  // yazışmada komanda istənir, planda dizayn işi real ekran çəkir
  await act("discuss", { id, note: "Kimlər lazımdır" }); s = await until((s) => get(s).stage === "staff"); await act("staffOk", { id }); s = await until((s) => get(s).stage === "final"); const t = get(s).tasks[1]; assert.equal(t.kind, "dizayn"); assert.match(t.out, /Ekranlar/); assert.equal(get(s).designs.length, 2); assert.equal(get(s).designs[0].id, t.design); assert.ok(s.news.some((x) => /işi hazırladı/.test(x.title)));
  const bad = (await act("design", { id, what: "DİZAYN SINSIN" })).result; s = await until((s) => get(s).designs[0].st === "error"); assert.equal(get(s).designs[0].id, bad); await act("designDrop", { id, d: bad }); await act("remove", { id });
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

// Saxta AI: test zamanı --import ilə yüklənir
const real = globalThis.fetch;
const J = (x, s = 200) => new Response(s === 204 ? null : JSON.stringify(x), { status: s });
const G = { files: { "README.md": "# Asimos", "src/app.js": "export const title = 'Asimos';\nstart();\n", ".env": "SECRET=1" }, heads: { main: "c0" }, trees: { t0: null }, commits: { c0: "t0" }, blobs: {}, pr: null, log: [] };
G.trees.t0 = Object.fromEntries(Object.entries(G.files).map(([p, t], i) => { G.blobs["b" + i] = t; return [p, "b" + i]; }));
function github(u, o) {
  const p = new URL(u).pathname.replace("/repos/me/asimos", ""), m = o?.method || "GET", d = o?.body ? JSON.parse(o.body) : null; if (m !== "GET") G.log.push(m + " " + p);
  if (p === "/user") return J({ login: "me" }); if (p === "/user/repos") return J([{ full_name: "me/asimos", private: true, language: "JavaScript" }]);
  if (p.startsWith("/repos/")) return J({ message: "Not Found" }, 404); if (p === "") return J({ default_branch: "main", description: "Vakansiya" });
  let x; if ((x = /^\/git\/ref\/heads\/(.+)/.exec(p))) return G.heads[x[1]] ? J({ object: { sha: G.heads[x[1]] } }) : J({}, 404);
  if (m === "GET" && (x = /^\/git\/commits\/(.+)/.exec(p))) return J({ tree: { sha: G.commits[x[1]] } });
  if (m === "GET" && (x = /^\/git\/trees\/(.+)/.exec(p))) return J({ tree: Object.entries(G.trees[x[1]]).map(([path, sha]) => ({ path, sha, type: "blob", size: G.blobs[sha].length })) });
  if (m === "GET" && (x = /^\/git\/blobs\/(.+)/.exec(p))) return J({ content: Buffer.from(G.blobs[x[1]]).toString("base64") });
  const id = "x" + G.log.length; if (p === "/git/blobs") { G.blobs[id] = Buffer.from(d.content, "base64").toString(); return J({ sha: id }, 201); }
  if (p === "/git/trees") { G.trees[id] = { ...G.trees[d.base_tree] }; for (const f of d.tree) if (f.sha) G.trees[id][f.path] = f.sha; else delete G.trees[id][f.path]; return J({ sha: id }, 201); }
  if (p === "/git/commits") { G.commits[id] = d.tree; return J({ sha: id }, 201); }
  if (p === "/git/refs") { G.heads[d.ref.slice(11)] = d.sha; return J({}, 201); } if ((x = /^\/git\/refs\/heads\/(.+)/.exec(p))) { if (m === "PATCH") G.heads[x[1]] = d.sha; else delete G.heads[x[1]]; return J({}, m === "DELETE" ? 204 : 200); }
  if (p === "/pulls") { G.pr = d; return J({ number: 7, html_url: "https://github.com/me/asimos/pull/7" }, 201); }
  if (p === "/pulls/7/merge") { if (d.sha !== G.heads[G.pr.head]) return J({ message: "Head changed" }, 409); G.heads.main = d.sha; return J({ sha: d.sha, merged: true }); }
  if (p === "/pulls/7") return J({}); if (p === "/actions/runs") return J({ workflow_runs: [{ status: "completed", conclusion: "success" }] });
  return J({ message: "?" + p }, 404);
}
function platform(u, o) {
  const x = new URL(u), key = (o.headers.authorization || "").replace("Bearer ", ""), p = x.pathname.replace(/^\/v1/, ""), d = o.body ? JSON.parse(o.body) : null; if (key === "sehv") return J({ message: "Unauthorized" }, 401);
  if (x.host === "api.render.com") return p === "/services" ? J([{ service: { id: "srv-abc1", name: "asimos-web", type: "web_service", branch: "main", autoDeploy: "no", serviceDetails: { url: "https://asimos.onrender.com" } } }]) : o.method === "POST" ? J({ id: "dep-1", status: "build_in_progress", commit: { id: d.commitId } }, 201) : J([{ deploy: { id: "dep-1", status: "live" } }]);
  if (x.host === "api.supabase.com") { if (p === "/projects") return J([{ id: "abcdefghijklmnop", name: "asimos-db", region: "eu", status: "ACTIVE_HEALTHY" }]); G.log.push(p.split("/").slice(3).join("/") + ": " + d.query.slice(0, 40)); return J(p.endsWith("read-only") ? [{ t: "public.jobs", cols: "id bigint not null, title text" }] : []); }
  if (x.host === "api.vercel.com") { if (o.method === "POST") { G.log.push("vercel " + p); return J({ ok: true }); } return J({ projects: [{ name: "asimos", leak: key }] }); }
  return J({}, 404);
}
// Kod yazan agent: alətləri sıra ilə çağırır
function coder(b) {
  const n = b.messages.filter((m) => m.role === "assistant").length, t0 = b.messages[0].content[0].text, fix = t0.includes("DÜZƏLİŞ TƏLƏBİ"), names = b.tools.map((x) => x.name), last = JSON.stringify(b.messages.at(-1).content);
  const use = (...c) => J({ stop_reason: "tool_use", usage: { input_tokens: 1000, output_tokens: 200 }, content: c.map(([name, input], i) => ({ type: "tool_use", id: `u${n}_${i}`, name, input })) });
  if (t0.includes("BOŞ İŞ")) return J({ stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: "Hazırdır" }] });
  if (n === 0) return use(["list_files", {}], ["read_file", { path: "src/app.js" }], ["read_file", { path: ".env" }], ["search", { text: "START" }]);
  if (n === 1) { if (!/export const title/.test(last) || !/Məxfi fayla/.test(last) || !/src\/app.js:2/.test(last)) throw new Error("alət cavabı: " + last); return use(["edit_file", { path: "src/app.js", old: "'Asimos'", new: fix ? "'Asimos Xəritə 2'" : "'Asimos Xəritə'" }].map((x, i) => (fix && i ? { ...x, old: "'Asimos Xəritə'" } : x)), ["write_file", { path: ".github/workflows/x.yml", content: "x" }], ["write_file", { path: "src/map.js", content: `export const map = ${t0.includes('Bir də bax') ? 3 : fix ? 2 : 1};\n` }]); }
  if (n === 2) { if (!/Actions faylını/.test(last)) throw new Error("qoruma: " + last); const l = []; if (names.includes("db_schema")) l.push(["db_schema", {}], ["propose_sql", { name: "sil", sql: "drop table jobs" }], ["propose_sql", { name: "Koordinat sütunları", sql: "alter table public.jobs add column lat float8;" }]); if (names.includes("platform_api")) l.push(["platform_api", { platform: "Vercel", method: "GET", path: "/v9/projects", why: "baxış" }], ["platform_api", { platform: "Vercel", method: "GET", path: "/v9/projects/x/env", why: "x" }], ["platform_api", { platform: "Vercel", method: "POST", path: "/v10/projects", body: { name: "asimos" }, why: "Layihəni yaradır" }]); if (l.length) return use(...l); }
  if (n === 3 && names.includes("db_schema") && !(/public.jobs/.test(last) && /məlumat silə/.test(last) && /məxfi məlumat/.test(last) && !/vkey/.test(last))) throw new Error("platforma: " + last);
  return use(["finish", { title: "Xəritə ekranı", summary: "Xəritə modulu əlavə olundu.\n\n- Başlıq yeniləndi", how_to_test: "Ana səhifəni aç" }]);
}
globalThis.fetch = async (u, o) => {
  if (String(u).startsWith("https://api.github.com/")) return github(u, o);
  if (/^https:\/\/api\.(render|supabase|vercel)\.com/.test(String(u))) return platform(u, o);
  if (String(u).startsWith("https://api.figma.com/")) { const k = o.headers["x-figma-token"], p = new URL(u).pathname; if (k === "sehv") return J({ status: 403, err: "Invalid token" }, 403); if (p === "/v1/me") return J({ status: 403, err: "Invalid scope(s): file_content:read" }, 403); if (!p.includes("AbCdEf1234567890")) return J({ err: "Not found" }, 404);
    return J({ name: "Asimos UI", document: { children: [{ name: "Mobil", type: "CANVAS", children: [{ type: "FRAME", name: "Xəritə", absoluteBoundingBox: { width: 390, height: 844 }, fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }], children: [{ type: "TEXT", characters: "Yaxındakı işlər", style: { fontFamily: "Inter", fontSize: 24 }, fills: [] }] }] }] } }); }
  if (String(u).startsWith("https://jurnal.test/")) return J(G.log);
  if (String(u).includes("api.elevenlabs.io")) {
    const p = String(u).replace("https://api.elevenlabs.io", ""), J = (x, s = 200) => new Response(JSON.stringify(x), { status: s }), free = process.env.EL === "free", none = process.env.EL === "none";
    if (p.startsWith("/v1/single-use-token")) return process.env.EL === "nostt" ? J({ detail: { status: "missing_permissions" } }, 401) : J({ token: "sutkn_1" });
    if (p.startsWith("/v2/voices")) return J({ voices: none ? [] : [{ voice_id: "ownfemale1", name: "Sarah - Calm", labels: { gender: "female", language: "en" } }, { voice_id: "ownmale001", name: "George", labels: { gender: "male" } }] });
    if (p.startsWith("/v1/shared-voices")) { const q = new URL(u).searchParams, l = q.get("language"), g = q.get("gender"); return J({ voices: (l === "az" ? ["Birinci", "İkinci", "Üçüncü"] : ["Türk"]).map((n, i) => ({ voice_id: `lib${l}${g}${i}0`, name: `${n} ${g === "female" ? "qadın" : "kişi"}`, gender: g })) }); }
    const id = p.split("/")[3].split("?")[0], b = JSON.parse(o.body);
    if (b.text.includes("KREDITSIZ")) return J({ detail: { status: "quota_exceeded", message: "quota" } }, 401);
    if ((free || none) && id.startsWith("lib")) return J({ detail: { status: "payment_required", message: "Free users cannot use library voices via the API" } }, 402);
    if (b.language_code !== "az" || b.model_id !== "eleven_v4_turbo") return J({ detail: "model" }, 400);
    const n = 8000, w = Buffer.alloc(44 + n * 2); w.write("RIFF", 0); w.writeUInt32LE(36 + n * 2, 4); w.write("WAVEfmt ", 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(8000, 24); w.writeUInt32LE(16000, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write("data", 36); w.writeUInt32LE(n * 2, 40);
    return new Response(w, { status: 200, headers: { "content-type": "audio/wav" } });
  }
  if (/api\.(soniox\.com|anam\.ai)/.test(String(u))) {
    const J = (x, s = 200) => new Response(JSON.stringify(x), { status: s }), b = o.body ? JSON.parse(o.body) : null;
    if (o.headers.authorization !== "Bearer live") return J({ message: "no" }, 401);
    if (String(u).endsWith("/v1/auth/temporary-api-key")) return b.usage_type === "transcribe_websocket" && b.single_use ? J({ api_key: "temp-1", expires_at: "2027-01-01T00:00:00Z" }, 201) : J({}, 400);
    if (String(u).includes("/v1/avatars")) return J({ data: ["woman", "man", "woman", "man"].map((g, i) => ({ id: `avatar-00${i}`, displayName: `Face${i}`, description: `A ${g} in an office`, activeVersion: "cara-4.1-express", imageUrl: "https://x/y.png" })) });
    const p = b.personaConfig; return p.enableAudioPassthrough === true && p.maxSessionLengthSeconds === 600 ? J({ sessionToken: "jwt-" + p.avatarId }) : J({}, 400);
  }
  if (!String(u).includes("api.anthropic.com")) return real(u, o);
  { const q = JSON.parse(o.body); if (q.stream) { // axın: eyni saxta cavab yeni formata çevrilir
    if (q.thinking?.type !== "disabled" || !q.system[0].text.includes("SALAM VERMƏ")) throw new Error("canlı sorğu");
    const group = q.system[0].text.includes('"Ad: söz"'), sys = q.system[0].text;
    const r = await globalThis.fetch(u, { ...o, body: JSON.stringify({ ...q, stream: false, system: sys + (sys.includes("###EMR") ? " emrler" : "") }) }), d = await r.json(); if (!r.ok) return new Response(JSON.stringify(d), { status: r.status });
    let t = d.content.map((c) => c.text || "").join(""); const j = /\{[\s\S]*\}/.exec(t); if (j) { const x = JSON.parse(j[0]); t = group ? x.cavablar.map((c) => `${c.kim}: ${c.soz}`).join("\n") : x.soz + (x.emrler.length ? "\n###EMR\n" + JSON.stringify(x.emrler) : ""); }
    else t = "Salam, " + (/Founder (\S+) ilə/.exec(sys)?.[1] || "") + "! " + t;
    const ev = (e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`, parts = t.match(/[\s\S]{1,7}/g), enc = new TextEncoder(); process.env.LIVE_LAST = t;
    return new Response(new ReadableStream({ async start(c) { for (const p of parts) { c.enqueue(enc.encode(ev({ type: "content_block_delta", delta: { type: "text_delta", text: p } }))); await new Promise((r) => setTimeout(r, 2)); } c.enqueue(enc.encode(ev({ type: "message_delta", delta: { stop_reason: "end_turn" } }))); c.close(); } }), { status: 200 });
  } }
  await new Promise((r) => setTimeout(r, Number(process.env.LAT || 15)));
  if (JSON.parse(o.body).tools?.some((x) => x.name === "finish")) return coder(JSON.parse(o.body));
  { const q = JSON.parse(o.body); if (typeof q.system === "string" && q.system.includes("peşəkar məhsul dizayneri")) { const t = q.messages[0].content, say = (x) => new Response(JSON.stringify({ content: [{ type: "text", text: x }] }), { status: 200 });
    if (t.includes("DİZAYN SINSIN")) return new Response(JSON.stringify({ error: { message: "bad" } }), { status: 400 });
    const css = "```css\n.screen{--ink:#14213d;--go:#0b6e4f;font-family:Inter,sans-serif;color:var(--ink);background:#f6f4ef;display:flex;flex-direction:column;gap:16px;padding:24px 20px}\n.btn{background:var(--go);color:#fff;border-radius:12px;padding:14px 18px;font-weight:600;text-align:center}\n.card{background:#fff;border:1px solid #e3ddd0;border-radius:14px;padding:16px;box-shadow:0 2px 8px rgba(20,33,61,.08)}@import url(https://x.y/z.css);\n```";
    if (t.includes("Əvvəl üslubu")) return say(JSON.stringify({ eni: "mobil", xulase: "Xəritə mərkəzdədir, tək yaşıl vurğu əsas hərəkəti göstərir.", ekranlar: [{ ad: "Xəritə", meqsed: "Yaxındakı elanlar" }, { ad: "Elan", meqsed: "Elanın təfsilatı" }, { ad: "Müraciət", meqsed: "Müraciət göndərmək" }] }) + "\n" + css);
    if (t.includes("Nə dəyişməlidir? JSON")) return say('{"deyisen":["Elan"],"yeni":[{"ad":"Profil","meqsed":"Namizəd profili"}],"xulase":"Elan ekranı sadələşdi, profil əlavə olundu."}');
    const n = /\nEKRAN: (.+?)\. /.exec(t)[1];
    return say("```html\n<style>.row{display:flex;gap:12px;align-items:center}</style><div class=\"screen\" onclick=\"x()\" style=\"width:390px;min-height:844px\"><h1 style=\"font-size:26px;margin:0\">" + n + (t.includes("DÜZƏLİŞ:") ? " yeni" : "") + "</h1><div class=\"card row\"><svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg><p style=\"margin:0\">Ofisiant, <b>800 AZN</b>, 1.2 km. Növbəli iş rejimi, yemək və yol pulu verilir.</p></div><img src=\"https://x.y/a.png\"><script>alert(1)</script><div class=\"btn\">Müraciət et</div></div>\n```"); } }
  const b = JSON.parse(o.body), c0 = b.messages[0].content, t = typeof c0 === "string" ? c0 : c0.find((x) => x.type === "text").text, name = (/Adın: (.+?)\. V/.exec(b.system) || [])[1];
  const reply = (x) => new Response(JSON.stringify({ content: [{ type: "text", text: x }] }), { status: 200 });
  if (b.system.includes("bütün komandanı canlandırırsan")) return reply('```json\n{"cavablar":[{"kim":"Leyla","soz":"Rəqiblərin üçündə xəritə yoxdur."},{"kim":"Nigar","soz":"Razı deyiləm, əvvəl moderasiyanı həll edək."}]}\n```');
  if (t.includes("Kod yoxlaması et")) return reply(t.includes("map = 1") ? '{"qebul":false,"qeyd":"map dəyəri 2 olmalıdır"}' : '{"qebul":true,"qeyd":"Təmizdir."}');
  if (b.system.includes("emrler")) {
    if (t.includes("Kodu yazsın")) return reply('{"soz":"Turala verdim.","emrler":[{"nov":"kod","layihe":"Asimos Kod","kim":"Tural","ne":"Xəritə ekranını yaz"}]}');
    const said = t.split("\n").filter((x) => x.startsWith("Xəyyam") || x.startsWith("Khayyam")).at(-1) || "";
    if (said.includes("Agent yarat")) return reply('```json\n{"soz":"SMM üzrə Günay işə başladı, Turala da iş verdim. Bitəndə məruzə edəcəyəm.","emrler":[{"nov":"agent","ad":"Günay","vezife":"SMM meneceri","sobe":"marketinq","mesuliyyet":"Sosial şəbəkələri aparır.","cins":"q","tapsiriq":"Bir həftəlik paylaşım planı yaz"},{"nov":"tapsiriq","kim":"Tural","ne":"Paylaşım cədvəlinin strukturunu qur"},{"nov":"telimat","kim":"hamı","ne":"Cavablar qısa olsun"}]}\n```');
    if (said.includes("Səhv ad")) return reply('{"soz":"Yoxlayıram.","emrler":[{"nov":"tapsiriq","kim":"Elçin","ne":"iş"},{"nov":"sil","kim":"Leyla"}]}');
    return reply(`{"soz":"${t.includes("YENİ MƏRUZƏ") ? "Yeni məruzəm var" : "Hər şey qaydasındadır"}.","emrler":[]}`);
  }
  if (t.includes("CEO. Founderə qısa məruzə yaz")) return reply("## Nə dəyişdi\nGünay komandaya qoşuldu.\n\n## Əsas nəticələr\nPaylaşım planı hazırlanıb.\n\n## Səndən nə lazımdır\nHazırda qərar lazım deyil.");
  if (t.includes("ZƏNGİN GEDİŞİ")) return reply(typeof c0 === "string" ? "**Bəli**, mən bunu sabaha hazırlayaram. Büdcə aralığını deyə bilərsiniz?" : "Kağızdakı eskizi görürəm, xəritə yuxarıda olsa daha rahat olar.");
  if (t.includes("arasındakı zəngin mətni")) return reply('{"xulase":"Rəqib cədvəli razılaşdırıldı.","isler":[{"kim":"Leyla","ne":"Beş rəqib saytın müqayisə cədvəlini hazırla"}]}');
  if (t.includes("KREDITSIZ")) return new Response(JSON.stringify({ error: { message: "Your credit balance is too low" } }), { status: 400 });
  if (t.includes("VEBSIZ") && b.tools) return new Response(JSON.stringify({ error: { message: "Web search is not enabled for this organization" } }), { status: 400 });
  if (t.includes("RƏQİB") && b.tools) {
    const step = b.messages.length === 1;
    return new Response(JSON.stringify(step
      ? { stop_reason: "pause_turn", usage: { server_tool_use: { web_search_requests: 2 } }, content: [{ type: "text", text: "İndi axtarıram." }, { type: "server_tool_use", id: "s1", name: "web_search", input: {} }, { type: "web_search_tool_result", tool_use_id: "s1", content: [] }] }
      : { stop_reason: "end_turn", usage: { server_tool_use: { web_search_requests: 1 } }, content: [{ type: "server_tool_use", id: "f1", name: "web_fetch", input: {} }, { type: "web_fetch_tool_result", tool_use_id: "f1", content: { type: "web_fetch_result", url: "https://jobs.example.az/", content: { type: "document", title: "Jobs [AZ]" } } }, { type: "text", text: "Saytda " }, { type: "text", text: "xəritə yoxdur.", citations: [{ type: "web_search_result_location", url: "https://rival.example.com/a", title: "Rəqib" }] }] }), { status: 200 });
  }
  if (t.includes("founderə verilən sualları çıxar")) return reply('{"suallar":[{"sual":"Asimos işləyən məhsuldur?","variantlar":["Bəli","Xeyr","Bilmirəm"]},{"sual":"Loqlar varmı?","variantlar":[]}]}');
  if (t.includes("SUALLI") && t.includes("yalnız bu JSON-u qaytar (ən çox 5 sual)".replace("yalnız", "YALNIZ"))) return reply('```json\n{"suallar":[{"sual":"Hansı şəhərdən başlayaq?","variantlar":["Bakı","Gəncə","Hamısı"]},{"sual":"Loqo hazırdır?","variantlar":["Bəli","Xeyr"]}]}\n```');
  if (t.includes('"tapsiriqlar":[')) return reply("```json\n" + JSON.stringify({ xulase: "Asimos-u restoran, mağaza və anbar vakansiyaları ilə, yalnız xəritə üzərindən açırıq. Bu seqmentdə yaxınlıq həlledicidir." + (t.includes("DAHA QISA") ? " (düzəldildi)" : ""), riskler: ["İlk aylarda elan azlığı", "Saxta elanlar etibarı zədələyə bilər"], tapsiriqlar: [{ ad: "Hədəf seqment və gəlir modeli", kim: "Leyla", ne: "İlk seqmenti, qiymət modelini və əsas fərziyyələri yaz.", meyar: "Seqment və 3 qiymət paketi aydındır", sonra: [] }, { ad: "Xəritə ekranının istifadəçi axını", ...(t.includes("ÇƏKİLSİN") ? { nov: "dizayn" } : {}), kim: "Aysu", ne: "Axtarış, filtr və elan kartının təsviri.", meyar: "Bütün vəziyyətlər var", sonra: [1] }, { ad: "Məlumat strukturu və API", kim: "Tural", ne: "Cədvəllər və endpoint siyahısı.", meyar: "Sualsız başlamaq olur", sonra: [1] }], suallar: t.includes("CAVABSIZ") && !t.includes("Cavab: ") ? [{ sual: "İlk versiya yalnız Bakı üçündür?", variantlar: ["Bəli", "Xeyr", "Bilmirəm"] }, { sual: "Büdcə hansı aralıqdadır?", variantlar: ["1000 AZN-ə qədər", "1000-5000 AZN", "Hələ bilmirəm"] }] : [] }) + "\n```");
  if (t.includes('"qebul"')) return reply(JSON.stringify(t.includes("Leyla BUNU TƏHVİL VERDİ") ? { qebul: false, qeyd: "Qiymət paketlərinin əsaslandırılması çatışmır." } : { qebul: true, qeyd: "Meyara uyğundur." }));
  if (t.includes("yekun hesabat yaz")) return reply("## Nəticə\nÇərçivə hazırlanıb.\n\n## Növbəti 3 addım\n1. İşəgötürənlə söhbət et\n2. Prototipi qur");
  if (t.includes("rəhbərlikdə müzakirə edirsən")) return reply(name === "Kamran" && /Dizayn çəkin/.test(t.split("Founder): ").at(-1)) ? 'Dizayna başlayırıq, hazır olanda bildiriş gələcək.\n###EMR\n[{"nov":"dizayn","ne":"Mobil xəritə, elan və müraciət ekranları"},{"nov":"bildiris","ne":"Dizayna başladıq"}]' : name === "Kamran" && /Kimlər lazımdır/.test(t.split("Founder): ").at(-1)) ? 'Təklif hazırlanır.\n###EMR\n[{"nov":"komanda","addim":"teklif"}]' : t.includes("Founder): ") ? `${name}: fikrini nəzərə aldım, Bakıdan başlayırıq.` : name === "Kamran" ? "Məqsəd aydındır: yaxınlıqdakı işi tapmaq. İlk versiya yalnız Bakı üçün olsun. Büdcə hansı aralıqdadır?" : "Xəritə və elan bazası çətin deyil. Əvvəl veb, sonra mobil tövsiyə edirəm.");
  if (t.includes('"emekdaslar":[')) return reply("```json\n" + JSON.stringify({ xulase: "Bazar, dizayn, kod, yoxlama və tanıtım lazımdır.", emekdaslar: [["Leyla", "Biznes analitik", "biznes", "q"], ["Aysu", "Məhsul dizayneri", "dizayn", "q"], ["Tural", "Proqram mühəndisi", "kod", "k"], ["Rəşad", "Marketinq meneceri", "marketinq", "k"], ["Nigar", "Keyfiyyətə nəzarət", "keyfiyyet", "q"], ...(t.includes("HÜQUQ") ? [["Kamran", "Hüquqşünas", "diger", "k"]] : [])].map(([ad, vezife, sobe, cins]) => ({ ad, vezife, sobe, cins, mesuliyyet: vezife + " işinə cavabdehdir.", niye: "Bu layihədə bu sahə boşdur.", movcud: new RegExp(`OLAN ƏMƏKDAŞLAR:[^\\n]*${ad} \\(`).test(t) && ad !== "Kamran" ? ad : "" })) }) + "\n```");
  if (t.includes("Sualları protokola və öz peşəkar qərarına")) return reply(t.includes("ŞƏXSİ") ? '{"founder":true,"cavab":""}' : '{"founder":false,"cavab":"Bakıdan başlayın."}');
  if (t.includes("İclasda çıxış et")) return reply(({ Leyla: "Yaxınlıq üzrə axtarış zəifdir, ilk hədəf restoran işçiləri olmalıdır.", Aysu: "İlk ekran birbaşa xəritə olmalıdır.", Tural: "Mobil app-i indi yazmağın əleyhinəyəm.", Rəşad: "Turalın fikri tanıtımı da ucuzlaşdırır.", Nigar: "Leylanın gəlir modeli sübut olunmayıb." })[name] || "Fikrim budur.");
  return reply(`## ${name} işi\n\n| Paket | Qiymət |\n|---|---|\n| Əsas | Pulsuz |\n\nMətn.`);
};

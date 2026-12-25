// Saxta AI: test zamanı --import ilə yüklənir
const real = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  if (!String(u).includes("api.anthropic.com")) return real(u, o);
  await new Promise((r) => setTimeout(r, Number(process.env.LAT || 15)));
  const b = JSON.parse(o.body), c0 = b.messages[0].content, t = typeof c0 === "string" ? c0 : c0.find((x) => x.type === "text").text, name = /Adın: (.+?)\. V/.exec(b.system)[1];
  const reply = (x) => new Response(JSON.stringify({ content: [{ type: "text", text: x }] }), { status: 200 });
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
  if (t.includes('"tapsiriqlar":[')) return reply("```json\n" + JSON.stringify({ xulase: "Asimos-u restoran, mağaza və anbar vakansiyaları ilə, yalnız xəritə üzərindən açırıq. Bu seqmentdə yaxınlıq həlledicidir." + (t.includes("DAHA QISA") ? " (düzəldildi)" : ""), riskler: ["İlk aylarda elan azlığı", "Saxta elanlar etibarı zədələyə bilər"], tapsiriqlar: [{ ad: "Hədəf seqment və gəlir modeli", kim: "Leyla", ne: "İlk seqmenti, qiymət modelini və əsas fərziyyələri yaz.", meyar: "Seqment və 3 qiymət paketi aydındır", sonra: [] }, { ad: "Xəritə ekranının istifadəçi axını", kim: "Aysu", ne: "Axtarış, filtr və elan kartının təsviri.", meyar: "Bütün vəziyyətlər var", sonra: [1] }, { ad: "Məlumat strukturu və API", kim: "Tural", ne: "Cədvəllər və endpoint siyahısı.", meyar: "Sualsız başlamaq olur", sonra: [1] }], suallar: t.includes("CAVABSIZ") && !t.includes("Cavab: ") ? [{ sual: "İlk versiya yalnız Bakı üçündür?", variantlar: ["Bəli", "Xeyr", "Bilmirəm"] }, { sual: "Büdcə hansı aralıqdadır?", variantlar: ["1000 AZN-ə qədər", "1000-5000 AZN", "Hələ bilmirəm"] }] : [] }) + "\n```");
  if (t.includes('"qebul"')) return reply(JSON.stringify(t.includes("Leyla BUNU TƏHVİL VERDİ") ? { qebul: false, qeyd: "Qiymət paketlərinin əsaslandırılması çatışmır." } : { qebul: true, qeyd: "Meyara uyğundur." }));
  if (t.includes("yekun hesabat yaz")) return reply("## Nəticə\nÇərçivə hazırlanıb.\n\n## Növbəti 3 addım\n1. İşəgötürənlə söhbət et\n2. Prototipi qur");
  if (t.includes("İclasda çıxış et")) return reply(({ Leyla: "Yaxınlıq üzrə axtarış zəifdir, ilk hədəf restoran işçiləri olmalıdır.", Aysu: "İlk ekran birbaşa xəritə olmalıdır.", Tural: "Mobil app-i indi yazmağın əleyhinəyəm.", Rəşad: "Turalın fikri tanıtımı da ucuzlaşdırır.", Nigar: "Leylanın gəlir modeli sübut olunmayıb." })[name] || "Fikrim budur.");
  return reply(`## ${name} işi\n\n| Paket | Qiymət |\n|---|---|\n| Əsas | Pulsuz |\n\nMətn.`);
};

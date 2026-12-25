// Saxta AI: test zamanı --import ilə yüklənir
const real = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  if (!String(u).includes("api.anthropic.com")) return real(u, o);
  await new Promise((r) => setTimeout(r, Number(process.env.LAT || 15)));
  const b = JSON.parse(o.body), t = b.messages[0].content, name = /Adın: (.+?)\. V/.exec(b.system)[1];
  const reply = (x) => new Response(JSON.stringify({ content: [{ type: "text", text: x }] }), { status: 200 });
  if (t.includes("KREDITSIZ")) return new Response(JSON.stringify({ error: { message: "Your credit balance is too low" } }), { status: 400 });
  if (t.includes('"tapsiriqlar":[')) return reply("```json\n" + JSON.stringify({ xulase: "Asimos-u restoran, mağaza və anbar vakansiyaları ilə, yalnız xəritə üzərindən açırıq. Bu seqmentdə yaxınlıq həlledicidir." + (t.includes("DAHA QISA") ? " (düzəldildi)" : ""), riskler: ["İlk aylarda elan azlığı", "Saxta elanlar etibarı zədələyə bilər"], tapsiriqlar: [{ ad: "Hədəf seqment və gəlir modeli", kim: "Leyla", ne: "İlk seqmenti, qiymət modelini və əsas fərziyyələri yaz.", meyar: "Seqment və 3 qiymət paketi aydındır", sonra: [] }, { ad: "Xəritə ekranının istifadəçi axını", kim: "Aysu", ne: "Axtarış, filtr və elan kartının təsviri.", meyar: "Bütün vəziyyətlər var", sonra: [1] }, { ad: "Məlumat strukturu və API", kim: "Tural", ne: "Cədvəllər və endpoint siyahısı.", meyar: "Sualsız başlamaq olur", sonra: [1] }] }) + "\n```");
  if (t.includes('"qebul"')) return reply(JSON.stringify(t.includes("Leyla BUNU TƏHVİL VERDİ") ? { qebul: false, qeyd: "Qiymət paketlərinin əsaslandırılması çatışmır." } : { qebul: true, qeyd: "Meyara uyğundur." }));
  if (t.includes("yekun hesabat yaz")) return reply("## Nəticə\nÇərçivə hazırlanıb.\n\n## Növbəti 3 addım\n1. İşəgötürənlə söhbət et\n2. Prototipi qur");
  if (t.includes("İclasda çıxış et")) return reply(({ Leyla: "Yaxınlıq üzrə axtarış zəifdir, ilk hədəf restoran işçiləri olmalıdır.", Aysu: "İlk ekran birbaşa xəritə olmalıdır.", Tural: "Mobil app-i indi yazmağın əleyhinəyəm.", Rəşad: "Turalın fikri tanıtımı da ucuzlaşdırır.", Nigar: "Leylanın gəlir modeli sübut olunmayıb." })[name] || "Fikrim budur.");
  return reply(`## ${name} işi\n\n| Paket | Qiymət |\n|---|---|\n| Əsas | Pulsuz |\n\nMətn.`);
};

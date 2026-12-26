// Dizayner agent real ekranlar çəkir (HTML/CSS). Founder app-də baxır, Figma plugini onları redaktə olunan qatlara çevirir.
import { make, Fail } from "./ai.mjs";
export const W = { mobil: 390, veb: 1280 };
const MAX = 45_000;
// Skript, kənar fayl və hadisələr atılır. App əlavə olaraq skriptsiz qapalı çərçivədə göstərir.
export function clean(h) {
  return String(h || "").replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|iframe|object|embed|video|audio|form|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, "").replace(/<\/?(script|iframe|object|embed|link|meta|base|form|html|head|body|title)\b[^>]*>/gi, "").replace(/<!doctype[^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\s(src|href|xlink:href|action|srcset)\s*=\s*("(?!data:image|#)[^"]*"|'(?!data:image|#)[^']*'|(?!["'])[^\s>]+)/gi, "").replace(/javascript:/gi, "").trim();
}
export const cleanCss = (c) => String(c || "").replace(/@import[^;]*;?/gi, "").replace(/url\((?!["']?data:image)[^)]*\)/gi, "none").replace(/<\/?\w[^>]*>/g, "").slice(0, 16_000).trim();
const fence = (t, k) => (new RegExp("```" + k + "\\s*\\n([\\s\\S]*?)```", "i").exec(t) || [])[1] || "";
const json = (t) => { const s = t.replace(/```(css|html)[\s\S]*?```/gi, ""), a = s.indexOf("{"), b = s.lastIndexOf("}"); try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
export function readScreen(t) {
  let h = fence(t, "html") || t; const a = h.search(/<(style|div)\b/i), b = h.lastIndexOf("</div>"); if (a < 0 || b < a) return "";
  h = h.slice(a, b + 6); const st = []; h = clean(h.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (m, c) => { st.push(cleanCss(c)); return ""; }));
  return /class="[^"]*\bscreen\b/.test(h) && h.length < MAX ? (st.join("\n") ? `<style>${st.join("\n")}</style>` : "") + h : "";
}
const FORM = (w) => `Texniki qaydalar (ekran sonra Figma-ya çevrilir):
- Kök element <div class="screen"> olsun: eni ${w}px, ən az hündürlüyü ${w < 500 ? 844 : 832}px. Yerləşdirmə flex və ya grid ilə, position:fixed və sticky yoxdur.
- Şrift yalnız Inter. Pseudo-element (::before, ::after), animasiya, filter, xarici şəkil, link və skript yoxdur.
- İkonlar sadə daxili <svg> (viewBox="0 0 24 24", stroke="currentColor"). Foto yerinə neytral fonlu blok qoy.
- Emoji işlətmə. Mətnlər Azərbaycan dilində, real və konkret olsun, "Lorem ipsum" yazma.`;
const LOOK = `Səviyyə: peşəkar məhsul dizayneri. Hər ekranın bir əsas işi və bir əsas düyməsi var. Boşluqlar 4 px şəbəkəsində, 2-3 yazı ölçüsü pilləsi, az rəng və bir vurğu rəngi, kontrast ən az 4.5:1, toxunma sahəsi ən az 44 px. Hər yerdə eyni kart şəbəkəsi, bənövşəyi qradient və bəzək xatirinə element işlətmə: görünüş layihənin mövzusundan gəlsin.`;
/* d: {what,w,css,sum,screens:[{id,name,goal,html,redo}],fix}. Hər addım yadda qalır, yarımçıq iş qaldığı yerdən davam edir. */
export async function draw(d, { who, brief, uid, step, stop, count }) {
  const sys = `${who}\n${LOOK}`, go = async (prompt, max) => { stop(); const t = await make({ system: sys, prompt, max, onCall: count }); stop(); return t; };
  if (!d.css) {
    step("Ekranları və üslubu müəyyən edir");
    const t = await go(`${brief}\n\nDİZAYN TAPŞIRIĞI: ${d.what}\n\nƏvvəl üslubu və ekran siyahısını hazırla. Tapşırıqda konkret ekranlar deyilibsə, yalnız onları, deyilməyibsə, işin əsas axınını göstərən 3-5 ekran seç (ən çox 6).\nİki blok qaytar, başqa heç nə yazma.\n1) JSON: {"eni":"mobil|veb","xulase":"founder üçün 2-3 cümlə: üslub və niyə","ekranlar":[{"ad":"qısa ad","meqsed":"bu ekranda nə var və nə edilir, 1-3 cümlə"}]}\n2) \`\`\`css bloku: bütün ekranlar üçün ortaq üslub (rənglər .screen üzərində CSS dəyişənləri kimi, düymə, kart, sahə, başlıq, naviqasiya sinifləri). Ən çox 130 sətir. body və html seçicisi işlətmə.\n${FORM("seçdiyin eninə uyğun (mobil 390, veb 1280) ")}`, 9000);
    const j = json(t), css = cleanCss(fence(t, "css")); if (!j || !Array.isArray(j.ekranlar) || !j.ekranlar.length || css.length < 60) throw new Fail("Dizayner üslubu hazırlaya bilmədi. Yenidən cəhd et.");
    d.w = j.eni === "veb" ? W.veb : W.mobil; d.sum = String(j.xulase || "").slice(0, 700); d.screens = j.ekranlar.slice(0, 6).map((e, i) => ({ id: uid(), name: String(e?.ad || "Ekran " + (i + 1)).slice(0, 50), goal: String(e?.meqsed || "").slice(0, 500), html: "" })); d.css = css;
  }
  if (d.fix) {
    step("Düzəlişi planlaşdırır");
    const t = await go(`${brief}\n\nHAZIR DİZAYN: ${d.what}\nEkranlar: ${d.screens.map((s) => `${s.name} (${s.goal})`).join("; ")}\nORTAQ CSS:\n${d.css}\n\nFOUNDERİN DÜZƏLİŞİ: ${d.fix}\n\nNə dəyişməlidir? JSON qaytar: {"deyisen":["HTML-i dəyişəcək ekranların adları"],"yeni":[{"ad":"","meqsed":""}],"xulase":"nə dəyişdi, 1-2 cümlə"}. Ortaq üslub dəyişirsə, JSON-dan sonra \`\`\`css blokunda tam yeni CSS-i ver, sinif adlarını saxla.`, 9000);
    const j = json(t); if (!j) throw new Fail("Düzəliş oxunmadı. Yenidən cəhd et."); const css = cleanCss(fence(t, "css")); if (css.length > 60) d.css = css;
    const names = (Array.isArray(j.deyisen) ? j.deyisen : []).map((x) => String(x).toLowerCase()); for (const s of d.screens) if (names.includes(s.name.toLowerCase())) s.redo = d.fix;
    for (const e of (Array.isArray(j.yeni) ? j.yeni : []).filter((e) => e?.ad).slice(0, 8 - d.screens.length)) d.screens.push({ id: uid(), name: String(e.ad).slice(0, 50), goal: String(e.meqsed || "").slice(0, 500), html: "" });
    d.note = String(j.xulase || "").slice(0, 500); d.fix = "";
  }
  const one = async (s) => {
    step(s.html ? `${s.name} ekranını düzəldir` : `${s.name} ekranını çəkir`);
    const ref = d.screens.find((x) => x !== s && x.html), ask = `${brief}\n\nDİZAYN TAPŞIRIĞI: ${d.what}\nBÜTÜN EKRANLAR: ${d.screens.map((x) => x.name).join(", ")}\nORTAQ CSS (bu siniflərdən istifadə et, təkrar yazma):\n${d.css}${s.html ? `\n\nBU EKRANIN İNDİKİ HTML-i:\n${s.html}\n\nDÜZƏLİŞ: ${s.redo}\n\nYalnız istənəni dəyiş, qalanı saxla.` : ref ? `\n\nNÜMUNƏ, artıq çəkilmiş "${ref.name}" ekranı (naviqasiya və başlıq eyni qalsın):\n${ref.html.slice(0, 9000)}` : ""}\n\nEKRAN: ${s.name}. ${s.goal}\n\nBu ekranın tam HTML-ini \`\`\`html blokunda qaytar, başqa heç nə yazma. Yalnız bu ekrana lazım olan əlavə üslubu əvvəlindəki bir <style> içində yaz.\n${FORM(d.w)}`;
    let h = readScreen(await go(ask, 12_000)); if (!h) h = readScreen(await go(ask + "\n\nDİQQƏT: əvvəlki cavab natamam idi. Daha yığcam yaz, </div> ilə bağla.", 12_000));
    if (!h) throw new Fail(`${s.name} ekranı alınmadı. Yenidən cəhd et.`); s.html = h; s.redo = ""; s.at = Date.now();
  };
  const left = () => d.screens.filter((s) => !s.html || s.redo);
  if (!d.screens.some((s) => s.html)) await one(d.screens[0]); // birinci ekran qalanlarına nümunədir
  while (left().length) { const r = await Promise.allSettled(left().slice(0, 2).map(one)); const e = r.find((x) => x.status === "rejected"); if (e) throw e.reason; }
}

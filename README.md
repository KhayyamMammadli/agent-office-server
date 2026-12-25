# Agent Office serveri

AI şirkətinin mühərriki. Layihə → iclas → founderin qərarı → icra → yoxlama → yekun hesabat axını burada gedir, Android app yalnız göstərir və əmr göndərir.

| Dəyişən | Nə üçündür |
|---|---|
| `OFFICE_TOKEN` | Ehtiyat giriş kodu, ən azı 16 simvol. Telefon dəyişəndə lazım olur |
| `ANTHROPIC_API_KEY` | Claude açarı |
| `ELEVENLABS_API_KEY` | İstəyə bağlı: zənglərdə real səslər. İcazə: Text to Speech, Voices (read) |
| `DATABASE_URL` | Postgres ünvanı. Boşdursa məlumat fayla yazılır (yalnız yerli sınaq üçün) |
| `CLAUDE_MODEL`, `CLAUDE_LEAD_MODEL` | İstəyə bağlı: komandanın və CEO-nun modeli |
| `WEB_SEARCH` | `off` yazılsa agentlər vebdə axtarmır. Hər axtarış ayrıca ödənişlidir |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | İstəyə bağlı, vebdə axtarmır |

**Giriş:** serverə ilk qoşulan telefon onun sahibi olur (`/api/pair`), kod yazılmır. Sonra başqa telefon yalnız `OFFICE_TOKEN` ilə girə bilər.

`OFFICE_TOKEN` dəyişsə, GitHub-ı yenidən qoşmaq lazımdır.

Yerli: `npm ci && OFFICE_TOKEN=... ANTHROPIC_API_KEY=... npm start` · Test: `npm test` (AI cavabları saxtadır)

- `engine.mjs` iş axını və founderin əmrləri
- `ai.mjs` Claude / OpenAI · `source.mjs` link və GitHub · `store.mjs` baza və şifrələmə · `server.mjs` HTTP

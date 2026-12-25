# Agent Office serveri

AI şirkətinin mühərriki. Layihə → iclas → founderin qərarı → icra → yoxlama → yekun hesabat axını burada gedir, Android app yalnız göstərir və əmr göndərir.

| Dəyişən | Nə üçündür |
|---|---|
| `OFFICE_TOKEN` | App-in giriş kodu, ən azı 16 simvol. Bütün `/api` ünvanları bunu tələb edir |
| `ANTHROPIC_API_KEY` | Claude açarı |
| `DATABASE_URL` | Postgres ünvanı. Boşdursa məlumat fayla yazılır (yalnız yerli sınaq üçün) |
| `CLAUDE_MODEL`, `CLAUDE_LEAD_MODEL` | İstəyə bağlı: komandanın və CEO-nun modeli |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | İstəyə bağlı |

`OFFICE_TOKEN` dəyişsə, app-də kodu və GitHub-ı yenidən qoşmaq lazımdır.

Yerli: `npm ci && OFFICE_TOKEN=... ANTHROPIC_API_KEY=... npm start` · Test: `npm test` (AI cavabları saxtadır)

- `engine.mjs` iş axını və founderin əmrləri
- `ai.mjs` Claude / OpenAI · `source.mjs` link və GitHub · `store.mjs` baza və şifrələmə · `server.mjs` HTTP

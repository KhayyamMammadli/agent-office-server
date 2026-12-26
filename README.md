# Agent Office serveri

AI şirkətinin mühərriki. Layihə → iclas → founderin qərarı → icra → yoxlama → yekun hesabat axını burada gedir, Android app yalnız göstərir və əmr göndərir.

| Dəyişən | Nə üçündür |
|---|---|
| `OFFICE_TOKEN` | Ehtiyat giriş kodu, ən azı 16 simvol. Telefon dəyişəndə lazım olur |
| `ANTHROPIC_API_KEY` | Claude açarı |
| `ELEVENLABS_API_KEY` | İstəyə bağlı: zənglərdə real səslər. İcazə: Text to Speech, Voices (read) |
| `SONIOX_API_KEY` | İstəyə bağlı: zəngdə nitqin tanınması. İcazə: Temporary API keys, Speech-to-text real-time |
| `ANAM_API_KEY` | İstəyə bağlı: video zəngdə canlı avatar. Dəqiqə ilə ödənilir |
| `AVATAR_MAX_SECONDS` | Bir avatar sessiyasının ən uzun müddəti, standart 600 |
| `CLAUDE_CODE_MODEL` | İstəyə bağlı: kod yazan model, standart `claude-sonnet-5-6` |
| `CODE_BUDGET` | Bir kod işinin xərc limiti (çəkili token), standart 1500000 |
| `CLAUDE_TALK_MODEL` | İstəyə bağlı: zəngdə danışan model |
| `DATABASE_URL` | Postgres ünvanı. Boşdursa məlumat fayla yazılır (yalnız yerli sınaq üçün) |
| `CLAUDE_MODEL`, `CLAUDE_LEAD_MODEL` | İstəyə bağlı: komandanın və CEO-nun modeli |
| `WEB_SEARCH` | `off` yazılsa agentlər vebdə axtarmır. Hər axtarış ayrıca ödənişlidir |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | İstəyə bağlı, vebdə axtarmır |

**Giriş:** serverə ilk qoşulan telefon onun sahibi olur (`/api/pair`), kod yazılmır. Sonra başqa telefon yalnız `OFFICE_TOKEN` ilə girə bilər.

`OFFICE_TOKEN` dəyişsə, GitHub-ı yenidən qoşmaq lazımdır.

Yerli: `npm ci && OFFICE_TOKEN=... ANTHROPIC_API_KEY=... npm start` · Test: `npm test` (AI cavabları saxtadır)

## Canlı zəng (app üçün)

Vəziyyət `state.ai.stt` və `state.ai.avatar` içindədir: `{on, err}`. `on: false` və ya xəta olsa, app telefonun öz eşitməsi ilə və avatarsız davam edir.

1. `POST /api/listen` → `{url, key, protocols, config}`. App `new WebSocket(url, protocols)` açır (və ya `Authorization: Bearer key` başlığı ilə), ilk mesajda `config` göndərir (açarı ora yazma: Soniox bunu 15.01.2027-dən qəbul etmir), sonra mikrofonun PCM səsini (16 bit, 16 kHz, mono) axıdır. Boş mətn mesajı axını bitirir. Açar birdəfəlikdir.
2. `POST /api/avatar {who}` → `{token, face, maxSecs, audio}`. `@anam-ai/js-sdk`: `createClient(token, {disableInputAudio: true})`, `SESSION_READY` gözlənilir, sonra `createAgentAudioInputStream(audio)`.
3. Cavab hər zaman olduğu kimi `talk` ilə alınır, `POST /api/say {who, text, pcm: true}` isə avatar üçün xam səs verir: `sendAudioChunk(audio)`, sonra `endSequence()`.
4. Founder sözü kəsəndə `interruptPersona()` və `endSequence()`, zəng bitəndə mütləq `stopStreaming()`: boş sessiya da ödənişlidir.

`GET /api/faces` üzləri verir, `setFace {id, face}` agentə üz seçir. Seçilməyibsə, cinsinə uyğun üz avtomatik verilir.

- `engine.mjs` iş axını və founderin əmrləri. CEO-ya zəngdə verilən əmrlər `runOrders`, məruzə `closeOrder`
- `live.mjs` Soniox və Anam · `voice.mjs` ElevenLabs
- `builder.mjs` repoda kod, budaq və pull request · `links.mjs` Render, Supabase və digər platformalar
- `ai.mjs` Claude / OpenAI · `source.mjs` link və GitHub · `store.mjs` baza və şifrələmə · `server.mjs` HTTP

## Dizayn, Figma və bildirişlər
- Dizayner agent ekranları HTML kimi çəkir (`design.mjs`, model: `CLAUDE_DESIGN_MODEL`, yoxdursa `CLAUDE_CODE_MODEL`). App: `GET /api/design?id=layihə:dizayn`.
- Figma plugini `/api/plugin/*` ünvanlarını işlədir. App-dəki birdəfəlik kodla qoşulur, yalnız dizaynları oxuyur.
- `GET /api/news?after=N&wait=1` telefon üçün bildirişləri verir.

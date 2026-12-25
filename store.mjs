// Şirkətin bütün vəziyyəti bir sənəddir. DATABASE_URL varsa Postgres-də, yoxdursa (yerli sınaq) faylda saxlanır.
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

export async function openStore({ url = process.env.DATABASE_URL, dir = process.env.DATA_DIR || "./data" } = {}) {
  if (!url) {
    const file = `${dir}/office.json`;
    await mkdir(dir, { recursive: true });
    return {
      kind: "file",
      async load() { try { return JSON.parse(await readFile(file, "utf8")); } catch (e) { if (e.code === "ENOENT") return null; throw e; } },
      async save(doc) { await writeFile(file + ".tmp", JSON.stringify(doc)); await rename(file + ".tmp", file); },
      async close() {}
    };
  }
  const { default: pg } = await import("pg");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const internal = !local && !/@[^/]*\./.test(url); // Render-in daxili ünvanında nöqtə olmur və TLS işlədilmir
  const pool = new pg.Pool({ connectionString: url.replace(/([?&])sslmode=[^&]*&?/, "$1"), max: 3, connectionTimeoutMillis: 15_000, ssl: local || internal ? false : { rejectUnauthorized: false } });
  pool.on("error", (e) => console.error("db", e.message));
  await pool.query("create schema if not exists agent_office");
  await pool.query("create table if not exists agent_office.state (id int primary key check (id = 1), doc jsonb not null, updated_at timestamptz not null default now())");
  return {
    kind: "postgres",
    async load() { return (await pool.query("select doc from agent_office.state where id = 1")).rows[0]?.doc ?? null; },
    // jsonb \u0000 simvolunu qəbul etmir
    async save(doc) { await pool.query("insert into agent_office.state (id, doc) values (1, $1) on conflict (id) do update set doc = excluded.doc, updated_at = now()", [JSON.stringify(doc).replace(/\\u0000/g, "")]); },
    async close() { await pool.end(); }
  };
}

const key = (salt) => scryptSync(process.env.OFFICE_TOKEN || "", salt, 32);
export function seal(text) {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(salt), iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [salt, iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}
export function unseal(value) {
  try {
    const [salt, iv, tag, data] = value.split(".").map((x) => Buffer.from(x, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(salt), iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
  } catch { return ""; } // giriş kodu dəyişibsə açar yenidən qoşulmalıdır
}

import { randomUUID } from "node:crypto";
import { readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { afterAll, beforeEach, vi } from "vitest";

/*
 * Každý testovací súbor dostane vlastnú prázdnu databázu SQLite so všetkými migráciami.
 * Next.js sa nahradí jednoduchými náhradami (cookies v pamäti, presmerovanie ako výnimka),
 * takže serverové akcie sa dajú volať priamo ako funkcie – bez prehliadača a UI.
 */
vi.mock("next/headers", () => import("./next-headers"));
vi.mock("next/navigation", () => import("./next-navigation"));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const file = path.join(tmpdir(), `swi-uc-${randomUUID()}.db`);
process.env.DATABASE_URL = `file:${file}`;
process.env.APP_SECRET = "testovaci-kluc-iba-pre-automaticke-testy-0123456789";
process.env.APP_URL = "https://swi.test";
delete process.env.SMTP_HOST;
delete process.env.DATABASE_AUTH_TOKEN;
(globalThis as { prisma?: unknown }).prisma = undefined;

const client = createClient({ url: process.env.DATABASE_URL });
const dir = path.resolve(import.meta.dirname, "../../prisma/migrations");
for (const name of (await readdir(dir, { withFileTypes: true }))
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()) {
  await client.executeMultiple(await readFile(path.join(dir, name, "migration.sql"), "utf8"));
}
client.close();

beforeEach(async () => {
  const { clearCookies } = await import("./next-headers");
  clearCookies();
});

afterAll(async () => {
  const { getPrisma } = await import("@/lib/prisma");
  await getPrisma().$disconnect();
  await rm(file, { force: true });
});

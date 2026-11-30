import { describe, expect, it } from "vitest";
import { uploadDocument } from "@/app/student/actions";
import { purgeExpiredDocuments } from "@/lib/retention";
import { readDecrypted } from "@/lib/storage";
import {
  auditActions,
  createApplication,
  createUser,
  createWorld,
  daysFromNow,
  db,
  form,
  loginAs,
  pdf,
} from "../support/world";

/** UC.03 Spravovať doklady k žiadosti (S.16, S.17, S.21 – S.23) */
describe("UC.03 Spravovať doklady k žiadosti", () => {
  it("nahratý doklad sa uloží zašifrovaný a dá sa prečítať iba dešifrovaný", async () => {
    const { period } = await createWorld();
    const student = await createUser("novakova");
    const app = await createApplication(student, period, { claimsSocial: true });
    await loginAs(student);

    const content = "%PDF-1.7 Potvrdenie o príjmoch domácnosti za rok 2025";
    expect(await uploadDocument(null, form({ type: "PRIJEM", file: pdf(content) }))).toEqual({ ok: true });

    const doc = await db.document.findFirstOrThrow({ where: { applicationId: app.id } });
    expect(doc).toMatchObject({ type: "PRIJEM", status: "NAHRANY", mimeType: "application/pdf" });

    const stored = await db.storedFile.findUniqueOrThrow({ where: { key: doc.storageKey } });
    expect(Buffer.from(stored.data).toString("latin1")).not.toContain("Potvrdenie");
    expect((await readDecrypted(doc.storageKey)).toString()).toBe(content);

    // Doba uchovávania: 9 mesiacov po lehote na odvolanie.
    const expected = new Date(period.appealTo);
    expected.setMonth(expected.getMonth() + 9);
    expect(doc.retainUntil).toEqual(expected);
    expect(await auditActions(doc.id)).toContain("DOKLAD_NAHRANY");
  });

  it("odmietne nepovolený formát aj príliš veľký súbor", async () => {
    const { period } = await createWorld();
    const student = await createUser("novakova");
    await createApplication(student, period, { claimsSocial: true });
    await loginAs(student);

    const text = new File(["ahoj"], "doklad.txt", { type: "text/plain" });
    expect(await uploadDocument(null, form({ type: "PRIJEM", file: text }))).toEqual({
      ok: false,
      error: "Nahrajte PDF, JPG alebo PNG.",
    });

    const big = new File([new Uint8Array(6 * 1024 * 1024)], "sken.pdf", { type: "application/pdf" });
    expect(await uploadDocument(null, form({ type: "PRIJEM", file: big }))).toEqual({
      ok: false,
      error: "Súbor môže mať najviac 5 MB.",
    });
    expect(await db.document.count()).toBe(0);
  });

  it("po doplnení vyžiadaného dokladu sa žiadosť vráti na overenie", async () => {
    const { period } = await createWorld();
    const student = await createUser("kollar");
    const app = await createApplication(student, period, {
      status: "CAKA_NA_DOPLNENIE",
      claimsSocial: true,
      documents: [{ type: "PRIJEM", status: "DOPLNIT" }],
    });
    await loginAs(student);

    expect(await uploadDocument(null, form({ type: "PRIJEM", file: pdf() }))).toEqual({ ok: true });

    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("OVERUJE_SA");
    // Pôvodná verzia zostáva v histórii, aktuálna je nová.
    expect(await db.document.count({ where: { applicationId: app.id } })).toBe(2);
  });

  it("po uplynutí doby uchovávania sa súbor zmaže, záznam o doklade zostane", async () => {
    const { period } = await createWorld();
    const student = await createUser("absolvent");
    const app = await createApplication(student, period, {
      status: "PRIDELENA",
      documents: [{ type: "PRIJEM", status: "OVERENY" }],
    });
    const doc = await db.document.findFirstOrThrow({ where: { applicationId: app.id } });
    await db.document.update({ where: { id: doc.id }, data: { retainUntil: daysFromNow(-1) } });

    expect(await purgeExpiredDocuments(db)).toBe(1);

    const purged = await db.document.findUniqueOrThrow({ where: { id: doc.id } });
    expect(purged.purgedAt).not.toBeNull();
    expect(await db.storedFile.findUnique({ where: { key: doc.storageKey } })).toBeNull();
    expect(await auditActions(doc.id)).toContain("DOKLAD_ZMAZANY_RETENCIA");
  });
});

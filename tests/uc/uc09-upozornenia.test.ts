import { afterEach, describe, expect, it, vi } from "vitest";
import { changeStatus } from "@/lib/applications";
import { sendMail } from "@/lib/mail";
import { TransitionError } from "@/lib/status";
import { createApplication, createUser, createWorld, db, emailsTo } from "../support/world";

/** UC.09 Odoslať upozornenie študentovi (S.37, S.38) */
describe("UC.09 Odoslať upozornenie študentovi", () => {
  afterEach(() => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    vi.restoreAllMocks();
  });

  it("každá zmena stavu pošle študentovi e-mail s vysvetlením a odkazom na žiadosť", async () => {
    const { period, referent } = await createWorld();
    const student = await createUser("novakova");
    const app = await createApplication(student, period, { status: "PODANA" });

    await changeStatus(app.id, "OVERUJE_SA", referent.id);

    const [mail] = await emailsTo(student.email);
    expect(mail.subject).toBe("Stav vašej žiadosti o ubytovanie: Overuje sa");
    expect(mail.body).toContain("Dobrý deň, Novakova");
    expect(mail.body).toContain("Referent kontroluje vaše doklady.");
    expect(mail.body).toContain("https://swi.test/student");
  });

  it("nepovolený prechod stavu sa nevykoná a e-mail sa nepošle", async () => {
    const { period, referent } = await createWorld();
    const student = await createUser("novakova");
    const app = await createApplication(student, period, { status: "ROZPRACOVANA" });

    await expect(changeStatus(app.id, "PRIDELENA", referent.id)).rejects.toBeInstanceOf(TransitionError);
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("ROZPRACOVANA");
    expect(await emailsTo(student.email)).toHaveLength(0);
  });

  it("každý e-mail sa zaznamená, aj keď poštový server nie je dostupný", async () => {
    await createWorld();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    // Bez SMTP servera (ukážkový režim) sa správa iba zaloguje.
    await sendMail("a@uniba.test", "Test", "Text");
    // Nedostupný server: odoslanie zlyhá, ale aplikácia pokračuje a chybu zaznamená.
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = "9";
    await sendMail("b@uniba.test", "Test", "Text");

    expect((await emailsTo("a@uniba.test"))[0].status).toBe("LOG");
    expect((await emailsTo("b@uniba.test"))[0].status).toBe("CHYBA");
  });
});

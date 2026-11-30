import { describe, expect, it } from "vitest";
import { finishReview, reviewDocument } from "@/app/referent/actions";
import {
  auditActions,
  createApplication,
  createUser,
  createWorld,
  db,
  emailsTo,
  loginAs,
} from "../support/world";

async function submittedWithIncome(status: "PODANA" | "OVERUJE_SA" = "PODANA") {
  const world = await createWorld();
  const student = await createUser("kollar");
  const app = await createApplication(student, world.period, {
    status,
    claimsSocial: true,
    documents: [{ type: "PRIJEM" }],
  });
  const doc = await db.document.findFirstOrThrow({ where: { applicationId: app.id } });
  await loginAs(world.referent);
  return { ...world, student, app, doc };
}

const statusOf = async (id: string) => (await db.application.findUniqueOrThrow({ where: { id } })).status;

/** UC.06 Overiť doklady (S.18 – S.21, S.39) */
describe("UC.06 Overiť doklady", () => {
  it("výzva na doplnenie zmení stav žiadosti a študent dostane e-mail s poznámkou", async () => {
    const { student, app, doc } = await submittedWithIncome();

    const note = "Na potvrdení chýba pečiatka zamestnávateľa.";
    expect(await reviewDocument({ documentId: doc.id, decision: "DOPLNIT", note, socialLevel: null })).toEqual({
      ok: true,
    });

    expect(await statusOf(app.id)).toBe("CAKA_NA_DOPLNENIE");
    const updated = await db.document.findUniqueOrThrow({ where: { id: doc.id } });
    expect(updated).toMatchObject({ status: "DOPLNIT", reviewNote: note });

    const mails = await emailsTo(student.email);
    const request = mails.find((m) => m.subject === "Doplňte doklad: Potvrdenie o príjme");
    expect(request?.body).toContain(note);
    expect(await auditActions(doc.id)).toContain("DOKLAD_VYZIADANE_DOPLNENIE");
  });

  it("potvrdenie o príjme sa schváli iba so stupňom sociálnej situácie", async () => {
    const { app, doc } = await submittedWithIncome();

    expect(await reviewDocument({ documentId: doc.id, decision: "OVERENY", note: "", socialLevel: null })).toEqual({
      ok: false,
      error: "Pri potvrdení o príjme zvoľte stupeň sociálnej situácie.",
    });

    expect((await reviewDocument({ documentId: doc.id, decision: "OVERENY", note: "", socialLevel: 2 })).ok).toBe(true);
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).socialLevel).toBe(2);
    expect(await auditActions(app.id)).toContain("SOCIALNA_SITUACIA_POSUDENA");
  });

  it("zamietnutie dokladu vyžaduje dôvod pre študenta", async () => {
    const { doc } = await submittedWithIncome();
    const result = await reviewDocument({ documentId: doc.id, decision: "ZAMIETNUTY", note: "", socialLevel: null });
    expect(result).toEqual({ ok: false, error: "Napíšte študentovi, čo je zle (aspoň pár slov)." });
    expect((await db.document.findUniqueOrThrow({ where: { id: doc.id } })).status).toBe("NAHRANY");
  });

  it("do vyhodnotenia pustí iba žiadosť, ktorej doklady sú posúdené", async () => {
    const { app, doc } = await submittedWithIncome("OVERUJE_SA");

    expect(await finishReview(app.id)).toEqual({
      ok: false,
      error: "Doklad „Potvrdenie o príjme“ ešte nie je posúdený.",
    });

    await reviewDocument({ documentId: doc.id, decision: "OVERENY", note: "", socialLevel: 1 });
    expect(await finishReview(app.id)).toEqual({ ok: true });
    expect(await statusOf(app.id)).toBe("VYHODNOCUJE_SA");
  });
});

import { describe, expect, it } from "vitest";
import { submitAppeal } from "@/app/student/actions";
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

const REASON = "Nesúhlasím s výsledkom, v AIS mám po opravnom termíne lepší priemer, prikladám výpis.";

/** UC.05 Podať odvolanie (S.34) */
describe("UC.05 Podať odvolanie", () => {
  it("náhradník podá odvolanie s prílohou a žiadosť prejde do stavu odvolania", async () => {
    const { period } = await createWorld();
    const student = await createUser("novakova");
    const app = await createApplication(student, period, { status: "NEPRIDELENA" });
    await loginAs(student);

    expect(await submitAppeal(null, form({ text: REASON, file: pdf("%PDF výpis", "vypis.pdf") }))).toEqual({
      ok: true,
    });

    const appeal = await db.appeal.findFirstOrThrow({
      where: { applicationId: app.id },
      include: { documents: true },
    });
    expect(appeal.status).toBe("PODANE");
    expect(appeal.text).toBe(REASON);
    expect(appeal.documents).toHaveLength(1);
    expect(appeal.documents[0]).toMatchObject({ type: "ODVOLANIE", fileName: "vypis.pdf" });
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("ODVOLANIE");
    expect(await auditActions(appeal.id)).toContain("ODVOLANIE_PODANE");
  });

  it("pred rozhodnutím o pridelení sa odvolať nedá", async () => {
    const { period } = await createWorld();
    const student = await createUser("novakova");
    await createApplication(student, period, { status: "OVERUJE_SA" });
    await loginAs(student);

    expect(await submitAppeal(null, form({ text: REASON }))).toEqual({
      ok: false,
      error: "Odvolať sa môžete až po rozhodnutí o pridelení.",
    });
    expect(await db.appeal.count()).toBe(0);
  });

  it("po lehote na odvolanie sa odvolať nedá", async () => {
    const { period } = await createWorld({
      deadlines: {
        submitFrom: daysFromNow(-60),
        submitTo: daysFromNow(-40),
        editTo: daysFromNow(-30),
        appealTo: daysFromNow(-1),
      },
    });
    const student = await createUser("novakova");
    await createApplication(student, period, { status: "PRIDELENA" });
    await loginAs(student);

    expect(await submitAppeal(null, form({ text: REASON }))).toEqual({
      ok: false,
      error: "Lehota na odvolanie uplynula.",
    });
  });

  it("odvolanie bez dostatočného odôvodnenia odmietne", async () => {
    const { period } = await createWorld();
    const student = await createUser("novakova");
    await createApplication(student, period, { status: "NEPRIDELENA" });
    await loginAs(student);

    const result = await submitAppeal(null, form({ text: "Nesúhlasím." }));
    expect(result.ok).toBe(false);
    expect(await db.appeal.count()).toBe(0);
  });
});

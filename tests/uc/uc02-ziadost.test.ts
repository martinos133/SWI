import { describe, expect, it } from "vitest";
import {
  cancelApplication,
  saveDraft,
  startApplication,
  submitApplication,
  type DraftInput,
} from "@/app/student/actions";
import { aisRecordFor } from "@/lib/ais";
import {
  auditActions,
  createApplication,
  createUser,
  createWorld,
  daysFromNow,
  db,
  loginAs,
} from "../support/world";

const draft = (over: Partial<DraftInput> = {}): DraftInput => ({
  phone: "+421 905 123 456",
  preferredBeds: 2,
  claimsSocial: false,
  claimsHealth: false,
  note: "",
  preferences: [],
  ...over,
});

const ownApplication = (studentId: string) =>
  db.application.findFirstOrThrow({
    where: { studentId },
    include: { preferences: { orderBy: { rank: "asc" } } },
  });

/** UC.02 Spravovať žiadosť o ubytovanie (S.07 – S.15) */
describe("UC.02 Spravovať žiadosť o ubytovanie", () => {
  it("založenie žiadosti prevezme údaje študenta z AIS", async () => {
    await createWorld();
    const student = await createUser("novakova");
    await loginAs(student);

    expect(await startApplication()).toEqual({ ok: true });

    const app = await ownApplication(student.id);
    const ais = aisRecordFor(student.aisId!);
    expect(app.status).toBe("ROZPRACOVANA");
    expect(app).toMatchObject({
      aisGpa: ais.gpa,
      aisDistanceKm: ais.distanceKm,
      aisYear: ais.year,
      aisProgram: ais.program,
    });
    expect(await auditActions(app.id)).toContain("AIS_SYNCHRONIZACIA");
  });

  it("neúplnú žiadosť nepustí podať, úplnú podá s poradím preferencií", async () => {
    const { mladost, druzba } = await createWorld();
    const student = await createUser("novakova");
    await loginAs(student);
    await startApplication();

    const incomplete = await submitApplication();
    expect(incomplete.ok).toBe(false);
    expect(!incomplete.ok && incomplete.error).toContain("vyplňte telefón");
    expect(!incomplete.ok && incomplete.error).toContain("vyberte aspoň jeden internát");

    expect((await saveDraft(draft({ preferences: [druzba.id, mladost.id] }))).ok).toBe(true);
    expect(await submitApplication()).toEqual({ ok: true });

    const app = await ownApplication(student.id);
    expect(app.status).toBe("PODANA");
    expect(app.submittedAt).not.toBeNull();
    expect(app.preferences.map((p) => p.dormId)).toEqual([druzba.id, mladost.id]);
  });

  it("pri uplatnení sociálnej situácie vyžaduje pred podaním doklad o príjme", async () => {
    const { mladost } = await createWorld();
    const student = await createUser("novakova");
    await loginAs(student);
    await startApplication();
    await saveDraft(draft({ claimsSocial: true, preferences: [mladost.id] }));

    const result = await submitApplication();
    expect(!result.ok && result.error).toContain("potvrdenie o príjme");
    expect((await ownApplication(student.id)).status).toBe("ROZPRACOVANA");
  });

  it("po termíne podávania sa žiadosť nedá založiť ani podať", async () => {
    const { period, mladost } = await createWorld({
      deadlines: { submitFrom: daysFromNow(-20), submitTo: daysFromNow(-1), editTo: daysFromNow(5) },
    });
    const late = await createUser("neskorsi");
    await loginAs(late);
    expect(await startApplication()).toEqual({ ok: false, error: "Podávanie žiadostí nie je otvorené." });

    const draftOwner = await createUser("rozpisany");
    await createApplication(draftOwner, period, { preferences: [mladost.id] });
    await loginAs(draftOwner);
    expect(await submitApplication()).toEqual({
      ok: false,
      error: "Termín na podávanie žiadostí uplynul.",
    });
  });

  it("študent žiadosť zruší a zrušenú už nemožno upravovať", async () => {
    const { period, mladost } = await createWorld();
    const student = await createUser("novakova");
    await createApplication(student, period, { status: "PODANA", preferences: [mladost.id] });
    await loginAs(student);

    expect(await cancelApplication()).toEqual({ ok: true });
    const app = await ownApplication(student.id);
    expect(app.status).toBe("ZRUSENA");
    expect(app.cancelledAt).not.toBeNull();

    expect(await saveDraft(draft({ preferences: [mladost.id] }))).toEqual({
      ok: false,
      error: "Žiadosť už nemožno upravovať.",
    });
  });
});

import { describe, expect, it } from "vitest";
import { approveCriteria, saveCriteria } from "@/app/komisia/actions";
import { createPeriod, saveDeadlines } from "@/app/referent/terminy/actions";
import { updateCapacity } from "@/app/spravca/actions";
import { zonedDate } from "@/lib/dates";
import { auditActions, createApplication, createUser, createWorld, db, form, loginAs } from "../support/world";

const DATES = { submitFrom: "2026-12-01", submitTo: "2026-12-20", editTo: "2027-01-10", appealTo: "2027-02-15" };

/** UC.10 Spravovať termíny, kritériá a kapacity (S.15, S.24, S.25 …) */
describe("UC.10 Spravovať termíny, kritériá a kapacity", () => {
  it("termíny konania musia nasledovať po sebe", async () => {
    const { period, referent } = await createWorld();
    await loginAs(referent);

    const wrong = await saveDeadlines(undefined, form({ periodId: period.id, ...DATES, submitTo: "2026-11-20" }));
    expect(wrong).toEqual({ error: "Koniec podávania musí byť po jeho začiatku." });

    expect(await saveDeadlines(undefined, form({ periodId: period.id, ...DATES }))).toEqual({ ok: true });
    const saved = await db.period.findUniqueOrThrow({ where: { id: period.id } });
    expect(saved.submitTo).toEqual(zonedDate("2026-12-20", "23:59"));
    expect(await auditActions(period.id)).toContain("TERMINY_ZMENENE");
  });

  it("súčet váh kritérií musí byť 100 a každá zmena ruší schválenie komisie", async () => {
    const { period, komisia } = await createWorld();
    await loginAs(komisia);
    const weights = { PROSPECH: 50, VZDIALENOST: 30, SOCIALNA: 10, ZDRAVOTNA: 10 };
    const criteria = (sumTo100: boolean) =>
      period.criteria.map((c) => ({
        id: c.id,
        description: c.description,
        weight: weights[c.key] - (!sumTo100 && c.key === "PROSPECH" ? 10 : 0),
      }));

    expect(await saveCriteria({ periodId: period.id, criteria: criteria(false) })).toEqual({
      ok: false,
      error: "Súčet váh musí byť 100, teraz je 90.",
    });

    expect(await saveCriteria({ periodId: period.id, criteria: criteria(true) })).toEqual({ ok: true });
    expect((await db.period.findUniqueOrThrow({ where: { id: period.id } })).criteriaApprovedAt).toBeNull();

    expect(await approveCriteria(period.id)).toEqual({ ok: true });
    expect((await db.period.findUniqueOrThrow({ where: { id: period.id } })).criteriaApprovedAt).not.toBeNull();
  });

  it("kapacitu nemožno znížiť pod počet už pridelených miest", async () => {
    const { period, mladost, spravca, referent } = await createWorld();
    const doubleRoom = mladost.roomTypes.find((r) => r.beds === 2)!; // kapacita 2
    for (const login of ["prvy", "druhy"]) {
      const app = await createApplication(await createUser(login), period, { status: "PRIDELENA" });
      await db.allocation.create({ data: { applicationId: app.id, roomTypeId: doubleRoom.id, confirmedBy: referent.id } });
    }
    await loginAs(spravca);

    expect(await updateCapacity(doubleRoom.id, 1)).toEqual({
      ok: false,
      error: "Pridelených je už 2 miest, kapacita nemôže byť menšia.",
    });
    expect(await updateCapacity(doubleRoom.id, 5)).toEqual({ ok: true });
    expect((await db.roomType.findUniqueOrThrow({ where: { id: doubleRoom.id } })).capacity).toBe(5);
    expect(await auditActions(doubleRoom.id)).toContain("KAPACITA_ZMENENA");
  });

  it("nové konanie prevezme kritériá, ale komisia ich musí znova schváliť", async () => {
    const { period, referent } = await createWorld();
    await loginAs(referent);

    expect(await createPeriod(undefined, form({ academicYear: "2027/28", ...DATES }))).toEqual({ ok: true });

    const next = await db.period.findUniqueOrThrow({ where: { academicYear: "2027/28" }, include: { criteria: true } });
    expect(next.isActive).toBe(true);
    expect(next.criteriaApprovedAt).toBeNull();
    expect(next.criteria.map((c) => [c.key, c.weight]).sort()).toEqual(
      period.criteria.map((c) => [c.key, c.weight]).sort(),
    );
    expect((await db.period.findUniqueOrThrow({ where: { id: period.id } })).isActive).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { ApplicationStatus } from "@/generated/prisma/enums";
import { computeRun, confirmRun } from "@/lib/evaluation";
import { appealAdjustment, latestConfirmedEntry } from "@/lib/standing";
import { JOURNEY, STATUS } from "@/lib/status";
import { createApplication, createUser, createWorld, db } from "../support/world";

/** UC.04 Sledovať stav žiadosti a body (S.17, S.33) */
describe("UC.04 Sledovať stav žiadosti a body", () => {
  it("body vidí študent až po potvrdení výpočtu, s rozpisom podľa kritérií", async () => {
    const { period, mladost, referent } = await createWorld();
    const student = await createUser("novakova");
    const app = await createApplication(student, period, {
      status: "VYHODNOCUJE_SA",
      preferences: [mladost.id],
    });

    const run = await computeRun(period.id, referent.id);
    expect(await latestConfirmedEntry(app.id)).toBeNull();

    await confirmRun(run.id, referent.id);
    const entry = await latestConfirmedEntry(app.id);
    expect(entry).not.toBeNull();
    expect(entry!.rank).toBe(1);
    expect(entry!.criteria.map((c) => c.key)).toEqual(["PROSPECH", "VZDIALENOST", "SOCIALNA", "ZDRAVOTNA"]);

    const sum = entry!.criteria.reduce((s, c) => s + (entry!.breakdown[c.key]?.points ?? 0), 0);
    expect(sum).toBeCloseTo(entry!.points, 2);
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("PRIDELENA");
  });

  it("každý stav má vysvetlenie pre študenta a miesto na časovej osi konania", () => {
    for (const status of Object.values(ApplicationStatus)) {
      expect(STATUS[status].forStudent.length).toBeGreaterThan(10);
      if (status !== "ZRUSENA") {
        expect(JOURNEY.some((step) => step.covers.includes(status))).toBe(true);
      }
    }
  });

  it("k bodom sa pripočíta iba úprava z uznaného odvolania", () => {
    expect(
      appealAdjustment([
        { status: "UZNANE", pointsAdjustment: 2.5 },
        { status: "ZAMIETNUTE", pointsAdjustment: 10 },
        { status: "PODANE", pointsAdjustment: null },
      ]),
    ).toBe(2.5);
    expect(appealAdjustment([])).toBe(0);
  });
});

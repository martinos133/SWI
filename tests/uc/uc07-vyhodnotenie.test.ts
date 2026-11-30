import { describe, expect, it } from "vitest";
import { computeRun, confirmRun, verifyRun } from "@/lib/evaluation";
import { createApplication, createUser, createWorld, db } from "../support/world";

/*
 * UC.07 Vyhodnotiť poradie a prideliť miesta (S.24 – S.32).
 * Samotný výpočet bodov a návrh pridelenia testuje aj src/lib/ranking.test.ts (8 testov).
 */

async function sixCandidates() {
  const world = await createWorld();
  const apps = [];
  for (let i = 0; i < 6; i++) {
    const student = await createUser(`student${i}`);
    apps.push(
      await createApplication(student, world.period, {
        status: "VYHODNOCUJE_SA",
        preferences: [world.mladost.id, world.druzba.id],
      }),
    );
  }
  return { ...world, apps };
}

describe("UC.07 Vyhodnotiť poradie a prideliť miesta", () => {
  it("bez kritérií schválených komisiou sa poradie nevypočíta", async () => {
    const { period, mladost, referent } = await createWorld({ approved: false });
    const student = await createUser("novakova");
    await createApplication(student, period, { status: "VYHODNOCUJE_SA", preferences: [mladost.id] });

    await expect(computeRun(period.id, referent.id)).rejects.toThrow(
      "Kritériá ešte neschválila ubytovacia komisia.",
    );
    expect(await db.rankingRun.count()).toBe(0);
  });

  it("potvrdenie pridelí miesta podľa poradia a nikdy neprekročí kapacitu", async () => {
    const { period, referent } = await sixCandidates(); // 6 žiadostí, 4 miesta

    const run = await computeRun(period.id, referent.id);
    const outcome = await confirmRun(run.id, referent.id);
    expect(outcome.assigned).toHaveLength(4);
    expect(outcome.waitlisted).toHaveLength(2);

    const rooms = await db.roomType.findMany({ include: { _count: { select: { allocations: true } } } });
    for (const room of rooms) expect(room._count.allocations).toBeLessThanOrEqual(room.capacity);

    // Miesta dostanú prví štyria v poradí, poslední dvaja sú náhradníci.
    const entries = await db.rankingEntry.findMany({
      where: { runId: run.id },
      orderBy: { rank: "asc" },
      include: { application: true },
    });
    expect(entries.map((e) => e.application.status)).toEqual([
      "PRIDELENA",
      "PRIDELENA",
      "PRIDELENA",
      "PRIDELENA",
      "NEPRIDELENA",
      "NEPRIDELENA",
    ]);
  });

  it("uložený výpočet sa dá z uložených vstupov zopakovať s rovnakými bodmi", async () => {
    const { period, referent } = await sixCandidates();
    const run = await computeRun(period.id, referent.id);
    expect(await verifyRun(run.id)).toEqual([]);
  });

  it("ten istý výpočet sa nedá potvrdiť dvakrát", async () => {
    const { period, referent } = await sixCandidates();
    const run = await computeRun(period.id, referent.id);
    await confirmRun(run.id, referent.id);

    await expect(confirmRun(run.id, referent.id)).rejects.toThrow("Tento výpočet je už potvrdený.");
    expect(await db.allocation.count()).toBe(4);
  });
});

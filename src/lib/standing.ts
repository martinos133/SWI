import "server-only";
import type { AppealStatus } from "@/generated/prisma/enums";
import { db } from "./db";
import type { BreakdownItem } from "./ranking";

/**
 * Body študenta z posledného potvrdeného výpočtu poradia (UC.04, S.33).
 * Nepotvrdený návrh študent nevidí – kým referent výpočet nepotvrdí, vráti null.
 */
export async function latestConfirmedEntry(applicationId: string) {
  const entry = await db.rankingEntry.findFirst({
    where: { applicationId, run: { confirmedAt: { not: null } } },
    orderBy: { run: { confirmedAt: "desc" } },
    include: { run: true },
  });
  if (!entry) return null;
  return {
    rank: entry.rank,
    points: entry.points,
    breakdown: JSON.parse(entry.breakdown) as Record<string, BreakdownItem>,
    criteria: JSON.parse(entry.run.criteriaSnapshot) as { key: string; name: string; weight: number }[],
  };
}

export type ConfirmedEntry = NonNullable<Awaited<ReturnType<typeof latestConfirmedEntry>>>;

/** Úprava bodov, ktorú priznala komisia v uznaných odvolaniach (UC.08). */
export function appealAdjustment(
  appeals: { status: AppealStatus; pointsAdjustment: number | null }[],
) {
  return appeals.reduce(
    (sum, a) => sum + (a.status === "UZNANE" ? (a.pointsAdjustment ?? 0) : 0),
    0,
  );
}

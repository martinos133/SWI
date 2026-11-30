import { describe, expect, it } from "vitest";
import { decideAppeal } from "@/app/komisia/actions";
import {
  auditActions,
  createApplication,
  createUser,
  createWorld,
  db,
  emailsTo,
  loginAs,
} from "../support/world";

async function pendingAppeal() {
  const world = await createWorld();
  const student = await createUser("novakova");
  const app = await createApplication(student, world.period, { status: "ODVOLANIE" });
  const appeal = await db.appeal.create({
    data: { applicationId: app.id, text: "Žiadam o prehodnotenie, doložila som zdravotný doklad." },
  });
  await loginAs(world.komisia);
  return { ...world, student, app, appeal, druzbaRoom: world.druzba.roomTypes[0] };
}

const NOTE = "Komisia uznala doložený zdravotný doklad.";

/** UC.08 Rozhodnúť o odvolaní (S.35, S.36, S.39) */
describe("UC.08 Rozhodnúť o odvolaní", () => {
  it("vyhovenie pridelí miesto, upraví body a študent dostane e-mail", async () => {
    const { student, app, appeal, druzbaRoom } = await pendingAppeal();

    expect(
      await decideAppeal({ appealId: appeal.id, upheld: true, note: NOTE, roomTypeId: druzbaRoom.id, pointsAdjustment: 5 }),
    ).toEqual({ ok: true });

    const decided = await db.appeal.findUniqueOrThrow({ where: { id: appeal.id } });
    expect(decided).toMatchObject({ status: "UZNANE", pointsAdjustment: 5, decisionNote: NOTE });
    const fresh = await db.application.findUniqueOrThrow({ where: { id: app.id }, include: { allocation: true } });
    expect(fresh.status).toBe("PRIDELENA");
    expect(fresh.allocation?.roomTypeId).toBe(druzbaRoom.id);

    expect(await auditActions(app.id)).toContain("BODY_ZMENENE");
    expect((await emailsTo(student.email)).map((m) => m.subject)).toContain("Odvolaniu sa vyhovelo");
  });

  it("zamietnutie vyžaduje odôvodnenie a študent zostáva náhradníkom", async () => {
    const { app, appeal } = await pendingAppeal();

    const short = await decideAppeal({ appealId: appeal.id, upheld: false, note: "nie", roomTypeId: null, pointsAdjustment: null });
    expect(short).toEqual({ ok: false, error: "Odôvodnite rozhodnutie aspoň jednou vetou." });

    const note = "Doložený doklad nemení výsledok, bodový rozdiel je príliš veľký.";
    expect(await decideAppeal({ appealId: appeal.id, upheld: false, note, roomTypeId: null, pointsAdjustment: null })).toEqual({
      ok: true,
    });
    expect((await db.appeal.findUniqueOrThrow({ where: { id: appeal.id } })).status).toBe("ZAMIETNUTE");
    const fresh = await db.application.findUniqueOrThrow({ where: { id: app.id }, include: { allocation: true } });
    expect(fresh.status).toBe("NEPRIDELENA");
    expect(fresh.allocation).toBeNull();
  });

  it("plnú izbu nepridelí a odvolanie zostane nerozhodnuté", async () => {
    const { period, app, appeal, druzbaRoom, referent } = await pendingAppeal();
    // Jediné miesto v Družbe už má iný študent.
    const other = await createApplication(await createUser("obsadil"), period, { status: "PRIDELENA" });
    await db.allocation.create({ data: { applicationId: other.id, roomTypeId: druzbaRoom.id, confirmedBy: referent.id } });

    const result = await decideAppeal({ appealId: appeal.id, upheld: true, note: NOTE, roomTypeId: druzbaRoom.id, pointsAdjustment: null });
    expect(result).toEqual({ ok: false, error: "V internáte Družba už nie je voľné miesto tohto typu." });

    expect((await db.appeal.findUniqueOrThrow({ where: { id: appeal.id } })).status).toBe("PODANE");
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("ODVOLANIE");
  });

  it("o jednom odvolaní sa nedá rozhodnúť dvakrát", async () => {
    const { appeal } = await pendingAppeal();
    const input = { appealId: appeal.id, upheld: false, note: NOTE, roomTypeId: null, pointsAdjustment: null };
    expect((await decideAppeal(input)).ok).toBe(true);
    expect(await decideAppeal({ ...input, upheld: true })).toEqual({ ok: false, error: "Odvolanie už je rozhodnuté." });
  });
});

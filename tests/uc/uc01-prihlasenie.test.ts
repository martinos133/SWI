import { generate } from "otplib";
import { describe, expect, it } from "vitest";
import { ssoSignIn, verifySecondFactor } from "@/app/login/actions";
import { startReview } from "@/app/referent/actions";
import { requireUser } from "@/lib/auth";
import { auditActions, createUser, createWorld, db, form, loginAs } from "../support/world";

/** UC.01 Prihlásiť sa do systému (S.01 – S.06) */
describe("UC.01 Prihlásiť sa do systému", () => {
  it("študent sa prihlási univerzitným kontom a druhým faktorom a dostane sa do svojej časti", async () => {
    await createWorld();
    const student = await createUser("novakova");

    await expect(ssoSignIn(undefined, form({ login: "novakova" }))).rejects.toMatchObject({
      url: "/login/overenie",
    });
    // Po SSO, ale bez druhého faktora, ešte nemá prístup.
    await expect(requireUser(["STUDENT"])).rejects.toMatchObject({ url: "/login/overenie" });

    const code = await generate({ secret: student.totpSecret });
    await expect(verifySecondFactor(undefined, form({ code }))).rejects.toMatchObject({
      url: "/student",
    });
    await expect(requireUser(["STUDENT"])).resolves.toMatchObject({
      login: "novakova",
      role: "STUDENT",
    });
  });

  it("konto, ktoré nie je v univerzitnom adresári, sa neprihlási", async () => {
    await createWorld();
    const result = await ssoSignIn(undefined, form({ login: "neznamy" }));
    expect(result?.error).toContain("neexistuje");
    expect(await db.session.count()).toBe(0);
  });

  it("po piatich nesprávnych kódoch sa konto dočasne zablokuje", async () => {
    await createWorld();
    const student = await createUser("kollar");
    const valid = await generate({ secret: student.totpSecret });
    const wrong = String((Number(valid) + 500_000) % 1_000_000).padStart(6, "0");

    await expect(ssoSignIn(undefined, form({ login: "kollar" }))).rejects.toThrow();
    for (let i = 0; i < 4; i++) {
      const result = await verifySecondFactor(undefined, form({ code: wrong }));
      expect(result?.error).toContain("Kód nesedí");
    }
    await expect(verifySecondFactor(undefined, form({ code: wrong }))).rejects.toMatchObject({
      url: "/login?dovod=pokusy",
    });

    const locked = await db.user.findUniqueOrThrow({ where: { id: student.id } });
    expect(locked.otpLockedUntil!.getTime()).toBeGreaterThan(Date.now());
    expect(await auditActions(student.id)).toContain("PRIHLASENIE_ZABLOKOVANE");

    // Ani správny postup sa počas blokovania nepodarí.
    const retry = await ssoSignIn(undefined, form({ login: "kollar" }));
    expect(retry?.error).toContain("zablokované");
  });

  it("používateľ sa nedostane k funkciám inej roly", async () => {
    const { period } = await createWorld();
    const student = await createUser("benko");

    // Neprihlásený → na prihlásenie.
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });

    // Študent sa pokúsi spustiť akciu referenta → vráti sa do svojej časti a nič sa nezmení.
    await loginAs(student);
    const app = await db.application.create({
      data: { studentId: student.id, periodId: period.id, status: "PODANA" },
    });
    await expect(startReview(app.id)).rejects.toMatchObject({ url: "/student" });
    expect((await db.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("PODANA");
  });
});

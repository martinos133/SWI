import { generateSecret } from "otplib";
import type { ApplicationStatus, DocumentStatus, DocumentType, Role } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";
import { storeEncrypted } from "@/lib/storage";
import { clearCookies } from "./next-headers";

/**
 * Testovacie dáta: jedno konanie, dva internáty, tím a študenti.
 * Každý test si ich vytvorí sám nad prázdnou databázou.
 */
export const db = getPrisma();

const DAY = 24 * 60 * 60 * 1000;
export const daysFromNow = (n: number) => new Date(Date.now() + n * DAY);

/** Vyprázdni všetky tabuľky (poradie rešpektuje cudzie kľúče). */
export async function resetDb() {
  for (const table of [
    "EmailLog",
    "AuditLog",
    "StoredFile",
    "Allocation",
    "RankingEntry",
    "RankingRun",
    "Document",
    "Appeal",
    "Preference",
    "Application",
    "RoomType",
    "Dorm",
    "Criterion",
    "Period",
    "Session",
    "User",
  ]) {
    await db.$executeRawUnsafe(`DELETE FROM "${table}"`);
  }
}

type Deadlines = { submitFrom: Date; submitTo: Date; editTo: Date; appealTo: Date };

/** Podávanie práve prebieha: začalo pred 5 dňami, končí o 10 dní. */
export const OPEN: Deadlines = {
  submitFrom: daysFromNow(-5),
  submitTo: daysFromNow(10),
  editTo: daysFromNow(15),
  appealTo: daysFromNow(40),
};

export async function createWorld(options: { deadlines?: Partial<Deadlines>; approved?: boolean } = {}) {
  await resetDb();
  const period = await db.period.create({
    data: {
      academicYear: "2026/27",
      ...OPEN,
      ...options.deadlines,
      isActive: true,
      criteriaApprovedAt: options.approved === false ? null : new Date(),
      criteria: {
        create: [
          { key: "PROSPECH", name: "Prospech", weight: 40, description: "Vážený študijný priemer z AIS." },
          { key: "VZDIALENOST", name: "Vzdialenosť", weight: 30, description: "Vzdialenosť trvalého bydliska v km." },
          { key: "SOCIALNA", name: "Sociálna situácia", weight: 20, description: "Stupeň posúdený referentom z dokladu." },
          { key: "ZDRAVOTNA", name: "Osobitné potreby", weight: 10, description: "Overený zdravotný doklad." },
        ],
      },
    },
    include: { criteria: true },
  });

  // Kapacita spolu 4 miesta: Mladosť 1 + 2, Družba 1.
  const mladost = await db.dorm.create({
    data: {
      code: "ML",
      name: "Mladosť",
      address: "Staré Grunty 53, Bratislava",
      roomTypes: {
        create: [
          { beds: 1, label: "Jednolôžková izba", capacity: 1 },
          { beds: 2, label: "Dvojlôžková izba", capacity: 2 },
        ],
      },
    },
    include: { roomTypes: { orderBy: { beds: "asc" } } },
  });
  const druzba = await db.dorm.create({
    data: {
      code: "DR",
      name: "Družba",
      address: "Botanická 25, Bratislava",
      roomTypes: { create: [{ beds: 2, label: "Dvojlôžková izba", capacity: 1 }] },
    },
    include: { roomTypes: true },
  });

  return {
    period,
    mladost,
    druzba,
    referent: await createUser("referent", "REFERENT"),
    komisia: await createUser("komisia", "KOMISIA"),
    spravca: await createUser("spravca", "SPRAVCA"),
  };
}

export async function createUser(login: string, role: Role = "STUDENT") {
  return db.user.create({
    data: {
      login,
      email: `${login}@uniba.test`,
      name: login.charAt(0).toUpperCase() + login.slice(1),
      role,
      aisId: role === "STUDENT" ? `AIS-${login}` : null,
      totpSecret: generateSecret(),
    },
  });
}

/** Prihlási používateľa vrátane overeného druhého faktora (cookie v pamäti). */
export async function loginAs(user: { id: string }) {
  clearCookies();
  await createSession(user.id);
  await db.session.updateMany({ where: { userId: user.id }, data: { verified: true } });
}

export async function createApplication(
  student: { id: string },
  period: { id: string },
  options: {
    status?: ApplicationStatus;
    preferences?: string[];
    claimsSocial?: boolean;
    claimsHealth?: boolean;
    gpa?: number;
    documents?: { type: DocumentType; status?: DocumentStatus }[];
  } = {},
) {
  const status = options.status ?? "ROZPRACOVANA";
  const app = await db.application.create({
    data: {
      studentId: student.id,
      periodId: period.id,
      status,
      phone: "+421 905 123 456",
      aisYear: 2,
      aisGpa: options.gpa ?? 1.5,
      aisDistanceKm: 300,
      claimsSocial: options.claimsSocial ?? false,
      claimsHealth: options.claimsHealth ?? false,
      submittedAt: status === "ROZPRACOVANA" ? null : daysFromNow(-1),
      preferences: {
        create: (options.preferences ?? []).map((dormId, i) => ({ dormId, rank: i + 1 })),
      },
    },
  });
  for (const doc of options.documents ?? []) {
    await db.document.create({
      data: {
        applicationId: app.id,
        type: doc.type,
        status: doc.status ?? "NAHRANY",
        fileName: "doklad.pdf",
        mimeType: "application/pdf",
        size: 9,
        storageKey: await storeEncrypted(Buffer.from("%PDF-test")),
        retainUntil: daysFromNow(300),
      },
    });
  }
  return app;
}

export const pdf = (content = "%PDF-1.7 potvrdenie", name = "potvrdenie.pdf") =>
  new File([content], name, { type: "application/pdf" });

export function form(fields: Record<string, string | Blob>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

export const emailsTo = (to: string) => db.emailLog.findMany({ where: { to }, orderBy: { createdAt: "asc" } });

export const auditActions = async (entityId: string) =>
  (await db.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: "asc" } })).map((a) => a.action);

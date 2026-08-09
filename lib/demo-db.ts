import { promises as fs } from "node:fs";
import path from "node:path";
import { DEFAULT_CAMIONES, DEFAULT_USERS } from "@/lib/constants";
import { ProblemaRecord, ReporteRecord, UserRole } from "@/lib/types";

interface DemoDbUser {
  uid: string;
  email: string;
  nombre: string;
  role: UserRole;
  activo: boolean;
}

interface DemoDb {
  users: DemoDbUser[];
  camiones: { id: string; etiqueta: string; activo: boolean }[];
  reportes: ReporteRecord[];
  problemas: ProblemaRecord[];
}

const DB_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DB_DIR, "demo-db.json");

function uidFromEmail(email: string) {
  return `demo-${email.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function initialDb(): DemoDb {
  return {
    users: DEFAULT_USERS.map((user) => ({
      uid: uidFromEmail(user.email),
      email: user.email,
      nombre: user.nombre,
      role: user.role,
      activo: true,
    })),
    camiones: DEFAULT_CAMIONES,
    reportes: [],
    problemas: [],
  };
}

async function ensureDb() {
  await fs.mkdir(DB_DIR, { recursive: true });
  try {
    await fs.access(DB_FILE);
  } catch {
    await fs.writeFile(DB_FILE, JSON.stringify(initialDb(), null, 2), "utf8");
  }
}

async function readDb(): Promise<DemoDb> {
  await ensureDb();
  const raw = await fs.readFile(DB_FILE, "utf8");
  const parsed = JSON.parse(raw) as Partial<DemoDb>;

  // Sync names/passwords from DEFAULT_USERS so edits to constants.ts are reflected immediately
  const storedUsers = parsed.users ?? initialDb().users;
  const syncedUsers = storedUsers.map((stored) => {
    const seed = DEFAULT_USERS.find((u) => u.email.toLowerCase() === stored.email.toLowerCase());
    return seed ? { ...stored, nombre: seed.nombre } : stored;
  });
  // Add any new users from DEFAULT_USERS not yet in the DB
  for (const seed of DEFAULT_USERS) {
    const exists = syncedUsers.some((u) => u.email.toLowerCase() === seed.email.toLowerCase());
    if (!exists) {
      syncedUsers.push({ uid: uidFromEmail(seed.email), email: seed.email, nombre: seed.nombre, role: seed.role, activo: true });
    }
  }

  return {
    users: syncedUsers,
    camiones: parsed.camiones ?? initialDb().camiones,
    reportes: parsed.reportes ?? [],
    problemas: parsed.problemas ?? [],
  };
}

async function writeDb(db: DemoDb) {
  await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

function normalizeReport(report: ReporteRecord): ReporteRecord {
  const rawChecks = report.checks as ReporteRecord["checks"] & {
    seAgrego?: boolean;
    repusoAceiteDetalle?: string;
    repusoAguaDetalle?: string;
  };
  return {
    ...report,
    checks: {
      revisoAceite: Boolean(rawChecks.revisoAceite),
      repusoAceite: Boolean(rawChecks.repusoAceite),
      repusoAceiteDetalle: String(rawChecks.repusoAceiteDetalle ?? ""),
      revisoAgua: Boolean(rawChecks.revisoAgua),
      repusoAgua: Boolean(rawChecks.repusoAgua ?? rawChecks.seAgrego),
      repusoAguaDetalle: String(rawChecks.repusoAguaDetalle ?? ""),
    },
  };
}

export async function resetDemoDb() {
  await writeDb(initialDb());
}

export async function demoLogin(email: string, password: string) {
  const userSeed = DEFAULT_USERS.find(
    (user) => user.email.toLowerCase() === email.toLowerCase() && user.password === password,
  );

  if (!userSeed) {
    return null;
  }

  const db = await readDb();
  const user = db.users.find((item) => item.email.toLowerCase() === email.toLowerCase());
  if (!user || !user.activo) {
    return null;
  }

  return {
    uid: user.uid,
    email: user.email,
    nombre: user.nombre,
    role: user.role,
  };
}

export async function getDemoUserByUid(uid: string) {
  const db = await readDb();
  return db.users.find((user) => user.uid === uid && user.activo) ?? null;
}

export async function listDemoUsers() {
  const db = await readDb();
  return db.users
    .filter((user) => user.activo)
    .map((user) => ({
      uid: user.uid,
      email: user.email,
      nombre: user.nombre,
      role: user.role,
    }));
}

export async function listDemoCamiones() {
  const db = await readDb();
  return db.camiones.filter((camion) => camion.activo);
}

export async function listDemoReports() {
  const db = await readDb();
  return [...db.reportes]
    .map((report) => normalizeReport(report))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listDemoProblemas() {
  const db = await readDb();
  return [...db.problemas].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getDemoReportById(reportId: string) {
  const db = await readDb();
  const report = db.reportes.find((item) => item.id === reportId);
  return report ? normalizeReport(report) : null;
}

export async function createDemoReport(input: {
  usuarioId: string;
  usuarioNombre: string;
  usuarioEmail: string;
  loginAt: string;
  camionId: string;
  camionEtiqueta: string;
  kmInicial: number;
  revisoAceite: boolean;
  repusoAceite: boolean;
  repusoAceiteDetalle?: string;
  revisoAgua: boolean;
  repusoAgua: boolean;
  repusoAguaDetalle?: string;
  observaciones: string;
}) {
  const db = await readDb();

  const now = new Date();
  const fechaKey = now.toISOString().slice(0, 10);

  const existing = db.reportes.find(
    (report) => report.usuarioId === input.usuarioId && report.fechaKey === fechaKey,
  );
  if (existing) {
    throw new Error("Ya existe un reporte para este chofer en el día de hoy.");
  }

  const report: ReporteRecord = {
    id: `demo-rpt-${Date.now()}`,
    usuarioId: input.usuarioId,
    usuarioNombre: input.usuarioNombre,
    usuarioEmail: input.usuarioEmail,
    role: "chofer",
    loginAt: input.loginAt,
    fechaKey,
    camionId: input.camionId,
    camionEtiqueta: input.camionEtiqueta,
    kmInicial: input.kmInicial,
    checks: {
      revisoAceite: input.revisoAceite,
      repusoAceite: input.repusoAceite,
      repusoAceiteDetalle: input.repusoAceite ? String(input.repusoAceiteDetalle ?? "") : "",
      revisoAgua: input.revisoAgua,
      repusoAgua: input.repusoAgua,
      repusoAguaDetalle: input.repusoAgua ? String(input.repusoAguaDetalle ?? "") : "",
    },
    observaciones: input.observaciones,
    estado: "pendiente",
    sheetsStatus: "pendiente",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  db.reportes.push(report);
  await writeDb(db);

  return report;
}

export async function createDemoProblema(input: {
  usuarioId: string;
  usuarioNombre: string;
  usuarioEmail: string;
  loginAt: string;
  camionId: string;
  camionEtiqueta: string;
  problemaTitulo: string;
  problemaDetalle: string;
}) {
  const db = await readDb();

  const now = new Date();
  const problema: ProblemaRecord = {
    id: `demo-prb-${Date.now()}`,
    usuarioId: input.usuarioId,
    usuarioNombre: input.usuarioNombre,
    usuarioEmail: input.usuarioEmail,
    role: "chofer",
    loginAt: input.loginAt,
    fechaKey: now.toISOString().slice(0, 10),
    camionId: input.camionId,
    camionEtiqueta: input.camionEtiqueta,
    problemaTitulo: input.problemaTitulo,
    problemaDetalle: input.problemaDetalle,
    estado: "pendiente",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  db.problemas.push(problema);
  await writeDb(db);

  return problema;
}

export async function updateDemoReportStatus(reportId: string, estado: "aprobado" | "rechazado") {
  const db = await readDb();
  const index = db.reportes.findIndex((report) => report.id === reportId);
  if (index === -1) {
    throw new Error("Reporte no encontrado.");
  }

  db.reportes[index] = {
    ...db.reportes[index],
    estado,
    updatedAt: new Date().toISOString(),
  };

  await writeDb(db);
  return db.reportes[index];
}

export async function updateDemoProblemaStatus(problemId: string, estado: "aprobado" | "rechazado") {
  const db = await readDb();
  const index = db.problemas.findIndex((problem) => problem.id === problemId);
  if (index === -1) {
    throw new Error("Problema no encontrado.");
  }

  db.problemas[index] = {
    ...db.problemas[index],
    estado,
    updatedAt: new Date().toISOString(),
  };

  await writeDb(db);
  return db.problemas[index];
}

export async function updateDemoReportSheetsStatus(
  reportId: string,
  sheetsStatus: "ok" | "error" | "pendiente",
  sheetsError?: string,
) {
  const db = await readDb();
  const index = db.reportes.findIndex((report) => report.id === reportId);
  if (index === -1) {
    throw new Error("Reporte no encontrado.");
  }

  db.reportes[index] = {
    ...db.reportes[index],
    sheetsStatus,
    sheetsError,
    updatedAt: new Date().toISOString(),
  };

  await writeDb(db);
  return db.reportes[index];
}

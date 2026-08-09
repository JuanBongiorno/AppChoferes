import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import {
  createDemoReport,
  getDemoUserByUid,
  listDemoCamiones,
  listDemoReports,
  updateDemoReportSheetsStatus,
} from "@/lib/demo-db";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { appendReportToGoogleSheet } from "@/lib/sheets";
import { ReporteRecord } from "@/lib/types";

const reportSchema = z.object({
  kmInicial: z.number().positive(),
  camionId: z.string().min(1),
  revisoAceite: z.boolean(),
  repusoAceite: z.boolean(),
  repusoAceiteDetalle: z.string().max(220).optional().default(""),
  revisoAgua: z.boolean(),
  repusoAgua: z.boolean(),
  repusoAguaDetalle: z.string().max(220).optional().default(""),
  observaciones: z.string().max(500),
  loginAt: z.string().datetime(),
});

function getDateKey(now: Date) {
  return now.toISOString().slice(0, 10);
}

function extractBearerToken(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }
  return authorization.replace("Bearer ", "").trim();
}

function serializeReport(id: string, data: FirebaseFirestore.DocumentData): ReporteRecord {
  return {
    id,
    usuarioId: String(data.usuarioId),
    usuarioNombre: String(data.usuarioNombre),
    usuarioEmail: String(data.usuarioEmail),
    role: data.role === "admin" ? "admin" : "chofer",
    loginAt: String(data.loginAt),
    fechaKey: String(data.fechaKey),
    camionId: String(data.camionId),
    camionEtiqueta: String(data.camionEtiqueta),
    kmInicial: Number(data.kmInicial),
    checks: {
      revisoAceite: Boolean(data.checks?.revisoAceite),
      repusoAceite: Boolean(data.checks?.repusoAceite),
      repusoAceiteDetalle: String(data.checks?.repusoAceiteDetalle ?? ""),
      revisoAgua: Boolean(data.checks?.revisoAgua),
      repusoAgua: Boolean(data.checks?.repusoAgua ?? data.checks?.seAgrego),
      repusoAguaDetalle: String(data.checks?.repusoAguaDetalle ?? ""),
    },
    observaciones: String(data.observaciones ?? ""),
    estado: data.estado === "aprobado" ? "aprobado" : data.estado === "rechazado" ? "rechazado" : "pendiente",
    sheetsStatus: data.sheetsStatus === "ok" ? "ok" : data.sheetsStatus === "error" ? "error" : "pendiente",
    sheetsError: data.sheetsError ? String(data.sheetsError) : undefined,
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
  };
}

export async function POST(request: NextRequest) {
  try {
    const payload = reportSchema.parse(await request.json());

    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");
      const demoNombre = request.headers.get("x-demo-nombre") ?? "Chofer";
      const demoEmail = request.headers.get("x-demo-email") ?? "chofer@demo.local";

      if (!demoUid || demoRole !== "chofer") {
        return NextResponse.json({ error: "No autorizado en modo demo." }, { status: 401 });
      }

      const demoUser = await getDemoUserByUid(demoUid);
      if (!demoUser || demoUser.role !== "chofer") {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      const camiones = await listDemoCamiones();
      const camion = camiones.find((item) => item.id === payload.camionId);
      if (!camion) {
        return NextResponse.json({ error: "Camión no encontrado." }, { status: 404 });
      }

      let report: ReporteRecord;
      try {
        if (payload.repusoAceite && !payload.repusoAceiteDetalle.trim()) {
          return NextResponse.json(
            { error: "Completá el detalle de reposición de aceite (por qué y cuánto)." },
            { status: 400 },
          );
        }

        if (payload.repusoAgua && !payload.repusoAguaDetalle.trim()) {
          return NextResponse.json(
            { error: "Completá el detalle de reposición de agua (por qué y cuánto)." },
            { status: 400 },
          );
        }

        report = await createDemoReport({
          usuarioId: demoUid,
          usuarioNombre: demoNombre,
          usuarioEmail: demoEmail,
          loginAt: payload.loginAt,
          camionId: payload.camionId,
          camionEtiqueta: camion.etiqueta,
          kmInicial: payload.kmInicial,
          revisoAceite: payload.revisoAceite,
          repusoAceite: payload.repusoAceite,
          repusoAceiteDetalle: payload.repusoAceite ? payload.repusoAceiteDetalle.trim() : "",
          revisoAgua: payload.revisoAgua,
          repusoAgua: payload.repusoAgua,
          repusoAguaDetalle: payload.repusoAgua ? payload.repusoAguaDetalle.trim() : "",
          observaciones: payload.observaciones,
        });
      } catch (demoError) {
        const message = demoError instanceof Error ? demoError.message : "No se pudo crear reporte demo.";
        const status = message.includes("Ya existe un reporte") ? 409 : 500;
        return NextResponse.json({ error: message }, { status });
      }

      let sheetsStatus: "ok" | "error" = "ok";
      let sheetsErrorMessage = "";

      try {
        await appendReportToGoogleSheet(report);
        await updateDemoReportSheetsStatus(report.id, "ok");
      } catch (sheetError) {
        sheetsStatus = "error";
        sheetsErrorMessage = sheetError instanceof Error ? sheetError.message : "Error exportando a Sheets";
        await updateDemoReportSheetsStatus(report.id, "error", sheetsErrorMessage);
      }

      return NextResponse.json(
        {
          id: report.id,
          sheetsStatus,
          sheetsError: sheetsErrorMessage || undefined,
        },
        { status: 201 },
      );
    }

    const token = extractBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const userRef = adminDb.collection("usuarios").doc(decodedToken.uid);
    const userSnapshot = await userRef.get();

    if (!userSnapshot.exists) {
      return NextResponse.json({ error: "Perfil de usuario no encontrado." }, { status: 403 });
    }

    const user = userSnapshot.data();
    if (!user || user.role !== "chofer") {
      return NextResponse.json({ error: "Solo choferes pueden crear reportes." }, { status: 403 });
    }

    const now = new Date();
    const fechaKey = getDateKey(now);

    const existingReportQuery = await adminDb
      .collection("reportes")
      .where("usuarioId", "==", decodedToken.uid)
      .where("fechaKey", "==", fechaKey)
      .limit(1)
      .get();

    if (!existingReportQuery.empty) {
      return NextResponse.json(
        { error: "Ya existe un reporte para este chofer en el día de hoy." },
        { status: 409 },
      );
    }

    const camionRef = adminDb.collection("camiones").doc(payload.camionId);
    const camionSnapshot = await camionRef.get();
    if (!camionSnapshot.exists) {
      return NextResponse.json({ error: "Camión no encontrado." }, { status: 404 });
    }

    const camionEtiqueta = String(camionSnapshot.data()?.etiqueta ?? payload.camionId);

    if (payload.repusoAceite && !payload.repusoAceiteDetalle.trim()) {
      return NextResponse.json(
        { error: "Completá el detalle de reposición de aceite (por qué y cuánto)." },
        { status: 400 },
      );
    }

    if (payload.repusoAgua && !payload.repusoAguaDetalle.trim()) {
      return NextResponse.json(
        { error: "Completá el detalle de reposición de agua (por qué y cuánto)." },
        { status: 400 },
      );
    }

    const reportRef = adminDb.collection("reportes").doc();
    const reportData = {
      usuarioId: decodedToken.uid,
      usuarioNombre: String(user.nombre ?? decodedToken.email ?? "Chofer"),
      usuarioEmail: decodedToken.email ?? "",
      role: "chofer",
      loginAt: payload.loginAt,
      fechaKey,
      camionId: payload.camionId,
      camionEtiqueta,
      kmInicial: payload.kmInicial,
      checks: {
        revisoAceite: payload.revisoAceite,
        repusoAceite: payload.repusoAceite,
        repusoAceiteDetalle: payload.repusoAceite ? payload.repusoAceiteDetalle.trim() : "",
        revisoAgua: payload.revisoAgua,
        repusoAgua: payload.repusoAgua,
        repusoAguaDetalle: payload.repusoAgua ? payload.repusoAguaDetalle.trim() : "",
      },
      observaciones: payload.observaciones,
      estado: "pendiente",
      sheetsStatus: "pendiente",
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    await reportRef.set(reportData);

    const reportRecord = serializeReport(reportRef.id, reportData);

    let sheetsStatus: "ok" | "error" = "ok";
    let sheetsErrorMessage = "";

    try {
      await appendReportToGoogleSheet(reportRecord);
      await reportRef.update({
        sheetsStatus: "ok",
        updatedAt: Timestamp.now(),
      });
    } catch (sheetError) {
      sheetsStatus = "error";
      sheetsErrorMessage = sheetError instanceof Error ? sheetError.message : "Error exportando a Sheets";
      await reportRef.update({
        sheetsStatus: "error",
        sheetsError: sheetsErrorMessage,
        updatedAt: Timestamp.now(),
      });
    }

    return NextResponse.json(
      {
        id: reportRef.id,
        sheetsStatus,
        sheetsError: sheetsErrorMessage || undefined,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado al crear reporte." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");

      if (!demoUid || demoRole !== "admin") {
        return NextResponse.json({ error: "Solo admin puede ver todos los reportes." }, { status: 403 });
      }

      const demoUser = await getDemoUserByUid(demoUid);
      if (!demoUser || demoUser.role !== "admin") {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      const reports = await listDemoReports();
      return NextResponse.json({ reports });
    }

    const token = extractBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const userRef = adminDb.collection("usuarios").doc(decodedToken.uid);
    const userSnapshot = await userRef.get();

    if (!userSnapshot.exists || userSnapshot.data()?.role !== "admin") {
      return NextResponse.json({ error: "Solo admin puede ver todos los reportes." }, { status: 403 });
    }

    const reportsSnapshot = await adminDb
      .collection("reportes")
      .orderBy("createdAt", "desc")
      .limit(250)
      .get();

    const reports = reportsSnapshot.docs.map((doc) => serializeReport(doc.id, doc.data()));

    return NextResponse.json({ reports });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado al leer reportes." },
      { status: 500 },
    );
  }
}

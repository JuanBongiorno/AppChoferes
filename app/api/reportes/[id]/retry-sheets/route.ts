import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { appendReportToGoogleSheet } from "@/lib/sheets";
import {
  getDemoReportById,
  getDemoUserByUid,
  updateDemoReportSheetsStatus,
} from "@/lib/demo-db";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { ReporteRecord } from "@/lib/types";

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
      revisoAgua: Boolean(data.checks?.revisoAgua),
      repusoAgua: Boolean(data.checks?.repusoAgua ?? data.checks?.seAgrego),
    },
    observaciones: String(data.observaciones ?? ""),
    estado: data.estado === "aprobado" ? "aprobado" : data.estado === "rechazado" ? "rechazado" : "pendiente",
    sheetsStatus: data.sheetsStatus === "ok" ? "ok" : data.sheetsStatus === "error" ? "error" : "pendiente",
    sheetsError: data.sheetsError ? String(data.sheetsError) : undefined,
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
  };
}

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/reportes/[id]/retry-sheets">,
) {
  try {
    const params = await context.params;
    const reportId = params.id;

    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");

      if (!demoUid || demoRole !== "admin") {
        return NextResponse.json({ error: "Solo admin puede reintentar Sheets." }, { status: 403 });
      }

      const demoUser = await getDemoUserByUid(demoUid);
      if (!demoUser || demoUser.role !== "admin") {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      const report = await getDemoReportById(reportId);
      if (!report) {
        return NextResponse.json({ error: "Reporte no encontrado." }, { status: 404 });
      }

      try {
        await appendReportToGoogleSheet(report);
        await updateDemoReportSheetsStatus(reportId, "ok", undefined);
        return NextResponse.json({ ok: true, sheetsStatus: "ok" });
      } catch (sheetError) {
        const message = sheetError instanceof Error ? sheetError.message : "Error exportando a Sheets";
        await updateDemoReportSheetsStatus(reportId, "error", message);
        return NextResponse.json({ ok: false, sheetsStatus: "error", sheetsError: message }, { status: 500 });
      }
    }

    const token = extractBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const userSnapshot = await adminDb.collection("usuarios").doc(decodedToken.uid).get();

    if (!userSnapshot.exists || userSnapshot.data()?.role !== "admin") {
      return NextResponse.json({ error: "Solo admin puede reintentar Sheets." }, { status: 403 });
    }

    const reportRef = adminDb.collection("reportes").doc(reportId);
    const reportSnapshot = await reportRef.get();

    if (!reportSnapshot.exists) {
      return NextResponse.json({ error: "Reporte no encontrado." }, { status: 404 });
    }

    const reportData = reportSnapshot.data();
    if (!reportData) {
      return NextResponse.json({ error: "Reporte sin datos." }, { status: 500 });
    }

    const report = serializeReport(reportSnapshot.id, reportData);

    try {
      await appendReportToGoogleSheet(report);
      await reportRef.update({
        sheetsStatus: "ok",
        sheetsError: null,
        updatedAt: Timestamp.now(),
      });
      return NextResponse.json({ ok: true, sheetsStatus: "ok" });
    } catch (sheetError) {
      const message = sheetError instanceof Error ? sheetError.message : "Error exportando a Sheets";
      await reportRef.update({
        sheetsStatus: "error",
        sheetsError: message,
        updatedAt: Timestamp.now(),
      });
      return NextResponse.json({ ok: false, sheetsStatus: "error", sheetsError: message }, { status: 500 });
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado al reintentar Sheets." },
      { status: 500 },
    );
  }
}

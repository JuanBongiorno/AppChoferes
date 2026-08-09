import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getDemoUserByUid, listDemoProblemas } from "@/lib/demo-db";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { ProblemaRecord } from "@/lib/types";

function safeSheetName(input: string) {
  const clean = input.replace(/[\\/?*\[\]:]/g, " ").trim();
  return clean.slice(0, 31) || "Camion";
}

function parseDateStart(value: string) {
  return new Date(`${value}T00:00:00.000`);
}

function parseDateEnd(value: string) {
  return new Date(`${value}T23:59:59.999`);
}

function extractBearerToken(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }
  return authorization.replace("Bearer ", "").trim();
}

function normalizeProblems(list: ProblemaRecord[]) {
  return [...list].sort((a, b) => {
    const byTruck = a.camionEtiqueta.localeCompare(b.camionEtiqueta, "es");
    if (byTruck !== 0) {
      return byTruck;
    }
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

function toRows(problems: ProblemaRecord[]) {
  return problems.map((problem) => ({
    Fecha: new Date(problem.createdAt).toLocaleString("es-AR"),
    FechaISO: problem.createdAt,
    Camion: problem.camionEtiqueta,
    Chofer: problem.usuarioNombre,
    Email: problem.usuarioEmail,
    Problema: problem.problemaTitulo,
    Detalle: problem.problemaDetalle,
    Estado: problem.estado,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const from = request.nextUrl.searchParams.get("from");
    const to = request.nextUrl.searchParams.get("to");
    const camionId = request.nextUrl.searchParams.get("camionId") ?? "todos";

    if (!from || !to) {
      return NextResponse.json({ error: "Debes indicar from y to (YYYY-MM-DD)." }, { status: 400 });
    }

    const startDate = parseDateStart(from);
    const endDate = parseDateEnd(to);

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return NextResponse.json({ error: "Rango de fechas inválido." }, { status: 400 });
    }

    if (startDate > endDate) {
      return NextResponse.json({ error: "La fecha desde no puede ser mayor a la fecha hasta." }, { status: 400 });
    }

    let problems: ProblemaRecord[] = [];

    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");

      if (!demoUid || demoRole !== "admin") {
        return NextResponse.json({ error: "Solo admin puede exportar problemas." }, { status: 403 });
      }

      const demoUser = await getDemoUserByUid(demoUid);
      if (!demoUser || demoUser.role !== "admin") {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      problems = await listDemoProblemas();
    } else {
      const token = extractBearerToken(request);
      if (!token) {
        return NextResponse.json({ error: "No autorizado." }, { status: 401 });
      }

      const decodedToken = await adminAuth.verifyIdToken(token);
      const userSnapshot = await adminDb.collection("usuarios").doc(decodedToken.uid).get();
      if (!userSnapshot.exists || userSnapshot.data()?.role !== "admin") {
        return NextResponse.json({ error: "Solo admin puede exportar problemas." }, { status: 403 });
      }

      const snapshot = await adminDb.collection("problemasCamiones").orderBy("createdAt", "desc").get();
      problems = snapshot.docs.map((doc) => {
        const data = doc.data();
        return {
          id: doc.id,
          usuarioId: String(data.usuarioId),
          usuarioNombre: String(data.usuarioNombre),
          usuarioEmail: String(data.usuarioEmail),
          role: data.role === "admin" ? "admin" : "chofer",
          loginAt: String(data.loginAt),
          fechaKey: String(data.fechaKey),
          camionId: String(data.camionId),
          camionEtiqueta: String(data.camionEtiqueta),
          problemaTitulo: String(data.problemaTitulo),
          problemaDetalle: String(data.problemaDetalle),
          estado: data.estado === "aprobado" ? "aprobado" : data.estado === "rechazado" ? "rechazado" : "pendiente",
          createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
          updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
        } satisfies ProblemaRecord;
      });
    }

    const filtered = normalizeProblems(
      problems.filter((problem) => {
        const createdAt = new Date(problem.createdAt);
        const inRange = createdAt >= startDate && createdAt <= endDate;
        const byTruck = camionId === "todos" || problem.camionId === camionId;
        return inRange && byTruck;
      }),
    );

    if (!filtered.length) {
      return NextResponse.json(
        { error: "No hay reportes de problemas para el rango y camión seleccionados." },
        { status: 404 },
      );
    }

    const workbook = XLSX.utils.book_new();

    if (camionId === "todos") {
      const grouped = new Map<string, ProblemaRecord[]>();
      for (const problem of filtered) {
        const key = problem.camionEtiqueta;
        const list = grouped.get(key) ?? [];
        list.push(problem);
        grouped.set(key, list);
      }

      for (const [truckName, truckProblems] of grouped.entries()) {
        const worksheet = XLSX.utils.json_to_sheet(toRows(truckProblems));
        XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName(truckName));
      }
    } else {
      const truckName = filtered[0]?.camionEtiqueta ?? camionId;
      const worksheet = XLSX.utils.json_to_sheet(toRows(filtered));
      XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName(truckName));
    }

    const xlsxBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const xlsxBytes = new Uint8Array(xlsxBuffer);
    const suffix = camionId === "todos" ? "todos_camiones" : camionId;
    const filename = `problemas_${suffix}_${from}_a_${to}.xlsx`;

    return new NextResponse(xlsxBytes, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo generar el Excel de problemas." },
      { status: 500 },
    );
  }
}

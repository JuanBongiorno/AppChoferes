import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getDemoUserByUid, listDemoReports } from "@/lib/demo-db";

function safeSheetName(input: string) {
  const clean = input.replace(/[\\/?*\[\]:]/g, " ").trim();
  return clean.slice(0, 31) || "Camion";
}

function toRows(reports: Awaited<ReturnType<typeof listDemoReports>>) {
  return reports.map((report) => ({
    Fecha: new Date(report.createdAt).toLocaleString("es-AR"),
    FechaISO: report.createdAt,
    Camion: report.camionEtiqueta,
    Chofer: report.usuarioNombre,
    Email: report.usuarioEmail,
    KMInicial: report.kmInicial,
    RevisoAceite: report.checks.revisoAceite ? "SI" : "NO",
    RepusoAceite: report.checks.repusoAceite ? "SI" : "NO",
    DetalleRepusoAceite: report.checks.repusoAceiteDetalle ?? "",
    RevisoAgua: report.checks.revisoAgua ? "SI" : "NO",
    RepusoAgua: report.checks.repusoAgua ? "SI" : "NO",
    DetalleRepusoAgua: report.checks.repusoAguaDetalle ?? "",
    Observaciones: report.observaciones,
    Estado: report.estado,
  }));
}

function parseDateStart(value: string) {
  return new Date(`${value}T00:00:00.000`);
}

function parseDateEnd(value: string) {
  return new Date(`${value}T23:59:59.999`);
}

export async function GET(request: NextRequest) {
  try {
    const demoUid = request.headers.get("x-demo-uid");
    const demoRole = request.headers.get("x-demo-role");

    if (!demoUid || demoRole !== "admin") {
      return NextResponse.json({ error: "Solo admin puede exportar reportes." }, { status: 403 });
    }

    const demoUser = await getDemoUserByUid(demoUid);
    if (!demoUser || demoUser.role !== "admin") {
      return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
    }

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

    const reports = await listDemoReports();

    const filtered = reports
      .filter((report) => {
        const createdAt = new Date(report.createdAt);
        const inRange = createdAt >= startDate && createdAt <= endDate;
        const byTruck = camionId === "todos" || report.camionId === camionId;
        return inRange && byTruck;
      })
      .sort((a, b) => {
        const camion = a.camionEtiqueta.localeCompare(b.camionEtiqueta, "es");
        if (camion !== 0) {
          return camion;
        }
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

    if (!filtered.length) {
      return NextResponse.json(
        { error: "No hay reportes para el rango y camión seleccionados." },
        { status: 404 },
      );
    }

    const workbook = XLSX.utils.book_new();

    if (camionId === "todos") {
      const grouped = new Map<string, typeof filtered>();
      for (const report of filtered) {
        const key = report.camionEtiqueta;
        const list = grouped.get(key) ?? [];
        list.push(report);
        grouped.set(key, list);
      }

      for (const [truckName, truckReports] of grouped.entries()) {
        const worksheet = XLSX.utils.json_to_sheet(toRows(truckReports));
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
    const filename = `reportes_${suffix}_${from}_a_${to}.xlsx`;

    return new NextResponse(xlsxBytes, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo generar el Excel." },
      { status: 500 },
    );
  }
}

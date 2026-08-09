import { ReporteRecord } from "@/lib/types";

export async function appendReportToGoogleSheet(report: ReporteRecord) {
  const scriptUrl = process.env.GOOGLE_APPS_SCRIPT_URL;
  const scriptToken = process.env.GOOGLE_APPS_SCRIPT_TOKEN;

  if (!scriptUrl || !scriptToken) {
    throw new Error("Google Sheets no configurado. Faltan GOOGLE_APPS_SCRIPT_URL o GOOGLE_APPS_SCRIPT_TOKEN.");
  }

  const payload = {
    token: scriptToken,
    reporteId: report.id,
    fechaReporte: report.createdAt,
    fechaKey: report.fechaKey,
    usuario: report.usuarioNombre,
    usuarioEmail: report.usuarioEmail,
    loginAt: report.loginAt,
    camionId: report.camionId,
    camionEtiqueta: report.camionEtiqueta,
    kmInicial: report.kmInicial,
    revisoAceite: report.checks.revisoAceite ? "SI" : "NO",
    repusoAceite: report.checks.repusoAceite ? "SI" : "NO",
    repusoAceiteDetalle: report.checks.repusoAceiteDetalle ?? "",
    revisoAgua: report.checks.revisoAgua ? "SI" : "NO",
    repusoAgua: report.checks.repusoAgua ? "SI" : "NO",
    repusoAguaDetalle: report.checks.repusoAguaDetalle ?? "",
    observaciones: report.observaciones,
    estado: report.estado,
  };

  const response = await fetch(scriptUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Sheets request failed with status ${response.status}`);
  }
}

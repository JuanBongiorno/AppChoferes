"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { getClientAuth, getClientDb, isFirebaseClientConfigured } from "@/lib/firebase/client";
import { clearSession, getSession } from "@/lib/session";
import { AppSessionUser, EstadoRevision, ProblemaRecord, ReporteRecord } from "@/lib/types";

function getMonthRangeValues(date = new Date()) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0);
  const toInput = (value: Date) => value.toISOString().slice(0, 10);
  return {
    from: toInput(start),
    to: toInput(end),
  };
}

async function buildAuthHeaders(session: AppSessionUser, includeJson = false) {
  let headers: Record<string, string> = includeJson
    ? { "Content-Type": "application/json" }
    : {};

  if (session.demo) {
    headers = {
      ...headers,
      "x-demo-uid": session.uid,
      "x-demo-role": session.role,
      "x-demo-email": session.email,
      "x-demo-nombre": session.nombre,
    };
    return headers;
  }

  const currentUser = getClientAuth().currentUser;
  if (!currentUser) {
    throw new Error("No hay sesión activa en Firebase.");
  }

  const token = await currentUser.getIdToken();
  return {
    ...headers,
    Authorization: `Bearer ${token}`,
  };
}

async function readErrorMessage(response: Response, fallback: string) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) {
        return data.error;
      }
    } catch {
      return fallback;
    }
  }

  try {
    const rawText = await response.text();
    const text = rawText.trim();
    if (text) {
      return text;
    }
  } catch {
    return fallback;
  }

  return fallback;
}

export default function AdminPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [dailyReports, setDailyReports] = useState<ReporteRecord[]>([]);
  const [problemReports, setProblemReports] = useState<ProblemaRecord[]>([]);
  const [reportType, setReportType] = useState<"diarios" | "problemas">("diarios");
  const [statusFilter, setStatusFilter] = useState<"todos" | EstadoRevision>("todos");
  const [choferFilter, setChoferFilter] = useState<string>("todos");
  const [exportCamionId, setExportCamionId] = useState<string>("todos");
  const defaultRange = getMonthRangeValues();
  const [fromDate, setFromDate] = useState(defaultRange.from);
  const [toDate, setToDate] = useState(defaultRange.to);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadReports() {
      const session = getSession();
      if (!session || session.role !== "admin") {
        router.replace("/login");
        return;
      }

      try {
        if (session.demo) {
          const headers = await buildAuthHeaders(session);
          const [dailyResponse, problemsResponse] = await Promise.all([
            fetch("/api/reportes", { headers, cache: "no-store" }),
            fetch("/api/problemas", { headers, cache: "no-store" }),
          ]);
          if (!dailyResponse.ok) throw new Error(await readErrorMessage(dailyResponse, "No se pudieron cargar reportes diarios."));
          if (!problemsResponse.ok) throw new Error(await readErrorMessage(problemsResponse, "No se pudieron cargar reportes de problemas."));
          const dailyData = await dailyResponse.json();
          const problemsData = await problemsResponse.json();
          setDailyReports(dailyData.reports as ReporteRecord[]);
          setProblemReports(problemsData.problems as ProblemaRecord[]);
        } else {
          // Use Firestore client directly — avoids Admin SDK dependency on server
          const db = getClientDb();
          const [dailySnap, problemsSnap] = await Promise.all([
            getDocs(query(collection(db, "reportes"), orderBy("createdAt", "desc"))),
            getDocs(query(collection(db, "problemas"), orderBy("createdAt", "desc"))),
          ]);
          setDailyReports(dailySnap.docs.map((d) => ({ id: d.id, ...d.data() } as ReporteRecord)));
          setProblemReports(problemsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ProblemaRecord)));
        }
      } catch (unknownError) {
        const message =
          unknownError instanceof Error
            ? unknownError.message
            : "Error inesperado al cargar reportes.";
        setError(message);
      } finally {
        setLoading(false);
      }
    }

    loadReports();
  }, [router]);

  async function handleLogout() {
    const session = getSession();
    if (!session?.demo && isFirebaseClientConfigured()) {
      const auth = getClientAuth();
      if (auth.currentUser) {
        await signOut(auth);
      }
    }
    clearSession();
    router.replace("/login");
  }

  async function updateReportStatus(reportId: string, estado: "aprobado" | "rechazado") {
    setError("");

    try {
      const session = getSession();
      if (!session || session.role !== "admin") {
        throw new Error("Sesión inválida.");
      }

      const headers = await buildAuthHeaders(session, true);

      const endpoint = reportType === "diarios" ? `/api/reportes/${reportId}` : `/api/problemas/${reportId}`;
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ estado }),
      });

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "No se pudo actualizar el estado del reporte."));
      }

      if (reportType === "diarios") {
        setDailyReports((previous) =>
          previous.map((report) =>
            report.id === reportId ? { ...report, estado } : report,
          ),
        );
      } else {
        setProblemReports((previous) =>
          previous.map((problem) =>
            problem.id === reportId ? { ...problem, estado } : problem,
          ),
        );
      }
    } catch (unknownError) {
      const message =
        unknownError instanceof Error
          ? unknownError.message
          : "Error inesperado al actualizar estado.";
      setError(message);
    }
  }

  async function exportExcel() {
    setError("");
    setIsExporting(true);

    try {
      const session = getSession();
      if (!session || session.role !== "admin") {
        throw new Error("Sesión inválida.");
      }

      if (!fromDate || !toDate) {
        throw new Error("Seleccioná un rango de fechas para exportar.");
      }

      const headers = await buildAuthHeaders(session);

      const exportEndpoint =
        reportType === "diarios"
          ? `/api/reportes/export?from=${fromDate}&to=${toDate}&camionId=${encodeURIComponent(exportCamionId)}`
          : `/api/problemas/export?from=${fromDate}&to=${toDate}&camionId=${encodeURIComponent(exportCamionId)}`;

      const response = await fetch(
        exportEndpoint,
        {
          method: "GET",
          headers,
        },
      );

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "No se pudo generar el Excel."));
      }

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      const typePrefix = reportType === "diarios" ? "reportes" : "problemas";
      const suffix = exportCamionId === "todos" ? "todos_camiones" : exportCamionId;
      anchor.download = `${typePrefix}_${suffix}_${fromDate}_a_${toDate}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (unknownError) {
      const message =
        unknownError instanceof Error
          ? unknownError.message
          : "Error inesperado al exportar Excel.";
      setError(message);
    } finally {
      setIsExporting(false);
    }
  }

  const currentItems: Array<ReporteRecord | ProblemaRecord> =
    reportType === "diarios" ? dailyReports : problemReports;

  const choferOptions = Array.from(new Set(currentItems.map((item) => item.usuarioNombre))).sort((a, b) =>
    a.localeCompare(b, "es"),
  );

  const truckOptions = Array.from(
    new Map(currentItems.map((item) => [item.camionId, item.camionEtiqueta])).entries(),
  )
    .map(([id, etiqueta]) => ({ id, etiqueta }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es"));

  const filteredItems = currentItems
    .filter((item) => {
      const byStatus = statusFilter === "todos" || item.estado === statusFilter;
      const byChofer = choferFilter === "todos" || item.usuarioNombre === choferFilter;
      return byStatus && byChofer;
    })
    .sort((a, b) => {
      const byTruck = a.camionEtiqueta.localeCompare(b.camionEtiqueta, "es");
      if (byTruck !== 0) {
        return byTruck;
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

  const filteredDailyReports = filteredItems as ReporteRecord[];
  const filteredProblemReports = filteredItems as ProblemaRecord[];

  return (
    <div className="screen-bg min-h-screen p-4 md:p-8">
      <main className="mx-auto max-w-6xl space-y-6">
        <section className="glass-card p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-sky-700">Admin</p>
              <h1 className="text-2xl font-semibold text-sky-950">Reportes de choferes</h1>
            </div>
            <button onClick={handleLogout} className="btn-secondary">Cerrar sesión</button>
          </div>

          {error ? <p className="mt-4 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{error}</p> : null}

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <label className="field">
              <span>Tipo de reporte</span>
              <select
                value={reportType}
                onChange={(event) => {
                  setReportType(event.target.value as "diarios" | "problemas");
                  setChoferFilter("todos");
                  setExportCamionId("todos");
                }}
              >
                <option value="diarios">Checklist diario</option>
                <option value="problemas">Problemas de camiones</option>
              </select>
            </label>

            <label className="field">
              <span>Filtrar por estado</span>
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as "todos" | EstadoRevision)
                }
              >
                <option value="todos">Todos</option>
                <option value="pendiente">Pendiente</option>
                <option value="aprobado">Aprobado</option>
                <option value="rechazado">Rechazado</option>
              </select>
            </label>

            <label className="field">
              <span>Filtrar por chofer</span>
              <select value={choferFilter} onChange={(event) => setChoferFilter(event.target.value)}>
                <option value="todos">Todos</option>
                {choferOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-4">
            <label className="field">
              <span>Desde</span>
              <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label className="field">
              <span>Hasta</span>
              <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
            <label className="field">
              <span>Camión a exportar</span>
              <select value={exportCamionId} onChange={(event) => setExportCamionId(event.target.value)}>
                <option value="todos">Todos los camiones</option>
                {truckOptions.map((truck) => (
                  <option key={truck.id} value={truck.id}>
                    {truck.etiqueta}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <button type="button" className="btn-primary w-full" onClick={exportExcel} disabled={isExporting}>
                {isExporting ? "Generando Excel..." : "Descargar Excel"}
              </button>
            </div>
          </div>
        </section>

        <section className="glass-card overflow-x-auto p-2">
          {loading ? (
            <p className="p-4 text-sm text-sky-800">Cargando reportes...</p>
          ) : (
            <table className="min-w-full text-sm">
              <thead>
                {reportType === "diarios" ? (
                  <tr>
                    <th className="th">Fecha</th>
                    <th className="th">Chofer</th>
                    <th className="th">Camión</th>
                    <th className="th">KM inicial</th>
                    <th className="th">Revisó aceite</th>
                    <th className="th">Repuso aceite</th>
                    <th className="th">Detalle repuso aceite</th>
                    <th className="th">Revisó agua</th>
                    <th className="th">Repuso agua</th>
                    <th className="th">Detalle repuso agua</th>
                    <th className="th">Estado</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="th">Fecha</th>
                    <th className="th">Chofer</th>
                    <th className="th">Camión</th>
                    <th className="th">Problema</th>
                    <th className="th">Detalle</th>
                    <th className="th">Estado</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {reportType === "diarios"
                  ? filteredDailyReports.map((report) => (
                      <tr key={report.id} className="border-t border-sky-100">
                        <td className="td">{new Date(report.createdAt).toLocaleString("es-AR")}</td>
                        <td className="td">{report.usuarioNombre}</td>
                        <td className="td">{report.camionEtiqueta}</td>
                        <td className="td">{report.kmInicial}</td>
                        <td className="td">{report.checks.revisoAceite ? "Si" : "No"}</td>
                        <td className="td">{report.checks.repusoAceite ? "Si" : "No"}</td>
                        <td className="td max-w-[260px] whitespace-pre-wrap">{report.checks.repusoAceiteDetalle || "-"}</td>
                        <td className="td">{report.checks.revisoAgua ? "Si" : "No"}</td>
                        <td className="td">{report.checks.repusoAgua ? "Si" : "No"}</td>
                        <td className="td max-w-[260px] whitespace-pre-wrap">{report.checks.repusoAguaDetalle || "-"}</td>
                        <td className="td">
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
                              report.estado === "aprobado"
                                ? "bg-emerald-100 text-emerald-700"
                                : report.estado === "rechazado"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {report.estado}
                          </span>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              className="rounded-md bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700"
                              onClick={() => updateReportStatus(report.id, "aprobado")}
                            >
                              Aprobar
                            </button>
                            <button
                              type="button"
                              className="rounded-md bg-rose-100 px-2 py-1 text-xs font-medium text-rose-700"
                              onClick={() => updateReportStatus(report.id, "rechazado")}
                            >
                              Rechazar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  : filteredProblemReports.map((problem) => (
                      <tr key={problem.id} className="border-t border-sky-100">
                        <td className="td">{new Date(problem.createdAt).toLocaleString("es-AR")}</td>
                        <td className="td">{problem.usuarioNombre}</td>
                        <td className="td">{problem.camionEtiqueta}</td>
                        <td className="td">{problem.problemaTitulo}</td>
                        <td className="td max-w-[360px] whitespace-pre-wrap">{problem.problemaDetalle}</td>
                        <td className="td">
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
                              problem.estado === "aprobado"
                                ? "bg-emerald-100 text-emerald-700"
                                : problem.estado === "rechazado"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {problem.estado}
                          </span>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              className="rounded-md bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700"
                              onClick={() => updateReportStatus(problem.id, "aprobado")}
                            >
                              Aprobar
                            </button>
                            <button
                              type="button"
                              className="rounded-md bg-rose-100 px-2 py-1 text-xs font-medium text-rose-700"
                              onClick={() => updateReportStatus(problem.id, "rechazado")}
                            >
                              Rechazar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}

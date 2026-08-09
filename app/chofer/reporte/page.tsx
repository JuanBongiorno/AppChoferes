"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase/client";
import { getSession } from "@/lib/session";
import { AppSessionUser, Camion } from "@/lib/types";

export default function ReporteChoferPage() {
  const router = useRouter();
  const [camiones, setCamiones] = useState<Camion[]>([]);
  const [kmInicial, setKmInicial] = useState("");
  const [camionId, setCamionId] = useState("");
  const [revisoAceite, setRevisoAceite] = useState(false);
  const [repusoAceite, setRepusoAceite] = useState(false);
  const [repusoAceiteDetalle, setRepusoAceiteDetalle] = useState("");
  const [revisoAgua, setRevisoAgua] = useState(false);
  const [repusoAgua, setRepusoAgua] = useState(false);
  const [repusoAguaDetalle, setRepusoAguaDetalle] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [session, setSession] = useState<AppSessionUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(getSession());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }

    if (!session || session.role !== "chofer") {
      router.replace("/login");
      return;
    }

    const currentSession = session;

    async function fetchCamiones() {
      let headers: Record<string, string> = {};

      if (currentSession.demo) {
        headers = {
          "x-demo-uid": currentSession.uid,
          "x-demo-role": currentSession.role,
        };
      } else if (isFirebaseClientConfigured()) {
        const currentUser = getClientAuth().currentUser;
        if (!currentUser) {
          throw new Error("No hay sesión activa en Firebase.");
        }

        const token = await currentUser.getIdToken();
        headers = {
          Authorization: `Bearer ${token}`,
        };
      }

      const response = await fetch("/api/camiones", {
        headers,
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "No se pudieron cargar camiones.");
      }

      const items = data.camiones as Camion[];

      setCamiones(items);
      if (items.length) {
        setCamionId(items[0].id);
      }
    }

    fetchCamiones().catch(() => {
      setError("No se pudieron cargar los camiones.");
    });
  }, [ready, router, session]);

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!session) {
      setError("Tu sesión expiró. Volvé a iniciar sesión.");
      return;
    }

    const numericKm = Number(kmInicial);
    if (!Number.isFinite(numericKm) || numericKm <= 0) {
      setError("Ingresá un kilometraje válido mayor a 0.");
      return;
    }

    if (!camionId) {
      setError("Seleccioná un camión.");
      return;
    }

    if (repusoAceite && !repusoAceiteDetalle.trim()) {
      setError("Completá el detalle de reposición de aceite (por qué y cuánto).");
      return;
    }

    if (repusoAgua && !repusoAguaDetalle.trim()) {
      setError("Completá el detalle de reposición de agua (por qué y cuánto).");
      return;
    }

    setLoading(true);
    try {
      let headers: Record<string, string> = {
        "Content-Type": "application/json",
      };

      if (session.demo) {
        headers = {
          ...headers,
          "x-demo-uid": session.uid,
          "x-demo-role": session.role,
          "x-demo-nombre": session.nombre,
          "x-demo-email": session.email,
        };
      } else {
        const currentUser = getClientAuth().currentUser;
        if (!currentUser) {
          throw new Error("No hay sesión activa en Firebase.");
        }

        const token = await currentUser.getIdToken();
        headers = {
          ...headers,
          Authorization: `Bearer ${token}`,
        };
      }

      const response = await fetch("/api/reportes", {
        method: "POST",
        headers,
        body: JSON.stringify({
          kmInicial: numericKm,
          camionId,
          revisoAceite,
          repusoAceite,
          repusoAceiteDetalle: repusoAceite ? repusoAceiteDetalle.trim() : "",
          revisoAgua,
          repusoAgua,
          repusoAguaDetalle: repusoAgua ? repusoAguaDetalle.trim() : "",
          observaciones,
          loginAt: session.loginAt,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "No se pudo guardar el reporte.");
      }

      setSuccess("Reporte guardado correctamente en el sistema local.");
      setKmInicial("");
      setRevisoAceite(false);
      setRepusoAceite(false);
      setRepusoAceiteDetalle("");
      setRevisoAgua(false);
      setRepusoAgua(false);
      setRepusoAguaDetalle("");
      setObservaciones("");
    } catch (unknownError) {
      const message =
        unknownError instanceof Error
          ? unknownError.message
          : "Error inesperado al guardar.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="screen-bg min-h-screen p-4 md:p-8">
      <main className="mx-auto max-w-3xl space-y-6">
        <section className="glass-card p-6">
          <h1 className="text-2xl font-semibold text-sky-950">Checklist diario</h1>
          <p className="mt-2 text-sm text-sky-800">
            Usuario: <strong>{session?.nombre}</strong> (no editable)
          </p>
          <p className="text-sm text-sky-800">
            Hora de inicio de sesión: {session ? new Date(session.loginAt).toLocaleString("es-AR") : "-"}
          </p>
        </section>

        <form onSubmit={submitReport} className="glass-card space-y-5 p-6">
          <label className="field">
            <span>Kilómetros del camión</span>
            <input
              type="number"
              min={1}
              value={kmInicial}
              onChange={(event) => setKmInicial(event.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Camión</span>
            <select value={camionId} onChange={(event) => setCamionId(event.target.value)} required>
              <option value="">Seleccionar</option>
              {camiones.map((camion) => (
                <option value={camion.id} key={camion.id}>
                  {camion.etiqueta}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2 rounded-xl bg-sky-100 p-4">
            <p className="text-sm font-medium text-sky-900">Checks diarios</p>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg bg-white/70 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-sky-700">Aceite</p>
                <label className="check-row">
                  <input type="checkbox" checked={revisoAceite} onChange={(event) => setRevisoAceite(event.target.checked)} />
                  Revisado
                </label>
                <label className="check-row mt-2">
                  <input
                    type="checkbox"
                    checked={repusoAceite}
                    onChange={(event) => {
                      const isChecked = event.target.checked;
                      setRepusoAceite(isChecked);
                      if (!isChecked) {
                        setRepusoAceiteDetalle("");
                      }
                    }}
                  />
                  Repuso
                </label>
                {repusoAceite ? (
                  <label className="field mt-3">
                    <span>Detalle de reposición (por qué y cuánto)</span>
                    <textarea
                      rows={2}
                      value={repusoAceiteDetalle}
                      onChange={(event) => setRepusoAceiteDetalle(event.target.value)}
                      maxLength={220}
                      placeholder="Ej: Bajo nivel por fuga menor. Se agregaron 1.5 L de aceite."
                      required
                    />
                  </label>
                ) : null}
              </div>

              <div className="rounded-lg bg-white/70 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-sky-700">Agua</p>
                <label className="check-row">
                  <input type="checkbox" checked={revisoAgua} onChange={(event) => setRevisoAgua(event.target.checked)} />
                  Revisado
                </label>
                <label className="check-row mt-2">
                  <input
                    type="checkbox"
                    checked={repusoAgua}
                    onChange={(event) => {
                      const isChecked = event.target.checked;
                      setRepusoAgua(isChecked);
                      if (!isChecked) {
                        setRepusoAguaDetalle("");
                      }
                    }}
                  />
                  Repuso
                </label>
                {repusoAgua ? (
                  <label className="field mt-3">
                    <span>Detalle de reposición (por qué y cuánto)</span>
                    <textarea
                      rows={2}
                      value={repusoAguaDetalle}
                      onChange={(event) => setRepusoAguaDetalle(event.target.value)}
                      maxLength={220}
                      placeholder="Ej: Se recargó por nivel bajo. Se agregaron 2 L de agua."
                      required
                    />
                  </label>
                ) : null}
              </div>
            </div>
          </div>

          <label className="field">
            <span>Observaciones</span>
            <textarea
              rows={4}
              value={observaciones}
              onChange={(event) => setObservaciones(event.target.value)}
              maxLength={500}
              placeholder="Detalle adicional del estado del camión"
            />
          </label>

          {error ? <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{error}</p> : null}
          {success ? <p className="rounded-lg bg-emerald-100 px-3 py-2 text-sm text-emerald-700">{success}</p> : null}

          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? "Guardando..." : "Guardar reporte"}
            </button>
            <button type="button" onClick={() => router.push("/chofer")} className="btn-secondary">
              Volver
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}

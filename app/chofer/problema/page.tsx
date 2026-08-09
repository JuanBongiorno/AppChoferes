"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase/client";
import { getSession } from "@/lib/session";
import { AppSessionUser, Camion } from "@/lib/types";

export default function ProblemaChoferPage() {
  const router = useRouter();
  const [camiones, setCamiones] = useState<Camion[]>([]);
  const [camionId, setCamionId] = useState("");
  const [problemaTitulo, setProblemaTitulo] = useState("");
  const [problemaDetalle, setProblemaDetalle] = useState("");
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

  async function submitProblem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!session) {
      setError("Tu sesión expiró. Volvé a iniciar sesión.");
      return;
    }

    if (!camionId) {
      setError("Seleccioná un camión.");
      return;
    }

    if (!problemaTitulo.trim()) {
      setError("Ingresá un título breve del problema.");
      return;
    }

    if (!problemaDetalle.trim()) {
      setError("Ingresá el detalle del problema.");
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

      const response = await fetch("/api/problemas", {
        method: "POST",
        headers,
        body: JSON.stringify({
          camionId,
          problemaTitulo: problemaTitulo.trim(),
          problemaDetalle: problemaDetalle.trim(),
          loginAt: session.loginAt,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "No se pudo registrar el problema.");
      }

      setSuccess("Reporte de problema enviado correctamente.");
      setProblemaTitulo("");
      setProblemaDetalle("");
    } catch (unknownError) {
      const message =
        unknownError instanceof Error
          ? unknownError.message
          : "Error inesperado al guardar el problema.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="screen-bg min-h-screen p-4 md:p-8">
      <main className="mx-auto max-w-3xl space-y-6">
        <section className="glass-card p-6">
          <h1 className="text-2xl font-semibold text-sky-950">Reporte de problemas</h1>
          <p className="mt-2 text-sm text-sky-800">
            Registrá fallas o situaciones que necesiten revisión del camión.
          </p>
        </section>

        <form onSubmit={submitProblem} className="glass-card space-y-5 p-6">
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

          <label className="field">
            <span>Título del problema</span>
            <input
              value={problemaTitulo}
              onChange={(event) => setProblemaTitulo(event.target.value)}
              maxLength={120}
              placeholder="Ej: Pérdida de aceite en manguera"
              required
            />
          </label>

          <label className="field">
            <span>Detalle</span>
            <textarea
              rows={5}
              value={problemaDetalle}
              onChange={(event) => setProblemaDetalle(event.target.value)}
              maxLength={1200}
              placeholder="Describí el problema, contexto y urgencia."
              required
            />
          </label>

          {error ? <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{error}</p> : null}
          {success ? <p className="rounded-lg bg-emerald-100 px-3 py-2 text-sm text-emerald-700">{success}</p> : null}

          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? "Enviando..." : "Enviar problema"}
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

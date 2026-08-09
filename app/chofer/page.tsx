"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase/client";
import { clearSession, getSession } from "@/lib/session";
import { AppSessionUser } from "@/lib/types";

export default function ChoferDashboardPage() {
  const router = useRouter();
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
    }
  }, [ready, router, session]);

  async function handleLogout() {
    if (isFirebaseClientConfigured()) {
      const auth = getClientAuth();
      if (auth.currentUser) {
        await signOut(auth);
      }
    }
    clearSession();
    router.replace("/login");
  }

  if (!ready || !session) {
    return <div className="screen-bg min-h-screen" />;
  }

  return (
    <div className="screen-bg min-h-screen p-4 md:p-8">
      <main className="mx-auto max-w-3xl space-y-6">
        <section className="glass-card p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">Usuario logueado</p>
              <p className="text-xl font-semibold text-sky-950">{session.nombre}</p>
            </div>
            <button onClick={handleLogout} className="btn-secondary">Cerrar sesión</button>
          </div>

          <div className="mt-5 rounded-xl bg-sky-100 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-sky-700">Hora de inicio de sesión</p>
            <p className="mt-1 text-lg font-semibold text-sky-900">
              {new Date(session.loginAt).toLocaleString("es-AR")}
            </p>
          </div>
        </section>

        <section className="glass-card p-6">
          <h2 className="text-lg font-semibold text-sky-950">Checklist diario del camión</h2>
          <p className="mt-2 text-sm text-sky-800">
            Completá el reporte con kilómetros, camión usado y control de aceite/agua.
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/chofer/reporte" className="btn-primary">
              Cargar reporte de hoy
            </Link>
            <Link href="/chofer/problema" className="btn-secondary">
              Reportar problema del camión
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

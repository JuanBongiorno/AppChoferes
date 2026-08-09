"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { getClientAuth, getClientDb, isFirebaseClientConfigured } from "@/lib/firebase/client";
import { saveSession } from "@/lib/session";
import { UserRole } from "@/lib/types";

interface UserDoc {
  nombre: string;
  role: UserRole;
}

interface LoginUserOption {
  uid: string;
  email: string;
  nombre: string;
  role: UserRole;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [users, setUsers] = useState<LoginUserOption[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadUsers() {
      setIsLoadingUsers(true);
      try {
        const response = await fetch("/api/usuarios", { cache: "no-store" });
        const data = (await response.json()) as { users?: LoginUserOption[]; error?: string };

        if (!response.ok) {
          throw new Error(data.error ?? "No se pudo cargar la lista de usuarios.");
        }

        const nextUsers = data.users ?? [];
        if (!isMounted) {
          return;
        }

        setUsers(nextUsers);
        if (nextUsers.length > 0) {
          setEmail((current) => current || nextUsers[0].email);
        }
      } catch {
        if (!isMounted) {
          return;
        }
        setUsers([]);
      } finally {
        if (isMounted) {
          setIsLoadingUsers(false);
        }
      }
    }

    void loadUsers();

    return () => {
      isMounted = false;
    };
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      if (!isFirebaseClientConfigured()) {
        const response = await fetch("/api/demo/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email, password }),
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error ?? "No se pudo iniciar sesión en modo demo.");
        }

        saveSession(data.user);
        if (data.user.role === "admin") {
          router.push("/admin");
          return;
        }

        router.push("/chofer");
        return;
      }

      const auth = getClientAuth();
      const db = getClientDb();
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const userDocRef = doc(db, "usuarios", credential.user.uid);
      const userDoc = await getDoc(userDocRef);

      if (!userDoc.exists()) {
        throw new Error("Este usuario no fue configurado en la base de datos.");
      }

      const profile = userDoc.data() as UserDoc;
      const loginAt = new Date().toISOString();

      saveSession({
        uid: credential.user.uid,
        email: credential.user.email ?? email,
        nombre: profile.nombre,
        role: profile.role,
        loginAt,
      });

      if (profile.role === "admin") {
        router.push("/admin");
        return;
      }

      router.push("/chofer");
    } catch (unknownError) {
      const message =
        unknownError instanceof Error
          ? unknownError.message
          : "No se pudo iniciar sesión.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }

  const selectedUser = users.find((u) => u.email === email) ?? null;

  return (
    <div className="screen-bg flex min-h-screen items-center justify-center p-4">
      <div className="login-card w-full max-w-[400px]">

        {/* Logo section */}
        <div className="login-logo-band">
          <Image
            src="/logov3-sin-fondo.png"
            alt="Logo Suragua"
            width={900}
            height={260}
            className="mx-auto h-auto w-full max-w-[240px] [mix-blend-mode:multiply]"
            priority
          />
        </div>

        {/* Form body */}
        <div className="px-8 pb-8 pt-6">
          <div className="mb-7 text-center">
            <p className="login-eyebrow">Control de Flota</p>
            <h1 className="mt-2 text-2xl font-bold text-sky-950 tracking-tight">Ingreso de usuarios</h1>
            <p className="mt-2 text-sm text-sky-700/80 leading-relaxed">
              Iniciá sesión para cargar<br />el control diario del camión.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">

            {/* Custom dropdown or email fallback */}
            {users.length > 0 ? (
              <div className="field" ref={dropdownRef}>
                <span>Usuario</span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => !isLoadingUsers && !isLoading && setDropdownOpen((o) => !o)}
                    disabled={isLoadingUsers || isLoading}
                    className={`login-dropdown-trigger${selectedUser?.role === "admin" ? " admin-selected" : ""}`}
                  >
                    <span className="flex items-center gap-2">
                      {selectedUser?.role === "admin" && <span className="admin-badge">Admin</span>}
                      <span className={selectedUser?.role === "admin" ? "font-semibold text-rose-800" : "text-sky-950"}>
                        {selectedUser?.nombre ?? (isLoadingUsers ? "Cargando..." : "Seleccionar...")}
                      </span>
                    </span>
                    <svg
                      className={`h-4 w-4 shrink-0 text-sky-500 transition-transform duration-200${dropdownOpen ? " rotate-180" : ""}`}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {dropdownOpen && (
                    <ul className="login-dropdown-list">
                      {users.map((user) => (
                        <li key={user.uid}>
                          <button
                            type="button"
                            onClick={() => { setEmail(user.email); setDropdownOpen(false); }}
                            className={`login-dropdown-item${user.role === "admin" ? " admin-item" : ""}${user.email === email ? " is-selected" : ""}`}
                          >
                            {user.role === "admin" && <span className="admin-badge">Admin</span>}
                            {user.nombre}
                            {user.email === email && (
                              <svg className="ml-auto h-4 w-4 text-sky-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  placeholder="chofer1@appchoferes.com"
                />
              </label>
            )}

            {/* Password with show/hide toggle */}
            <div className="field">
              <span>Contraseña</span>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={1}
                  placeholder="••••••••"
                  className="w-full rounded-[0.75rem] border border-sky-200 bg-white px-[0.85rem] py-[0.75rem] pr-11 outline-none transition focus:border-sky-400 focus:shadow-[0_0_0_3px_rgba(58,158,200,0.25)] text-sky-950"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-sky-400 hover:text-sky-600 transition-colors"
                >
                  {showPassword ? (
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    </svg>
                  ) : (
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <p className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn-login-submit" disabled={isLoading}>
              {isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Ingresando...
                </span>
              ) : "Ingresar"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

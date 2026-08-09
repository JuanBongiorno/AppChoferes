export type UserRole = "chofer" | "admin";
export type EstadoRevision = "pendiente" | "aprobado" | "rechazado";

export interface AppSessionUser {
  uid: string;
  email: string;
  nombre: string;
  role: UserRole;
  loginAt: string;
  demo?: boolean;
}

export interface Camion {
  id: string;
  etiqueta: string;
  activo: boolean;
}

export interface ReportePayload {
  kmInicial: number;
  camionId: string;
  revisoAceite: boolean;
  repusoAceite: boolean;
  repusoAceiteDetalle?: string;
  revisoAgua: boolean;
  repusoAgua: boolean;
  repusoAguaDetalle?: string;
  observaciones: string;
  loginAt: string;
}

export interface ReporteRecord {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  usuarioEmail: string;
  role: UserRole;
  loginAt: string;
  fechaKey: string;
  camionId: string;
  camionEtiqueta: string;
  kmInicial: number;
  checks: {
    revisoAceite: boolean;
    repusoAceite: boolean;
    repusoAceiteDetalle?: string;
    revisoAgua: boolean;
    repusoAgua: boolean;
    repusoAguaDetalle?: string;
  };
  observaciones: string;
  estado: EstadoRevision;
  sheetsStatus: "pendiente" | "ok" | "error";
  sheetsError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProblemaRecord {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  usuarioEmail: string;
  role: UserRole;
  loginAt: string;
  fechaKey: string;
  camionId: string;
  camionEtiqueta: string;
  problemaTitulo: string;
  problemaDetalle: string;
  estado: EstadoRevision;
  createdAt: string;
  updatedAt: string;
}

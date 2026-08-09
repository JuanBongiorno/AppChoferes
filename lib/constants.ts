import { UserRole } from "@/lib/types";

export const SESSION_STORAGE_KEY = "appchoferes_session";

export interface DefaultUserSeed {
  email: string;
  password: string;
  nombre: string;
  role: UserRole;
}

export const DEFAULT_USERS: DefaultUserSeed[] = [
  {
    email: "chofer1@appchoferes.com",
    password: "chofer1",
    nombre: "Cristian Chamorro",
    role: "chofer",
  },
  {
    email: "chofer2@appchoferes.com",
    password: "chofer2",
    nombre: "Rolando Gomez",
    role: "chofer",
  },
  {
    email: "chofer3@appchoferes.com",
    password: "chofer3",
    nombre: "Chachi",
    role: "chofer",
  },
  {
    email: "chofer4@appchoferes.com",
    password: "chofer4",
    nombre: "Carlitos",
    role: "chofer",
  },
  {
    email: "chofer5@appchoferes.com",
    password: "chofer5",
    nombre: "Luis",
    role: "chofer",
  },
  {
    email: "chofer6@appchoferes.com",
    password: "chofer6",
    nombre: "Juan Carlos",
    role: "chofer",
  },
  {
    email: "chofer7@appchoferes.com",
    password: "chofer7",
    nombre: "Leandro",
    role: "chofer",
  },
  {
    email: "chofer8@appchoferes.com",
    password: "chofer8",
    nombre: "Juan Cruz",
    role: "chofer",
  },
  {
    email: "admin@appchoferes.com",
    password: "Admin123",
    nombre: "Admin",
    role: "admin",
  },
];

// Safe to import client-side — no passwords exposed
export const LOGIN_USER_LIST = DEFAULT_USERS.map(({ email, nombre, role }) => ({ email, nombre, role }));

export const DEFAULT_CAMIONES = [
  { id: "CAM-01", etiqueta: "CAM-01 | AG750LG", activo: true },
  { id: "CAM-02", etiqueta: "CAM-02 | LBW981", activo: true },
  { id: "CAM-03", etiqueta: "CAM-03 | IKF304", activo: true },
  { id: "CAM-04", etiqueta: "CAM-04 | AG648MG", activo: true },
  { id: "CAM-05", etiqueta: "CAM-05 | AI368XD", activo: true },
  { id: "CAM-06", etiqueta: "CAM-06 | GAW134", activo: true },
  { id: "CAM-07", etiqueta: "CAM-07 | OMN136", activo: true },
];

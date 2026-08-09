import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import {
  createDemoProblema,
  getDemoUserByUid,
  listDemoCamiones,
  listDemoProblemas,
} from "@/lib/demo-db";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { ProblemaRecord } from "@/lib/types";

const problemSchema = z.object({
  camionId: z.string().min(1),
  problemaTitulo: z.string().min(3).max(120),
  problemaDetalle: z.string().min(5).max(1200),
  loginAt: z.string().datetime(),
});

function extractBearerToken(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }
  return authorization.replace("Bearer ", "").trim();
}

function serializeProblem(id: string, data: FirebaseFirestore.DocumentData): ProblemaRecord {
  return {
    id,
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
  };
}

export async function POST(request: NextRequest) {
  try {
    const payload = problemSchema.parse(await request.json());

    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");
      const demoNombre = request.headers.get("x-demo-nombre") ?? "Chofer";
      const demoEmail = request.headers.get("x-demo-email") ?? "chofer@demo.local";

      if (!demoUid || demoRole !== "chofer") {
        return NextResponse.json({ error: "No autorizado en modo demo." }, { status: 401 });
      }

      const demoUser = await getDemoUserByUid(demoUid);
      if (!demoUser || demoUser.role !== "chofer") {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      const camiones = await listDemoCamiones();
      const camion = camiones.find((item) => item.id === payload.camionId);
      if (!camion) {
        return NextResponse.json({ error: "Camión no encontrado." }, { status: 404 });
      }

      const problem = await createDemoProblema({
        usuarioId: demoUid,
        usuarioNombre: demoNombre,
        usuarioEmail: demoEmail,
        loginAt: payload.loginAt,
        camionId: payload.camionId,
        camionEtiqueta: camion.etiqueta,
        problemaTitulo: payload.problemaTitulo.trim(),
        problemaDetalle: payload.problemaDetalle.trim(),
      });

      return NextResponse.json({ id: problem.id }, { status: 201 });
    }

    const token = extractBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const userRef = adminDb.collection("usuarios").doc(decodedToken.uid);
    const userSnapshot = await userRef.get();

    if (!userSnapshot.exists) {
      return NextResponse.json({ error: "Perfil de usuario no encontrado." }, { status: 403 });
    }

    const user = userSnapshot.data();
    if (!user || user.role !== "chofer") {
      return NextResponse.json({ error: "Solo choferes pueden crear problemas." }, { status: 403 });
    }

    const camionRef = adminDb.collection("camiones").doc(payload.camionId);
    const camionSnapshot = await camionRef.get();
    if (!camionSnapshot.exists) {
      return NextResponse.json({ error: "Camión no encontrado." }, { status: 404 });
    }

    const camionEtiqueta = String(camionSnapshot.data()?.etiqueta ?? payload.camionId);
    const now = new Date();
    const fechaKey = now.toISOString().slice(0, 10);

    const problemRef = adminDb.collection("problemasCamiones").doc();
    await problemRef.set({
      usuarioId: decodedToken.uid,
      usuarioNombre: String(user.nombre ?? decodedToken.email ?? "Chofer"),
      usuarioEmail: decodedToken.email ?? "",
      role: "chofer",
      loginAt: payload.loginAt,
      fechaKey,
      camionId: payload.camionId,
      camionEtiqueta,
      problemaTitulo: payload.problemaTitulo.trim(),
      problemaDetalle: payload.problemaDetalle.trim(),
      estado: "pendiente",
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });

    return NextResponse.json({ id: problemRef.id }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado al crear problema." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");

      if (!demoUid || demoRole !== "admin") {
        return NextResponse.json({ error: "Solo admin puede ver problemas." }, { status: 403 });
      }

      const demoUser = await getDemoUserByUid(demoUid);
      if (!demoUser || demoUser.role !== "admin") {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      const problems = await listDemoProblemas();
      return NextResponse.json({ problems });
    }

    const token = extractBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const userRef = adminDb.collection("usuarios").doc(decodedToken.uid);
    const userSnapshot = await userRef.get();

    if (!userSnapshot.exists || userSnapshot.data()?.role !== "admin") {
      return NextResponse.json({ error: "Solo admin puede ver problemas." }, { status: 403 });
    }

    const problemsSnapshot = await adminDb
      .collection("problemasCamiones")
      .orderBy("createdAt", "desc")
      .limit(250)
      .get();

    const problems = problemsSnapshot.docs.map((doc) => serializeProblem(doc.id, doc.data()));
    return NextResponse.json({ problems });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado al leer problemas." },
      { status: 500 },
    );
  }
}

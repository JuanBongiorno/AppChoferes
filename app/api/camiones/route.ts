import { NextResponse } from "next/server";
import { getDemoUserByUid, listDemoCamiones } from "@/lib/demo-db";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

function extractBearerToken(authorization: string | null) {
  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }
  return authorization.replace("Bearer ", "").trim();
}

export async function GET(request: Request) {
  try {
    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");

      if (!demoUid || !demoRole) {
        return NextResponse.json({ error: "No autorizado en modo demo." }, { status: 401 });
      }

      const user = await getDemoUserByUid(demoUid);
      if (!user || user.role !== demoRole) {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      const camiones = await listDemoCamiones();
      return NextResponse.json({ camiones });
    }

    const token = extractBearerToken(request.headers.get("authorization"));
    if (!token) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const userSnapshot = await adminDb.collection("usuarios").doc(decodedToken.uid).get();

    if (!userSnapshot.exists) {
      return NextResponse.json({ error: "Usuario no encontrado." }, { status: 403 });
    }

    const camionesSnapshot = await adminDb.collection("camiones").where("activo", "==", true).get();
    const camiones = camionesSnapshot.docs.map((doc) => ({
      id: doc.id,
      etiqueta: String(doc.data().etiqueta ?? doc.id),
      activo: Boolean(doc.data().activo),
    }));

    return NextResponse.json({ camiones });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudieron obtener camiones." },
      { status: 500 },
    );
  }
}

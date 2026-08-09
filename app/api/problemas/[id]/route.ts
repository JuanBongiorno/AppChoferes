import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { getDemoUserByUid, updateDemoProblemaStatus } from "@/lib/demo-db";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

const updateSchema = z.object({
  estado: z.enum(["aprobado", "rechazado"]),
});

function extractBearerToken(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }
  return authorization.replace("Bearer ", "").trim();
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext<"/api/problemas/[id]">,
) {
  try {
    const params = await context.params;
    const problemId = params.id;
    const payload = updateSchema.parse(await request.json());

    if (!isFirebaseAdminConfigured()) {
      const demoUid = request.headers.get("x-demo-uid");
      const demoRole = request.headers.get("x-demo-role");

      if (!demoUid || demoRole !== "admin") {
        return NextResponse.json({ error: "Solo admin puede cambiar estado." }, { status: 403 });
      }

      const demoUser = await getDemoUserByUid(demoUid);
      if (!demoUser || demoUser.role !== "admin") {
        return NextResponse.json({ error: "Sesión demo inválida." }, { status: 401 });
      }

      await updateDemoProblemaStatus(problemId, payload.estado);
      return NextResponse.json({ ok: true });
    }

    const token = extractBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    const userSnapshot = await adminDb.collection("usuarios").doc(decodedToken.uid).get();

    if (!userSnapshot.exists || userSnapshot.data()?.role !== "admin") {
      return NextResponse.json({ error: "Solo admin puede cambiar estado." }, { status: 403 });
    }

    await adminDb.collection("problemasCamiones").doc(problemId).update({
      estado: payload.estado,
      updatedAt: Timestamp.now(),
      aprobadoPor: decodedToken.uid,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado." },
      { status: 500 },
    );
  }
}

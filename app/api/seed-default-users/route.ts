import { NextRequest, NextResponse } from "next/server";
import { resetDemoDb } from "@/lib/demo-db";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { DEFAULT_CAMIONES, DEFAULT_USERS } from "@/lib/constants";

async function upsertAuthUser(email: string, password: string, displayName: string, role: string) {
  let userRecord;

  try {
    userRecord = await adminAuth.getUserByEmail(email);
    await adminAuth.updateUser(userRecord.uid, {
      displayName,
      password,
      emailVerified: true,
    });
  } catch {
    userRecord = await adminAuth.createUser({
      email,
      password,
      displayName,
      emailVerified: true,
    });
  }

  await adminAuth.setCustomUserClaims(userRecord.uid, { role });

  await adminDb.collection("usuarios").doc(userRecord.uid).set(
    {
      email,
      nombre: displayName,
      role,
      activo: true,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );

  return userRecord.uid;
}

export async function POST(request: NextRequest) {
  const seedKey = request.headers.get("x-seed-key");
  if (!seedKey || seedKey !== process.env.SEED_ADMIN_KEY) {
    return NextResponse.json({ error: "No autorizado para seed." }, { status: 401 });
  }

  try {
    if (!isFirebaseAdminConfigured()) {
      await resetDemoDb();
      return NextResponse.json({
        message: "Seed demo aplicado correctamente.",
        users: DEFAULT_USERS.map((user) => ({
          email: user.email,
          password: user.password,
          role: user.role,
        })),
        camiones: DEFAULT_CAMIONES,
      });
    }

    for (const camion of DEFAULT_CAMIONES) {
      await adminDb.collection("camiones").doc(camion.id).set(camion, { merge: true });
    }

    for (const user of DEFAULT_USERS) {
      await upsertAuthUser(user.email, user.password, user.nombre, user.role);
    }

    return NextResponse.json({
      message: "Seed aplicado correctamente.",
      users: DEFAULT_USERS.map((user) => ({
        email: user.email,
        password: user.password,
        role: user.role,
      })),
      camiones: DEFAULT_CAMIONES,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo ejecutar seed." },
      { status: 500 },
    );
  }
}

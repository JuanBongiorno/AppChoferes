import { NextResponse } from "next/server";
import { DEFAULT_USERS } from "@/lib/constants";
import { listDemoUsers } from "@/lib/demo-db";
import { adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";

export async function GET() {
  try {
    if (!isFirebaseAdminConfigured()) {
      const demoUsers = await listDemoUsers();
      return NextResponse.json({ users: demoUsers });
    }

    const snapshot = await adminDb
      .collection("usuarios")
      .where("activo", "==", true)
      .get();

    if (snapshot.empty) {
      return NextResponse.json({
        users: DEFAULT_USERS.map((user) => ({
          uid: `seed-${user.email}`,
          email: user.email,
          nombre: user.nombre,
          role: user.role,
        })),
      });
    }

    const users = snapshot.docs
      .map((doc) => {
        const data = doc.data() as {
          email?: string;
          nombre?: string;
          role?: "chofer" | "admin";
          activo?: boolean;
        };

        if (!data.email || !data.nombre || !data.role) {
          return null;
        }

        return {
          uid: doc.id,
          email: data.email,
          nombre: data.nombre,
          role: data.role,
        };
      })
      .filter((user): user is NonNullable<typeof user> => Boolean(user))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

    return NextResponse.json({ users });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo obtener usuarios." },
      { status: 500 },
    );
  }
}

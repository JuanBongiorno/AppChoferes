import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { demoLogin } from "@/lib/demo-db";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const payload = loginSchema.parse(await request.json());
    const user = await demoLogin(payload.email, payload.password);

    if (!user) {
      return NextResponse.json({ error: "Credenciales inválidas." }, { status: 401 });
    }

    return NextResponse.json({
      user: {
        ...user,
        loginAt: new Date().toISOString(),
        demo: true,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Datos de login inválidos." }, { status: 400 });
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo iniciar sesión." },
      { status: 500 },
    );
  }
}

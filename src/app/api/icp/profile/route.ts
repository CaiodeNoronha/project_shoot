import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  analyzeAndSaveMyBusinessCnpj,
  getActiveBusinessProfile,
} from "@/services/icpIntelligence.service";

const analyzeSchema = z.object({
  cnpj: z.string().min(14, "Informe um CNPJ válido"),
});

const updateTriggerSchema = z.object({
  id: z.string().min(1),
  approachTrigger: z.string().min(10, "Escreva o gatilho de abordagem"),
});

export async function GET() {
  const profile = await getActiveBusinessProfile();
  return NextResponse.json({ profile });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = analyzeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "CNPJ inválido.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const profile = await analyzeAndSaveMyBusinessCnpj(parsed.data.cnpj);
    return NextResponse.json({ profile });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível analisar seu CNPJ na BrasilAPI.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = updateTriggerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Gatilho inválido." },
        { status: 400 }
      );
    }

    await prisma.businessProfile.update({
      where: { id: parsed.data.id },
      data: { approachTrigger: parsed.data.approachTrigger },
    });

    const profile = await getActiveBusinessProfile();
    return NextResponse.json({ profile });
  } catch (error) {
    console.error("[ICP Profile PATCH] Erro:", error);
    return NextResponse.json(
      { error: "Falha ao atualizar gatilho de abordagem." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { LeadTemperatureSchema } from "@/types/domain";

const updateLeadSchema = z.object({
  stageId: z.string().optional(),
  aiActive: z.boolean().optional(),
  assignedToId: z.string().nullable().optional(),
  temperature: LeadTemperatureSchema.optional(),
  notes: z.string().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateLeadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados de atualização inválidos." },
        { status: 400 }
      );
    }

    const updated = await prisma.lead.update({
      where: { id },
      data: parsed.data,
      include: {
        stage: true,
        assignedTo: { select: { id: true, name: true, email: true } },
        cnpjData: true,
      },
    });

    return NextResponse.json({ lead: updated });
  } catch (error) {
    console.error("[CRM Lead PATCH] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar lead." },
      { status: 500 }
    );
  }
}

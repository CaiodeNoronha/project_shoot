import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const updateMemberSchema = z.object({
  userId: z.string().min(1),
  isAvailableInRoundRobin: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const [users, team] = await Promise.all([
    prisma.user.findMany({
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        isAvailableInRoundRobin: true,
        lastAssignedAt: true,
        _count: {
          select: { assignedLeads: true },
        },
      },
    }),
    prisma.team.findFirst(),
  ]);

  return NextResponse.json({ users, team });
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = updateMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados inválidos." },
        { status: 400 }
      );
    }

    const updated = await prisma.user.update({
      where: { id: parsed.data.userId },
      data: {
        isAvailableInRoundRobin: parsed.data.isAvailableInRoundRobin,
        isActive: parsed.data.isActive,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        isAvailableInRoundRobin: true,
      },
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    console.error("[Team PATCH] Erro:", error);
    return NextResponse.json(
      { error: "Falha ao atualizar vendedor na roleta." },
      { status: 500 }
    );
  }
}

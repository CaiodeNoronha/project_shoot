import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const [stages, sellers] = await Promise.all([
    prisma.pipelineStage.findMany({
      orderBy: { order: "asc" },
      include: {
        leads: {
          orderBy: { updatedAt: "desc" },
          include: {
            assignedTo: { select: { id: true, name: true, email: true } },
            cnpjData: true,
            messages: {
              orderBy: { timestamp: "asc" },
            },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { role: { in: ["SELLER", "MANAGER", "ADMIN"] }, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true, isAvailableInRoundRobin: true },
    }),
  ]);

  return NextResponse.json({ stages, sellers });
}

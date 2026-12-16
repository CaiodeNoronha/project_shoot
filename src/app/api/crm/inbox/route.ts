import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const filter = searchParams.get("filter") ?? "all"; // all | hot_ai | mine
  const userId = searchParams.get("userId");

  const whereClause: Prisma.LeadWhereInput | undefined =
    filter === "hot_ai"
      ? {
          OR: [{ temperature: "HOT" }, { aiActive: true }],
        }
      : filter === "mine" && userId
        ? { assignedToId: userId }
        : undefined;

  const [leads, sellers] = await Promise.all([
    prisma.lead.findMany({
      where: whereClause,
      orderBy: { updatedAt: "desc" },
      include: {
        stage: true,
        assignedTo: { select: { id: true, name: true, role: true } },
        cnpjData: true,
        messages: {
          orderBy: { timestamp: "asc" },
        },
      },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true },
    }),
  ]);

  return NextResponse.json({ leads, sellers });
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [stagesCount, leadsCount, usersCount] = await Promise.all([
      prisma.pipelineStage.count(),
      prisma.lead.count(),
      prisma.user.count(),
    ]);

    return NextResponse.json({
      status: "ok",
      service: "evolua-prospect",
      stage: "foundation-step-1",
      database: "connected",
      counts: {
        stages: stagesCount,
        leads: leadsCount,
        users: usersCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[Healthcheck] Erro ao consultar banco:", error);
    return NextResponse.json(
      {
        status: "error",
        database: "disconnected",
      },
      { status: 500 }
    );
  }
}

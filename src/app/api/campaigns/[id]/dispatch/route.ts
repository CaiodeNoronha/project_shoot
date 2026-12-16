import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dispatchCampaignBatch } from "@/services/campaignDispatcher";

const dispatchActionSchema = z.object({
  action: z.enum(["DISPATCH_BATCH", "PAUSE", "RESUME"]).default("DISPATCH_BATCH"),
  batchSize: z.coerce.number().min(1).max(100).default(15),
  ignoreBusinessHoursForTest: z.boolean().default(true),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = dispatchActionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }

    if (parsed.data.action === "PAUSE") {
      const updated = await prisma.campaign.update({
        where: { id },
        data: { status: "PAUSED" },
      });
      return NextResponse.json({ campaign: updated });
    }

    if (parsed.data.action === "RESUME") {
      const updated = await prisma.campaign.update({
        where: { id },
        data: { status: "RUNNING" },
      });
      return NextResponse.json({ campaign: updated });
    }

    const summary = await dispatchCampaignBatch({
      campaignId: id,
      batchSize: parsed.data.batchSize,
      ignoreBusinessHoursForTest: parsed.data.ignoreBusinessHoursForTest,
    });

    return NextResponse.json({ summary });
  } catch (error) {
    console.error("[Campaign Dispatch] Erro:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao disparar lote da campanha.",
      },
      { status: 500 }
    );
  }
}

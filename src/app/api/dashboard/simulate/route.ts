import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { qualifyInboundLeadMessage } from "@/services/aiQualifierService";

const simulateSchema = z.object({
  leadId: z.string().min(1, "Selecione um lead"),
  messageText: z
    .string()
    .min(2)
    .default(
      "Olá! Temos 6 vendedores no time e queremos agendar uma reunião com o sócio para ver uma demonstração."
    ),
  forceEnableAi: z.boolean().optional().default(true),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = simulateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados de simulação inválidos." },
        { status: 400 }
      );
    }

    const lead = await prisma.lead.findUnique({
      where: { id: parsed.data.leadId },
    });
    if (!lead) {
      return NextResponse.json(
        { error: "Lead não encontrado." },
        { status: 404 }
      );
    }

    if (parsed.data.forceEnableAi && !lead.aiActive) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: { aiActive: true },
      });
    }

    const instance = await prisma.whatsappInstance.findFirst({
      orderBy: { createdAt: "asc" },
    });

    await prisma.message.create({
      data: {
        leadId: lead.id,
        whatsappInstanceId: instance?.id ?? null,
        direction: "INBOUND",
        senderType: "HUMAN",
        content: parsed.data.messageText.trim(),
        status: "READ",
        metaMessageId: `wamid.sim.inbound.${Date.now()}`,
        timestamp: new Date(),
      },
    });

    await prisma.campaignLead.updateMany({
      where: { leadId: lead.id },
      data: { status: "REPLIED" },
    });

    const outcome = await qualifyInboundLeadMessage({
      leadId: lead.id,
      inboundText: parsed.data.messageText.trim(),
      whatsappInstanceId: instance?.id ?? null,
    });

    return NextResponse.json({
      leadName: lead.name,
      companyName: lead.companyName,
      inboundText: parsed.data.messageText.trim(),
      outcome,
    });
  } catch (error) {
    console.error("[Simulate Lead Reply] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao simular resposta do lead." },
      { status: 500 }
    );
  }
}

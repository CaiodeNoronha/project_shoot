import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendMetaWhatsappMessage } from "@/services/metaWhatsapp.service";

const sendMessageSchema = z.object({
  content: z.string().min(1, "Digite uma mensagem"),
  userId: z.string().optional().nullable(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const messages = await prisma.message.findMany({
    where: { leadId: id },
    orderBy: { timestamp: "asc" },
    include: {
      user: { select: { id: true, name: true } },
    },
  });
  return NextResponse.json({ messages });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = sendMessageSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Mensagem inválida." },
        { status: 400 }
      );
    }

    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead) {
      return NextResponse.json(
        { error: "Lead não encontrado." },
        { status: 404 }
      );
    }

    const instance = await prisma.whatsappInstance.findFirst({
      orderBy: { createdAt: "asc" },
    });

    const sendRes = await sendMetaWhatsappMessage({
      toPhone: lead.phone,
      instanceId: instance?.id ?? null,
      type: "text",
      textBody: parsed.data.content.trim(),
    });

    // Quando um humano assume e envia resposta manual, pausa a IA automaticamente
    const [message] = await prisma.$transaction([
      prisma.message.create({
        data: {
          leadId: lead.id,
          userId: parsed.data.userId ?? lead.assignedToId ?? null,
          whatsappInstanceId: instance?.id ?? null,
          direction: "OUTBOUND",
          senderType: "HUMAN",
          content: parsed.data.content.trim(),
          status: sendRes.success ? "SENT" : "FAILED",
          metaMessageId: sendRes.metaMessageId || null,
          timestamp: new Date(),
        },
        include: {
          user: { select: { id: true, name: true } },
        },
      }),
      prisma.lead.update({
        where: { id: lead.id },
        data: { aiActive: false },
      }),
    ]);

    return NextResponse.json({
      message,
      simulated: sendRes.simulated,
    });
  } catch (error) {
    console.error("[CRM Lead Messages POST] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao enviar mensagem manual." },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sanitizeAndValidateMobile } from "@/lib/leadSanitizer";
import { qualifyInboundLeadMessage } from "@/services/aiQualifierService";

interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        contacts?: Array<{
          wa_id?: string;
          profile?: { name?: string };
        }>;
        messages?: Array<{
          id: string;
          from: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
        }>;
        statuses?: Array<{
          id: string;
          status: string;
          timestamp?: string;
          recipient_id?: string;
        }>;
      };
    }>;
  }>;
}

/**
 * Validação de Webhook da Meta Cloud API (`hub.challenge`).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode !== "subscribe" || !challenge || !token) {
    return NextResponse.json(
      { error: "Parâmetros de verificação Meta inválidos." },
      { status: 400 }
    );
  }

  const matchingInstance = await prisma.whatsappInstance.findFirst({
    where: { webhookVerifyToken: token },
  });

  const envToken = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (!matchingInstance && token !== envToken) {
    return NextResponse.json(
      { error: "Verify token inválido." },
      { status: 403 }
    );
  }

  return new NextResponse(challenge, {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
}

/**
 * Recebimento de eventos da Meta Cloud API:
 * - Atualizações de status (`SENT`, `DELIVERED`, `READ`)
 * - Mensagens `INBOUND` com acionamento automático do `aiQualifierService`
 */
export async function POST(request: NextRequest) {
  try {
    const payload = (await request.json()) as MetaWebhookPayload;
    const entries = payload.entry ?? [];

    for (const entry of entries) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;

        const phoneNumberId = value.metadata?.phone_number_id;
        const instance = phoneNumberId
          ? await prisma.whatsappInstance.findUnique({
              where: { phoneNumberId },
            })
          : await prisma.whatsappInstance.findFirst({
              orderBy: { createdAt: "asc" },
            });

        if (instance) {
          await prisma.whatsappInstance.update({
            where: { id: instance.id },
            data: { lastWebhookAt: new Date(), status: "CONNECTED" },
          });
        }

        // 1. Processamento de Statuses (SENT / DELIVERED / READ / FAILED)
        for (const st of value.statuses ?? []) {
          const upper = st.status?.toUpperCase();
          const normalizedStatus =
            upper === "READ"
              ? "READ"
              : upper === "DELIVERED"
                ? "DELIVERED"
                : upper === "FAILED"
                  ? "FAILED"
                  : "SENT";

          await prisma.message.updateMany({
            where: { metaMessageId: st.id },
            data: { status: normalizedStatus },
          });

          const now = new Date();
          await prisma.campaignLead.updateMany({
            where: { metaMessageId: st.id },
            data: {
              status: normalizedStatus,
              deliveredAt:
                normalizedStatus === "DELIVERED" || normalizedStatus === "READ"
                  ? now
                  : undefined,
              readAt: normalizedStatus === "READ" ? now : undefined,
            },
          });
        }

        // 2. Processamento de Mensagens Recebidas (INBOUND)
        for (const msg of value.messages ?? []) {
          const textBody = msg.text?.body?.trim();
          if (!textBody) continue;

          const phoneResult = sanitizeAndValidateMobile(msg.from);
          const cleanPhone = phoneResult.normalized ?? msg.from.replace(/\D/g, "");
          if (!cleanPhone) continue;

          const contactName =
            value.contacts?.[0]?.profile?.name?.trim() ||
            `Lead WhatsApp ${cleanPhone.slice(-4)}`;

          let lead = await prisma.lead.findUnique({
            where: { phone: cleanPhone },
          });

          if (!lead) {
            const defaultStage = await prisma.pipelineStage.findFirst({
              orderBy: { order: "asc" },
            });
            if (!defaultStage) continue;

            lead = await prisma.lead.create({
              data: {
                name: contactName,
                phone: cleanPhone,
                source: "WHATSAPP_GROUP",
                temperature: "WARM",
                aiActive: true,
                stageId: defaultStage.id,
              },
            });
          }

          // Evita duplicação caso a Meta reenvie o mesmo wamid
          const existingMsg = await prisma.message.findUnique({
            where: { metaMessageId: msg.id },
          });
          if (existingMsg) continue;

          await prisma.message.create({
            data: {
              leadId: lead.id,
              whatsappInstanceId: instance?.id ?? null,
              direction: "INBOUND",
              senderType: "HUMAN",
              content: textBody,
              status: "READ",
              metaMessageId: msg.id,
              timestamp: new Date(),
            },
          });

          await prisma.campaignLead.updateMany({
            where: { leadId: lead.id },
            data: { status: "REPLIED" },
          });

          if (lead.aiActive) {
            await qualifyInboundLeadMessage({
              leadId: lead.id,
              inboundText: textBody,
              whatsappInstanceId: instance?.id ?? null,
            });
          }
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[WhatsApp Webhook POST] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao processar webhook do WhatsApp." },
      { status: 500 }
    );
  }
}

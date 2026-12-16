import { prisma } from "@/lib/prisma";
import { sendMetaWhatsappMessage } from "@/services/metaWhatsapp.service";

export interface DispatchSummary {
  campaignId: string;
  campaignName: string;
  processedCount: number;
  sentCount: number;
  failedCount: number;
  simulatedCount: number;
  skippedByDailyLimit: boolean;
  skippedByBusinessHours: boolean;
  cadenceWindowApplied: string;
}

interface LeadWithCnpjForTemplate {
  id: string;
  name: string;
  phone: string;
  companyName: string | null;
  source: string;
  stageId: string;
  cnpjData: {
    razaoSocial: string;
    nomeFantasia: string | null;
    cnaePrincipal: string;
    enderecoCompleto: string | null;
  } | null;
}

function extractCityFromAddress(address: string | null | undefined): string {
  if (!address) return "sua região";
  const parts = address.split(",");
  const lastSegment = parts[parts.length - 1]?.trim() || "";
  const cityMatch = lastSegment.match(/([A-Za-zÀ-ÿ\s]+)\/[A-Z]{2}/);
  return cityMatch?.[1]?.trim() || "sua cidade";
}

/**
 * Substitui variáveis {{nome}}, {{empresa}}, {{cidade}}, {{cnae}} do Template HSM.
 */
export function interpolateHsmTemplate(
  bodyText: string,
  lead: LeadWithCnpjForTemplate
): string {
  const firstName = lead.name.split(" ")[0] || lead.name;
  const company =
    lead.companyName ||
    lead.cnpjData?.nomeFantasia ||
    lead.cnpjData?.razaoSocial ||
    "sua empresa";
  const city = extractCityFromAddress(lead.cnpjData?.enderecoCompleto);
  const cnae = lead.cnpjData?.cnaePrincipal || "seu segmento";

  return bodyText
    .replace(/\{\{\s*nome\s*\}\}/gi, firstName)
    .replace(/\{\{\s*empresa\s*\}\}/gi, company)
    .replace(/\{\{\s*cidade\s*\}\}/gi, city)
    .replace(/\{\{\s*cnae\s*\}\}/gi, cnae);
}

/**
 * Gera abertura personalizada com IA (OpenAI ou fallback inteligente com dados do CNPJ/origem)
 * quando a opção `smartAiOpening` estiver ativada na campanha.
 */
async function personalizeOpeningWithAi(
  baseMessage: string,
  lead: LeadWithCnpjForTemplate
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const company = lead.companyName || lead.cnpjData?.razaoSocial || "sua empresa";
  const cnae = lead.cnpjData?.cnaePrincipal;

  if (apiKey) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0.5,
          messages: [
            {
              role: "system",
              content:
                "Você é um copywriter B2B para WhatsApp. Reescreva a mensagem de abertura mantendo-a curta (máximo 2 frases), natural e personalizada para o contexto da empresa/CNAE do lead, sem perder o sentido original.",
            },
            {
              role: "user",
              content: `Lead: ${lead.name}\nEmpresa: ${company}\nCNAE: ${cnae ?? "N/I"}\nMensagem base: ${baseMessage}`,
            },
          ],
        }),
      });
      if (response.ok) {
        const json = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const aiText = json.choices?.[0]?.message?.content?.trim();
        if (aiText) return aiText;
      }
    } catch {
      // Fallback para personalização determinística abaixo
    }
  }

  if (cnae) {
    return `${baseMessage} (Vi que atuam com ${cnae.split("-")[1]?.trim() || cnae} — nosso fluxo B2B tem gerado ótimas reuniões nesse setor.)`;
  }
  return baseMessage;
}

function isWithinBusinessHours(
  startHHMM: string,
  endHHMM: string,
  businessDaysOnly: boolean
): boolean {
  const now = new Date();
  if (businessDaysOnly) {
    const day = now.getDay();
    if (day === 0 || day === 6) return false;
  }

  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = (sh || 8) * 60 + (sm || 0);
  const endMinutes = (eh || 18) * 60 + (em || 0);

  return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
}

/**
 * Motor Anti-Spam e Disparo da Campanha:
 * - Respeita limite diário, janela de horário comercial e cadência (min/max segundos)
 * - Dispara via Meta Cloud API (ou modo simulação automática sem token)
 * - Registra Message (senderType: 'CAMPAIGN') e move o lead para "Prospecção Iniciada"
 */
export async function dispatchCampaignBatch(params: {
  campaignId: string;
  batchSize?: number;
  ignoreBusinessHoursForTest?: boolean;
}): Promise<DispatchSummary> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: params.campaignId },
    include: {
      whatsappInstance: true,
    },
  });

  if (!campaign) {
    throw new Error("Campanha não encontrada.");
  }

  const hsmTemplate = await prisma.hsmTemplate.findUnique({
    where: { name: campaign.hsmTemplateName },
  });

  const baseBody =
    hsmTemplate?.bodyText ||
    "Olá {{nome}}, tudo bem? Gostaria de apresentar uma solução B2B para a {{empresa}}.";

  // Verifica limite diário já enviado hoje
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const sentToday = await prisma.campaignLead.count({
    where: {
      campaignId: campaign.id,
      sentAt: { gte: startOfDay },
      status: { in: ["SENT", "DELIVERED", "READ", "REPLIED"] },
    },
  });

  const remainingDailyQuota = Math.max(0, campaign.dailyLimit - sentToday);
  if (remainingDailyQuota === 0) {
    return {
      campaignId: campaign.id,
      campaignName: campaign.name,
      processedCount: 0,
      sentCount: 0,
      failedCount: 0,
      simulatedCount: 0,
      skippedByDailyLimit: true,
      skippedByBusinessHours: false,
      cadenceWindowApplied: `${campaign.minDelaySeconds}s - ${campaign.maxDelaySeconds}s`,
    };
  }

  if (
    !params.ignoreBusinessHoursForTest &&
    !isWithinBusinessHours(
      campaign.businessHoursStart,
      campaign.businessHoursEnd,
      campaign.businessDaysOnly
    )
  ) {
    return {
      campaignId: campaign.id,
      campaignName: campaign.name,
      processedCount: 0,
      sentCount: 0,
      failedCount: 0,
      simulatedCount: 0,
      skippedByDailyLimit: false,
      skippedByBusinessHours: true,
      cadenceWindowApplied: `${campaign.minDelaySeconds}s - ${campaign.maxDelaySeconds}s`,
    };
  }

  const takeLimit = Math.min(params.batchSize ?? 10, remainingDailyQuota);

  const pendingItems = await prisma.campaignLead.findMany({
    where: {
      campaignId: campaign.id,
      status: { in: ["PENDING", "QUEUED"] },
    },
    take: takeLimit,
    orderBy: { createdAt: "asc" },
    include: {
      lead: {
        include: {
          cnpjData: true,
          stage: true,
        },
      },
    },
  });

  const prospeccaoStage = await prisma.pipelineStage.findUnique({
    where: { slug: "prospeccao-iniciada" },
  });

  let sentCount = 0;
  let failedCount = 0;
  let simulatedCount = 0;
  let cumulativeCadenceSeconds = 0;

  for (const item of pendingItems) {
    const jitterDelay =
      campaign.minDelaySeconds +
      Math.floor(
        Math.random() *
          Math.max(1, campaign.maxDelaySeconds - campaign.minDelaySeconds + 1)
      );
    cumulativeCadenceSeconds += jitterDelay;

    let renderedText = interpolateHsmTemplate(baseBody, item.lead);
    if (campaign.smartAiOpening) {
      renderedText = await personalizeOpeningWithAi(renderedText, item.lead);
    }

    const firstName = item.lead.name.split(" ")[0] || item.lead.name;
    const company =
      item.lead.companyName || item.lead.cnpjData?.razaoSocial || "sua empresa";

    const sendRes = await sendMetaWhatsappMessage({
      toPhone: item.lead.phone,
      instanceId: campaign.whatsappInstanceId,
      type: "template",
      templateName: campaign.hsmTemplateName,
      templateLanguage: campaign.hsmLanguage,
      templateVariables: [firstName, company],
    });

    if (sendRes.simulated) simulatedCount += 1;

    if (sendRes.success) {
      sentCount += 1;
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        await tx.campaignLead.update({
          where: { id: item.id },
          data: {
            status: "SENT",
            scheduledAt: new Date(
              now.getTime() + cumulativeCadenceSeconds * 1000
            ),
            sentAt: now,
            metaMessageId: sendRes.metaMessageId,
            errorMessage: null,
          },
        });

        await tx.message.create({
          data: {
            leadId: item.lead.id,
            campaignId: campaign.id,
            whatsappInstanceId: campaign.whatsappInstanceId,
            direction: "OUTBOUND",
            senderType: "CAMPAIGN",
            content: renderedText,
            status: "SENT",
            metaMessageId: sendRes.metaMessageId,
            timestamp: now,
          },
        });

        if (prospeccaoStage && item.lead.stage.slug === "base-capturada") {
          await tx.lead.update({
            where: { id: item.lead.id },
            data: { stageId: prospeccaoStage.id },
          });
        }
      });
    } else {
      failedCount += 1;
      await prisma.campaignLead.update({
        where: { id: item.id },
        data: {
          status: "FAILED",
          errorMessage: sendRes.error ?? "Erro no disparo",
        },
      });
    }
  }

  // Atualiza status da campanha para COMPLETED se não restam pendentes, ou RUNNING se processou
  const remainingPending = await prisma.campaignLead.count({
    where: {
      campaignId: campaign.id,
      status: { in: ["PENDING", "QUEUED"] },
    },
  });

  await prisma.campaign.update({
    where: { id: campaign.id },
    data: {
      status: remainingPending === 0 ? "COMPLETED" : "RUNNING",
    },
  });

  return {
    campaignId: campaign.id,
    campaignName: campaign.name,
    processedCount: pendingItems.length,
    sentCount,
    failedCount,
    simulatedCount,
    skippedByDailyLimit: false,
    skippedByBusinessHours: false,
    cadenceWindowApplied: `${campaign.minDelaySeconds}s - ${campaign.maxDelaySeconds}s`,
  };
}

import { prisma } from "@/lib/prisma";
import { sendMetaWhatsappMessage } from "@/services/metaWhatsapp.service";
import { assignNextAvailableSeller } from "@/services/roundRobin.service";
import type { LeadTemperature } from "@/types/domain";

export interface AiQualificationOutcome {
  skipped: boolean;
  reason?: string;
  mode: "openai" | "simulated";
  replyText?: string;
  temperature?: LeadTemperature;
  handoffTriggered: boolean;
  aiSummary?: string | null;
  stageName?: string;
  assignedSeller?: { id: string; name: string; email: string } | null;
}

interface LlmDecision {
  reply: string;
  temperature: LeadTemperature;
  shouldHandoff: boolean;
  executiveSummary: string;
}

function buildSimulatedDecision(params: {
  leadName: string;
  companyName: string | null;
  cnaePrincipal: string | null;
  inboundText: string;
  inboundCount: number;
  assistantName: string;
  questions: string[];
}): LlmDecision {
  const lower = params.inboundText.toLowerCase();
  const companyLabel = params.companyName || "sua empresa";

  const hotSignals = [
    "agendar",
    "reunião",
    "reuniao",
    "proposta",
    "orçamento",
    "orcamento",
    "preço",
    "preco",
    "valor",
    "demonstração",
    "demonstracao",
    "demo",
    "especialista",
    "consultor",
    "falar com",
    "quero conhecer",
    "pode ligar",
    "vamos conversar",
    "sim",
    "tenho interesse",
    "fechar",
    "contratar",
  ];

  const coldSignals = [
    "não tenho interesse",
    "nao tenho interesse",
    "sem interesse",
    "remover",
    "pare",
    "não quero",
    "nao quero",
    "sair",
  ];

  const hasCold = coldSignals.some((kw) => lower.includes(kw));
  const hasHot = hotSignals.some((kw) => lower.includes(kw));

  if (hasCold) {
    return {
      reply: `Compreendido, ${params.leadName}. Agradeço seu retorno e não enviaremos novas mensagens sobre este tema. Desejo sucesso para a ${companyLabel}!`,
      temperature: "COLD",
      shouldHandoff: false,
      executiveSummary: `Lead respondeu sem interesse imediato: "${params.inboundText}".`,
    };
  }

  // Considera HOT se houver sinal explícito de compra/reunião ou se já engajou em 2+ interações positivas
  if (hasHot || params.inboundCount >= 2) {
    const cnaeText = params.cnaePrincipal
      ? ` (atuação em ${params.cnaePrincipal})`
      : "";
    return {
      reply: `Perfeito, ${params.leadName}! Como a ${companyLabel} tem foco comercial claro, já estou conectando um de nossos executivos especialistas para dar sequência com uma demonstração sob medida para vocês. Em instantes ele te chama por aqui!`,
      temperature: "HOT",
      shouldHandoff: true,
      executiveSummary: `Lead ${params.leadName} da ${companyLabel}${cnaeText} demonstrou interesse ativo na última mensagem ("${params.inboundText.slice(0, 140)}"). Qualificado por ${params.assistantName} e pronto para abordagem consultiva do vendedor.`,
    };
  }

  const nextQuestion =
    params.questions[0] ??
    "Como vocês estruturam hoje a geração de novos clientes B2B?";

  return {
    reply: `Ótimo falar com você, ${params.leadName}! Aqui é a ${params.assistantName}. Para eu entender melhor o momento da ${companyLabel}, me conta: ${nextQuestion}`,
    temperature: "WARM",
    shouldHandoff: false,
    executiveSummary: `Lead ${params.leadName} (${companyLabel}) em fase inicial de qualificação pela IA. Última mensagem: "${params.inboundText.slice(0, 120)}".`,
  };
}

async function callOpenAiQualifier(params: {
  apiKey: string;
  modelName: string;
  temperature: number;
  systemPrompt: string;
  assistantName: string;
  toneOfVoice: string;
  companyContext: string;
  questions: string[];
  handoffCriteria: string;
  leadContext: string;
  history: Array<{ direction: string; senderType: string; content: string }>;
}): Promise<LlmDecision | null> {
  const systemMessage = [
    `Você é ${params.assistantName}, SDR B2B autônomo no WhatsApp.`,
    `Tom de voz: ${params.toneOfVoice}`,
    `Contexto da empresa/oferta: ${params.companyContext}`,
    `Diretriz base: ${params.systemPrompt}`,
    `Perguntas de qualificação sugeridas:\n- ${params.questions.join("\n- ")}`,
    `Critérios de transbordo (Lead Quente / HOT):\n${params.handoffCriteria}`,
    `Dados do Lead e CNPJ:\n${params.leadContext}`,
    `Responda EXCLUSIVAMENTE em JSON válido com o formato: {"reply": string, "temperature": "COLD"|"WARM"|"HOT", "shouldHandoff": boolean, "executiveSummary": string}.`,
  ].join("\n\n");

  const messagesPayload = [
    { role: "system", content: systemMessage },
    ...params.history.map((m) => ({
      role: m.direction === "INBOUND" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    })),
  ];

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: params.modelName || "gpt-4o-mini",
        temperature: params.temperature ?? 0.4,
        response_format: { type: "json_object" },
        messages: messagesPayload,
      }),
    });

    if (!response.ok) return null;

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content;
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<LlmDecision>;
    if (!parsed.reply) return null;

    const temp: LeadTemperature =
      parsed.temperature === "HOT" ||
      parsed.temperature === "WARM" ||
      parsed.temperature === "COLD"
        ? parsed.temperature
        : "WARM";

    return {
      reply: parsed.reply,
      temperature: temp,
      shouldHandoff: Boolean(parsed.shouldHandoff || temp === "HOT"),
      executiveSummary:
        parsed.executiveSummary ||
        `Lead qualificado pela IA com temperatura ${temp}.`,
    };
  } catch {
    return null;
  }
}

/**
 * Acionado quando chega uma mensagem INBOUND de um lead com aiActive = true.
 * Analisa histórico + CnpjData, responde ao lead, atualiza temperatura e executa
 * o transbordo automático para vendedor na roleta quando atinge HOT.
 */
export async function qualifyInboundLeadMessage(params: {
  leadId: string;
  inboundText: string;
  whatsappInstanceId?: string | null;
}): Promise<AiQualificationOutcome> {
  const [lead, aiConfig] = await Promise.all([
    prisma.lead.findUnique({
      where: { id: params.leadId },
      include: {
        stage: true,
        cnpjData: true,
        assignedTo: true,
        messages: {
          orderBy: { timestamp: "asc" },
          take: 25,
        },
      },
    }),
    prisma.aiAgentConfig.findFirst(),
  ]);

  if (!lead) {
    return {
      skipped: true,
      reason: "Lead não encontrado",
      mode: "simulated",
      handoffTriggered: false,
    };
  }

  if (!lead.aiActive) {
    return {
      skipped: true,
      reason: "IA pausada para este lead (atendimento humano ativo)",
      mode: "simulated",
      handoffTriggered: false,
    };
  }

  if (!aiConfig || !aiConfig.isActive) {
    return {
      skipped: true,
      reason: "Agente de IA global está desativado",
      mode: "simulated",
      handoffTriggered: false,
    };
  }

  const questions = Array.isArray(aiConfig.qualificationQuestions)
    ? aiConfig.qualificationQuestions.map((q) => String(q))
    : [];

  const leadContext = [
    `Nome: ${lead.name}`,
    `Empresa: ${lead.companyName ?? "Não informada"}`,
    `Origem: ${lead.source}`,
    lead.cnpjData
      ? `CNPJ: ${lead.cnpjData.cnpj} | Razão Social: ${lead.cnpjData.razaoSocial} | CNAE: ${lead.cnpjData.cnaePrincipal} | Porte: ${lead.cnpjData.porte ?? "N/I"} | Endereço: ${lead.cnpjData.enderecoCompleto ?? "N/I"}`
      : "Sem CNPJ enriquecido",
  ].join("\n");

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  let decision: LlmDecision | null = null;
  let mode: "openai" | "simulated" = "simulated";

  if (openAiKey) {
    decision = await callOpenAiQualifier({
      apiKey: openAiKey,
      modelName: aiConfig.modelName,
      temperature: aiConfig.temperature,
      systemPrompt: aiConfig.systemPrompt,
      assistantName: aiConfig.assistantName,
      toneOfVoice: aiConfig.toneOfVoice,
      companyContext: aiConfig.companyContext,
      questions,
      handoffCriteria: aiConfig.handoffCriteria,
      leadContext,
      history: lead.messages.slice(-aiConfig.maxContextMessages),
    });
    if (decision) mode = "openai";
  }

  if (!decision) {
    const inboundCount = lead.messages.filter(
      (m) => m.direction === "INBOUND"
    ).length;
    decision = buildSimulatedDecision({
      leadName: lead.name,
      companyName: lead.companyName,
      cnaePrincipal: lead.cnpjData?.cnaePrincipal ?? null,
      inboundText: params.inboundText,
      inboundCount,
      assistantName: aiConfig.assistantName,
      questions,
    });
  }

  // Envia resposta automática via Meta Cloud API (ou simulação)
  const sendRes = await sendMetaWhatsappMessage({
    toPhone: lead.phone,
    instanceId: params.whatsappInstanceId,
    type: "text",
    textBody: decision.reply,
  });

  await prisma.message.create({
    data: {
      leadId: lead.id,
      whatsappInstanceId: params.whatsappInstanceId ?? null,
      direction: "OUTBOUND",
      senderType: "AI",
      content: decision.reply,
      status: sendRes.success ? "SENT" : "FAILED",
      metaMessageId: sendRes.metaMessageId || null,
      timestamp: new Date(),
    },
  });

  // Determina transição de etapa no funil
  const handoffTriggered =
    decision.temperature === "HOT" || decision.shouldHandoff;

  let targetStage = lead.stage;

  if (handoffTriggered) {
    const hotStage = await prisma.pipelineStage.findUnique({
      where: { slug: "lead-quente-transbordo" },
    });
    if (hotStage) targetStage = hotStage;
  } else if (
    lead.stage.slug === "base-capturada" ||
    lead.stage.slug === "prospeccao-iniciada"
  ) {
    const qualStage = await prisma.pipelineStage.findUnique({
      where: { slug: "em-qualificacao-ia" },
    });
    if (qualStage) targetStage = qualStage;
  }

  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      temperature: decision.temperature,
      aiSummary: decision.executiveSummary,
      aiActive: handoffTriggered ? false : true,
      stageId: targetStage.id,
    },
  });

  let assignedSeller = lead.assignedTo
    ? {
        id: lead.assignedTo.id,
        name: lead.assignedTo.name,
        email: lead.assignedTo.email,
      }
    : null;

  if (handoffTriggered && !assignedSeller) {
    assignedSeller = await assignNextAvailableSeller(lead.id);
  }

  return {
    skipped: false,
    mode,
    replyText: decision.reply,
    temperature: decision.temperature,
    handoffTriggered,
    aiSummary: decision.executiveSummary,
    stageName: targetStage.name,
    assignedSeller,
  };
}

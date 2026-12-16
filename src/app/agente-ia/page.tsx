import { prisma } from "@/lib/prisma";
import { getActiveBusinessProfile } from "@/services/icpIntelligence.service";
import { AiAgentWorkspace } from "@/components/ai-agent/ai-agent-workspace";

export const dynamic = "force-dynamic";

export default async function AgenteIaPage() {
  const [config, businessProfile] = await Promise.all([
    prisma.aiAgentConfig.findFirst(),
    getActiveBusinessProfile(),
  ]);

  const questions = Array.isArray(config?.qualificationQuestions)
    ? config.qualificationQuestions.map((q) => String(q))
    : [
        "A operação depende de produtos, insumos ou ambientes em temperatura controlada?",
        "Que tipo de refrigeração ou ventilação vocês utilizam atualmente?",
        "A necessidade envolve novo projeto, ampliação, modernização ou suporte técnico?",
      ];

  return (
    <AiAgentWorkspace
      initialConfig={{
        assistantName: config?.assistantName ?? "Clara SDR",
        isActive: config?.isActive ?? true,
        toneOfVoice:
          config?.toneOfVoice ??
          "Consultivo, direto, empático e tecnicamente responsável",
        companyContext:
          config?.companyContext ??
          "A Noronha Refrigeração Industrial oferece soluções de refrigeração e ventilação para aplicações industriais e comerciais, com foco em operações que dependem de temperatura controlada: indústria alimentícia, supermercados, frigoríficos, clínicas, hospitais e logística refrigerada. Não invente capacidades, escopo, prazos ou preços; encaminhe detalhes técnicos à equipe responsável.",
        systemPrompt:
          config?.systemPrompt ??
          "Você é a Clara, SDR da Noronha Refrigeração Industrial. Identifique necessidades de refrigeração ou ventilação industrial/comercial, qualifique a operação e encaminhe oportunidades à equipe comercial/técnica. Não se apresente como empresa de tecnologia nem prometa condições não confirmadas.",
        qualificationQuestions: questions,
        handoffCriteria:
          config?.handoffCriteria ??
          "Encaminhe à equipe comercial/técnica quando o contato for responsável pela operação, confirmar uma necessidade concreta de refrigeração/ventilação ou cadeia fria e solicitar avaliação, projeto ou suporte. Não confirme preço, capacidade ou prazo sem validação técnica.",
        modelName: config?.modelName ?? "gpt-4o-mini",
        temperature: config?.temperature ?? 0.4,
        maxContextMessages: config?.maxContextMessages ?? 15,
      }}
      initialBusinessProfile={businessProfile}
      hasOpenAiKey={Boolean(process.env.OPENAI_API_KEY?.trim())}
    />
  );
}

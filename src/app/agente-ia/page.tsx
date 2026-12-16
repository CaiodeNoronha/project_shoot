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
        "Como vocês estruturam hoje a geração de novos clientes B2B?",
        "Quantos vendedores atuam no comercial atualmente?",
        "Qual é o principal gargalo entre prospecção e fechamento?",
      ];

  return (
    <AiAgentWorkspace
      initialConfig={{
        assistantName: config?.assistantName ?? "Clara SDR",
        isActive: config?.isActive ?? true,
        toneOfVoice:
          config?.toneOfVoice ??
          "Consultivo, direto, empático e focado em B2B",
        companyContext:
          config?.companyContext ??
          "Somos uma empresa de tecnologia B2B especializada em prospecção ativa e automação comercial no WhatsApp.",
        systemPrompt:
          config?.systemPrompt ??
          "Você é uma SDR especialista em prospecção B2B. Qualifique decisores com perguntas curtas e naturais.",
        qualificationQuestions: questions,
        handoffCriteria:
          config?.handoffCriteria ??
          "Realizar transbordo quando o lead confirmar interesse em reunião, proposta ou demonstração.",
        modelName: config?.modelName ?? "gpt-4o-mini",
        temperature: config?.temperature ?? 0.4,
        maxContextMessages: config?.maxContextMessages ?? 15,
      }}
      initialBusinessProfile={businessProfile}
      hasOpenAiKey={Boolean(process.env.OPENAI_API_KEY?.trim())}
    />
  );
}

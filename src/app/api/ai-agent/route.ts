import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const aiConfigSchema = z.object({
  assistantName: z.string().min(2, "Informe o nome do assistente"),
  isActive: z.boolean(),
  toneOfVoice: z.string().min(3, "Informe o tom de voz"),
  companyContext: z.string().min(10, "Descreva o contexto da empresa/oferta"),
  systemPrompt: z.string().min(10, "Informe o prompt principal"),
  qualificationQuestions: z
    .array(z.string().min(3))
    .min(1, "Adicione ao menos uma pergunta de qualificação"),
  handoffCriteria: z.string().min(10, "Defina os critérios de lead quente"),
  modelName: z.string().default("gpt-4o-mini"),
  temperature: z.coerce.number().min(0).max(1.5).default(0.4),
  maxContextMessages: z.coerce.number().min(4).max(50).default(15),
});

export async function GET() {
  const config = await prisma.aiAgentConfig.findFirst();
  return NextResponse.json({ config });
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const parsed = aiConfigSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Configuração do Agente de IA inválida.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const existing = await prisma.aiAgentConfig.findFirst();
    const config = existing
      ? await prisma.aiAgentConfig.update({
          where: { id: existing.id },
          data: parsed.data,
        })
      : await prisma.aiAgentConfig.create({
          data: parsed.data,
        });

    return NextResponse.json({ config });
  } catch (error) {
    console.error("[AI Agent PUT] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao salvar configuração do Agente de IA." },
      { status: 500 }
    );
  }
}

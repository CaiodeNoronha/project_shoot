import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const createTemplateSchema = z.object({
  name: z
    .string()
    .min(3, "Nome do template deve ter ao menos 3 caracteres")
    .transform((v) =>
      v
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "_")
    ),
  category: z.enum(["MARKETING", "UTILITY"]).default("MARKETING"),
  language: z.string().default("pt_BR"),
  bodyText: z.string().min(10, "Escreva o conteúdo do template HSM"),
  status: z.enum(["APPROVED", "PENDING"]).default("APPROVED"),
  whatsappInstanceId: z.string().optional().nullable(),
});

function extractVariables(bodyText: string): string[] {
  const matches = bodyText.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  const vars = new Set<string>();
  for (const m of matches) {
    if (m[1]) vars.add(m[1].toLowerCase());
  }
  return Array.from(vars);
}

export async function GET() {
  const templates = await prisma.hsmTemplate.findMany({
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ templates });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createTemplateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Template HSM inválido.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const variables = extractVariables(parsed.data.bodyText);

    const template = await prisma.hsmTemplate.upsert({
      where: { name: parsed.data.name },
      update: {
        category: parsed.data.category,
        language: parsed.data.language,
        bodyText: parsed.data.bodyText,
        variables,
        status: parsed.data.status,
        whatsappInstanceId: parsed.data.whatsappInstanceId ?? null,
      },
      create: {
        name: parsed.data.name,
        category: parsed.data.category,
        language: parsed.data.language,
        bodyText: parsed.data.bodyText,
        variables,
        status: parsed.data.status,
        whatsappInstanceId: parsed.data.whatsappInstanceId ?? null,
      },
    });

    return NextResponse.json({ template });
  } catch (error) {
    console.error("[HSM Templates POST] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao salvar Template HSM." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID obrigatório." }, { status: 400 });
  }
  await prisma.hsmTemplate.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}

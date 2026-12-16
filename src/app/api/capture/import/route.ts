import { NextResponse } from "next/server";
import { z } from "zod";
import { LeadSourceSchema } from "@/types/domain";
import { saveCapturedLeads } from "@/services/leadCapture.service";

const cnpjDataInputSchema = z.object({
  cnpj: z.string().min(14),
  razaoSocial: z.string().min(1),
  nomeFantasia: z.string().nullable().optional(),
  cnaePrincipal: z.string().min(1),
  cnaesSecundarios: z
    .array(z.object({ codigo: z.string(), descricao: z.string() }))
    .optional(),
  dataAbertura: z.string().nullable().optional(),
  porte: z.string().nullable().optional(),
  capitalSocial: z.number().nullable().optional(),
  situacaoCadastral: z.string().nullable().optional(),
  enderecoCompleto: z.string().nullable().optional(),
  qsa: z
    .array(
      z.object({
        nome: z.string(),
        qualificacao: z.string(),
        faixaEtaria: z.string().optional(),
        dataEntradaSociedade: z.string().optional(),
      })
    )
    .optional(),
});

const importPayloadSchema = z.object({
  leads: z
    .array(
      z.object({
        name: z.string().min(1, "Nome é obrigatório"),
        phone: z.string().default(""),
        email: z.string().nullable().optional(),
        companyName: z.string().nullable().optional(),
        source: LeadSourceSchema,
        notes: z.string().nullable().optional(),
        cnpjData: cnpjDataInputSchema.nullable().optional(),
      })
    )
    .min(1, "Selecione pelo menos um lead para importar."),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = importPayloadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Payload de importação inválido.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const summary = await saveCapturedLeads(parsed.data.leads);
    return NextResponse.json(summary);
  } catch (error) {
    console.error("[Import Leads] Erro:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro interno ao importar leads.",
      },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { extractCnpjsFromBatch } from "@/lib/leadSanitizer";
import {
  lookupCnpjFromBrasilApi,
  type EnrichedCnpjResult,
} from "@/services/brasilApi.service";
import {
  saveCapturedLeads,
  type ImportLeadsSummary,
} from "@/services/leadCapture.service";

const lookupRequestSchema = z.object({
  cnpj: z.string().optional(),
  cnpjsText: z.string().optional(),
  autoSave: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = lookupRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados de consulta inválidos.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { cnpj, cnpjsText, autoSave } = parsed.data;

    // Modo consulta individual
    if (cnpj && !cnpjsText) {
      const enriched = await lookupCnpjFromBrasilApi(cnpj);
      return NextResponse.json({
        mode: "single",
        result: enriched,
      });
    }

    // Modo consulta em lote
    if (cnpjsText) {
      const { validCnpjs, invalidEntries } = extractCnpjsFromBatch(cnpjsText);

      if (validCnpjs.length === 0) {
        return NextResponse.json(
          {
            error:
              "Nenhum CNPJ válido foi identificado no texto informado. Verifique os dígitos.",
            invalidEntries,
          },
          { status: 400 }
        );
      }

      // Limite de segurança para não sobrecarregar a API pública em uma única chamada
      const limitedBatch = validCnpjs.slice(0, 20);
      const results: EnrichedCnpjResult[] = [];
      const errors: Array<{ cnpj: string; message: string }> = [];

      for (const itemCnpj of limitedBatch) {
        try {
          const data = await lookupCnpjFromBrasilApi(itemCnpj);
          results.push(data);
        } catch (err) {
          errors.push({
            cnpj: itemCnpj,
            message:
              err instanceof Error
                ? err.message
                : "Erro ao consultar CNPJ na BrasilAPI",
          });
        }
      }

      let importSummary: ImportLeadsSummary | null = null;
      if (autoSave && results.length > 0) {
        importSummary = await saveCapturedLeads(
          results.map((item) => ({
            name: item.primaryContactName,
            phone: item.mobileValidation.normalized ?? item.rawPhones[0] ?? "",
            email: item.email,
            companyName: item.nomeFantasia || item.razaoSocial,
            source: "MANUAL_CNPJ",
            cnpjData: {
              cnpj: item.cnpj,
              razaoSocial: item.razaoSocial,
              nomeFantasia: item.nomeFantasia,
              cnaePrincipal: item.cnaePrincipal,
              cnaesSecundarios: item.cnaesSecundarios,
              dataAbertura: item.dataAbertura,
              porte: item.porte,
              capitalSocial: item.capitalSocial,
              situacaoCadastral: item.situacaoCadastral,
              enderecoCompleto: item.enderecoCompleto,
              qsa: item.qsa,
            },
          }))
        );
      }

      return NextResponse.json({
        mode: "batch",
        totalRequested: validCnpjs.length,
        processedCount: limitedBatch.length,
        truncated: validCnpjs.length > 20,
        invalidEntries,
        results,
        errors,
        importSummary,
      });
    }

    return NextResponse.json(
      { error: "Informe um CNPJ ou uma lista de CNPJs para consultar." },
      { status: 400 }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro interno ao consultar BrasilAPI.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}

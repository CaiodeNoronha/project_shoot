import { NextResponse } from "next/server";
import { z } from "zod";
import { searchCnpjByFilters } from "@/services/leadCapture.service";

const cnpjSearchSchema = z.object({
  cnpjsText: z.string().min(1).max(1000),
  cnae: z.string().optional(),
  openingPeriod: z
    .enum(["all", "7d", "15d", "30d", "custom"])
    .optional()
    .default("all"),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  uf: z.string().max(2).optional().default(""),
  city: z.string().optional(),
  porte: z.enum(["ALL", "MEI", "ME", "EPP", "DEMAIS"]).optional().default("ALL"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = cnpjSearchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Filtros de pesquisa inválidos.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = await searchCnpjByFilters(parsed.data);
    return NextResponse.json(data);
  } catch (error) {
    console.error("[CNPJ Search] Erro:", error);
    return NextResponse.json(
      { error: "Falha ao executar filtro avançado de CNPJs." },
      { status: 500 }
    );
  }
}

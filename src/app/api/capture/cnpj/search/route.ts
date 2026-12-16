import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getActiveBusinessProfile,
  NORONHA_DEFAULT_ICP_TARGETS,
} from "@/services/icpIntelligence.service";
import { searchCnpjByFilters } from "@/services/leadCapture.service";

export const maxDuration = 45;

const cnpjSearchSchema = z.object({
  cnae: z.string().optional(),
  openingPeriod: z
    .enum(["all", "7d", "15d", "30d", "custom"])
    .optional()
    .default("all"),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  uf: z.string().max(2).optional().default(""),
  city: z.string().optional(),
  region: z
    .enum([
      "Brasil todo",
      "Norte",
      "Nordeste",
      "Centro-Oeste",
      "Sudeste",
      "Sul",
    ])
    .optional(),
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

    const profile = await getActiveBusinessProfile();
    const isNoronhaProfile =
      profile?.cnaeCodigo.replace(/\D/g, "") === "2823200";
    const targetCnaes = isNoronhaProfile
      ? [...(profile?.icpTargetCnaes ?? []), ...NORONHA_DEFAULT_ICP_TARGETS]
      : profile?.icpTargetCnaes;
    const data = await searchCnpjByFilters({
      ...parsed.data,
      targetCnaes,
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error("[CNPJ Search] Erro:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Falha inesperada na busca automática de empresas.";
    const status =
      message.includes("Cadastre") ||
      message.includes("CNAE concorrente")
        ? 400
        : 502;
    return NextResponse.json(
      { error: message },
      { status }
    );
  }
}

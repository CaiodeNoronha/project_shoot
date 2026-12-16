import { NextResponse } from "next/server";
import { z } from "zod";
import { discoverIcpCompatibleLeads } from "@/services/icpDiscovery.service";

export const maxDuration = 45;

const discoverSchema = z.object({
  porte: z.enum(["ALL", "MEI", "ME", "EPP", "DEMAIS"]).default("ALL"),
  moment: z.enum(["ALL", "RECENT_90D", "CONSOLIDATED_1Y"]).default("ALL"),
  antiCompetitor: z.boolean().default(true),
  antiDuplicate: z.boolean().default(true),
  city: z.string().max(100).optional(),
  uf: z.string().max(2).optional(),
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
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = discoverSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Filtros inválidos.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { city, uf, region, ...filters } = parsed.data;
    const result = await discoverIcpCompatibleLeads(filters, { city, uf, region });
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro ao descobrir empresas compatíveis com seu ICP.";
    const status =
      message.includes("Informe primeiro") ||
      message.includes("não tem CNAEs-alvo")
        ? 400
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

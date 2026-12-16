import { NextResponse } from "next/server";
import { z } from "zod";
import { discoverIcpCompatibleLeads } from "@/services/icpDiscovery.service";

const discoverSchema = z.object({
  porte: z.enum(["ALL", "MEI", "ME", "EPP", "DEMAIS"]).default("ALL"),
  moment: z.enum(["ALL", "RECENT_90D", "CONSOLIDATED_1Y"]).default("ALL"),
  antiCompetitor: z.boolean().default(true),
  antiDuplicate: z.boolean().default(true),
  city: z.string().max(100).optional(),
  uf: z.string().max(2).optional(),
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

    const { city, uf, ...filters } = parsed.data;
    const result = await discoverIcpCompatibleLeads(filters, { city, uf });
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro ao descobrir empresas compatíveis com seu ICP.";
    const status = message.includes("CNPJ_WS_API_TOKEN") ||
      message.includes("plano Premium")
      ? 503
      : message.includes("HTTP 429")
        ? 429
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

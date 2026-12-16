import { NextResponse } from "next/server";
import { z } from "zod";
import { discoverIcpCompatibleLeads } from "@/services/icpDiscovery.service";

const discoverSchema = z.object({
  cnpjsText: z.string().min(1).max(1000),
  porte: z.enum(["ALL", "MEI", "ME", "EPP", "DEMAIS"]).default("ALL"),
  moment: z.enum(["ALL", "RECENT_90D", "CONSOLIDATED_1Y"]).default("ALL"),
  antiCompetitor: z.boolean().default(true),
  antiDuplicate: z.boolean().default(true),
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

    const { cnpjsText, ...filters } = parsed.data;
    const result = await discoverIcpCompatibleLeads(filters, cnpjsText);
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erro ao descobrir empresas compatíveis com seu ICP.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

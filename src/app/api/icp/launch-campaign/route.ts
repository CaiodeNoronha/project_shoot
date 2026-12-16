import { NextResponse } from "next/server";
import { z } from "zod";
import {
  launchIcpCampaignForLeads,
  type IcpDiscoveredCompany,
} from "@/services/icpIntelligence.service";

const launchSchema = z.object({
  campaignName: z.string().optional(),
  companies: z
    .array(z.custom<IcpDiscoveredCompany>())
    .min(1, "Selecione pelo menos uma empresa."),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = launchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Selecione ao menos uma empresa para disparar a campanha." },
        { status: 400 }
      );
    }

    const result = await launchIcpCampaignForLeads({
      campaignName: parsed.data.campaignName,
      companies: parsed.data.companies,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[ICP Launch Campaign] Erro:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao criar e disparar campanha para selecionados.",
      },
      { status: 500 }
    );
  }
}

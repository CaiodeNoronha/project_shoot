import { NextResponse } from "next/server";
import { z } from "zod";
import { searchGoogleMapsLeads } from "@/services/leadCapture.service";

const googleMapsSchema = z.object({
  keyword: z.string().min(2, "Informe o nicho ou palavra-chave"),
  cityState: z.string().max(120).optional().default(""),
  radiusKm: z.coerce.number().min(1).max(100).default(15),
  minRating: z.coerce.number().min(0).max(5).default(4.0),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = googleMapsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Parâmetros inválidos para busca no Google Maps.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await searchGoogleMapsLeads(parsed.data);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[Google Maps Capture] Erro:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Falha ao buscar estabelecimentos nas fontes configuradas.",
      },
      { status: 502 }
    );
  }
}

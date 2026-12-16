import { NextResponse } from "next/server";
import { z } from "zod";
import { searchInstagramLeads } from "@/services/leadCapture.service";

const instagramSchema = z.object({
  mode: z.enum(["profile", "hashtag"]).default("profile"),
  target: z.string().min(2, "Informe um @perfil ou #hashtag"),
  onlyWithContact: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = instagramSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Parâmetros inválidos para extração do Instagram.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await searchInstagramLeads(parsed.data);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[Instagram Capture] Erro:", error);
    return NextResponse.json(
      { error: "Falha ao extrair perfis do Instagram." },
      { status: 500 }
    );
  }
}

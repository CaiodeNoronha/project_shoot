import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getWhatsappGroupParticipants,
  listWhatsappGroupsFromInstances,
  saveCapturedLeads,
} from "@/services/leadCapture.service";

const extractGroupSchema = z.object({
  groupId: z.string().min(1, "Selecione um grupo"),
  groupName: z.string().optional(),
  autoImport: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    const groups = await listWhatsappGroupsFromInstances();
    return NextResponse.json({ groups });
  } catch (error) {
    console.error("[WhatsApp Groups GET] Erro:", error);
    return NextResponse.json(
      { error: "Falha ao listar grupos conectados do WhatsApp." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = extractGroupSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Grupo inválido.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const participants = await getWhatsappGroupParticipants(parsed.data.groupId);

    if (parsed.data.autoImport) {
      const importSummary = await saveCapturedLeads(
        participants.map((p) => ({
          name: p.name,
          phone: p.phone,
          companyName: parsed.data.groupName
            ? `Grupo: ${parsed.data.groupName}`
            : "Grupo WhatsApp",
          source: "WHATSAPP_GROUP",
          notes: p.isAdmin ? "Administrador do grupo" : "Participante de grupo",
        }))
      );

      return NextResponse.json({
        participants,
        importSummary,
      });
    }

    return NextResponse.json({ participants });
  } catch (error) {
    console.error("[WhatsApp Groups POST] Erro:", error);
    return NextResponse.json(
      { error: "Falha ao extrair participantes do grupo." },
      { status: 500 }
    );
  }
}

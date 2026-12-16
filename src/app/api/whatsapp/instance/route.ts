import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { WhatsappInstanceStatusSchema } from "@/types/domain";

const upsertInstanceSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2, "Informe o nome da instância"),
  phoneNumber: z.string().optional().nullable(),
  phoneNumberId: z.string().min(4, "Informe o Phone Number ID"),
  wabaId: z.string().min(4, "Informe o WABA ID"),
  accessToken: z.string().min(6, "Informe o Access Token da Meta"),
  webhookVerifyToken: z.string().min(4, "Informe o Verify Token"),
  status: WhatsappInstanceStatusSchema.optional(),
});

export async function GET() {
  const instances = await prisma.whatsappInstance.findMany({
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ instances });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = upsertInstanceSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados da instância inválidos.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, ...fields } = parsed.data;
    const isRealToken =
      !fields.accessToken.includes("PLACEHOLDER") &&
      fields.accessToken.length >= 20;

    const computedStatus =
      fields.status ?? (isRealToken ? "CONNECTED" : "DISCONNECTED");

    const instance = id
      ? await prisma.whatsappInstance.update({
          where: { id },
          data: {
            ...fields,
            status: computedStatus,
          },
        })
      : await prisma.whatsappInstance.upsert({
          where: { phoneNumberId: fields.phoneNumberId },
          update: {
            ...fields,
            status: computedStatus,
          },
          create: {
            ...fields,
            status: computedStatus,
          },
        });

    return NextResponse.json({ instance });
  } catch (error) {
    console.error("[Whatsapp Instance POST] Erro:", error);
    return NextResponse.json(
      { error: "Não foi possível salvar a instância WhatsApp." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dispatchCampaignBatch } from "@/services/campaignDispatcher";
import { LEAD_SOURCES } from "@/types/domain";

const createCampaignSchema = z.object({
  name: z.string().min(3, "Informe o nome da campanha"),
  description: z.string().optional(),
  leadSource: z.union([z.literal("ALL"), z.enum(LEAD_SOURCES)]).default("ALL"),
  onlyBaseCapturada: z.boolean().default(true),
  hsmTemplateName: z.string().min(1, "Selecione um Template HSM"),
  smartAiOpening: z.boolean().default(false),
  minDelaySeconds: z.coerce.number().min(5).max(600).default(45),
  maxDelaySeconds: z.coerce.number().min(10).max(900).default(120),
  dailyLimit: z.coerce.number().min(1).max(5000).default(150),
  businessHoursStart: z.string().default("08:00"),
  businessHoursEnd: z.string().default("18:00"),
  businessDaysOnly: z.boolean().default(true),
  whatsappInstanceId: z.string().optional().nullable(),
  dispatchNow: z.boolean().default(false),
});

export async function GET() {
  const [campaigns, templates, instances, leadCountsBySource] =
    await Promise.all([
      prisma.campaign.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          whatsappInstance: { select: { id: true, name: true, status: true } },
          campaignLeads: {
            select: { status: true },
          },
        },
      }),
      prisma.hsmTemplate.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.whatsappInstance.findMany({
        select: { id: true, name: true, status: true, phoneNumber: true },
      }),
      prisma.lead.groupBy({
        by: ["source"],
        _count: { id: true },
      }),
    ]);

  return NextResponse.json({
    campaigns: campaigns.map((c) => {
      const counts = {
        total: c.campaignLeads.length,
        pending: 0,
        sent: 0,
        delivered: 0,
        read: 0,
        replied: 0,
        failed: 0,
      };
      for (const cl of c.campaignLeads) {
        if (cl.status === "PENDING" || cl.status === "QUEUED") counts.pending++;
        else if (cl.status === "SENT") counts.sent++;
        else if (cl.status === "DELIVERED") counts.delivered++;
        else if (cl.status === "READ") counts.read++;
        else if (cl.status === "REPLIED") counts.replied++;
        else if (cl.status === "FAILED") counts.failed++;
      }
      return {
        id: c.id,
        name: c.name,
        description: c.description,
        status: c.status,
        hsmTemplateName: c.hsmTemplateName,
        smartAiOpening: c.smartAiOpening,
        minDelaySeconds: c.minDelaySeconds,
        maxDelaySeconds: c.maxDelaySeconds,
        dailyLimit: c.dailyLimit,
        businessHoursStart: c.businessHoursStart,
        businessHoursEnd: c.businessHoursEnd,
        businessDaysOnly: c.businessDaysOnly,
        whatsappInstance: c.whatsappInstance,
        createdAt: c.createdAt,
        stats: counts,
      };
    }),
    templates,
    instances,
    leadCountsBySource: leadCountsBySource.map((g) => ({
      source: g.source,
      count: g._count.id,
    })),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createCampaignSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados da campanha inválidos.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const minDelay = Math.min(data.minDelaySeconds, data.maxDelaySeconds);
    const maxDelay = Math.max(data.minDelaySeconds, data.maxDelaySeconds);

    const baseStage = data.onlyBaseCapturada
      ? await prisma.pipelineStage.findUnique({
          where: { slug: "base-capturada" },
        })
      : null;

    const matchingLeads = await prisma.lead.findMany({
      where: {
        source: data.leadSource === "ALL" ? undefined : data.leadSource,
        stageId: baseStage ? baseStage.id : undefined,
      },
      select: { id: true },
    });

    const fallbackInstance =
      data.whatsappInstanceId ||
      (
        await prisma.whatsappInstance.findFirst({
          orderBy: { createdAt: "asc" },
          select: { id: true },
        })
      )?.id ||
      null;

    const campaign = await prisma.campaign.create({
      data: {
        name: data.name,
        description: data.description,
        status: data.dispatchNow ? "RUNNING" : "DRAFT",
        hsmTemplateName: data.hsmTemplateName,
        smartAiOpening: data.smartAiOpening,
        minDelaySeconds: minDelay,
        maxDelaySeconds: maxDelay,
        dailyLimit: data.dailyLimit,
        businessHoursStart: data.businessHoursStart,
        businessHoursEnd: data.businessHoursEnd,
        businessDaysOnly: data.businessDaysOnly,
        whatsappInstanceId: fallbackInstance,
        campaignLeads:
          matchingLeads.length > 0
            ? {
                create: matchingLeads.map((l) => ({
                  leadId: l.id,
                  status: "PENDING",
                })),
              }
            : undefined,
      },
    });

    let dispatchSummary = null;
    if (data.dispatchNow && matchingLeads.length > 0) {
      dispatchSummary = await dispatchCampaignBatch({
        campaignId: campaign.id,
        batchSize: 15,
        ignoreBusinessHoursForTest: true,
      });
    }

    return NextResponse.json({
      campaign,
      enrolledLeadsCount: matchingLeads.length,
      dispatchSummary,
    });
  } catch (error) {
    console.error("[Campaigns POST] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao criar campanha de prospecção." },
      { status: 500 }
    );
  }
}

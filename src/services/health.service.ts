import { prisma } from "@/lib/prisma";

export interface FoundationOverview {
  totals: {
    leads: number;
    hotLeads: number;
    wonLeads: number;
    responseRate: number;
    enrichedCnpj: number;
    sellersAvailable: number;
    totalSellers: number;
    whatsappConnected: number;
    whatsappTotal: number;
    campaignsTotal: number;
    messagesTotal: number;
  };
  stages: Array<{
    id: string;
    name: string;
    slug: string;
    order: number;
    color: string;
    leadCount: number;
  }>;
  recentLeads: Array<{
    id: string;
    name: string;
    companyName: string | null;
    phone: string;
    source: string;
    temperature: string;
    aiActive: boolean;
    stageName: string;
    stageColor: string;
    sellerName: string | null;
    hasCnpj: boolean;
    cnpj: string | null;
  }>;
  simulatorLeads: Array<{
    id: string;
    name: string;
    companyName: string | null;
    stageName: string;
    aiActive: boolean;
    temperature: string;
  }>;
  aiConfig: {
    assistantName: string;
    isActive: boolean;
    modelName: string;
  } | null;
}

/**
 * Serviço para carregar KPIs reais do banco, distribuição do funil e leads para o Dashboard.
 */
export async function getFoundationOverview(): Promise<FoundationOverview> {
  const [
    stages,
    allLeadsCount,
    hotLeadsCount,
    wonLeadsCount,
    leadsWithInbound,
    recentLeads,
    simulatorLeads,
    enrichedCnpj,
    sellers,
    whatsappInstances,
    campaignsTotal,
    messagesTotal,
    aiConfig,
  ] = await Promise.all([
    prisma.pipelineStage.findMany({
      orderBy: { order: "asc" },
      include: {
        _count: {
          select: { leads: true },
        },
      },
    }),
    prisma.lead.count(),
    prisma.lead.count({ where: { temperature: "HOT" } }),
    prisma.lead.count({ where: { stage: { isWon: true } } }),
    prisma.lead.count({
      where: {
        messages: {
          some: { direction: "INBOUND" },
        },
      },
    }),
    prisma.lead.findMany({
      orderBy: { updatedAt: "desc" },
      take: 12,
      include: {
        stage: { select: { name: true, color: true } },
        assignedTo: { select: { name: true } },
        cnpjData: { select: { cnpj: true } },
      },
    }),
    prisma.lead.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        name: true,
        companyName: true,
        aiActive: true,
        temperature: true,
        stage: { select: { name: true } },
      },
    }),
    prisma.cnpjData.count(),
    prisma.user.findMany({
      where: { role: "SELLER", isActive: true },
      select: { isAvailableInRoundRobin: true },
    }),
    prisma.whatsappInstance.findMany({
      select: { status: true },
    }),
    prisma.campaign.count(),
    prisma.message.count(),
    prisma.aiAgentConfig.findFirst({
      select: { assistantName: true, isActive: true, modelName: true },
    }),
  ]);

  const responseRate =
    allLeadsCount > 0
      ? Math.round((leadsWithInbound / allLeadsCount) * 100)
      : 0;

  return {
    totals: {
      leads: allLeadsCount,
      hotLeads: hotLeadsCount,
      wonLeads: wonLeadsCount,
      responseRate,
      enrichedCnpj,
      sellersAvailable: sellers.filter((s) => s.isAvailableInRoundRobin).length,
      totalSellers: sellers.length,
      whatsappConnected: whatsappInstances.filter(
        (w) => w.status === "CONNECTED"
      ).length,
      whatsappTotal: whatsappInstances.length,
      campaignsTotal,
      messagesTotal,
    },
    stages: stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      slug: stage.slug,
      order: stage.order,
      color: stage.color,
      leadCount: stage._count.leads,
    })),
    recentLeads: recentLeads.map((lead) => ({
      id: lead.id,
      name: lead.name,
      companyName: lead.companyName,
      phone: lead.phone,
      source: lead.source,
      temperature: lead.temperature,
      aiActive: lead.aiActive,
      stageName: lead.stage.name,
      stageColor: lead.stage.color,
      sellerName: lead.assignedTo?.name ?? null,
      hasCnpj: Boolean(lead.cnpjData),
      cnpj: lead.cnpjData?.cnpj ?? null,
    })),
    simulatorLeads: simulatorLeads.map((l) => ({
      id: l.id,
      name: l.name,
      companyName: l.companyName,
      stageName: l.stage.name,
      aiActive: l.aiActive,
      temperature: l.temperature,
    })),
    aiConfig,
  };
}

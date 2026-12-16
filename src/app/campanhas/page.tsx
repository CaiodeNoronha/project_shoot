import { prisma } from "@/lib/prisma";
import { CampaignsWorkspace } from "@/components/campaigns/campaigns-workspace";

export const dynamic = "force-dynamic";

export default async function CampanhasPage() {
  const [campaigns, templates, instances, leadCountsBySource] =
    await Promise.all([
      prisma.campaign.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          whatsappInstance: { select: { id: true, name: true, status: true } },
          campaignLeads: { select: { status: true } },
        },
      }),
      prisma.hsmTemplate.findMany({
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, bodyText: true },
      }),
      prisma.whatsappInstance.findMany({
        select: { id: true, name: true, status: true },
      }),
      prisma.lead.groupBy({
        by: ["source"],
        _count: { id: true },
      }),
    ]);

  const formattedCampaigns = campaigns.map((c) => {
    const stats = {
      total: c.campaignLeads.length,
      pending: 0,
      sent: 0,
      delivered: 0,
      read: 0,
      replied: 0,
      failed: 0,
    };
    for (const cl of c.campaignLeads) {
      if (cl.status === "PENDING" || cl.status === "QUEUED") stats.pending++;
      else if (cl.status === "SENT") stats.sent++;
      else if (cl.status === "DELIVERED") stats.delivered++;
      else if (cl.status === "READ") stats.read++;
      else if (cl.status === "REPLIED") stats.replied++;
      else if (cl.status === "FAILED") stats.failed++;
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
      stats,
    };
  });

  return (
    <CampaignsWorkspace
      initialCampaigns={formattedCampaigns}
      templates={templates}
      instances={instances}
      leadCountsBySource={leadCountsBySource.map((g) => ({
        source: g.source,
        count: g._count.id,
      }))}
    />
  );
}

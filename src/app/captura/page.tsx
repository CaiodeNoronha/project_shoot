import { prisma } from "@/lib/prisma";
import { getActiveBusinessProfile } from "@/services/icpIntelligence.service";
import { CaptureWorkspace } from "@/components/capture/capture-workspace";

export const dynamic = "force-dynamic";

export default async function CapturaPage() {
  const [
    totalLeads,
    enrichedCnpjCount,
    baseCapturadaStage,
    businessProfile,
  ] = await Promise.all([
    prisma.lead.count(),
    prisma.cnpjData.count(),
    prisma.pipelineStage.findUnique({
      where: { slug: "base-capturada" },
      include: {
        _count: {
          select: { leads: true },
        },
      },
    }),
    getActiveBusinessProfile(),
  ]);

  return (
    <CaptureWorkspace
      initialStats={{
        totalLeads,
        baseCapturadaCount: baseCapturadaStage?._count.leads ?? 0,
        enrichedCnpjCount,
      }}
      initialBusinessProfile={businessProfile}
    />
  );
}

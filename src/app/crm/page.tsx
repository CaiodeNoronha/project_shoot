import { prisma } from "@/lib/prisma";
import { CrmWorkspace } from "@/components/crm/crm-workspace";

export const dynamic = "force-dynamic";

export default async function CrmPage() {
  const [stages, sellers] = await Promise.all([
    prisma.pipelineStage.findMany({
      orderBy: { order: "asc" },
      include: {
        leads: {
          orderBy: { updatedAt: "desc" },
          include: {
            assignedTo: { select: { id: true, name: true, email: true } },
            cnpjData: true,
            messages: {
              orderBy: { timestamp: "asc" },
            },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true },
    }),
  ]);

  const serializedStages = stages.map((stage) => ({
    id: stage.id,
    name: stage.name,
    slug: stage.slug,
    order: stage.order,
    color: stage.color,
    leads: stage.leads.map((lead) => ({
      id: lead.id,
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      companyName: lead.companyName,
      source: lead.source,
      temperature: lead.temperature,
      aiActive: lead.aiActive,
      aiSummary: lead.aiSummary,
      notes: lead.notes,
      stageId: lead.stageId,
      assignedToId: lead.assignedToId,
      assignedTo: lead.assignedTo,
      cnpjData: lead.cnpjData
        ? {
            cnpj: lead.cnpjData.cnpj,
            razaoSocial: lead.cnpjData.razaoSocial,
            nomeFantasia: lead.cnpjData.nomeFantasia,
            cnaePrincipal: lead.cnpjData.cnaePrincipal,
            porte: lead.cnpjData.porte,
            capitalSocial: lead.cnpjData.capitalSocial?.toNumber() ?? null,
            situacaoCadastral: lead.cnpjData.situacaoCadastral,
            enderecoCompleto: lead.cnpjData.enderecoCompleto,
            qsa: lead.cnpjData.qsa,
          }
        : null,
      messages: lead.messages.map((m) => ({
        id: m.id,
        direction: m.direction,
        senderType: m.senderType,
        content: m.content,
        status: m.status,
        timestamp: m.timestamp.toISOString(),
      })),
    })),
  }));

  return <CrmWorkspace initialStages={serializedStages} sellers={sellers} />;
}

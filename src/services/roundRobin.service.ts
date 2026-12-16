import { prisma } from "@/lib/prisma";

export interface AssignedSellerResult {
  id: string;
  name: string;
  email: string;
}

/**
 * Seleciona e atribui o próximo vendedor ativo disponível na roleta de atendimento
 * (priorizando quem nunca recebeu lead ou quem recebeu há mais tempo).
 */
export async function assignNextAvailableSeller(
  leadId: string
): Promise<AssignedSellerResult | null> {
  const candidates = await prisma.user.findMany({
    where: {
      role: "SELLER",
      isActive: true,
      isAvailableInRoundRobin: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      lastAssignedAt: true,
    },
  });

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (!a.lastAssignedAt && !b.lastAssignedAt) return 0;
    if (!a.lastAssignedAt) return -1;
    if (!b.lastAssignedAt) return 1;
    return a.lastAssignedAt.getTime() - b.lastAssignedAt.getTime();
  });

  const chosen = candidates[0];
  const now = new Date();

  await prisma.$transaction([
    prisma.lead.update({
      where: { id: leadId },
      data: { assignedToId: chosen.id },
    }),
    prisma.user.update({
      where: { id: chosen.id },
      data: { lastAssignedAt: now },
    }),
  ]);

  return {
    id: chosen.id,
    name: chosen.name,
    email: chosen.email,
  };
}

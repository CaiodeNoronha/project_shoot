import { prisma } from "@/lib/prisma";
import { ConnectionsWorkspace } from "@/components/connections/connections-workspace";

export const dynamic = "force-dynamic";

export default async function ConexoesPage() {
  const [instance, templates, users] = await Promise.all([
    prisma.whatsappInstance.findFirst({
      orderBy: { createdAt: "asc" },
    }),
    prisma.hsmTemplate.findMany({
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.findMany({
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        isAvailableInRoundRobin: true,
        _count: {
          select: { assignedLeads: true },
        },
      },
    }),
  ]);

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  return (
    <ConnectionsWorkspace
      initialInstance={
        instance
          ? {
              ...instance,
              lastWebhookAt: instance.lastWebhookAt
                ? instance.lastWebhookAt.toISOString()
                : null,
            }
          : null
      }
      initialTemplates={templates}
      initialUsers={users}
      appUrl={appUrl}
    />
  );
}

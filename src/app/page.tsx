import {
  Bot,
  CheckCircle2,
  Flame,
  KanbanSquare,
  MessageSquareReply,
  Users,
} from "lucide-react";
import { getFoundationOverview } from "@/services/health.service";
import {
  LEAD_SOURCE_LABELS,
  LEAD_TEMPERATURE_LABELS,
  type LeadSource,
  type LeadTemperature,
} from "@/types/domain";
import { formatCnpj, formatPhoneBR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LeadReplySimulator } from "@/components/dashboard/lead-reply-simulator";

export const dynamic = "force-dynamic";

function getTemperatureBadgeVariant(temp: string) {
  if (temp === "HOT") return "hot";
  if (temp === "WARM") return "warning";
  return "secondary";
}

export default async function DashboardPage() {
  const overview = await getFoundationOverview();

  return (
    <div className="space-y-6">
      {/* KPI Cards Reais */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total de Leads
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{overview.totals.leads}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {overview.totals.enrichedCnpj} enriquecidos com CNPJ &amp; QSA
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Taxa de Resposta
            </CardTitle>
            <MessageSquareReply className="h-4 w-4 text-sky-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {overview.totals.responseRate}%
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {overview.totals.messagesTotal} mensagens trocadas no Inbox
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Leads Quentes (HOT)
            </CardTitle>
            <Flame className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{overview.totals.hotLeads}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Roleta ativa: {overview.totals.sellersAvailable}/
              {overview.totals.totalSellers} vendedores disponíveis
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Fechamentos (Ganhos)
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{overview.totals.wonLeads}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Agente IA:{" "}
              {overview.aiConfig?.assistantName ?? "Clara SDR"} (
              {overview.aiConfig?.isActive ? "Ativo" : "Pausado"})
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Simulador Interativo de Resposta & Transbordo da IA */}
      <LeadReplySimulator leads={overview.simulatorLeads} />

      {/* Funil PipelineStage */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KanbanSquare className="h-4 w-4 text-primary" />
            Funil Comercial em Tempo Real (PipelineStage)
          </CardTitle>
          <CardDescription>
            Acompanhamento de volume em cada etapa da jornada de prospecção ao
            fechamento.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
            {overview.stages.map((stage) => (
              <div
                key={stage.id}
                className="flex flex-col justify-between rounded-lg border bg-background/60 p-3"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: stage.color }}
                  />
                  <span className="truncate text-xs font-semibold">
                    {stage.name}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="text-xl font-bold">{stage.leadCount}</span>
                  <span className="text-[11px] text-muted-foreground">
                    leads
                  </span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Tabela de Leads Recentes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bot className="h-4 w-4 text-primary" />
            Movimentações Recentes na Base de Leads
          </CardTitle>
          <CardDescription>
            Leads atualizados via Captura, Campanhas Ativas, Agente SDR e CRM.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-muted-foreground">
                  <th className="pb-3 pr-4 font-medium">Lead / Empresa</th>
                  <th className="pb-3 pr-4 font-medium">WhatsApp</th>
                  <th className="pb-3 pr-4 font-medium">Origem</th>
                  <th className="pb-3 pr-4 font-medium">Temperatura</th>
                  <th className="pb-3 pr-4 font-medium">Etapa</th>
                  <th className="pb-3 pr-4 font-medium">CNPJ</th>
                  <th className="pb-3 font-medium">IA / Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {overview.recentLeads.map((lead) => {
                  const sourceLabel =
                    LEAD_SOURCE_LABELS[lead.source as LeadSource] ?? lead.source;
                  const tempLabel =
                    LEAD_TEMPERATURE_LABELS[
                      lead.temperature as LeadTemperature
                    ] ?? lead.temperature;

                  return (
                    <tr key={lead.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-4">
                        <div className="font-medium">{lead.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {lead.companyName ?? "Sem empresa vinculada"}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs">
                        {formatPhoneBR(lead.phone)}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant="outline">{sourceLabel}</Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          variant={getTemperatureBadgeVariant(lead.temperature)}
                        >
                          {tempLabel}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: lead.stageColor }}
                          />
                          {lead.stageName}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                        {lead.cnpj ? formatCnpj(lead.cnpj) : "Pendente"}
                      </td>
                      <td className="py-3 text-xs">
                        {lead.aiActive ? (
                          <Badge variant="info">IA SDR Ativa</Badge>
                        ) : (
                          <span className="font-medium text-foreground">
                            {lead.sellerName ?? "Atendimento Humano"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

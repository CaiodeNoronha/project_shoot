"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  Loader2,
  Megaphone,
  Pause,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type { DispatchSummary } from "@/services/campaignDispatcher";
import { LEAD_SOURCE_LABELS, type LeadSource } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export interface CampaignRowDto {
  id: string;
  name: string;
  description: string | null;
  status: string;
  hsmTemplateName: string;
  smartAiOpening: boolean;
  minDelaySeconds: number;
  maxDelaySeconds: number;
  dailyLimit: number;
  businessHoursStart: string;
  businessHoursEnd: string;
  businessDaysOnly: boolean;
  whatsappInstance: { id: string; name: string; status: string } | null;
  stats: {
    total: number;
    pending: number;
    sent: number;
    delivered: number;
    read: number;
    replied: number;
    failed: number;
  };
}

interface CampaignsWorkspaceProps {
  initialCampaigns: CampaignRowDto[];
  templates: Array<{ id: string; name: string; bodyText: string }>;
  instances: Array<{ id: string; name: string; status: string }>;
  leadCountsBySource: Array<{ source: string; count: number }>;
}

export function CampaignsWorkspace({
  initialCampaigns,
  templates,
  instances,
  leadCountsBySource,
}: CampaignsWorkspaceProps) {
  const router = useRouter();
  const [campaigns, setCampaigns] =
    React.useState<CampaignRowDto[]>(initialCampaigns);

  const [name, setName] = React.useState("");
  const [leadSource, setLeadSource] = React.useState("ALL");
  const [onlyBaseCapturada, setOnlyBaseCapturada] = React.useState(true);
  const [hsmTemplateName, setHsmTemplateName] = React.useState(
    templates[0]?.name ?? "abordagem_b2b_decisor_v1"
  );
  const [whatsappInstanceId, setWhatsappInstanceId] = React.useState(
    instances[0]?.id ?? ""
  );
  const [smartAiOpening, setSmartAiOpening] = React.useState(true);
  const [minDelaySeconds, setMinDelaySeconds] = React.useState("45");
  const [maxDelaySeconds, setMaxDelaySeconds] = React.useState("120");
  const [dailyLimit, setDailyLimit] = React.useState("150");
  const [businessHoursStart, setBusinessHoursStart] = React.useState("08:00");
  const [businessHoursEnd, setBusinessHoursEnd] = React.useState("18:00");
  const [businessDaysOnly, setBusinessDaysOnly] = React.useState(true);
  const [dispatchNow, setDispatchNow] = React.useState(true);

  const [creating, setCreating] = React.useState(false);
  const [busyCampaignId, setBusyCampaignId] = React.useState<string | null>(
    null
  );
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [lastDispatch, setLastDispatch] =
    React.useState<DispatchSummary | null>(null);

  async function refreshCampaigns() {
    const res = await fetch("/api/campaigns");
    if (res.ok) {
      const data = await res.json();
      setCampaigns(data.campaigns ?? []);
    }
    router.refresh();
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    setLastDispatch(null);

    try {
      const response = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          leadSource,
          onlyBaseCapturada,
          hsmTemplateName,
          whatsappInstanceId: whatsappInstanceId || null,
          smartAiOpening,
          minDelaySeconds: Number(minDelaySeconds),
          maxDelaySeconds: Number(maxDelaySeconds),
          dailyLimit: Number(dailyLimit),
          businessHoursStart,
          businessHoursEnd,
          businessDaysOnly,
          dispatchNow,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao criar campanha.");
      }

      setName("");
      if (data.dispatchSummary) {
        setLastDispatch(data.dispatchSummary as DispatchSummary);
      }
      setFeedback(
        `Campanha criada com ${data.enrolledLeadsCount} leads inscritos.`
      );
      await refreshCampaigns();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Erro ao criar campanha."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleCampaignAction(
    campaignId: string,
    action: "DISPATCH_BATCH" | "PAUSE" | "RESUME"
  ) {
    setBusyCampaignId(campaignId);
    setFeedback(null);
    try {
      const response = await fetch(`/api/campaigns/${campaignId}/dispatch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          batchSize: 15,
          ignoreBusinessHoursForTest: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Erro na ação.");

      if (data.summary) {
        setLastDispatch(data.summary as DispatchSummary);
      }
      await refreshCampaigns();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Erro ao executar disparo."
      );
    } finally {
      setBusyCampaignId(null);
    }
  }

  const selectedTemplate = templates.find((t) => t.name === hsmTemplateName);

  return (
    <div className="space-y-6">
      {/* Criador de Campanha */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Megaphone className="h-4 w-4 text-primary" />
            Nova Campanha Ativa &amp; Motor Anti-Spam
          </CardTitle>
          <CardDescription>
            Selecione a origem dos leads, template HSM oficial e regras de
            cadência humana antes de iniciar os disparos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleCreateCampaign}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div className="space-y-1.5">
              <Label htmlFor="camp-name">Nome da Campanha</Label>
              <Input
                id="camp-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Outbound Clínicas & SaaS SP"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-source">Origem dos Leads</Label>
              <Select
                id="camp-source"
                value={leadSource}
                onChange={(e) => setLeadSource(e.target.value)}
              >
                <option value="ALL">Todas as origens</option>
                {Object.entries(LEAD_SOURCE_LABELS).map(([key, label]) => {
                  const found = leadCountsBySource.find(
                    (c) => c.source === key
                  );
                  return (
                    <option key={key} value={key}>
                      {label} ({found?.count ?? 0} leads)
                    </option>
                  );
                })}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-instance">Instância WhatsApp</Label>
              <Select
                id="camp-instance"
                value={whatsappInstanceId}
                onChange={(e) => setWhatsappInstanceId(e.target.value)}
              >
                {instances.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.status})
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5 lg:col-span-2">
              <Label htmlFor="camp-template">Template HSM Oficial</Label>
              <Select
                id="camp-template"
                value={hsmTemplateName}
                onChange={(e) => setHsmTemplateName(e.target.value)}
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.name}>
                    {tpl.name}
                  </option>
                ))}
              </Select>
              {selectedTemplate ? (
                <p className="rounded-md border bg-muted/40 p-2 text-[11px] text-muted-foreground">
                  {selectedTemplate.bodyText}
                </p>
              ) : null}
            </div>

            <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
              <label className="flex cursor-pointer items-start gap-2 text-xs">
                <Checkbox
                  checked={smartAiOpening}
                  onChange={(e) => setSmartAiOpening(e.target.checked)}
                />
                <span>
                  <span className="flex items-center gap-1 font-semibold">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Personalização Inteligente com IA
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Adapta a abertura ao CNAE e segmento da empresa.
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <Checkbox
                  checked={onlyBaseCapturada}
                  onChange={(e) => setOnlyBaseCapturada(e.target.checked)}
                />
                <span>Apenas leads na etapa &quot;Base Capturada&quot;</span>
              </label>
            </div>

            {/* Cadência Anti-Spam */}
            <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:col-span-2 lg:col-span-3 lg:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="cad-min">Intervalo Mín (seg)</Label>
                <Input
                  id="cad-min"
                  type="number"
                  min={5}
                  value={minDelaySeconds}
                  onChange={(e) => setMinDelaySeconds(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cad-max">Intervalo Máx (seg)</Label>
                <Input
                  id="cad-max"
                  type="number"
                  min={10}
                  value={maxDelaySeconds}
                  onChange={(e) => setMaxDelaySeconds(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cad-limit">Limite Diário</Label>
                <Input
                  id="cad-limit"
                  type="number"
                  min={1}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cad-start">Início Comercial</Label>
                <Input
                  id="cad-start"
                  type="time"
                  value={businessHoursStart}
                  onChange={(e) => setBusinessHoursStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cad-end">Fim Comercial</Label>
                <Input
                  id="cad-end"
                  type="time"
                  value={businessHoursEnd}
                  onChange={(e) => setBusinessHoursEnd(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox
                    checked={businessDaysOnly}
                    onChange={(e) => setBusinessDaysOnly(e.target.checked)}
                  />
                  <span>Somente dias úteis</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                  <Checkbox
                    checked={dispatchNow}
                    onChange={(e) => setDispatchNow(e.target.checked)}
                  />
                  <span>Disparar lote inicial automaticamente ao criar</span>
                </label>
              </div>

              <Button type="submit" disabled={creating}>
                {creating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Criando e Disparando...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Criar Campanha
                  </>
                )}
              </Button>
            </div>
          </form>

          {feedback ? (
            <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {feedback}
            </div>
          ) : null}

          {lastDispatch ? (
            <div className="mt-3 rounded-lg border bg-muted/30 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <ShieldAlert className="h-4 w-4 text-primary" />
                <span>Resumo do Disparo ({lastDispatch.campaignName}):</span>
                <Badge variant="success">
                  {lastDispatch.sentCount} enviados
                </Badge>
                {lastDispatch.simulatedCount > 0 ? (
                  <Badge variant="info">
                    {lastDispatch.simulatedCount} via modo simulação Meta
                  </Badge>
                ) : null}
                <Badge variant="outline">
                  Cadência {lastDispatch.cadenceWindowApplied}
                </Badge>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Lista de Campanhas */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Campanhas Cadastradas ({campaigns.length})
          </CardTitle>
          <CardDescription>
            Disparos movem leads automaticamente para &quot;Prospecção
            Iniciada&quot; e gravam o histórico no Inbox.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {campaigns.map((camp) => (
            <div
              key={camp.id}
              className="flex flex-col justify-between gap-4 rounded-xl border p-4 lg:flex-row lg:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{camp.name}</span>
                  <Badge
                    variant={
                      camp.status === "COMPLETED"
                        ? "success"
                        : camp.status === "RUNNING"
                          ? "info"
                          : camp.status === "PAUSED"
                            ? "warning"
                            : "secondary"
                    }
                  >
                    {camp.status}
                  </Badge>
                  {camp.smartAiOpening ? (
                    <Badge variant="outline" className="gap-1">
                      <Sparkles className="h-3 w-3 text-primary" />
                      IA na Abertura
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    Template:{" "}
                    <code className="font-mono text-foreground">
                      {camp.hsmTemplateName}
                    </code>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    Cadência {camp.minDelaySeconds}-{camp.maxDelaySeconds}s •
                    Limite {camp.dailyLimit}/dia ({camp.businessHoursStart}–
                    {camp.businessHoursEnd})
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                  <Badge variant="secondary">Total: {camp.stats.total}</Badge>
                  <Badge variant="outline">
                    Pendentes: {camp.stats.pending}
                  </Badge>
                  <Badge variant="info">Enviados: {camp.stats.sent}</Badge>
                  <Badge variant="success">
                    Respondidos: {camp.stats.replied}
                  </Badge>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {camp.stats.pending > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyCampaignId === camp.id}
                    onClick={() =>
                      handleCampaignAction(camp.id, "DISPATCH_BATCH")
                    }
                  >
                    {busyCampaignId === camp.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Disparar Lote Agora
                  </Button>
                ) : null}

                {camp.status === "RUNNING" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyCampaignId === camp.id}
                    onClick={() => handleCampaignAction(camp.id, "PAUSE")}
                  >
                    <Pause className="h-4 w-4" />
                    Pausar
                  </Button>
                ) : camp.status === "PAUSED" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyCampaignId === camp.id}
                    onClick={() => handleCampaignAction(camp.id, "RESUME")}
                  >
                    <Play className="h-4 w-4" />
                    Retomar
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

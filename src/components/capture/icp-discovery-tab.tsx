"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Loader2,
  MapPin,
  Phone,
  PlusCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
} from "lucide-react";
import { formatCnpj } from "@/lib/utils";
import type { DispatchSummary } from "@/services/campaignDispatcher";
import type {
  BusinessProfileDto,
  DiscoveredPhoneStatus,
  IcpDiscoveredCompany,
  IcpDiscoveryResponse,
} from "@/services/icpIntelligence.service";
import type { ImportLeadsSummary } from "@/services/leadCapture.service";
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

interface IcpDiscoveryTabProps {
  initialProfile: BusinessProfileDto | null;
  onImportComplete: (summary: ImportLeadsSummary) => void;
}

function getPhoneStatusBadge(status: DiscoveredPhoneStatus, label: string) {
  if (status === "WHATSAPP_VALIDATED") {
    return <Badge variant="success">{label}</Badge>;
  }
  if (status === "MOBILE_FORMAT_VALIDATED") {
    return <Badge variant="info">{label}</Badge>;
  }
  if (status === "ENRICHED_VIA_MAPS") {
    return <Badge variant="info">{label}</Badge>;
  }
  return <Badge variant="warning">{label}</Badge>;
}

function getScoreColorClass(score: number) {
  if (score >= 85) {
    return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (score >= 70) {
    return "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400";
  }
  return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400";
}

export function IcpDiscoveryTab({
  initialProfile,
  onImportComplete,
}: IcpDiscoveryTabProps) {
  const [profile, setProfile] = React.useState<BusinessProfileDto | null>(
    initialProfile
  );
  const [porte, setPorte] = React.useState<
    "ALL" | "MEI" | "ME" | "EPP" | "DEMAIS"
  >("ALL");
  const [moment, setMoment] = React.useState<
    "ALL" | "RECENT_90D" | "CONSOLIDATED_1Y"
  >("ALL");
  const [antiCompetitor, setAntiCompetitor] = React.useState(true);
  const [antiDuplicate, setAntiDuplicate] = React.useState(true);
  const [city, setCity] = React.useState("");
  const [uf, setUf] = React.useState("");
  const [region, setRegion] = React.useState("Brasil todo");

  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [launching, setLaunching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [discovery, setDiscovery] =
    React.useState<IcpDiscoveryResponse | null>(null);
  const [selectedCnpjs, setSelectedCnpjs] = React.useState<Set<string>>(
    new Set()
  );
  const [campaignName, setCampaignName] = React.useState("");
  const [launchFeedback, setLaunchFeedback] = React.useState<{
    campaignName: string | null;
    dispatchSummary: DispatchSummary | null;
  } | null>(null);

  async function handleDiscover(e?: React.FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    setLaunchFeedback(null);

    try {
      const response = await fetch("/api/icp/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          porte,
          moment,
          antiCompetitor,
          antiDuplicate,
          city,
          uf,
          region: region || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.error || "Não foi possível descobrir empresas compatíveis."
        );
      }

      const payload = data as IcpDiscoveryResponse;
      setProfile(payload.profile);
      setDiscovery(payload);

      // Fixo pode ser salvo como contato empresarial, mas não será usado em campanhas WhatsApp.
      setSelectedCnpjs(
        new Set(
          payload.companies
            .filter((c) => Boolean(c.rawPhone))
            .map((c) => c.id ?? c.cnpj)
        )
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao buscar empresas ICP."
      );
    } finally {
      setLoading(false);
    }
  }

  const selectedCompanies: IcpDiscoveredCompany[] = React.useMemo(() => {
    if (!discovery) return [];
    return discovery.companies.filter((c) =>
      selectedCnpjs.has(c.id ?? c.cnpj)
    );
  }, [discovery, selectedCnpjs]);
  const campaignCompanies = selectedCompanies.filter((company) =>
    Boolean(company.normalizedWhatsapp)
  );

  async function handleImportOnly() {
    if (selectedCompanies.length === 0) return;
    setImporting(true);
    setError(null);

    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: selectedCompanies.map((c) => ({
            name: c.managingPartnerFullName || c.nomeFantasia,
            phone: c.normalizedWhatsapp ?? c.rawPhone,
            email: c.email,
            companyName: c.nomeFantasia || c.razaoSocial,
            source: "CNPJ_FILTER",
            notes: `Score ICP: ${c.fitScore}/100 | Contato: ${c.managingPartnerFullName} | ${c.fitJustification} | Descoberta: ${c.discoverySource}${c.registrySource ? ` | Cadastro: ${c.registrySource}` : ""}${c.website ? ` | Site: ${c.website}` : ""}`,
            cnpjData: c.cnpj ? {
              cnpj: c.cnpj,
              razaoSocial: c.razaoSocial || "Não informado",
              nomeFantasia: c.nomeFantasia,
              cnaePrincipal: c.cnaePrincipal || "Não informado",
              dataAbertura: c.dataAbertura,
              porte: c.porte,
              capitalSocial: c.capitalSocial,
              situacaoCadastral: c.situacaoCadastral,
              enderecoCompleto: c.enderecoCompleto,
              qsa: c.qsa,
            } : undefined,
          })),
        }),
      });
      const summary = await response.json();
      if (!response.ok) {
        throw new Error(summary.error || "Erro ao importar leads ICP.");
      }
      onImportComplete(summary as ImportLeadsSummary);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao salvar leads na base."
      );
    } finally {
      setImporting(false);
    }
  }

  async function handleLaunchCampaign() {
    if (campaignCompanies.length === 0) return;
    setLaunching(true);
    setError(null);
    setLaunchFeedback(null);

    try {
      const response = await fetch("/api/icp/launch-campaign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignName: campaignName.trim() || undefined,
          companies: campaignCompanies,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.error || "Erro ao disparar campanha para selecionados."
        );
      }

      if (data.importSummary) {
        onImportComplete(data.importSummary as ImportLeadsSummary);
      }
      setLaunchFeedback({
        campaignName: data.campaignName ?? null,
        dispatchSummary: data.dispatchSummary ?? null,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao disparar campanha ICP."
      );
    } finally {
      setLaunching(false);
    }
  }

  if (!profile) {
    return (
      <Card className="border-primary/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-5 w-5 text-primary" />
            Buscar Empresas Compatíveis com Meu CNPJ
          </CardTitle>
          <CardDescription>
            Configure primeiro o CNPJ da sua empresa para que a IA identifique
            os CNAEs compradores ideais, ative a trava anti-concorrente e gere
            o gatilho de abordagem.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/agente-ia">
            <Button type="button">
              <Sparkles className="h-4 w-4" />
              Configurar Meu CNPJ em Agente de IA
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="border-primary/30">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Target className="h-5 w-5 text-primary" />
                Buscar Empresas Compatíveis com Meu CNPJ
              </CardTitle>
              <CardDescription className="mt-1">
                ICP ativo para{" "}
                <span className="font-semibold text-foreground">
                  {profile.nomeFantasia || profile.razaoSocial}
                </span>{" "}
                (CNAE próprio bloqueado:{" "}
                <code className="font-mono text-primary">
                  {profile.cnaeCodigo}
                </code>
                ).
              </CardDescription>
              <p className="mt-2 max-w-3xl text-xs text-muted-foreground">
                Busca estabelecimentos de nichos compatíveis com refrigeração.
                Por padrão, busca em todo o Brasil via Google Places ou
                OpenStreetMap; o CNAE oficial, CNPJ e QSA são exibidos somente
                quando disponíveis nas fontes públicas.
              </p>
            </div>

            <Link
              href="/agente-ia"
              className="text-xs font-medium text-primary hover:underline"
            >
              Alterar Meu CNPJ / ICP
            </Link>
          </div>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleDiscover} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="icp-city">Cidade</Label>
                <Input
                  id="icp-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Opcional; Brasil todo por padrão"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="icp-uf">UF</Label>
                <Input
                  id="icp-uf"
                  maxLength={2}
                  value={uf}
                  onChange={(e) => {
                    setUf(e.target.value.toUpperCase());
                    if (e.target.value) setRegion("Brasil todo");
                  }}
                  placeholder="SP"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="icp-region">Região</Label>
                <Select
                  id="icp-region"
                  value={region}
                  onChange={(e) => {
                    const selectedRegion = e.target.value;
                    setRegion(selectedRegion);
                    if (selectedRegion === "Brasil todo") {
                      setUf("");
                      setCity("");
                    } else if (selectedRegion) {
                      setUf("");
                    }
                  }}
                >
                  <option value="Brasil todo">Brasil todo</option>
                  {["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"].map(
                    (item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    )
                  )}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="icp-porte">Porte da Empresa</Label>
                <Select
                  id="icp-porte"
                  value={porte}
                  onChange={(e) =>
                    setPorte(
                      e.target.value as "ALL" | "MEI" | "ME" | "EPP" | "DEMAIS"
                    )
                  }
                >
                  <option value="ALL">Todos os portes</option>
                  <option value="MEI">MEI</option>
                  <option value="ME">ME (Microempresa)</option>
                  <option value="EPP">EPP (Pequeno Porte)</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="icp-moment">Momento de Abertura</Label>
                <Select
                  id="icp-moment"
                  value={moment}
                  onChange={(e) =>
                    setMoment(
                      e.target.value as
                        | "ALL"
                        | "RECENT_90D"
                        | "CONSOLIDATED_1Y"
                    )
                  }
                >
                  <option value="ALL">Todas</option>
                  <option value="RECENT_90D">
                    Recém-abertas (últimos 90 dias)
                  </option>
                  <option value="CONSOLIDATED_1Y">Consolidadas (+1 ano)</option>
                </Select>
              </div>

              <div className="flex flex-col justify-center space-y-2 rounded-lg border bg-muted/20 p-3 sm:col-span-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <Checkbox
                    checked={antiCompetitor}
                    onChange={(e) => setAntiCompetitor(e.target.checked)}
                  />
                  <span>
                    Ignorar também o CNAE próprio (2823-2/00 é sempre bloqueado)
                  </span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <Checkbox
                    checked={antiDuplicate}
                    onChange={(e) => setAntiDuplicate(e.target.checked)}
                  />
                  <span>
                    Anti-Duplicidade (ignorar CNPJs e telefones já no banco)
                  </span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {profile.icpTargetCnaes.map((c) => (
                  <Badge
                    key={c.codigo}
                    variant="outline"
                    className="font-mono text-[10px]"
                  >
                    Alvo: {c.codigo}
                  </Badge>
                ))}
              </div>

              <Button type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Buscando estabelecimentos no Brasil...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Buscar empresas automaticamente
                  </>
                )}
              </Button>
            </div>
          </form>

          {error ? (
            <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {error}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {launchFeedback ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>
                Campanha &quot;{launchFeedback.campaignName}&quot; criada e
                disparada!
              </span>
              {launchFeedback.dispatchSummary ? (
                <Badge variant="success">
                  {launchFeedback.dispatchSummary.sentCount} mensagens nominais
                  enviadas
                </Badge>
              ) : null}
            </div>
            <Link
              href="/campanhas"
              className="font-semibold text-primary hover:underline"
            >
              Ver em Campanhas Ativas →
            </Link>
          </div>
        </div>
      ) : null}

      {discovery ? (
        <Card>
          <CardHeader className="space-y-3 border-b bg-muted/20">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">
                    Empresas Compatíveis ({discovery.companies.length})
                  </CardTitle>
                  {discovery.stats.filteredCompetitorsCount > 0 ? (
                    <Badge variant="outline" className="gap-1">
                      <ShieldCheck className="h-3 w-3 text-emerald-500" />
                      {discovery.stats.filteredCompetitorsCount} concorrente(s)
                      bloqueado(s)
                    </Badge>
                  ) : null}
                  {discovery.stats.filteredDuplicatesCount > 0 ? (
                    <Badge variant="warning">
                      {discovery.stats.filteredDuplicatesCount} duplicado(s)
                      filtrado(s)
                    </Badge>
                  ) : null}
                </div>
                <CardDescription className="mt-1">
                  Quando disponível, o Sócio-Administrador (QSA) é priorizado
                  como contato principal; sem QSA, usamos o nome do
                  estabelecimento.
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  placeholder="Nome opcional da campanha..."
                  className="h-8 w-52 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={importing || selectedCompanies.length === 0}
                  onClick={handleImportOnly}
                >
                  {importing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <PlusCircle className="h-4 w-4" />
                  )}
                  Salvar Base ({selectedCompanies.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={launching || campaignCompanies.length === 0}
                  onClick={handleLaunchCampaign}
                >
                  {launching ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Disparar Campanha para Selecionados (
                  {campaignCompanies.length})
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3 pt-4">
            {discovery.lookupErrors?.length ? (
              <ul className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                {discovery.lookupErrors.map((lookupError) => (
                  <li key={lookupError.cnpj}>
                    {formatCnpj(lookupError.cnpj)}: {lookupError.message}
                  </li>
                ))}
              </ul>
            ) : null}
            {discovery.notices?.length ? (
              <ul className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs">
                {discovery.notices.map((notice, index) => (
                  <li key={`${index}-${notice}`}>{notice}</li>
                ))}
              </ul>
            ) : null}
            {discovery.hasMore ? (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                A busca apresenta até 40 estabelecimentos por vez. Os resultados
                nacionais são amostrais, não uma listagem exaustiva.
              </p>
            ) : null}
            {discovery.companies.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhuma empresa compatível encontrada com os filtros atuais.
                Tente outra região; as fontes abertas não representam um
                cadastro empresarial exaustivo.
              </p>
            ) : (
              discovery.companies.map((company) => {
                const companyId = company.id || company.cnpj || company.nomeFantasia;
                const isSelected = selectedCnpjs.has(companyId);
                const hasWhatsapp = Boolean(company.normalizedWhatsapp);

                return (
                  <div
                    key={companyId}
                    className={`rounded-xl border p-4 transition-colors ${
                      isSelected ? "border-primary/40 bg-primary/5" : "bg-card"
                    }`}
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex items-start gap-3">
                        <Checkbox
                          className="mt-1"
                          checked={isSelected}
                          disabled={!company.rawPhone}
                          onChange={(e) => {
                            const next = new Set(selectedCnpjs);
                            if (e.target.checked) next.add(companyId);
                            else next.delete(companyId);
                            setSelectedCnpjs(next);
                          }}
                        />

                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Building2 className="h-4 w-4 text-primary" />
                            <span className="text-sm font-bold">
                              {company.nomeFantasia}
                            </span>
                            {company.razaoSocial &&
                            company.razaoSocial !== company.nomeFantasia ? (
                              <span className="text-xs text-muted-foreground">
                                {company.razaoSocial}
                              </span>
                            ) : null}
                            <span className="font-mono text-xs text-muted-foreground">
                              {company.cnpj
                                ? formatCnpj(company.cnpj)
                                : "CNPJ não disponível"}
                            </span>
                            {company.porte !== "Não informado" ? (
                              <Badge variant="secondary">{company.porte}</Badge>
                            ) : null}
                            <Badge variant="outline">
                              {company.momentLabel}
                            </Badge>
                          </div>

                          <p className="text-xs text-muted-foreground">
                            {company.cnaePrincipal || "CNAE não confirmado"} •{" "}
                            {[company.cidade, company.uf].filter(Boolean).join("/")} •{" "}
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {company.enderecoCompleto}
                            </span>
                          </p>
                          {company.email || company.website ? (
                            <p className="flex flex-wrap gap-x-3 text-xs">
                              {company.email ? (
                                <span className="text-muted-foreground">
                                  E-mail: {company.email}
                                </span>
                              ) : null}
                              {company.website ? (
                                <a
                                  href={company.website}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-primary hover:underline"
                                >
                                  Site
                                </a>
                              ) : null}
                            </p>
                          ) : null}

                          <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs">
                            {company.qsa.length > 0 ? (
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <UserCheck className="h-3.5 w-3.5 text-primary" />
                                Sócio-Admin (QSA):{" "}
                                {company.managingPartnerFullName} →{" "}
                                <Badge variant="info" className="ml-1">
                                  Contato: {company.partnerFirstName}
                                </Badge>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                QSA não disponível na fonte consultada
                              </span>
                            )}

                            <span className="inline-flex items-center gap-1.5 font-mono">
                              <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                              {company.rawPhone}
                              {getPhoneStatusBadge(
                                company.phoneStatus,
                                company.phoneStatusLabel
                              )}
                            </span>
                            <Badge variant="outline">
                              Descoberta:{" "}
                              {company.discoverySource ?? "não informada"}
                            </Badge>
                            {company.registrySource ? (
                              <Badge variant="secondary">
                                Cadastro: {company.registrySource}
                              </Badge>
                            ) : null}
                          </div>
                          {company.fieldSources ? (
                            <p className="text-[10px] text-muted-foreground">
                              Nome: {company.fieldSources.company} · Endereço:{" "}
                              {company.fieldSources.address} · Telefone:{" "}
                              {company.fieldSources.phone}
                              {company.cnpj ? (
                                <>
                                  {" "}· CNPJ:{" "}
                                  {company.fieldSources.cnpj ??
                                    company.registrySource ??
                                    company.discoverySource}
                                </>
                              ) : null}
                              {company.qsa.length > 0 ? (
                                <>
                                  {" "}· QSA:{" "}
                                  {company.fieldSources.qsa ??
                                    company.registrySource}
                                </>
                              ) : null}
                              {company.cnaePrincipal ? (
                                <>
                                  {" "}· CNAE:{" "}
                                  {company.fieldSources.cnae ??
                                    company.registrySource ??
                                    "não confirmado"}
                                </>
                              ) : null}
                              {company.email ? (
                                <>
                                  {" "}· E-mail:{" "}
                                  {company.fieldSources.email ??
                                    company.discoverySource}
                                </>
                              ) : null}
                              {company.website ? (
                                <>
                                  {" "}· Site:{" "}
                                  {company.fieldSources.website ??
                                    company.discoverySource}
                                </>
                              ) : null}
                            </p>
                          ) : null}

                          <div className="rounded-lg border bg-background/70 p-2.5 text-[11px]">
                            <p className="font-medium text-foreground">
                              Justificativa ICP:{" "}
                              <span className="font-normal text-muted-foreground">
                                {company.fitJustification}
                              </span>
                            </p>
                            {hasWhatsapp ? (
                              <p className="mt-1 text-primary">
                                Prévia da abordagem nominal: &quot;
                                {company.personalizedOpener}&quot;
                              </p>
                            ) : (
                              <p className="mt-1 text-amber-600 dark:text-amber-400">
                                {company.rawPhone
                                  ? "Contato usa telefone empresarial cadastrado, não validado como WhatsApp; o lead pode ser salvo, mas não será incluído no disparo automático."
                                  : "A consulta pública não retornou telefone; o lead não poderá ser salvo até haver um número de contato."}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Score de Aderência */}
                      <div
                        className={`flex shrink-0 flex-col items-center justify-center rounded-xl border px-4 py-2.5 text-center ${getScoreColorClass(
                          company.fitScore
                        )}`}
                      >
                        <span className="text-[10px] font-semibold uppercase tracking-wider">
                          Score ICP
                        </span>
                        <span className="text-2xl font-extrabold leading-none">
                          {company.fitScore}
                        </span>
                        <span className="mt-0.5 text-[10px]">/ 100</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

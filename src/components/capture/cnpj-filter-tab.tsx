"use client";

import * as React from "react";
import { Building, Filter, Loader2, PlusCircle } from "lucide-react";
import { formatCnpj, formatCurrencyBRL } from "@/lib/utils";
import type { BusinessProfileDto } from "@/services/icpIntelligence.service";
import type {
  CnpjFilterCandidate,
  ImportLeadsSummary,
} from "@/services/leadCapture.service";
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

interface CnpjFilterTabProps {
  initialProfile: BusinessProfileDto | null;
  onImportComplete: (summary: ImportLeadsSummary) => void;
}

const BRAZIL_UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
];
const BRAZIL_REGIONS = ["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"];

export function CnpjFilterTab({
  onImportComplete,
}: CnpjFilterTabProps) {
  const [cnae, setCnae] = React.useState("");
  const [openingPeriod, setOpeningPeriod] = React.useState<
    "all" | "7d" | "15d" | "30d" | "custom"
  >("all");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [uf, setUf] = React.useState("");
  const [city, setCity] = React.useState("");
  const [region, setRegion] = React.useState("Brasil todo");
  const [porte, setPorte] = React.useState<"ALL" | "MEI" | "ME" | "EPP" | "DEMAIS">(
    "ALL"
  );

  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [notices, setNotices] = React.useState<string[]>([]);
  const [lookupErrors, setLookupErrors] = React.useState<
    Array<{ cnpj: string; message: string }>
  >([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [results, setResults] = React.useState<CnpjFilterCandidate[]>([]);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const importableResults = results.filter((item) => Boolean(item.phone));

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    setNotices([]);
    setLookupErrors([]);
    setHasMore(false);

    try {
      const response = await fetch("/api/capture/cnpj/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cnae,
          openingPeriod,
          startDate: openingPeriod === "custom" ? startDate : undefined,
          endDate: openingPeriod === "custom" ? endDate : undefined,
          uf,
          city,
          region: region || undefined,
          porte,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Falha ao pesquisar CNPJs.");
      }

      const list = (data.results ?? []) as CnpjFilterCandidate[];
      setResults(list);
      setNotice(data.notice || null);
      setNotices(data.notices ?? []);
      setLookupErrors(data.errors ?? []);
      setHasMore(Boolean(data.hasMore));
      setSelected(
        new Set(list.filter((item) => item.phone).map((item) => item.id))
      );
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Erro ao executar filtro CNPJ."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleImportSelected() {
    const items = results.filter((r) => selected.has(r.id) && r.phone);
    if (items.length === 0) return;

    setImporting(true);
    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: items.map((item) => ({
            name:
              item.socioPrincipal ||
              item.nomeFantasia ||
              item.razaoSocial ||
              "Contato empresarial",
            phone: item.phone,
            email: item.email,
            companyName: item.nomeFantasia || item.razaoSocial,
            source: "CNPJ_FILTER",
            notes: `Descoberta: ${item.discoverySource}${item.registrySource ? ` | Cadastro: ${item.registrySource}` : ""}${item.website ? ` | Site: ${item.website}` : ""}`,
            cnpjData: item.cnpj
              ? {
                  cnpj: item.cnpj,
                  razaoSocial: item.razaoSocial || "Não informado",
                  nomeFantasia: item.nomeFantasia,
                  cnaePrincipal: item.cnaePrincipal || "Não informado",
                  dataAbertura: item.dataAbertura || null,
                  porte: item.porte || null,
                  capitalSocial: item.capitalSocial,
                  situacaoCadastral: item.situacaoCadastral,
                  enderecoCompleto: item.enderecoCompleto,
                  qsa: item.qsa,
                }
              : undefined,
          })),
        }),
      });

      const summary = await response.json();
      if (!response.ok) {
        throw new Error(summary.error || "Erro ao importar CNPJs.");
      }

      onImportComplete(summary as ImportLeadsSummary);
    } finally {
      setImporting(false);
    }
  }

  const allSelected =
    importableResults.length > 0 &&
    importableResults.every((item) => selected.has(item.id));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Filter className="h-4 w-4 text-primary" />
            Busca automática de estabelecimentos por nicho
          </CardTitle>
          <CardDescription>
            Descubra estabelecimentos por nichos compatíveis com refrigeração.
            Por padrão, a busca cobre o Brasil; cidade, estado e região são
            filtros opcionais. CNPJ e QSA só aparecem quando a fonte pública os
            disponibiliza.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
              <Label htmlFor="filter-cnae">CNAE (Código ou Descrição)</Label>
              <Input
                id="filter-cnae"
                value={cnae}
                onChange={(e) => setCnae(e.target.value)}
                placeholder="Opcional: CNAE ou descrição"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="filter-period">Data de Abertura</Label>
              <Select
                id="filter-period"
                value={openingPeriod}
                onChange={(e) =>
                  setOpeningPeriod(
                    e.target.value as
                      | "all"
                      | "7d"
                      | "15d"
                      | "30d"
                      | "custom"
                  )
                }
              >
                <option value="all">Qualquer data</option>
                <option value="7d">Últimos 7 dias</option>
                <option value="15d">Últimos 15 dias</option>
                <option value="30d">Últimos 30 dias</option>
                <option value="custom">Período específico</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="filter-porte">Porte da Empresa</Label>
              <Select
                id="filter-porte"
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
                <option value="EPP">EPP (Empresa de Pequeno Porte)</option>
                <option value="DEMAIS">DEMAIS (Médio / Grande)</option>
              </Select>
            </div>

            {openingPeriod === "custom" ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="filter-start">Abertura De</Label>
                  <Input
                    id="filter-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="filter-end">Abertura Até</Label>
                  <Input
                    id="filter-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="filter-region">Região</Label>
              <Select
                id="filter-region"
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
                <option value="Brasil todo">Brasil todo / todas as regiões</option>
                {BRAZIL_REGIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="filter-uf">Estado (UF)</Label>
              <Select
                id="filter-uf"
                value={uf}
                onChange={(e) => {
                  setUf(e.target.value);
                  if (e.target.value) setRegion("Brasil todo");
                }}
              >
                <option value="">Todos os estados</option>
                {BRAZIL_UFS.map((state) => (
                  <option key={state} value={state}>
                    {state}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="filter-city">Município</Label>
              <Input
                id="filter-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Opcional: cidade"
              />
            </div>

            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Buscando estabelecimentos...
                  </>
                ) : (
                  <>
                    <Building className="h-4 w-4" />
                    Buscar Empresas
                  </>
                )}
              </Button>
            </div>
          </form>

          {notice ? (
            <p className="mt-3 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              {notice}
            </p>
          ) : null}
          {notices.length > 0 ? (
            <ul className="mt-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs">
              {notices.map((item, index) => (
                <li key={`${index}-${item}`}>{item}</li>
              ))}
            </ul>
          ) : null}
          {lookupErrors.length > 0 ? (
            <ul className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              {lookupErrors.map((error) => (
                <li key={error.cnpj}>
                  {formatCnpj(error.cnpj)}: {error.message}
                </li>
              ))}
            </ul>
          ) : null}
          {hasMore ? (
            <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              A busca apresenta até 40 estabelecimentos por vez. Resultados de
              Google Places/Overpass são amostrais, não uma listagem nacional
              exaustiva.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {results.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Empresas Encontradas ({results.length})
              </CardTitle>
              <CardDescription>
                Selecione estabelecimentos com telefone para salvar na base.
                O CNPJ e o QSA aparecem apenas quando disponíveis nas fontes
                cadastrais abertas.
              </CardDescription>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={importing || selected.size === 0}
              onClick={handleImportSelected}
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PlusCircle className="h-4 w-4" />
              )}
              Importar Selecionados ({selected.size})
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="pb-2 pr-3">
                      <Checkbox
                        checked={allSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelected(
                              new Set(importableResults.map((r) => r.id))
                            );
                          } else {
                            setSelected(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="pb-2 pr-4">Empresa / CNPJ</th>
                    <th className="pb-2 pr-4">Contato / QSA</th>
                    <th className="pb-2 pr-4">Porte / Capital</th>
                    <th className="pb-2 pr-4">Abertura</th>
                    <th className="pb-2 pr-4">Localização</th>
                    <th className="pb-2">Telefone</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {results.map((item) => (
                    <tr key={item.id} className="hover:bg-muted/30">
                      <td className="py-2.5 pr-3">
                        <Checkbox
                          checked={selected.has(item.id)}
                          disabled={!item.phone}
                          onChange={(e) => {
                            const next = new Set(selected);
                            if (e.target.checked) next.add(item.id);
                            else next.delete(item.id);
                            setSelected(next);
                          }}
                        />
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium">{item.nomeFantasia}</div>
                        {item.razaoSocial ? (
                          <div className="max-w-[200px] truncate text-[10px] text-muted-foreground">
                            {item.razaoSocial}
                          </div>
                        ) : null}
                        <div className="max-w-[200px] truncate text-[10px] text-muted-foreground">
                          {item.cnaePrincipal ||
                            `${item.category} (CNAE não confirmado)`}
                        </div>
                        {item.cnpj ? (
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {formatCnpj(item.cnpj)}
                          </div>
                        ) : (
                          <div className="text-[10px] text-muted-foreground">
                            CNPJ não disponível
                          </div>
                        )}
                        <div className="mt-1 flex flex-wrap gap-1">
                          <Badge variant="outline">{item.discoverySource}</Badge>
                          {item.registrySource ? (
                            <Badge variant="secondary">
                              {item.registrySource}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="mt-1 max-w-[240px] text-[9px] text-muted-foreground">
                          Nome: {item.fieldSources.company} · Endereço:{" "}
                          {item.fieldSources.address} · Telefone:{" "}
                          {item.fieldSources.phone}
                          {item.cnpj ? (
                            <>
                              {" "}· CNPJ:{" "}
                              {item.fieldSources.cnpj ??
                                item.registrySource ??
                                item.discoverySource}
                            </>
                          ) : null}
                          {item.qsa.length > 0 ? (
                            <>
                              {" "}· QSA:{" "}
                              {item.fieldSources.qsa ?? item.registrySource}
                            </>
                          ) : null}
                          {item.cnaePrincipal ? (
                            <>
                              {" "}· CNAE:{" "}
                              {item.fieldSources.cnae ??
                                item.registrySource ??
                                "não confirmado"}
                            </>
                          ) : (
                            <> · CNAE não confirmado</>
                          )}
                          {item.email ? (
                            <>
                              {" "}· E-mail: {item.fieldSources.email ?? item.discoverySource}
                            </>
                          ) : null}
                          {item.website ? (
                            <>
                              {" "}· Site: {item.fieldSources.website ?? item.discoverySource}
                            </>
                          ) : null}
                        </div>
                        {item.email ? (
                          <div className="max-w-[200px] truncate text-[10px] text-muted-foreground">
                            {item.email}
                          </div>
                        ) : null}
                        {item.website ? (
                          <a
                            href={item.website}
                            target="_blank"
                            rel="noreferrer"
                            className="block max-w-[200px] truncate text-[10px] text-primary hover:underline"
                          >
                            {item.website}
                          </a>
                        ) : null}
                      </td>
                      <td className="max-w-[240px] py-2.5 pr-4">
                        <div>
                          {item.socioPrincipal ||
                            "Contato/QSA não disponível"}
                        </div>
                        {item.qsa.length > 0 ? (
                          <ul className="mt-1 space-y-0.5 text-[10px] text-muted-foreground">
                            {item.qsa.slice(0, 5).map((partner, index) => (
                              <li key={`${partner.nome}-${index}`}>
                                {partner.nome} — {partner.qualificacao}
                              </li>
                            ))}
                            {item.qsa.length > 5 ? (
                              <li>+ {item.qsa.length - 5} sócio(s)</li>
                            ) : null}
                          </ul>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="secondary">{item.porte}</Badge>{" "}
                        <span className="ml-1 text-muted-foreground">
                          {formatCurrencyBRL(item.capitalSocial)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono">
                        {item.dataAbertura}
                      </td>
                      <td className="max-w-[200px] truncate py-2.5 pr-4 text-muted-foreground">
                        {item.enderecoCompleto}
                        {item.cidade || item.uf ? (
                          <div className="mt-0.5">
                            {[item.cidade, item.uf].filter(Boolean).join("/")}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 font-mono">
                        {item.phone || "Não informado"}
                        {!item.phone ? (
                          <div className="text-[10px] text-muted-foreground">
                            Sem telefone para importar
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

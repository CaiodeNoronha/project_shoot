"use client";

import * as React from "react";
import { Building, Filter, Loader2, PlusCircle } from "lucide-react";
import { formatCnpj, formatCurrencyBRL } from "@/lib/utils";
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
import { Textarea } from "@/components/ui/textarea";

interface CnpjFilterTabProps {
  onImportComplete: (summary: ImportLeadsSummary) => void;
}

const BRAZIL_UFS = [
  "SP", "RJ", "MG", "PR", "SC", "RS", "DF", "GO", "BA", "PE", "CE", "ES", "MT", "MS", "PA", "AM",
];

export function CnpjFilterTab({ onImportComplete }: CnpjFilterTabProps) {
  const [cnpjsText, setCnpjsText] = React.useState("");
  const [cnae, setCnae] = React.useState(
    "1096-1/00 - Fabricação de alimentos e pratos prontos"
  );
  const [openingPeriod, setOpeningPeriod] = React.useState<
    "all" | "7d" | "15d" | "30d" | "custom"
  >("all");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [uf, setUf] = React.useState("");
  const [city, setCity] = React.useState("");
  const [porte, setPorte] = React.useState<"ALL" | "MEI" | "ME" | "EPP" | "DEMAIS">(
    "ALL"
  );

  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [invalidEntries, setInvalidEntries] = React.useState<string[]>([]);
  const [lookupErrors, setLookupErrors] = React.useState<
    Array<{ cnpj: string; message: string }>
  >([]);
  const [truncatedCount, setTruncatedCount] = React.useState(0);
  const [results, setResults] = React.useState<CnpjFilterCandidate[]>([]);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    setInvalidEntries([]);
    setLookupErrors([]);
    setTruncatedCount(0);

    try {
      const response = await fetch("/api/capture/cnpj/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cnpjsText,
          cnae,
          openingPeriod,
          startDate: openingPeriod === "custom" ? startDate : undefined,
          endDate: openingPeriod === "custom" ? endDate : undefined,
          uf,
          city,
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
      setInvalidEntries(data.invalidEntries ?? []);
      setLookupErrors(data.errors ?? []);
      setTruncatedCount(data.truncatedCount ?? 0);
      setSelected(new Set(list.map((item) => item.cnpj)));
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Erro ao executar filtro CNPJ."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleImportSelected() {
    const items = results.filter((r) => selected.has(r.cnpj));
    if (items.length === 0) return;

    setImporting(true);
    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: items.map((item) => ({
            name: item.socioPrincipal || item.nomeFantasia,
            phone: item.phone,
            email: item.email,
            companyName: item.nomeFantasia || item.razaoSocial,
            source: "CNPJ_FILTER",
            cnpjData: {
              cnpj: item.cnpj,
              razaoSocial: item.razaoSocial,
              nomeFantasia: item.nomeFantasia,
              cnaePrincipal: item.cnaePrincipal,
              dataAbertura: item.dataAbertura,
              porte: item.porte,
              capitalSocial: item.capitalSocial,
              situacaoCadastral: item.situacaoCadastral,
              enderecoCompleto: item.enderecoCompleto,
              qsa: item.qsa,
            },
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

  const allSelected = results.length > 0 && selected.size === results.length;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Filter className="h-4 w-4 text-primary" />
            Consulta pública de CNPJs com filtros
          </CardTitle>
          <CardDescription>
            Informe até 20 CNPJs para consultar dados reais na BrasilAPI ou
            MinhaReceita. As APIs públicas consultam CNPJs conhecidos; elas não
            fazem busca global de empresas por CNAE.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label htmlFor="filter-cnpjs">Lista de CNPJs</Label>
              <Textarea
                id="filter-cnpjs"
                rows={4}
                value={cnpjsText}
                onChange={(e) => setCnpjsText(e.target.value)}
                placeholder={"00.000.000/0001-91\n33.000.167/0001-01"}
                className="font-mono text-xs"
                required
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
              <Label htmlFor="filter-cnae">CNAE (Código ou Descrição)</Label>
              <Input
                id="filter-cnae"
                value={cnae}
                onChange={(e) => setCnae(e.target.value)}
                placeholder="Ex: 1096-1/00 ou supermercados"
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
              <Label htmlFor="filter-uf">Estado (UF)</Label>
              <Select
                id="filter-uf"
                value={uf}
                onChange={(e) => setUf(e.target.value)}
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
                placeholder="Opcional: São Paulo, Campinas..."
              />
            </div>

            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Consultando CNPJs...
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
          {invalidEntries.length > 0 ? (
            <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              CNPJs ignorados por formato ou dígitos inválidos:{" "}
              {invalidEntries.join(", ")}
            </p>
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
          {truncatedCount > 0 ? (
            <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              Foram consultados até 20 CNPJs; {truncatedCount} CNPJ(s) válido(s)
              excedente(s) não foram processados.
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
                Selecione os leads para salvar em &quot;Base Capturada&quot; com
                enriquecimento de CNPJ.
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
                            setSelected(new Set(results.map((r) => r.cnpj)));
                          } else {
                            setSelected(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="pb-2 pr-4">Empresa / CNPJ</th>
                    <th className="pb-2 pr-4">Sócio Principal</th>
                    <th className="pb-2 pr-4">Porte / Capital</th>
                    <th className="pb-2 pr-4">Abertura</th>
                    <th className="pb-2 pr-4">Localização</th>
                    <th className="pb-2">Telefone</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {results.map((item) => (
                    <tr key={item.cnpj} className="hover:bg-muted/30">
                      <td className="py-2.5 pr-3">
                        <Checkbox
                          checked={selected.has(item.cnpj)}
                          onChange={(e) => {
                            const next = new Set(selected);
                            if (e.target.checked) next.add(item.cnpj);
                            else next.delete(item.cnpj);
                            setSelected(next);
                          }}
                        />
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium">{item.nomeFantasia}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {formatCnpj(item.cnpj)}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4">{item.socioPrincipal}</td>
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
                      </td>
                      <td className="py-2.5 font-mono">{item.phone}</td>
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

"use client";

import * as React from "react";
import {
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  MapPin,
  Phone,
  PlusCircle,
  Search,
  Users,
} from "lucide-react";
import {
  applyCnpjMask,
  normalizeBrazilianContactPhone,
  sanitizeAndValidateMobile,
} from "@/lib/leadSanitizer";
import { formatCnpj, formatCurrencyBRL } from "@/lib/utils";
import type { EnrichedCnpjResult } from "@/services/brasilApi.service";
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
import { Textarea } from "@/components/ui/textarea";

interface CnpjGeneratorTabProps {
  onImportComplete: (summary: ImportLeadsSummary) => void;
}

export function CnpjGeneratorTab({ onImportComplete }: CnpjGeneratorTabProps) {
  const [mode, setMode] = React.useState<"single" | "batch">("single");

  // Single lookup state
  const [cnpjInput, setCnpjInput] = React.useState("");
  const [loadingSingle, setLoadingSingle] = React.useState(false);
  const [savingSingle, setSavingSingle] = React.useState(false);
  const [singleError, setSingleError] = React.useState<string | null>(null);
  const [singleResult, setSingleResult] =
    React.useState<EnrichedCnpjResult | null>(null);
  const [editablePhone, setEditablePhone] = React.useState("");
  const [editableContactName, setEditableContactName] = React.useState("");

  // Batch lookup state
  const [batchText, setBatchText] = React.useState("");
  const [autoSaveBatch, setAutoSaveBatch] = React.useState(true);
  const [loadingBatch, setLoadingBatch] = React.useState(false);
  const [batchError, setBatchError] = React.useState<string | null>(null);
  const [batchResults, setBatchResults] = React.useState<EnrichedCnpjResult[]>(
    []
  );
  const [batchLookupErrors, setBatchLookupErrors] = React.useState<
    Array<{ cnpj: string; message: string }>
  >([]);
  const [selectedBatchCnpjs, setSelectedBatchCnpjs] = React.useState<
    Set<string>
  >(new Set());
  const [savingSelectedBatch, setSavingSelectedBatch] = React.useState(false);

  async function handleSingleLookup(e: React.FormEvent) {
    e.preventDefault();
    setSingleError(null);
    setSingleResult(null);
    setLoadingSingle(true);

    try {
      const response = await fetch("/api/capture/cnpj/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cnpj: cnpjInput }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Não foi possível consultar o CNPJ.");
      }

      const result = data.result as EnrichedCnpjResult;
      setSingleResult(result);
      setEditableContactName(result.primaryContactName);
      setEditablePhone(
        result.mobileValidation.formatted || result.rawPhones[0] || ""
      );
    } catch (err) {
      setSingleError(
        err instanceof Error ? err.message : "Erro ao consultar BrasilAPI."
      );
    } finally {
      setLoadingSingle(false);
    }
  }

  async function handleSaveSingleLead() {
    if (!singleResult) return;
    setSavingSingle(true);
    setSingleError(null);

    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: [
            {
              name: editableContactName.trim() || singleResult.primaryContactName,
              phone: editablePhone,
              email: singleResult.email,
              companyName:
                singleResult.nomeFantasia || singleResult.razaoSocial,
              source: "MANUAL_CNPJ",
              cnpjData: {
                cnpj: singleResult.cnpj,
                razaoSocial: singleResult.razaoSocial,
                nomeFantasia: singleResult.nomeFantasia,
                cnaePrincipal: singleResult.cnaePrincipal,
                cnaesSecundarios: singleResult.cnaesSecundarios,
                dataAbertura: singleResult.dataAbertura,
                porte: singleResult.porte,
                capitalSocial: singleResult.capitalSocial,
                situacaoCadastral: singleResult.situacaoCadastral,
                enderecoCompleto: singleResult.enderecoCompleto,
                qsa: singleResult.qsa,
              },
            },
          ],
        }),
      });

      const summary = await response.json();
      if (!response.ok) {
        throw new Error(summary.error || "Falha ao salvar lead.");
      }

      onImportComplete(summary as ImportLeadsSummary);
    } catch (err) {
      setSingleError(
        err instanceof Error ? err.message : "Erro ao salvar cadastro."
      );
    } finally {
      setSavingSingle(false);
    }
  }

  async function handleBatchProcess(e: React.FormEvent) {
    e.preventDefault();
    setBatchError(null);
    setBatchResults([]);
    setBatchLookupErrors([]);
    setLoadingBatch(true);

    try {
      const response = await fetch("/api/capture/cnpj/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cnpjsText: batchText,
          autoSave: autoSaveBatch,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao processar lista de CNPJs.");
      }

      const results = (data.results ?? []) as EnrichedCnpjResult[];
      setBatchResults(results);
      setBatchLookupErrors(data.errors ?? []);
      setSelectedBatchCnpjs(
        new Set(
          results
            .filter((r) =>
              normalizeBrazilianContactPhone(
                r.mobileValidation.normalized ?? r.rawPhones[0]
              ).valid
            )
            .map((r) => r.cnpj)
        )
      );

      if (data.importSummary) {
        onImportComplete(data.importSummary as ImportLeadsSummary);
      }
    } catch (err) {
      setBatchError(
        err instanceof Error ? err.message : "Erro ao consultar lote na BrasilAPI."
      );
    } finally {
      setLoadingBatch(false);
    }
  }

  async function handleSaveSelectedBatch() {
    const selected = batchResults.filter((r) =>
      selectedBatchCnpjs.has(r.cnpj)
    );
    if (selected.length === 0) return;

    setSavingSelectedBatch(true);
    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: selected.map((item) => ({
            name: item.primaryContactName,
            phone: item.mobileValidation.normalized ?? item.rawPhones[0] ?? "",
            email: item.email,
            companyName: item.nomeFantasia || item.razaoSocial,
            source: "MANUAL_CNPJ",
            cnpjData: {
              cnpj: item.cnpj,
              razaoSocial: item.razaoSocial,
              nomeFantasia: item.nomeFantasia,
              cnaePrincipal: item.cnaePrincipal,
              cnaesSecundarios: item.cnaesSecundarios,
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
        throw new Error(summary.error || "Falha ao importar lote.");
      }
      onImportComplete(summary as ImportLeadsSummary);
    } catch (err) {
      setBatchError(
        err instanceof Error ? err.message : "Erro ao importar selecionados."
      );
    } finally {
      setSavingSelectedBatch(false);
    }
  }

  const livePhoneCheck = sanitizeAndValidateMobile(editablePhone);
  const liveContactPhone = normalizeBrazilianContactPhone(editablePhone);

  return (
    <div className="space-y-4">
      {/* Sub-seletor Individual vs Lote */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={mode === "single" ? "default" : "outline"}
          size="sm"
          onClick={() => setMode("single")}
        >
          <Search className="h-4 w-4" />
          Consulta Individual (1 Clique)
        </Button>
        <Button
          type="button"
          variant={mode === "batch" ? "default" : "outline"}
          size="sm"
          onClick={() => setMode("batch")}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Importação em Lote (Lista de CNPJs)
        </Button>
      </div>

      {mode === "single" ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Gerador Automático por CNPJ (BrasilAPI)
              </CardTitle>
              <CardDescription>
                Consulte em tempo real dados cadastrais, QSA (sócios), CNAE e
                contatos direto da Receita Federal via BrasilAPI.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleSingleLookup}
                className="flex flex-col gap-3 sm:flex-row sm:items-end"
              >
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="single-cnpj">CNPJ da Empresa</Label>
                  <Input
                    id="single-cnpj"
                    placeholder="00.000.000/0000-00"
                    value={cnpjInput}
                    onChange={(e) =>
                      setCnpjInput(applyCnpjMask(e.target.value))
                    }
                    className="font-mono"
                    maxLength={18}
                    required
                  />
                </div>
                <Button type="submit" disabled={loadingSingle}>
                  {loadingSingle ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Consultando BrasilAPI...
                    </>
                  ) : (
                    <>
                      <Search className="h-4 w-4" />
                      Consultar CNPJ
                    </>
                  )}
                </Button>
              </form>

              {singleError ? (
                <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                  {singleError}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {singleResult ? (
            <Card className="border-primary/30">
              <CardHeader className="border-b bg-muted/30">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="h-5 w-5 text-primary" />
                      <CardTitle className="text-lg">
                        {singleResult.nomeFantasia || singleResult.razaoSocial}
                      </CardTitle>
                      <Badge
                        variant={
                          singleResult.situacaoCadastral === "ATIVA"
                            ? "success"
                            : "warning"
                        }
                      >
                        {singleResult.situacaoCadastral || "STATUS N/I"}
                      </Badge>
                      {singleResult.porte ? (
                        <Badge variant="secondary">{singleResult.porte}</Badge>
                      ) : null}
                    </div>
                    <CardDescription className="mt-1">
                      {singleResult.razaoSocial} •{" "}
                      <span className="font-mono">
                        {formatCnpj(singleResult.cnpj)}
                      </span>{" "}
                      • Consulta ao vivo: {singleResult.provider}
                    </CardDescription>
                  </div>

                  <Button
                    type="button"
                    onClick={handleSaveSingleLead}
                    disabled={savingSingle || !liveContactPhone.valid}
                  >
                    {savingSingle ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <PlusCircle className="h-4 w-4" />
                        Salvar Lead na Base (1 Clique)
                      </>
                    )}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="grid gap-6 pt-5 lg:grid-cols-2">
                {/* Coluna Dados da Empresa */}
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-xs">
                    <div>
                      <span className="text-muted-foreground">
                        Capital Social
                      </span>
                      <p className="mt-0.5 font-semibold">
                        {formatCurrencyBRL(singleResult.capitalSocial)}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        Data de Abertura
                      </span>
                      <p className="mt-0.5 font-semibold">
                        {singleResult.dataAbertura || "Não informada"}
                      </p>
                    </div>
                    <div className="col-span-2">
                      <span className="text-muted-foreground">
                        CNAE Principal
                      </span>
                      <p className="mt-0.5 font-medium">
                        {singleResult.cnaePrincipal}
                      </p>
                    </div>
                    <div className="col-span-2 flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span>
                        {singleResult.enderecoCompleto || "Endereço não informado"}
                      </span>
                    </div>
                  </div>

                  {/* Sócios / QSA */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <Users className="h-3.5 w-3.5" />
                      Quadro de Sócios e Administradores (QSA)
                    </div>
                    {singleResult.qsa.length > 0 ? (
                      <div className="space-y-1.5">
                        {singleResult.qsa.map((partner, idx) => (
                          <div
                            key={`${partner.nome}-${idx}`}
                            className="flex items-center justify-between rounded-lg border bg-background px-3 py-2 text-xs"
                          >
                            <span className="font-medium">{partner.nome}</span>
                            <Badge variant="outline">
                              {partner.qualificacao}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Nenhum sócio retornado na consulta pública.
                      </p>
                    )}
                  </div>
                </div>

                {/* Coluna Contato & Higienização WhatsApp */}
                <div className="space-y-4">
                  <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        <Phone className="h-3.5 w-3.5" />
                        Dados de Contato para Prospecção
                      </span>
                      {livePhoneCheck.valid ? (
                        <Badge variant="success">Celular WhatsApp Válido</Badge>
                      ) : liveContactPhone.valid ? (
                        <Badge variant="warning">
                          Telefone empresarial (WhatsApp não validado)
                        </Badge>
                      ) : (
                        <Badge variant="destructive">
                          {liveContactPhone.reason || "Telefone necessário"}
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="lead-contact-name">
                        Nome do Decisor / Contato Principal
                      </Label>
                      <Input
                        id="lead-contact-name"
                        value={editableContactName}
                        onChange={(e) => setEditableContactName(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="lead-whatsapp-phone">
                        Telefone/WhatsApp cadastrado
                      </Label>
                      <Input
                        id="lead-whatsapp-phone"
                        value={editablePhone}
                        onChange={(e) => setEditablePhone(e.target.value)}
                        placeholder="(11) 99999-9999"
                        className="font-mono"
                      />
                      {singleResult.rawPhones.length > 0 ? (
                        <p className="text-[11px] text-muted-foreground">
                          Telefones brutos da Receita:{" "}
                          <span className="font-mono">
                            {singleResult.rawPhones.join(" | ")}
                          </span>
                          {!singleResult.mobileValidation.valid
                            ? " — sem celular direto, o telefone cadastrado da empresa será mantido; confirme se recebe WhatsApp antes de enviar campanhas."
                            : ""}
                        </p>
                      ) : null}
                    </div>

                    <div className="text-xs text-muted-foreground">
                      E-mail cadastrado:{" "}
                      <span className="font-medium text-foreground">
                        {singleResult.email || "Não informado"}
                      </span>
                    </div>
                  </div>

                  {singleResult.cnaesSecundarios.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        CNAEs Secundários ({singleResult.cnaesSecundarios.length})
                      </p>
                      <div className="max-h-28 space-y-1 overflow-y-auto rounded-lg border p-2.5 text-[11px] text-muted-foreground">
                        {singleResult.cnaesSecundarios.map((cnae) => (
                          <div key={cnae.codigo}>
                            <span className="font-mono font-semibold text-foreground">
                              {cnae.codigo}
                            </span>{" "}
                            — {cnae.descricao}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Processamento em Lote por Lista de CNPJs
              </CardTitle>
              <CardDescription>
                Cole até 20 CNPJs por lote (um por linha ou separados por
                vírgula). O sistema consulta BrasilAPI e, se necessário,
                MinhaReceita; higieniza telefones e
                impede duplicidades automaticamente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleBatchProcess} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="batch-cnpjs">Lista de CNPJs</Label>
                  <Textarea
                    id="batch-cnpjs"
                    rows={5}
                    placeholder={"00.000.000/0001-91\n33.000.167/0001-01"}
                    value={batchText}
                    onChange={(e) => setBatchText(e.target.value)}
                    className="font-mono text-xs"
                    required
                  />
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <Checkbox
                      checked={autoSaveBatch}
                      onChange={(e) => setAutoSaveBatch(e.target.checked)}
                    />
                    <span>
                      Salvar automaticamente leads com telefone empresarial cadastrado na
                      etapa &quot;Base Capturada&quot;
                    </span>
                  </label>

                  <Button type="submit" disabled={loadingBatch}>
                    {loadingBatch ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Consultando Lote...
                      </>
                    ) : (
                      <>
                        <FileSpreadsheet className="h-4 w-4" />
                        Consultar e Enriquecer Lote
                      </>
                    )}
                  </Button>
                </div>
              </form>

              {batchError ? (
                <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                  {batchError}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {batchResults.length > 0 ? (
            <Card>
              <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">
                    Empresas Enriquecidas ({batchResults.length})
                  </CardTitle>
                  <CardDescription>
                    O QSA prioriza sócios-administradores e decisores. Sem
                    celular direto, o telefone cadastrado da empresa é mantido
                    como contato, sem validação automática de WhatsApp.
                  </CardDescription>
                </div>

                {!autoSaveBatch ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      savingSelectedBatch || selectedBatchCnpjs.size === 0
                    }
                    onClick={handleSaveSelectedBatch}
                  >
                    {savingSelectedBatch ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Importar Selecionados ({selectedBatchCnpjs.size})
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        {!autoSaveBatch ? <th className="pb-2 pr-3">#</th> : null}
                        <th className="pb-2 pr-4">CNPJ / Razão Social</th>
                        <th className="pb-2 pr-4">Decisor / Contato (QSA)</th>
                        <th className="pb-2 pr-4">CNAE</th>
                        <th className="pb-2 pr-4">Telefone Receita</th>
                        <th className="pb-2">Validação WhatsApp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {batchResults.map((item) => (
                        <tr key={item.cnpj}>
                          {!autoSaveBatch ? (
                            <td className="py-2.5 pr-3">
                              <Checkbox
                                checked={selectedBatchCnpjs.has(item.cnpj)}
                                disabled={
                                  !normalizeBrazilianContactPhone(
                                    item.mobileValidation.normalized ??
                                      item.rawPhones[0]
                                  ).valid
                                }
                                onChange={(e) => {
                                  const next = new Set(selectedBatchCnpjs);
                                  if (e.target.checked) next.add(item.cnpj);
                                  else next.delete(item.cnpj);
                                  setSelectedBatchCnpjs(next);
                                }}
                              />
                            </td>
                          ) : null}
                          <td className="py-2.5 pr-4">
                            <div className="font-medium">
                              {item.nomeFantasia || item.razaoSocial}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {formatCnpj(item.cnpj)}
                            </div>
                          </td>
                          <td className="py-2.5 pr-4">
                            {item.primaryContactName}
                          </td>
                          <td className="max-w-[220px] truncate py-2.5 pr-4 text-muted-foreground">
                            {item.cnaePrincipal}
                          </td>
                          <td className="py-2.5 pr-4 font-mono">
                            {item.rawPhones[0] || "N/I"}
                          </td>
                          <td className="py-2.5">
                            {item.mobileValidation.valid ? (
                              <Badge variant="success" className="font-mono">
                                {item.mobileValidation.normalized}
                              </Badge>
                            ) : normalizeBrazilianContactPhone(
                                item.rawPhones[0]
                              ).valid ? (
                              <Badge variant="warning">
                                Telefone empresarial (não validado como WhatsApp)
                              </Badge>
                            ) : (
                              <Badge variant="destructive">
                                {item.rawPhones.length
                                  ? item.mobileValidation.reason
                                  : "Telefone não informado"}
                              </Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {batchLookupErrors.length > 0 ? (
                  <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                    <p className="font-semibold">
                      Falhas em consultas individuais:
                    </p>
                    <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                      {batchLookupErrors.map((err) => (
                        <li key={err.cnpj}>
                          <span className="font-mono">{err.cnpj}</span>:{" "}
                          {err.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}

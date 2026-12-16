"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Loader2,
  Save,
  Sparkles,
  Target,
} from "lucide-react";
import { applyCnpjMask } from "@/lib/leadSanitizer";
import { formatCnpj } from "@/lib/utils";
import type { BusinessProfileDto } from "@/services/icpIntelligence.service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface MyBusinessIcpCardProps {
  initialProfile: BusinessProfileDto | null;
}

export function MyBusinessIcpCard({ initialProfile }: MyBusinessIcpCardProps) {
  const [profile, setProfile] = React.useState<BusinessProfileDto | null>(
    initialProfile
  );
  const [cnpjInput, setCnpjInput] = React.useState(
    initialProfile ? formatCnpj(initialProfile.cnpj) : ""
  );
  const [triggerDraft, setTriggerDraft] = React.useState(
    initialProfile?.approachTrigger ?? ""
  );
  const [analyzing, setAnalyzing] = React.useState(false);
  const [savingTrigger, setSavingTrigger] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    setAnalyzing(true);
    setError(null);
    setFeedback(null);

    try {
      const response = await fetch("/api/icp/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cnpj: cnpjInput }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao analisar o CNPJ.");
      }

      const nextProfile = data.profile as BusinessProfileDto;
      setProfile(nextProfile);
      setTriggerDraft(nextProfile.approachTrigger);
      setFeedback(
        "Negócio analisado via BrasilAPI e inteligência de ICP salva com sucesso!"
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao analisar seu CNPJ."
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSaveTrigger() {
    if (!profile) return;
    setSavingTrigger(true);
    setError(null);
    setFeedback(null);

    try {
      const response = await fetch("/api/icp/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: profile.id,
          approachTrigger: triggerDraft,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao salvar gatilho.");
      }
      setProfile(data.profile as BusinessProfileDto);
      setFeedback("Gatilho de abordagem personalizado atualizado.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao atualizar gatilho."
      );
    } finally {
      setSavingTrigger(false);
    }
  }

  return (
    <Card className="border-primary/30">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">
              Meu CNPJ &amp; Inteligência de ICP
            </CardTitle>
          </div>
          {profile ? (
            <Link
              href="/captura"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              Buscar empresas compatíveis em Captura
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
        <CardDescription>
          Informe o CNPJ da sua própria empresa. Consultamos a BrasilAPI e
          geramos os CNAEs compradores ideais, palavras-chave e gatilho de
          abordagem sem concorrência direta.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <form
          onSubmit={handleAnalyze}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="my-business-cnpj">CNPJ da Minha Empresa</Label>
            <Input
              id="my-business-cnpj"
              value={cnpjInput}
              onChange={(e) => setCnpjInput(applyCnpjMask(e.target.value))}
              placeholder="00.000.000/0001-00"
              className="font-mono"
              maxLength={18}
              required
            />
          </div>

          <Button type="submit" disabled={analyzing}>
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analisando via BrasilAPI &amp; IA...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Analisar Meu Negócio
              </>
            )}
          </Button>
        </form>

        {error ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        {feedback ? (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {feedback}
          </div>
        ) : null}

        {profile ? (
          <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
            {/* Dados da Minha Empresa */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary" />
                  <span className="text-sm font-bold">
                    {profile.nomeFantasia || profile.razaoSocial}
                  </span>
                  {profile.porte ? (
                    <Badge variant="secondary">{profile.porte}</Badge>
                  ) : null}
                  {profile.cidade && profile.uf ? (
                    <Badge variant="outline">
                      {profile.cidade}/{profile.uf}
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {profile.razaoSocial} •{" "}
                  <span className="font-mono">{formatCnpj(profile.cnpj)}</span>
                </p>
                <p className="mt-1 text-xs font-medium text-foreground">
                  CNAE Principal (bloqueado na trava anti-concorrente):{" "}
                  <span className="text-primary">{profile.cnaePrincipal}</span>
                </p>
              </div>
            </div>

            {/* CNAEs Compradores Recomendados */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  CNAEs / Nichos Compradores Recomendados (
                  {profile.icpTargetCnaes.length})
                </p>
                <div className="space-y-2">
                  {profile.icpTargetCnaes.map((target) => (
                    <div
                      key={target.codigo}
                      className="rounded-lg border bg-card p-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2 font-semibold">
                        <Badge variant="info" className="font-mono text-[10px]">
                          {target.codigo}
                        </Badge>
                        <span>{target.descricao}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {target.motivo}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Palavras-chave Recomendadas
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.icpKeywords.map((kw) => (
                      <Badge key={kw} variant="secondary">
                        {kw}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="icp-trigger">
                      Gatilho de Abordagem Personalizado
                    </Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={savingTrigger}
                      onClick={handleSaveTrigger}
                    >
                      {savingTrigger ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Atualizar Gatilho
                    </Button>
                  </div>
                  <Textarea
                    id="icp-trigger"
                    rows={4}
                    value={triggerDraft}
                    onChange={(e) => setTriggerDraft(e.target.value)}
                    className="text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Variáveis dinâmicas:{" "}
                    <code className="font-mono">{"{{nome}}"}</code> (1º nome do
                    Sócio-Administrador) e{" "}
                    <code className="font-mono">{"{{empresa}}"}</code>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

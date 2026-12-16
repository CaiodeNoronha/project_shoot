"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Flame,
  Loader2,
  Play,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { AiQualificationOutcome } from "@/services/aiQualifierService";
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
import { Select } from "@/components/ui/select";

interface SimulatorLeadOption {
  id: string;
  name: string;
  companyName: string | null;
  stageName: string;
  aiActive: boolean;
  temperature: string;
}

interface LeadReplySimulatorProps {
  leads: SimulatorLeadOption[];
}

export function LeadReplySimulator({ leads }: LeadReplySimulatorProps) {
  const router = useRouter();
  const defaultLead =
    leads.find((l) => l.temperature !== "HOT") ?? leads[0] ?? null;

  const [leadId, setLeadId] = React.useState(defaultLead?.id ?? "");
  const [messageText, setMessageText] = React.useState(
    "Olá! Temos 6 vendedores no time e queremos agendar uma reunião com o sócio para ver uma demonstração."
  );
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<{
    leadName: string;
    companyName: string | null;
    inboundText: string;
    outcome: AiQualificationOutcome;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSimulate(e: React.FormEvent) {
    e.preventDefault();
    if (!leadId) return;
    setRunning(true);
    setError(null);

    try {
      const response = await fetch("/api/dashboard/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          messageText,
          forceEnableAi: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Falha na simulação.");
      }
      setResult(data);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao simular resposta."
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <Card className="border-primary/30">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">
              Simular Resposta de Lead (Teste End-to-End da IA SDR)
            </CardTitle>
          </div>
          <Badge variant="info">Webhook + aiQualifierService + Roleta</Badge>
        </div>
        <CardDescription>
          Simule uma mensagem <code className="font-mono">INBOUND</code> vinda
          do WhatsApp para validar a qualificação da IA, classificação de
          temperatura, resumo executivo e transbordo automático.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          onSubmit={handleSimulate}
          className="grid gap-3 md:grid-cols-12 md:items-end"
        >
          <div className="space-y-1.5 md:col-span-4">
            <Label htmlFor="sim-lead">Selecionar Lead</Label>
            <Select
              id="sim-lead"
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
            >
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.name} ({lead.companyName ?? "Sem empresa"}) —{" "}
                  {lead.stageName}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5 md:col-span-6">
            <Label htmlFor="sim-msg">Mensagem Simulada do Lead</Label>
            <Input
              id="sim-msg"
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Digite a resposta do lead no WhatsApp..."
              required
            />
          </div>

          <div className="md:col-span-2">
            <Button
              type="submit"
              className="w-full"
              disabled={running || !leadId}
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processando...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Simular Resposta
                </>
              )}
            </Button>
          </div>
        </form>

        {error ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </p>
        ) : null}

        {result ? (
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {result.leadName}
                  {result.companyName ? ` (${result.companyName})` : ""}
                </span>
                <Badge
                  variant={
                    result.outcome.temperature === "HOT"
                      ? "hot"
                      : result.outcome.temperature === "WARM"
                        ? "warning"
                        : "secondary"
                  }
                >
                  Temperatura: {result.outcome.temperature}
                </Badge>
                <Badge variant="outline">
                  Etapa: {result.outcome.stageName}
                </Badge>
                {result.outcome.handoffTriggered ? (
                  <Badge variant="success" className="gap-1">
                    <Flame className="h-3 w-3" />
                    Transbordo Realizado
                  </Badge>
                ) : null}
              </div>

              <Link
                href="/crm"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                Abrir no CRM &amp; Inbox
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border bg-card p-3">
                <p className="flex items-center gap-1.5 font-semibold text-violet-600 dark:text-violet-400">
                  <Bot className="h-3.5 w-3.5" />
                  Resposta enviada pela IA ({result.outcome.mode})
                </p>
                <p className="mt-1.5 leading-relaxed text-foreground">
                  {result.outcome.replyText}
                </p>
              </div>

              <div className="rounded-lg border bg-card p-3">
                <p className="flex items-center gap-1.5 font-semibold text-orange-600 dark:text-orange-400">
                  <UserCheck className="h-3.5 w-3.5" />
                  Resumo Executivo &amp; Roleta
                </p>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">
                  {result.outcome.aiSummary}
                </p>
                {result.outcome.assignedSeller ? (
                  <p className="mt-2 font-semibold text-emerald-600 dark:text-emerald-400">
                    Vendedor atribuído pela roleta:{" "}
                    {result.outcome.assignedSeller.name}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

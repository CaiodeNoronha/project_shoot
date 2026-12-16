"use client";

import * as React from "react";
import {
  Bot,
  Flame,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { MyBusinessIcpCard } from "@/components/ai-agent/my-business-icp-card";
import type { BusinessProfileDto } from "@/services/icpIntelligence.service";

export interface AiAgentConfigDto {
  assistantName: string;
  isActive: boolean;
  toneOfVoice: string;
  companyContext: string;
  systemPrompt: string;
  qualificationQuestions: string[];
  handoffCriteria: string;
  modelName: string;
  temperature: number;
  maxContextMessages: number;
}

interface AiAgentWorkspaceProps {
  initialConfig: AiAgentConfigDto;
  initialBusinessProfile: BusinessProfileDto | null;
  hasOpenAiKey: boolean;
}

export function AiAgentWorkspace({
  initialConfig,
  initialBusinessProfile,
  hasOpenAiKey,
}: AiAgentWorkspaceProps) {
  const [assistantName, setAssistantName] = React.useState(
    initialConfig.assistantName
  );
  const [isActive, setIsActive] = React.useState(initialConfig.isActive);
  const [toneOfVoice, setToneOfVoice] = React.useState(
    initialConfig.toneOfVoice
  );
  const [companyContext, setCompanyContext] = React.useState(
    initialConfig.companyContext
  );
  const [systemPrompt, setSystemPrompt] = React.useState(
    initialConfig.systemPrompt
  );
  const [questions, setQuestions] = React.useState<string[]>(
    initialConfig.qualificationQuestions
  );
  const [newQuestion, setNewQuestion] = React.useState("");
  const [handoffCriteria, setHandoffCriteria] = React.useState(
    initialConfig.handoffCriteria
  );
  const [modelName, setModelName] = React.useState(initialConfig.modelName);
  const [temperature, setTemperature] = React.useState(
    String(initialConfig.temperature)
  );

  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  function handleAddQuestion() {
    const trimmed = newQuestion.trim();
    if (!trimmed) return;
    setQuestions((prev) => [...prev, trimmed]);
    setNewQuestion("");
  }

  function handleRemoveQuestion(idx: number) {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/ai-agent", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assistantName,
          isActive,
          toneOfVoice,
          companyContext,
          systemPrompt,
          qualificationQuestions: questions,
          handoffCriteria,
          modelName,
          temperature: Number(temperature),
          maxContextMessages: initialConfig.maxContextMessages,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao salvar configuração.");
      }

      setFeedback("Configuração do Agente SDR salva e aplicada ao webhook.");
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Erro ao salvar Agente de IA."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <MyBusinessIcpCard initialProfile={initialBusinessProfile} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">
                Motor SDR Autônomo ({assistantName})
              </h2>
              <Badge variant={isActive ? "success" : "secondary"}>
                {isActive ? "Operando no Webhook" : "Desativado"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {hasOpenAiKey
                ? "Conectado à OpenAI API para qualificação em tempo real."
                : "Modo Simulação Inteligente ativo (adicione OPENAI_API_KEY no .env para usar GPT ao vivo)."}
            </p>
          </div>
        </div>

        <Badge variant="info" className="gap-1">
          <Sparkles className="h-3.5 w-3.5" />
          Transbordo Automático p/ Roleta
        </Badge>
      </div>

      <form onSubmit={handleSave} className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              Identidade, Contexto &amp; Prompt do Sistema
            </CardTitle>
            <CardDescription>
              Defina como a IA aborda, qualifica usando dados do CNPJ e conduz o
              lead no WhatsApp.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ai-name">Nome do Assistente</Label>
                <Input
                  id="ai-name"
                  value={assistantName}
                  onChange={(e) => setAssistantName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ai-tone">Tom de Voz</Label>
                <Input
                  id="ai-tone"
                  value={toneOfVoice}
                  onChange={(e) => setToneOfVoice(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ai-company">
                Contexto da Empresa &amp; Oferta B2B
              </Label>
              <Textarea
                id="ai-company"
                rows={3}
                value={companyContext}
                onChange={(e) => setCompanyContext(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ai-prompt">Prompt Principal do Sistema</Label>
              <Textarea
                id="ai-prompt"
                rows={4}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="ai-handoff"
                className="flex items-center gap-1.5 text-orange-600 dark:text-orange-400"
              >
                <Flame className="h-3.5 w-3.5" />
                Critérios de Lead Quente (Transbordo Automático)
              </Label>
              <Textarea
                id="ai-handoff"
                rows={3}
                value={handoffCriteria}
                onChange={(e) => setHandoffCriteria(e.target.value)}
                required
              />
              <p className="text-[11px] text-muted-foreground">
                Ao atingir <code className="font-mono">HOT</code>, o sistema
                move o card para &quot;Lead Quente (Transbordo)&quot;, gera o{" "}
                <code className="font-mono">aiSummary</code>, define{" "}
                <code className="font-mono">aiActive = false</code> e atribui ao
                próximo vendedor da roleta.
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          {/* Perguntas de Qualificação */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Perguntas de Qualificação
              </CardTitle>
              <CardDescription>
                Roteiro usado pela IA para avaliar fit e urgência.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                {questions.map((q, idx) => (
                  <div
                    key={`${q}-${idx}`}
                    className="flex items-start justify-between gap-2 rounded-lg border bg-background p-2.5 text-xs"
                  >
                    <span className="leading-relaxed">
                      <strong className="mr-1 text-primary">
                        {idx + 1}.
                      </strong>
                      {q}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(idx)}
                      className="shrink-0 text-muted-foreground hover:text-destructive"
                      aria-label="Remover pergunta"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <Input
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="Nova pergunta de qualificação..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddQuestion();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleAddQuestion}
                  aria-label="Adicionar pergunta"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Parâmetros do Modelo */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Parâmetros de Execução</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                <Checkbox
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Ativar qualificação automática no Webhook</span>
              </label>

              <div className="space-y-1.5">
                <Label htmlFor="ai-model">Modelo LLM</Label>
                <Select
                  id="ai-model"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                >
                  <option value="gpt-4o-mini">gpt-4o-mini (Rápido B2B)</option>
                  <option value="gpt-4o">gpt-4o (Alta complexidade)</option>
                  <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ai-temp">
                  Criatividade / Temperatura ({temperature})
                </Label>
                <Input
                  id="ai-temp"
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                />
              </div>

              <Button type="submit" className="w-full" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Salvar Configuração da IA
                  </>
                )}
              </Button>

              {feedback ? (
                <p className="text-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {feedback}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}

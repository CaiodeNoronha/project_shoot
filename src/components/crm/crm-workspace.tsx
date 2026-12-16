"use client";

import * as React from "react";
import {
  Bot,
  Building2,
  Flame,
  KanbanSquare,
  Loader2,
  MessageSquare,
  Send,
  UserCheck,
  X,
} from "lucide-react";
import { formatCnpj, formatCurrencyBRL, formatPhoneBR } from "@/lib/utils";
import {
  LEAD_SOURCE_LABELS,
  LEAD_TEMPERATURE_LABELS,
  type LeadSource,
  type LeadTemperature,
  type QsaPartner,
} from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface CrmMessageDto {
  id: string;
  direction: string;
  senderType: string;
  content: string;
  status: string;
  timestamp: string;
}

export interface CrmLeadDto {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  companyName: string | null;
  source: string;
  temperature: string;
  aiActive: boolean;
  aiSummary: string | null;
  notes: string | null;
  stageId: string;
  assignedToId: string | null;
  assignedTo: { id: string; name: string; email?: string } | null;
  cnpjData: {
    cnpj: string;
    razaoSocial: string;
    nomeFantasia: string | null;
    cnaePrincipal: string;
    porte: string | null;
    capitalSocial: number | null;
    situacaoCadastral: string | null;
    enderecoCompleto: string | null;
    qsa: unknown;
  } | null;
  messages: CrmMessageDto[];
}

export interface CrmStageDto {
  id: string;
  name: string;
  slug: string;
  order: number;
  color: string;
  leads: CrmLeadDto[];
}

export interface CrmSellerDto {
  id: string;
  name: string;
  role: string;
}

interface CrmWorkspaceProps {
  initialStages: CrmStageDto[];
  sellers: CrmSellerDto[];
}

function tempVariant(temp: string) {
  if (temp === "HOT") return "hot";
  if (temp === "WARM") return "warning";
  return "secondary";
}

function MessageBubble({ msg }: { msg: CrmMessageDto }) {
  const isInbound = msg.direction === "INBOUND";

  const senderLabel =
    msg.direction === "INBOUND"
      ? "Lead"
      : msg.senderType === "CAMPAIGN"
        ? "Campanha HSM"
        : msg.senderType === "AI"
          ? "IA SDR"
          : "Vendedor Humano";

  const bubbleStyles = isInbound
    ? "bg-muted text-foreground self-start rounded-bl-sm"
    : msg.senderType === "CAMPAIGN"
      ? "bg-indigo-600 text-white self-end rounded-br-sm"
      : msg.senderType === "AI"
        ? "bg-violet-600 text-white self-end rounded-br-sm"
        : "bg-emerald-600 text-white self-end rounded-br-sm";

  return (
    <div
      className={`flex max-w-[85%] flex-col gap-1 rounded-2xl px-3.5 py-2.5 text-xs shadow-sm ${bubbleStyles}`}
    >
      <div className="flex items-center justify-between gap-3 text-[10px] opacity-80">
        <span className="font-semibold uppercase tracking-wide">
          {senderLabel}
        </span>
        <span>
          {new Date(msg.timestamp).toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>
      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
      {!isInbound ? (
        <div className="text-right text-[10px] opacity-75">{msg.status}</div>
      ) : null}
    </div>
  );
}

export function CrmWorkspace({ initialStages, sellers }: CrmWorkspaceProps) {
  const [activeTab, setActiveTab] = React.useState("kanban");
  const [stages, setStages] = React.useState<CrmStageDto[]>(initialStages);
  const [draggedLeadId, setDraggedLeadId] = React.useState<string | null>(null);

  // Drawer state (Kanban)
  const [drawerLeadId, setDrawerLeadId] = React.useState<string | null>(null);

  // Inbox state
  const [inboxFilter, setInboxFilter] = React.useState<
    "all" | "hot_ai" | "mine"
  >("all");
  const [activeSellerId, setActiveSellerId] = React.useState<string>(
    sellers.find((s) => s.role === "SELLER")?.id ?? sellers[0]?.id ?? ""
  );
  const [selectedChatLeadId, setSelectedChatLeadId] = React.useState<
    string | null
  >(() => {
    const firstWithMsg = initialStages
      .flatMap((s) => s.leads)
      .sort((a, b) => b.messages.length - a.messages.length)[0];
    return firstWithMsg?.id ?? null;
  });

  const [messageInput, setMessageInput] = React.useState("");
  const [sendingMsg, setSendingMsg] = React.useState(false);
  const [updatingLead, setUpdatingLead] = React.useState(false);

  const allLeads = React.useMemo(
    () =>
      stages.flatMap((stage) =>
        stage.leads.map((lead) => ({
          ...lead,
          stageName: stage.name,
          stageColor: stage.color,
        }))
      ),
    [stages]
  );

  const drawerLead = allLeads.find((l) => l.id === drawerLeadId) ?? null;
  const activeChatLead =
    allLeads.find((l) => l.id === selectedChatLeadId) ?? null;

  const filteredInboxLeads = React.useMemo(() => {
    return allLeads
      .filter((lead) => {
        if (inboxFilter === "hot_ai") {
          return lead.temperature === "HOT" || lead.aiActive;
        }
        if (inboxFilter === "mine") {
          return lead.assignedToId === activeSellerId;
        }
        return true;
      })
      .sort((a, b) => {
        const aTime = a.messages.at(-1)?.timestamp ?? "";
        const bTime = b.messages.at(-1)?.timestamp ?? "";
        return bTime.localeCompare(aTime);
      });
  }, [allLeads, inboxFilter, activeSellerId]);

  async function refreshBoard() {
    const res = await fetch("/api/crm/board");
    if (res.ok) {
      const data = await res.json();
      setStages(data.stages ?? []);
    }
  }

  async function handleMoveStage(leadId: string, targetStageId: string) {
    setStages((prev) => {
      let movedLead: CrmLeadDto | null = null;
      const stripped = prev.map((stage) => {
        const found = stage.leads.find((l) => l.id === leadId);
        if (found) movedLead = { ...found, stageId: targetStageId };
        return {
          ...stage,
          leads: stage.leads.filter((l) => l.id !== leadId),
        };
      });
      if (!movedLead) return prev;
      return stripped.map((stage) =>
        stage.id === targetStageId
          ? { ...stage, leads: [movedLead!, ...stage.leads] }
          : stage
      );
    });

    await fetch(`/api/crm/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stageId: targetStageId }),
    });
  }

  async function handleToggleAi(lead: CrmLeadDto) {
    setUpdatingLead(true);
    const nextAi = !lead.aiActive;
    try {
      const res = await fetch(`/api/crm/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiActive: nextAi }),
      });
      if (res.ok) {
        await refreshBoard();
      }
    } finally {
      setUpdatingLead(false);
    }
  }

  async function handleAssignSeller(leadId: string, sellerId: string) {
    setUpdatingLead(true);
    try {
      await fetch(`/api/crm/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedToId: sellerId || null }),
      });
      await refreshBoard();
    } finally {
      setUpdatingLead(false);
    }
  }

  async function handleSendManualMessage(
    e: React.FormEvent,
    targetLeadId: string
  ) {
    e.preventDefault();
    if (!messageInput.trim()) return;

    setSendingMsg(true);
    try {
      const res = await fetch(`/api/crm/leads/${targetLeadId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: messageInput.trim(),
          userId: activeSellerId || null,
        }),
      });
      if (res.ok) {
        setMessageInput("");
        await refreshBoard();
      }
    } finally {
      setSendingMsg(false);
    }
  }

  return (
    <div className="space-y-4">
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="kanban">
              <KanbanSquare className="h-4 w-4" />
              CRM Kanban ({allLeads.length})
            </TabsTrigger>
            <TabsTrigger value="inbox">
              <MessageSquare className="h-4 w-4" />
              Inbox Omnichannel
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Vendedor ativo na sessão:</span>
            <Select
              value={activeSellerId}
              onChange={(e) => setActiveSellerId(e.target.value)}
              className="h-8 w-44 text-xs"
            >
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.role})
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* ABA 1: KANBAN */}
        <TabsContent value="kanban">
          <div className="flex gap-4 overflow-x-auto pb-4">
            {stages.map((stage) => (
              <div
                key={stage.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedLeadId) {
                    handleMoveStage(draggedLeadId, stage.id);
                    setDraggedLeadId(null);
                  }
                }}
                className="flex w-72 shrink-0 flex-col rounded-xl border bg-muted/30"
              >
                <div className="flex items-center justify-between border-b px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: stage.color }}
                    />
                    <span className="text-xs font-semibold">{stage.name}</span>
                  </div>
                  <Badge variant="secondary" className="text-[11px]">
                    {stage.leads.length}
                  </Badge>
                </div>

                <div className="flex max-h-[65vh] flex-1 flex-col gap-2.5 overflow-y-auto p-2.5">
                  {stage.leads.map((lead) => (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={() => setDraggedLeadId(lead.id)}
                      onClick={() => setDrawerLeadId(lead.id)}
                      className="cursor-pointer rounded-lg border bg-card p-3 shadow-sm transition-all hover:border-primary/50 hover:shadow"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold">{lead.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {lead.companyName ?? formatPhoneBR(lead.phone)}
                          </p>
                        </div>
                        <Badge
                          variant={tempVariant(lead.temperature)}
                          className="text-[10px]"
                        >
                          {LEAD_TEMPERATURE_LABELS[
                            lead.temperature as LeadTemperature
                          ] ?? lead.temperature}
                        </Badge>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {LEAD_SOURCE_LABELS[lead.source as LeadSource] ??
                            lead.source}
                        </Badge>
                        {lead.aiActive ? (
                          <Badge variant="info" className="gap-1 text-[10px]">
                            <Bot className="h-2.5 w-2.5" />
                            IA Ativa
                          </Badge>
                        ) : (
                          <Badge
                            variant="success"
                            className="gap-1 text-[10px]"
                          >
                            <UserCheck className="h-2.5 w-2.5" />
                            {lead.assignedTo?.name.split(" ")[0] ?? "Humano"}
                          </Badge>
                        )}
                      </div>

                      {/* Seletor rápido de etapa (mobile/acessibilidade) */}
                      <div
                        className="mt-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Select
                          value={lead.stageId}
                          onChange={(e) =>
                            handleMoveStage(lead.id, e.target.value)
                          }
                          className="h-7 text-[11px]"
                        >
                          {stages.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              Mover: {opt.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* ABA 2: INBOX OMNICHANNEL */}
        <TabsContent value="inbox">
          <div className="grid h-[72vh] overflow-hidden rounded-xl border bg-card lg:grid-cols-12">
            {/* Lista de Conversas */}
            <div className="flex flex-col border-r lg:col-span-4">
              <div className="flex items-center gap-1.5 border-b p-3">
                <Button
                  type="button"
                  size="sm"
                  variant={inboxFilter === "all" ? "default" : "ghost"}
                  onClick={() => setInboxFilter("all")}
                  className="flex-1 text-xs"
                >
                  Todos
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={inboxFilter === "hot_ai" ? "default" : "ghost"}
                  onClick={() => setInboxFilter("hot_ai")}
                  className="flex-1 text-xs"
                >
                  Quentes / IA
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={inboxFilter === "mine" ? "default" : "ghost"}
                  onClick={() => setInboxFilter("mine")}
                  className="flex-1 text-xs"
                >
                  Meus
                </Button>
              </div>

              <div className="flex-1 divide-y overflow-y-auto">
                {filteredInboxLeads.map((lead) => {
                  const lastMsg = lead.messages.at(-1);
                  const isSelected = lead.id === activeChatLead?.id;

                  return (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => setSelectedChatLeadId(lead.id)}
                      className={`flex w-full flex-col gap-1 p-3.5 text-left transition-colors hover:bg-muted/50 ${
                        isSelected ? "bg-primary/10" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold">
                          {lead.name}
                        </span>
                        <Badge
                          variant={tempVariant(lead.temperature)}
                          className="text-[10px]"
                        >
                          {LEAD_TEMPERATURE_LABELS[
                            lead.temperature as LeadTemperature
                          ] ?? lead.temperature}
                        </Badge>
                      </div>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {lead.companyName ?? formatPhoneBR(lead.phone)}
                      </span>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {lastMsg
                          ? lastMsg.content
                          : "Sem mensagens registradas ainda"}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Thread da Conversa */}
            <div className="flex flex-col lg:col-span-8">
              {activeChatLead ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/20 px-4 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold">
                          {activeChatLead.name}
                        </h3>
                        <Badge variant="outline" className="text-[10px]">
                          {activeChatLead.stageName}
                        </Badge>
                      </div>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {formatPhoneBR(activeChatLead.phone)}{" "}
                        {activeChatLead.companyName
                          ? `• ${activeChatLead.companyName}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          activeChatLead.aiActive ? "default" : "outline"
                        }
                        disabled={updatingLead}
                        onClick={() => handleToggleAi(activeChatLead)}
                      >
                        {activeChatLead.aiActive ? (
                          <>
                            <UserCheck className="h-4 w-4" />
                            Assumir Atendimento / Pausar IA
                          </>
                        ) : (
                          <>
                            <Bot className="h-4 w-4" />
                            Reativar IA SDR
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDrawerLeadId(activeChatLead.id)}
                      >
                        Ver CNPJ &amp; Resumo
                      </Button>
                    </div>
                  </div>

                  {activeChatLead.aiSummary ? (
                    <div className="border-b bg-orange-500/10 px-4 py-2.5 text-xs">
                      <span className="font-semibold text-orange-700 dark:text-orange-400">
                        Resumo da IA (Transbordo):{" "}
                      </span>
                      <span className="text-foreground">
                        {activeChatLead.aiSummary}
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                    {activeChatLead.messages.length === 0 ? (
                      <p className="m-auto text-xs text-muted-foreground">
                        Nenhuma mensagem trocada com este lead ainda.
                      </p>
                    ) : (
                      activeChatLead.messages.map((msg) => (
                        <MessageBubble key={msg.id} msg={msg} />
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={(e) =>
                      handleSendManualMessage(e, activeChatLead.id)
                    }
                    className="flex items-center gap-2 border-t p-3"
                  >
                    <Input
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      placeholder="Enviar resposta manual no WhatsApp (pausa a IA automaticamente)..."
                      disabled={sendingMsg}
                    />
                    <Button
                      type="submit"
                      disabled={sendingMsg || !messageInput.trim()}
                    >
                      {sendingMsg ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Enviar
                    </Button>
                  </form>
                </>
              ) : (
                <div className="m-auto text-xs text-muted-foreground">
                  Selecione uma conversa à esquerda.
                </div>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* DRAWER DO LEAD (CNPJ + aiSummary + Histórico) */}
      {drawerLead ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-xl flex-col border-l bg-card shadow-2xl">
            <div className="flex items-start justify-between border-b p-5">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold">{drawerLead.name}</h3>
                  <Badge variant={tempVariant(drawerLead.temperature)}>
                    {LEAD_TEMPERATURE_LABELS[
                      drawerLead.temperature as LeadTemperature
                    ] ?? drawerLead.temperature}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {drawerLead.companyName ?? "Sem empresa"} •{" "}
                  <span className="font-mono">
                    {formatPhoneBR(drawerLead.phone)}
                  </span>
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setDrawerLeadId(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {/* Controles Rápidos */}
              <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">
                    Vendedor Responsável
                  </span>
                  <Select
                    value={drawerLead.assignedToId ?? ""}
                    onChange={(e) =>
                      handleAssignSeller(drawerLead.id, e.target.value)
                    }
                    className="mt-1 h-8 text-xs"
                  >
                    <option value="">Não atribuído</option>
                    {sellers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant={drawerLead.aiActive ? "default" : "outline"}
                    onClick={() => handleToggleAi(drawerLead)}
                    disabled={updatingLead}
                  >
                    {drawerLead.aiActive
                      ? "Assumir Atendimento / Pausar IA"
                      : "Reativar IA SDR"}
                  </Button>
                </div>
              </div>

              {/* Resumo de Transbordo da IA */}
              {drawerLead.aiSummary ? (
                <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold text-orange-700 dark:text-orange-400">
                    <Flame className="h-4 w-4" />
                    Resumo Executivo da IA (aiSummary)
                  </div>
                  <p className="mt-1.5 leading-relaxed text-foreground">
                    {drawerLead.aiSummary}
                  </p>
                </div>
              ) : null}

              {/* Dados do CNPJ */}
              {drawerLead.cnpjData ? (
                <div className="space-y-2.5 rounded-lg border p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Building2 className="h-4 w-4 text-primary" />
                    Dados Enriquecidos do CNPJ
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="col-span-2">
                      <span className="text-muted-foreground">
                        Razão Social:
                      </span>{" "}
                      <span className="font-medium">
                        {drawerLead.cnpjData.razaoSocial}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">CNPJ:</span>{" "}
                      <span className="font-mono">
                        {formatCnpj(drawerLead.cnpjData.cnpj)}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        Porte / Capital:
                      </span>{" "}
                      {drawerLead.cnpjData.porte || "N/I"} •{" "}
                      {formatCurrencyBRL(drawerLead.cnpjData.capitalSocial)}
                    </div>
                    <div className="col-span-2">
                      <span className="text-muted-foreground">CNAE:</span>{" "}
                      {drawerLead.cnpjData.cnaePrincipal}
                    </div>
                    <div className="col-span-2">
                      <span className="text-muted-foreground">Endereço:</span>{" "}
                      {drawerLead.cnpjData.enderecoCompleto || "N/I"}
                    </div>
                  </div>

                  {Array.isArray(drawerLead.cnpjData.qsa) &&
                  drawerLead.cnpjData.qsa.length > 0 ? (
                    <div className="pt-1">
                      <p className="mb-1 text-[11px] font-semibold text-muted-foreground">
                        Sócios (QSA):
                      </p>
                      <div className="space-y-1">
                        {(drawerLead.cnpjData.qsa as QsaPartner[]).map(
                          (socio, i) => (
                            <div
                              key={`${socio.nome}-${i}`}
                              className="flex justify-between rounded bg-muted/40 px-2 py-1 text-[11px]"
                            >
                              <span>{socio.nome}</span>
                              <span className="text-muted-foreground">
                                {socio.qualificacao}
                              </span>
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Histórico de Chat */}
              <div className="space-y-2">
                <p className="font-semibold">
                  Histórico de Mensagens ({drawerLead.messages.length})
                </p>
                <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 p-3">
                  {drawerLead.messages.length === 0 ? (
                    <p className="text-center text-muted-foreground">
                      Sem mensagens registradas.
                    </p>
                  ) : (
                    drawerLead.messages.map((msg) => (
                      <MessageBubble key={msg.id} msg={msg} />
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

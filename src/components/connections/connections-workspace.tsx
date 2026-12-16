"use client";

import * as React from "react";
import {
  Check,
  Copy,
  FileText,
  KeyRound,
  Loader2,
  PlusCircle,
  Save,
  Trash2,
  Users,
  Webhook,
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
import { USER_ROLE_LABELS, type UserRole } from "@/types/domain";

interface WhatsappInstanceDto {
  id: string;
  name: string;
  phoneNumber: string | null;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  webhookVerifyToken: string;
  status: string;
  lastWebhookAt: string | null;
}

interface HsmTemplateDto {
  id: string;
  name: string;
  category: string;
  language: string;
  bodyText: string;
  variables: unknown;
  status: string;
}

interface TeamUserDto {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  isAvailableInRoundRobin: boolean;
  _count: { assignedLeads: number };
}

interface ConnectionsWorkspaceProps {
  initialInstance: WhatsappInstanceDto | null;
  initialTemplates: HsmTemplateDto[];
  initialUsers: TeamUserDto[];
  appUrl: string;
}

const HSM_VARIABLES = ["{{nome}}", "{{empresa}}", "{{cidade}}", "{{cnae}}"];

export function ConnectionsWorkspace({
  initialInstance,
  initialTemplates,
  initialUsers,
  appUrl,
}: ConnectionsWorkspaceProps) {
  // Instância Meta
  const [instanceId, setInstanceId] = React.useState(initialInstance?.id ?? "");
  const [name, setName] = React.useState(
    initialInstance?.name ?? "Comercial Principal"
  );
  const [phoneNumber, setPhoneNumber] = React.useState(
    initialInstance?.phoneNumber ?? ""
  );
  const [phoneNumberId, setPhoneNumberId] = React.useState(
    initialInstance?.phoneNumberId ?? ""
  );
  const [wabaId, setWabaId] = React.useState(initialInstance?.wabaId ?? "");
  const [accessToken, setAccessToken] = React.useState(
    initialInstance?.accessToken ?? ""
  );
  const [webhookVerifyToken, setWebhookVerifyToken] = React.useState(
    initialInstance?.webhookVerifyToken ?? "evolua_prospect_webhook_token"
  );
  const [instanceStatus, setInstanceStatus] = React.useState(
    initialInstance?.status ?? "DISCONNECTED"
  );
  const [savingInstance, setSavingInstance] = React.useState(false);
  const [instanceFeedback, setInstanceFeedback] = React.useState<string | null>(
    null
  );
  const [copiedWebhook, setCopiedWebhook] = React.useState(false);

  // Templates HSM
  const [templates, setTemplates] =
    React.useState<HsmTemplateDto[]>(initialTemplates);
  const [tplName, setTplName] = React.useState("");
  const [tplCategory, setTplCategory] = React.useState<"MARKETING" | "UTILITY">(
    "MARKETING"
  );
  const [tplBody, setTplBody] = React.useState(
    "Olá {{nome}}! Vi que a {{empresa}} atua em {{cidade}} com {{cnae}}. Podemos conversar rápido sobre geração de leads B2B?"
  );
  const [savingTpl, setSavingTpl] = React.useState(false);
  const [tplFeedback, setTplFeedback] = React.useState<string | null>(null);

  // Equipe & Roleta
  const [users, setUsers] = React.useState<TeamUserDto[]>(initialUsers);
  const [updatingUserId, setUpdatingUserId] = React.useState<string | null>(
    null
  );

  const [browserOrigin, setBrowserOrigin] = React.useState("");
  React.useEffect(() => {
    setBrowserOrigin(window.location.origin);
  }, []);

  const callbackBaseUrl = appUrl || browserOrigin;
  const webhookUrl = callbackBaseUrl
    ? `${callbackBaseUrl.replace(/\/$/, "")}/api/webhooks/whatsapp`
    : "";

  async function handleCopyWebhook() {
    await navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  }

  async function handleSaveInstance(e: React.FormEvent) {
    e.preventDefault();
    setSavingInstance(true);
    setInstanceFeedback(null);

    try {
      const response = await fetch("/api/whatsapp/instance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: instanceId || undefined,
          name,
          phoneNumber,
          phoneNumberId,
          wabaId,
          accessToken,
          webhookVerifyToken,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao salvar credenciais Meta.");
      }

      setInstanceId(data.instance.id);
      setInstanceStatus(data.instance.status);
      setInstanceFeedback(
        "Credenciais da Meta Cloud API salvas com sucesso no banco."
      );
    } catch (err) {
      setInstanceFeedback(
        err instanceof Error ? err.message : "Erro ao salvar instância."
      );
    } finally {
      setSavingInstance(false);
    }
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingTpl(true);
    setTplFeedback(null);

    try {
      const response = await fetch("/api/whatsapp/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tplName,
          category: tplCategory,
          language: "pt_BR",
          bodyText: tplBody,
          whatsappInstanceId: instanceId || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Erro ao salvar Template HSM.");
      }

      setTemplates((prev) => {
        const filtered = prev.filter((t) => t.id !== data.template.id);
        return [data.template, ...filtered];
      });
      setTplName("");
      setTplFeedback(`Template "${data.template.name}" cadastrado.`);
    } catch (err) {
      setTplFeedback(
        err instanceof Error ? err.message : "Erro ao criar template."
      );
    } finally {
      setSavingTpl(false);
    }
  }

  async function handleDeleteTemplate(id: string) {
    await fetch(`/api/whatsapp/templates?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  }

  async function handleToggleRoundRobin(user: TeamUserDto) {
    setUpdatingUserId(user.id);
    const nextValue = !user.isAvailableInRoundRobin;
    try {
      const response = await fetch("/api/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          isAvailableInRoundRobin: nextValue,
        }),
      });
      if (response.ok) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === user.id
              ? { ...u, isAvailableInRoundRobin: nextValue }
              : u
          )
        );
      }
    } finally {
      setUpdatingUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Credenciais Meta Cloud API */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-primary" />
                <CardTitle className="text-base">
                  API Oficial da Meta (WhatsApp Business Cloud)
                </CardTitle>
              </div>
              <Badge
                variant={
                  instanceStatus === "CONNECTED" ? "success" : "warning"
                }
              >
                {instanceStatus === "CONNECTED"
                  ? "Conectado (Token Ativo)"
                  : "Modo Sandbox / Simulação"}
              </Badge>
            </div>
            <CardDescription>
              Configure seu número oficial da Meta. Enquanto estiver com token
              placeholder/sandbox, os disparos e respostas operam em modo de
              simulação segura.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveInstance} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wa-name">Nome da Instância</Label>
                <Input
                  id="wa-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wa-phone">Número de Exibição</Label>
                <Input
                  id="wa-phone"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+55 11 4002-8922"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wa-phone-id">Phone Number ID (Meta)</Label>
                <Input
                  id="wa-phone-id"
                  value={phoneNumberId}
                  onChange={(e) => setPhoneNumberId(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wa-waba-id">WABA ID (WhatsApp Business Account)</Label>
                <Input
                  id="wa-waba-id"
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="wa-token">Permanent Access Token</Label>
                <Input
                  id="wa-token"
                  type="password"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="wa-verify">Webhook Verify Token</Label>
                <Input
                  id="wa-verify"
                  value={webhookVerifyToken}
                  onChange={(e) => setWebhookVerifyToken(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-3 sm:col-span-2">
                {instanceFeedback ? (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {instanceFeedback}
                  </p>
                ) : (
                  <span />
                )}
                <Button type="submit" disabled={savingInstance}>
                  {savingInstance ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Salvar Credenciais Meta
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Webhook Info */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Webhook className="h-4 w-4 text-primary" />
              Configuração de Webhook Meta
            </CardTitle>
            <CardDescription>
              Cole esta URL e o Verify Token no painel{" "}
              <span className="font-medium">Meta for Developers</span>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <Label>Callback URL (GET &amp; POST)</Label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={webhookUrl}
                  className="font-mono text-[11px]"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={handleCopyWebhook}
                  disabled={!webhookUrl}
                  aria-label="Copiar URL do Webhook"
                >
                  {copiedWebhook ? (
                    <Check className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Verify Token Ativo</Label>
              <div className="rounded-md border bg-muted/40 p-2.5 font-mono text-[11px]">
                {webhookVerifyToken}
              </div>
            </div>

            <div className="rounded-lg border bg-muted/20 p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="font-semibold text-foreground">
                Eventos tratados automaticamente:
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li>
                  <code className="font-mono">GET</code>: Validação{" "}
                  <code className="font-mono">hub.challenge</code>
                </li>
                <li>
                  <code className="font-mono">POST messages</code>: Salva{" "}
                  <code className="font-mono">INBOUND</code> e aciona{" "}
                  <code className="font-mono">aiQualifierService</code>
                </li>
                <li>
                  <code className="font-mono">POST statuses</code>: Atualiza{" "}
                  <code className="font-mono">SENT / DELIVERED / READ</code>
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Cadastro de Templates HSM */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-primary" />
              Cadastrar Template HSM (Abertura Oficial)
            </CardTitle>
            <CardDescription>
              Crie templates com variáveis dinâmicas para usar nas campanhas
              ativas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateTemplate} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-name">Nome Técnico (slug Meta)</Label>
                  <Input
                    id="tpl-name"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="ex: abordagem_cnae_v2"
                    className="font-mono"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-category">Categoria</Label>
                  <Select
                    id="tpl-category"
                    value={tplCategory}
                    onChange={(e) =>
                      setTplCategory(e.target.value as "MARKETING" | "UTILITY")
                    }
                  >
                    <option value="MARKETING">MARKETING</option>
                    <option value="UTILITY">UTILITY</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="tpl-body">Texto do Template HSM</Label>
                  <div className="flex flex-wrap gap-1">
                    {HSM_VARIABLES.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setTplBody((prev) => `${prev} ${v}`)}
                        className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] hover:bg-primary/10 hover:text-primary"
                      >
                        + {v}
                      </button>
                    ))}
                  </div>
                </div>
                <Textarea
                  id="tpl-body"
                  rows={4}
                  value={tplBody}
                  onChange={(e) => setTplBody(e.target.value)}
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                {tplFeedback ? (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {tplFeedback}
                  </span>
                ) : (
                  <span />
                )}
                <Button type="submit" disabled={savingTpl}>
                  {savingTpl ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <PlusCircle className="h-4 w-4" />
                  )}
                  Salvar Template HSM
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Templates HSM Cadastrados ({templates.length})
            </CardTitle>
            <CardDescription>
              Disponíveis para disparo imediato em Campanhas Ativas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {templates.map((tpl) => {
              const vars = Array.isArray(tpl.variables)
                ? (tpl.variables as string[])
                : [];
              return (
                <div
                  key={tpl.id}
                  className="rounded-lg border bg-background p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">
                        {tpl.name}
                      </span>
                      <Badge variant="success">{tpl.status}</Badge>
                      <Badge variant="outline">{tpl.category}</Badge>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteTemplate(tpl.id)}
                      aria-label="Excluir template"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                  <p className="mt-2 leading-relaxed text-muted-foreground">
                    {tpl.bodyText}
                  </p>
                  {vars.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {vars.map((v) => (
                        <Badge
                          key={v}
                          variant="secondary"
                          className="font-mono text-[10px]"
                        >
                          {`{{${v}}}`}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Equipe & Roleta de Atendimento */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" />
            Equipe Comercial &amp; Roleta de Transbordo
          </CardTitle>
          <CardDescription>
            Controle quais vendedores recebem automaticamente leads quentes (
            <code className="font-mono">HOT</code>) qualificados pela IA.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="pb-2 pr-4">Colaborador</th>
                  <th className="pb-2 pr-4">E-mail</th>
                  <th className="pb-2 pr-4">Cargo</th>
                  <th className="pb-2 pr-4">Leads Atribuídos</th>
                  <th className="pb-2">Disponível na Roleta</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {users.map((user) => (
                  <tr key={user.id}>
                    <td className="py-3 pr-4 font-medium">{user.name}</td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {user.email}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge variant="outline">
                        {USER_ROLE_LABELS[user.role as UserRole] ?? user.role}
                      </Badge>
                    </td>
                    <td className="py-3 pr-4 font-mono">
                      {user._count.assignedLeads}
                    </td>
                    <td className="py-3">
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <Checkbox
                          checked={user.isAvailableInRoundRobin}
                          disabled={
                            updatingUserId === user.id || user.role !== "SELLER"
                          }
                          onChange={() => handleToggleRoundRobin(user)}
                        />
                        <span className="text-muted-foreground">
                          {user.role !== "SELLER"
                            ? "Gestão/Admin"
                            : user.isAvailableInRoundRobin
                              ? "Ativo na roleta"
                              : "Pausado"}
                        </span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

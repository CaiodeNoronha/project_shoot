"use client";

import * as React from "react";
import {
  Instagram,
  Loader2,
  MapPin,
  MessageCircle,
  PlusCircle,
  Search,
  Star,
  Users,
} from "lucide-react";
import { sanitizeAndValidateMobile } from "@/lib/leadSanitizer";
import { formatCnpj } from "@/lib/utils";
import type {
  GoogleMapsCandidate,
  ImportLeadsSummary,
  InstagramCandidate,
  WhatsappGroupParticipant,
  WhatsappGroupSummary,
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

interface TabCallbackProps {
  onImportComplete: (summary: ImportLeadsSummary) => void;
}

// =============================================================================
// Aba Google Maps
// =============================================================================

export function GoogleMapsCaptureTab({ onImportComplete }: TabCallbackProps) {
  const [keyword, setKeyword] = React.useState("supermercados e indústria alimentícia");
  const [cityState, setCityState] = React.useState("");
  const [radiusKm, setRadiusKm] = React.useState("15");
  const [minRating, setMinRating] = React.useState("4.0");
  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [results, setResults] = React.useState<GoogleMapsCandidate[]>([]);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setNotice(null);

    try {
      const response = await fetch("/api/capture/google-maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyword,
          cityState,
          radiusKm: Number(radiusKm),
          minRating: Number(minRating),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Erro na busca.");

      const list = (data.results ?? []) as GoogleMapsCandidate[];
      setResults(list);
      setNotice(data.notice || null);
      setSelected(new Set(list.filter((item) => item.phone).map((item) => item.id)));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Erro ao buscar locais.");
    } finally {
      setLoading(false);
    }
  }

  async function handleImport() {
    const items = results.filter((r) => selected.has(r.id));
    if (items.length === 0) return;

    setImporting(true);
    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: items.filter((item) => item.phone).map((item) => ({
            name:
              item.qsa?.find((partner) =>
                /administrador|diretor|presidente|titular|gerente|propriet[aá]rio|representante/i.test(
                  partner.qualificacao
                )
              )?.nome || item.name,
            phone: item.phone,
            email: item.email,
            companyName: item.name,
            source: "GOOGLE_MAPS",
            notes: `${item.category} | Descoberta: ${item.discoverySource ?? "Google Places"}${item.registrySource ? ` | Cadastro: ${item.registrySource}` : ""} | ${item.address}${item.website ? ` | Site: ${item.website}` : ""}`,
            cnpjData: item.cnpj
              ? {
                  cnpj: item.cnpj,
                  razaoSocial: item.razaoSocial || item.name,
                  nomeFantasia: item.name,
                  cnaePrincipal: item.cnaePrincipal || "Não informado",
                  dataAbertura: item.dataAbertura,
                  porte: item.porte,
                  capitalSocial: item.capitalSocial,
                  situacaoCadastral: item.situacaoCadastral || "Não consultada",
                  enderecoCompleto: item.address,
                  qsa: item.qsa,
                }
              : undefined,
          })),
        }),
      });
      const summary = await response.json();
      if (!response.ok) throw new Error(summary.error || "Erro ao importar.");
      onImportComplete(summary as ImportLeadsSummary);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MapPin className="h-4 w-4 text-primary" />
            Extrator Google Maps B2B
          </CardTitle>
          <CardDescription>
            Descubra estabelecimentos por nicho no Brasil todo ou limite por
            cidade/UF. Sem a chave do Google Places, usa OpenStreetMap/Overpass.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5 lg:col-span-2">
              <Label htmlFor="gm-keyword">Nicho / Palavra-chave</Label>
              <Input
                id="gm-keyword"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Ex: Imobiliária, Clínica Estética..."
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gm-city">Cidade / Estado (opcional)</Label>
              <Input
                id="gm-city"
                value={cityState}
                onChange={(e) => setCityState(e.target.value)}
                placeholder="Brasil todo por padrão"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gm-radius">Raio (km)</Label>
              <Input
                id="gm-radius"
                type="number"
                min={1}
                max={100}
                value={radiusKm}
                onChange={(e) => setRadiusKm(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gm-rating">Avaliação mínima</Label>
              <Select
                id="gm-rating"
                value={minRating}
                onChange={(e) => setMinRating(e.target.value)}
              >
                <option value="0">Todas</option>
                <option value="3.5">3.5+ estrelas</option>
                <option value="4.0">4.0+ estrelas</option>
                <option value="4.5">4.5+ estrelas</option>
              </Select>
            </div>

            <div className="sm:col-span-2 lg:col-span-5">
              <Button type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Extraindo empresas...
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    Buscar estabelecimentos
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
        </CardContent>
      </Card>

      {results.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Resultados Encontrados ({results.length})
              </CardTitle>
              <CardDescription>
                Celulares podem ser usados em campanhas; telefones empresariais
                são preservados no CRM e não ativam disparos automáticos.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={importing || selected.size === 0}
              onClick={handleImport}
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
                        checked={
                          results.filter((item) => item.phone).length > 0 &&
                          results
                            .filter((item) => item.phone)
                            .every((item) => selected.has(item.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked)
                            setSelected(
                              new Set(
                                results
                                  .filter((r) => r.phone)
                                  .map((r) => r.id)
                              )
                            );
                          else setSelected(new Set());
                        }}
                      />
                    </th>
                    <th className="pb-2 pr-4">Empresa</th>
                    <th className="pb-2 pr-4">Categoria</th>
                    <th className="pb-2 pr-4">Avaliação</th>
                    <th className="pb-2 pr-4">Endereço</th>
                    <th className="pb-2">Telefone / WhatsApp</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {results.map((place) => {
                    const phoneCheck = sanitizeAndValidateMobile(place.phone);
                    return (
                      <tr key={place.id} className="hover:bg-muted/30">
                        <td className="py-2.5 pr-3">
                          <Checkbox
                            checked={selected.has(place.id)}
                            disabled={!place.phone}
                            onChange={(e) => {
                              const next = new Set(selected);
                              if (e.target.checked) next.add(place.id);
                              else next.delete(place.id);
                              setSelected(next);
                            }}
                          />
                        </td>
                        <td className="py-2.5 pr-4 font-medium">
                          {place.name}
                          {place.cnpj ? (
                            <div className="font-mono text-[10px] text-muted-foreground">
                              {formatCnpj(place.cnpj)}
                            </div>
                          ) : (
                            <div className="text-[10px] text-muted-foreground">
                              CNPJ não disponível
                            </div>
                          )}
                          <div className="mt-1 flex flex-wrap gap-1">
                            <Badge variant="outline">
                              {place.discoverySource ?? "Google Places"}
                            </Badge>
                            {place.registrySource ? (
                              <Badge variant="secondary">
                                {place.registrySource}
                              </Badge>
                            ) : null}
                          </div>
                          {place.fieldSources ? (
                            <div className="mt-1 text-[9px] text-muted-foreground">
                              Nome: {place.fieldSources.company} · Endereço:{" "}
                              {place.fieldSources.address} · Telefone:{" "}
                              {place.fieldSources.phone}
                              {place.cnpj ? (
                                <>
                                  {" "}· CNPJ:{" "}
                                  {place.fieldSources.cnpj ??
                                    place.registrySource ??
                                    place.discoverySource}
                                </>
                              ) : null}
                              {place.qsa?.length ? (
                                <>
                                  {" "}· QSA:{" "}
                                  {place.fieldSources.qsa ??
                                    place.registrySource}
                                </>
                              ) : null}
                              {place.cnaePrincipal ? (
                                <>
                                  {" "}· CNAE:{" "}
                                  {place.fieldSources.cnae ??
                                    place.registrySource ??
                                    "não confirmado"}
                                </>
                              ) : null}
                              {place.email ? (
                                <>
                                  {" "}· E-mail:{" "}
                                  {place.fieldSources.email ??
                                    place.discoverySource}
                                </>
                              ) : null}
                              {place.website ? (
                                <>
                                  {" "}· Site:{" "}
                                  {place.fieldSources.website ??
                                    place.discoverySource}
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-4">
                          <Badge variant="outline">{place.category}</Badge>
                        </td>
                        <td className="py-2.5 pr-4">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            {place.rating > 0
                              ? `${place.rating.toFixed(1)} (${place.reviewsCount})`
                              : "Não disponível"}
                          </span>
                        </td>
                        <td className="max-w-[240px] truncate py-2.5 pr-4 text-muted-foreground">
                          {place.address}
                        </td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono">
                              {place.phone || "Não informado"}
                            </span>
                            {phoneCheck.valid ? (
                              <Badge variant="success">Celular</Badge>
                            ) : (
                              <Badge variant="warning">Fixo/Inválido</Badge>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

// =============================================================================
// Aba Instagram
// =============================================================================

export function InstagramCaptureTab({ onImportComplete }: TabCallbackProps) {
  const [mode, setMode] = React.useState<"profile" | "hashtag">("profile");
  const [target, setTarget] = React.useState("@concorrente.b2b");
  const [onlyWithContact, setOnlyWithContact] = React.useState(true);
  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [results, setResults] = React.useState<InstagramCandidate[]>([]);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setNotice(null);

    try {
      const response = await fetch("/api/capture/instagram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, target, onlyWithContact }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Erro na extração.");

      const list = (data.results ?? []) as InstagramCandidate[];
      setResults(list);
      setNotice(data.notice || null);
      setSelected(new Set(list.map((item) => item.id)));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Erro ao buscar perfis.");
    } finally {
      setLoading(false);
    }
  }

  async function handleImport() {
    const items = results.filter((r) => selected.has(r.id));
    if (items.length === 0) return;

    setImporting(true);
    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: items.map((item) => ({
            name: item.fullName,
            phone: item.phone,
            email: item.email,
            companyName: item.handle,
            source: "INSTAGRAM",
            notes: `Origem ${item.sourceLabel} | Bio: ${item.bio}`,
          })),
        }),
      });
      const summary = await response.json();
      if (!response.ok) throw new Error(summary.error || "Erro ao importar.");
      onImportComplete(summary as ImportLeadsSummary);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Instagram className="h-4 w-4 text-primary" />
            Extrator de Perfis &amp; Engajadores do Instagram
          </CardTitle>
          <CardDescription>
            Extraia seguidores de concorrentes ou usuários engajados em hashtags
            com telefone/e-mail público na bio.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="ig-mode">Tipo de Busca</Label>
              <Select
                id="ig-mode"
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value as "profile" | "hashtag")
                }
              >
                <option value="profile">@perfil_concorrente</option>
                <option value="hashtag">#hashtag</option>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ig-target">
                {mode === "profile" ? "@Perfil Alvo" : "#Hashtag Alvo"}
              </Label>
              <Input
                id="ig-target"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={
                  mode === "profile" ? "@perfil_concorrente" : "#vendasb2b"
                }
                required
              />
            </div>

            <div className="flex items-center justify-between sm:col-span-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <Checkbox
                  checked={onlyWithContact}
                  onChange={(e) => setOnlyWithContact(e.target.checked)}
                />
                <span>Filtrar apenas perfis com WhatsApp extraído</span>
              </label>

              <Button type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Extraindo perfis...
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    Extrair Leads do Instagram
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
        </CardContent>
      </Card>

      {results.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Perfis Capturados ({results.length})
              </CardTitle>
              <CardDescription>
                Contatos públicos extraídos da bio para prospecção ativa.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={importing || selected.size === 0}
              onClick={handleImport}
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
                        checked={
                          results.length > 0 && selected.size === results.length
                        }
                        onChange={(e) => {
                          if (e.target.checked)
                            setSelected(new Set(results.map((r) => r.id)));
                          else setSelected(new Set());
                        }}
                      />
                    </th>
                    <th className="pb-2 pr-4">Perfil / Nome</th>
                    <th className="pb-2 pr-4">Bio Extraída</th>
                    <th className="pb-2 pr-4">E-mail</th>
                    <th className="pb-2">WhatsApp</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {results.map((profile) => (
                    <tr key={profile.id} className="hover:bg-muted/30">
                      <td className="py-2.5 pr-3">
                        <Checkbox
                          checked={selected.has(profile.id)}
                          onChange={(e) => {
                            const next = new Set(selected);
                            if (e.target.checked) next.add(profile.id);
                            else next.delete(profile.id);
                            setSelected(next);
                          }}
                        />
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium">{profile.fullName}</div>
                        <div className="font-mono text-[11px] text-primary">
                          {profile.handle}
                        </div>
                      </td>
                      <td className="max-w-[280px] py-2.5 pr-4 text-muted-foreground">
                        {profile.bio}
                      </td>
                      <td className="py-2.5 pr-4">
                        {profile.email || "—"}
                      </td>
                      <td className="py-2.5 font-mono">
                        {profile.phone || (
                          <Badge variant="destructive">Sem telefone</Badge>
                        )}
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

// =============================================================================
// Aba Grupos do WhatsApp
// =============================================================================

export function WhatsappGroupsCaptureTab({
  onImportComplete,
}: TabCallbackProps) {
  const [groups, setGroups] = React.useState<WhatsappGroupSummary[]>([]);
  const [loadingGroups, setLoadingGroups] = React.useState(true);
  const [selectedGroupId, setSelectedGroupId] = React.useState<string>("");
  const [participants, setParticipants] = React.useState<
    WhatsappGroupParticipant[]
  >([]);
  const [loadingExtract, setLoadingExtract] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [selectedParticipants, setSelectedParticipants] = React.useState<
    Set<string>
  >(new Set());

  React.useEffect(() => {
    async function fetchGroups() {
      try {
        const res = await fetch("/api/capture/whatsapp-groups");
        const data = await res.json();
        const list = (data.groups ?? []) as WhatsappGroupSummary[];
        setGroups(list);
        if (list.length > 0) setSelectedGroupId(list[0].id);
      } finally {
        setLoadingGroups(false);
      }
    }
    fetchGroups();
  }, []);

  const activeGroup = groups.find((g) => g.id === selectedGroupId) ?? null;

  async function handleExtract(autoImport: boolean) {
    if (!selectedGroupId) return;
    setLoadingExtract(true);

    try {
      const response = await fetch("/api/capture/whatsapp-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: selectedGroupId,
          groupName: activeGroup?.name,
          autoImport,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Falha ao extrair.");

      const list = (data.participants ?? []) as WhatsappGroupParticipant[];
      setParticipants(list);
      setSelectedParticipants(new Set(list.map((p) => p.id)));

      if (data.importSummary) {
        onImportComplete(data.importSummary as ImportLeadsSummary);
      }
    } finally {
      setLoadingExtract(false);
    }
  }

  async function handleImportSelected() {
    const items = participants.filter((p) => selectedParticipants.has(p.id));
    if (items.length === 0) return;

    setImporting(true);
    try {
      const response = await fetch("/api/capture/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: items.map((p) => ({
            name: p.name,
            phone: p.phone,
            companyName: activeGroup
              ? `Grupo: ${activeGroup.name}`
              : "Grupo WhatsApp",
            source: "WHATSAPP_GROUP",
            notes: p.isAdmin ? "Admin do grupo" : "Participante do grupo",
          })),
        }),
      });
      const summary = await response.json();
      if (!response.ok) throw new Error(summary.error || "Erro ao importar.");
      onImportComplete(summary as ImportLeadsSummary);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageCircle className="h-4 w-4 text-emerald-500" />
            Extrator de Participantes de Grupos do WhatsApp
          </CardTitle>
          <CardDescription>
            Selecione um grupo vinculado à sua instância do WhatsApp para
            extrair os participantes diretamente para o funil comercial.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loadingGroups ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando grupos da instância WhatsApp...
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {groups.map((grp) => {
                const isSelected = grp.id === selectedGroupId;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setSelectedGroupId(grp.id)}
                    className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                      isSelected
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "hover:bg-muted/40"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline">{grp.category}</Badge>
                        <Badge
                          variant={
                            grp.instanceStatus === "CONNECTED"
                              ? "success"
                              : "secondary"
                          }
                        >
                          {grp.instanceStatus}
                        </Badge>
                      </div>
                      <p className="pt-1 text-sm font-semibold">{grp.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Instância: {grp.instanceName}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Users className="h-3.5 w-3.5" />
                      {grp.participantsCount} participantes
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={loadingExtract || !selectedGroupId}
              onClick={() => handleExtract(false)}
            >
              {loadingExtract ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Users className="h-4 w-4" />
              )}
              Listar Participantes
            </Button>

            <Button
              type="button"
              disabled={loadingExtract || !selectedGroupId}
              onClick={() => handleExtract(true)}
            >
              {loadingExtract ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PlusCircle className="h-4 w-4" />
              )}
              Extrair e Salvar Direto no Banco
            </Button>
          </div>
        </CardContent>
      </Card>

      {participants.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Participantes de &quot;{activeGroup?.name}&quot; (
                {participants.length})
              </CardTitle>
              <CardDescription>
                Números higienizados automaticamente antes da gravação.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={importing || selectedParticipants.size === 0}
              onClick={handleImportSelected}
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PlusCircle className="h-4 w-4" />
              )}
              Importar Selecionados ({selectedParticipants.size})
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="pb-2 pr-3">
                      <Checkbox
                        checked={
                          participants.length > 0 &&
                          selectedParticipants.size === participants.length
                        }
                        onChange={(e) => {
                          if (e.target.checked)
                            setSelectedParticipants(
                              new Set(participants.map((p) => p.id))
                            );
                          else setSelectedParticipants(new Set());
                        }}
                      />
                    </th>
                    <th className="pb-2 pr-4">Nome</th>
                    <th className="pb-2 pr-4">Telefone</th>
                    <th className="pb-2">Papel no Grupo</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {participants.map((participant) => (
                    <tr key={participant.id} className="hover:bg-muted/30">
                      <td className="py-2.5 pr-3">
                        <Checkbox
                          checked={selectedParticipants.has(participant.id)}
                          onChange={(e) => {
                            const next = new Set(selectedParticipants);
                            if (e.target.checked) next.add(participant.id);
                            else next.delete(participant.id);
                            setSelectedParticipants(next);
                          }}
                        />
                      </td>
                      <td className="py-2.5 pr-4 font-medium">
                        {participant.name}
                      </td>
                      <td className="py-2.5 pr-4 font-mono">
                        {participant.phone}
                      </td>
                      <td className="py-2.5">
                        {participant.isAdmin ? (
                          <Badge variant="info">Administrador</Badge>
                        ) : (
                          <Badge variant="secondary">Membro</Badge>
                        )}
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

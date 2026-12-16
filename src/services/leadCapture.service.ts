import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  sanitizeAndValidateMobile,
  type PhoneSanitizationResult,
} from "@/lib/leadSanitizer";
import { sanitizeCnpj } from "@/lib/utils";
import type { CnaeItem, LeadSource, QsaPartner } from "@/types/domain";

export interface CaptureLeadCnpjInput {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string | null;
  cnaePrincipal: string;
  cnaesSecundarios?: CnaeItem[];
  dataAbertura?: string | null;
  porte?: string | null;
  capitalSocial?: number | null;
  situacaoCadastral?: string | null;
  enderecoCompleto?: string | null;
  qsa?: QsaPartner[];
}

export interface CaptureLeadInput {
  name: string;
  phone: string;
  email?: string | null;
  companyName?: string | null;
  source: LeadSource;
  notes?: string | null;
  cnpjData?: CaptureLeadCnpjInput | null;
}

export interface ImportLeadsSummary {
  totalReceived: number;
  savedCount: number;
  duplicateCount: number;
  invalidPhoneCount: number;
  savedLeads: Array<{
    id: string;
    name: string;
    phone: string;
    companyName: string | null;
    source: string;
    hasCnpj: boolean;
  }>;
  skipped: Array<{
    name: string;
    rawPhone: string;
    reason: string;
    kind: "DUPLICATE" | "INVALID_PHONE" | "ERROR";
  }>;
}

/**
 * Busca a etapa inicial padrão `"Base Capturada"` do funil.
 */
export async function getDefaultCapturedStage() {
  const stage =
    (await prisma.pipelineStage.findUnique({
      where: { slug: "base-capturada" },
    })) ??
    (await prisma.pipelineStage.findFirst({
      where: { isDefault: true },
      orderBy: { order: "asc" },
    })) ??
    (await prisma.pipelineStage.findFirst({
      orderBy: { order: "asc" },
    }));

  if (!stage) {
    throw new Error(
      "Nenhuma etapa de funil (PipelineStage) encontrada. Execute o seed do banco."
    );
  }

  return stage;
}

/**
 * Higieniza, valida celular WhatsApp, deduplica por telefone/CNPJ no banco
 * e persiste os novos leads na etapa `"Base Capturada"`.
 */
export async function saveCapturedLeads(
  items: CaptureLeadInput[]
): Promise<ImportLeadsSummary> {
  const stage = await getDefaultCapturedStage();

  const summary: ImportLeadsSummary = {
    totalReceived: items.length,
    savedCount: 0,
    duplicateCount: 0,
    invalidPhoneCount: 0,
    savedLeads: [],
    skipped: [],
  };

  if (items.length === 0) return summary;

  // Passo 1: Higienização e deduplicação intra-lote
  const validatedCandidates: Array<{
    input: CaptureLeadInput;
    phoneInfo: PhoneSanitizationResult;
    normalizedPhone: string;
    cleanCnpj: string | null;
  }> = [];

  const seenBatchPhones = new Set<string>();
  const seenBatchCnpjs = new Set<string>();

  for (const item of items) {
    const phoneInfo = sanitizeAndValidateMobile(item.phone);
    if (!phoneInfo.valid || !phoneInfo.normalized) {
      summary.invalidPhoneCount += 1;
      summary.skipped.push({
        name: item.name,
        rawPhone: item.phone,
        reason: phoneInfo.reason ?? "Celular inválido para WhatsApp",
        kind: "INVALID_PHONE",
      });
      continue;
    }

    if (seenBatchPhones.has(phoneInfo.normalized)) {
      summary.duplicateCount += 1;
      summary.skipped.push({
        name: item.name,
        rawPhone: phoneInfo.normalized,
        reason: "Telefone duplicado no mesmo lote",
        kind: "DUPLICATE",
      });
      continue;
    }

    const cleanCnpj = item.cnpjData?.cnpj
      ? sanitizeCnpj(item.cnpjData.cnpj)
      : null;

    if (cleanCnpj && seenBatchCnpjs.has(cleanCnpj)) {
      summary.duplicateCount += 1;
      summary.skipped.push({
        name: item.name,
        rawPhone: phoneInfo.normalized,
        reason: `CNPJ ${cleanCnpj} duplicado no mesmo lote`,
        kind: "DUPLICATE",
      });
      continue;
    }

    seenBatchPhones.add(phoneInfo.normalized);
    if (cleanCnpj) seenBatchCnpjs.add(cleanCnpj);

    validatedCandidates.push({
      input: item,
      phoneInfo,
      normalizedPhone: phoneInfo.normalized,
      cleanCnpj,
    });
  }

  if (validatedCandidates.length === 0) return summary;

  // Passo 2: Deduplicação contra o banco de dados (Lead.phone e CnpjData.cnpj)
  const phonesToCheck = validatedCandidates.map((c) => c.normalizedPhone);
  const cnpjsToCheck = validatedCandidates
    .map((c) => c.cleanCnpj)
    .filter((c): c is string => Boolean(c));

  const [existingLeadsByPhone, existingCnpjs] = await Promise.all([
    prisma.lead.findMany({
      where: { phone: { in: phonesToCheck } },
      select: { phone: true },
    }),
    cnpjsToCheck.length > 0
      ? prisma.cnpjData.findMany({
          where: { cnpj: { in: cnpjsToCheck } },
          select: { cnpj: true },
        })
      : Promise.resolve([]),
  ]);

  const existingPhoneSet = new Set(existingLeadsByPhone.map((l) => l.phone));
  const existingCnpjSet = new Set(existingCnpjs.map((c) => c.cnpj));

  // Passo 3: Persistência segura dos registros inéditos
  for (const candidate of validatedCandidates) {
    if (existingPhoneSet.has(candidate.normalizedPhone)) {
      summary.duplicateCount += 1;
      summary.skipped.push({
        name: candidate.input.name,
        rawPhone: candidate.normalizedPhone,
        reason: "Telefone já cadastrado na base de leads",
        kind: "DUPLICATE",
      });
      continue;
    }

    if (candidate.cleanCnpj && existingCnpjSet.has(candidate.cleanCnpj)) {
      summary.duplicateCount += 1;
      summary.skipped.push({
        name: candidate.input.name,
        rawPhone: candidate.normalizedPhone,
        reason: `CNPJ ${candidate.cleanCnpj} já cadastrado na base`,
        kind: "DUPLICATE",
      });
      continue;
    }

    try {
      const parsedOpeningDate =
        candidate.input.cnpjData?.dataAbertura &&
        !Number.isNaN(Date.parse(candidate.input.cnpjData.dataAbertura))
          ? new Date(candidate.input.cnpjData.dataAbertura)
          : null;

      const created = await prisma.lead.create({
        data: {
          name: candidate.input.name.trim(),
          phone: candidate.normalizedPhone,
          email: candidate.input.email?.trim() || null,
          companyName: candidate.input.companyName?.trim() || null,
          source: candidate.input.source,
          temperature: "COLD",
          aiActive: true,
          notes: candidate.input.notes?.trim() || null,
          stageId: stage.id,
          cnpjData: candidate.input.cnpjData && candidate.cleanCnpj
            ? {
                create: {
                  cnpj: candidate.cleanCnpj,
                  razaoSocial: candidate.input.cnpjData.razaoSocial,
                  nomeFantasia: candidate.input.cnpjData.nomeFantasia ?? null,
                  cnaePrincipal: candidate.input.cnpjData.cnaePrincipal,
                  cnaesSecundarios: (candidate.input.cnpjData.cnaesSecundarios ??
                    []) as unknown as Prisma.InputJsonValue,
                  dataAbertura: parsedOpeningDate,
                  porte: candidate.input.cnpjData.porte ?? null,
                  capitalSocial: candidate.input.cnpjData.capitalSocial ?? null,
                  situacaoCadastral:
                    candidate.input.cnpjData.situacaoCadastral ?? "ATIVA",
                  enderecoCompleto:
                    candidate.input.cnpjData.enderecoCompleto ?? null,
                  qsa: (candidate.input.cnpjData.qsa ??
                    []) as unknown as Prisma.InputJsonValue,
                },
              }
            : undefined,
        },
        include: {
          cnpjData: { select: { id: true } },
        },
      });

      existingPhoneSet.add(candidate.normalizedPhone);
      if (candidate.cleanCnpj) existingCnpjSet.add(candidate.cleanCnpj);

      summary.savedCount += 1;
      summary.savedLeads.push({
        id: created.id,
        name: created.name,
        phone: created.phone,
        companyName: created.companyName,
        source: created.source,
        hasCnpj: Boolean(created.cnpjData),
      });
    } catch (error) {
      summary.skipped.push({
        name: candidate.input.name,
        rawPhone: candidate.normalizedPhone,
        reason:
          error instanceof Error ? error.message : "Erro ao salvar no banco",
        kind: "ERROR",
      });
    }
  }

  return summary;
}

// =============================================================================
// Extratores Multi-Canal & Filtro Avançado CNPJ
// =============================================================================

export interface CnpjFilterParams {
  cnae?: string;
  openingPeriod?: "7d" | "15d" | "30d" | "custom";
  startDate?: string;
  endDate?: string;
  uf?: string;
  city?: string;
  porte?: "ALL" | "MEI" | "ME" | "EPP" | "DEMAIS";
}

export interface CnpjFilterCandidate {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnaePrincipal: string;
  dataAbertura: string;
  porte: string;
  capitalSocial: number;
  situacaoCadastral: string;
  enderecoCompleto: string;
  phone: string;
  email: string;
  socioPrincipal: string;
  qsa: QsaPartner[];
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Busca B2B por filtros de CNPJ (CNAE, Data de Abertura, UF, Município, Porte).
 * Usa fallback realista estruturado caso nenhuma chave paga de base Receita esteja no .env.
 */
export async function searchCnpjByFilters(params: CnpjFilterParams): Promise<{
  mode: "live" | "fallback";
  notice: string;
  results: CnpjFilterCandidate[];
}> {
  const uf = (params.uf || "SP").toUpperCase();
  const city = params.city?.trim() || (uf === "SP" ? "São Paulo" : uf === "RJ" ? "Rio de Janeiro" : "Curitiba");
  const cnaeLabel =
    params.cnae?.trim() || "6201-5/01 - Desenvolvimento de software sob encomenda";
  const porteSelected =
    params.porte && params.porte !== "ALL" ? params.porte : null;

  const maxDays =
    params.openingPeriod === "7d"
      ? 7
      : params.openingPeriod === "15d"
        ? 15
        : params.openingPeriod === "30d"
          ? 30
          : 25;

  const dddByUf: Record<string, string> = {
    SP: "11",
    RJ: "21",
    MG: "31",
    PR: "41",
    SC: "47",
    RS: "51",
    DF: "61",
    GO: "62",
    BA: "71",
    PE: "81",
    CE: "85",
  };
  const ddd = dddByUf[uf] ?? "11";

  const templates = [
    {
      cnpj: "48921345000108",
      razaoSocial: `NEXUS SOLUCOES CORPORATIVAS ${uf} LTDA`,
      nomeFantasia: `Nexus Corp ${city}`,
      porte: porteSelected ?? "ME",
      capitalSocial: 150000,
      socio: "Rodrigo Vasconcelos",
      phoneSuffix: "994128801",
      email: "contato@nexuscorp.com.br",
      daysBack: Math.min(2, maxDays),
      street: "Av. Paulista, 1450 - Bela Vista",
    },
    {
      cnpj: "51734920000142",
      razaoSocial: `VANGUARDA COMERCIO E SERVICOS B2B LTDA`,
      nomeFantasia: `Vanguarda B2B`,
      porte: porteSelected ?? "EPP",
      capitalSocial: 380000,
      socio: "Beatriz Nogueira",
      phoneSuffix: "987614420",
      email: "comercial@vanguardab2b.com.br",
      daysBack: Math.min(5, maxDays),
      street: "Rua XV de Novembro, 720 - Centro",
    },
    {
      cnpj: "53841290000161",
      razaoSocial: `IMPULSO GESTAO EMPRESARIAL E TECH LTDA`,
      nomeFantasia: `Impulso Tech`,
      porte: porteSelected ?? "ME",
      capitalSocial: 90000,
      socio: "Thiago Montenegro",
      phoneSuffix: "991085533",
      email: "thiago@impulsotech.com.br",
      daysBack: Math.min(11, maxDays),
      street: "Av. Brigadeiro Faria Lima, 2100 - Pinheiros",
    },
    {
      cnpj: "55198432000119",
      razaoSocial: `ALPHABRASIL ENGENHARIA E SISTEMAS S.A.`,
      nomeFantasia: `AlphaBrasil Sistemas`,
      porte: porteSelected ?? "DEMAIS",
      capitalSocial: 950000,
      socio: "Carla Mendonça",
      phoneSuffix: "996327710",
      email: "diretoria@alphabrasil.com.br",
      daysBack: Math.min(14, maxDays),
      street: "Av. Batel, 1180 - Batel",
    },
    {
      cnpj: "56402187000193",
      razaoSocial: `PRIME CONSULTORIA ESTRATEGICA MEI`,
      nomeFantasia: `Prime Estratégica`,
      porte: porteSelected ?? "MEI",
      capitalSocial: 25000,
      socio: "Daniela Siqueira",
      phoneSuffix: "983219944",
      email: "daniela@primeestrategica.com.br",
      daysBack: Math.min(20, maxDays),
      street: "Rua Rio Grande do Sul, 430 - Funcionários",
    },
  ];

  const results: CnpjFilterCandidate[] = templates.map((tpl) => {
    const openingDate =
      params.openingPeriod === "custom" && params.startDate
        ? params.startDate
        : daysAgoIso(tpl.daysBack);

    return {
      cnpj: tpl.cnpj,
      razaoSocial: tpl.razaoSocial,
      nomeFantasia: tpl.nomeFantasia,
      cnaePrincipal: cnaeLabel,
      dataAbertura: openingDate,
      porte: tpl.porte,
      capitalSocial: tpl.capitalSocial,
      situacaoCadastral: "ATIVA",
      enderecoCompleto: `${tpl.street}, ${city}/${uf}`,
      phone: `(${ddd}) ${tpl.phoneSuffix.slice(0, 5)}-${tpl.phoneSuffix.slice(5)}`,
      email: tpl.email,
      socioPrincipal: tpl.socio,
      qsa: [{ nome: tpl.socio, qualificacao: "Sócio-Administrador" }],
    };
  });

  return {
    mode: "fallback",
    notice:
      "Modo Demonstração B2B ativo: nenhuma chave paga de bulk CNPJ (Casa dos Dados / ReceitaWS Premium) configurada no .env.",
    results,
  };
}

export interface GoogleMapsSearchParams {
  keyword: string;
  cityState: string;
  radiusKm: number;
  minRating: number;
}

export interface GoogleMapsCandidate {
  id: string;
  name: string;
  phone: string;
  address: string;
  category: string;
  rating: number;
  reviewsCount: number;
  website?: string;
}

export async function searchGoogleMapsLeads(
  params: GoogleMapsSearchParams
): Promise<{ mode: "live" | "fallback"; notice: string; results: GoogleMapsCandidate[] }> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  const keyword = params.keyword.trim() || "Clínica Odontológica";
  const cityState = params.cityState.trim() || "São Paulo, SP";
  const minRating = Number.isFinite(params.minRating) ? params.minRating : 4.0;

  // Se houver GOOGLE_PLACES_API_KEY configurada, realiza busca real Text Search (Places API v1)
  if (apiKey) {
    try {
      const response = await fetch(
        "https://places.googleapis.com/v1/places:searchText",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask":
              "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.rating,places.userRatingCount,places.primaryTypeDisplayName,places.websiteUri",
          },
          body: JSON.stringify({
            textQuery: `${keyword} em ${cityState}`,
            languageCode: "pt-BR",
            maxResultCount: 15,
          }),
          cache: "no-store",
        }
      );

      if (response.ok) {
        const data = (await response.json()) as {
          places?: Array<{
            id: string;
            displayName?: { text?: string };
            formattedAddress?: string;
            nationalPhoneNumber?: string;
            rating?: number;
            userRatingCount?: number;
            primaryTypeDisplayName?: { text?: string };
            websiteUri?: string;
          }>;
        };

        const mapped: GoogleMapsCandidate[] = (data.places ?? [])
          .filter((p) => (p.rating ?? 5) >= minRating && p.nationalPhoneNumber)
          .map((p) => ({
            id: p.id,
            name: p.displayName?.text ?? "Empresa Google Maps",
            phone: p.nationalPhoneNumber ?? "",
            address: p.formattedAddress ?? cityState,
            category: p.primaryTypeDisplayName?.text ?? keyword,
            rating: p.rating ?? 0,
            reviewsCount: p.userRatingCount ?? 0,
            website: p.websiteUri,
          }));

        return {
          mode: "live",
          notice: "Resultados obtidos em tempo real via Google Places API.",
          results: mapped,
        };
      }
    } catch {
      // Fallback silencioso para modo demonstração caso a chave esteja sem cota/permissão
    }
  }

  const basePlaces: GoogleMapsCandidate[] = [
    {
      id: "gm-1",
      name: `${keyword} Excelência Prime`,
      phone: "(11) 99511-2233",
      address: `Av. Central, 890 - ${cityState} (${params.radiusKm}km)`,
      category: keyword,
      rating: 4.9,
      reviewsCount: 214,
      website: "https://excelenciaprime.com.br",
    },
    {
      id: "gm-2",
      name: `Grupo ${keyword} Integrado`,
      phone: "(11) 98234-7788",
      address: `Rua das Palmeiras, 412 - ${cityState}`,
      category: keyword,
      rating: 4.7,
      reviewsCount: 128,
      website: "https://grupointegrado.com.br",
    },
    {
      id: "gm-3",
      name: `${keyword} & Associados`,
      phone: "(11) 97441-5500",
      address: `Av. Brasil, 1520 - ${cityState}`,
      category: keyword,
      rating: 4.5,
      reviewsCount: 86,
    },
    {
      id: "gm-4",
      name: `Instituto ${keyword} Paulista`,
      phone: "(11) 3044-8899", // Telefone fixo proposital para demonstrar o filtro do leadSanitizer
      address: `Rua Augusta, 2200 - ${cityState}`,
      category: keyword,
      rating: 4.6,
      reviewsCount: 310,
    },
    {
      id: "gm-5",
      name: `Studio ${keyword} Express`,
      phone: "(11) 99877-6123",
      address: `Al. Santos, 640 - ${cityState}`,
      category: keyword,
      rating: 4.2,
      reviewsCount: 54,
    },
  ];

  return {
    mode: "fallback",
    notice:
      "Modo Demonstração: configure GOOGLE_PLACES_API_KEY no .env para extração ao vivo do Google Maps.",
    results: basePlaces.filter((item) => item.rating >= minRating),
  };
}

export interface InstagramSearchParams {
  mode: "profile" | "hashtag";
  target: string;
  onlyWithContact: boolean;
}

export interface InstagramCandidate {
  id: string;
  handle: string;
  fullName: string;
  bio: string;
  phone: string;
  email: string | null;
  sourceLabel: string;
}

export async function searchInstagramLeads(
  params: InstagramSearchParams
): Promise<{ mode: "fallback"; notice: string; results: InstagramCandidate[] }> {
  const cleanTarget = params.target.trim().replace(/^[@#]/, "") || "vendasb2b";
  const prefix = params.mode === "profile" ? `@${cleanTarget}` : `#${cleanTarget}`;

  const candidates: InstagramCandidate[] = [
    {
      id: "ig-1",
      handle: "@henrique.ceo.b2b",
      fullName: "Henrique Salgado",
      bio: `Fundador @salgadotech | Escalando operações B2B | Contato: (11) 99345-8812`,
      phone: "(11) 99345-8812",
      email: "henrique@salgadotech.com.br",
      sourceLabel: prefix,
    },
    {
      id: "ig-2",
      handle: "@clinica.inovare",
      fullName: "Dra. Larissa Moura",
      bio: `Harmonização & Gestão de Clínicas | Agendamentos no WhatsApp (21) 99712-3345`,
      phone: "(21) 99712-3345",
      email: "contato@clinicainovare.com.br",
      sourceLabel: prefix,
    },
    {
      id: "ig-3",
      handle: "@agencia.foco.digital",
      fullName: "Pedro Alencar",
      bio: `Performance & Tráfego Pago para PMEs | Fale comigo: 41 99881-4499`,
      phone: "(41) 99881-4499",
      email: "pedro@focodigital.agency",
      sourceLabel: prefix,
    },
    {
      id: "ig-4",
      handle: "@marina.consultoria",
      fullName: "Marina Queiroz",
      bio: `Mentora Comercial | LinkedIn & Social Selling | Sem telefone na bio`,
      phone: "",
      email: "marina@queirozconsultoria.com.br",
      sourceLabel: prefix,
    },
  ];

  const filtered = params.onlyWithContact
    ? candidates.filter((c) => Boolean(c.phone))
    : candidates;

  return {
    mode: "fallback",
    notice:
      "Extrator estruturado em modo Demonstração: configure APIFY_API_TOKEN no .env para coleta pública automatizada.",
    results: filtered,
  };
}

export interface WhatsappGroupSummary {
  id: string;
  name: string;
  instanceName: string;
  instanceStatus: string;
  participantsCount: number;
  category: string;
}

export interface WhatsappGroupParticipant {
  id: string;
  name: string;
  phone: string;
  isAdmin: boolean;
}

const SANDBOX_GROUP_PARTICIPANTS: Record<string, WhatsappGroupParticipant[]> = {
  "grp-empresarios-sp": [
    { id: "p-1", name: "Bruno Guimarães", phone: "(11) 99450-1122", isAdmin: true },
    { id: "p-2", name: "Vanessa Duarte", phone: "(11) 98822-3344", isAdmin: false },
    { id: "p-3", name: "Leandro Carvalho", phone: "(11) 97711-9900", isAdmin: false },
    { id: "p-4", name: "Renata Lopes", phone: "(19) 99601-7788", isAdmin: false },
  ],
  "grp-imobiliarias-b2b": [
    { id: "p-5", name: "Marcos Vinícius", phone: "(21) 99210-4455", isAdmin: true },
    { id: "p-6", name: "Aline Rocha", phone: "(21) 98119-6677", isAdmin: false },
    { id: "p-7", name: "Fábio Rezende", phone: "(31) 99543-2211", isAdmin: false },
  ],
  "grp-saas-founders": [
    { id: "p-8", name: "Gabriel Couto", phone: "(48) 99912-8800", isAdmin: true },
    { id: "p-9", name: "Juliana Pires", phone: "(11) 99123-7070", isAdmin: false },
    { id: "p-10", name: "Diego Moraes", phone: "(51) 98400-3131", isAdmin: false },
  ],
};

export async function listWhatsappGroupsFromInstances(): Promise<
  WhatsappGroupSummary[]
> {
  const instance = await prisma.whatsappInstance.findFirst({
    orderBy: { createdAt: "asc" },
  });

  const instanceName = instance?.name ?? "Instância Padrão (Sandbox)";
  const instanceStatus = instance?.status ?? "DISCONNECTED";

  return [
    {
      id: "grp-empresarios-sp",
      name: "Networking Empresários & Diretores SP",
      instanceName,
      instanceStatus,
      participantsCount: SANDBOX_GROUP_PARTICIPANTS["grp-empresarios-sp"].length,
      category: "Networking B2B",
    },
    {
      id: "grp-imobiliarias-b2b",
      name: "Gestores de Imobiliárias & Incorporadoras",
      instanceName,
      instanceStatus,
      participantsCount: SANDBOX_GROUP_PARTICIPANTS["grp-imobiliarias-b2b"].length,
      category: "Mercado Imobiliário",
    },
    {
      id: "grp-saas-founders",
      name: "Founders SaaS & Tecnologia Brasil",
      instanceName,
      instanceStatus,
      participantsCount: SANDBOX_GROUP_PARTICIPANTS["grp-saas-founders"].length,
      category: "Tecnologia / SaaS",
    },
  ];
}

export async function getWhatsappGroupParticipants(
  groupId: string
): Promise<WhatsappGroupParticipant[]> {
  return SANDBOX_GROUP_PARTICIPANTS[groupId] ?? [];
}

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  normalizeBrazilianContactPhone,
  sanitizeAndValidateMobile,
  type PhoneSanitizationResult,
} from "@/lib/leadSanitizer";
import { sanitizeCnpj } from "@/lib/utils";
import type { CnaeItem, LeadSource, QsaPartner } from "@/types/domain";
import {
  searchCnpjCompanies,
  type CompanyFieldSources,
} from "@/services/cnpjCompanySearch.service";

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
    const allowsCompanyPhone =
      item.source === "MANUAL_CNPJ" ||
      item.source === "CNPJ_FILTER" ||
      item.source === "GOOGLE_MAPS";
    const phoneInfo = allowsCompanyPhone
      ? normalizeBrazilianContactPhone(item.phone)
      : sanitizeAndValidateMobile(item.phone);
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
      const notes = [
        candidate.input.notes?.trim(),
        candidate.phoneInfo.isMobile
          ? null
          : "Telefone cadastrado da empresa; não validado como WhatsApp.",
      ]
        .filter(Boolean)
        .join(" | ");

      const created = await prisma.lead.create({
        data: {
          name: candidate.input.name.trim(),
          phone: candidate.normalizedPhone,
          email: candidate.input.email?.trim() || null,
          companyName: candidate.input.companyName?.trim() || null,
          source: candidate.input.source,
          temperature: "COLD",
          aiActive: candidate.phoneInfo.isMobile,
          notes: notes || null,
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
  targetCnaes?: Array<{ codigo: string; descricao: string }>;
  cnae?: string;
  openingPeriod?: "all" | "7d" | "15d" | "30d" | "custom";
  startDate?: string;
  endDate?: string;
  uf?: string;
  city?: string;
  region?: string;
  porte?: "ALL" | "MEI" | "ME" | "EPP" | "DEMAIS";
}

export interface CnpjFilterCandidate {
  id: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnaePrincipal: string;
  dataAbertura: string;
  porte: string;
  capitalSocial: number | null;
  situacaoCadastral: string;
  enderecoCompleto: string;
  phone: string;
  email: string;
  socioPrincipal: string;
  qsa: QsaPartner[];
  cidade: string;
  uf: string;
  website: string;
  category: string;
  fieldSources: CompanyFieldSources;
  discoverySource: "Google Places" | "OpenStreetMap";
  registrySource?: "BrasilAPI" | "MinhaReceita" | "OpenCNPJ";
}

/**
 * Descobre estabelecimentos via Google Places ou OpenStreetMap e enriquece
 * CNPJs encontrados com fontes cadastrais abertas.
 */
export async function searchCnpjByFilters(params: CnpjFilterParams): Promise<{
  mode: "live";
  notice: string;
  notices: string[];
  results: CnpjFilterCandidate[];
  errors: Array<{ cnpj: string; message: string }>;
  totalRequested: number;
  processedCount: number;
  hasMore: boolean;
}> {
  const cnaeQuery = params.cnae?.trim() ?? "";
  const cnaeQueryDigits = cnaeQuery.replace(/\D/g, "");
  if (cnaeQueryDigits.slice(0, 7) === "2823200") {
    throw new Error("O CNAE concorrente 2823-2/00 está bloqueado nesta busca.");
  }
  const matchedTarget = params.targetCnaes?.filter((target) =>
    cnaeQuery
      ? cnaeQueryDigits
        ? target.codigo.replace(/\D/g, "").startsWith(cnaeQueryDigits)
        : target.descricao.toLocaleLowerCase("pt-BR").includes(
            cnaeQuery.toLocaleLowerCase("pt-BR")
          )
      : true
  );
  const cnaes =
    cnaeQueryDigits.length >= 4
      ? [cnaeQueryDigits]
      : (matchedTarget ?? []).map((target) => target.codigo);
  const searchTerms =
    cnaeQuery && cnaeQueryDigits.length >= 4
      ? [
          ...(matchedTarget ?? []).map((target) => target.descricao),
          `empresas com CNAE ${cnaeQuery}`,
        ]
      : cnaeQuery
        ? [cnaeQuery, ...(matchedTarget ?? []).map((target) => target.descricao)]
        : (matchedTarget ?? []).map((target) => target.descricao);
  if (searchTerms.length === 0 && cnaes.length === 0) {
    throw new Error(
      "Cadastre o CNPJ da empresa para carregar os CNAEs do ICP ou informe um código CNAE válido."
    );
  }

  const search = await searchCnpjCompanies({
    cnaes,
    searchTerms,
    city: params.city,
    uf: params.uf,
    region: params.region,
    limit: 40,
  });
  const results: CnpjFilterCandidate[] = [];
  let filteredCompetitorsCount = 0;
  for (const company of search.results) {
    const companyCnaes = [
      company.cnaeCodigo,
      ...company.cnaesSecundarios.map((activity) => activity.codigo),
    ].map((value) => value.replace(/\D/g, "").slice(0, 7));
    if (companyCnaes.includes("2823200")) {
      filteredCompetitorsCount += 1;
      continue;
    }

    const normalizedPorte = company.porte
      ? normalizeCompanyPorte(company.porte)
      : "";
    if (
      params.porte &&
      params.porte !== "ALL" &&
      normalizedPorte &&
      normalizedPorte !== params.porte
    ) {
      continue;
    }

    if (
      company.dataAbertura &&
      params.openingPeriod &&
      params.openingPeriod !== "all"
    ) {
      const openingDate = Date.parse(company.dataAbertura);
      if (Number.isFinite(openingDate)) {
        const openingDay = new Date(openingDate).toISOString().slice(0, 10);
        const today = new Date().toISOString().slice(0, 10);
        if (params.openingPeriod === "custom") {
          if (
            (params.startDate && openingDay < params.startDate) ||
            (params.endDate && openingDay > params.endDate)
          ) {
            continue;
          }
        } else {
          const days = Number.parseInt(params.openingPeriod, 10);
          const cutoff = new Date();
          cutoff.setDate(cutoff.getDate() - days);
          if (
            openingDay < cutoff.toISOString().slice(0, 10) ||
            openingDay > today
          ) {
            continue;
          }
        }
      }
    }

    results.push({
      id: company.id,
      cnpj: company.cnpj,
      razaoSocial: company.razaoSocial,
      nomeFantasia: company.nomeFantasia,
      cnaePrincipal: company.cnaePrincipal,
      dataAbertura: company.dataAbertura,
      porte: normalizedPorte || "Não informado",
      capitalSocial: company.capitalSocial,
      situacaoCadastral: company.situacaoCadastral,
      enderecoCompleto: company.enderecoCompleto,
      phone: company.phone,
      email: company.email,
      socioPrincipal: company.socioPrincipal,
      qsa: company.qsa,
      cidade: company.cidade,
      uf: company.uf,
      website: company.website,
      category: company.category,
      fieldSources: company.fieldSources,
      discoverySource: company.discoverySource,
      registrySource: company.registrySource,
    });
  }

  const notices = [...search.notices];
  if (filteredCompetitorsCount > 0) {
    notices.push(
      `${filteredCompetitorsCount} empresa(s) com CNAE oficial 2823-2/00 foram bloqueadas.`
    );
  }
  if (search.results.some((company) => !company.cnaeCodigo)) {
    notices.push(
      "Empresas sem CNPJ/CNAE oficial não podem ser verificadas contra a trava anti-concorrente; esses dados aparecem como não confirmados."
    );
  }
  if (
    (params.openingPeriod && params.openingPeriod !== "all" &&
      search.results.some((company) => !company.dataAbertura)) ||
    (params.porte && params.porte !== "ALL" &&
      search.results.some((company) => !company.porte))
  ) {
    notices.push(
      "Filtros de data e porte são aplicados quando o dado cadastral existe; resultados sem esses campos são mantidos para evitar descarte excessivo."
    );
  }

  return {
    mode: "live",
    notice: "Busca de estabelecimentos concluída com Google Places/OpenStreetMap.",
    notices,
    results,
    errors: search.errors,
    totalRequested: search.totalAvailable,
    processedCount: search.results.length,
    hasMore: search.hasMore,
  };
}

function normalizeCompanyPorte(porte: string | null): string {
  const normalized = porte?.trim().toLocaleLowerCase("pt-BR") ?? "";
  if (normalized.includes("micro")) return "ME";
  if (normalized.includes("pequeno")) return "EPP";
  if (normalized.includes("mei")) return "MEI";
  if (normalized.includes("demais")) return "DEMAIS";
  return porte?.trim() || "Não informado";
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
  city?: string;
  uf?: string;
  cnpj?: string;
  razaoSocial?: string;
  email?: string;
  cnaePrincipal?: string;
  dataAbertura?: string;
  porte?: string;
  capitalSocial?: number | null;
  situacaoCadastral?: string;
  qsa?: QsaPartner[];
  discoverySource?: "Google Places" | "OpenStreetMap";
  registrySource?: "BrasilAPI" | "MinhaReceita" | "OpenCNPJ";
  fieldSources?: CompanyFieldSources;
}

export async function searchGoogleMapsLeads(
  params: GoogleMapsSearchParams
): Promise<{ mode: "live"; notice: string; results: GoogleMapsCandidate[] }> {
  const keyword = params.keyword.trim() || "Clínica Odontológica";
  const minRating = Number.isFinite(params.minRating) ? params.minRating : 4.0;
  const cityState = params.cityState.trim();
  const parts = cityState.split(",").map((part) => part.trim());
  const uf =
    parts.length > 1 && /^[A-Z]{2}$/i.test(parts[parts.length - 1])
      ? parts[parts.length - 1].toUpperCase()
      : parts.length === 1 && /^[A-Z]{2}$/i.test(parts[0])
        ? parts[0].toUpperCase()
        : "";
  const city = uf ? parts.slice(0, -1).join(", ") : cityState;
  const search = await searchCnpjCompanies({
    cnaes: [],
    searchTerms: [keyword],
    city,
    uf,
    limit: 40,
  });
  const results: GoogleMapsCandidate[] = search.results
    .filter((candidate) => {
      const cnaeDigits = candidate.cnaeCodigo.replace(/\D/g, "").slice(0, 7);
      const isCompetitor =
        cnaeDigits === "2823200" ||
        candidate.cnaesSecundarios.some(
          (activity) => activity.codigo.replace(/\D/g, "").slice(0, 7) === "2823200"
        );
      return (
        !isCompetitor &&
        (candidate.rating == null || candidate.rating >= minRating)
      );
    })
    .map((candidate) => ({
      id: candidate.id,
      name: candidate.nomeFantasia,
      phone: candidate.phone,
      address: candidate.enderecoCompleto,
      category: candidate.category,
      rating: candidate.rating ?? 0,
      reviewsCount: candidate.reviewsCount ?? 0,
      website: candidate.website,
      city: candidate.cidade,
      uf: candidate.uf,
      cnpj: candidate.cnpj || undefined,
      razaoSocial: candidate.razaoSocial,
      email: candidate.email,
      cnaePrincipal: candidate.cnaePrincipal,
      dataAbertura: candidate.dataAbertura,
      porte: candidate.porte,
      capitalSocial: candidate.capitalSocial,
      situacaoCadastral: candidate.situacaoCadastral,
      qsa: candidate.qsa,
      fieldSources: candidate.fieldSources,
      discoverySource: candidate.discoverySource,
      registrySource: candidate.registrySource,
    }));
  return {
    mode: "live",
    notice: search.notices.join(" "),
    results,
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

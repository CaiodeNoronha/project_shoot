import { prisma } from "@/lib/prisma";
import { normalizeBrazilianContactPhone } from "@/lib/leadSanitizer";
import { sanitizeCnpj } from "@/lib/utils";
import { searchCnpjCompanies } from "@/services/cnpjCompanySearch.service";
import {
  extractManagingPartnerFirstName,
  getActiveBusinessProfile,
  NORONHA_DEFAULT_ICP_TARGETS,
  type IcpDiscoveredCompany,
  type IcpDiscoveryFilters,
  type IcpDiscoveryResponse,
} from "@/services/icpIntelligence.service";

const NORONHA_CNAE_DIGITS = "2823200";

function normalizeCnaeDigits(cnae: string | null | undefined): string {
  return (cnae ?? "").replace(/\D/g, "").slice(0, 7);
}

function mapPorte(rawPorte: string): IcpDiscoveredCompany["porte"] {
  const porte = rawPorte.toUpperCase();
  if (!porte) return "Não informado";
  if (porte.includes("MEI")) return "MEI";
  if (porte.includes("EPP") || porte.includes("PEQUENO")) return "EPP";
  if (porte.includes("MICRO")) return "ME";
  return "DEMAIS";
}

function calculateAgeDays(openingDate: string): number | null {
  if (!openingDate) return null;
  const timestamp = Date.parse(openingDate);
  if (!Number.isFinite(timestamp)) return null;
  return Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
}

export async function discoverIcpCompatibleLeads(
  filters: IcpDiscoveryFilters,
  location: { city?: string; uf?: string; region?: string }
): Promise<IcpDiscoveryResponse> {
  const profile = await getActiveBusinessProfile();
  if (!profile) {
    throw new Error(
      "Informe primeiro o CNPJ da Noronha Refrigeração na seção 'Meu CNPJ & Inteligência de ICP' em Agente de IA."
    );
  }

  const isNoronhaProfile =
    normalizeCnaeDigits(profile.cnaeCodigo) === NORONHA_CNAE_DIGITS;
  const targets = [
    ...profile.icpTargetCnaes,
    ...(isNoronhaProfile ? NORONHA_DEFAULT_ICP_TARGETS : []),
  ].filter(
    (target, index, all) =>
      all.findIndex(
        (candidate) =>
          normalizeCnaeDigits(candidate.codigo) ===
          normalizeCnaeDigits(target.codigo)
      ) === index
  );
  const cnaes = targets.map((target) => target.codigo);
  if (cnaes.length === 0) {
    throw new Error(
      "O perfil da empresa não tem CNAEs-alvo configurados para a busca automática."
    );
  }

  const search = await searchCnpjCompanies({
    cnaes,
    searchTerms: targets.map((target) => target.descricao),
    city: location.city,
    uf: location.uf,
    region: location.region,
    limit: 40,
  });
  const [existingPhones, existingCnpjs] = await Promise.all([
    prisma.lead.findMany({ select: { phone: true } }),
    prisma.cnpjData.findMany({ select: { cnpj: true } }),
  ]);
  const phoneSet = new Set(existingPhones.map((lead) => lead.phone));
  const cnpjSet = new Set(existingCnpjs.map((company) => company.cnpj));
  const companies: IcpDiscoveredCompany[] = [];
  let filteredCompetitorsCount = 0;
  let filteredDuplicatesCount = 0;
  const notices = [...search.notices];

  for (const candidate of search.results) {
    const candidateCnaes = [
      candidate.cnaeCodigo,
      ...candidate.cnaesSecundarios.map((item) => item.codigo),
    ]
      .map(normalizeCnaeDigits)
      .filter(Boolean);
    const primaryCnae = normalizeCnaeDigits(candidate.cnaeCodigo);
    const isNoronhaCompetitor = candidateCnaes.includes(NORONHA_CNAE_DIGITS);
    const isProfileCompetitor =
      Boolean(profile.cnaeCodigo) &&
      candidateCnaes.includes(normalizeCnaeDigits(profile.cnaeCodigo));
    const isCompetitor = isNoronhaCompetitor || isProfileCompetitor;

    if (
      isNoronhaCompetitor ||
      (filters.antiCompetitor && isProfileCompetitor)
    ) {
      filteredCompetitorsCount += 1;
      continue;
    }

    const matchedTargetIndex = targets.findIndex((target) =>
      candidateCnaes.some(
        (cnae) =>
          cnae === normalizeCnaeDigits(target.codigo)
      )
    );
    const target = matchedTargetIndex >= 0 ? targets[matchedTargetIndex] : null;

    const porte = mapPorte(candidate.porte);
    if (
      filters.porte !== "ALL" &&
      porte !== "Não informado" &&
      porte !== filters.porte
    ) {
      continue;
    }

    const ageDays = calculateAgeDays(candidate.dataAbertura);
    if (
      (filters.moment === "RECENT_90D" &&
        ageDays !== null &&
        ageDays > 90) ||
      (filters.moment === "CONSOLIDATED_1Y" &&
        ageDays !== null &&
        ageDays < 365)
    ) {
      continue;
    }

    const phone = normalizeBrazilianContactPhone(candidate.phone);
    const normalizedWhatsapp =
      phone.isMobile && phone.normalized ? phone.normalized : null;
    const cleanCnpj = candidate.cnpj ? sanitizeCnpj(candidate.cnpj) : "";
    const isDuplicate =
      Boolean(cleanCnpj && cnpjSet.has(cleanCnpj)) ||
      Boolean(phone.normalized && phoneSet.has(phone.normalized));
    if (filters.antiDuplicate && isDuplicate) {
      filteredDuplicatesCount += 1;
      continue;
    }

    const partnerInfo = extractManagingPartnerFirstName(
      candidate.qsa,
      candidate.socioPrincipal || candidate.nomeFantasia
    );
    const fitScore = Math.max(
      70,
      matchedTargetIndex >= 0 ? 96 - matchedTargetIndex * 4 : 70
    );
    const dateLabel =
      ageDays === null
        ? "Data não informada"
        : ageDays <= 90
          ? "Recém-aberta (< 90 dias)"
          : "Consolidada (+1 ano)";

    companies.push({
      id: candidate.id,
      cnpj: candidate.cnpj,
      razaoSocial: candidate.razaoSocial,
      nomeFantasia: candidate.nomeFantasia,
      cnaeCodigo: candidate.cnaeCodigo,
      cnaePrincipal: candidate.cnaePrincipal,
      porte,
      dataAbertura: candidate.dataAbertura,
      ageDays: ageDays ?? 0,
      momentLabel: dateLabel,
      capitalSocial: candidate.capitalSocial ?? 0,
      situacaoCadastral: candidate.situacaoCadastral,
      enderecoCompleto: candidate.enderecoCompleto,
      cidade: candidate.cidade,
      uf: candidate.uf,
      email: candidate.email,
      qsa: candidate.qsa,
      managingPartnerFullName: partnerInfo.fullName,
      partnerFirstName: partnerInfo.firstName,
      rawPhone: phone.formatted ?? candidate.phone,
      normalizedWhatsapp,
      phoneStatus: normalizedWhatsapp
        ? "MOBILE_FORMAT_VALIDATED"
        : "LANDLINE_ACCOUNTANT",
      phoneStatusLabel: normalizedWhatsapp
        ? "Celular encontrado; WhatsApp não verificado"
        : candidate.phone
          ? "Telefone empresarial; não validado como WhatsApp"
          : "Sem telefone cadastrado",
      fitScore,
      fitJustification: target
        ? `Encontrada pela atividade compatível com ${target.codigo} (${target.descricao}). ${target.motivo}`
        : candidate.cnaeCodigo
          ? `Encontrada por busca de estabelecimento; CNAE cadastral ${candidate.cnaePrincipal} não correspondeu a um CNAE-alvo configurado.`
          : `Encontrada por busca de estabelecimento compatível com o nicho; CNAE oficial não disponível para confirmação.`,
      personalizedOpener: profile.approachTrigger
        .replace(/\{\{\s*nome\s*\}\}/gi, partnerInfo.firstName)
        .replace(/\{\{\s*empresa\s*\}\}/gi, candidate.nomeFantasia),
      isCompetitor,
      isDuplicate,
      fieldSources: candidate.fieldSources,
      discoverySource: candidate.discoverySource,
      registrySource: candidate.registrySource,
      website: candidate.website,
    });
  }

  if (search.results.some((candidate) => !candidate.cnaeCodigo)) {
    notices.push(
      "A trava bloqueia o CNAE 2823-2/00 e o CNAE próprio quando identificados. Estabelecimentos sem CNPJ/CNAE oficial não podem ser verificados cadastralmente."
    );
  }

  companies.sort((a, b) => b.fitScore - a.fitScore);

  return {
    profile: { ...profile, icpTargetCnaes: targets },
    companies,
    lookupErrors: search.errors,
    notices,
    totalAvailable: search.totalAvailable,
    hasMore: search.hasMore,
    stats: {
      totalEvaluated: search.results.length,
      compatibleCount: companies.length,
      filteredCompetitorsCount,
      filteredDuplicatesCount,
    },
  };
}

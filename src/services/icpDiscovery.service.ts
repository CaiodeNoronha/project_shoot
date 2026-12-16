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
  location: { city?: string; uf?: string }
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
    city: location.city || profile.cidade,
    uf: location.uf || profile.uf,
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

  for (const candidate of search.results) {
    const primaryCnae = normalizeCnaeDigits(candidate.cnaeCodigo);
    const isNoronhaCompetitor = primaryCnae === NORONHA_CNAE_DIGITS;
    const isProfileCompetitor =
      Boolean(profile.cnaeCodigo) &&
      primaryCnae === normalizeCnaeDigits(profile.cnaeCodigo);
    const isCompetitor = isNoronhaCompetitor || isProfileCompetitor;

    if (
      isNoronhaCompetitor ||
      (filters.antiCompetitor && isProfileCompetitor)
    ) {
      filteredCompetitorsCount += 1;
      continue;
    }

    const matchedTargetIndex = targets.findIndex((target) =>
      [candidate.cnaeCodigo, ...candidate.cnaesSecundarios.map((item) => item.codigo)].some(
        (cnae) =>
          normalizeCnaeDigits(cnae) === normalizeCnaeDigits(target.codigo)
      )
    );
    const target = targets[Math.max(0, matchedTargetIndex)];

    const porte = mapPorte(candidate.porte);
    if (filters.porte !== "ALL" && porte !== filters.porte) continue;

    const ageDays = calculateAgeDays(candidate.dataAbertura);
    if (
      (filters.moment === "RECENT_90D" &&
        (ageDays === null || ageDays > 90)) ||
      (filters.moment === "CONSOLIDATED_1Y" &&
        (ageDays === null || ageDays < 365))
    ) {
      continue;
    }

    const phone = normalizeBrazilianContactPhone(candidate.phone);
    const normalizedWhatsapp =
      phone.isMobile && phone.normalized ? phone.normalized : null;
    const isDuplicate =
      cnpjSet.has(sanitizeCnpj(candidate.cnpj)) ||
      Boolean(phone.normalized && phoneSet.has(phone.normalized));
    if (filters.antiDuplicate && isDuplicate) {
      filteredDuplicatesCount += 1;
      continue;
    }

    const partnerInfo = extractManagingPartnerFirstName(
      candidate.qsa,
      candidate.socioPrincipal
    );
    const fitScore = Math.max(
      70,
      96 - Math.max(0, matchedTargetIndex) * 4
    );
    const dateLabel =
      ageDays === null
        ? "Data não informada"
        : ageDays <= 90
          ? "Recém-aberta (< 90 dias)"
          : "Consolidada (+1 ano)";

    companies.push({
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
        : "Encontrada pela consulta automática de CNAEs-alvo do perfil.",
      personalizedOpener: profile.approachTrigger
        .replace(/\{\{\s*nome\s*\}\}/gi, partnerInfo.firstName)
        .replace(/\{\{\s*empresa\s*\}\}/gi, candidate.nomeFantasia),
      isCompetitor,
      isDuplicate,
    });
  }

  companies.sort((a, b) => b.fitScore - a.fitScore);

  return {
    profile: { ...profile, icpTargetCnaes: targets },
    companies,
    lookupErrors: search.errors,
    notices: search.notices,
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

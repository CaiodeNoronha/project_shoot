import { prisma } from "@/lib/prisma";
import {
  extractCnpjsFromBatch,
  normalizeBrazilianContactPhone,
} from "@/lib/leadSanitizer";
import { sanitizeCnpj } from "@/lib/utils";
import {
  lookupCnpjFromBrasilApi,
  type EnrichedCnpjResult,
} from "@/services/brasilApi.service";
import {
  extractManagingPartnerFirstName,
  getActiveBusinessProfile,
  type IcpDiscoveredCompany,
  type IcpDiscoveryFilters,
  type IcpDiscoveryResponse,
} from "@/services/icpIntelligence.service";

const NORONHA_CNAE_DIGITS = "2823200";
const MAX_CNPJS_PER_REQUEST = 20;

function normalizeCnaeDigits(cnae: string | null | undefined): string {
  return (cnae ?? "").replace(/\D/g, "").slice(0, 7);
}

function mapPorte(rawPorte: string | null): IcpDiscoveredCompany["porte"] {
  const porte = (rawPorte ?? "").toUpperCase();
  if (porte.includes("MEI")) return "MEI";
  if (porte.includes("EPP") || porte.includes("PEQUENO")) return "EPP";
  if (porte.includes("ME") || porte.includes("MICRO")) return "ME";
  return "DEMAIS";
}

function calculateAgeDays(openingDate: string | null): number | null {
  if (!openingDate) return null;
  const timestamp = Date.parse(openingDate);
  if (!Number.isFinite(timestamp)) return null;
  return Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
}

export async function discoverIcpCompatibleLeads(
  filters: IcpDiscoveryFilters,
  cnpjsText: string
): Promise<IcpDiscoveryResponse> {
  const profile = await getActiveBusinessProfile();
  if (!profile) {
    throw new Error(
      "Configure primeiro o seu CNPJ na seção 'Meu CNPJ & Inteligência de ICP' em Agente de IA."
    );
  }

  const { validCnpjs, invalidEntries } = extractCnpjsFromBatch(cnpjsText);
  const cnpjs = validCnpjs.slice(0, MAX_CNPJS_PER_REQUEST);
  const truncatedCount = Math.max(0, validCnpjs.length - cnpjs.length);
  const [existingPhones, existingCnpjs] = await Promise.all([
    prisma.lead.findMany({ select: { phone: true } }),
    prisma.cnpjData.findMany({ select: { cnpj: true } }),
  ]);
  const phoneSet = new Set(existingPhones.map((lead) => lead.phone));
  const cnpjSet = new Set(existingCnpjs.map((company) => company.cnpj));
  const companies: IcpDiscoveredCompany[] = [];
  const lookupErrors: Array<{ cnpj: string; message: string }> = [];
  let filteredCompetitorsCount = 0;
  let filteredDuplicatesCount = 0;
  let processedCount = 0;

  for (const cnpj of cnpjs) {
    let company: EnrichedCnpjResult;
    try {
      company = await lookupCnpjFromBrasilApi(cnpj);
      processedCount += 1;
    } catch (error) {
      lookupErrors.push({
        cnpj,
        message:
          error instanceof Error ? error.message : "Falha na consulta pública.",
      });
      continue;
    }

    const companyCnaes = [
      company.cnaeCodigo,
      ...company.cnaesSecundarios.map((item) => item.codigo),
    ];
    const hasNoronhaCnae = companyCnaes.some(
      (cnae) => normalizeCnaeDigits(cnae) === NORONHA_CNAE_DIGITS
    );
    const hasOwnCnae =
      Boolean(profile.cnaeCodigo) &&
      companyCnaes.some(
        (cnae) =>
          normalizeCnaeDigits(cnae) ===
          normalizeCnaeDigits(profile.cnaeCodigo)
      );

    if (hasNoronhaCnae || (filters.antiCompetitor && hasOwnCnae)) {
      filteredCompetitorsCount += 1;
      continue;
    }

    const matchedTargetIndex = profile.icpTargetCnaes.findIndex((target) =>
      companyCnaes.some(
        (cnae) =>
          normalizeCnaeDigits(cnae) === normalizeCnaeDigits(target.codigo)
      )
    );
    if (matchedTargetIndex < 0) continue;

    const porte = mapPorte(company.porte);
    if (filters.porte !== "ALL" && porte !== filters.porte) continue;

    const ageDays = calculateAgeDays(company.dataAbertura);
    if (
      (filters.moment === "RECENT_90D" &&
        (ageDays === null || ageDays > 90)) ||
      (filters.moment === "CONSOLIDATED_1Y" &&
        (ageDays === null || ageDays < 365))
    ) {
      continue;
    }

    const phone = company.mobileValidation.valid
      ? company.mobileValidation
      : company.rawPhones
          .map((rawPhone) => normalizeBrazilianContactPhone(rawPhone))
          .find((result) => result.valid) ?? null;
    const normalizedWhatsapp =
      phone?.isMobile && phone.normalized ? phone.normalized : null;
    const isDuplicate =
      cnpjSet.has(sanitizeCnpj(cnpj)) ||
      Boolean(phone?.normalized && phoneSet.has(phone.normalized));
    if (filters.antiDuplicate && isDuplicate) {
      filteredDuplicatesCount += 1;
      continue;
    }

    const partnerInfo = extractManagingPartnerFirstName(
      company.qsa,
      company.primaryContactName
    );
    const nomeFantasia =
      company.nomeFantasia || company.razaoSocial || `Empresa ${cnpj}`;
    const target = profile.icpTargetCnaes[matchedTargetIndex];
    const phoneStatus = normalizedWhatsapp
      ? "MOBILE_FORMAT_VALIDATED"
      : "LANDLINE_ACCOUNTANT";
    const phoneStatusLabel = normalizedWhatsapp
      ? "Celular cadastrado (WhatsApp não verificado)"
      : phone?.formatted
        ? "Telefone empresarial (não verificado como WhatsApp)"
        : "Sem telefone cadastrado";
    const personalizedOpener = profile.approachTrigger
      .replace(/\{\{\s*nome\s*\}\}/gi, partnerInfo.firstName)
      .replace(/\{\{\s*empresa\s*\}\}/gi, nomeFantasia);
    const fitScore = Math.max(
      70,
      96 - matchedTargetIndex * 4 - (company.cnaeCodigo === target.codigo ? 0 : 5)
    );

    companies.push({
      cnpj,
      razaoSocial: company.razaoSocial,
      nomeFantasia,
      cnaeCodigo: company.cnaeCodigo,
      cnaePrincipal: company.cnaePrincipal,
      porte,
      dataAbertura: company.dataAbertura ?? "",
      ageDays: ageDays ?? 0,
      momentLabel:
        ageDays === null
          ? "Data não informada"
          : ageDays <= 90
            ? "Recém-aberta (< 90 dias)"
            : "Consolidada (+1 ano)",
      capitalSocial: company.capitalSocial ?? 0,
      situacaoCadastral: company.situacaoCadastral ?? "Não informada",
      enderecoCompleto: company.enderecoCompleto || "Endereço não informado",
      email: company.email ?? "",
      qsa: company.qsa,
      managingPartnerFullName: partnerInfo.fullName,
      partnerFirstName: partnerInfo.firstName,
      rawPhone: phone?.formatted ?? "",
      normalizedWhatsapp,
      phoneStatus,
      phoneStatusLabel,
      fitScore,
      fitJustification: `CNAE compatível com ${target.codigo} (${target.descricao}). ${target.motivo}`,
      personalizedOpener,
      isCompetitor: hasNoronhaCnae || hasOwnCnae,
      isDuplicate,
    });
  }

  companies.sort((a, b) => b.fitScore - a.fitScore);

  return {
    profile,
    companies,
    stats: {
      totalEvaluated: cnpjs.length,
      compatibleCount: companies.length,
      filteredCompetitorsCount,
      filteredDuplicatesCount,
    },
    lookupErrors,
    invalidEntries,
    processedCount,
    truncatedCount,
  };
}

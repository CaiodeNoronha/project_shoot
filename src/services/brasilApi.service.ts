import { getServerEnv } from "@/lib/env";
import {
  isValidCnpj,
  pickFirstValidMobile,
  type PhoneSanitizationResult,
} from "@/lib/leadSanitizer";
import { sanitizeCnpj } from "@/lib/utils";
import type { CnaeItem, QsaPartner } from "@/types/domain";

interface BrasilApiQsaItem {
  nome_socio?: string;
  qualificacao_socio?: string;
  faixa_etaria?: string;
  data_entrada_sociedade?: string;
}

interface BrasilApiCnaeSecundario {
  codigo?: number | string;
  descricao?: string;
}

interface BrasilApiCnpjResponse {
  cnpj: string;
  razao_social: string;
  nome_fantasia?: string | null;
  cnae_fiscal?: number | string;
  cnae_fiscal_descricao?: string;
  cnaes_secundarios?: BrasilApiCnaeSecundario[];
  data_inicio_atividade?: string | null;
  porte?: string | null;
  capital_social?: number | null;
  descricao_situacao_cadastral?: string | null;
  descricao_tipo_de_logradouro?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  municipio?: string | null;
  uf?: string | null;
  cep?: string | null;
  ddd_telefone_1?: string | null;
  ddd_telefone_2?: string | null;
  email?: string | null;
  qsa?: BrasilApiQsaItem[];
}

interface OpenCnpjResponse {
  success?: boolean;
  message?: string | null;
  data?: {
    cnpj?: string;
    razaoSocial?: string;
    nomeFantasia?: string | null;
    cnaeCodigo?: string | number;
    cnaePrincipal?: string;
    cnaes?: Array<{ cnae?: string | number; descricao?: string }>;
    dataInicioAtividades?: string | null;
    porte?: string | null;
    capitalSocial?: number | null;
    situacaoCadastral?: string | null;
    telefone?: string | null;
    email?: string | null;
    logradouro?: string | null;
    numero?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    municipio?: string | null;
    uf?: string | null;
    cep?: string | null;
    socios?: Array<{
      nomeSocio?: string;
      descricao?: string;
      faixaEtaria?: string | null;
      dataEntradaSociedade?: string | null;
    }>;
  };
}

export interface EnrichedCnpjResult {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cnaeCodigo: string;
  cnaePrincipal: string;
  cnaesSecundarios: CnaeItem[];
  dataAbertura: string | null;
  porte: string | null;
  capitalSocial: number | null;
  situacaoCadastral: string | null;
  cidade: string | null;
  uf: string | null;
  enderecoCompleto: string;
  qsa: QsaPartner[];
  rawPhones: string[];
  email: string | null;
  primaryContactName: string;
  mobileValidation: PhoneSanitizationResult;
  provider: "BrasilAPI" | "MinhaReceita" | "OpenCNPJ";
}

function buildFullAddress(data: BrasilApiCnpjResponse): string {
  const streetParts = [
    data.descricao_tipo_de_logradouro,
    data.logradouro,
    data.numero ? `nº ${data.numero}` : null,
    data.complemento,
  ]
    .filter(Boolean)
    .join(" ");

  const cityParts = [
    data.bairro,
    data.municipio && data.uf ? `${data.municipio}/${data.uf}` : data.municipio,
    data.cep ? `CEP ${data.cep}` : null,
  ]
    .filter(Boolean)
    .join(" - ");

  return [streetParts, cityParts].filter(Boolean).join(", ");
}

function formatCnaeCode(raw: number | string | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 7) {
    return `${digits.slice(0, 4)}-${digits[4]}/${digits.slice(5)}`;
  }
  return digits;
}

function normalizeRegistryDate(value: string | null | undefined): string | null {
  const date = value?.trim();
  if (!date) return null;
  const brazilianDate = date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brazilianDate) {
    return `${brazilianDate[3]}-${brazilianDate[2]}-${brazilianDate[1]}`;
  }
  return date;
}

/**
 * Consulta fontes cadastrais abertas por CNPJ conhecido.
 */
export async function lookupCnpjFromBrasilApi(
  rawCnpj: string
): Promise<EnrichedCnpjResult> {
  const cnpj = sanitizeCnpj(rawCnpj);
  if (!isValidCnpj(cnpj)) {
    throw new Error(`CNPJ inválido: ${rawCnpj}`);
  }

  const { BRASIL_API_BASE_URL } = getServerEnv();
  const baseUrl = BRASIL_API_BASE_URL.replace(/\/$/, "");
  const providers = [
    {
      name: "BrasilAPI" as const,
      url: `${baseUrl}/cnpj/v1/${cnpj}`,
    },
    {
      name: "MinhaReceita" as const,
      url: `https://minhareceita.org/${cnpj}`,
    },
    {
      name: "OpenCNPJ" as const,
      url: `https://kitana.opencnpj.com/cnpj/${cnpj}`,
    },
  ];

  let payload: BrasilApiCnpjResponse | null = null;
  let provider: EnrichedCnpjResult["provider"] | null = null;
  const providerErrors: string[] = [];

  for (const candidate of providers) {
    try {
      const response = await fetch(candidate.url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "EvoluaProspect/1.0",
        },
        cache: "no-store",
      });

      if (!response.ok) {
        providerErrors.push(`${candidate.name}: HTTP ${response.status}`);
        continue;
      }

      if (candidate.name === "OpenCNPJ") {
        const openPayload = (await response.json()) as OpenCnpjResponse;
        const openData = openPayload.data;
        if (!openPayload.success || !openData?.razaoSocial) {
          providerErrors.push(
            `OpenCNPJ: ${openPayload.message || "resposta sem dados cadastrais"}`
          );
          continue;
        }
        const activities = openData.cnaes ?? [];
        const primaryActivity = activities[0];
        payload = {
          cnpj: openData.cnpj ?? cnpj,
          razao_social: openData.razaoSocial,
          nome_fantasia: openData.nomeFantasia,
          cnae_fiscal: openData.cnaeCodigo ?? primaryActivity?.cnae,
          cnae_fiscal_descricao:
            openData.cnaePrincipal ?? primaryActivity?.descricao,
          cnaes_secundarios: activities.slice(1).map((activity) => ({
            codigo: activity.cnae,
            descricao: activity.descricao,
          })),
          data_inicio_atividade: normalizeRegistryDate(
            openData.dataInicioAtividades
          ),
          porte: openData.porte,
          capital_social: openData.capitalSocial,
          descricao_situacao_cadastral: openData.situacaoCadastral,
          descricao_tipo_de_logradouro: null,
          logradouro: openData.logradouro,
          numero: openData.numero,
          complemento: openData.complemento,
          bairro: openData.bairro,
          municipio: openData.municipio,
          uf: openData.uf,
          cep: openData.cep,
          ddd_telefone_1: openData.telefone,
          email: openData.email,
          qsa: (openData.socios ?? []).map((partner) => ({
            nome_socio: partner.nomeSocio,
            qualificacao_socio: partner.descricao,
            faixa_etaria: partner.faixaEtaria ?? undefined,
            data_entrada_sociedade:
              partner.dataEntradaSociedade ?? undefined,
          })),
        };
      } else {
        payload = (await response.json()) as BrasilApiCnpjResponse;
      }
      provider = candidate.name;
      break;
    } catch (error) {
      providerErrors.push(
        `${candidate.name}: ${
          error instanceof Error ? error.message : "falha de conexão"
        }`
      );
    }
  }

  if (!payload || !provider) {
    throw new Error(
      `Não foi possível consultar o CNPJ ${cnpj} na BrasilAPI ou MinhaReceita. ${providerErrors.join("; ")}`
    );
  }

  const rawPhones = [payload.ddd_telefone_1, payload.ddd_telefone_2]
    .map((p) => p?.trim() ?? "")
    .filter(Boolean);

  const mobileValidation = pickFirstValidMobile(rawPhones);

  const qsa: QsaPartner[] = (payload.qsa ?? []).map((partner) => ({
    nome: partner.nome_socio?.trim() || "Sócio não identificado",
    qualificacao: partner.qualificacao_socio?.trim() || "Sócio",
    faixaEtaria: partner.faixa_etaria?.trim() || undefined,
    dataEntradaSociedade: partner.data_entrada_sociedade?.trim() || undefined,
  }));

  const cnaesSecundarios: CnaeItem[] = (payload.cnaes_secundarios ?? [])
    .filter((item) => item.codigo)
    .map((item) => ({
      codigo: formatCnaeCode(item.codigo),
      descricao: item.descricao?.trim() || "",
    }));

  const cnaeCode = formatCnaeCode(payload.cnae_fiscal);
  const cnaePrincipal = cnaeCode
    ? `${cnaeCode} - ${payload.cnae_fiscal_descricao ?? ""}`.trim()
    : payload.cnae_fiscal_descricao ?? "Não informado";

  const decisionMaker = qsa.find((partner) =>
    /administrador|diretor|presidente|titular|gerente|propriet[aá]rio|representante/i.test(
      partner.qualificacao
    )
  );
  const primaryContactName =
    decisionMaker?.nome ||
    qsa[0]?.nome ||
    payload.nome_fantasia?.trim() ||
    payload.razao_social?.trim() ||
    `Responsável ${cnpj}`;

  return {
    cnpj,
    razaoSocial: payload.razao_social?.trim() || "Razão Social não informada",
    nomeFantasia: payload.nome_fantasia?.trim() || null,
    cnaeCodigo: cnaeCode || String(payload.cnae_fiscal ?? ""),
    cnaePrincipal,
    cnaesSecundarios,
    dataAbertura: payload.data_inicio_atividade || null,
    porte: payload.porte?.trim() || null,
    capitalSocial:
      payload.capital_social != null &&
      Number.isFinite(Number(payload.capital_social))
        ? Number(payload.capital_social)
        : null,
    situacaoCadastral: payload.descricao_situacao_cadastral?.trim() || null,
    cidade: payload.municipio?.trim() || null,
    uf: payload.uf?.trim() || null,
    enderecoCompleto: buildFullAddress(payload),
    qsa,
    rawPhones,
    email: payload.email?.trim() || null,
    primaryContactName,
    mobileValidation,
    provider,
  };
}

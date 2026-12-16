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

/**
 * Consulta real à API pública da BrasilAPI (`/api/cnpj/v1/{cnpj}`).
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
  const url = `${baseUrl}/cnpj/v1/${cnpj}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": "EvoluaProspect/1.0",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(`CNPJ ${cnpj} não encontrado na Receita Federal/BrasilAPI.`);
    }
    if (response.status === 429) {
      throw new Error(
        "Limite de requisições da BrasilAPI atingido temporariamente. Tente novamente em instantes."
      );
    }
    throw new Error(
      `Falha ao consultar BrasilAPI (HTTP ${response.status}) para CNPJ ${cnpj}.`
    );
  }

  const payload = (await response.json()) as BrasilApiCnpjResponse;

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

  const primaryContactName =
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
      typeof payload.capital_social === "number" ? payload.capital_social : null,
    situacaoCadastral: payload.descricao_situacao_cadastral?.trim() || null,
    cidade: payload.municipio?.trim() || null,
    uf: payload.uf?.trim() || null,
    enderecoCompleto: buildFullAddress(payload),
    qsa,
    rawPhones,
    email: payload.email?.trim() || null,
    primaryContactName,
    mobileValidation,
  };
}

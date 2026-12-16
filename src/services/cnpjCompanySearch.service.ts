import { getServerEnv } from "@/lib/env";
import { normalizeBrazilianContactPhone } from "@/lib/leadSanitizer";
import type { QsaPartner } from "@/types/domain";

const CNPJ_WS_API_URL = "https://comercial.cnpj.ws";
const BRASIL_API_URL = "https://brasilapi.com.br/api";
const MAX_COMPANIES_PER_SEARCH = 40;
const DEFAULT_CNAE_PAGE_SIZE = 20;

const UF_IBGE_CODES: Record<string, string> = {
  RO: "11",
  AC: "12",
  AM: "13",
  RR: "14",
  PA: "15",
  AP: "16",
  TO: "17",
  MA: "21",
  PI: "22",
  CE: "23",
  RN: "24",
  PB: "25",
  PE: "26",
  AL: "27",
  SE: "28",
  BA: "29",
  MG: "31",
  ES: "32",
  RJ: "33",
  SP: "35",
  PR: "41",
  SC: "42",
  RS: "43",
  MS: "50",
  MT: "51",
  GO: "52",
  DF: "53",
};

interface CnpjWsSearchResponse {
  data?: string[];
  paginacao?: {
    total?: number;
    tem_proxima_pagina?: boolean;
    proximo_cursor?: string | null;
  };
  message?: string;
  error?: string;
}

interface CnpjWsCompanyResponse {
  razao_social?: string;
  capital_social?: string | number;
  porte?: { descricao?: string } | string | null;
  simples?: { mei?: string | null } | null;
  socios?: Array<{
    nome?: string | null;
    qualificacao_socio?: { descricao?: string } | string | null;
    faixa_etaria?: string | null;
    data_entrada?: string | null;
  }>;
  estabelecimento?: {
    cnpj?: string;
    nome_fantasia?: string | null;
    situacao_cadastral?: string | { descricao?: string } | null;
    data_inicio_atividade?: string | null;
    atividade_principal?: { id?: string; descricao?: string } | null;
    atividades_secundarias?: Array<{ id?: string; descricao?: string }>;
    tipo_logradouro?: string | null;
    logradouro?: string | null;
    numero?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    cep?: string | null;
    ddd1?: string | null;
    telefone1?: string | null;
    ddd2?: string | null;
    telefone2?: string | null;
    email?: string | null;
    estado?: { sigla?: string } | null;
    cidade?: { nome?: string } | null;
  } | null;
}

export interface CnpjCompanySearchCandidate {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnaeCodigo: string;
  cnaePrincipal: string;
  cnaesSecundarios: Array<{ codigo: string; descricao: string }>;
  dataAbertura: string;
  porte: string;
  capitalSocial: number | null;
  situacaoCadastral: string;
  enderecoCompleto: string;
  cidade: string;
  uf: string;
  phone: string;
  email: string;
  socioPrincipal: string;
  qsa: QsaPartner[];
}

export interface CnpjCompanySearchResult {
  results: CnpjCompanySearchCandidate[];
  notices: string[];
  errors: Array<{ cnpj: string; message: string }>;
  totalAvailable: number;
  hasMore: boolean;
  cityApplied: boolean;
}

export interface SearchCnpjCompaniesParams {
  cnaes: string[];
  city?: string | null;
  uf?: string | null;
  limit?: number;
  porte?: string | null;
  openingFrom?: string | null;
  openingTo?: string | null;
}

function normalizeCnae(value: string): string {
  return value.replace(/\D/g, "").slice(0, 7);
}

function getDescription(
  value: string | { descricao?: string } | null | undefined
): string {
  if (typeof value === "string") return value;
  return value?.descricao ?? "";
}

function getCnpjWsErrorMessage(
  status: number,
  payload: CnpjWsSearchResponse | CnpjWsCompanyResponse
): string {
  if (status === 401 || status === 402 || status === 403) {
    return "A busca automática por CNAE exige token válido do CNPJ.ws no plano Premium. Configure CNPJ_WS_API_TOKEN nas variáveis de ambiente.";
  }
  if (status === 429) {
    return "Limite de requisições do CNPJ.ws atingido (HTTP 429). Aguarde antes de tentar novamente.";
  }
  const message =
    "message" in payload && typeof payload.message === "string"
      ? payload.message
      : "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "";
  return message
    ? `CNPJ.ws respondeu HTTP ${status}: ${message}`
    : `CNPJ.ws respondeu HTTP ${status}.`;
}

async function fetchCnpjWsJson<T>(
  path: string,
  token: string
): Promise<T> {
  const response = await fetch(`${CNPJ_WS_API_URL}${path}`, {
    headers: {
      Accept: "application/json",
      x_api_token: token,
    },
    cache: "no-store",
  });
  const body = await response.text();
  let payload: CnpjWsSearchResponse | CnpjWsCompanyResponse;
  try {
    payload = JSON.parse(body) as
      | CnpjWsSearchResponse
      | CnpjWsCompanyResponse;
  } catch {
    if (response.ok) {
      throw new Error("O CNPJ.ws retornou uma resposta inválida.");
    }
    throw new Error(
      getCnpjWsErrorMessage(response.status, {})
    );
  }

  if (!response.ok) {
    throw new Error(getCnpjWsErrorMessage(response.status, payload));
  }
  return payload as T;
}

async function resolveCityId(
  city: string,
  uf: string
): Promise<string | null> {
  const response = await fetch(
    `${BRASIL_API_URL}/ibge/municipios/v1/${encodeURIComponent(uf)}`,
    { cache: "no-store" }
  );
  if (!response.ok) return null;

  const municipalities = (await response.json()) as Array<{
    nome?: string;
    codigo_ibge?: string | number;
  }>;
  const municipality = municipalities.find(
    (item) => item.nome?.trim().toLocaleLowerCase("pt-BR") === city.toLocaleLowerCase("pt-BR")
  );
  return municipality?.codigo_ibge ? String(municipality.codigo_ibge) : null;
}

function toCandidate(data: CnpjWsCompanyResponse): CnpjCompanySearchCandidate {
  const establishment = data.estabelecimento;
  const cnpj = establishment?.cnpj?.replace(/\D/g, "") ?? "";
  if (!establishment || !/^\d{14}$/.test(cnpj)) {
    throw new Error("O CNPJ.ws não retornou dados válidos do estabelecimento.");
  }

  const primaryActivity = establishment.atividade_principal;
  const cnaesSecundarios = (establishment.atividades_secundarias ?? [])
    .filter((activity) => activity.id)
    .map((activity) => ({
      codigo: activity.id ?? "",
      descricao: activity.descricao ?? "",
    }));
  const qsa: QsaPartner[] = (data.socios ?? [])
    .filter((partner) => partner.nome)
    .map((partner) => ({
      nome: partner.nome ?? "",
      qualificacao: getDescription(partner.qualificacao_socio) || "Sócio",
      faixaEtaria: partner.faixa_etaria ?? undefined,
      dataEntradaSociedade: partner.data_entrada ?? undefined,
    }));
  const decisionMaker = qsa.find((partner) =>
    /administrador|diretor|presidente|titular|gerente|propriet[aá]rio|representante/i.test(
      partner.qualificacao
    )
  );
  const dddPhones = [
    [establishment.ddd1, establishment.telefone1],
    [establishment.ddd2, establishment.telefone2],
  ]
    .map(([ddd, phone]) => `${ddd ?? ""}${phone ?? ""}`.trim())
    .filter((phone) => phone.replace(/\D/g, "").length >= 10);
  const normalizedPhone = dddPhones
    .map((phone) => normalizeBrazilianContactPhone(phone))
    .find((phone) => phone.valid);
  const street = [
    establishment.tipo_logradouro,
    establishment.logradouro,
    establishment.numero,
    establishment.complemento,
    establishment.bairro,
  ]
    .filter(Boolean)
    .join(" ");
  const cidade = establishment.cidade?.nome ?? "";
  const uf = establishment.estado?.sigla ?? "";
  const enderecoCompleto = [
    street,
    [cidade, uf].filter(Boolean).join("/"),
    establishment.cep ? `CEP ${establishment.cep}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const capitalSocial = Number(data.capital_social);

  return {
    cnpj,
    razaoSocial: data.razao_social?.trim() || "Razão social não informada",
    nomeFantasia:
      establishment.nome_fantasia?.trim() || data.razao_social?.trim() || "",
    cnaeCodigo: primaryActivity?.id ?? "",
    cnaePrincipal: [
      primaryActivity?.id,
      primaryActivity?.descricao,
    ]
      .filter(Boolean)
      .join(" - "),
    cnaesSecundarios,
    dataAbertura: establishment.data_inicio_atividade ?? "",
    porte:
      data.simples?.mei?.toLocaleLowerCase("pt-BR").includes("sim") ||
      data.simples?.mei?.toLocaleLowerCase("pt-BR").includes("optante")
        ? "MEI"
        : getDescription(data.porte) || "Não informado",
    capitalSocial: Number.isFinite(capitalSocial) ? capitalSocial : null,
    situacaoCadastral: getDescription(establishment.situacao_cadastral) || "Não informada",
    enderecoCompleto: enderecoCompleto || "Endereço não informado",
    cidade,
    uf,
    phone: normalizedPhone?.formatted ?? dddPhones[0] ?? "",
    email: establishment.email ?? "",
    socioPrincipal:
      decisionMaker?.nome ??
      qsa[0]?.nome ??
      data.razao_social?.trim() ??
      "Responsável não informado",
    qsa,
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let index = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (index < items.length) {
        const currentIndex = index++;
        results[currentIndex] = await mapper(items[currentIndex]);
      }
    }
  );
  await Promise.all(workers);
  return results;
}

export async function searchCnpjCompanies(
  params: SearchCnpjCompaniesParams
): Promise<CnpjCompanySearchResult> {
  const { CNPJ_WS_API_TOKEN } = getServerEnv();
  const token = CNPJ_WS_API_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "A busca automática por CNAE precisa do token CNPJ_WS_API_TOKEN do CNPJ.ws (plano Premium). Configure a variável no ambiente de execução."
    );
  }

  const uf = params.uf?.trim().toUpperCase() ?? "";
  const city = params.city?.trim() ?? "";
  const stateId = uf ? UF_IBGE_CODES[uf] : undefined;
  if (uf && !stateId) {
    throw new Error(`UF inválida para busca de empresas: ${uf}.`);
  }

  const notices: string[] = [];
  let cityId: string | null = null;
  if (!city && !uf) {
    notices.push(
      "Cidade e UF não informadas no perfil; a busca foi ampliada para todo o Brasil."
    );
  }
  if (city && uf) {
    try {
      cityId = await resolveCityId(city, uf);
    } catch {
      notices.push(
        `Não foi possível resolver a cidade "${city}"; a busca foi ampliada para toda a UF ${uf}.`
      );
    }
    if (!cityId) {
      notices.push(
        `Cidade "${city}" não localizada para ${uf}; resultados serão buscados em toda a UF.`
      );
    }
  } else if (city && !uf) {
    notices.push(
      "Informe uma UF junto com a cidade para filtrar por município; a busca foi ampliada para todo o Brasil."
    );
  }

  const cnaes = [...new Set(params.cnaes.map(normalizeCnae).filter(Boolean))];
  if (cnaes.length === 0) {
    throw new Error("Nenhum CNAE válido foi informado para a busca automática.");
  }

  const companyIdsByCnae: string[][] = [];
  let totalAvailable = 0;
  let hasMore = false;
  const searchErrors: string[] = [];

  for (const cnae of cnaes) {
    const query = new URLSearchParams({
      pais_id: "1058",
      atividade_id: cnae,
      limite: String(DEFAULT_CNAE_PAGE_SIZE),
    });
    if (stateId) query.set("estado_id", stateId);
    if (cityId) query.set("cidade_id", cityId);
    if (params.porte) query.set("porte_id", params.porte);
    if (params.openingFrom) query.set("data_inicio_atividade_de", params.openingFrom);
    if (params.openingTo) query.set("data_inicio_atividade_ate", params.openingTo);

    try {
      const page = await fetchCnpjWsJson<CnpjWsSearchResponse>(
        `/v2/pesquisa?${query.toString()}`,
        token
      );
      companyIdsByCnae.push(page.data ?? []);
      totalAvailable += page.paginacao?.total ?? page.data?.length ?? 0;
      hasMore ||= Boolean(page.paginacao?.tem_proxima_pagina);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Falha na consulta de CNAE.";
      if (
        message.includes("token válido") ||
        message.includes("HTTP 429")
      ) {
        throw error;
      }
      searchErrors.push(`CNAE ${cnae}: ${message}`);
      companyIdsByCnae.push([]);
    }
  }

  if (companyIdsByCnae.every((ids) => ids.length === 0) && searchErrors.length) {
    throw new Error(searchErrors.join(" "));
  }

  const candidateIds: string[] = [];
  const seen = new Set<string>();
  const maxResults = Math.min(
    MAX_COMPANIES_PER_SEARCH,
    Math.max(1, params.limit ?? MAX_COMPANIES_PER_SEARCH)
  );
  for (let row = 0; candidateIds.length < maxResults; row += 1) {
    let foundAtThisDepth = false;
    for (const ids of companyIdsByCnae) {
      const cnpj = ids[row]?.replace(/\D/g, "");
      if (cnpj && !seen.has(cnpj)) {
        seen.add(cnpj);
        candidateIds.push(cnpj);
        foundAtThisDepth = true;
        if (candidateIds.length >= maxResults) break;
      }
    }
    if (!foundAtThisDepth) break;
  }

  const errors: Array<{ cnpj: string; message: string }> = [];
  let throttled = false;
  const details = await mapWithConcurrency(candidateIds, 5, async (cnpj) => {
    if (throttled) {
      errors.push({
        cnpj,
        message: "Consulta pausada após atingir limite de requisições do CNPJ.ws.",
      });
      return null;
    }
    try {
      const response = await fetchCnpjWsJson<CnpjWsCompanyResponse>(
        `/cnpj/${cnpj}`,
        token
      );
      return toCandidate(response);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Falha ao enriquecer o CNPJ.";
      if (message.includes("HTTP 429")) throttled = true;
      errors.push({ cnpj, message });
      return null;
    }
  });

  if (searchErrors.length) notices.push(...searchErrors);
  if (hasMore || totalAvailable > candidateIds.length) {
    notices.push(
      `A busca encontrou ${totalAvailable} registros no provedor; foram carregadas até ${candidateIds.length} empresas nesta página.`
    );
  }
  if (throttled && !notices.some((notice) => notice.includes("429"))) {
    notices.push(
      "A consulta foi interrompida pelo limite do CNPJ.ws (HTTP 429). Aguarde antes de tentar novamente."
    );
  }
  notices.push(
    "Dados cadastrais e QSA fornecidos pelo CNPJ.ws; a base pode ter defasagem de até 45 dias."
  );

  return {
    results: details.filter(
      (candidate): candidate is CnpjCompanySearchCandidate => Boolean(candidate)
    ),
    notices,
    errors,
    totalAvailable,
    hasMore,
    cityApplied: Boolean(cityId),
  };
}

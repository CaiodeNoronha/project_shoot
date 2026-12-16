import {
  isValidCnpj,
  normalizeBrazilianContactPhone,
} from "@/lib/leadSanitizer";
import { sanitizeCnpj } from "@/lib/utils";
import { lookupCnpjFromBrasilApi } from "@/services/brasilApi.service";
import type { QsaPartner } from "@/types/domain";

const GOOGLE_PLACES_URL = "https://places.googleapis.com/v1/places:searchText";
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const OVERPASS_USER_AGENT =
  "EvoluaProspect/0.1.0 (+https://project-shoot-gamma.vercel.app)";
const OVERPASS_ACCEPT =
  "application/json, application/osm3s+xml;q=0.9,*/*;q=0.8";
const MAX_COMPANIES_PER_SEARCH = 80;
const MAX_SEARCH_TERMS = 7;

const REGION_UFS: Record<string, string[]> = {
  norte: ["AC", "AP", "AM", "PA", "RO", "RR", "TO"],
  nordeste: ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "centro-oeste": ["DF", "GO", "MT", "MS"],
  sudeste: ["ES", "MG", "RJ", "SP"],
  sul: ["PR", "RS", "SC"],
};

const UF_NAMES: Record<string, string> = {
  AC: "Acre",
  AL: "Alagoas",
  AP: "Amapá",
  AM: "Amazonas",
  BA: "Bahia",
  CE: "Ceará",
  DF: "Distrito Federal",
  ES: "Espírito Santo",
  GO: "Goiás",
  MA: "Maranhão",
  MT: "Mato Grosso",
  MS: "Mato Grosso do Sul",
  MG: "Minas Gerais",
  PA: "Pará",
  PB: "Paraíba",
  PR: "Paraná",
  PE: "Pernambuco",
  PI: "Piauí",
  RJ: "Rio de Janeiro",
  RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul",
  RO: "Rondônia",
  RR: "Roraima",
  SC: "Santa Catarina",
  SP: "São Paulo",
  SE: "Sergipe",
  TO: "Tocantins",
};

export type CompanyDiscoverySource = "Google Places" | "OpenStreetMap";
export type CompanyRegistrySource = "BrasilAPI" | "MinhaReceita" | "OpenCNPJ";
export type CompanyFieldSource = CompanyDiscoverySource | CompanyRegistrySource;

export interface CompanyFieldSources {
  company: CompanyFieldSource;
  address: CompanyFieldSource;
  phone: CompanyFieldSource;
  cnpj?: CompanyFieldSource;
  cnae?: CompanyRegistrySource;
  qsa?: CompanyRegistrySource;
  email?: CompanyFieldSource;
  website?: CompanyDiscoverySource;
}

export interface CnpjCompanySearchCandidate {
  id: string;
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
  website: string;
  category: string;
  rating: number | null;
  reviewsCount: number | null;
  fieldSources: CompanyFieldSources;
  discoverySource: CompanyDiscoverySource;
  registrySource?: CompanyRegistrySource;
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
  searchTerms?: string[];
  city?: string | null;
  uf?: string | null;
  region?: string | null;
  limit?: number;
}

interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  primaryTypeDisplayName?: { text?: string };
  rating?: number;
  userRatingCount?: number;
  addressComponents?: Array<{
    longText?: string;
    shortText?: string;
    types?: string[];
  }>;
}

interface GooglePlacesResponse {
  places?: GooglePlace[];
  nextPageToken?: string;
  error?: { message?: string; status?: string };
}

interface OverpassElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
  remark?: string;
}

interface DiscoveryResult {
  results: CnpjCompanySearchCandidate[];
  notices: string[];
  totalAvailable: number;
  hasMore: boolean;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function isBrazilWideRegion(region?: string | null): boolean {
  const normalized = normalizeText(region ?? "")
    .replace(/[\s/]+/g, "-")
    .trim();
  return (
    !normalized ||
    normalized === "brasil-todo" ||
    normalized === "todas-as-regioes" ||
    normalized === "todos-os-estados"
  );
}

function getLocationLabel(params: SearchCnpjCompaniesParams): string {
  const city = params.city?.trim();
  const uf = params.uf?.trim().toUpperCase();
  const region = params.region?.trim();
  if (city && uf) return `${city}, ${uf}, Brasil`;
  if (city) return `${city}, Brasil`;
  if (uf) return `${UF_NAMES[uf] ?? uf}, Brasil`;
  if (region && !isBrazilWideRegion(region)) {
    return `Região ${region}, Brasil`;
  }
  return "Brasil";
}

function getSearchTerms(params: SearchCnpjCompaniesParams): string[] {
  const provided = (params.searchTerms ?? [])
    .map((term) => term.trim())
    .filter(Boolean);
  const terms = provided.length
    ? provided
    : [
        "supermercados e comércio de alimentos",
        "frigoríficos e indústria alimentícia",
        "hospitais clínicas e laboratórios",
        "logística refrigerada e câmaras frias",
      ];
  return [...new Set(terms)].slice(0, MAX_SEARCH_TERMS);
}

function mapGoogleCandidate(
  place: GooglePlace,
  fallbackTerm: string
): CnpjCompanySearchCandidate | null {
  const id = place.id?.trim();
  const name = place.displayName?.text?.trim();
  if (!id || !name) return null;

  const components = place.addressComponents ?? [];
  const getComponent = (type: string) =>
    components.find((component) => component.types?.includes(type));
  const city =
    getComponent("locality")?.longText ??
    getComponent("administrative_area_level_2")?.longText ??
    "";
  const uf =
    getComponent("administrative_area_level_1")?.shortText?.toUpperCase() ?? "";
  const phone =
    place.nationalPhoneNumber ?? place.internationalPhoneNumber ?? "";

  return {
    id: `google-${id}`,
    cnpj: "",
    razaoSocial: "",
    nomeFantasia: name,
    cnaeCodigo: "",
    cnaePrincipal: "",
    cnaesSecundarios: [],
    dataAbertura: "",
    porte: "",
    capitalSocial: null,
    situacaoCadastral: "Não consultada",
    enderecoCompleto: place.formattedAddress ?? "",
    cidade: city,
    uf,
    phone: normalizeBrazilianContactPhone(phone).formatted ?? phone,
    email: "",
    socioPrincipal: "",
    qsa: [],
    website: place.websiteUri ?? "",
    category: place.primaryTypeDisplayName?.text ?? fallbackTerm,
    rating: place.rating ?? null,
    reviewsCount: place.userRatingCount ?? null,
    fieldSources: {
      company: "Google Places",
      address: "Google Places",
      phone: "Google Places",
      ...(place.websiteUri ? { website: "Google Places" as const } : {}),
    },
    discoverySource: "Google Places",
  };
}

async function searchGooglePlaces(
  params: SearchCnpjCompaniesParams,
  apiKey: string,
  terms: string[],
  limit: number
): Promise<DiscoveryResult> {
  const location = getLocationLabel(params);
  const notices: string[] = [];
  const results: CnpjCompanySearchCandidate[] = [];
  const seen = new Set<string>();
  const placesPerQuery = Math.min(20, Math.max(5, Math.ceil(limit / terms.length)));
  let hasMore = false;

  const queryResults = await mapWithConcurrency(terms, 3, async (term) => {
    try {
      const response = await fetch(GOOGLE_PLACES_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "places.id,places.displayName,places.formattedAddress,places.addressComponents,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.primaryTypeDisplayName,places.rating,places.userRatingCount,nextPageToken",
        },
        body: JSON.stringify({
          textQuery: `${term} em ${location}`,
          languageCode: "pt-BR",
          regionCode: "BR",
          maxResultCount: placesPerQuery,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });

      const body = await response.text();
      let payload: GooglePlacesResponse;
      try {
        payload = JSON.parse(body) as GooglePlacesResponse;
      } catch {
        return {
          term,
          payload: null,
          error: "resposta inválida",
        };
      }
      if (!response.ok) {
        return {
          term,
          payload: null,
          error: payload.error?.message ?? `HTTP ${response.status}`,
        };
      }
      return { term, payload, error: null };
    } catch (error) {
      return {
        term,
        payload: null,
        error: error instanceof Error ? error.message : "falha na consulta",
      };
    }
  });

  for (const queryResult of queryResults) {
    if (!queryResult.payload) {
      notices.push(`Google Places (${queryResult.term}): ${queryResult.error}.`);
      continue;
    }
    hasMore ||= Boolean(queryResult.payload.nextPageToken);
    for (const place of queryResult.payload.places ?? []) {
      const candidate = mapGoogleCandidate(place, queryResult.term);
      if (!candidate || seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      results.push(candidate);
      if (results.length >= limit) {
        hasMore = true;
        break;
      }
    }
  }

  if (results.length === 0 && notices.length > 0) {
    throw new Error(notices.join(" "));
  }
  notices.push(
    "Descoberta via Google Places. CNPJ e QSA não são fornecidos por esta fonte e só serão exibidos quando disponíveis em dados públicos de origem."
  );
  notices.push(
    "Google Places exige uma chave de API habilitada para Places API e pode exigir faturamento; os resultados nacionais são uma amostra limitada por relevância, não um cadastro exaustivo."
  );
  return { results, notices, totalAvailable: results.length, hasMore };
}

function buildOverpassArea(params: SearchCnpjCompaniesParams): string {
  const uf = params.uf?.trim().toUpperCase();
  const city = params.city?.trim();
  const region = normalizeText(params.region ?? "").replace(/\s+/g, "-");
  const regionUfs = isBrazilWideRegion(region) ? undefined : REGION_UFS[region];
  const cityName = city?.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

  if (cityName && uf && UF_NAMES[uf]) {
    return `area["ISO3166-2"="BR-${uf}"]->.parentArea;area["name"="${cityName}"](area.parentArea)->.searchArea;`;
  }
  if (cityName && regionUfs) {
    const alternatives = regionUfs.join("|");
    return `area["ISO3166-2"~"^BR-(${alternatives})$"]->.parentArea;area["name"="${cityName}"](area.parentArea)->.searchArea;`;
  }
  if (cityName) {
    return `area["name"="${cityName}"]["admin_level"~"6|8"]->.searchArea;`;
  }
  if (uf && UF_NAMES[uf]) {
    return `area["ISO3166-2"="BR-${uf}"]->.searchArea;`;
  }

  if (regionUfs) {
    const alternatives = regionUfs.join("|");
    return `area["ISO3166-2"~"^BR-(${alternatives})$"]->.searchArea;`;
  }

  return `area["ISO3166-1"="BR"][admin_level=2]->.searchArea;`;
}

function buildOverpassQuery(
  params: SearchCnpjCompaniesParams,
  limit: number
): string {
  return `[out:json][timeout:8];${buildOverpassArea(params)}(nwr["shop"~"supermarket|wholesale"](area.searchArea);nwr["amenity"~"hospital|clinic|doctors"](area.searchArea);nwr["healthcare"~"hospital|clinic|laboratory"](area.searchArea);nwr["industrial"~"food|food_processing|warehouse"](area.searchArea);nwr["building"~"warehouse|industrial"](area.searchArea);nwr["office"="logistics"](area.searchArea););out center ${limit};`;
}

function extractCnpj(tags: Record<string, string>): string {
  const raw = [
    tags["company:cnpj"],
    tags["ref:CNPJ"],
    tags["ref:vatin"],
    tags["tax_number"],
    tags.cnpj,
  ].find((value) => value?.trim());
  if (!raw) return "";
  const digits = sanitizeCnpj(raw);
  return isValidCnpj(digits) ? digits : "";
}

function inferUf(tags: Record<string, string>): string {
  const isoCode = tags["ISO3166-2"]?.match(/BR-([A-Z]{2})/i)?.[1];
  if (isoCode) return isoCode.toUpperCase();

  const state = tags["addr:state"]?.trim();
  if (!state) return "";
  if (/^[A-Z]{2}$/i.test(state)) return state.toUpperCase();
  const normalizedState = normalizeText(state);
  return (
    Object.entries(UF_NAMES).find(
      ([, name]) => normalizeText(name) === normalizedState
    )?.[0] ?? ""
  );
}

function mapOverpassCandidate(
  element: OverpassElement
): CnpjCompanySearchCandidate | null {
  const tags = element.tags ?? {};
  const name = tags.name?.trim() || tags.brand?.trim();
  if (!name || !element.type || element.id == null) return null;

  const city =
    tags["addr:city"] ??
    tags["addr:town"] ??
    tags["addr:village"] ??
    tags["addr:municipality"] ??
    "";
  const uf = inferUf(tags);
  const street = [
    tags["addr:street"],
    tags["addr:housenumber"],
    tags["addr:unit"],
  ]
    .filter(Boolean)
    .join(" ");
  const address = [
    street,
    tags["addr:suburb"],
    [city, uf].filter(Boolean).join("/"),
    tags["addr:postcode"],
  ]
    .filter(Boolean)
    .join(", ");
  const phone = tags["contact:phone"] ?? tags.phone ?? "";
  const website = tags["contact:website"] ?? tags.website ?? "";
  const email = tags["contact:email"] ?? tags.email ?? "";
  const cnpj = extractCnpj(tags);
  const coordinates =
    element.center ??
    (element.lat != null && element.lon != null
      ? { lat: element.lat, lon: element.lon }
      : undefined);
  const category =
    tags.shop ??
    tags.amenity ??
    tags.healthcare ??
    tags.industrial ??
    tags.building ??
    tags.office ??
    "Estabelecimento";

  return {
    id: `osm-${element.type}-${element.id}`,
    cnpj,
    razaoSocial: "",
    nomeFantasia: name,
    cnaeCodigo: "",
    cnaePrincipal: "",
    cnaesSecundarios: [],
    dataAbertura: "",
    porte: "",
    capitalSocial: null,
    situacaoCadastral: "Não consultada",
    enderecoCompleto:
      address ||
      (coordinates?.lat != null && coordinates?.lon != null
        ? `Coordenadas: ${coordinates.lat}, ${coordinates.lon}`
        : ""),
    cidade: city,
    uf,
    phone: normalizeBrazilianContactPhone(phone).formatted ?? phone,
    email,
    socioPrincipal: "",
    qsa: [],
    website,
    category,
    rating: null,
    reviewsCount: null,
    fieldSources: {
      company: "OpenStreetMap",
      address: "OpenStreetMap",
      phone: "OpenStreetMap",
      ...(cnpj ? { cnpj: "OpenStreetMap" as const } : {}),
      ...(email ? { email: "OpenStreetMap" as const } : {}),
      ...(website ? { website: "OpenStreetMap" as const } : {}),
    },
    discoverySource: "OpenStreetMap",
  };
}

async function searchOpenStreetMap(
  params: SearchCnpjCompaniesParams,
  limit: number
): Promise<DiscoveryResult> {
  const requestBody = new URLSearchParams({
    data: buildOverpassQuery(params, limit),
  }).toString();
  const mirrorErrors: string[] = [];
  let payload: OverpassResponse | undefined;
  let usedEndpoint: string | undefined;
  let partialPayload: OverpassResponse | undefined;
  let partialEndpoint: string | undefined;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: OVERPASS_ACCEPT,
          "User-Agent": OVERPASS_USER_AGENT,
        },
        body: requestBody,
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      const body = await response.text();
      let parsed: OverpassResponse | undefined;
      try {
        const json: unknown = JSON.parse(body);
        if (
          typeof json === "object" &&
          json !== null &&
          "elements" in json &&
          Array.isArray(json.elements)
        ) {
          parsed = json as OverpassResponse;
        }
      } catch {
        parsed = undefined;
      }

      if (response.ok && parsed) {
        if (!parsed.remark) {
          payload = parsed;
          usedEndpoint = endpoint;
          break;
        }
        mirrorErrors.push(
          `${new URL(endpoint).hostname}: ${parsed.remark}`
        );
        if (parsed.elements && parsed.elements.length > 0 && !partialPayload) {
          partialPayload = parsed;
          partialEndpoint = endpoint;
        }
        continue;
      }

      const mirror = new URL(endpoint).hostname;
      const reason = !response.ok
        ? `HTTP ${response.status}`
        : "resposta não-JSON ou formato inválido";
      mirrorErrors.push(`${mirror}: ${reason}`);
    } catch (error) {
      mirrorErrors.push(
        `${new URL(endpoint).hostname}: ${
          error instanceof Error ? error.message : "falha na requisição"
        }`
      );
    }
  }

  if (!payload && partialPayload && partialEndpoint) {
    payload = partialPayload;
    usedEndpoint = partialEndpoint;
  }

  if (!payload || !usedEndpoint) {
    throw new Error(
      `Nenhum mirror público do OpenStreetMap/Overpass respondeu com JSON válido. Tentativas: ${mirrorErrors.join("; ")}.`
    );
  }

  const results = (payload.elements ?? [])
    .map(mapOverpassCandidate)
    .filter(
      (candidate): candidate is CnpjCompanySearchCandidate =>
        candidate !== null
    );

  return {
    results: results.slice(0, limit),
    notices: [
      `Descoberta via OpenStreetMap/Overpass (${new URL(usedEndpoint).hostname}), sem chave de API. Cobertura depende do mapeamento comunitário; telefones, CNPJs e QSA podem estar ausentes.`,
      ...(mirrorErrors.length > 0
        ? [`Houve falha em mirrors anteriores; fallback automático concluído: ${mirrorErrors.join("; ")}.`]
        : []),
      "A busca nacional retorna uma amostra limitada de estabelecimentos mapeados; não representa um cadastro exaustivo de empresas.",
      ...(params.city
        ? ["A consulta OpenStreetMap usa os limites administrativos mapeados; a cobertura pode variar conforme o município."]
        : []),
      ...(payload.remark ? [`Overpass informou: ${payload.remark}`] : []),
    ],
    totalAvailable: results.length,
    hasMore: results.length >= limit,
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

async function enrichCandidate(
  candidate: CnpjCompanySearchCandidate
): Promise<CnpjCompanySearchCandidate> {
  if (!candidate.cnpj) return candidate;
  const enriched = await lookupCnpjFromBrasilApi(candidate.cnpj);
  const phoneFromRegistry = enriched.rawPhones
    .map((phone) => normalizeBrazilianContactPhone(phone))
    .find((phone) => phone.valid)?.formatted;

  return {
    ...candidate,
    razaoSocial: enriched.razaoSocial || candidate.razaoSocial,
    nomeFantasia: enriched.nomeFantasia || candidate.nomeFantasia,
    cnaeCodigo: enriched.cnaeCodigo,
    cnaePrincipal: enriched.cnaePrincipal || candidate.cnaePrincipal,
    cnaesSecundarios: enriched.cnaesSecundarios,
    dataAbertura: enriched.dataAbertura ?? "",
    porte: enriched.porte ?? "",
    capitalSocial: enriched.capitalSocial,
    situacaoCadastral: enriched.situacaoCadastral ?? candidate.situacaoCadastral,
    enderecoCompleto: enriched.enderecoCompleto || candidate.enderecoCompleto,
    cidade: enriched.cidade || candidate.cidade,
    uf: enriched.uf || candidate.uf,
    phone: phoneFromRegistry || candidate.phone,
    email: enriched.email || candidate.email,
    socioPrincipal: enriched.primaryContactName,
    qsa: enriched.qsa,
    registrySource: enriched.provider,
    fieldSources: {
      ...candidate.fieldSources,
      company: enriched.nomeFantasia || enriched.razaoSocial
        ? enriched.provider
        : candidate.fieldSources.company,
      address: enriched.enderecoCompleto
        ? enriched.provider
        : candidate.fieldSources.address,
      phone: phoneFromRegistry
        ? enriched.provider
        : candidate.fieldSources.phone,
      cnpj: candidate.fieldSources.cnpj ?? candidate.discoverySource,
      ...(enriched.cnaeCodigo ? { cnae: enriched.provider } : {}),
      ...(enriched.qsa.length > 0 ? { qsa: enriched.provider } : {}),
      ...(enriched.email ? { email: enriched.provider } : {}),
    },
  };
}

export async function searchCnpjCompanies(
  params: SearchCnpjCompaniesParams
): Promise<CnpjCompanySearchResult> {
  const searchTerms = getSearchTerms(params);
  const maxResults = Math.min(
    MAX_COMPANIES_PER_SEARCH,
    Math.max(1, params.limit ?? 40)
  );
  const notices: string[] = [];
  let discovery: DiscoveryResult;
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();

  if (apiKey) {
    try {
      discovery = await searchGooglePlaces(
        params,
        apiKey,
        searchTerms,
        maxResults
      );
      if (discovery.results.length === 0) {
        notices.push(
          "Google Places não retornou estabelecimentos para os termos e localidade informados; tentando OpenStreetMap."
        );
        try {
          discovery = await searchOpenStreetMap(params, maxResults);
        } catch (error) {
          throw new Error(
            `${notices[0]} OpenStreetMap também falhou: ${error instanceof Error ? error.message : "falha na consulta"}.`
          );
        }
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Google Places não retornou")) {
        throw error;
      }
      notices.push(
        `Google Places indisponível: ${error instanceof Error ? error.message : "falha na consulta"}. Tentando OpenStreetMap.`
      );
      try {
        discovery = await searchOpenStreetMap(params, maxResults);
      } catch (openStreetMapError) {
        throw new Error(
          `${notices[notices.length - 1]} OpenStreetMap falhou: ${openStreetMapError instanceof Error ? openStreetMapError.message : "falha na consulta"}.`
        );
      }
    }
  } else {
    notices.push(
      "GOOGLE_PLACES_API_KEY não está configurada; a descoberta está usando OpenStreetMap/Overpass, sem chave paga."
    );
    discovery = await searchOpenStreetMap(params, maxResults);
  }

  notices.push(...discovery.notices);
  const errors: Array<{ cnpj: string; message: string }> = [];
  const candidatesWithCnpj = discovery.results.filter(
    (candidate) => candidate.cnpj
  );
  const enrichedCandidates = await mapWithConcurrency(
    discovery.results,
    4,
    async (candidate) => {
      if (!candidate.cnpj) return candidate;
      try {
        return await enrichCandidate(candidate);
      } catch (error) {
        errors.push({
          cnpj: candidate.cnpj,
          message:
            error instanceof Error
              ? error.message
              : "Falha ao consultar as fontes cadastrais abertas.",
        });
        return candidate;
      }
    }
  );

  if (candidatesWithCnpj.length > 0) {
    notices.push(
      "CNPJs identificados foram enriquecidos via BrasilAPI, MinhaReceita ou OpenCNPJ; a fonte cadastral usada aparece em cada resultado."
    );
  } else {
    notices.push(
      "A fonte de descoberta não forneceu CNPJs para estes estabelecimentos; por isso não foi possível consultar CNAE oficial, razão social cadastral ou QSA."
    );
  }

  return {
    results: enrichedCandidates,
    notices: [...new Set(notices)],
    errors,
    totalAvailable: discovery.totalAvailable,
    hasMore: discovery.hasMore,
    cityApplied: Boolean(
      params.city ||
        params.uf ||
        (params.region && !isBrazilWideRegion(params.region))
    ),
  };
}

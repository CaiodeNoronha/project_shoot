import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sanitizeCnpj } from "@/lib/utils";
import { lookupCnpjFromBrasilApi } from "@/services/brasilApi.service";
import type { CompanyFieldSources } from "@/services/cnpjCompanySearch.service";
import {
  dispatchCampaignBatch,
  type DispatchSummary,
} from "@/services/campaignDispatcher";
import {
  saveCapturedLeads,
  type ImportLeadsSummary,
} from "@/services/leadCapture.service";
import type { QsaPartner } from "@/types/domain";

export interface IcpTargetCnae {
  codigo: string;
  descricao: string;
  motivo: string;
}

const NORONHA_REFRIGERACAO_CNAE_DIGITS = "2823200";
const NORONHA_REFRIGERACAO_CNAE = "2823-2/00";

export const NORONHA_DEFAULT_ICP_TARGETS: IcpTargetCnae[] = [
  {
    codigo: "1096-1/00",
    descricao: "Fabricação de alimentos e pratos prontos",
    motivo:
      "Indústrias de alimentos e congelados dependem de temperatura controlada para produção, armazenamento e conservação.",
  },
  {
    codigo: "1052-0/00",
    descricao: "Fabricação de laticínios",
    motivo:
      "Laticínios precisam de refrigeração contínua na produção, conservação e distribuição.",
  },
  {
    codigo: "4711-3/02",
    descricao: "Supermercados e redes de varejo alimentar",
    motivo:
      "Operações com câmaras frias e exposição refrigerada precisam de disponibilidade contínua e resposta rápida.",
  },
  {
    codigo: "1011-2/01",
    descricao: "Frigoríficos e abate de bovinos",
    motivo:
      "A cadeia de processamento e conservação de carnes depende de refrigeração contínua e controle rigoroso de temperatura.",
  },
  {
    codigo: "8630-5/02",
    descricao: "Clínicas com exames complementares",
    motivo:
      "Clínicas e laboratórios precisam conservar insumos, amostras e ambientes em condições controladas.",
  },
  {
    codigo: "8610-1/01",
    descricao: "Hospitais com atendimento hospitalar",
    motivo:
      "Hospitais dependem de climatização e refrigeração confiáveis para áreas clínicas, insumos e operação contínua.",
  },
  {
    codigo: "5211-7/99",
    descricao: "Armazenagem e logística de cadeia fria",
    motivo:
      "Centros de armazenagem refrigerada precisam manter temperatura estável durante toda a operação.",
  },
];

const NORONHA_DEFAULT_ICP_KEYWORDS = [
  "Indústria alimentícia e alimentos congelados",
  "Laticínios e cadeia de frio",
  "Supermercados e redes de varejo alimentar",
  "Frigoríficos e processamento de carnes",
  "Clínicas, hospitais e laboratórios",
  "Logística refrigerada e cadeia fria",
];

export interface BusinessProfileDto {
  id: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cnaePrincipal: string;
  cnaeCodigo: string;
  cidade: string | null;
  uf: string | null;
  porte: string | null;
  icpTargetCnaes: IcpTargetCnae[];
  icpKeywords: string[];
  approachTrigger: string;
  analysisSummary: string | null;
  updatedAt: string;
}

export type DiscoveredPhoneStatus =
  | "WHATSAPP_VALIDATED"
  | "MOBILE_FORMAT_VALIDATED"
  | "LANDLINE_ACCOUNTANT"
  | "ENRICHED_VIA_MAPS";

export interface IcpDiscoveryFilters {
  porte: "ALL" | "MEI" | "ME" | "EPP" | "DEMAIS";
  moment: "ALL" | "RECENT_90D" | "CONSOLIDATED_1Y";
  antiCompetitor: boolean;
  antiDuplicate: boolean;
}

export interface IcpDiscoveredCompany {
  id: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnaeCodigo: string;
  cnaePrincipal: string;
  porte: "MEI" | "ME" | "EPP" | "DEMAIS" | "Não informado";
  dataAbertura: string;
  ageDays: number;
  momentLabel:
    | "Recém-aberta (< 90 dias)"
    | "Consolidada (+1 ano)"
    | "Data não informada";
  capitalSocial: number;
  situacaoCadastral: string;
  enderecoCompleto: string;
  cidade?: string;
  uf?: string;
  email: string;
  qsa: QsaPartner[];
  managingPartnerFullName: string;
  partnerFirstName: string;
  rawPhone: string;
  normalizedWhatsapp: string | null;
  phoneStatus: DiscoveredPhoneStatus;
  phoneStatusLabel: string;
  fitScore: number;
  fitJustification: string;
  personalizedOpener: string;
  isCompetitor: boolean;
  isDuplicate: boolean;
  discoverySource: "Google Places" | "OpenStreetMap";
  registrySource?: "BrasilAPI" | "MinhaReceita" | "OpenCNPJ";
  fieldSources: CompanyFieldSources;
  website: string;
}

export interface IcpDiscoveryResponse {
  profile: BusinessProfileDto;
  companies: IcpDiscoveredCompany[];
  lookupErrors?: Array<{ cnpj: string; message: string }>;
  notices?: string[];
  totalAvailable?: number;
  hasMore?: boolean;
  stats: {
    totalEvaluated: number;
    compatibleCount: number;
    filteredCompetitorsCount: number;
    filteredDuplicatesCount: number;
  };
}

function normalizeCnaeDigits(cnae: string | null | undefined): string {
  return (cnae ?? "").replace(/\D/g, "").slice(0, 7);
}

function toTitleCaseWord(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Extrai o primeiro nome formatado do Sócio-Administrador no QSA para abordagem nominal.
 */
export function extractManagingPartnerFirstName(
  qsa: QsaPartner[],
  fallbackName: string
): { fullName: string; firstName: string } {
  const priorityPartner =
    qsa.find((p) =>
      /administrador|diretor|presidente|titular|gerente|propriet[aá]rio|representante/i.test(
        p.qualificacao
      )
    ) ??
    qsa[0];

  const fullNameRaw = priorityPartner?.nome?.trim() || fallbackName;
  const formattedFullName = fullNameRaw
    .split(/\s+/)
    .filter(Boolean)
    .map((part) =>
      ["da", "de", "do", "das", "dos", "e"].includes(part.toLowerCase())
        ? part.toLowerCase()
        : toTitleCaseWord(part)
    )
    .join(" ");

  const firstToken =
    formattedFullName.split(/\s+/).find((w) => w.length >= 2) || "Decisor";

  return {
    fullName: formattedFullName,
    firstName: toTitleCaseWord(firstToken),
  };
}

function buildFallbackIcpAnalysis(company: {
  razaoSocial: string;
  nomeFantasia: string | null;
  cnaePrincipal: string;
  cnaeCodigo: string;
  cidade: string | null;
  uf: string | null;
}): {
  icpTargetCnaes: IcpTargetCnae[];
  icpKeywords: string[];
  approachTrigger: string;
  analysisSummary: string;
} {
  const cnaeLower = company.cnaePrincipal.toLowerCase();
  const displayName = company.nomeFantasia || company.razaoSocial;
  const ownDigits = normalizeCnaeDigits(company.cnaeCodigo);
  const isNoronhaRefrigeracao =
    ownDigits === NORONHA_REFRIGERACAO_CNAE_DIGITS;

  let catalog: IcpTargetCnae[] = isNoronhaRefrigeracao
    ? NORONHA_DEFAULT_ICP_TARGETS
    : [
        {
          codigo: "8630-5/04",
          descricao: "Atividade odontológica e clínicas especializadas",
          motivo:
            "Alto ticket médio e necessidade recorrente de agenda e pós-venda via WhatsApp.",
        },
        {
          codigo: "4781-4/00",
          descricao: "Comércio varejista e redes estruturadas",
          motivo:
            "Volume comercial que demanda qualificação rápida e atendimento automatizado.",
        },
        {
          codigo: "6920-6/01",
          descricao: "Escritórios de contabilidade e consultoria empresarial",
          motivo:
            "Decisores B2B acessíveis em QSA com dor clara de captação previsível de clientes.",
        },
        {
          codigo: "4930-2/02",
          descricao: "Transporte rodoviário de cargas e logística B2B",
          motivo:
            "Operações regionais que fecham contratos recorrentes via prospecção ativa.",
        },
        {
          codigo: "4321-5/00",
          descricao: "Engenharia elétrica, instalações e energia solar",
          motivo:
            "Ticket elevado e equipes de vendas externas que precisam de leads qualificados.",
        },
      ];

  let keywords = isNoronhaRefrigeracao
    ? NORONHA_DEFAULT_ICP_KEYWORDS
    : [
        "Clínicas e Saúde Privada",
        "Contabilidade Consultiva",
        "Engenharia e Energia Solar",
        "Transportadoras e Logística",
        "Distribuidoras B2B",
      ];

  let approachTrigger = isNoronhaRefrigeracao
    ? `Olá {{nome}}, aqui é da Noronha Refrigeração Industrial. Vi que a {{empresa}} depende de temperatura controlada e queria entender se há alguma necessidade em refrigeração ou ventilação industrial/comercial que nossa equipe possa avaliar.`
    : `Olá {{nome}}, notei a atuação da {{empresa}} e quis conectar nossa operação da ${displayName} para acelerar a captação previsível de clientes B2B no WhatsApp com qualificação automática.`;

  if (
    !isNoronhaRefrigeracao &&
    (cnaeLower.includes("software") ||
      cnaeLower.includes("tecnologia") ||
      cnaeLower.includes("informática") ||
      cnaeLower.includes("consultoria") ||
      cnaeLower.includes("dados"))
  ) {
    keywords = [
      "Clínicas Médicas e Odontológicas",
      "Imobiliárias e Incorporadoras",
      "Indústrias e Metalúrgicas",
      "Energia Solar B2B",
      "Distribuidoras Atacadistas",
    ];
    approachTrigger = `Oi {{nome}}, vi que a {{empresa}} atua em um mercado competitivo. Aqui na ${displayName} ajudamos empresas desse perfil a transformar prospecção fria em reuniões qualificadas no WhatsApp sem aumentar custo operacional.`;
  } else if (
    !isNoronhaRefrigeracao &&
    (cnaeLower.includes("comércio") ||
      cnaeLower.includes("atacado") ||
      cnaeLower.includes("indústria"))
  ) {
    catalog = [
      {
        codigo: "4711-3/02",
        descricao: "Supermercados, redes de varejo e distribuidores",
        motivo: "Compradores recorrentes com alto giro de estoque e necessidade de reposição ágil.",
      },
      {
        codigo: "5611-2/01",
        descricao: "Restaurantes, redes de alimentação e hotelaria",
        motivo: "Demanda contínua por fornecedores confiáveis com atendimento direto no WhatsApp.",
      },
      {
        codigo: "4120-4/00",
        descricao: "Construção civil e incorporadoras",
        motivo: "Compras em volume e contratos de médio/longo prazo.",
      },
      {
        codigo: "4530-7/03",
        descricao: "Comércio de peças, oficinas e centros automotivos",
        motivo: "Alta recorrência de pedidos B2B e decisão concentrada no sócio-administrador.",
      },
    ];
    keywords = [
      "Redes de Varejo",
      "Construtoras e Incorporadoras",
      "Alimentação e Food Service",
      "Autocentros e Oficinas",
    ];
    approachTrigger = `Olá {{nome}}, tudo bem? A ${displayName} atende empresas como a {{empresa}} com fornecimento ágil e condições B2B diretas. Posso te enviar nossa apresentação comercial?`;
  }

  // Garante que o próprio CNAE da empresa nunca entre na lista de ICP comprador
  const filteredTargets = catalog
    .filter((item) => {
      const targetDigits = normalizeCnaeDigits(item.codigo);
      return (
        targetDigits !== ownDigits &&
        targetDigits !== NORONHA_REFRIGERACAO_CNAE_DIGITS
      );
    })
    .slice(0, isNoronhaRefrigeracao ? 7 : 6);

  return {
    icpTargetCnaes: filteredTargets,
    icpKeywords: keywords,
    approachTrigger,
    analysisSummary: isNoronhaRefrigeracao
      ? `ICP inicial da Noronha Refrigeração Industrial (${NORONHA_REFRIGERACAO_CNAE}) priorizando indústria alimentícia, supermercados, frigoríficos, clínicas e hospitais, e logística refrigerada em ${company.cidade ?? "Brasil"}/${company.uf ?? "BR"}.`
      : `ICP calibrado para ${displayName} (${company.cnaePrincipal}) em ${company.cidade ?? "Brasil"}/${company.uf ?? "BR"}, priorizando decisores B2B fora do seu próprio CNAE.`,
  };
}

async function generateIcpWithOpenAi(company: {
  razaoSocial: string;
  nomeFantasia: string | null;
  cnaePrincipal: string;
  cnaeCodigo: string;
  cidade: string | null;
  uf: string | null;
}): Promise<{
  icpTargetCnaes: IcpTargetCnae[];
  icpKeywords: string[];
  approachTrigger: string;
  analysisSummary: string;
} | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const ownDigits = normalizeCnaeDigits(company.cnaeCodigo);
  const isNoronhaRefrigeracao =
    ownDigits === NORONHA_REFRIGERACAO_CNAE_DIGITS;
  const noronhaInstructions = isNoronhaRefrigeracao
    ? ` Priorize nesta ordem os nichos de refrigeração contínua: indústria alimentícia, supermercados, frigoríficos, clínicas, hospitais e logística refrigerada/cadeia fria. Considere estes CNAEs válidos como referência: 1096-1/00, 4711-3/02, 1011-2/01, 8630-5/02, 8610-1/01 e 5211-7/99.`
    : "";

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `Você é um estrategista B2B de ICP no Brasil. Gere até 6 CNAEs compradores adequados ao negócio informado; nunca inclua o CNAE da própria empresa nem o CNAE concorrente ${NORONHA_REFRIGERACAO_CNAE}.${noronhaInstructions} Use CNAEs válidos, 5 palavras-chave comerciais e um gatilho curto para WhatsApp com {{nome}} e {{empresa}}. Não prometa serviços ou especificações não informados. Retorne JSON exato: {"icpTargetCnaes": [{"codigo": "0000-0/00", "descricao": string, "motivo": string}], "icpKeywords": [string], "approachTrigger": string, "analysisSummary": string}.`,
          },
          {
            role: "user",
            content: `Empresa: ${company.nomeFantasia || company.razaoSocial}\nCNAE Principal: ${company.cnaePrincipal}\nLocalização: ${company.cidade ?? ""}/${company.uf ?? ""}`,
          },
        ],
      }),
    });

    if (!response.ok) return null;

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content;
    if (!raw) return null;

    const parsed = JSON.parse(raw) as {
      icpTargetCnaes?: IcpTargetCnae[];
      icpKeywords?: string[];
      approachTrigger?: string;
      analysisSummary?: string;
    };

    if (
      !Array.isArray(parsed.icpTargetCnaes) ||
      parsed.icpTargetCnaes.length === 0 ||
      !parsed.approachTrigger
    ) {
      return null;
    }

    const icpTargetCnaes = parsed.icpTargetCnaes
      .filter((c) => {
        const targetDigits = normalizeCnaeDigits(c.codigo);
        return (
          targetDigits !== ownDigits &&
          targetDigits !== NORONHA_REFRIGERACAO_CNAE_DIGITS
        );
      })
      .slice(0, 6);
    if (icpTargetCnaes.length === 0) return null;

    return {
      icpTargetCnaes,
      icpKeywords: Array.isArray(parsed.icpKeywords)
        ? parsed.icpKeywords.slice(0, 6)
        : [],
      approachTrigger: parsed.approachTrigger,
      analysisSummary:
        parsed.analysisSummary ||
        `ICP gerado por IA para ${company.nomeFantasia || company.razaoSocial}.`,
    };
  } catch {
    return null;
  }
}

function mapProfileRecord(record: {
  id: string;
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cnaePrincipal: string;
  cnaeCodigo: string;
  cidade: string | null;
  uf: string | null;
  porte: string | null;
  icpTargetCnaes: unknown;
  icpKeywords: unknown;
  approachTrigger: string;
  analysisSummary: string | null;
  updatedAt: Date;
}): BusinessProfileDto {
  return {
    id: record.id,
    cnpj: record.cnpj,
    razaoSocial: record.razaoSocial,
    nomeFantasia: record.nomeFantasia,
    cnaePrincipal: record.cnaePrincipal,
    cnaeCodigo: record.cnaeCodigo,
    cidade: record.cidade,
    uf: record.uf,
    porte: record.porte,
    icpTargetCnaes: Array.isArray(record.icpTargetCnaes)
      ? (record.icpTargetCnaes as unknown as IcpTargetCnae[])
      : [],
    icpKeywords: Array.isArray(record.icpKeywords)
      ? record.icpKeywords.map((k) => String(k))
      : [],
    approachTrigger: record.approachTrigger,
    analysisSummary: record.analysisSummary,
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function getActiveBusinessProfile(): Promise<BusinessProfileDto | null> {
  const latest = await prisma.businessProfile.findFirst({
    orderBy: { updatedAt: "desc" },
  });
  return latest ? mapProfileRecord(latest) : null;
}

/**
 * Consulta o CNPJ do próprio usuário na BrasilAPI, gera inteligência de ICP
 * (CNAEs compradores, palavras-chave e gatilho personalizado) e salva no banco.
 */
export async function analyzeAndSaveMyBusinessCnpj(
  rawCnpj: string
): Promise<BusinessProfileDto> {
  const enriched = await lookupCnpjFromBrasilApi(rawCnpj);
  const cnaeCodigo = normalizeCnaeDigits(enriched.cnaeCodigo);

  const aiResult =
    (await generateIcpWithOpenAi({
      razaoSocial: enriched.razaoSocial,
      nomeFantasia: enriched.nomeFantasia,
      cnaePrincipal: enriched.cnaePrincipal,
      cnaeCodigo,
      cidade: enriched.cidade,
      uf: enriched.uf,
    })) ??
    buildFallbackIcpAnalysis({
      razaoSocial: enriched.razaoSocial,
      nomeFantasia: enriched.nomeFantasia,
      cnaePrincipal: enriched.cnaePrincipal,
      cnaeCodigo,
      cidade: enriched.cidade,
      uf: enriched.uf,
    });

  const saved = await prisma.businessProfile.upsert({
    where: { cnpj: sanitizeCnpj(enriched.cnpj) },
    update: {
      razaoSocial: enriched.razaoSocial,
      nomeFantasia: enriched.nomeFantasia,
      cnaePrincipal: enriched.cnaePrincipal,
      cnaeCodigo,
      cidade: enriched.cidade,
      uf: enriched.uf,
      porte: enriched.porte,
      icpTargetCnaes: aiResult.icpTargetCnaes as unknown as Prisma.InputJsonValue,
      icpKeywords: aiResult.icpKeywords as unknown as Prisma.InputJsonValue,
      approachTrigger: aiResult.approachTrigger,
      analysisSummary: aiResult.analysisSummary,
    },
    create: {
      cnpj: sanitizeCnpj(enriched.cnpj),
      razaoSocial: enriched.razaoSocial,
      nomeFantasia: enriched.nomeFantasia,
      cnaePrincipal: enriched.cnaePrincipal,
      cnaeCodigo,
      cidade: enriched.cidade,
      uf: enriched.uf,
      porte: enriched.porte,
      icpTargetCnaes: aiResult.icpTargetCnaes as unknown as Prisma.InputJsonValue,
      icpKeywords: aiResult.icpKeywords as unknown as Prisma.InputJsonValue,
      approachTrigger: aiResult.approachTrigger,
      analysisSummary: aiResult.analysisSummary,
    },
  });

  return mapProfileRecord(saved);
}

/**
 * Importa as empresas selecionadas usando o primeiro nome do Sócio-Administrador
 * como `lead.name`, cria campanha personalizada citando o sócio e a empresa,
 * e dispara o lote inicial via `campaignDispatcher`.
 */
export async function launchIcpCampaignForLeads(params: {
  campaignName?: string;
  companies: IcpDiscoveredCompany[];
}): Promise<{
  importSummary: ImportLeadsSummary;
  campaignId: string | null;
  campaignName: string | null;
  dispatchSummary: DispatchSummary | null;
}> {
  const profile = await getActiveBusinessProfile();

  const importSummary = await saveCapturedLeads(
    params.companies.map((c) => ({
      name: c.managingPartnerFullName || c.nomeFantasia,
      phone: c.normalizedWhatsapp ?? c.rawPhone,
      email: c.email,
      companyName: c.nomeFantasia || c.razaoSocial,
      source: "CNPJ_FILTER",
      notes: `Score ICP: ${c.fitScore}/100 | Sócio-Admin: ${c.managingPartnerFullName} | ${c.fitJustification} | Descoberta: ${c.discoverySource}${c.registrySource ? ` | Cadastro: ${c.registrySource}` : ""}`,
      cnpjData: c.cnpj ? {
        cnpj: c.cnpj,
        razaoSocial: c.razaoSocial,
        nomeFantasia: c.nomeFantasia,
        cnaePrincipal: c.cnaePrincipal || "Não informado",
        dataAbertura: c.dataAbertura,
        porte: c.porte,
        capitalSocial: c.capitalSocial,
        situacaoCadastral: c.situacaoCadastral,
        enderecoCompleto: c.enderecoCompleto,
        qsa: c.qsa,
      } : undefined,
    }))
  );

  // Localiza todos os leads selecionados (recém-salvos ou já existentes) para inscrever na campanha
  const phonesToEnroll = params.companies
    .map((c) => c.normalizedWhatsapp)
    .filter((p): p is string => Boolean(p));

  if (phonesToEnroll.length === 0) {
    return {
      importSummary,
      campaignId: null,
      campaignName: null,
      dispatchSummary: null,
    };
  }

  const leadsToEnroll = await prisma.lead.findMany({
    where: { phone: { in: phonesToEnroll } },
    select: { id: true },
  });

  if (leadsToEnroll.length === 0) {
    return {
      importSummary,
      campaignId: null,
      campaignName: null,
      dispatchSummary: null,
    };
  }

  const templateSlug = `icp_nominal_${Date.now()}`;
  const templateBody =
    profile?.approachTrigger ||
    "Olá {{nome}}, vi que a {{empresa}} atua em {{cnae}} e gostaria de apresentar uma solução B2B sob medida.";

  const defaultInstance = await prisma.whatsappInstance.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  await prisma.hsmTemplate.create({
    data: {
      name: templateSlug,
      category: "MARKETING",
      language: "pt_BR",
      bodyText: templateBody,
      variables: ["nome", "empresa", "cnae", "cidade"],
      status: "APPROVED",
      whatsappInstanceId: defaultInstance?.id ?? null,
    },
  });

  const finalCampaignName =
    params.campaignName?.trim() ||
    `Prospecção ICP ${profile?.nomeFantasia || profile?.razaoSocial || "Meu CNPJ"}`;

  const campaign = await prisma.campaign.create({
    data: {
      name: finalCampaignName,
      description:
        "Campanha gerada automaticamente pela Inteligência de ICP do Meu CNPJ com abordagem nominal ao Sócio-Administrador.",
      status: "RUNNING",
      hsmTemplateName: templateSlug,
      smartAiOpening: true,
      minDelaySeconds: 45,
      maxDelaySeconds: 95,
      dailyLimit: 150,
      businessHoursStart: "08:00",
      businessHoursEnd: "18:00",
      businessDaysOnly: true,
      whatsappInstanceId: defaultInstance?.id ?? null,
      campaignLeads: {
        create: leadsToEnroll.map((l) => ({
          leadId: l.id,
          status: "PENDING",
        })),
      },
    },
  });

  const dispatchSummary = await dispatchCampaignBatch({
    campaignId: campaign.id,
    batchSize: leadsToEnroll.length,
    ignoreBusinessHoursForTest: true,
  });

  return {
    importSummary,
    campaignId: campaign.id,
    campaignName: campaign.name,
    dispatchSummary,
  };
}

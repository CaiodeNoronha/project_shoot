import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_PIPELINE_STAGES,
  type LeadSource,
  type LeadTemperature,
} from "../src/types/domain";
import { sanitizeCnpj, sanitizePhone } from "../src/lib/utils";

const prisma = new PrismaClient();

async function main() {
  console.log("🚀 Iniciando seed do Evolua Prospect...");

  // 1. Etapas padrão do Funil (PipelineStage)
  const stageMap = new Map<string, string>();
  for (const stage of DEFAULT_PIPELINE_STAGES) {
    const upserted = await prisma.pipelineStage.upsert({
      where: { slug: stage.slug },
      update: {
        name: stage.name,
        order: stage.order,
        color: stage.color,
        isDefault: stage.isDefault,
        isWon: stage.isWon,
        isLost: stage.isLost,
      },
      create: {
        name: stage.name,
        slug: stage.slug,
        order: stage.order,
        color: stage.color,
        isDefault: stage.isDefault,
        isWon: stage.isWon,
        isLost: stage.isLost,
      },
    });
    stageMap.set(stage.slug, upserted.id);
  }
  console.log(`✅ ${DEFAULT_PIPELINE_STAGES.length} etapas do funil configuradas.`);

  // 2. Equipe Comercial & Usuários (1 Admin + 2 Vendedores)
  let team = await prisma.team.findFirst({
    where: { name: "Time Comercial B2B" },
  });
  if (!team) {
    team = await prisma.team.create({
      data: {
        name: "Time Comercial B2B",
        description: "Equipe principal de pré-vendas e fechamento via WhatsApp",
        roundRobinEnabled: true,
      },
    });
  }

  const admin = await prisma.user.upsert({
    where: { email: "admin@evoluaprospect.com.br" },
    update: {
      name: "Caio Noronha",
      role: "ADMIN",
      teamId: team.id,
      isActive: true,
      isAvailableInRoundRobin: false,
    },
    create: {
      name: "Caio Noronha",
      email: "admin@evoluaprospect.com.br",
      role: "ADMIN",
      phone: "5511999990000",
      teamId: team.id,
      isActive: true,
      isAvailableInRoundRobin: false,
    },
  });

  const seller1 = await prisma.user.upsert({
    where: { email: "mariana.silva@evoluaprospect.com.br" },
    update: {
      name: "Mariana Silva",
      role: "SELLER",
      teamId: team.id,
      isActive: true,
      isAvailableInRoundRobin: true,
    },
    create: {
      name: "Mariana Silva",
      email: "mariana.silva@evoluaprospect.com.br",
      role: "SELLER",
      phone: "5511999991111",
      teamId: team.id,
      isActive: true,
      isAvailableInRoundRobin: true,
    },
  });

  const seller2 = await prisma.user.upsert({
    where: { email: "lucas.mendes@evoluaprospect.com.br" },
    update: {
      name: "Lucas Mendes",
      role: "SELLER",
      teamId: team.id,
      isActive: true,
      isAvailableInRoundRobin: true,
    },
    create: {
      name: "Lucas Mendes",
      email: "lucas.mendes@evoluaprospect.com.br",
      role: "SELLER",
      phone: "5511999992222",
      teamId: team.id,
      isActive: true,
      isAvailableInRoundRobin: true,
    },
  });
  console.log("✅ Equipe, Admin e 2 Vendedores criados.");

  // 3. Instância WhatsApp Sandbox (API Oficial da Meta)
  const whatsappInstance = await prisma.whatsappInstance.upsert({
    where: { phoneNumberId: "104592837465001" },
    update: {},
    create: {
      name: "Comercial Principal (Sandbox)",
      phoneNumber: "+55 11 4002-8922",
      phoneNumberId: "104592837465001",
      wabaId: "209834756123001",
      accessToken: "EAAG_PLACEHOLDER_TOKEN_CONFIGURE_NA_ETAPA_4",
      webhookVerifyToken: "evolua_prospect_webhook_token",
      status: "DISCONNECTED",
      qualityRating: "GREEN",
    },
  });

  // 3.1 Templates HSM padrão
  await prisma.hsmTemplate.upsert({
    where: { name: "abordagem_b2b_decisor_v1" },
    update: {},
    create: {
      name: "abordagem_b2b_decisor_v1",
      category: "MARKETING",
      language: "pt_BR",
      bodyText:
        "Olá {{nome}}! Notei que a {{empresa}} atua com {{cnae}} em {{cidade}}. Como vocês estão estruturando a aquisição de novos clientes B2B neste trimestre?",
      variables: ["nome", "empresa", "cnae", "cidade"],
      status: "APPROVED",
      whatsappInstanceId: whatsappInstance.id,
    },
  });

  await prisma.hsmTemplate.upsert({
    where: { name: "parabens_cnpj_recem_aberto_v1" },
    update: {},
    create: {
      name: "parabens_cnpj_recem_aberto_v1",
      category: "MARKETING",
      language: "pt_BR",
      bodyText:
        "Oi {{nome}}, parabéns pela operação da {{empresa}} em {{cidade}}! Ajudamos empresas do segmento {{cnae}} a estruturar o comercial no WhatsApp desde o primeiro mês. Faz sentido conversarmos 5 minutos?",
      variables: ["nome", "empresa", "cidade", "cnae"],
      status: "APPROVED",
      whatsappInstanceId: whatsappInstance.id,
    },
  });

  // 4. Configuração Padrão do Agente de IA (SDR Autônomo)
  const existingAgent = await prisma.aiAgentConfig.findFirst();
  if (!existingAgent) {
    await prisma.aiAgentConfig.create({
      data: {
        assistantName: "Clara SDR",
        isActive: true,
        toneOfVoice: "Consultivo, direto, empático e tecnicamente responsável",
        companyContext:
          "A Noronha Refrigeração Industrial oferece soluções de refrigeração e ventilação para aplicações industriais e comerciais. O foco comercial são operações que dependem de temperatura controlada e continuidade, como indústrias alimentícias, supermercados, frigoríficos, clínicas, hospitais e logística refrigerada. Não invente capacidades, escopo, prazos ou preços; entenda a necessidade e encaminhe detalhes técnicos à equipe responsável.",
        systemPrompt:
          "Você é a Clara, SDR da Noronha Refrigeração Industrial. Converse naturalmente pelo WhatsApp, identifique necessidades de refrigeração ou ventilação industrial/comercial e qualifique a operação, a criticidade da temperatura, o escopo e o prazo. Não se apresente como empresa de tecnologia nem prometa soluções, capacidades ou valores não confirmados. Encaminhe oportunidades qualificadas à equipe comercial/técnica.",
        qualificationQuestions: [
          "A operação de vocês depende de produtos, insumos ou ambientes em temperatura controlada?",
          "Que tipo de refrigeração ou ventilação a operação utiliza atualmente?",
          "A necessidade envolve um novo projeto, ampliação, modernização ou suporte técnico?",
          "Qual é a localização e quando vocês precisam avaliar essa necessidade?",
        ],
        handoffCriteria:
          "Realizar transbordo para a equipe comercial/técnica (temperatura HOT e aiActive = false) quando o contato for decisor ou responsável pela operação, confirmar uma necessidade concreta de refrigeração/ventilação ou cadeia fria, e informar interesse em avaliação, projeto ou suporte. Não confirmar preço, capacidade ou prazo sem validação técnica.",
        modelName: "gpt-4o-mini",
        temperature: 0.4,
        maxContextMessages: 15,
      },
    });
  }

  // 5. 10 Leads Fictícios distribuídos no Funil + Dados de CNPJ
  const seedLeads = [
    {
      name: "Roberto Almeida",
      phone: "(11) 98765-4321",
      email: "roberto@metalurgicaalmeida.com.br",
      companyName: "Metalúrgica Almeida Ltda",
      source: "CNPJ_FILTER",
      temperature: "HOT",
      aiActive: false,
      aiSummary:
        "Sócio-diretor confirmou equipe de 6 vendedores externos e busca previsibilidade na prospecção de indústrias no interior de SP. Solicitou reunião para quinta-feira às 14h.",
      stageSlug: "lead-quente-transbordo",
      assignedToId: seller1.id,
      cnpjData: {
        cnpj: "12.345.678/0001-90",
        razaoSocial: "METALURGICA ALMEIDA INDUSTRIA E COMERCIO LTDA",
        nomeFantasia: "Metalúrgica Almeida",
        cnaePrincipal: "2599-3/99 - Fabricação de outros produtos de metal",
        cnaesSecundarios: [
          { codigo: "2511-0/00", descricao: "Fabricação de estruturas metálicas" },
        ],
        dataAbertura: new Date("2016-04-12"),
        porte: "EPP",
        capitalSocial: 450000,
        situacaoCadastral: "ATIVA",
        enderecoCompleto: "Av. Industrial, 1240 - Santo André/SP - CEP 09080-500",
        qsa: [
          { nome: "Roberto Almeida", qualificacao: "Sócio-Administrador" },
          { nome: "Patrícia Almeida", qualificacao: "Sócio" },
        ],
      },
    },
    {
      name: "Dra. Fernanda Costa",
      phone: "(21) 99123-4567",
      email: "fernanda@clinicaodontoplus.com.br",
      companyName: "OdontoPlus Barra",
      source: "GOOGLE_MAPS",
      temperature: "HOT",
      aiActive: false,
      aiSummary:
        "Proprietária de rede com 3 clínicas no RJ. Quer reativar base de 1.800 pacientes e automatizar confirmação e captação corporativa.",
      stageSlug: "em-negociacao",
      assignedToId: seller2.id,
      cnpjData: {
        cnpj: "23.456.789/0001-12",
        razaoSocial: "ODONTOPLUS SERVICOS ODONTOLOGICOS LTDA",
        nomeFantasia: "OdontoPlus Barra",
        cnaePrincipal: "8630-5/04 - Atividade odontológica",
        cnaesSecundarios: [],
        dataAbertura: new Date("2019-08-20"),
        porte: "ME",
        capitalSocial: 180000,
        situacaoCadastral: "ATIVA",
        enderecoCompleto: "Av. das Américas, 3500 - Rio de Janeiro/RJ - CEP 22640-102",
        qsa: [{ nome: "Fernanda Costa", qualificacao: "Sócio-Administrador" }],
      },
    },
    {
      name: "Marcelo Tavares",
      phone: "(31) 98456-7890",
      email: "marcelo@tavareslogistica.com.br",
      companyName: "Tavares Logística Express",
      source: "MANUAL_CNPJ",
      temperature: "WARM",
      aiActive: true,
      aiSummary:
        "Respondeu ao template inicial perguntando sobre integração com ERP e disparo oficial da Meta sem risco de bloqueio.",
      stageSlug: "em-qualificacao-ia",
      assignedToId: null,
      cnpjData: {
        cnpj: "34.567.890/0001-34",
        razaoSocial: "TAVARES TRANSPORTES E LOGISTICA S.A.",
        nomeFantasia: "Tavares Logística",
        cnaePrincipal: "4930-2/02 - Transporte rodoviário de carga",
        cnaesSecundarios: [
          { codigo: "5211-7/99", descricao: "Depósitos de mercadorias para terceiros" },
        ],
        dataAbertura: new Date("2014-02-10"),
        porte: "DEMAIS",
        capitalSocial: 1200000,
        situacaoCadastral: "ATIVA",
        enderecoCompleto: "Rod. Fernão Dias, Km 480 - Contagem/MG - CEP 32210-180",
        qsa: [
          { nome: "Marcelo Tavares", qualificacao: "Diretor Presidente" },
          { nome: "Henrique Tavares", qualificacao: "Diretor Operacional" },
        ],
      },
    },
    {
      name: "Juliana Ribeiro",
      phone: "(41) 99654-3210",
      email: "juliana@studiovitta.com.br",
      companyName: "Studio Vitta Arquitetura",
      source: "INSTAGRAM",
      temperature: "WARM",
      aiActive: true,
      aiSummary:
        "Atua com projetos corporativos em Curitiba. Em qualificação sobre volume mensal de reuniões comerciais.",
      stageSlug: "em-qualificacao-ia",
      assignedToId: null,
      cnpjData: null,
    },
    {
      name: "Eduardo Nogueira",
      phone: "(51) 99234-5678",
      email: "eduardo@nogueirasolar.com.br",
      companyName: "Nogueira Energia Solar",
      source: "GOOGLE_MAPS",
      temperature: "COLD",
      aiActive: true,
      aiSummary: null,
      stageSlug: "prospeccao-iniciada",
      assignedToId: null,
      cnpjData: {
        cnpj: "45.678.901/0001-56",
        razaoSocial: "NOGUEIRA ENGENHARIA E ENERGIA SOLAR LTDA",
        nomeFantasia: "Nogueira Solar",
        cnaePrincipal: "4321-5/00 - Instalação e manutenção elétrica",
        cnaesSecundarios: [],
        dataAbertura: new Date("2021-01-15"),
        porte: "ME",
        capitalSocial: 250000,
        situacaoCadastral: "ATIVA",
        enderecoCompleto: "Av. Farrapos, 2100 - Porto Alegre/RS - CEP 90220-006",
        qsa: [{ nome: "Eduardo Nogueira", qualificacao: "Sócio-Administrador" }],
      },
    },
    {
      name: "Camila Ferreira",
      phone: "(19) 98112-3344",
      email: "camila@ferreiracontabil.com.br",
      companyName: "Ferreira & Associados Contabilidade",
      source: "CNPJ_FILTER",
      temperature: "COLD",
      aiActive: true,
      aiSummary: null,
      stageSlug: "prospeccao-iniciada",
      assignedToId: null,
      cnpjData: {
        cnpj: "56.789.012/0001-78",
        razaoSocial: "FERREIRA SERVICOS CONTABEIS LTDA",
        nomeFantasia: "Ferreira Contabilidade",
        cnaePrincipal: "6920-6/01 - Atividades de contabilidade",
        cnaesSecundarios: [],
        dataAbertura: new Date("2017-11-03"),
        porte: "EPP",
        capitalSocial: 120000,
        situacaoCadastral: "ATIVA",
        enderecoCompleto: "Av. Moraes Salles, 880 - Campinas/SP - CEP 13010-001",
        qsa: [{ nome: "Camila Ferreira", qualificacao: "Sócio-Administrador" }],
      },
    },
    {
      name: "Rafael Borges",
      phone: "(47) 99777-8899",
      email: "rafael@borgesdistribuidora.com.br",
      companyName: "Borges Distribuidora Sul",
      source: "WHATSAPP_GROUP",
      temperature: "COLD",
      aiActive: true,
      aiSummary: null,
      stageSlug: "base-capturada",
      assignedToId: null,
      cnpjData: null,
    },
    {
      name: "Tatiana Moreira",
      phone: "(85) 98888-1212",
      email: "tatiana@moreiraseguros.com.br",
      companyName: "Moreira Corretora de Seguros",
      source: "INSTAGRAM",
      temperature: "COLD",
      aiActive: true,
      aiSummary: null,
      stageSlug: "base-capturada",
      assignedToId: null,
      cnpjData: null,
    },
    {
      name: "Gustavo Prado",
      phone: "(11) 97654-1010",
      email: "gustavo@pradotech.com.br",
      companyName: "Prado Tech Sistemas",
      source: "MANUAL_CNPJ",
      temperature: "HOT",
      aiActive: false,
      aiSummary:
        "Contrato anual fechado após demonstração com o time comercial. Implantação agendada.",
      stageSlug: "fechado-ganho",
      assignedToId: seller1.id,
      cnpjData: {
        cnpj: "67.890.123/0001-90",
        razaoSocial: "PRADO TECH DESENVOLVIMENTO DE SOFTWARE LTDA",
        nomeFantasia: "Prado Tech",
        cnaePrincipal: "6201-5/01 - Desenvolvimento de programas sob encomenda",
        cnaesSecundarios: [],
        dataAbertura: new Date("2020-06-18"),
        porte: "ME",
        capitalSocial: 300000,
        situacaoCadastral: "ATIVA",
        enderecoCompleto: "Rua Vergueiro, 2045 - São Paulo/SP - CEP 04101-000",
        qsa: [{ nome: "Gustavo Prado", qualificacao: "Sócio-Administrador" }],
      },
    },
    {
      name: "André Vasconcelos",
      phone: "(62) 98333-4455",
      email: "andre@vasconcelosagro.com.br",
      companyName: "Vasconcelos Agropecuária",
      source: "GOOGLE_MAPS",
      temperature: "COLD",
      aiActive: false,
      aiSummary: "Informou que só retomará investimentos comerciais no próximo ano.",
      stageSlug: "perdido",
      assignedToId: seller2.id,
      cnpjData: null,
    },
  ] satisfies Array<
    { source: LeadSource; temperature: LeadTemperature } & Record<string, unknown>
  >;

  const createdLeadIds: string[] = [];
  for (const item of seedLeads) {
    const cleanPhone = sanitizePhone(item.phone);
    const stageId = stageMap.get(item.stageSlug)!;

    const lead = await prisma.lead.upsert({
      where: { phone: cleanPhone },
      update: {
        name: item.name,
        email: item.email,
        companyName: item.companyName,
        source: item.source,
        temperature: item.temperature,
        aiActive: item.aiActive,
        aiSummary: item.aiSummary,
        assignedToId: item.assignedToId,
        stageId,
      },
      create: {
        name: item.name,
        phone: cleanPhone,
        email: item.email,
        companyName: item.companyName,
        source: item.source,
        temperature: item.temperature,
        aiActive: item.aiActive,
        aiSummary: item.aiSummary,
        assignedToId: item.assignedToId,
        stageId,
      },
    });
    createdLeadIds.push(lead.id);

    if (item.cnpjData) {
      const cleanCnpj = sanitizeCnpj(item.cnpjData.cnpj);
      await prisma.cnpjData.upsert({
        where: { leadId: lead.id },
        update: {
          cnpj: cleanCnpj,
          razaoSocial: item.cnpjData.razaoSocial,
          nomeFantasia: item.cnpjData.nomeFantasia,
          cnaePrincipal: item.cnpjData.cnaePrincipal,
          cnaesSecundarios: item.cnpjData.cnaesSecundarios,
          dataAbertura: item.cnpjData.dataAbertura,
          porte: item.cnpjData.porte,
          capitalSocial: item.cnpjData.capitalSocial,
          situacaoCadastral: item.cnpjData.situacaoCadastral,
          enderecoCompleto: item.cnpjData.enderecoCompleto,
          qsa: item.cnpjData.qsa,
        },
        create: {
          leadId: lead.id,
          cnpj: cleanCnpj,
          razaoSocial: item.cnpjData.razaoSocial,
          nomeFantasia: item.cnpjData.nomeFantasia,
          cnaePrincipal: item.cnpjData.cnaePrincipal,
          cnaesSecundarios: item.cnpjData.cnaesSecundarios,
          dataAbertura: item.cnpjData.dataAbertura,
          porte: item.cnpjData.porte,
          capitalSocial: item.cnpjData.capitalSocial,
          situacaoCadastral: item.cnpjData.situacaoCadastral,
          enderecoCompleto: item.cnpjData.enderecoCompleto,
          qsa: item.cnpjData.qsa,
        },
      });
    }
  }
  console.log(`✅ ${seedLeads.length} leads fictícios e dados de CNPJ populados.`);

  // 6. Campanha de exemplo e histórico inicial de mensagens
  const existingCampaign = await prisma.campaign.findFirst({
    where: { name: "Prospecção Indústrias SP - Q4" },
  });

  if (!existingCampaign && createdLeadIds.length >= 3) {
    const campaign = await prisma.campaign.create({
      data: {
        name: "Prospecção Indústrias SP - Q4",
        description: "Abordagem ativa via template HSM para decisores industriais",
        status: "RUNNING",
        hsmTemplateName: "abordagem_b2b_decisor_v1",
        hsmLanguage: "pt_BR",
        hsmVariables: { "1": "{{lead.name}}", "2": "{{lead.companyName}}" },
        minDelaySeconds: 45,
        maxDelaySeconds: 120,
        dailyLimit: 120,
        businessHoursStart: "08:30",
        businessHoursEnd: "18:00",
        businessDaysOnly: true,
        whatsappInstanceId: whatsappInstance.id,
        createdById: admin.id,
      },
    });

    await prisma.campaignLead.create({
      data: {
        campaignId: campaign.id,
        leadId: createdLeadIds[0],
        status: "REPLIED",
        sentAt: new Date(Date.now() - 1000 * 60 * 120),
        deliveredAt: new Date(Date.now() - 1000 * 60 * 119),
        readAt: new Date(Date.now() - 1000 * 60 * 115),
        metaMessageId: "wamid.seed.001",
      },
    });

    await prisma.message.createMany({
      data: [
        {
          leadId: createdLeadIds[0],
          campaignId: campaign.id,
          whatsappInstanceId: whatsappInstance.id,
          direction: "OUTBOUND",
          senderType: "CAMPAIGN",
          content:
            "Olá Roberto! Notei que a Metalúrgica Almeida atua forte no setor industrial em Santo André. Como vocês estão estruturando a prospecção B2B para o próximo trimestre?",
          status: "READ",
          metaMessageId: "wamid.seed.001",
          timestamp: new Date(Date.now() - 1000 * 60 * 120),
        },
        {
          leadId: createdLeadIds[0],
          whatsappInstanceId: whatsappInstance.id,
          direction: "INBOUND",
          senderType: "HUMAN",
          content:
            "Oi! Hoje dependemos muito de indicação e nossos 6 vendedores fazem prospecção fria manual.",
          status: "READ",
          metaMessageId: "wamid.seed.002",
          timestamp: new Date(Date.now() - 1000 * 60 * 110),
        },
        {
          leadId: createdLeadIds[0],
          whatsappInstanceId: whatsappInstance.id,
          direction: "OUTBOUND",
          senderType: "AI",
          content:
            "Faz total sentido, Roberto. Quando o time já tem 6 vendedores, automatizar a captura por CNAE/região e a pré-qualificação no WhatsApp libera horas preciosas. Gostaria que um especialista nosso mostrasse na prática quinta às 14h?",
          status: "READ",
          metaMessageId: "wamid.seed.003",
          timestamp: new Date(Date.now() - 1000 * 60 * 105),
        },
        {
          leadId: createdLeadIds[0],
          whatsappInstanceId: whatsappInstance.id,
          direction: "INBOUND",
          senderType: "HUMAN",
          content: "Sim, pode agendar para quinta-feira às 14h!",
          status: "READ",
          metaMessageId: "wamid.seed.004",
          timestamp: new Date(Date.now() - 1000 * 60 * 100),
        },
      ],
    });
  }

  console.log("✨ Seed concluído com sucesso!");
}

main()
  .catch((e) => {
    console.error("❌ Erro ao executar seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

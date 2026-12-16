# Evolua Prospect

Plataforma SaaS B2B all-in-one de **Prospecção Ativa no WhatsApp (API Oficial da Meta)**, **Captura e Enriquecimento de Leads** (Google Maps, Instagram, Grupos do WhatsApp e CNPJ), **Qualificação Autônoma com IA (SDR)** e **CRM Comercial**.

## Estrutura do Projeto (Etapa 1 — Fundação)

```text
├── prisma/
│   ├── schema.prisma             # Schema PostgreSQL (enums nativos)
│   ├── schema.postgresql.prisma  # Referência do schema PostgreSQL
│   └── seed.ts                   # Seed: 7 etapas, Admin, 2 Vendedores e 10 Leads B2B
├── src/
│   ├── app/                      # Next.js App Router (Dashboard, módulos e /api/health)
│   ├── components/               # Componentes UI (Shadcn-style) e Shell SaaS responsivo
│   ├── lib/                      # Singleton Prisma, env Zod e sanitizadores BR (fone/CNPJ)
│   ├── services/                 # Camada de serviços de domínio
│   └── types/                    # Tipagens estritas, enums de domínio e schemas Zod
├── .env.example
└── package.json
```

## Configuração local e deploy (PostgreSQL)

1. Crie um banco PostgreSQL (por exemplo, no Neon) e configure `DATABASE_URL` em `.env` e nas variáveis de ambiente da Vercel.
2. Copie as demais variáveis de ambiente:
   ```bash
   cp .env.example .env
   ```
3. Instale as dependências e sincronize o schema com o banco:
   ```bash
   npm install
   npm run db:push
   npm run db:seed
   ```
4. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```

O build de produção gera o Prisma Client antes de compilar o Next.js (`prisma generate && next build`).

### Descoberta de empresas por nicho

A busca automática cobre o Brasil por padrão e permite filtrar por cidade, UF
ou região. Quando `GOOGLE_PLACES_API_KEY` está configurada, usa Google Places;
sem ela, usa OpenStreetMap/Overpass sem exigir token. A consulta Overpass
envia `Accept` e `User-Agent` identificável e tenta automaticamente mirrors
públicos alternativos quando há erro HTTP ou resposta inválida. O Google Places
pode exigir faturamento habilitado e cobrar pelo uso. As fontes de descoberta
retornam amostras limitadas e não garantem CNPJ ou QSA.

Quando a fonte de descoberta disponibiliza um CNPJ, os dados cadastrais são
enriquecidos via BrasilAPI, MinhaReceita ou OpenCNPJ, sem depender de
`CNPJ_WS_API_TOKEN`. A interface identifica a fonte de descoberta e a fonte
cadastral usada, e informa quando CNPJ/QSA não estão disponíveis. A consulta
aberta do OpenCNPJ é por CNPJ conhecido; não é usada como busca global por CNAE.

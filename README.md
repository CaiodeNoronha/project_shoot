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

### Busca automática de empresas por CNAE

A descoberta de empresas por CNAE e município usa a API Comercial do CNPJ.ws,
disponível no plano Premium. Configure `CNPJ_WS_API_TOKEN` no `.env` local e
nas variáveis de ambiente da Vercel. A aplicação consulta os CNAEs do ICP e a
cidade/UF do perfil; o provedor limita a assinatura a 500 requisições por minuto
e pode ter defasagem cadastral de até 45 dias. Sem token válido, com plano sem
acesso ao endpoint ou ao atingir o limite, a tela exibe a mensagem retornada
para orientar a configuração ou a nova tentativa. Consulte a
[documentação oficial de pesquisa de empresas](https://docs.cnpj.ws/referencia-de-api/api-comercial/pesquisa-de-empresas).

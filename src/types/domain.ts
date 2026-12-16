import { z } from "zod";

// =============================================================================
// Enums & Constantes de Domínio (Espelho exato do schema.postgresql.prisma)
// =============================================================================

export const USER_ROLES = ["ADMIN", "MANAGER", "SELLER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const WHATSAPP_INSTANCE_STATUSES = [
  "DISCONNECTED",
  "PENDING",
  "CONNECTED",
  "ERROR",
] as const;
export type WhatsappInstanceStatus = (typeof WHATSAPP_INSTANCE_STATUSES)[number];

export const LEAD_SOURCES = [
  "GOOGLE_MAPS",
  "INSTAGRAM",
  "WHATSAPP_GROUP",
  "CNPJ_FILTER",
  "MANUAL_CNPJ",
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_TEMPERATURES = ["COLD", "WARM", "HOT"] as const;
export type LeadTemperature = (typeof LEAD_TEMPERATURES)[number];

export const CAMPAIGN_STATUSES = [
  "DRAFT",
  "SCHEDULED",
  "RUNNING",
  "PAUSED",
  "COMPLETED",
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_LEAD_STATUSES = [
  "PENDING",
  "QUEUED",
  "SENT",
  "DELIVERED",
  "READ",
  "REPLIED",
  "FAILED",
  "OPTED_OUT",
] as const;
export type CampaignLeadStatus = (typeof CAMPAIGN_LEAD_STATUSES)[number];

export const MESSAGE_DIRECTIONS = ["INBOUND", "OUTBOUND"] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_SENDER_TYPES = ["CAMPAIGN", "AI", "HUMAN"] as const;
export type MessageSenderType = (typeof MESSAGE_SENDER_TYPES)[number];

export const MESSAGE_STATUSES = [
  "PENDING",
  "SENT",
  "DELIVERED",
  "READ",
  "FAILED",
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

// =============================================================================
// Schemas Zod para Validação Estrita
// =============================================================================

export const UserRoleSchema = z.enum(USER_ROLES);
export const WhatsappInstanceStatusSchema = z.enum(WHATSAPP_INSTANCE_STATUSES);
export const LeadSourceSchema = z.enum(LEAD_SOURCES);
export const LeadTemperatureSchema = z.enum(LEAD_TEMPERATURES);
export const CampaignStatusSchema = z.enum(CAMPAIGN_STATUSES);
export const CampaignLeadStatusSchema = z.enum(CAMPAIGN_LEAD_STATUSES);
export const MessageDirectionSchema = z.enum(MESSAGE_DIRECTIONS);
export const MessageSenderTypeSchema = z.enum(MESSAGE_SENDER_TYPES);
export const MessageStatusSchema = z.enum(MESSAGE_STATUSES);

export interface QsaPartner {
  nome: string;
  qualificacao: string;
  faixaEtaria?: string;
  dataEntradaSociedade?: string;
}

export interface CnaeItem {
  codigo: string;
  descricao: string;
}

// =============================================================================
// Metadados de Apresentação (PT-BR)
// =============================================================================

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  GOOGLE_MAPS: "Google Maps",
  INSTAGRAM: "Instagram",
  WHATSAPP_GROUP: "Grupo WhatsApp",
  CNPJ_FILTER: "Filtro CNPJ",
  MANUAL_CNPJ: "CNPJ Manual",
};

export const LEAD_TEMPERATURE_LABELS: Record<LeadTemperature, string> = {
  COLD: "Frio",
  WARM: "Morno",
  HOT: "Quente",
};

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrador",
  MANAGER: "Gestor",
  SELLER: "Vendedor",
};

export const DEFAULT_PIPELINE_STAGES = [
  {
    name: "Base Capturada",
    slug: "base-capturada",
    order: 1,
    color: "#64748b",
    isDefault: true,
    isWon: false,
    isLost: false,
  },
  {
    name: "Prospecção Iniciada",
    slug: "prospeccao-iniciada",
    order: 2,
    color: "#3b82f6",
    isDefault: false,
    isWon: false,
    isLost: false,
  },
  {
    name: "Em Qualificação (IA)",
    slug: "em-qualificacao-ia",
    order: 3,
    color: "#8b5cf6",
    isDefault: false,
    isWon: false,
    isLost: false,
  },
  {
    name: "Lead Quente (Transbordo)",
    slug: "lead-quente-transbordo",
    order: 4,
    color: "#f97316",
    isDefault: false,
    isWon: false,
    isLost: false,
  },
  {
    name: "Em Negociação",
    slug: "em-negociacao",
    order: 5,
    color: "#eab308",
    isDefault: false,
    isWon: false,
    isLost: false,
  },
  {
    name: "Fechado/Ganho",
    slug: "fechado-ganho",
    order: 6,
    color: "#10b981",
    isDefault: false,
    isWon: true,
    isLost: false,
  },
  {
    name: "Perdido",
    slug: "perdido",
    order: 7,
    color: "#ef4444",
    isDefault: false,
    isWon: false,
    isLost: true,
  },
] as const;

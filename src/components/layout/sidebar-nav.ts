import type { LucideIcon } from "lucide-react";
import {
  Bot,
  KanbanSquare,
  LayoutDashboard,
  Megaphone,
  SearchCheck,
  Settings2,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  description: string;
}

export const SIDEBAR_NAV_ITEMS: NavItem[] = [
  {
    title: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    description: "KPIs em tempo real, funil comercial e simulador de IA SDR",
  },
  {
    title: "Captura & CNPJ",
    href: "/captura",
    icon: SearchCheck,
    description: "Extração Google Maps, Instagram, Grupos e enriquecimento CNPJ",
  },
  {
    title: "Campanhas Ativas",
    href: "/campanhas",
    icon: Megaphone,
    description: "Disparos HSM Meta Oficial com cadência e horário comercial",
  },
  {
    title: "Agente de IA",
    href: "/agente-ia",
    icon: Bot,
    description: "Configuração da SDR autônoma, prompts e critérios de transbordo",
  },
  {
    title: "CRM & Inbox",
    href: "/crm",
    icon: KanbanSquare,
    description: "Funil Kanban em tempo real e atendimento omnichannel WhatsApp",
  },
  {
    title: "Conexão WhatsApp/Equipe",
    href: "/conexoes",
    icon: Settings2,
    description: "Credenciais Meta Cloud API, Templates HSM e roleta de vendedores",
  },
];

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Higieniza um telefone brasileiro para o padrão numérico E.164 sem '+' (ex: 5511999999999).
 * Remove espaços, parênteses, hifens e garante o DDI 55 quando ausente.
 */
export function sanitizePhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";

  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }

  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }

  return digits;
}

/**
 * Formata um número higienizado (ex: 5511999999999) para exibição legível.
 */
export function formatPhoneBR(phone: string): string {
  const clean = sanitizePhone(phone);
  if (clean.length === 13 && clean.startsWith("55")) {
    return `+55 (${clean.slice(2, 4)}) ${clean.slice(4, 9)}-${clean.slice(9)}`;
  }
  if (clean.length === 12 && clean.startsWith("55")) {
    return `+55 (${clean.slice(2, 4)}) ${clean.slice(4, 8)}-${clean.slice(8)}`;
  }
  return phone;
}

/**
 * Higieniza um CNPJ para 14 dígitos numéricos.
 */
export function sanitizeCnpj(rawCnpj: string): string {
  return rawCnpj.replace(/\D/g, "").slice(0, 14);
}

/**
 * Formata um CNPJ de 14 dígitos para XX.XXX.XXX/XXXX-XX.
 */
export function formatCnpj(cnpj: string): string {
  const digits = sanitizeCnpj(cnpj);
  if (digits.length !== 14) return cnpj;
  return digits.replace(
    /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
    "$1.$2.$3/$4-$5"
  );
}

export function formatCurrencyBRL(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

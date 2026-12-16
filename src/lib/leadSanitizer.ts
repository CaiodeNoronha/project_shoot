/**
 * Utilitário centralizado de higienização, validação de celular brasileiro (WhatsApp),
 * validação de CNPJ e preparação para deduplicação no Evolua Prospect.
 */

const VALID_BR_DDDS = new Set([
  "11", "12", "13", "14", "15", "16", "17", "18", "19",
  "21", "22", "24", "27", "28",
  "31", "32", "33", "34", "35", "37", "38",
  "41", "42", "43", "44", "45", "46", "47", "48", "49",
  "51", "53", "54", "55",
  "61", "62", "63", "64", "65", "66", "67", "68", "69",
  "71", "73", "74", "75", "77", "79",
  "81", "82", "83", "84", "85", "86", "87", "88", "89",
  "91", "92", "93", "94", "95", "96", "97", "98", "99",
]);

export interface PhoneSanitizationResult {
  valid: boolean;
  isMobile: boolean;
  normalized: string | null;
  formatted: string | null;
  reason?: string;
}

/**
 * Padroniza um telefone brasileiro para o formato internacional `55 + DDD + número`
 * (13 dígitos para celulares) e valida se é um celular válido para WhatsApp.
 */
export function sanitizeAndValidateMobile(
  rawPhone: string | null | undefined
): PhoneSanitizationResult {
  if (!rawPhone || typeof rawPhone !== "string") {
    return {
      valid: false,
      isMobile: false,
      normalized: null,
      formatted: null,
      reason: "Telefone não informado",
    };
  }

  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) {
    return {
      valid: false,
      isMobile: false,
      normalized: null,
      formatted: null,
      reason: "Nenhum dígito numérico encontrado",
    };
  }

  // Remove prefixo internacional 00 se houver
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  // Remove zero inicial de operadora/DDD (ex: 011999998888)
  if (digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  // Remove DDI 55 temporariamente para normalizar DDD + número local
  if (digits.startsWith("55") && digits.length >= 12) {
    digits = digits.slice(2);
    if (digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
      digits = digits.slice(1);
    }
  }

  if (digits.length < 10 || digits.length > 11) {
    return {
      valid: false,
      isMobile: false,
      normalized: null,
      formatted: null,
      reason: `Quantidade de dígitos inválida (${digits.length} dígitos locais)`,
    };
  }

  const ddd = digits.slice(0, 2);
  if (!VALID_BR_DDDS.has(ddd)) {
    return {
      valid: false,
      isMobile: false,
      normalized: null,
      formatted: null,
      reason: `DDD brasileiro inválido (${ddd})`,
    };
  }

  let localNumber = digits.slice(2);

  // Caso venha com 8 dígitos locais, verifica se é celular antigo (início 6-9) ou fixo (2-5)
  if (localNumber.length === 8) {
    const firstDigit = localNumber[0];
    if (["2", "3", "4", "5"].includes(firstDigit)) {
      return {
        valid: false,
        isMobile: false,
        normalized: null,
        formatted: null,
        reason: "Telefone fixo detectado (não é celular WhatsApp)",
      };
    }
    if (["6", "7", "8", "9"].includes(firstDigit)) {
      localNumber = `9${localNumber}`;
    }
  }

  if (localNumber.length !== 9 || !localNumber.startsWith("9")) {
    return {
      valid: false,
      isMobile: false,
      normalized: null,
      formatted: null,
      reason: "Número não corresponde a um celular brasileiro válido",
    };
  }

  // Rejeita sequências repetidas óbvias (ex: 999999999)
  if (/^(\d)\1{7,}$/.test(localNumber.slice(1))) {
    return {
      valid: false,
      isMobile: false,
      normalized: null,
      formatted: null,
      reason: "Número sequencial/fictício inválido",
    };
  }

  const normalized = `55${ddd}${localNumber}`;
  const formatted = `+55 (${ddd}) ${localNumber.slice(0, 5)}-${localNumber.slice(5)}`;

  return {
    valid: true,
    isMobile: true,
    normalized,
    formatted,
  };
}

/**
 * Seleciona o primeiro celular válido entre múltiplos telefones retornados por APIs externas (ex: BrasilAPI).
 */
export function pickFirstValidMobile(
  candidates: Array<string | null | undefined>
): PhoneSanitizationResult {
  let lastError: PhoneSanitizationResult = {
    valid: false,
    isMobile: false,
    normalized: null,
    formatted: null,
    reason: "Nenhum telefone disponível",
  };

  for (const candidate of candidates) {
    if (!candidate) continue;
    const res = sanitizeAndValidateMobile(candidate);
    if (res.valid) return res;
    lastError = res;
  }

  return lastError;
}

export function normalizeBrazilianContactPhone(
  rawPhone: string | null | undefined
): PhoneSanitizationResult {
  const mobile = sanitizeAndValidateMobile(rawPhone);
  if (mobile.valid || !rawPhone) return mobile;

  let digits = rawPhone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("55") && digits.length >= 12) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);

  if (digits.length !== 10) return mobile;

  const ddd = digits.slice(0, 2);
  const localNumber = digits.slice(2);
  if (!VALID_BR_DDDS.has(ddd) || !/^[2-5]\d{7}$/.test(localNumber)) {
    return mobile;
  }

  return {
    valid: true,
    isMobile: false,
    normalized: `55${ddd}${localNumber}`,
    formatted: `+55 (${ddd}) ${localNumber.slice(0, 4)}-${localNumber.slice(4)}`,
  };
}

/**
 * Formata entrada de texto como máscara de CNPJ: 00.000.000/0000-00
 */
export function applyCnpjMask(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8)
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12)
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(
      5,
      8
    )}/${digits.slice(8)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(
    5,
    8
  )}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

/**
 * Valida dígitos verificadores (Módulo 11) de um CNPJ brasileiro.
 */
export function isValidCnpj(rawCnpj: string): boolean {
  const cnpj = rawCnpj.replace(/\D/g, "");
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const calcDigit = (base: string, weights: number[]) => {
    let sum = 0;
    for (let i = 0; i < weights.length; i++) {
      sum += Number(base[i]) * weights[i];
    }
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = calcDigit(cnpj.slice(0, 12), w1);
  if (d1 !== Number(cnpj[12])) return false;

  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d2 = calcDigit(cnpj.slice(0, 13), w2);
  return d2 === Number(cnpj[13]);
}

/**
 * Extrai e deduplica CNPJs válidos de um texto colado em lote (linhas, vírgulas ou espaços).
 */
export function extractCnpjsFromBatch(rawText: string): {
  validCnpjs: string[];
  invalidEntries: string[];
} {
  const tokens = rawText
    .split(/[\s,;|\n\r]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const validCnpjs: string[] = [];
  const invalidEntries: string[] = [];

  for (const token of tokens) {
    const digits = token.replace(/\D/g, "");
    if (!digits) continue;

    if (isValidCnpj(digits)) {
      if (!seen.has(digits)) {
        seen.add(digits);
        validCnpjs.push(digits);
      }
    } else {
      invalidEntries.push(token);
    }
  }

  return { validCnpjs, invalidEntries };
}

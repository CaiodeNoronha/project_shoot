import { prisma } from "@/lib/prisma";
import { getServerEnv } from "@/lib/env";

export interface MetaSendResult {
  success: boolean;
  simulated: boolean;
  metaMessageId: string;
  error?: string;
}

function isPlaceholderToken(token: string | null | undefined): boolean {
  if (!token) return true;
  const trimmed = token.trim();
  return (
    trimmed.length < 20 ||
    trimmed.includes("PLACEHOLDER") ||
    trimmed.includes("CONFIGURE")
  );
}

async function resolveWhatsappCredentials(instanceId?: string | null) {
  const instance = instanceId
    ? await prisma.whatsappInstance.findUnique({ where: { id: instanceId } })
    : await prisma.whatsappInstance.findFirst({
        orderBy: { createdAt: "asc" },
      });

  const phoneNumberId =
    instance?.phoneNumberId || process.env.META_PHONE_NUMBER_ID || "";
  const accessToken =
    instance?.accessToken || process.env.META_ACCESS_TOKEN || "";

  return {
    instance,
    phoneNumberId,
    accessToken,
  };
}

/**
 * Envia uma mensagem via API Oficial da Meta (template HSM ou texto livre dentro da janela de 24h).
 * Caso não haja token real configurado no banco ou no .env, opera em modo simulação automática.
 */
export async function sendMetaWhatsappMessage(params: {
  toPhone: string;
  instanceId?: string | null;
  type: "template" | "text";
  textBody?: string;
  templateName?: string;
  templateLanguage?: string;
  templateVariables?: string[];
}): Promise<MetaSendResult> {
  const { phoneNumberId, accessToken } = await resolveWhatsappCredentials(
    params.instanceId
  );
  const { META_GRAPH_API_VERSION } = getServerEnv();

  if (!phoneNumberId || isPlaceholderToken(accessToken)) {
    const simId = `wamid.sim.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    return {
      success: true,
      simulated: true,
      metaMessageId: simId,
    };
  }

  const endpoint = `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  const payload =
    params.type === "template"
      ? {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: params.toPhone,
          type: "template",
          template: {
            name: params.templateName ?? "abordagem_b2b_decisor_v1",
            language: { code: params.templateLanguage ?? "pt_BR" },
            components:
              params.templateVariables && params.templateVariables.length > 0
                ? [
                    {
                      type: "body",
                      parameters: params.templateVariables.map((value) => ({
                        type: "text",
                        text: value,
                      })),
                    },
                  ]
                : undefined,
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: params.toPhone,
          type: "text",
          text: {
            preview_url: false,
            body: params.textBody ?? "",
          },
        };

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const json = (await response.json()) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      return {
        success: false,
        simulated: false,
        metaMessageId: "",
        error: json.error?.message || `Meta API HTTP ${response.status}`,
      };
    }

    const metaMessageId =
      json.messages?.[0]?.id ?? `wamid.meta.${Date.now()}`;

    return {
      success: true,
      simulated: false,
      metaMessageId,
    };
  } catch (err) {
    return {
      success: false,
      simulated: false,
      metaMessageId: "",
      error:
        err instanceof Error
          ? err.message
          : "Falha de rede ao enviar via Meta Cloud API",
    };
  }
}

"use client";

import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { ImportLeadsSummary } from "@/services/leadCapture.service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ImportSummaryBannerProps {
  summary: ImportLeadsSummary | null;
  onDismiss: () => void;
}

export function ImportSummaryBanner({
  summary,
  onDismiss,
}: ImportSummaryBannerProps) {
  if (!summary) return null;

  const hasErrorsOnly = summary.savedCount === 0 && summary.skipped.length > 0;

  return (
    <div
      className={`rounded-xl border p-4 shadow-sm ${
        hasErrorsOnly
          ? "border-amber-500/30 bg-amber-500/10"
          : "border-emerald-500/30 bg-emerald-500/10"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {hasErrorsOnly ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Resultado da Higienização &amp; Importação
              </span>
              <Badge variant="success">{summary.savedCount} salvos na Base Capturada</Badge>
              {summary.duplicateCount > 0 ? (
                <Badge variant="warning">
                  {summary.duplicateCount} duplicados ignorados
                </Badge>
              ) : null}
              {summary.invalidPhoneCount > 0 ? (
                <Badge variant="destructive">
                  {summary.invalidPhoneCount} sem celular WhatsApp válido
                </Badge>
              ) : null}
            </div>

            {summary.skipped.length > 0 ? (
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border bg-background/70 p-2.5 text-xs">
                {summary.skipped.map((item, idx) => (
                  <div
                    key={`${item.name}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground"
                  >
                    <span className="font-medium text-foreground">
                      {item.name} ({item.rawPhone || "Sem telefone"})
                    </span>
                    <span>{item.reason}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <Button
          variant="ghost"
          size="icon"
          onClick={onDismiss}
          aria-label="Fechar resumo"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ModulePlaceholderProps {
  title: string;
  subtitle: string;
  stage: string;
  icon: LucideIcon;
  plannedFeatures: string[];
  modelsUsed: string[];
}

export function ModulePlaceholder({
  title,
  subtitle,
  stage,
  icon: Icon,
  plannedFeatures,
  modelsUsed,
}: ModulePlaceholderProps) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight">{title}</h2>
              <Badge variant="info">{stage}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>

        <Link href="/">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Dashboard
          </Button>
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Escopo Planejado</CardTitle>
            <CardDescription>
              Funcionalidades de negócio previstas para este módulo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm text-muted-foreground">
              {plannedFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-primary" />
              Modelos Prisma Prontos
            </CardTitle>
            <CardDescription>
              Tabelas e relacionamentos já provisionados na Etapa 1.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {modelsUsed.map((model) => (
              <Badge key={model} variant="secondary" className="font-mono">
                {model}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

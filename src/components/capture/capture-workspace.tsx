"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Database,
  Filter,
  Instagram,
  MapPin,
  MessageCircle,
  SearchCheck,
  Target,
} from "lucide-react";
import type { BusinessProfileDto } from "@/services/icpIntelligence.service";
import type { ImportLeadsSummary } from "@/services/leadCapture.service";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CnpjFilterTab } from "@/components/capture/cnpj-filter-tab";
import { CnpjGeneratorTab } from "@/components/capture/cnpj-generator-tab";
import { IcpDiscoveryTab } from "@/components/capture/icp-discovery-tab";
import { ImportSummaryBanner } from "@/components/capture/import-summary-banner";
import {
  GoogleMapsCaptureTab,
  InstagramCaptureTab,
  WhatsappGroupsCaptureTab,
} from "@/components/capture/multichannel-tabs";

interface CaptureWorkspaceProps {
  initialStats: {
    totalLeads: number;
    baseCapturadaCount: number;
    enrichedCnpjCount: number;
  };
  initialBusinessProfile: BusinessProfileDto | null;
}

export function CaptureWorkspace({
  initialStats,
  initialBusinessProfile,
}: CaptureWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState(
    initialBusinessProfile ? "icp-discovery" : "cnpj-generator"
  );
  const [importSummary, setImportSummary] =
    React.useState<ImportLeadsSummary | null>(null);
  const [stats, setStats] = React.useState(initialStats);

  function handleImportComplete(summary: ImportLeadsSummary) {
    setImportSummary(summary);
    if (summary.savedCount > 0) {
      const cnpjAdded = summary.savedLeads.filter((l) => l.hasCnpj).length;
      setStats((prev) => ({
        totalLeads: prev.totalLeads + summary.savedCount,
        baseCapturadaCount: prev.baseCapturadaCount + summary.savedCount,
        enrichedCnpjCount: prev.enrichedCnpjCount + cnpjAdded,
      }));
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Metrics */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Total na Base
              </p>
              <p className="mt-1 text-2xl font-bold">{stats.totalLeads}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Database className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Etapa &quot;Base Capturada&quot;
              </p>
              <p className="mt-1 text-2xl font-bold">
                {stats.baseCapturadaCount}
              </p>
            </div>
            <Badge variant="info">Prontos p/ Campanha</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                CNPJs Enriquecidos (QSA)
              </p>
              <p className="mt-1 text-2xl font-bold">
                {stats.enrichedCnpjCount}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <SearchCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Feedback Banner */}
      <ImportSummaryBanner
        summary={importSummary}
        onDismiss={() => setImportSummary(null)}
      />

      {/* Tabs Multicanal */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full justify-start">
          <TabsTrigger value="icp-discovery">
            <Target className="h-4 w-4" />
            Compatíveis c/ Meu CNPJ
          </TabsTrigger>
          <TabsTrigger value="cnpj-generator">
            <Building2 className="h-4 w-4" />
            Gerador por CNPJ
          </TabsTrigger>
          <TabsTrigger value="cnpj-filter">
            <Filter className="h-4 w-4" />
            Filtro Avançado CNPJ
          </TabsTrigger>
          <TabsTrigger value="google-maps">
            <MapPin className="h-4 w-4" />
            Google Maps
          </TabsTrigger>
          <TabsTrigger value="instagram">
            <Instagram className="h-4 w-4" />
            Instagram
          </TabsTrigger>
          <TabsTrigger value="whatsapp-groups">
            <MessageCircle className="h-4 w-4" />
            Grupos WhatsApp
          </TabsTrigger>
        </TabsList>

        <TabsContent value="icp-discovery">
          <IcpDiscoveryTab
            initialProfile={initialBusinessProfile}
            onImportComplete={handleImportComplete}
          />
        </TabsContent>

        <TabsContent value="cnpj-generator">
          <CnpjGeneratorTab onImportComplete={handleImportComplete} />
        </TabsContent>

        <TabsContent value="cnpj-filter">
          <CnpjFilterTab
            initialProfile={initialBusinessProfile}
            onImportComplete={handleImportComplete}
          />
        </TabsContent>

        <TabsContent value="google-maps">
          <GoogleMapsCaptureTab onImportComplete={handleImportComplete} />
        </TabsContent>

        <TabsContent value="instagram">
          <InstagramCaptureTab onImportComplete={handleImportComplete} />
        </TabsContent>

        <TabsContent value="whatsapp-groups">
          <WhatsappGroupsCaptureTab onImportComplete={handleImportComplete} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

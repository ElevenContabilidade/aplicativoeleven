"use client";

import { useState } from "react";
import { UploadCloud } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { FiscalChecklist } from "@/components/departments/fiscal-checklist";
import { GuiaFiscalBulkImportDialog } from "@/components/fiscal/guia-fiscal-bulk-import-dialog";
import { GuiasFiscaisControl } from "@/components/fiscal/guias-fiscais-control";

export default function FiscalPage() {
  const [bulkOpen, setBulkOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Fiscal"
        description="Apurações, obrigações acessórias, notas e pendências fiscais da carteira."
        actions={
          <Button variant="outline" onClick={() => setBulkOpen(true)}>
            <UploadCloud className="size-3.5" /> Carregar guias fiscais
          </Button>
        }
      />

      <Tabs defaultValue="checklist">
        <TabsList className="mb-4">
          <TabsTrigger value="checklist">Checklist</TabsTrigger>
          <TabsTrigger value="guias">Guias fiscais</TabsTrigger>
        </TabsList>

        <TabsContent value="checklist"><FiscalChecklist /></TabsContent>
        <TabsContent value="guias"><GuiasFiscaisControl /></TabsContent>
      </Tabs>

      <GuiaFiscalBulkImportDialog open={bulkOpen} onOpenChange={setBulkOpen} />
    </div>
  );
}

"use client";

import { useState } from "react";
import { UploadCloud } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { FiscalChecklist } from "@/components/departments/fiscal-checklist";
import { GuiaFiscalBulkImportDialog } from "@/components/fiscal/guia-fiscal-bulk-import-dialog";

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
      <FiscalChecklist />
      <GuiaFiscalBulkImportDialog open={bulkOpen} onOpenChange={setBulkOpen} />
    </div>
  );
}

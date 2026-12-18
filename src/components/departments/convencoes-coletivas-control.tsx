"use client";

import { useMemo, useState } from "react";
import { Plus, Scale, Pencil, Trash2, Paperclip } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store/app-store";
import { ConvencaoFormDialog } from "@/components/departments/convencao-form-dialog";
import { ConvencaoDetailDialog } from "@/components/departments/convencao-detail-dialog";
import { statusConvencaoColetiva, type StatusConvencao } from "@/lib/convencoes-coletivas";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { ConvencaoColetiva } from "@/lib/types";

const STATUS_STYLE: Record<StatusConvencao, string> = {
  Vigente: "bg-status-success-bg text-status-success",
  "Próxima do vencimento": "bg-status-warning-bg text-status-warning",
  Vencida: "bg-status-danger-bg text-status-danger",
};

export function ConvencoesColetivasControl() {
  const convencoesColetivas = useAppStore((s) => s.convencoesColetivas);
  const deleteConvencaoColetiva = useAppStore((s) => s.deleteConvencaoColetiva);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ConvencaoColetiva | null>(null);
  const [detalhe, setDetalhe] = useState<ConvencaoColetiva | null>(null);

  const linhas = useMemo(
    () =>
      [...convencoesColetivas]
        .map((c) => ({ convencao: c, status: statusConvencaoColetiva(c.vigenciaFim) }))
        .sort((a, b) => a.convencao.vigenciaFim.localeCompare(b.convencao.vigenciaFim)),
    [convencoesColetivas]
  );

  function handleNova() {
    setEditing(null);
    setFormOpen(true);
  }

  function handleEditar(c: ConvencaoColetiva) {
    setEditing(c);
    setFormOpen(true);
  }

  function handleExcluir(c: ConvencaoColetiva) {
    if (confirm(`Excluir a convenção do "${c.sindicato}"? Essa ação não pode ser desfeita.`)) {
      deleteConvencaoColetiva(c.id);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Scale className="size-4 text-wine-600" /> Convenções coletivas</CardTitle>
        <Button size="sm" onClick={handleNova}><Plus className="size-3.5" /> Nova convenção</Button>
      </CardHeader>
      <CardContent className="pt-4">
        <p className="mb-3 text-[11px] text-sand-500">
          Biblioteca das convenções coletivas dos sindicatos — piso salarial, direitos e obrigações sempre à mão, sem precisar abrir o
          PDF toda vez.
        </p>
        {linhas.length === 0 ? (
          <div className="rounded-2xl border border-sand-200 bg-white py-10 text-center text-sand-400">
            Nenhuma convenção coletiva cadastrada ainda.
          </div>
        ) : (
          <div className="space-y-3">
            {linhas.map(({ convencao: c, status }) => (
              <div key={c.id} className="rounded-2xl border border-sand-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetalhe(c)}
                        className="font-semibold text-sand-900 hover:text-wine-700 hover:underline"
                      >
                        {c.apelido || c.sindicato}
                      </button>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLE[status]}`}>{status}</span>
                    </div>
                    {c.apelido && <p className="truncate text-[11px] text-sand-400">{c.sindicato}</p>}
                    <p className="mt-0.5 text-xs text-sand-500">
                      {c.categoria && `${c.categoria} · `}
                      Vigência {formatDate(c.vigenciaInicio)} – {formatDate(c.vigenciaFim)}
                      {!!c.pisoSalarial && ` · Piso ${formatCurrency(c.pisoSalarial)}`}
                    </p>
                    {c.abrangencia && <p className="mt-1 text-xs text-sand-500">Abrangência: {c.abrangencia}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleEditar(c)}
                      title="Editar"
                      className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-sand-100 hover:text-wine-700"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExcluir(c)}
                      title="Excluir"
                      className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-status-danger-bg hover:text-status-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
                {c.resumo && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-sand-50 p-3 text-xs text-sand-700">{c.resumo}</p>}
                {c.anexoUrl && (
                  <a
                    href={c.anexoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 flex w-fit items-center gap-1.5 text-xs text-wine-700 hover:underline"
                  >
                    <Paperclip className="size-3.5" /> {c.anexoNome ?? "Ver anexo"}
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
      <ConvencaoFormDialog key={editing?.id ?? "nova"} open={formOpen} onOpenChange={setFormOpen} convencao={editing} />
      <ConvencaoDetailDialog convencao={detalhe} onClose={() => setDetalhe(null)} />
    </Card>
  );
}

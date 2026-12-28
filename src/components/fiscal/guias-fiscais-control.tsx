"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { Eye, RotateCcw, CheckCircle2, Trash2, Receipt, Clock, AlertTriangle, CircleDollarSign, Calculator, Landmark } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricCard } from "@/components/dashboard/metric-card";
import { useAppStore } from "@/lib/store/app-store";
import { TIPOS_GUIA_FISCAL, type TipoGuiaFiscal, type GuiaFiscal } from "@/lib/types";
import { statusGuiaFiscal, type StatusGuiaFiscal } from "@/lib/guia-fiscal-status";
import { recalcularGuiaFiscal, type RecalculoGuia } from "@/lib/guia-fiscal-recalculo";
import { RecalcularGuiaOficialDialog } from "@/components/fiscal/recalcular-guia-oficial-dialog";
import { formatCurrency, formatDate } from "@/lib/utils";

const HOJE = new Date().toISOString().slice(0, 10);

/** Acompanhamento das guias fiscais (DARF/GPS/DAS) já carregadas pra cada
 * cliente — ver, corrigir campos lidos errado, marcar como paga e excluir.
 * Criar novas guias é feito pelo importador em lote ("Carregar guias fiscais"). */
export function GuiasFiscaisControl() {
  const guiasFiscais = useAppStore((s) => s.guiasFiscais);
  const clients = useAppStore((s) => s.clients);
  const updateGuiaFiscal = useAppStore((s) => s.updateGuiaFiscal);
  const deleteGuiaFiscal = useAppStore((s) => s.deleteGuiaFiscal);

  const [busca, setBusca] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<TipoGuiaFiscal | "Todos">("Todos");
  const [filtroStatus, setFiltroStatus] = useState<StatusGuiaFiscal | "Todos">("Todos");
  const [recalculos, setRecalculos] = useState<Record<string, RecalculoGuia>>({});
  const [guiaOficial, setGuiaOficial] = useState<GuiaFiscal | null>(null);

  const linhas = guiasFiscais
    .map((guia) => ({ guia, cliente: clients.find((c) => c.id === guia.clienteId) }))
    .filter(({ cliente }) => !busca.trim() || (cliente?.dados.razaoSocial ?? "").toLowerCase().includes(busca.trim().toLowerCase()))
    .filter(({ guia }) => filtroTipo === "Todos" || guia.tipo === filtroTipo)
    .filter(({ guia }) => filtroStatus === "Todos" || statusGuiaFiscal(guia, HOJE) === filtroStatus)
    .sort((a, b) => b.guia.vencimento.localeCompare(a.guia.vencimento));

  const emAberto = guiasFiscais.filter((g) => statusGuiaFiscal(g, HOJE) === "Em aberto");
  const vencidas = guiasFiscais.filter((g) => statusGuiaFiscal(g, HOJE) === "Vencido");
  const pagas = guiasFiscais.filter((g) => statusGuiaFiscal(g, HOJE) === "Pago");

  function togglePaga(id: string, pagaAtual: boolean | undefined) {
    updateGuiaFiscal(id, pagaAtual ? { paga: false, dataPagamento: undefined } : { paga: true, dataPagamento: HOJE });
  }

  function excluir(id: string) {
    if (!confirm("Excluir esta guia fiscal? Essa ação não pode ser desfeita.")) return;
    deleteGuiaFiscal(id);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <MetricCard label="Em aberto" value={emAberto.length} icon={Clock} tone="wine" hint={formatCurrency(emAberto.reduce((s, g) => s + g.valorOriginal, 0))} />
        <MetricCard label="Vencidas" value={vencidas.length} icon={AlertTriangle} tone="danger" hint={formatCurrency(vencidas.reduce((s, g) => s + g.valorOriginal, 0))} />
        <MetricCard label="Pagas" value={pagas.length} icon={CircleDollarSign} tone="success" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input placeholder="Buscar por cliente..." value={busca} onChange={(e) => setBusca(e.target.value)} className="max-w-xs" />
        <Select value={filtroTipo} onValueChange={(v) => setFiltroTipo(v as TipoGuiaFiscal | "Todos")}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Todos">Todos os tipos</SelectItem>
            {TIPOS_GUIA_FISCAL.map((t) => (<SelectItem key={t} value={t}>{t}</SelectItem>))}
          </SelectContent>
        </Select>
        <Select value={filtroStatus} onValueChange={(v) => setFiltroStatus(v as StatusGuiaFiscal | "Todos")}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Todos">Todos os status</SelectItem>
            <SelectItem value="Em aberto">Em aberto</SelectItem>
            <SelectItem value="Vencido">Vencido</SelectItem>
            <SelectItem value="Pago">Pago</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {linhas.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sand-300 bg-sand-50 py-12 text-center">
          <Receipt className="size-6 text-sand-300" />
          <p className="text-sm text-sand-500">
            {guiasFiscais.length === 0 ? "Nenhuma guia fiscal carregada ainda." : "Nenhuma guia encontrada com esse filtro."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-sand-200">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead className="w-20">Tipo</TableHead>
                <TableHead className="w-28">Competência</TableHead>
                <TableHead className="w-32">Vencimento</TableHead>
                <TableHead className="w-28">Valor</TableHead>
                <TableHead className="w-28">Nº documento</TableHead>
                <TableHead className="w-28">Status</TableHead>
                <TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map(({ guia, cliente }) => {
                const status = statusGuiaFiscal(guia, HOJE);
                const recalculo = recalculos[guia.id];
                return (
                  <Fragment key={guia.id}>
                  <TableRow>
                    <TableCell>
                      {cliente ? (
                        <Link href={`/clientes/${cliente.id}`} className="font-medium text-wine-700 hover:underline">
                          {cliente.dados.razaoSocial}
                        </Link>
                      ) : (
                        <span className="text-sand-400">Cliente não encontrado</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Select value={guia.tipo} onValueChange={(v) => updateGuiaFiscal(guia.id, { tipo: v as TipoGuiaFiscal })}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {TIPOS_GUIA_FISCAL.map((t) => (<SelectItem key={t} value={t}>{t}</SelectItem>))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input type="month" value={guia.competencia} onChange={(e) => updateGuiaFiscal(guia.id, { competencia: e.target.value })} className="h-8 text-xs" />
                    </TableCell>
                    <TableCell>
                      <Input type="date" value={guia.vencimento} onChange={(e) => updateGuiaFiscal(guia.id, { vencimento: e.target.value })} className="h-8 text-xs" />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        value={guia.valorOriginal}
                        onChange={(e) => updateGuiaFiscal(guia.id, { valorOriginal: Number(e.target.value) || 0 })}
                        className="h-8 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={guia.numeroDocumento ?? ""}
                        onChange={(e) => updateGuiaFiscal(guia.id, { numeroDocumento: e.target.value || undefined })}
                        placeholder="Opcional"
                        className="h-8 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <StatusBadge status={status} />
                        {guia.paga && guia.dataPagamento && <p className="text-[10px] text-sand-400">em {formatDate(guia.dataPagamento)}</p>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {guia.arquivoUrl && (
                          <a
                            href={guia.arquivoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Ver guia"
                            className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-sand-100 hover:text-wine-700"
                          >
                            <Eye className="size-3.5" />
                          </a>
                        )}
                        {status === "Vencido" && !guia.paga && (
                          <button
                            type="button"
                            onClick={() => setRecalculos((r) => ({ ...r, [guia.id]: recalcularGuiaFiscal(guia.valorOriginal, guia.vencimento) }))}
                            title="Recalcular com multa de mora (estimativa)"
                            className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-status-warning-bg hover:text-status-warning"
                          >
                            <Calculator className="size-3.5" />
                          </button>
                        )}
                        {(guia.tipo === "DARF" || guia.tipo === "DAS") && (
                          <button
                            type="button"
                            onClick={() => setGuiaOficial(guia)}
                            title="Gerar documento oficial (Integra Contador)"
                            className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-wine-50 hover:text-wine-700"
                          >
                            <Landmark className="size-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => togglePaga(guia.id, guia.paga)}
                          title={guia.paga ? "Reabrir" : "Marcar como paga"}
                          className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-status-success-bg hover:text-status-success"
                        >
                          {guia.paga ? <RotateCcw className="size-3.5" /> : <CheckCircle2 className="size-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => excluir(guia.id)}
                          title="Excluir"
                          className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-status-danger-bg hover:text-status-danger"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {recalculo && (
                    <TableRow>
                      <TableCell colSpan={8} className="bg-status-warning-bg/40 text-xs text-status-warning">
                        {recalculo.diasAtraso} dia{recalculo.diasAtraso === 1 ? "" : "s"} de atraso — multa de mora de{" "}
                        {recalculo.percentualMulta.toFixed(2)}% ({formatCurrency(recalculo.valorMulta)}). Valor atualizado:{" "}
                        <strong>{formatCurrency(recalculo.valorAtualizado)}</strong>.
                      </TableCell>
                    </TableRow>
                  )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <RecalcularGuiaOficialDialog
        open={!!guiaOficial}
        onOpenChange={(v) => !v && setGuiaOficial(null)}
        guia={guiaOficial}
        cliente={guiaOficial ? clients.find((c) => c.id === guiaOficial.clienteId) : undefined}
      />
    </div>
  );
}

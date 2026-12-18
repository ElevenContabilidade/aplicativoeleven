"use client";

import { Fragment, useMemo, useState } from "react";
import { Plus, Check, CalendarClock, UploadCloud, ChevronDown, Undo2, History } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAppStore } from "@/lib/store/app-store";
import { FuncionarioFormDialog } from "@/components/departments/funcionario-form-dialog";
import { FichaFuncionarioImportDialog } from "@/components/departments/ficha-funcionario-import-dialog";
import { periodoAtivo, statusFerias, type StatusFerias } from "@/lib/ferias";
import { cn, formatDate } from "@/lib/utils";

const STATUS_STYLE: Record<StatusFerias, string> = {
  Ok: "bg-status-success-bg text-status-success",
  "Próximo do vencimento": "bg-status-warning-bg text-status-warning",
  Vencido: "bg-status-danger-bg text-status-danger",
};

export function FeriasControl() {
  const clients = useAppStore((s) => s.clients);
  const funcionarios = useAppStore((s) => s.funcionarios);
  const updateFuncionario = useAppStore((s) => s.updateFuncionario);
  const confirmarPeriodoFerias = useAppStore((s) => s.confirmarPeriodoFerias);
  const desfazerUltimoPeriodoFerias = useAppStore((s) => s.desfazerUltimoPeriodoFerias);
  const adicionarHistoricoFeriasAntigo = useAppStore((s) => s.adicionarHistoricoFeriasAntigo);
  const editarHistoricoFeriasEntry = useAppStore((s) => s.editarHistoricoFeriasEntry);

  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const linhas = useMemo(() => {
    return funcionarios
      .filter((f) => f.ativo)
      .map((f) => {
        const cliente = clients.find((c) => c.id === f.clienteId);
        if (!cliente?.dados.possuiFuncionarios) return null;
        const periodo = periodoAtivo(f);
        const status = statusFerias(periodo.prazoLimite);
        return { funcionario: f, cliente, periodo, status };
      })
      .filter((l): l is NonNullable<typeof l> => l !== null)
      .sort((a, b) => a.periodo.prazoLimite.localeCompare(b.periodo.prazoLimite));
  }, [funcionarios, clients]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><CalendarClock className="size-4 text-wine-600" /> Controle de férias</CardTitle>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}><UploadCloud className="size-3.5" /> Importar fichas</Button>
          <Button size="sm" onClick={() => setFormOpen(true)}><Plus className="size-3.5" /> Novo funcionário</Button>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto pt-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead>Funcionário</TableHead>
              <TableHead>Admissão</TableHead>
              <TableHead>Período aquisitivo</TableHead>
              <TableHead>Prazo limite p/ gozo</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Férias programadas</TableHead>
              <TableHead className="w-16" />
              <TableHead className="w-24">Histórico</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map(({ funcionario: f, cliente, periodo, status }) => {
              const expandido = expandedId === f.id;
              return (
              <Fragment key={f.id}>
                <TableRow>
                  <TableCell className="text-sand-500">{cliente!.dados.razaoSocial}</TableCell>
                  <TableCell className="font-medium text-sand-800">{f.nome}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(f.dataAdmissao)}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatDate(periodo.periodoInicio)} – {formatDate(periodo.periodoFim)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-medium">{formatDate(periodo.prazoLimite)}</TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_STYLE[status]}`}>{status}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="date"
                        value={f.feriasProgramadasInicio ?? ""}
                        onChange={(e) => updateFuncionario(f.id, { feriasProgramadasInicio: e.target.value || undefined })}
                        className="h-7 w-32 text-xs"
                      />
                      <Input
                        type="date"
                        value={f.feriasProgramadasFim ?? ""}
                        onChange={(e) => updateFuncionario(f.id, { feriasProgramadasFim: e.target.value || undefined })}
                        className="h-7 w-32 text-xs"
                      />
                    </div>
                  </TableCell>
                  <TableCell>
                    {f.feriasProgramadasInicio && f.feriasProgramadasFim && (
                      <button
                        type="button"
                        title="Confirmar período — avança pro próximo ano aquisitivo"
                        onClick={() => confirmarPeriodoFerias(f.id)}
                        className="flex size-7 items-center justify-center rounded-md text-status-success hover:bg-status-success-bg"
                      >
                        <Check className="size-4" />
                      </button>
                    )}
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expandido ? null : f.id)}
                      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-sand-500 hover:bg-sand-100"
                    >
                      <ChevronDown className={cn("size-3.5 transition-transform", expandido && "rotate-180")} />
                      {f.historicoFerias.length} confirmada{f.historicoFerias.length === 1 ? "" : "s"}
                    </button>
                  </TableCell>
                </TableRow>
                {expandido && (
                  <TableRow>
                    <TableCell colSpan={9} className="bg-sand-50/60 p-0">
                      <div className="p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-sand-500">
                            Histórico de férias já confirmadas
                          </p>
                          <button
                            type="button"
                            title="Insere um período aquisitivo mais antigo no início do histórico (ex: ciclos de anos anteriores que nunca foram lançados) — recalcula o período aquisitivo de todo mundo, sem mexer nas datas de gozo já registradas"
                            onClick={() => adicionarHistoricoFeriasAntigo(f.id)}
                            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-wine-700 hover:bg-wine-50"
                          >
                            <History className="size-3.5" /> Adicionar período mais antigo
                          </button>
                        </div>
                        {f.historicoFerias.length === 0 ? (
                          <p className="text-xs text-sand-400">Nenhuma confirmada ainda — o período aquisitivo acima é o primeiro, em aberto.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {f.historicoFerias.map((r, i) => (
                              <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sand-200 bg-white px-3 py-1.5 text-xs">
                                <span className="text-sand-600">
                                  Período aquisitivo {formatDate(r.periodoInicio)} – {formatDate(r.periodoFim)}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-medium text-sand-800">Gozo:</span>
                                  <Input
                                    type="date"
                                    value={r.feriasInicio}
                                    onChange={(e) => editarHistoricoFeriasEntry(f.id, i, { feriasInicio: e.target.value })}
                                    className="h-7 w-32 text-xs"
                                  />
                                  <Input
                                    type="date"
                                    value={r.feriasFim}
                                    onChange={(e) => editarHistoricoFeriasEntry(f.id, i, { feriasFim: e.target.value })}
                                    className="h-7 w-32 text-xs"
                                  />
                                </div>
                                {i === f.historicoFerias.length - 1 && (
                                  <button
                                    type="button"
                                    title="Desfazer essa confirmação — volta pra 'férias programadas' pra corrigir"
                                    onClick={() => desfazerUltimoPeriodoFerias(f.id)}
                                    className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-status-warning hover:bg-status-warning-bg"
                                  >
                                    <Undo2 className="size-3.5" /> Desfazer
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
              );
            })}
            {linhas.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-sand-400">
                  Nenhum funcionário cadastrado. Marque &quot;Possui funcionários&quot; no cadastro do cliente e cadastre aqui.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
      <FuncionarioFormDialog open={formOpen} onOpenChange={setFormOpen} />
      <FichaFuncionarioImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </Card>
  );
}

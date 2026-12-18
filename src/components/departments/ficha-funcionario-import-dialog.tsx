"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, UploadCloud, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAppStore } from "@/lib/store/app-store";
import { extractPdfText } from "@/lib/pdf-text";
import { extractFichasFuncionario } from "@/lib/ficha-funcionario-extract";
import { periodoAtivo } from "@/lib/ferias";
import { onlyDigits } from "@/lib/cnpj";
import type { Client, Funcionario } from "@/lib/types";

interface Rascunho {
  key: string;
  arquivoNome: string;
  nome: string;
  clienteId: string;
  dataAdmissao: string;
  feriasInicio: string;
  feriasFim: string;
  periodoAquisitivoFicha?: { inicio: string; fim: string };
}

function normalizarNome(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .trim();
}

function adivinharCliente(cnpjFicha: string | undefined, clients: Client[]): Client | undefined {
  if (!cnpjFicha) return undefined;
  const digits = onlyDigits(cnpjFicha);
  return clients.find((c) => onlyDigits(c.dados.cnpj) === digits);
}

async function montarRascunhos(file: File, clients: Client[]): Promise<Rascunho[]> {
  const texto = await extractPdfText(file);
  const fichas = extractFichasFuncionario(texto);
  return fichas.map((f, i) => ({
    key: `${file.name}-${file.size}-${i}`,
    arquivoNome: file.name,
    nome: f.nome ?? "",
    clienteId: adivinharCliente(f.cnpj, clients)?.id ?? "",
    dataAdmissao: f.admissao ?? "",
    feriasInicio: f.feriasInicio ?? "",
    feriasFim: f.feriasFim ?? "",
    periodoAquisitivoFicha:
      f.periodoAquisitivoInicio && f.periodoAquisitivoFim
        ? { inicio: f.periodoAquisitivoInicio, fim: f.periodoAquisitivoFim }
        : undefined,
  }));
}

export function FichaFuncionarioImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const clients = useAppStore((s) => s.clients);
  const funcionarios = useAppStore((s) => s.funcionarios);
  const addFuncionario = useAppStore((s) => s.addFuncionario);
  const updateFuncionario = useAppStore((s) => s.updateFuncionario);
  const confirmarPeriodoFerias = useAppStore((s) => s.confirmarPeriodoFerias);
  const updateClientDados = useAppStore((s) => s.updateClientDados);

  const [rascunhos, setRascunhos] = useState<Rascunho[]>([]);
  const [lendo, setLendo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState<{ sucesso: number; revisar: number } | null>(null);

  // Lista TODOS os clientes, não só quem já tem "Possui funcionários"
  // marcado — importar a ficha de alguém é exatamente o motivo de marcar
  // essa opção, então exigir que já estivesse marcada antes travava o
  // cliente mais comum (o primeiro funcionário dele). O próprio import
  // marca a opção sozinho (ver handleImportar).
  const clientesOrdenados = [...clients].sort((a, b) => a.dados.razaoSocial.localeCompare(b.dados.razaoSocial, "pt-BR"));

  function reset() {
    setRascunhos([]);
    setResultado(null);
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setResultado(null);
    setLendo(true);
    try {
      const novos = (await Promise.all(Array.from(fileList).map((f) => montarRascunhos(f, clients)))).flat();
      setRascunhos((atual) => [...atual, ...novos]);
    } finally {
      setLendo(false);
    }
  }

  function updateRascunho(key: string, patch: Partial<Rascunho>) {
    setRascunhos((atual) => atual.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function removerRascunho(key: string) {
    setRascunhos((atual) => atual.filter((r) => r.key !== key));
  }

  /** Funcionário já cadastrado que bate com esse rascunho (mesmo cliente +
   * nome) — se existir, o import atualiza/confirma férias nele em vez de
   * duplicar o cadastro. */
  function funcionarioExistente(r: Rascunho): Funcionario | undefined {
    if (!r.clienteId || !r.nome.trim()) return undefined;
    return funcionarios.find((f) => f.clienteId === r.clienteId && normalizarNome(f.nome) === normalizarNome(r.nome));
  }

  /** Confere se o período aquisitivo impresso na ficha bate com o período
   * que o sistema calcularia pra esse funcionário (admissão + quantos
   * períodos já foram confirmados) — só confirma as férias automaticamente
   * quando bate, pra nunca gravar um período de gozo no "slot" aquisitivo
   * errado. Quando não bate (ou não dá pra conferir), as férias ficam
   * salvas como "programadas" pra revisão manual em Controle de férias. */
  function periodoFichaBate(r: Rascunho): boolean {
    if (!r.periodoAquisitivoFicha || !r.dataAdmissao) return false;
    const existente = funcionarioExistente(r);
    const base = existente ?? { dataAdmissao: r.dataAdmissao, historicoFerias: [] };
    const calculado = periodoAtivo(base);
    return calculado.periodoInicio === r.periodoAquisitivoFicha.inicio && calculado.periodoFim === r.periodoAquisitivoFicha.fim;
  }

  const prontos = rascunhos.filter((r) => r.clienteId && r.nome.trim() && r.dataAdmissao);
  const incompletos = rascunhos.length - prontos.length;

  function handleImportar() {
    if (prontos.length === 0) return;
    setImportando(true);
    let revisar = 0;

    for (const r of prontos) {
      const existente = funcionarioExistente(r);
      const temFerias = !!r.feriasInicio && !!r.feriasFim;
      const bate = temFerias && periodoFichaBate(r);

      const cliente = clients.find((c) => c.id === r.clienteId);
      if (cliente && !cliente.dados.possuiFuncionarios) {
        updateClientDados(cliente.id, { possuiFuncionarios: true });
      }

      let funcionarioId: string;
      if (existente) {
        funcionarioId = existente.id;
      } else {
        funcionarioId = `func-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        addFuncionario({
          id: funcionarioId,
          clienteId: r.clienteId,
          nome: r.nome.trim(),
          dataAdmissao: r.dataAdmissao,
          tipo: "CLT",
          ativo: true,
          historicoFerias: [],
          decimosTerceiros: [],
        });
      }

      if (temFerias) {
        updateFuncionario(funcionarioId, { feriasProgramadasInicio: r.feriasInicio, feriasProgramadasFim: r.feriasFim });
        if (bate) {
          confirmarPeriodoFerias(funcionarioId);
        } else {
          revisar += 1;
        }
      }
    }

    setRascunhos([]);
    setResultado({ sucesso: prontos.length, revisar });
    setImportando(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !importando) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>Importar fichas de funcionário</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sand-300 bg-sand-50 px-4 py-6 text-center hover:border-wine-400 hover:bg-wine-50">
            <UploadCloud className="size-5 text-wine-500" />
            <span className="text-xs font-medium text-sand-700">
              {lendo ? "Lendo fichas..." : "Clique para selecionar uma ou mais fichas (Registro de Empregado, PDF) de uma vez"}
            </span>
            <input
              type="file"
              accept=".pdf"
              multiple
              className="hidden"
              disabled={lendo || importando}
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <p className="text-[11px] text-sand-500">
            Lê admissão e período de gozo de férias direto da ficha. 13º e rescisão não vêm nesse documento — continuam sendo lançados
            nas abas próprias.
          </p>

          {resultado && (
            <div className="rounded-lg border border-sand-200 bg-sand-50 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-medium text-status-success">
                <CheckCircle2 className="size-3.5" /> {resultado.sucesso} funcionário{resultado.sucesso === 1 ? "" : "s"} importado
                {resultado.sucesso === 1 ? "" : "s"}.
              </p>
              {resultado.revisar > 0 && (
                <p className="mt-1.5 flex items-center gap-1.5 font-medium text-status-warning">
                  <AlertTriangle className="size-3.5" /> {resultado.revisar} com férias programadas mas não confirmadas — o período
                  aquisitivo da ficha não batia com o calculado pelo sistema, revise em Controle de férias antes de confirmar.
                </p>
              )}
            </div>
          )}

          {rascunhos.length > 0 && (
            <>
              <p className="text-[11px] text-sand-500">
                Conferi o cliente pelo CNPJ da ficha — confira e ajuste antes de importar.
                {incompletos > 0 && (
                  <span className="ml-1 font-medium text-status-warning">
                    {incompletos} linha{incompletos === 1 ? "" : "s"} sem cliente, nome ou admissão — não {incompletos === 1 ? "vai" : "vão"}{" "}
                    ser importada{incompletos === 1 ? "" : "s"} até preencher.
                  </span>
                )}
              </p>
              <div className="max-h-96 overflow-y-auto rounded-lg border border-sand-200">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-44">Cliente</TableHead>
                      <TableHead className="w-48">Nome</TableHead>
                      <TableHead className="w-32">Admissão</TableHead>
                      <TableHead className="w-32">Férias início</TableHead>
                      <TableHead className="w-32">Férias fim</TableHead>
                      <TableHead className="w-24">Situação</TableHead>
                      <TableHead className="w-8" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rascunhos.map((r) => {
                      const existente = funcionarioExistente(r);
                      const temFerias = !!r.feriasInicio && !!r.feriasFim;
                      const bate = temFerias ? periodoFichaBate(r) : null;
                      return (
                        <TableRow key={r.key} className={!r.clienteId || !r.nome.trim() || !r.dataAdmissao ? "bg-status-warning-bg/40" : undefined}>
                          <TableCell>
                            <Select value={r.clienteId} onValueChange={(v) => updateRascunho(r.key, { clienteId: v })}>
                              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                              <SelectContent>
                                {clientesOrdenados.map((c) => (<SelectItem key={c.id} value={c.id}>{c.dados.razaoSocial}</SelectItem>))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Input value={r.nome} onChange={(e) => updateRascunho(r.key, { nome: e.target.value })} className="h-8 text-xs" />
                            <span className="text-[10px] text-sand-400">
                              {r.arquivoNome}
                              {existente && " · já cadastrado"}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Input type="date" value={r.dataAdmissao} onChange={(e) => updateRascunho(r.key, { dataAdmissao: e.target.value })} className="h-8 text-xs" />
                          </TableCell>
                          <TableCell>
                            <Input type="date" value={r.feriasInicio} onChange={(e) => updateRascunho(r.key, { feriasInicio: e.target.value })} className="h-8 text-xs" />
                          </TableCell>
                          <TableCell>
                            <Input type="date" value={r.feriasFim} onChange={(e) => updateRascunho(r.key, { feriasFim: e.target.value })} className="h-8 text-xs" />
                          </TableCell>
                          <TableCell className="text-[11px]">
                            {temFerias ? (
                              bate ? (
                                <span className="text-status-success">Confirma direto</span>
                              ) : (
                                <span className="text-status-warning">Revisar período</span>
                              )
                            ) : (
                              <span className="text-sand-400">Sem férias</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() => removerRascunho(r.key)}
                              title="Remover da lista"
                              className="flex size-6 items-center justify-center rounded-md text-sand-400 hover:bg-status-danger-bg hover:text-status-danger"
                            >
                              <X className="size-3.5" />
                            </button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}

          {importando && (
            <p className="flex items-center gap-1.5 text-xs text-sand-500">
              <Loader2 className="size-3.5 animate-spin" /> Importando...
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={importando}>Fechar</Button>
          {rascunhos.length > 0 && (
            <Button type="button" onClick={handleImportar} disabled={importando || prontos.length === 0}>
              {importando ? "Importando..." : `Importar ${prontos.length} funcionário${prontos.length === 1 ? "" : "s"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

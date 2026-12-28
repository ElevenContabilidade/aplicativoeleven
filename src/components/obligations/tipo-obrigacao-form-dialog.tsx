"use client";

import { useState } from "react";
import { Plus, Trash2, Wand2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAppStore } from "@/lib/store/app-store";
import { calcularVencimentoObrigacao } from "@/lib/tipos-obrigacao";
import { formatDate } from "@/lib/utils";
import {
  TIPOS_DE_OBRIGACAO,
  FREQUENCIAS_OBRIGACAO,
  AJUSTES_DATA_NAO_UTIL,
  type TipoObrigacao,
  type TipoDeObrigacao,
  type FrequenciaObrigacao,
  type AjusteDataNaoUtil,
  type VencimentoEspecificoObrigacao,
} from "@/lib/types";

const DEPARTAMENTOS_OBRIGACAO = [
  "Departamento Fiscal",
  "Departamento Contábil",
  "Departamento Pessoal",
  "Departamento de Registro",
  "Departamento Financeiro",
];

function novaCompetenciaPadrao(frequencia: FrequenciaObrigacao): string {
  const hoje = new Date();
  return frequencia === "Mensal"
    ? `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`
    : String(hoje.getFullYear());
}

export function TipoObrigacaoFormDialog({
  open,
  onOpenChange,
  tipoObrigacao,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  tipoObrigacao?: TipoObrigacao | null;
}) {
  const addTipoObrigacao = useAppStore((s) => s.addTipoObrigacao);
  const updateTipoObrigacao = useAppStore((s) => s.updateTipoObrigacao);
  const deleteTipoObrigacao = useAppStore((s) => s.deleteTipoObrigacao);

  const [nome, setNome] = useState(tipoObrigacao?.nome ?? "");
  const [tipoDeObrigacao, setTipoDeObrigacao] = useState<TipoDeObrigacao>(tipoObrigacao?.tipoDeObrigacao ?? "Pagamento");
  const [departamento, setDepartamento] = useState(tipoObrigacao?.departamento ?? "Departamento Pessoal");
  const [apelido, setApelido] = useState(tipoObrigacao?.apelido ?? "");
  const [status, setStatus] = useState<"Ativo" | "Inativo">(tipoObrigacao?.status ?? "Ativo");
  const [entregaSomenteFisica, setEntregaSomenteFisica] = useState(tipoObrigacao?.entregaSomenteFisica ?? false);
  const [controleVencimento, setControleVencimento] = useState(tipoObrigacao?.controleVencimento ?? true);
  const [metaInterna, setMetaInterna] = useState(String(tipoObrigacao?.metaInterna ?? 3));
  const [recalculo, setRecalculo] = useState(tipoObrigacao?.recalculo ?? false);
  const [roboPadrao, setRoboPadrao] = useState(tipoObrigacao?.roboPadrao ?? false);
  const [frequencia, setFrequencia] = useState<FrequenciaObrigacao>(tipoObrigacao?.frequencia ?? "Mensal");
  const [mesVencimento, setMesVencimento] = useState(String(tipoObrigacao?.mesVencimento ?? 1));
  const [diaVencimento, setDiaVencimento] = useState(String(tipoObrigacao?.diaVencimento ?? 10));
  const [ajusteDataNaoUtil, setAjusteDataNaoUtil] = useState<AjusteDataNaoUtil>(tipoObrigacao?.ajusteDataNaoUtil ?? "Dias Corridos - Antecipa");
  const [sabadoDiaUtil, setSabadoDiaUtil] = useState(tipoObrigacao?.sabadoDiaUtil ?? false);
  const [permissaoAcesso, setPermissaoAcesso] = useState(tipoObrigacao?.permissaoAcesso ?? false);
  const [vencimentosEspecificos, setVencimentosEspecificos] = useState<VencimentoEspecificoObrigacao[]>(
    tipoObrigacao?.vencimentosEspecificos ?? []
  );

  const [competenciaSimulacao, setCompetenciaSimulacao] = useState(() => novaCompetenciaPadrao(tipoObrigacao?.frequencia ?? "Mensal"));
  const [vencimentoSimulado, setVencimentoSimulado] = useState<string | undefined>(undefined);

  function simular() {
    const rascunho: TipoObrigacao = {
      id: tipoObrigacao?.id ?? "rascunho",
      nome,
      tipoDeObrigacao,
      departamento,
      apelido: apelido.trim() || undefined,
      status,
      entregaSomenteFisica,
      controleVencimento,
      metaInterna: Number(metaInterna) || undefined,
      recalculo,
      roboPadrao,
      frequencia,
      mesVencimento: Number(mesVencimento) || undefined,
      diaVencimento: Number(diaVencimento) || 1,
      ajusteDataNaoUtil,
      sabadoDiaUtil,
      permissaoAcesso,
      vencimentosEspecificos,
    };
    const competencia = frequencia === "Mensal" ? competenciaSimulacao : competenciaSimulacao.slice(0, 4);
    setVencimentoSimulado(calcularVencimentoObrigacao(rascunho, competencia));
  }

  function adicionarVencimentoEspecifico() {
    setVencimentosEspecificos((lista) => [...lista, { competencia: novaCompetenciaPadrao(frequencia) }]);
  }
  function mudarVencimentoEspecifico(i: number, patch: Partial<VencimentoEspecificoObrigacao>) {
    setVencimentosEspecificos((lista) => lista.map((v, idx) => (idx === i ? { ...v, ...patch } : v)));
  }
  function removerVencimentoEspecifico(i: number) {
    setVencimentosEspecificos((lista) => lista.filter((_, idx) => idx !== i));
  }

  function excluir() {
    if (!tipoObrigacao) return;
    if (!confirm(`Excluir a obrigação "${tipoObrigacao.nome}"?`)) return;
    deleteTipoObrigacao(tipoObrigacao.id);
    onOpenChange(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;

    const patch = {
      nome: nome.trim(),
      tipoDeObrigacao,
      departamento,
      apelido: apelido.trim() || undefined,
      status,
      entregaSomenteFisica,
      controleVencimento,
      metaInterna: Number(metaInterna) || undefined,
      recalculo,
      roboPadrao,
      frequencia,
      mesVencimento: frequencia === "Mensal" ? undefined : Number(mesVencimento) || undefined,
      diaVencimento: Number(diaVencimento) || 1,
      ajusteDataNaoUtil,
      sabadoDiaUtil,
      permissaoAcesso,
      vencimentosEspecificos,
    };

    if (tipoObrigacao) {
      updateTipoObrigacao(tipoObrigacao.id, patch);
    } else {
      addTipoObrigacao({ id: `obr-${Date.now()}`, ...patch });
    }
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tipoObrigacao ? tipoObrigacao.nome : "Nova obrigação"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label className="mb-1 block">Nome da obrigação *</Label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: 13º SALÁRIO 1ª PARCELA" required />
            </div>
            <div>
              <Label className="mb-1 block">Tipo de obrigação</Label>
              <Select value={tipoDeObrigacao} onValueChange={(v) => setTipoDeObrigacao(v as TipoDeObrigacao)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIPOS_DE_OBRIGACAO.map((t) => (<SelectItem key={t} value={t}>{t}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1 block">Departamento da obrigação</Label>
              <Select value={departamento} onValueChange={setDepartamento}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DEPARTAMENTOS_OBRIGACAO.map((d) => (<SelectItem key={d} value={d}>{d}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1 block">Apelido da obrigação</Label>
              <Input value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="Ex.: 13SL1P" />
            </div>
            <div>
              <Label className="mb-1 block">Status da obrigação</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as "Ativo" | "Inativo")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Ativo">Ativo</SelectItem>
                  <SelectItem value="Inativo">Inativo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-xs text-sand-700">
              <Checkbox checked={entregaSomenteFisica} onCheckedChange={(v) => setEntregaSomenteFisica(!!v)} /> Entrega somente física
            </label>
            <label className="flex items-center gap-2 text-xs text-sand-700">
              <Checkbox checked={controleVencimento} onCheckedChange={(v) => setControleVencimento(!!v)} /> Controle de vencimento
            </label>
            <label className="flex items-center gap-2 text-xs text-sand-700">
              <Checkbox checked={roboPadrao} onCheckedChange={(v) => setRoboPadrao(!!v)} /> Habilitar robô padrão
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Meta interna (dias)</Label>
              <Input type="number" min={0} value={metaInterna} onChange={(e) => setMetaInterna(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1 block">Recálculo</Label>
              <Select value={recalculo ? "Sim" : "Não"} onValueChange={(v) => setRecalculo(v === "Sim")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Não">Não</SelectItem>
                  <SelectItem value="Sim">Sim</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="border-t border-sand-200 pt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-sand-400">Cadastro de regras de vencimento</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <Label className="mb-1 block">Frequência</Label>
                <Select value={frequencia} onValueChange={(v) => setFrequencia(v as FrequenciaObrigacao)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FREQUENCIAS_OBRIGACAO.map((f) => (<SelectItem key={f} value={f}>{f}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              {frequencia !== "Mensal" && (
                <div>
                  <Label className="mb-1 block">Mês</Label>
                  <Input type="number" min={1} max={12} value={mesVencimento} onChange={(e) => setMesVencimento(e.target.value)} />
                </div>
              )}
              <div>
                <Label className="mb-1 block">Dia do vencimento</Label>
                <Input type="number" min={1} max={31} value={diaVencimento} onChange={(e) => setDiaVencimento(e.target.value)} />
              </div>
              <div>
                <Label className="mb-1 block">Sábado é dia útil?</Label>
                <Select value={sabadoDiaUtil ? "Sim" : "Não"} onValueChange={(v) => setSabadoDiaUtil(v === "Sim")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Não">Não</SelectItem>
                    <SelectItem value="Sim">Sim</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 sm:col-span-4">
                <Label className="mb-1 block">Data não útil</Label>
                <Select value={ajusteDataNaoUtil} onValueChange={(v) => setAjusteDataNaoUtil(v as AjusteDataNaoUtil)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {AJUSTES_DATA_NAO_UTIL.map((a) => (<SelectItem key={a} value={a}>{a}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-sand-200 bg-sand-50 p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-sand-400">Simular vencimento</p>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <Label className="mb-1 block">Competência</Label>
                {frequencia === "Mensal" ? (
                  <Input type="month" value={competenciaSimulacao} onChange={(e) => setCompetenciaSimulacao(e.target.value)} className="w-40" />
                ) : (
                  <Input
                    type="number"
                    value={competenciaSimulacao}
                    onChange={(e) => setCompetenciaSimulacao(e.target.value)}
                    placeholder="aaaa"
                    className="w-28"
                  />
                )}
              </div>
              <Button type="button" variant="outline" onClick={simular}>
                <Wand2 className="size-3.5" /> Simular vencimento
              </Button>
              {vencimentoSimulado && (
                <span className="text-xs font-medium text-wine-700">Vence em {formatDate(vencimentoSimulado)}</span>
              )}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-sand-400">Vencimentos específicos</p>
              <Button type="button" size="sm" variant="outline" onClick={adicionarVencimentoEspecifico}>
                <Plus className="size-3.5" /> Novo vencimento específico
              </Button>
            </div>
            {vencimentosEspecificos.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Competência</TableHead>
                    <TableHead>Novo vencimento</TableHead>
                    <TableHead>Nova meta interna</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vencimentosEspecificos.map((v, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        <Input
                          value={v.competencia}
                          onChange={(e) => mudarVencimentoEspecifico(i, { competencia: e.target.value })}
                          placeholder={frequencia === "Mensal" ? "aaaa-mm" : "aaaa"}
                          className="h-8 w-28 text-xs"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="date"
                          value={v.novoVencimento ?? ""}
                          onChange={(e) => mudarVencimentoEspecifico(i, { novoVencimento: e.target.value || undefined })}
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          value={v.novaMetaInterna ?? ""}
                          onChange={(e) => mudarVencimentoEspecifico(i, { novaMetaInterna: Number(e.target.value) || undefined })}
                          className="h-8 w-20 text-xs"
                        />
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => removerVencimentoEspecifico(i)}
                          className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-status-danger-bg hover:text-status-danger"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-2 text-xs text-sand-400">Nenhum vencimento específico cadastrado.</p>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-sand-700">
            <Checkbox checked={permissaoAcesso} onCheckedChange={(v) => setPermissaoAcesso(!!v)} /> Permissão de acesso
          </label>

          <DialogFooter className="flex items-center justify-between sm:justify-between">
            {tipoObrigacao ? (
              <Button type="button" variant="outline" className="text-status-danger hover:bg-status-danger-bg" onClick={excluir}>
                Excluir
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit">Salvar</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

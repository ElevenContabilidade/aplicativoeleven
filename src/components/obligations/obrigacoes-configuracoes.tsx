"use client";

import { useMemo, useState } from "react";
import { Ban, Check, Pencil, Plus, Save, Search, Upload } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TipoObrigacaoFormDialog } from "@/components/obligations/tipo-obrigacao-form-dialog";
import { ImportarTiposObrigacaoDialog } from "@/components/obligations/importar-tipos-obrigacao-dialog";
import { useAppStore } from "@/lib/store/app-store";
import {
  REGRAS_VENCIMENTO_ROTINA_PADRAO,
  isRotinaDesativadaNoSetor,
  type AjusteVencimento,
  type RegraVencimento,
  type SetorRotina,
} from "@/lib/obrigacoes-departamentos";
import { ROTINAS_FISCAIS_MENSAIS, ROTINAS_CONTABEIS_MENSAIS, ROTINAS_PESSOAL_FIXAS, ROTINAS_PESSOAL_VARIAVEIS, ROTINAS_MEI, type TipoObrigacao } from "@/lib/types";
import { cn } from "@/lib/utils";

type SubSecao = "lista" | "automaticas";

/** "Lista de obrigações" — cadastro de tipos de obrigação (nome, tipo,
 * departamento, frequência, regra de vencimento), no modelo do NIBO, usado
 * pra diferenciar e padronizar os documentos entregues aos clientes. */
function ListaDeObrigacoes() {
  const tiposObrigacao = useAppStore((s) => s.tiposObrigacao);
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editando, setEditando] = useState<TipoObrigacao | null>(null);
  const [importarOpen, setImportarOpen] = useState(false);

  const filtrados = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tiposObrigacao
      .filter((t) => q === "" || t.nome.toLowerCase().includes(q) || (t.apelido ?? "").toLowerCase().includes(q))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [tiposObrigacao, query]);

  function abrirNova() {
    setEditando(null);
    setFormOpen(true);
  }
  function abrirEdicao(t: TipoObrigacao) {
    setEditando(t);
    setFormOpen(true);
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>Lista de obrigações</CardTitle>
          <p className="text-[11px] text-sand-500">
            Cadastro de tipos de obrigação usado pra diferenciar e padronizar os documentos entregues aos clientes.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setImportarOpen(true)}>
            <Upload className="size-3.5" /> Importar planilha
          </Button>
          <Button type="button" onClick={abrirNova}>
            <Plus className="size-3.5" /> Nova obrigação
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-sand-400" />
          <Input placeholder="Buscar por nome ou apelido" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Obrigação</TableHead>
              <TableHead>Tipo de obrigação</TableHead>
              <TableHead>Departamento</TableHead>
              <TableHead>Apelido</TableHead>
              <TableHead>Frequência</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Robô padrão</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtrados.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="font-medium text-sand-900">{t.nome}</TableCell>
                <TableCell>{t.tipoDeObrigacao}</TableCell>
                <TableCell>{t.departamento}</TableCell>
                <TableCell className="text-sand-500">{t.apelido ?? "—"}</TableCell>
                <TableCell>{t.frequencia}</TableCell>
                <TableCell>
                  <Badge variant={t.status === "Ativo" ? "info" : "neutral"}>{t.status}</Badge>
                </TableCell>
                <TableCell>{t.roboPadrao ? "Sim" : "Não"}</TableCell>
                <TableCell className="text-right">
                  <button
                    type="button"
                    onClick={() => abrirEdicao(t)}
                    className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-sand-100 hover:text-wine-700"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                </TableCell>
              </TableRow>
            ))}
            {filtrados.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-sand-400">
                  Nenhuma obrigação cadastrada.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
      <TipoObrigacaoFormDialog open={formOpen} onOpenChange={setFormOpen} tipoObrigacao={editando} />
      <ImportarTiposObrigacaoDialog open={importarOpen} onOpenChange={setImportarOpen} />
    </Card>
  );
}

const CATALOGO_POR_SETOR: Record<SetorRotina, readonly string[]> = {
  Fiscal: ROTINAS_FISCAIS_MENSAIS,
  Contábil: ROTINAS_CONTABEIS_MENSAIS,
  "Departamento Pessoal": [...ROTINAS_PESSOAL_FIXAS, ...ROTINAS_PESSOAL_VARIAVEIS],
  MEI: ROTINAS_MEI,
};

const AJUSTES: { value: AjusteVencimento; label: string }[] = [
  { value: "antecipa", label: "Antecipa" },
  { value: "prorroga", label: "Prorroga" },
  { value: "nenhum", label: "Dia fixo" },
];

/** Regras de vencimento de cada rotina de departamento (editáveis por cima
 * do padrão de fábrica) e quais rotinas cada setor cobra (pode desativar uma
 * pro setor inteiro). Não se confunde com a "Lista de obrigações" acima —
 * isso aqui é só sobre as rotinas automáticas já cadastradas. */
function RegrasAutomaticas() {
  const regrasVencimentoOverride = useAppStore((s) => s.regrasVencimentoOverride);
  const updateRegrasVencimentoOverride = useAppStore((s) => s.updateRegrasVencimentoOverride);
  const rotinasDesativadas = useAppStore((s) => s.rotinasDesativadas);
  const addRotinaDesativada = useAppStore((s) => s.addRotinaDesativada);
  const deleteRotinaDesativada = useAppStore((s) => s.deleteRotinaDesativada);

  const todasAsRotinas = [...new Set(Object.values(CATALOGO_POR_SETOR).flat())].sort((a, b) => a.localeCompare(b, "pt-BR"));

  // Só guarda o que foi de fato mexido nessa sessão (rascunho esparso) —
  // o que não está aqui continua refletindo o valor salvo ao vivo, sem
  // precisar sincronizar uma cópia inteira via efeito. `null` marca "clique
  // em remover", diferente de undefined (nunca mexeu).
  const [rascunho, setRascunho] = useState<Record<string, RegraVencimento | null>>({});
  const [salvo, setSalvo] = useState(false);

  function valorAtual(rotina: string): RegraVencimento | undefined {
    if (rotina in rascunho) return rascunho[rotina] ?? undefined;
    return regrasVencimentoOverride[rotina] ?? REGRAS_VENCIMENTO_ROTINA_PADRAO[rotina];
  }

  function mudarRegra(rotina: string, patch: Partial<RegraVencimento>) {
    const atual = valorAtual(rotina) ?? { dia: 10, ajuste: "nenhum" as AjusteVencimento };
    setRascunho((r) => ({ ...r, [rotina]: { ...atual, ...patch } }));
  }

  function removerRegra(rotina: string) {
    setRascunho((r) => ({ ...r, [rotina]: null }));
  }

  function salvarRegras() {
    const limpo: Record<string, RegraVencimento> = { ...regrasVencimentoOverride };
    for (const [rotina, valor] of Object.entries(rascunho)) {
      if (valor === null) delete limpo[rotina];
      else limpo[rotina] = valor;
    }
    updateRegrasVencimentoOverride(limpo);
    setRascunho({});
    setSalvo(true);
    setTimeout(() => setSalvo(false), 2500);
  }

  function toggleDesativada(setor: SetorRotina, rotina: string) {
    const existente = rotinasDesativadas.find((r) => r.setor === setor && r.rotina === rotina);
    if (existente) deleteRotinaDesativada(existente.id);
    else addRotinaDesativada({ id: `desativada-${setor}-${rotina}`, setor, rotina });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Regras de vencimento</CardTitle>
          <p className="text-[11px] text-sand-500">
            Dia do mês em que cada rotina vence, e o que acontece quando esse dia cai em fim de semana ou feriado nacional. Rotinas sem regra aqui
            não têm data de vencimento automática — só status mensal.
          </p>
        </CardHeader>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rotina</TableHead>
                <TableHead className="w-28">Dia</TableHead>
                <TableHead className="w-40">Se cair em fim de semana/feriado</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {todasAsRotinas.map((rotina) => {
                const regra = valorAtual(rotina);
                const padrao = REGRAS_VENCIMENTO_ROTINA_PADRAO[rotina];
                const ehPadrao = !!padrao && regra?.dia === padrao.dia && regra?.ajuste === padrao.ajuste;
                return (
                  <TableRow key={rotina}>
                    <TableCell className="font-medium">
                      {rotina}
                      {ehPadrao && <span className="ml-1.5 text-[10px] font-normal text-sand-400">(padrão)</span>}
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min={1}
                        max={31}
                        value={regra?.dia ?? ""}
                        onChange={(e) => mudarRegra(rotina, { dia: Number(e.target.value) || 1 })}
                        placeholder="—"
                        className="h-8 w-20 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Select
                        value={regra?.ajuste ?? "nenhum"}
                        onValueChange={(v) => mudarRegra(rotina, { ajuste: v as AjusteVencimento })}
                      >
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {AJUSTES.map((a) => (<SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      {regra && (
                        <button
                          type="button"
                          onClick={() => removerRegra(rotina)}
                          title="Remover regra (volta a não ter vencimento automático)"
                          className="flex size-7 items-center justify-center rounded-md text-sand-400 hover:bg-status-danger-bg hover:text-status-danger"
                        >
                          <Ban className="size-3.5" />
                        </button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="mt-3 flex items-center gap-2">
            <Button type="button" onClick={salvarRegras}>
              <Save className="size-3.5" /> Salvar alterações
            </Button>
            {salvo && (
              <span className="flex items-center gap-1 text-[11px] font-medium text-status-success">
                <Check className="size-3.5" /> Salvo
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Quais rotinas cada setor cobra</CardTitle>
          <p className="text-[11px] text-sand-500">
            Desativar uma rotina tira ela de todo mundo do setor — some do checklist, de Obrigações e das métricas, pra sempre, até reativar.
          </p>
        </CardHeader>
        <CardContent className="space-y-5 pt-4">
          {(Object.keys(CATALOGO_POR_SETOR) as SetorRotina[]).map((setor) => (
            <div key={setor}>
              <p className="mb-2 text-xs font-semibold text-sand-700">{setor}</p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {CATALOGO_POR_SETOR[setor].map((rotina) => {
                  const desativada = isRotinaDesativadaNoSetor(rotinasDesativadas, setor, rotina);
                  return (
                    <button
                      key={rotina}
                      type="button"
                      onClick={() => toggleDesativada(setor, rotina)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                        desativada ? "border-status-brown bg-status-brown-bg text-status-brown" : "border-sand-200 bg-white text-sand-700 hover:bg-sand-50"
                      )}
                    >
                      <span className="truncate">{rotina}</span>
                      {desativada ? <Ban className="size-3.5 shrink-0" /> : <Check className="size-3.5 shrink-0 text-status-success" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

/** Aba "Configurações" de Obrigações: "Lista de obrigações" (cadastro de
 * tipos de obrigação, no modelo do NIBO) e "Regras automáticas" (regras de
 * vencimento das rotinas de departamento já existentes). */
export function ObrigacoesConfiguracoes() {
  const [sub, setSub] = useState<SubSecao>("lista");
  return (
    <div>
      <Tabs value={sub} onValueChange={(v) => setSub(v as SubSecao)} className="mb-4">
        <TabsList>
          <TabsTrigger value="lista">Lista de obrigações</TabsTrigger>
          <TabsTrigger value="automaticas">Regras automáticas</TabsTrigger>
        </TabsList>
      </Tabs>
      {sub === "lista" ? <ListaDeObrigacoes /> : <RegrasAutomaticas />}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowDown, ArrowUp, ArrowUpDown, Ban, CheckCheck, Copy, Eraser } from "lucide-react";
import { useAppStore } from "@/lib/store/app-store";
import {
  CHECKLIST_STATUS,
  ROTINAS_PESSOAL_FIXAS,
  ROTINAS_PESSOAL_VARIAVEIS,
  ROTINA_PESSOAL_ANUAL,
  possuiFuncionarios,
  rotinasPessoalMensalFor,
  setorAtendidoPelaEleven,
  clienteAtivoNaCompetencia,
  clienteEmServicoOuComCorteMarcado,
  nomesParceirosDistintos,
  type ChecklistStatus,
  type Client,
} from "@/lib/types";
import { competenciaAtual } from "@/lib/obrigacoes-departamentos";
import { cn } from "@/lib/utils";

const WINE = "#5C1420";

const MESES = [
  { value: "01", label: "Jan" }, { value: "02", label: "Fev" }, { value: "03", label: "Mar" },
  { value: "04", label: "Abr" }, { value: "05", label: "Mai" }, { value: "06", label: "Jun" },
  { value: "07", label: "Jul" }, { value: "08", label: "Ago" }, { value: "09", label: "Set" },
  { value: "10", label: "Out" }, { value: "11", label: "Nov" }, { value: "12", label: "Dez" },
];

const YEARS = Array.from({ length: 2034 - 2024 + 1 }, (_, i) => String(2024 + i)).reverse();

const STATUS_STYLE: Record<ChecklistStatus, string> = {
  OK: "border-status-success bg-status-success-bg text-status-success",
  Pendente: "border-status-danger bg-status-danger-bg text-status-danger",
  "Em andamento": "border-status-warning bg-status-warning-bg text-status-warning",
  Dispensada: "border-status-brown bg-status-brown-bg text-status-brown",
};

function isDone(status: ChecklistStatus | null) {
  return status === "OK" || status === "Dispensada";
}

function pctColor(pct: number) {
  if (pct === 100) return "text-status-success";
  if (pct === 0) return "text-sand-400";
  return "text-status-warning";
}

function rotinasFor(client: Client, period: string): string[] {
  if (period === "anual") return possuiFuncionarios(client) ? [ROTINA_PESSOAL_ANUAL] : [];
  return rotinasPessoalMensalFor(client, [...ROTINAS_PESSOAL_FIXAS, ...ROTINAS_PESSOAL_VARIAVEIS]);
}

export function PessoalChecklist() {
  const clients = useAppStore((s) => s.clients);
  const checklist = useAppStore((s) => s.checklistPessoal);
  const setChecklistPessoal = useAppStore((s) => s.setChecklistPessoal);
  const dispensasRotina = useAppStore((s) => s.dispensasRotina);
  const addDispensaRotina = useAppStore((s) => s.addDispensaRotina);
  const deleteDispensaRotina = useAppStore((s) => s.deleteDispensaRotina);

  const [year, setYear] = useState(() => competenciaAtual().ano);
  const [period, setPeriod] = useState<"anual" | string>(() => competenciaAtual().mes);
  const [origemId, setOrigemId] = useState("");
  const [destinoId, setDestinoId] = useState("");
  const [somenteProprios, setSomenteProprios] = useState(false);
  const [parceiroFiltro, setParceiroFiltro] = useState("");

  const parceirosDisponiveis = useMemo(() => nomesParceirosDistintos(clients), [clients]);

  const clientesDoSetor = useMemo(
    () =>
      clients.filter(
        (c) =>
          clienteEmServicoOuComCorteMarcado(c) &&
          setorAtendidoPelaEleven(c, "pessoal") &&
          (!somenteProprios || !c.dados.clienteParceiro) &&
          (!parceiroFiltro || c.dados.nomeParceiro === parceiroFiltro)
      ),
    [clients, somenteProprios, parceiroFiltro]
  );

  const competencia = period === "anual" ? year : `${year}-${period}`;

  const myClients = useMemo(
    () => clientesDoSetor.filter((c) => clienteAtivoNaCompetencia(c, competencia)),
    [clientesDoSetor, competencia]
  );

  // checklist/dispensasRotina guardam o histórico inteiro (todos os
  // clientes, competências e anos já marcados) — sem esses índices,
  // statusFor fazia um .find()/.some() varrendo tudo isso de novo pra CADA
  // célula da tabela (centenas por tela), o que deixava marcar OK/Dispensada
  // com atraso perceptível e, às vezes, perdendo o primeiro clique. Os Maps
  // são reconstruídos só quando os dados mudam, e a busca por célula vira O(1).
  const checklistMap = useMemo(() => {
    const map = new Map<string, ChecklistStatus>();
    for (const e of checklist) map.set(`${e.clienteId}|${e.competencia}|${e.rotina}`, e.status);
    return map;
  }, [checklist]);
  const dispensasSet = useMemo(() => {
    const set = new Set<string>();
    for (const d of dispensasRotina) if (d.setor === "Departamento Pessoal") set.add(`${d.clienteId}|${d.rotina}`);
    return set;
  }, [dispensasRotina]);

  function statusFor(clienteId: string, comp: string, rotina: string): ChecklistStatus | null {
    const explicito = checklistMap.get(`${clienteId}|${comp}|${rotina}`);
    if (explicito) return explicito;
    return dispensasSet.has(`${clienteId}|${rotina}`) ? "Dispensada" : null;
  }

  function dispensaPermanente(clienteId: string, rotina: string) {
    return dispensasRotina.find((d) => d.clienteId === clienteId && d.setor === "Departamento Pessoal" && d.rotina === rotina);
  }

  function toggleDispensaPermanente(clienteId: string, rotina: string) {
    const existente = dispensaPermanente(clienteId, rotina);
    if (existente) deleteDispensaRotina(existente.id);
    else addDispensaRotina({ id: `disp-${clienteId}-Departamento Pessoal-${rotina}`, clienteId, setor: "Departamento Pessoal", rotina });
  }

  function garantirDispensaPermanente(clienteId: string, rotina: string) {
    if (!dispensaPermanente(clienteId, rotina)) {
      addDispensaRotina({ id: `disp-${clienteId}-Departamento Pessoal-${rotina}`, clienteId, setor: "Departamento Pessoal", rotina });
    }
  }

  function pctForList(clienteId: string, comp: string, list: string[]) {
    if (list.length === 0) return 0;
    const done = list.filter((r) => isDone(statusFor(clienteId, comp, r))).length;
    return Math.round((done / list.length) * 100);
  }

  function pctFor(client: Client, comp: string) {
    return pctForList(client.id, comp, rotinasFor(client, period));
  }

  const applicableClients = myClients.filter((c) => rotinasFor(c, period).length > 0);

  const totalCells = applicableClients.reduce((sum, c) => sum + rotinasFor(c, period).length, 0);
  const okCells = applicableClients.reduce(
    (sum, c) => sum + rotinasFor(c, period).filter((r) => isDone(statusFor(c.id, competencia, r))).length,
    0
  );
  const overallPct = totalCells > 0 ? Math.round((okCells / totalCells) * 100) : 0;

  const clientPcts = useMemo(
    () => applicableClients.map((c) => ({ cliente: (c.dados.razaoSocial).split(" ").slice(0, 2).join(" "), pct: pctFor(c, competencia) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applicableClients, checklist, competencia, period]
  );
  const clientesEmDia = clientPcts.filter((c) => c.pct === 100).length;
  const clientesPendentes = clientPcts.filter((c) => c.pct < 100).length;

  const monthlyTrend = useMemo(
    () =>
      MESES.map((m) => {
        const comp = `${year}-${m.value}`;
        const pcts = clientesDoSetor
          .filter((c) => clienteAtivoNaCompetencia(c, comp) && rotinasPessoalMensalFor(c, [...ROTINAS_PESSOAL_FIXAS, ...ROTINAS_PESSOAL_VARIAVEIS]).length > 0)
          .map((c) => pctForList(c.id, comp, rotinasPessoalMensalFor(c, [...ROTINAS_PESSOAL_FIXAS, ...ROTINAS_PESSOAL_VARIAVEIS])));
        const avg = pcts.length > 0 ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0;
        return { mes: m.label, pct: avg };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clientesDoSetor, checklist, year]
  );

  const clientesComFuncionarios = myClients.filter(possuiFuncionarios);

  /** Copia o checklist de um cliente (mês/ano corrente) pra uma lista de
   * clientes destino — só preenche rotinas aplicáveis a cada cliente que
   * ainda estão em branco (nunca sobrescreve uma marcação já feita). Cobre
   * fixas + variáveis (ou a rotina anual) de uma vez, igual as duas/uma
   * tabela(s) exibidas pro período. */
  async function aplicarChecklist(destino: Client[], confirmLabel: string) {
    const origem = myClients.find((c) => c.id === origemId);
    if (!origem || destino.length === 0) return;
    const nomeOrigem = origem.dados.razaoSocial;
    const periodoLabel = period === "anual" ? year : `${MESES.find((m) => m.value === period)?.label}/${year}`;
    if (
      !confirm(
        `Copiar o checklist de "${nomeOrigem}" (${periodoLabel}) ${confirmLabel}?\n\nSó preenche as rotinas que ainda estão em branco — não mexe em nada que já foi marcado.`
      )
    )
      return;

    const todasRotinas = period === "anual" ? [ROTINA_PESSOAL_ANUAL] : [...ROTINAS_PESSOAL_FIXAS, ...ROTINAS_PESSOAL_VARIAVEIS];
    const atualizacoes: { clienteId: string; rotina: string; status: ChecklistStatus }[] = [];
    for (const cliente of destino) {
      const aplicaveis = rotinasFor(cliente, period);
      for (const rotina of todasRotinas) {
        if (!aplicaveis.includes(rotina)) continue;
        if (statusFor(cliente.id, competencia, rotina) !== null) continue;
        const status = statusFor(origemId, competencia, rotina);
        if (status !== null) atualizacoes.push({ clienteId: cliente.id, rotina, status });
      }
    }

    // Lotes pequenos com pausa entre eles — marcar tudo de uma vez passa
    // do limite de requisições simultâneas do navegador.
    const TAMANHO_LOTE = 15;
    for (let i = 0; i < atualizacoes.length; i += TAMANHO_LOTE) {
      for (const { clienteId, rotina, status } of atualizacoes.slice(i, i + TAMANHO_LOTE)) {
        setChecklistPessoal(clienteId, competencia, rotina, status);
      }
      if (i + TAMANHO_LOTE < atualizacoes.length) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }

  async function handleAplicarParaTodos() {
    const destino = myClients.filter((c) => c.id !== origemId);
    await aplicarChecklist(destino, `pra outros ${destino.length} clientes`);
  }

  async function handleCopiarParaUm() {
    const destino = myClients.filter((c) => c.id === destinoId);
    const nomeDestino = destino[0]?.dados.razaoSocial ?? "";
    await aplicarChecklist(destino, `pra "${nomeDestino}"`);
  }

  // Copia fixas + variáveis de uma vez só (aplicarChecklist já cobre as
  // duas) — repetida acima de cada tabela pra não precisar rolar a tela
  // de volta pro topo quando se está mexendo nas Variáveis.
  const copiarChecklistControls = (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="text-[11px] text-sand-500">Copiar checklist de:</span>
      <Select value={origemId} onValueChange={(v) => { setOrigemId(v); if (v === destinoId) setDestinoId(""); }}>
        <SelectTrigger className="h-8 w-56 text-xs"><SelectValue placeholder="Escolha um cliente" /></SelectTrigger>
        <SelectContent>
          {myClients.map((c) => (
            <SelectItem key={c.id} value={c.id}>{c.dados.razaoSocial}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-[11px] text-sand-500">para:</span>
      <Select value={destinoId} onValueChange={setDestinoId}>
        <SelectTrigger className="h-8 w-56 text-xs"><SelectValue placeholder="Um cliente específico" /></SelectTrigger>
        <SelectContent>
          {myClients.filter((c) => c.id !== origemId).map((c) => (
            <SelectItem key={c.id} value={c.id}>{c.dados.razaoSocial}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" size="sm" variant="outline" disabled={!origemId || !destinoId} onClick={handleCopiarParaUm}>
        <Copy className="size-3.5" /> Copiar só pra esse
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={!origemId} onClick={handleAplicarParaTodos}>
        <Copy className="size-3.5" /> Aplicar pros demais clientes do mês
      </Button>
      <span className="text-[11px] text-sand-400">preenche só quem ainda está em branco</span>
    </div>
  );

  return (
    <>
      <Card className="mt-4">
        <CardHeader><CardTitle>Dashboard pessoal — {period === "anual" ? `obrigações anuais de ${year}` : `${MESES.find((m) => m.value === period)?.label}/${year}`}</CardTitle></CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="grid grid-cols-3 gap-4">
            <MiniStat label="Conclusão do período" value={`${overallPct}%`} tone={pctColor(overallPct)} />
            <MiniStat label="Clientes em dia" value={String(clientesEmDia)} tone="text-status-success" />
            <MiniStat label="Clientes com pendências" value={String(clientesPendentes)} tone="text-status-danger" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-semibold text-sand-700">% concluído por cliente no período</p>
              <div className="h-56 w-full">
                <ResponsiveContainer>
                  <BarChart data={clientPcts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E9E3D6" vertical={false} />
                    <XAxis dataKey="cliente" tick={{ fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={60} />
                    <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Bar dataKey="pct" fill={WINE} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-sand-700">Evolução mensal (rotinas fixas + variáveis, média da carteira) — {year}</p>
              <div className="h-56 w-full">
                <ResponsiveContainer>
                  <LineChart data={monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E9E3D6" vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Line type="monotone" dataKey="pct" stroke={WINE} strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Checklist de rotinas do Departamento Pessoal</CardTitle>
          <div className="flex items-center gap-2">
            <span className="text-xs text-sand-500">{okCells}/{totalCells} concluídas</span>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
              <SelectContent>
                {YEARS.map((y) => (<SelectItem key={y} value={y}>{y}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <PeriodChip label="Anual" active={period === "anual"} onClick={() => setPeriod("anual")} />
              {MESES.map((m) => (
                <PeriodChip key={m.value} label={m.label} active={period === m.value} onClick={() => setPeriod(m.value)} />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <PeriodChip
                label="Só clientes próprios da Eleven"
                active={somenteProprios}
                onClick={() => { setSomenteProprios((v) => !v); setParceiroFiltro(""); }}
              />
              {parceirosDisponiveis.length > 0 && (
                <Select
                  value={parceiroFiltro || "todos"}
                  onValueChange={(v) => { setParceiroFiltro(v === "todos" ? "" : v); if (v !== "todos") setSomenteProprios(false); }}
                >
                  <SelectTrigger className="h-7 w-44 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os parceiros</SelectItem>
                    {parceirosDisponiveis.map((p) => (<SelectItem key={p} value={p}>{p}</SelectItem>))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          {period !== "anual" && copiarChecklistControls}

          {period === "anual" ? (
            <div>
              <p className="mb-3 text-[11px] text-sand-500">
                A <strong>{ROTINA_PESSOAL_ANUAL}</strong> só é devida por clientes com folha ativa (funcionários registrados). Clientes sem funcionários não aparecem nesta lista.
              </p>
              {clientesComFuncionarios.length > 0 ? (
                <RotinaTable
                  clients={clientesComFuncionarios}
                  columns={[ROTINA_PESSOAL_ANUAL]}
                  competencia={competencia}
                  statusFor={statusFor}
                  setChecklist={setChecklistPessoal}
                  pctForClient={(c) => pctFor(c, competencia)}
                  isDispensadoPermanente={(clienteId, rotina) => dispensasSet.has(`${clienteId}|${rotina}`)}
                  onToggleDispensaPermanente={toggleDispensaPermanente}
                  onMarcarDispensada={garantirDispensaPermanente}
                />
              ) : (
                <p className="py-8 text-center text-sand-400">Nenhum cliente do setor Pessoal possui funcionários registrados.</p>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <p className="mb-2 text-xs font-semibold text-sand-700">Rotinas Fixas Departamento Pessoal</p>
                <RotinaTable
                  clients={myClients}
                  columns={[...ROTINAS_PESSOAL_FIXAS]}
                  applicableFor={(c) => rotinasPessoalMensalFor(c, ROTINAS_PESSOAL_FIXAS)}
                  competencia={competencia}
                  statusFor={statusFor}
                  setChecklist={setChecklistPessoal}
                  pctForClient={(c) => pctForList(c.id, competencia, rotinasPessoalMensalFor(c, ROTINAS_PESSOAL_FIXAS))}
                  isDispensadoPermanente={(clienteId, rotina) => dispensasSet.has(`${clienteId}|${rotina}`)}
                  onToggleDispensaPermanente={toggleDispensaPermanente}
                  onMarcarDispensada={garantirDispensaPermanente}
                />
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold text-sand-700">Rotinas Variáveis Departamento Pessoal</p>
                {copiarChecklistControls}
                <RotinaTable
                  clients={myClients}
                  columns={[...ROTINAS_PESSOAL_VARIAVEIS]}
                  applicableFor={(c) => rotinasPessoalMensalFor(c, ROTINAS_PESSOAL_VARIAVEIS)}
                  competencia={competencia}
                  statusFor={statusFor}
                  setChecklist={setChecklistPessoal}
                  pctForClient={(c) => pctForList(c.id, competencia, rotinasPessoalMensalFor(c, ROTINAS_PESSOAL_VARIAVEIS))}
                  isDispensadoPermanente={(clienteId, rotina) => dispensasSet.has(`${clienteId}|${rotina}`)}
                  onToggleDispensaPermanente={toggleDispensaPermanente}
                  onMarcarDispensada={garantirDispensaPermanente}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function RotinaTable({
  clients,
  columns,
  applicableFor,
  competencia,
  statusFor,
  setChecklist,
  pctForClient,
  isDispensadoPermanente,
  onToggleDispensaPermanente,
  onMarcarDispensada,
}: {
  clients: Client[];
  columns: string[];
  applicableFor?: (client: Client) => string[];
  competencia: string;
  statusFor: (clienteId: string, competencia: string, rotina: string) => ChecklistStatus | null;
  setChecklist: (clienteId: string, competencia: string, rotina: string, status: ChecklistStatus | null) => void;
  pctForClient: (client: Client) => number;
  isDispensadoPermanente?: (clienteId: string, rotina: string) => boolean;
  onToggleDispensaPermanente?: (clienteId: string, rotina: string) => void;
  onMarcarDispensada?: (clienteId: string, rotina: string) => void;
}) {
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const todosSelecionados = clients.length > 0 && clients.every((c) => selecionados.has(c.id));

  const [ordem, setOrdem] = useState<{ campo: "nome" | "pct"; dir: "asc" | "desc" } | null>(null);

  function toggleOrdem(campo: "nome" | "pct") {
    setOrdem((atual) => {
      if (!atual || atual.campo !== campo) return { campo, dir: "asc" };
      return atual.dir === "asc" ? { campo, dir: "desc" } : null;
    });
  }

  const clientsOrdenados = useMemo(() => {
    if (!ordem) return clients;
    const dir = ordem.dir === "asc" ? 1 : -1;
    if (ordem.campo === "pct") {
      return [...clients].sort((a, b) => (pctForClient(a) - pctForClient(b)) * dir);
    }
    return [...clients].sort(
      (a, b) => (a.dados.razaoSocial).localeCompare(b.dados.razaoSocial, "pt-BR") * dir
    );
    // pctForClient muda de referência toda vez que o checklist muda no pai
    // (é uma arrow nova a cada render) — precisa entrar na lista de
    // dependências pra reordenar depois de marcar uma célula, senão a
    // ordenação por "% concluído" fica desatualizada até outra coisa mudar.
  }, [clients, ordem, pctForClient]);

  function toggleCliente(id: string) {
    setSelecionados((atual) => {
      const next = new Set(atual);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleTodos() {
    setSelecionados(todosSelecionados ? new Set() : new Set(clients.map((c) => c.id)));
  }

  function zerarSelecionados() {
    if (selecionados.size === 0) return;
    if (
      !confirm(
        `Zerar o checklist de ${selecionados.size} cliente${selecionados.size === 1 ? "" : "s"} nesta tabela (${competencia})?\n\nApaga as marcações já feitas nessas colunas — não dá pra desfazer.`
      )
    )
      return;
    for (const c of clients) {
      if (!selecionados.has(c.id)) continue;
      const aplicaveis = applicableFor?.(c) ?? columns;
      for (const r of aplicaveis) setChecklist(c.id, competencia, r, null);
    }
    setSelecionados(new Set());
  }

  return (
    <div>
      {selecionados.size > 0 && (
        <div className="mb-2 flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={zerarSelecionados} className="text-status-danger hover:bg-status-danger-bg">
            <Eraser className="size-3.5" /> Zerar {selecionados.size} selecionado{selecionados.size === 1 ? "" : "s"}
          </Button>
        </div>
      )}
      <div className="overflow-auto max-h-[70vh]">
      <table className="w-full min-w-[900px] border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th className="sticky left-0 top-0 z-20 w-9 bg-wine-800 px-2 py-2">
              {clients.length > 0 && <Checkbox checked={todosSelecionados} onCheckedChange={toggleTodos} title="Selecionar todos" />}
            </th>
            <th className="sticky left-9 top-0 z-20 whitespace-nowrap bg-wine-800 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-cream-50">
              <button type="button" onClick={() => toggleOrdem("nome")} className="flex items-center gap-1 hover:text-cream-50/80">
                Cliente
                {ordem?.campo === "nome" ? (
                  ordem.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
                ) : (
                  <ArrowUpDown className="size-3 text-cream-50/50" />
                )}
              </button>
            </th>
            {columns.map((r) => (
              <th key={r} className="sticky top-0 z-20 whitespace-nowrap border-l border-wine-700 bg-wine-800 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-cream-50">
                {r}
              </th>
            ))}
            <th className="sticky top-0 z-20 whitespace-nowrap border-l border-wine-700 bg-wine-800 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-cream-50">
              <button type="button" onClick={() => toggleOrdem("pct")} className="flex items-center gap-1 hover:text-cream-50/80">
                % concluído
                {ordem?.campo === "pct" ? (
                  ordem.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
                ) : (
                  <ArrowUpDown className="size-3 text-cream-50/50" />
                )}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {clientsOrdenados.map((c) => {
            const pct = pctForClient(c);
            const applicable = applicableFor?.(c);
            return (
              <tr key={c.id} className="bg-white odd:bg-sand-50">
                <td className="sticky left-0 z-10 border-b border-sand-200 bg-inherit px-2 py-2">
                  <Checkbox checked={selecionados.has(c.id)} onCheckedChange={() => toggleCliente(c.id)} />
                </td>
                <td className="sticky left-9 z-10 whitespace-nowrap border-b border-sand-200 bg-inherit px-3 py-2 font-medium text-sand-800">
                  <div className="flex items-center gap-1.5">
                    <Link href={`/clientes/${c.id}`} className="hover:text-wine-700 hover:underline">
                      {c.dados.razaoSocial}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        for (const r of applicable ?? columns) setChecklist(c.id, competencia, r, "OK");
                      }}
                      title={`Marcar tudo como OK pra ${c.dados.razaoSocial} em ${competencia}`}
                      className="flex size-5 shrink-0 items-center justify-center rounded-md text-sand-300 hover:bg-status-success-bg hover:text-status-success"
                    >
                      <CheckCheck className="size-3.5" />
                    </button>
                  </div>
                </td>
                {columns.map((r) => {
                  if (applicable && !applicable.includes(r)) {
                    return (
                      <td key={r} className="border-b border-l border-sand-200 px-2 py-1.5 text-center text-sand-300">
                        —
                      </td>
                    );
                  }
                  const status = statusFor(c.id, competencia, r);
                  const dispensado = isDispensadoPermanente?.(c.id, r) ?? false;
                  return (
                    <td key={r} className="border-b border-l border-sand-200 px-2 py-1.5">
                      <div className="flex items-center justify-center gap-1">
                        <Select
                          value={status ?? "—"}
                          onValueChange={(v) => {
                            setChecklist(c.id, competencia, r, v === "—" ? null : (v as ChecklistStatus));
                            if (v === "Dispensada") onMarcarDispensada?.(c.id, r);
                          }}
                        >
                          <SelectTrigger className={cn("h-7 w-36 justify-center whitespace-nowrap px-2 text-[11px] font-semibold uppercase", status && STATUS_STYLE[status])}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="—">—</SelectItem>
                            {CHECKLIST_STATUS.map((s) => (
                              <SelectItem key={s} value={s} className="uppercase">{s}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {onToggleDispensaPermanente && (
                          <button
                            type="button"
                            onClick={() => onToggleDispensaPermanente(c.id, r)}
                            title={
                              dispensado
                                ? `${c.dados.razaoSocial} não precisa mais cumprir "${r}" todo mês — clique pra reativar a cobrança normal`
                                : `Dispensar "${r}" de ${c.dados.razaoSocial} permanentemente — fica "Dispensada" em todo mês até você marcar OK num mês específico`
                            }
                            className={cn(
                              "flex size-6 shrink-0 items-center justify-center rounded-md",
                              dispensado ? "bg-status-brown text-cream-50" : "text-sand-300 hover:bg-sand-100 hover:text-sand-600"
                            )}
                          >
                            <Ban className="size-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
                <td className="border-b border-l border-sand-200 px-3 py-1.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-14 overflow-hidden rounded-full bg-sand-200">
                      <div
                        className={cn("h-full rounded-full", pct === 100 ? "bg-status-success" : pct === 0 ? "bg-sand-300" : "bg-status-warning")}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className={cn("font-semibold", pctColor(pct))}>{pct}%</span>
                  </div>
                </td>
              </tr>
            );
          })}
          {clients.length === 0 && (
            <tr>
              <td colSpan={columns.length + 3} className="py-8 text-center text-sand-400">
                Nenhum cliente atribuído ao setor Pessoal.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
    </div>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-xl border border-sand-200 p-4">
      <p className="text-[11px] text-sand-500">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold", tone)}>{value}</p>
    </div>
  );
}

function PeriodChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
        active ? "border-wine-600 bg-wine-700 text-cream-50" : "border-sand-300 bg-white text-sand-600 hover:bg-sand-100"
      )}
    >
      {label}
    </button>
  );
}

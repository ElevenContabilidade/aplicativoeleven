"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppStore } from "@/lib/store/app-store";
import { CHECKLIST_STATUS, ROTINAS_FISCAIS_MENSAIS, rotinasFiscaisAnuais, rotinasFiscaisMensaisFor, setorAtendidoPelaEleven, clienteAtivoNaCompetencia, clienteEmServicoOuComCorteMarcado, nomesParceirosDistintos, type ChecklistStatus, type Client } from "@/lib/types";
import { cn } from "@/lib/utils";
import { maskCpf } from "@/lib/cnpj";
import { competenciaAtual } from "@/lib/obrigacoes-departamentos";
import { Button } from "@/components/ui/button";
import { ArrowDown, ArrowUp, ArrowUpDown, Ban, Check, CheckCheck, Copy, Eye, EyeOff, KeyRound } from "lucide-react";

const WINE = "#5C1420";

const MESES = [
  { value: "01", label: "Jan" }, { value: "02", label: "Fev" }, { value: "03", label: "Mar" },
  { value: "04", label: "Abr" }, { value: "05", label: "Mai" }, { value: "06", label: "Jun" },
  { value: "07", label: "Jul" }, { value: "08", label: "Ago" }, { value: "09", label: "Set" },
  { value: "10", label: "Out" }, { value: "11", label: "Nov" }, { value: "12", label: "Dez" },
];

const YEARS = Array.from({ length: 2034 - 2024 + 1 }, (_, i) => String(2024 + i)).reverse();

const REGIME_GROUPS: { label: string; match: (c: Client) => boolean }[] = [
  { label: "Simples Nacional", match: (c) => c.dados.regimeTributario === "Simples Nacional" },
  { label: "MEI", match: (c) => c.dados.regimeTributario === "MEI" },
  { label: "Lucro Presumido / Lucro Real", match: (c) => c.dados.regimeTributario === "Lucro Presumido" || c.dados.regimeTributario === "Lucro Real" },
];

const ROTINA_NOTE: Record<string, string> = {
  "Encerramento ISS": "até dia 10 de cada mês",
};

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
  return period === "anual" ? rotinasFiscaisAnuais(client) : rotinasFiscaisMensaisFor(client);
}

export function FiscalChecklist() {
  const clients = useAppStore((s) => s.clients);
  const checklist = useAppStore((s) => s.checklistFiscal);
  const setChecklistFiscal = useAppStore((s) => s.setChecklistFiscal);
  const dispensasRotina = useAppStore((s) => s.dispensasRotina);
  const addDispensaRotina = useAppStore((s) => s.addDispensaRotina);
  const deleteDispensaRotina = useAppStore((s) => s.deleteDispensaRotina);

  const [year, setYear] = useState(() => competenciaAtual().ano);
  const [period, setPeriod] = useState<"anual" | string>(() => competenciaAtual().mes);
  const [origemId, setOrigemId] = useState("");
  const [destinoId, setDestinoId] = useState("");
  const [somenteProprios, setSomenteProprios] = useState(false);
  const [parceiroFiltro, setParceiroFiltro] = useState("");
  const [mostrarPrefeitura, setMostrarPrefeitura] = useState(false);
  const [senhasReveladas, setSenhasReveladas] = useState<Set<string>>(new Set());
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [ordem, setOrdem] = useState<{ campo: "nome" | "pct"; dir: "asc" | "desc" } | null>(null);

  function toggleOrdem(campo: "nome" | "pct") {
    setOrdem((atual) => {
      if (!atual || atual.campo !== campo) return { campo, dir: "asc" };
      return atual.dir === "asc" ? { campo, dir: "desc" } : null;
    });
  }

  function toggleSenhaRevelada(clienteId: string) {
    setSenhasReveladas((atual) => {
      const next = new Set(atual);
      if (next.has(clienteId)) next.delete(clienteId); else next.add(clienteId);
      return next;
    });
  }

  async function copiarSenha(clienteId: string, senha: string) {
    try {
      await navigator.clipboard.writeText(senha);
      setCopiadoId(clienteId);
      setTimeout(() => setCopiadoId((cur) => (cur === clienteId ? null : cur)), 2000);
    } catch {
      // clipboard indisponível — dá pra copiar manualmente pela senha revelada
    }
  }

  // MEI sem contabilidade regular não faz nenhuma rotina fiscal desse
  // checklist (já é acompanhado à parte na tela MEI) — sem esse filtro ele
  // aparecia aqui como uma linha praticamente toda travada em "—". O
  // interruptor "somenteProprios" deixa esconder quem é de parceiro, pra
  // filtrar melhor quando a lista mistura os dois tipos de cliente.
  const parceirosDisponiveis = useMemo(() => nomesParceirosDistintos(clients), [clients]);

  const clientesDoSetor = useMemo(
    () =>
      clients.filter(
        (c) =>
          clienteEmServicoOuComCorteMarcado(c) &&
          setorAtendidoPelaEleven(c, "fiscal") &&
          !(c.dados.regimeTributario === "MEI" && !c.dados.contabilidadeRegular) &&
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
  // Precisa vir ANTES de myClientsOrdenados: ordenar por "% concluído" chama
  // pctFor -> statusFor -> checklistMap já na mesma renderização, e um const
  // só existe a partir da linha em que é declarado (TDZ) — declarado depois,
  // dava "Cannot access 'checklistMap' before initialization" ao ordenar.
  const checklistMap = useMemo(() => {
    const map = new Map<string, ChecklistStatus>();
    for (const e of checklist) map.set(`${e.clienteId}|${e.competencia}|${e.rotina}`, e.status);
    return map;
  }, [checklist]);
  const dispensasSet = useMemo(() => {
    const set = new Set<string>();
    for (const d of dispensasRotina) if (d.setor === "Fiscal") set.add(`${d.clienteId}|${d.rotina}`);
    return set;
  }, [dispensasRotina]);

  const myClientsOrdenados = useMemo(() => {
    if (!ordem) return myClients;
    const dir = ordem.dir === "asc" ? 1 : -1;
    if (ordem.campo === "pct") {
      return [...myClients].sort((a, b) => (pctFor(a, competencia) - pctFor(b, competencia)) * dir);
    }
    return [...myClients].sort(
      (a, b) => (a.dados.razaoSocial).localeCompare(b.dados.razaoSocial, "pt-BR") * dir
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myClients, ordem, competencia, checklist, period]);

  function statusFor(clienteId: string, comp: string, rotina: string): ChecklistStatus | null {
    const explicito = checklistMap.get(`${clienteId}|${comp}|${rotina}`);
    if (explicito) return explicito;
    return dispensasSet.has(`${clienteId}|${rotina}`) ? "Dispensada" : null;
  }

  function dispensaPermanente(clienteId: string, rotina: string) {
    return dispensasRotina.find((d) => d.clienteId === clienteId && d.setor === "Fiscal" && d.rotina === rotina);
  }

  /** Marca/desmarca que esse cliente nunca precisa cumprir essa rotina —
   * o checklist passa a assumir "Dispensada" todo mês sem marcação própria,
   * até algum mês específico ser marcado manualmente (que sempre prevalece). */
  function toggleDispensaPermanente(clienteId: string, rotina: string) {
    const existente = dispensaPermanente(clienteId, rotina);
    if (existente) deleteDispensaRotina(existente.id);
    else addDispensaRotina({ id: `disp-${clienteId}-Fiscal-${rotina}`, clienteId, setor: "Fiscal", rotina });
  }

  /** Selecionar "Dispensada" no status do mês já deixa valendo pros próximos
   * meses também — sem isso, cada competência exigia marcar nos dois
   * lugares (status do mês + botão de dispensa permanente). */
  function garantirDispensaPermanente(clienteId: string, rotina: string) {
    if (!dispensaPermanente(clienteId, rotina)) {
      addDispensaRotina({ id: `disp-${clienteId}-Fiscal-${rotina}`, clienteId, setor: "Fiscal", rotina });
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

  const totalCells = myClients.reduce((sum, c) => sum + rotinasFor(c, period).length, 0);
  const okCells = myClients.reduce(
    (sum, c) => sum + rotinasFor(c, period).filter((r) => isDone(statusFor(c.id, competencia, r))).length,
    0
  );
  const overallPct = totalCells > 0 ? Math.round((okCells / totalCells) * 100) : 0;

  const clientPcts = useMemo(
    () => myClients.map((c) => ({ cliente: (c.dados.razaoSocial).split(" ").slice(0, 2).join(" "), pct: pctFor(c, competencia) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myClients, checklist, competencia, period]
  );
  const clientesEmDia = clientPcts.filter((c) => c.pct === 100).length;
  const clientesPendentes = clientPcts.filter((c) => c.pct < 100).length;

  const monthlyTrend = useMemo(
    () =>
      MESES.map((m) => {
        const comp = `${year}-${m.value}`;
        const ativos = clientesDoSetor.filter((c) => clienteAtivoNaCompetencia(c, comp));
        const pcts = ativos.map((c) => pctForList(c.id, comp, rotinasFiscaisMensaisFor(c)));
        const avg = pcts.length > 0 ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0;
        return { mes: m.label, pct: avg };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clientesDoSetor, checklist, year]
  );

  const groupsWithClients = REGIME_GROUPS.map((g) => ({ ...g, clients: myClients.filter(g.match) })).filter((g) => g.clients.length > 0);

  /** Copia o checklist de um cliente (mês corrente) pra uma lista de
   * clientes destino — só preenche rotinas aplicáveis a cada cliente que
   * ainda estão em branco (nunca sobrescreve uma marcação já feita), pra
   * não precisar repetir a mesma marcação cliente por cliente quando o mês
   * é igual pra quase todo mundo. */
  async function aplicarChecklist(destino: Client[], confirmLabel: string) {
    const origem = myClients.find((c) => c.id === origemId);
    if (!origem || destino.length === 0) return;
    const nomeOrigem = origem.dados.razaoSocial;
    if (
      !confirm(
        `Copiar o checklist de "${nomeOrigem}" (${MESES.find((m) => m.value === period)?.label}/${year}) ${confirmLabel}?\n\nSó preenche as rotinas que ainda estão em branco — não mexe em nada que já foi marcado.`
      )
    )
      return;

    const atualizacoes: { clienteId: string; rotina: string; status: ChecklistStatus }[] = [];
    for (const cliente of destino) {
      const aplicaveis = rotinasFiscaisMensaisFor(cliente);
      for (const rotina of ROTINAS_FISCAIS_MENSAIS) {
        if (!aplicaveis.includes(rotina)) continue;
        if (statusFor(cliente.id, competencia, rotina) !== null) continue;
        const status = statusFor(origemId, competencia, rotina);
        if (status !== null) atualizacoes.push({ clienteId: cliente.id, rotina, status });
      }
    }

    // Marcar tudo de uma vez dispara uma gravação por célula ao mesmo
    // tempo — com dezenas de clientes isso passa do limite de requisições
    // simultâneas do navegador e algumas falhavam com "Failed to fetch".
    // Aplica em lotes pequenos, com uma pausa entre eles, pra nunca ter
    // gravação demais em voo ao mesmo tempo.
    const TAMANHO_LOTE = 15;
    for (let i = 0; i < atualizacoes.length; i += TAMANHO_LOTE) {
      for (const { clienteId, rotina, status } of atualizacoes.slice(i, i + TAMANHO_LOTE)) {
        setChecklistFiscal(clienteId, competencia, rotina, status);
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

  return (
    <>
      <Card className="mt-4">
        <CardHeader><CardTitle>Dashboard fiscal — {period === "anual" ? `obrigações anuais de ${year}` : `${MESES.find((m) => m.value === period)?.label}/${year}`}</CardTitle></CardHeader>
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
              <p className="mb-2 text-xs font-semibold text-sand-700">Evolução mensal (rotinas mensais, média da carteira) — {year}</p>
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
          <CardTitle>Checklist de rotinas fiscais</CardTitle>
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

          {period === "anual" ? (
            <div className="space-y-6">
              <p className="text-[11px] text-sand-500">
                A obrigação anual varia por enquadramento — <strong>Simples Nacional</strong> declara DEFIS, <strong>MEI</strong> declara DASN-MEI e{" "}
                <strong>Lucro Presumido/Real</strong> entrega ECF. Clientes da área da saúde (tag #Saúde) somam a DMED, independente do regime.
              </p>
              {groupsWithClients.map((g) => {
                const base = rotinasFiscaisAnuais(g.clients[0])[0];
                const hasHealth = g.clients.some((c) => c.tags.includes("#Saúde"));
                const columns = hasHealth ? [base, "DMED"] : [base];
                return (
                  <div key={g.label}>
                    <p className="mb-2 text-xs font-semibold text-sand-700">
                      {g.label} <span className="font-normal text-sand-400">— {columns.join(" + ")}</span>
                    </p>
                    <div className="overflow-auto max-h-[70vh]">
                      <table className="w-full min-w-[520px] border-separate border-spacing-0 text-xs">
                        <thead>
                          <tr>
                            <th className="sticky left-0 top-0 z-20 whitespace-nowrap bg-wine-800 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-cream-50">
                              Cliente
                            </th>
                            {columns.map((r) => (
                              <th key={r} className="sticky top-0 z-20 whitespace-nowrap border-l border-wine-700 bg-wine-800 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-cream-50">
                                {r}
                              </th>
                            ))}
                            <th className="sticky top-0 z-20 whitespace-nowrap border-l border-wine-700 bg-wine-800 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-cream-50">
                              % concluído
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.clients.map((c) => (
                            <ClientRow
                              key={c.id}
                              client={c}
                              columns={columns}
                              applicable={rotinasFiscaisAnuais(c)}
                              competencia={competencia}
                              statusFor={statusFor}
                              setChecklist={setChecklistFiscal}
                              pct={pctFor(c, competencia)}
                              onMarcarTudoOk={() => {
                                for (const rotina of rotinasFiscaisAnuais(c)) setChecklistFiscal(c.id, competencia, rotina, "OK");
                              }}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
              {groupsWithClients.length === 0 && <p className="py-8 text-center text-sand-400">Nenhum cliente atribuído ao setor Fiscal.</p>}
            </div>
          ) : (
            <div>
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
              <div className="mb-3">
                <Button type="button" size="sm" variant={mostrarPrefeitura ? "primary" : "outline"} onClick={() => setMostrarPrefeitura((v) => !v)}>
                  <KeyRound className="size-3.5" /> {mostrarPrefeitura ? "Ocultar" : "Mostrar"} CPF/senha da prefeitura
                </Button>
              </div>
              <div className="overflow-auto max-h-[70vh]">
                <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-xs">
                <thead>
                  <tr>
                    <th className="sticky left-0 top-0 z-20 whitespace-nowrap bg-wine-800 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-cream-50">
                      <button type="button" onClick={() => toggleOrdem("nome")} className="flex items-center gap-1 hover:text-cream-50/80">
                        Cliente
                        {ordem?.campo === "nome" ? (
                          ordem.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
                        ) : (
                          <ArrowUpDown className="size-3 text-cream-50/50" />
                        )}
                      </button>
                    </th>
                    {mostrarPrefeitura && (
                      <th className="sticky top-0 z-20 whitespace-nowrap border-l border-wine-700 bg-wine-800 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-cream-50">
                        CPF / Senha prefeitura
                      </th>
                    )}
                    {ROTINAS_FISCAIS_MENSAIS.map((r) => (
                      <th key={r} className="sticky top-0 z-20 whitespace-nowrap border-l border-wine-700 bg-wine-800 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-cream-50">
                        {r}
                        {ROTINA_NOTE[r] && <span className="block normal-case font-normal tracking-normal text-cream-50/60">({ROTINA_NOTE[r]})</span>}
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
                  {myClientsOrdenados.map((c) => (
                    <ClientRow
                      key={c.id}
                      client={c}
                      columns={[...ROTINAS_FISCAIS_MENSAIS]}
                      applicable={rotinasFiscaisMensaisFor(c)}
                      competencia={competencia}
                      statusFor={statusFor}
                      setChecklist={setChecklistFiscal}
                      pct={pctFor(c, competencia)}
                      isDispensadoPermanente={(rotina) => dispensasSet.has(`${c.id}|${rotina}`)}
                      onToggleDispensaPermanente={(rotina) => toggleDispensaPermanente(c.id, rotina)}
                      onMarcarDispensada={(rotina) => garantirDispensaPermanente(c.id, rotina)}
                      onMarcarTudoOk={() => {
                        for (const rotina of rotinasFiscaisMensaisFor(c)) setChecklistFiscal(c.id, competencia, rotina, "OK");
                      }}
                      mostrarPrefeitura={mostrarPrefeitura}
                      senhaRevelada={senhasReveladas.has(c.id)}
                      onToggleSenha={() => toggleSenhaRevelada(c.id)}
                      copiado={copiadoId === c.id}
                      onCopiarSenha={() => c.dados.senhaPrefeituraPortalNacional && copiarSenha(c.id, c.dados.senhaPrefeituraPortalNacional)}
                    />
                  ))}
                  {myClientsOrdenados.length === 0 && (
                    <tr>
                      <td colSpan={ROTINAS_FISCAIS_MENSAIS.length + 2 + (mostrarPrefeitura ? 1 : 0)} className="py-8 text-center text-sand-400">
                        Nenhum cliente atribuído ao setor Fiscal.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** Sócio cujo CPF faz sentido usar como login do Portal Nacional/prefeitura
 * — prioriza o administrador, depois o representante legal, senão o
 * primeiro sócio cadastrado. */
function socioResponsavel(client: Client) {
  return client.socios?.find((s) => s.administrador) ?? client.socios?.find((s) => s.representanteLegal) ?? client.socios?.[0];
}

function ClientRow({
  client: c,
  columns,
  applicable,
  competencia,
  statusFor,
  setChecklist,
  pct,
  isDispensadoPermanente,
  onToggleDispensaPermanente,
  onMarcarDispensada,
  onMarcarTudoOk,
  mostrarPrefeitura,
  senhaRevelada,
  onToggleSenha,
  copiado,
  onCopiarSenha,
}: {
  client: Client;
  columns: string[];
  applicable?: string[];
  competencia: string;
  statusFor: (clienteId: string, competencia: string, rotina: string) => ChecklistStatus | null;
  setChecklist: (clienteId: string, competencia: string, rotina: string, status: ChecklistStatus | null) => void;
  pct: number;
  /** Quando ausente (ex: tabela anual), a dispensa permanente não é oferecida. */
  isDispensadoPermanente?: (rotina: string) => boolean;
  onToggleDispensaPermanente?: (rotina: string) => void;
  onMarcarDispensada?: (rotina: string) => void;
  onMarcarTudoOk?: () => void;
  mostrarPrefeitura?: boolean;
  senhaRevelada?: boolean;
  onToggleSenha?: () => void;
  copiado?: boolean;
  onCopiarSenha?: () => void;
}) {
  const socio = socioResponsavel(c);
  const senha = c.dados.senhaPrefeituraPortalNacional;
  return (
    <tr className="bg-white odd:bg-sand-50">
      <td className="sticky left-0 z-10 whitespace-nowrap border-b border-sand-200 bg-inherit px-3 py-2 font-medium text-sand-800">
        <div className="flex items-center gap-1.5">
          <Link href={`/clientes/${c.id}`} className="hover:text-wine-700 hover:underline">
            {c.dados.razaoSocial}
          </Link>
          {onMarcarTudoOk && (
            <button
              type="button"
              onClick={onMarcarTudoOk}
              title={`Marcar tudo como OK pra ${c.dados.razaoSocial} em ${competencia}`}
              className="flex size-5 shrink-0 items-center justify-center rounded-md text-sand-300 hover:bg-status-success-bg hover:text-status-success"
            >
              <CheckCheck className="size-3.5" />
            </button>
          )}
        </div>
      </td>
      {mostrarPrefeitura && (
        <td className="border-b border-l border-sand-200 px-3 py-2 text-[11px] text-sand-600">
          {socio?.cpf || senha ? (
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap">{socio?.cpf ? maskCpf(socio.cpf) : "—"}</span>
              <span className="whitespace-nowrap font-mono">{senha ? (senhaRevelada ? senha : "••••••") : "—"}</span>
              {senha && (
                <>
                  <button
                    type="button"
                    onClick={onToggleSenha}
                    title={senhaRevelada ? "Ocultar senha" : "Exibir senha"}
                    className="flex size-5 shrink-0 items-center justify-center rounded text-sand-400 hover:bg-sand-100 hover:text-wine-700"
                  >
                    {senhaRevelada ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={onCopiarSenha}
                    title="Copiar senha"
                    className="flex size-5 shrink-0 items-center justify-center rounded text-sand-400 hover:bg-sand-100 hover:text-wine-700"
                  >
                    {copiado ? <Check className="size-3 text-status-success" /> : <Copy className="size-3" />}
                  </button>
                </>
              )}
            </div>
          ) : (
            <span className="text-sand-300">Não cadastrado</span>
          )}
        </td>
      )}
      {columns.map((r) => {
        if (applicable && !applicable.includes(r)) {
          return (
            <td key={r} className="border-b border-l border-sand-200 px-2 py-1.5 text-center text-sand-300">
              —
            </td>
          );
        }
        const status = statusFor(c.id, competencia, r);
        const dispensado = isDispensadoPermanente?.(r) ?? false;
        return (
          <td key={r} className="border-b border-l border-sand-200 px-2 py-1.5">
            <div className="flex items-center justify-center gap-1">
              <Select
                value={status ?? "—"}
                onValueChange={(v) => {
                  setChecklist(c.id, competencia, r, v === "—" ? null : (v as ChecklistStatus));
                  if (v === "Dispensada") onMarcarDispensada?.(r);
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
                  onClick={() => onToggleDispensaPermanente(r)}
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

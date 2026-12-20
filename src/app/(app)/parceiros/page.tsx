"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Repeat, CircleDollarSign, Wallet, Search, Plus, Trash2, SplitSquareHorizontal, Wand2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricCard } from "@/components/dashboard/metric-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NovoParceiroDialog } from "@/components/parceiros/novo-parceiro-dialog";
import { useAppStore } from "@/lib/store/app-store";
import type { Client, ExtraParceiro, TipoPessoaRecebimento } from "@/lib/types";
import { cn, formatCurrency } from "@/lib/utils";
import { statusRecebimentoParceiro, valorPagoResolvido } from "@/lib/pagamento-parceiro";

interface LinhaExtra {
  extra: ExtraParceiro;
  competencia: string;
  valorPago: number;
  status: ReturnType<typeof statusRecebimentoParceiro>;
  banco: string;
  tipoPessoa: TipoPessoaRecebimento | "";
  dataPagamento: string;
}

const YEARS = Array.from({ length: 2034 - 2026 + 1 }, (_, i) => String(2026 + i));
const MESES = [
  { value: "01", label: "Jan" }, { value: "02", label: "Fev" }, { value: "03", label: "Mar" },
  { value: "04", label: "Abr" }, { value: "05", label: "Mai" }, { value: "06", label: "Jun" },
  { value: "07", label: "Jul" }, { value: "08", label: "Ago" }, { value: "09", label: "Set" },
  { value: "10", label: "Out" }, { value: "11", label: "Nov" }, { value: "12", label: "Dez" },
];

interface Linha {
  cliente: Client;
  competencia: string;
  valor: number;
  valorPago: number;
  status: ReturnType<typeof statusRecebimentoParceiro>;
  banco: string;
  tipoPessoa: TipoPessoaRecebimento | "";
  dataPagamento: string;
}

function ultimoDiaCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split("-").map(Number);
  const ultimoDia = new Date(ano, mes, 0).getDate();
  return `${competencia}-${String(ultimoDia).padStart(2, "0")}`;
}

/** Data de pagamento assumida ao marcar "Pago" sem informar a data —
 * competência atual (ou futura): usa hoje, porque marcar agora mesmo
 * normalmente significa que acabou de cair; competência passada (acerto
 * retroativo, meses depois): usa o último dia do mês, só como um valor
 * neutro pra ajustar depois, já que "hoje" seria visivelmente errado pra
 * um pagamento de meses atrás. */
function dataPagamentoPadrao(competencia: string): string {
  const hoje = new Date().toISOString().slice(0, 10);
  return competencia >= hoje.slice(0, 7) ? hoje : ultimoDiaCompetencia(competencia);
}

function inicioContratoLabel(iso: string) {
  if (!iso) return "—";
  const [ano, mes] = iso.split("-");
  if (!ano || !mes) return "—";
  return `${mes}/${ano}`;
}

export default function ParceirosPage() {
  const clients = useAppStore((s) => s.clients);
  const recebimentosParceiro = useAppStore((s) => s.recebimentosParceiro);
  const extrasParceiro = useAppStore((s) => s.extrasParceiro);
  const pagamentosExtrasParceiro = useAppStore((s) => s.pagamentosExtrasParceiro);
  const boletosMensais = useAppStore((s) => s.boletosMensais);
  const recebimentos = useAppStore((s) => s.recebimentos);
  const updateRecebimentoParceiro = useAppStore((s) => s.updateRecebimentoParceiro);
  const addExtraParceiro = useAppStore((s) => s.addExtraParceiro);
  const updateExtraParceiro = useAppStore((s) => s.updateExtraParceiro);
  const updatePagamentoExtraParceiro = useAppStore((s) => s.updatePagamentoExtraParceiro);

  const bancoOptions = useMemo(() => {
    const usados = [
      ...recebimentosParceiro.map((r) => r.banco),
      ...boletosMensais.map((b) => b.banco),
      ...recebimentos.map((r) => r.banco),
    ].filter((b): b is string => !!b);
    return [...new Set(usados)].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [recebimentosParceiro, boletosMensais, recebimentos]);

  const [busca, setBusca] = useState("");
  const [novoParceiroOpen, setNovoParceiroOpen] = useState(false);
  const [year, setYear] = useState(() => {
    const current = new Date().getFullYear().toString();
    return YEARS.includes(current) ? current : YEARS[0];
  });
  const [mes, setMes] = useState<string>(() => String(new Date().getMonth() + 1).padStart(2, "0"));
  const [valorDistribuir, setValorDistribuir] = useState<Record<string, string>>({});

  // Antes só entravam clientes de parceiro que já tinham uma mensalidade
  // cadastrada — um parceiro novo, sem valor definido ainda, simplesmente
  // não aparecia aqui e não tinha como cadastrar o valor manualmente. Agora
  // todo cliente marcado como parceiro aparece (com R$ 0,00 até alguém
  // preencher o campo Valor da linha).
  const clientesParceiro = useMemo(() => clients.filter((c) => c.dados.clienteParceiro), [clients]);

  const parceirosExistentes = useMemo(
    () => [...new Set(clients.map((c) => c.dados.nomeParceiro).filter((n): n is string => !!n?.trim()))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [clients]
  );

  const competencias = mes === "anual" ? MESES.map((m) => `${year}-${m.value}`) : [`${year}-${mes}`];

  /** Cliente só entra a partir do mês de início do contrato — contrato
   * começado em 09/2026 não aparece em competências anteriores. */
  const linhas: Linha[] = useMemo(() => {
    const entryMap = new Map(recebimentosParceiro.map((r) => [`${r.clienteId}__${r.competencia}`, r]));
    const list: Linha[] = [];
    for (const cliente of clientesParceiro) {
      const inicio = cliente.financeiro.inicioContrato?.slice(0, 7);
      for (const comp of competencias) {
        if (inicio && comp < inicio) continue;
        const entry = entryMap.get(`${cliente.id}__${comp}`);
        if (entry?.removido) continue;
        const valor = entry?.valor ?? cliente.financeiro.valorMensal;
        const valorPago = valorPagoResolvido(entry?.valorPago, entry?.status, valor);
        list.push({
          cliente,
          competencia: comp,
          valor,
          valorPago,
          status: statusRecebimentoParceiro(valorPago, valor),
          banco: entry?.banco ?? "",
          tipoPessoa: entry?.tipoPessoa ?? "",
          dataPagamento: entry?.dataPagamento ?? "",
        });
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientesParceiro, recebimentosParceiro, year, mes]);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return linhas;
    return linhas.filter(
      (l) =>
        (l.cliente.dados.razaoSocial).toLowerCase().includes(q) ||
        (l.cliente.dados.nomeParceiro ?? "").toLowerCase().includes(q)
    );
  }, [linhas, busca]);

  /** Valores extras que um parceiro cobra à parte (ex: um sistema usado só
   * por ele), fora do que vem do cadastro de cada cliente — recorrentes
   * (mesma lógica dos sistemas do escritório): uma linha por competência do
   * período, usando o valorMensal do extra e o status daquele mês quando já
   * existe. */
  const linhasExtras: LinhaExtra[] = useMemo(() => {
    const pagamentoMap = new Map(pagamentosExtrasParceiro.map((p) => [`${p.extraParceiroId}__${p.competencia}`, p]));
    const list: LinhaExtra[] = [];
    for (const extra of extrasParceiro) {
      for (const comp of competencias) {
        if (extra.inicioCompetencia && comp < extra.inicioCompetencia) continue;
        if (extra.fimCompetencia && comp > extra.fimCompetencia) continue;
        const pagamento = pagamentoMap.get(`${extra.id}__${comp}`);
        if (pagamento?.removido) continue;
        const valorPago = valorPagoResolvido(pagamento?.valorPago, pagamento?.status, extra.valorMensal);
        list.push({
          extra,
          competencia: comp,
          valorPago,
          status: statusRecebimentoParceiro(valorPago, extra.valorMensal),
          banco: pagamento?.banco ?? "",
          tipoPessoa: pagamento?.tipoPessoa ?? "",
          dataPagamento: pagamento?.dataPagamento ?? "",
        });
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extrasParceiro, pagamentosExtrasParceiro, year, mes]);

  const extrasFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return linhasExtras;
    return linhasExtras.filter((le) => le.extra.nomeParceiro.toLowerCase().includes(q));
  }, [linhasExtras, busca]);

  const grupos = useMemo(() => {
    const porParceiro = new Map<string, { linhas: Linha[]; extras: LinhaExtra[] }>();
    for (const l of filtradas) {
      const nome = l.cliente.dados.nomeParceiro?.trim() || "Sem parceiro definido";
      const grupo = porParceiro.get(nome) ?? { linhas: [], extras: [] };
      grupo.linhas.push(l);
      porParceiro.set(nome, grupo);
    }
    for (const le of extrasFiltradas) {
      const nome = le.extra.nomeParceiro.trim() || "Sem parceiro definido";
      const grupo = porParceiro.get(nome) ?? { linhas: [], extras: [] };
      grupo.extras.push(le);
      porParceiro.set(nome, grupo);
    }
    return [...porParceiro.entries()]
      .map(([parceiro, { linhas, extras }]) => {
        const recebido =
          linhas.reduce((sum, l) => sum + l.valorPago, 0) + extras.reduce((sum, le) => sum + le.valorPago, 0);
        const emAberto =
          linhas.reduce((sum, l) => sum + Math.max(l.valor - l.valorPago, 0), 0) +
          extras.reduce((sum, le) => sum + Math.max(le.extra.valorMensal - le.valorPago, 0), 0);
        return {
          parceiro,
          linhas: linhas.sort((a, b) => {
            const nomeCompare = (a.cliente.dados.razaoSocial).localeCompare(
              b.cliente.dados.razaoSocial,
              "pt-BR"
            );
            return nomeCompare !== 0 ? nomeCompare : a.competencia.localeCompare(b.competencia);
          }),
          extras: extras.sort((a, b) => {
            const descCompare = a.extra.descricao.localeCompare(b.extra.descricao, "pt-BR");
            return descCompare !== 0 ? descCompare : a.competencia.localeCompare(b.competencia);
          }),
          total: recebido + emAberto,
          recebido,
          emAberto,
        };
      })
      .sort((a, b) => a.parceiro.localeCompare(b.parceiro, "pt-BR"));
  }, [filtradas, extrasFiltradas]);

  const totalRecebido =
    filtradas.reduce((a, l) => a + l.valorPago, 0) + extrasFiltradas.reduce((a, le) => a + le.valorPago, 0);
  const totalEmAberto =
    filtradas.reduce((a, l) => a + Math.max(l.valor - l.valorPago, 0), 0) +
    extrasFiltradas.reduce((a, le) => a + Math.max(le.extra.valorMensal - le.valorPago, 0), 0);
  // MRR = tudo que os parceiros pagam no período (Recebido + Em aberto) —
  // reflete os valores de verdade (ajustados por competência + extras),
  // não só o valorMensal fixo cadastrado no cliente.
  const mrr = totalRecebido + totalEmAberto;

  /** Clique rápido no status: alterna entre "tudo pago" e "nada pago". Pra
   * um pagamento parcial (o parceiro adiantou só uma parte), usar o campo
   * "Pago" da linha em vez desse atalho. */
  function toggleStatus(l: Linha) {
    const quitado = l.status === "Pago";
    updateRecebimentoParceiro(l.cliente.id, l.competencia, {
      status: quitado ? "Em aberto" : "Pago",
      valorPago: quitado ? 0 : l.valor,
      dataPagamento: quitado ? undefined : dataPagamentoPadrao(l.competencia),
    });
  }

  function handleValorPagoChange(l: Linha, valorPago: number) {
    const pago = valorPago >= l.valor && l.valor > 0;
    const existente = recebimentosParceiro.find((r) => r.clienteId === l.cliente.id && r.competencia === l.competencia)?.dataPagamento;
    updateRecebimentoParceiro(l.cliente.id, l.competencia, {
      valorPago,
      status: pago ? "Pago" : "Em aberto",
      dataPagamento: pago ? (existente ?? dataPagamentoPadrao(l.competencia)) : undefined,
    });
  }

  /** Acha os outros clientes do mesmo parceiro, na mesma competência, que
   * ainda não têm banco/tipo definido — usado pra replicar automaticamente
   * o banco/tipo do primeiro lançamento pros demais, evitando marcar campo
   * por campo quando o dinheiro de todo mundo do mesmo parceiro cai sempre
   * no mesmo lugar. */
  function outrosDoGrupoSemValor(l: Linha, campo: "banco" | "tipoPessoa") {
    const nomeParceiro = l.cliente.dados.nomeParceiro?.trim() || "Sem parceiro definido";
    return linhas.filter(
      (outra) =>
        outra.cliente.id !== l.cliente.id &&
        outra.competencia === l.competencia &&
        (outra.cliente.dados.nomeParceiro?.trim() || "Sem parceiro definido") === nomeParceiro &&
        !outra[campo]
    );
  }

  function handleBancoChange(l: Linha, banco: string) {
    updateRecebimentoParceiro(l.cliente.id, l.competencia, { banco });
    if (!banco) return;
    for (const outra of outrosDoGrupoSemValor(l, "banco")) {
      updateRecebimentoParceiro(outra.cliente.id, outra.competencia, { banco });
    }
  }

  function handleTipoChange(l: Linha, tipo: TipoPessoaRecebimento | undefined) {
    updateRecebimentoParceiro(l.cliente.id, l.competencia, { tipoPessoa: tipo });
    if (!tipo) return;
    for (const outra of outrosDoGrupoSemValor(l, "tipoPessoa")) {
      updateRecebimentoParceiro(outra.cliente.id, outra.competencia, { tipoPessoa: tipo });
    }
  }

  function handleDeleteLinha(l: Linha) {
    const nome = l.cliente.dados.razaoSocial;
    if (confirm(`Excluir o lançamento de "${nome}" em ${inicioContratoLabel(l.competencia)}?`)) {
      updateRecebimentoParceiro(l.cliente.id, l.competencia, { removido: true });
    }
  }

  function handleAddExtra(parceiro: string) {
    return () => {
      const id = `extra-${Date.now()}`;
      addExtraParceiro({
        id,
        nomeParceiro: parceiro,
        descricao: "",
        valorMensal: 0,
        inicioCompetencia: mes === "anual" ? undefined : `${year}-${mes}`,
      });
    };
  }

  /** Marca/desmarca um extra de parceiro como lançamento único — ex: uma
   * indicação pontual que o parceiro trouxe, sem virar cobrança recorrente
   * nos próximos meses. Marcado = só aparece na competência atual do extra;
   * desmarcado = volta a se repetir pra sempre (comportamento padrão). */
  function toggleExtraUnico(le: LinhaExtra) {
    const jaUnico = !!le.extra.fimCompetencia;
    updateExtraParceiro(le.extra.id, {
      fimCompetencia: jaUnico ? undefined : (le.extra.inicioCompetencia ?? le.competencia),
    });
  }

  function toggleStatusExtra(le: LinhaExtra) {
    const quitado = le.status === "Pago";
    updatePagamentoExtraParceiro(le.extra.id, le.competencia, {
      status: quitado ? "Em aberto" : "Pago",
      valorPago: quitado ? 0 : le.extra.valorMensal,
      dataPagamento: quitado ? undefined : dataPagamentoPadrao(le.competencia),
    });
  }

  function handleValorPagoExtraChange(le: LinhaExtra, valorPago: number) {
    const pago = valorPago >= le.extra.valorMensal && le.extra.valorMensal > 0;
    const existente = pagamentosExtrasParceiro.find((p) => p.extraParceiroId === le.extra.id && p.competencia === le.competencia)?.dataPagamento;
    updatePagamentoExtraParceiro(le.extra.id, le.competencia, {
      valorPago,
      status: pago ? "Pago" : "Em aberto",
      dataPagamento: pago ? (existente ?? dataPagamentoPadrao(le.competencia)) : undefined,
    });
  }

  /** Parceiro paga tudo de uma vez, sem detalhar quanto é de cada empresa —
   * em vez de calcular e digitar o "Pago" empresa por empresa, distribui o
   * valor informado nessa ordem (mesma da tabela), preenchendo o que falta
   * de cada lançamento até o valor acabar. Nunca mexe em quem já está
   * quitado nem reduz um valor já lançado manualmente. */
  function handleDistribuirRecebido(parceiro: string) {
    const valor = Number(valorDistribuir[parceiro]) || 0;
    if (valor <= 0) return;
    const grupo = grupos.find((g) => g.parceiro === parceiro);
    if (!grupo) return;

    let restante = valor;
    for (const l of grupo.linhas) {
      if (restante <= 0) break;
      const falta = Math.max(l.valor - l.valorPago, 0);
      if (falta <= 0) continue;
      const alocado = Math.min(falta, restante);
      handleValorPagoChange(l, l.valorPago + alocado);
      restante -= alocado;
    }
    for (const le of grupo.extras) {
      if (restante <= 0) break;
      const falta = Math.max(le.extra.valorMensal - le.valorPago, 0);
      if (falta <= 0) continue;
      const alocado = Math.min(falta, restante);
      handleValorPagoExtraChange(le, le.valorPago + alocado);
      restante -= alocado;
    }

    setValorDistribuir((v) => ({ ...v, [parceiro]: "" }));
    if (restante > 0) {
      alert(`Todos os lançamentos de "${parceiro}" já estavam quitados — sobrou ${formatCurrency(restante)} que não foi possível distribuir.`);
    }
  }

  function handleDeleteExtraLinha(le: LinhaExtra) {
    if (confirm(`Excluir o lançamento de "${le.extra.descricao || "valor extra"}" em ${inicioContratoLabel(le.competencia)}?`)) {
      updatePagamentoExtraParceiro(le.extra.id, le.competencia, { removido: true });
    }
  }

  /** Preenche a data de pagamento de quem já está marcado "Pago" mas ficou
   * sem data (marcado antes dessa coluna existir) — usa dataPagamentoPadrao
   * (hoje pra competência atual/futura, último dia do mês como aproximação
   * só pra competência já passada) como melhor aproximação disponível, já
   * que não tem como saber o dia exato. Sem isso, esses recebimentos nunca
   * entram no "Recebido (caixa)" do Financeiro, só na competência. */
  async function aplicarDatasPagamentoRetroativas() {
    const semDataRecebimentos = recebimentosParceiro.filter((r) => r.status === "Pago" && !r.dataPagamento && !r.removido);
    const semDataExtras = pagamentosExtrasParceiro.filter((p) => p.status === "Pago" && !p.dataPagamento && !p.removido);
    const total = semDataRecebimentos.length + semDataExtras.length;
    if (total === 0) {
      alert("Nenhum recebimento de parceiro pago sem data — tudo certo.");
      return;
    }
    if (
      !confirm(
        `Encontrei ${total} recebimento(s) de parceiro já marcados como "Pago" sem data de pagamento. Preencher com hoje (competência atual) ou o último dia da própria competência (aproximação pra competência passada), já que não dá pra saber o dia exato? Isso faz esses valores passarem a contar no "Recebido (caixa)" do Financeiro.`
      )
    )
      return;

    const atualizacoes = [
      ...semDataRecebimentos.map((r) => () => updateRecebimentoParceiro(r.clienteId, r.competencia, { dataPagamento: dataPagamentoPadrao(r.competencia) })),
      ...semDataExtras.map((p) => () => updatePagamentoExtraParceiro(p.extraParceiroId, p.competencia, { dataPagamento: dataPagamentoPadrao(p.competencia) })),
    ];
    // Mesmo cuidado de sempre: disparar tudo de uma vez passa do limite de
    // requisições simultâneas do navegador quando são muitos — aplica em
    // lotes pequenos, com uma pausa entre eles.
    const TAMANHO_LOTE = 15;
    for (let i = 0; i < atualizacoes.length; i += TAMANHO_LOTE) {
      for (const aplicar of atualizacoes.slice(i, i + TAMANHO_LOTE)) aplicar();
      if (i + TAMANHO_LOTE < atualizacoes.length) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    alert(`Pronto — ${total} data(s) de pagamento preenchida(s).`);
  }

  return (
    <div>
      <PageHeader
        title="Parceiros"
        description="Recebimentos via PIX das empresas de parceiros que a Eleven atende — não entram na emissão de boletos."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={aplicarDatasPagamentoRetroativas}>
              <Wand2 className="size-3.5" /> Preencher datas de pagamento antigas
            </Button>
            <Button onClick={() => setNovoParceiroOpen(true)}><Plus className="size-3.5" /> Novo parceiro</Button>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <MetricCard label="MRR" value={formatCurrency(mrr)} icon={Repeat} tone="wine" />
        <MetricCard label="Recebido" value={formatCurrency(totalRecebido)} icon={CircleDollarSign} tone="success" />
        <MetricCard label="Em aberto" value={formatCurrency(totalEmAberto)} icon={Wallet} tone="warning" />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-sand-400" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar por empresa ou parceiro" className="pl-8" />
        </div>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
          <SelectContent>
            {YEARS.map((y) => (<SelectItem key={y} value={y}>{y}</SelectItem>))}
          </SelectContent>
        </Select>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        <PeriodChip label="Anual" active={mes === "anual"} onClick={() => setMes("anual")} />
        {MESES.map((m) => (
          <PeriodChip key={m.value} label={m.label} active={mes === m.value} onClick={() => setMes(m.value)} />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Recebimentos de parceiros — {mes === "anual" ? year : `${MESES.find((m) => m.value === mes)?.label}/${year}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa do parceiro</TableHead>
                {mes === "anual" && <TableHead className="w-24">Competência</TableHead>}
                <TableHead className="w-28">Valor</TableHead>
                <TableHead className="w-28">Pago</TableHead>
                <TableHead className="w-28">Falta</TableHead>
                <TableHead className="w-36">Início do contrato</TableHead>
                <TableHead className="w-36">Banco</TableHead>
                <TableHead className="w-24">Tipo</TableHead>
                <TableHead className="w-32">Pagamento</TableHead>
              </TableRow>
            </TableHeader>
            {grupos.map((g) => (
              <TableBody key={g.parceiro}>
                <TableRow className="bg-wine-50/60 hover:bg-wine-50/60">
                  <TableCell colSpan={mes === "anual" ? 9 : 8} className="py-1.5 text-[11px] font-semibold uppercase tracking-wide text-wine-700">
                    {g.parceiro}
                  </TableCell>
                </TableRow>
                {g.linhas.map((l) => (
                  <TableRow key={`${l.cliente.id}-${l.competencia}`}>
                    <TableCell className="font-medium">
                      <Link href={`/clientes/${l.cliente.id}`} className="hover:text-wine-700 hover:underline">
                        {l.cliente.dados.razaoSocial}
                      </Link>
                    </TableCell>
                    {mes === "anual" && (
                      <TableCell className="text-sand-500">{inicioContratoLabel(l.competencia)}</TableCell>
                    )}
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={l.valor}
                        onChange={(e) => updateRecebimentoParceiro(l.cliente.id, l.competencia, { valor: Number(e.target.value) || 0 })}
                        className="h-8 w-24 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={l.valorPago}
                        onChange={(e) => handleValorPagoChange(l, Number(e.target.value) || 0)}
                        className="h-8 w-24 text-xs"
                      />
                    </TableCell>
                    <TableCell className={cn("font-medium", l.valor - l.valorPago > 0 ? "text-status-warning" : "text-status-success")}>
                      {formatCurrency(Math.max(l.valor - l.valorPago, 0))}
                    </TableCell>
                    <TableCell className="text-sand-500">{inicioContratoLabel(l.cliente.financeiro.inicioContrato)}</TableCell>
                    <TableCell>
                      <Input
                        value={l.banco}
                        onChange={(e) => handleBancoChange(l, e.target.value)}
                        placeholder="Em qual banco"
                        list="parceiros-bancos"
                        className="h-8 w-32 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Select
                        value={l.tipoPessoa || "—"}
                        onValueChange={(v) => handleTipoChange(l, v === "—" ? undefined : (v as TipoPessoaRecebimento))}
                      >
                        <SelectTrigger className="h-8 w-20 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="—">—</SelectItem>
                          <SelectItem value="PF">PF</SelectItem>
                          <SelectItem value="PJ">PJ</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => toggleStatus(l)} title="Alternar status de pagamento">
                            <StatusBadge status={l.status} className="cursor-pointer" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLinha(l)}
                            title="Excluir lançamento"
                            className="rounded-md p-1 text-sand-400 transition-colors hover:bg-status-danger/10 hover:text-status-danger"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                        {l.status === "Pago" && (
                          <Input
                            type="date"
                            value={l.dataPagamento}
                            onChange={(e) => updateRecebimentoParceiro(l.cliente.id, l.competencia, { dataPagamento: e.target.value })}
                            className="h-7 w-32 text-[11px]"
                            title="Data em que esse pagamento caiu de verdade"
                          />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {g.extras.map((le) => (
                  <TableRow key={`${le.extra.id}-${le.competencia}`} className="bg-sand-50/50">
                    <TableCell>
                      <Input
                        value={le.extra.descricao}
                        onChange={(e) => updateExtraParceiro(le.extra.id, { descricao: e.target.value })}
                        placeholder="Descrição (ex: Sistema)"
                        className="h-8 w-40 text-xs italic"
                      />
                    </TableCell>
                    {mes === "anual" && (
                      <TableCell className="text-sand-500">{inicioContratoLabel(le.competencia)}</TableCell>
                    )}
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={le.extra.valorMensal}
                        onChange={(e) => updateExtraParceiro(le.extra.id, { valorMensal: Number(e.target.value) || 0 })}
                        className="h-8 w-24 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={le.valorPago}
                        onChange={(e) => handleValorPagoExtraChange(le, Number(e.target.value) || 0)}
                        className="h-8 w-24 text-xs"
                      />
                    </TableCell>
                    <TableCell className={cn("font-medium", le.extra.valorMensal - le.valorPago > 0 ? "text-status-warning" : "text-status-success")}>
                      {formatCurrency(Math.max(le.extra.valorMensal - le.valorPago, 0))}
                    </TableCell>
                    <TableCell>
                      <label
                        className="flex items-center gap-1 text-[11px] text-sand-500"
                        title="Marcado: esse extra só vale nesse mês e não se repete nos próximos. Desmarcado: recorrente todo mês, igual hoje."
                      >
                        <input
                          type="checkbox"
                          checked={!!le.extra.fimCompetencia}
                          onChange={() => toggleExtraUnico(le)}
                          className="size-3.5"
                        />
                        Único
                      </label>
                    </TableCell>
                    <TableCell>
                      <Input
                        value={le.banco ?? ""}
                        onChange={(e) => updatePagamentoExtraParceiro(le.extra.id, le.competencia, { banco: e.target.value })}
                        placeholder="Em qual banco"
                        list="parceiros-bancos"
                        className="h-8 w-32 text-xs"
                      />
                    </TableCell>
                    <TableCell>
                      <Select
                        value={le.tipoPessoa || "—"}
                        onValueChange={(v) => updatePagamentoExtraParceiro(le.extra.id, le.competencia, { tipoPessoa: v === "—" ? undefined : (v as TipoPessoaRecebimento) })}
                      >
                        <SelectTrigger className="h-8 w-20 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="—">—</SelectItem>
                          <SelectItem value="PF">PF</SelectItem>
                          <SelectItem value="PJ">PJ</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleStatusExtra(le)}
                            title="Alternar status de pagamento"
                          >
                            <StatusBadge status={le.status} className="cursor-pointer" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExtraLinha(le)}
                            title="Excluir lançamento"
                            className="rounded-md p-1 text-sand-400 transition-colors hover:bg-status-danger/10 hover:text-status-danger"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                        {le.status === "Pago" && (
                          <Input
                            type="date"
                            value={le.dataPagamento}
                            onChange={(e) => updatePagamentoExtraParceiro(le.extra.id, le.competencia, { dataPagamento: e.target.value })}
                            className="h-7 w-32 text-[11px]"
                            title="Data em que esse pagamento caiu de verdade"
                          />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={mes === "anual" ? 9 : 8} className="py-1">
                    <button
                      type="button"
                      onClick={handleAddExtra(g.parceiro)}
                      disabled={mes === "anual"}
                      title={mes === "anual" ? "Selecione um mês específico pra adicionar um valor extra" : "Adicionar valor extra"}
                      className="flex items-center gap-1 text-[11px] font-medium text-wine-700 hover:text-wine-800 disabled:cursor-not-allowed disabled:text-sand-300 disabled:hover:text-sand-300"
                    >
                      <Plus className="size-3" /> Adicionar valor extra
                    </button>
                  </TableCell>
                </TableRow>
                <TableRow className="bg-cream-100 hover:bg-cream-100">
                  <TableCell className="font-semibold text-wine-700">Total a receber</TableCell>
                  {mes === "anual" && <TableCell />}
                  <TableCell className="font-semibold text-wine-700">{formatCurrency(g.total)}</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                </TableRow>
                <TableRow className="bg-cream-50 hover:bg-cream-50">
                  <TableCell className="text-status-success">Recebido</TableCell>
                  {mes === "anual" && <TableCell />}
                  <TableCell className="text-status-success">{formatCurrency(g.recebido)}</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                </TableRow>
                <TableRow className="bg-cream-50 hover:bg-cream-50">
                  <TableCell className="text-status-warning">Resta receber</TableCell>
                  {mes === "anual" && <TableCell />}
                  <TableCell className="text-status-warning">{formatCurrency(g.emAberto)}</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                  <TableCell />
                </TableRow>
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={mes === "anual" ? 9 : 8} className="py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-sand-500">Parceiro pagou tudo de uma vez:</span>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={valorDistribuir[g.parceiro] ?? ""}
                        onChange={(e) => setValorDistribuir((v) => ({ ...v, [g.parceiro]: e.target.value }))}
                        placeholder="R$ 0,00"
                        className="h-8 w-32 text-xs"
                      />
                      <Button type="button" size="sm" variant="outline" onClick={() => handleDistribuirRecebido(g.parceiro)}>
                        <SplitSquareHorizontal className="size-3.5" /> Distribuir entre as empresas
                      </Button>
                      <span className="text-[11px] text-sand-400">preenche o &quot;Pago&quot; de cada empresa em ordem, até acabar o valor</span>
                    </div>
                  </TableCell>
                </TableRow>
              </TableBody>
            ))}
            {grupos.length === 0 && (
              <TableBody>
                <TableRow><TableCell colSpan={mes === "anual" ? 9 : 8} className="py-10 text-center text-sand-400">Nenhum cliente de parceiro com assessoria mensal encontrado.</TableCell></TableRow>
              </TableBody>
            )}
          </Table>
          <datalist id="parceiros-bancos">
            {bancoOptions.map((b) => (<option key={b} value={b} />))}
          </datalist>
        </CardContent>
      </Card>

      <NovoParceiroDialog open={novoParceiroOpen} onOpenChange={setNovoParceiroOpen} parceirosExistentes={parceirosExistentes} />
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

"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  LogOut,
  FileText,
  Receipt,
  ShieldCheck,
  ClipboardList,
  BadgeCheck,
  AlertTriangle,
  Eye,
  FileBadge,
  Home,
  FolderOpen,
  Wallet,
  MessageCircle,
  LayoutDashboard,
  Archive,
  PlayCircle,
  Phone,
  Mail,
  ChevronRight,
  Send,
  Inbox,
  X,
  Search,
  PiggyBank,
  Plus,
  Pencil,
  Trash2,
  Calculator,
  Barcode,
  Copy,
  QrCode,
  Share,
} from "lucide-react";
import { EleveLogo } from "@/components/brand/logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { useAuthStore } from "@/lib/store/auth-store";
import { useAppStore } from "@/lib/store/app-store";
import { useSupabaseDocumentosSync } from "@/lib/supabase/use-documentos-sync";
import { useSupabasePendenciasSync } from "@/lib/supabase/use-pendencias-sync";
import { useSupabaseChecklistMensalSync } from "@/lib/supabase/use-checklist-mensal-sync";
import { useSupabaseFinanceiroSync } from "@/lib/supabase/use-financeiro-sync";
import { PendenciasCard } from "@/components/portal/pendencias-card";
import { ChecklistMensalCard } from "@/components/portal/checklist-mensal-card";
import { FaturamentoDashboardCard } from "@/components/portal/faturamento-dashboard-card";
import { GuiasFiscaisCard } from "@/components/portal/guias-fiscais-card";
import { teamName } from "@/lib/team-lookup";
import { resolveBoletoLedger } from "@/lib/boleto";
import type { DocumentoCategoria, LancamentoFinanceiroCliente, TipoLancamentoFinanceiroCliente } from "@/lib/types";
import { CATEGORIAS_LANCAMENTO_CLIENTE_SUGERIDAS } from "@/lib/types";
import { statusGuiaFiscal } from "@/lib/guia-fiscal-status";
import { recalcularGuiaFiscal, type RecalculoGuia } from "@/lib/guia-fiscal-recalculo";
import { recalcularGuiaDctfWebOficial, recalcularDasSimplesNacionalOficial } from "@/lib/recalcular-guia-oficial";
import { onlyDigits } from "@/lib/cnpj";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

const JANELA_ALERTA_DIAS = 30;

type PortalTab = "inicio" | "documentos" | "notas" | "financeiro" | "fale";

const TABS: { value: PortalTab; label: string; icon: typeof Home }[] = [
  { value: "inicio", label: "Início", icon: Home },
  { value: "documentos", label: "Documentos", icon: FolderOpen },
  { value: "notas", label: "Notas", icon: FileBadge },
  { value: "financeiro", label: "Financeiro", icon: Wallet },
  { value: "fale", label: "Fale conosco", icon: MessageCircle },
];

function diasAte(dataIso: string): number {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${dataIso}T00:00:00`).getTime() - hoje.getTime()) / 86_400_000);
}

const MESES_LABEL = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function competenciaLabel(competencia: string): string {
  const [ano, mes] = competencia.split("-");
  return `${MESES_LABEL[Number(mes) - 1] ?? mes} ${ano}`;
}

const NOME_TIPO_GUIA: Record<string, string> = {
  DAS: "DAS - Documento de Arrecadação do Simples Nacional",
  GPS: "GPS - Guia da Previdência Social",
  DARF: "DARF - Documento de Arrecadação de Receitas Federais",
};

/** Agrupa uma lista pela competência/data (os 7 primeiros chars "YYYY-MM"
 * de qualquer campo de data), do mês mais recente pro mais antigo — usado
 * nas telas de detalhe (Recebidos / A enviar / A pagar) do Início. */
function agruparPorMes<T>(itens: T[], chave: (item: T) => string): [string, T[]][] {
  const grupos = new Map<string, T[]>();
  for (const item of itens) {
    const comp = chave(item).slice(0, 7);
    grupos.set(comp, [...(grupos.get(comp) ?? []), item]);
  }
  return [...grupos.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([comp, lista]) => [competenciaLabel(comp), lista]);
}

const statusGuia = statusGuiaFiscal;

/** O link wa.me exige o número completo com código do país — sem isso o
 * WhatsApp tenta abrir como se fosse um nome de usuário (@85994276469) em
 * vez de um número de telefone, e dá erro. O campo cadastrado em Dados do
 * Escritório só guarda o número local, então adiciona o 55 do Brasil quando
 * ele ainda não está lá. */
function whatsappLink(numero: string): string {
  const digitos = numero.replace(/\D/g, "");
  const comCodigoPais = digitos.startsWith("55") ? digitos : `55${digitos}`;
  return `https://wa.me/${comCodigoPais}`;
}

export default function ClientPortalPage() {
  const router = useRouter();
  const { isAuthenticated, kind, userId, logout, hasHydrated } = useAuthStore();
  const clients = useAppStore((s) => s.clients);
  const obligations = useAppStore((s) => s.obligations);
  const documentos = useAppStore((s) => s.documentos);
  const certificados = useAppStore((s) => s.certificados);
  const pendencias = useAppStore((s) => s.pendencias);
  const boletosMensais = useAppStore((s) => s.boletosMensais);
  const notasFiscaisMensais = useAppStore((s) => s.notasFiscaisMensais);
  const licencas = useAppStore((s) => s.licencas);
  const faturamentoMensal = useAppStore((s) => s.faturamentoMensal);
  const guiasFiscais = useAppStore((s) => s.guiasFiscais);
  const updateGuiaFiscal = useAppStore((s) => s.updateGuiaFiscal);
  const dadosEscritorio = useAppStore((s) => s.dadosEscritorio);
  const contasFinanceirasCliente = useAppStore((s) => s.contasFinanceirasCliente);
  const lancamentosFinanceirosCliente = useAppStore((s) => s.lancamentosFinanceirosCliente);
  const addContaFinanceiraCliente = useAppStore((s) => s.addContaFinanceiraCliente);
  const deleteContaFinanceiraCliente = useAppStore((s) => s.deleteContaFinanceiraCliente);
  const addLancamentoFinanceiroCliente = useAppStore((s) => s.addLancamentoFinanceiroCliente);
  const updateLancamentoFinanceiroCliente = useAppStore((s) => s.updateLancamentoFinanceiroCliente);
  const deleteLancamentoFinanceiroCliente = useAppStore((s) => s.deleteLancamentoFinanceiroCliente);
  const [filtroCategoria, setFiltroCategoria] = useState<DocumentoCategoria | "Todos">("Todos");
  const [activeTab, setActiveTab] = useState<PortalTab>("inicio");
  const [comeceAqui, setComeceAqui] = useState(false);
  const [sheetAberto, setSheetAberto] = useState<"recebidos" | "enviar" | "pagar" | null>(null);
  const [buscaRecebidos, setBuscaRecebidos] = useState("");
  const [buscaEnviar, setBuscaEnviar] = useState("");
  const [filtroEnviar, setFiltroEnviar] = useState<"Todos" | "Pendentes" | "Concluídos">("Todos");
  const [buscaPagar, setBuscaPagar] = useState("");
  const [filtroPagar, setFiltroPagar] = useState<"Todos" | "Em aberto" | "Vencidos" | "Pagos">("Todos");
  const [detalheGuiaId, setDetalheGuiaId] = useState<string | null>(null);
  const [recalculoDetalhe, setRecalculoDetalhe] = useState<RecalculoGuia | null>(null);
  const [recalculandoOficial, setRecalculandoOficial] = useState(false);
  const [erroRecalculoOficial, setErroRecalculoOficial] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<"barras" | "pix" | null>(null);

  async function copiar(tipo: "barras" | "pix", codigo: string) {
    await navigator.clipboard.writeText(codigo);
    setCopiado(tipo);
    setTimeout(() => setCopiado((atual) => (atual === tipo ? null : atual)), 2000);
  }

  /** "Compartilhar guia" — usa o compartilhamento nativo do celular quando
   * disponível (mesma ideia do NIBO). O PDF recalculado não é um link real
   * (é um data URI, pra não precisar subir pro Drive), então tenta
   * compartilhar como arquivo primeiro; só usa a URL se for um link de
   * verdade (guia original, vinda do Drive). Sem suporte, abre o documento. */
  async function compartilharGuia(url: string) {
    try {
      if (navigator.share) {
        const resposta = await fetch(url);
        const blob = await resposta.blob();
        const arquivo = new File([blob], "guia-fiscal.pdf", { type: "application/pdf" });
        if (navigator.canShare?.({ files: [arquivo] })) {
          await navigator.share({ title: "Guia fiscal", files: [arquivo] });
          return;
        }
        if (url.startsWith("http")) {
          await navigator.share({ title: "Guia fiscal", url });
          return;
        }
      }
    } catch {
      // cancelado pelo usuário ou sem suporte — cai no fallback abaixo
    }
    window.open(url, "_blank");
  }
  const [gestaoAberta, setGestaoAberta] = useState(false);
  const [contaFiltro, setContaFiltro] = useState<string>("todas");
  const [novaContaAberta, setNovaContaAberta] = useState(false);
  const [novaContaNome, setNovaContaNome] = useState("");
  const [formLancamentoAberto, setFormLancamentoAberto] = useState(false);
  const [editandoLancamentoId, setEditandoLancamentoId] = useState<string | null>(null);
  const [formTipo, setFormTipo] = useState<TipoLancamentoFinanceiroCliente>("Entrada");
  const [formData, setFormData] = useState("");
  const [formDescricao, setFormDescricao] = useState("");
  const [formCategoria, setFormCategoria] = useState("");
  const [formValor, setFormValor] = useState("");
  const [formContaId, setFormContaId] = useState("");

  useEffect(() => {
    if (hasHydrated && (!isAuthenticated || kind !== "cliente")) router.replace("/login");
  }, [isAuthenticated, kind, hasHydrated, router]);

  useSupabaseDocumentosSync(hasHydrated && isAuthenticated && kind === "cliente");
  useSupabasePendenciasSync(hasHydrated && isAuthenticated && kind === "cliente");
  useSupabaseChecklistMensalSync(hasHydrated && isAuthenticated && kind === "cliente");
  useSupabaseFinanceiroSync(hasHydrated && isAuthenticated && kind === "cliente");

  const client = useMemo(() => clients.find((c) => c.id === userId), [clients, userId]);

  if (!hasHydrated || !client) return null;

  const myObligations = obligations.filter((o) => o.clienteId === client.id);
  const myDocs = documentos.filter((d) => d.clienteId === client.id);
  const myCerts = certificados.filter((c) => c.clienteId === client.id);
  const myPendencias = pendencias.filter((p) => p.clienteId === client.id);
  const myPendenciasAbertas = myPendencias.filter((p) => p.status === "Pendente");
  const myBoletos = boletosMensais.filter((b) => b.clienteId === client.id && b.status === "Emitido" && !b.removido);
  const myNotasFiscais = notasFiscaisMensais
    .filter((n) => n.clienteId === client.id && !n.removido)
    .sort((a, b) => b.competencia.localeCompare(a.competencia));
  const myLicencas = licencas.filter((l) => l.clienteId === client.id);
  const myFaturamento = faturamentoMensal.filter((f) => f.clienteId === client.id);
  const myGuiasFiscais = guiasFiscais.filter((g) => g.clienteId === client.id);
  const myContas = contasFinanceirasCliente.filter((c) => c.clienteId === client.id);
  const myLancamentos = lancamentosFinanceirosCliente.filter((l) => l.clienteId === client.id);
  const clienteNome = client.dados.razaoSocial;
  const clienteId = client.id;
  const clienteCnpj = onlyDigits(client.dados.cnpj);

  // Honorários lançados manualmente + boletos emitidos em Boletos — assim que
  // qualquer um deles é marcado como pago, aparece aqui automaticamente,
  // igual ao Financeiro interno e ao Cliente 360.
  const honorarios = [
    ...client.historicoFinanceiro.map((h) => ({
      key: `manual-${h.id}`,
      competencia: h.competencia,
      valor: h.valor,
      vencimento: h.vencimento,
      status: h.status,
    })),
    ...myBoletos.map((b) => {
      const { valor, vencimento, status } = resolveBoletoLedger(b, client);
      return { key: `boleto-${b.id}`, competencia: b.competencia, valor, vencimento, status };
    }),
  ].sort((a, b) => b.competencia.localeCompare(a.competencia));

  const alertas = [
    ...myLicencas
      .map((l) => {
        const dias = diasAte(l.dataVencimento);
        if (dias > JANELA_ALERTA_DIAS) return null;
        return {
          id: `lic-${l.id}`,
          titulo: dias < 0 ? "Licença vencida" : dias === 0 ? "Licença vence hoje" : `Licença vencendo em ${dias} dia${dias === 1 ? "" : "s"}`,
          descricao: l.nome,
          grave: dias < 0,
        };
      })
      .filter((a): a is NonNullable<typeof a> => a !== null),
    ...myCerts
      .map((c) => {
        const dias = diasAte(c.dataVencimento);
        if (dias > JANELA_ALERTA_DIAS) return null;
        return {
          id: `cert-${c.id}`,
          titulo:
            dias < 0 ? "Certificado vencido" : dias === 0 ? "Certificado vence hoje" : `Certificado vencendo em ${dias} dia${dias === 1 ? "" : "s"}`,
          descricao: c.tipo,
          grave: dias < 0,
        };
      })
      .filter((a): a is NonNullable<typeof a> => a !== null),
    ...myObligations
      .filter((o) => o.status === "Em atraso")
      .map((o) => ({ id: `obl-${o.id}`, titulo: "Obrigação em atraso", descricao: `${o.tipo} — competência ${o.competencia}`, grave: true })),
  ].sort((a, b) => (b.grave ? 1 : 0) - (a.grave ? 1 : 0));

  const categoriasComDocs = [...new Set(myDocs.map((d) => d.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const docsFiltrados = filtroCategoria === "Todos" ? myDocs : myDocs.filter((d) => d.categoria === filtroCategoria);

  const temContato = !!(dadosEscritorio.whatsapp || dadosEscritorio.telefone || dadosEscritorio.email);

  // "Pagamentos em aberto" (hero do Início) — soma das guias fiscais (DAS/
  // DARF/GPS) ainda não pagas, repartida por prazo de vencimento.
  const hojeIso = new Date().toISOString().slice(0, 10);
  const guiasAbertas = myGuiasFiscais.filter((g) => !g.paga);
  const totalEmAberto = guiasAbertas.reduce((s, g) => s + g.valorOriginal, 0);
  const totalVencido = guiasAbertas.filter((g) => g.vencimento < hojeIso).reduce((s, g) => s + g.valorOriginal, 0);
  const totalHoje = guiasAbertas.filter((g) => g.vencimento === hojeIso).reduce((s, g) => s + g.valorOriginal, 0);
  const totalProximos7 = guiasAbertas
    .filter((g) => g.vencimento > hojeIso && diasAte(g.vencimento) <= 7)
    .reduce((s, g) => s + g.valorOriginal, 0);

  // "Recebidos" no Início é só documentos de verdade (demonstrativos, folha,
  // certificados etc.) — guias (DARF/GPS/DAS) já aparecem em "A pagar",
  // não precisam duplicar aqui.
  const myDocsRecebidos = myDocs.filter((d) => d.categoria !== "Guias");
  const recebidosFiltrados = myDocsRecebidos.filter((d) => d.nome.toLowerCase().includes(buscaRecebidos.trim().toLowerCase()));
  const recebidosAgrupados = agruparPorMes(recebidosFiltrados, (d) => d.dataArquivo);

  const enviarFiltrados = myPendencias
    .filter((p) => filtroEnviar === "Todos" || (filtroEnviar === "Pendentes" ? p.status === "Pendente" : p.status === "Concluída"))
    .filter((p) => p.titulo.toLowerCase().includes(buscaEnviar.trim().toLowerCase()));
  const enviarAgrupados = agruparPorMes(enviarFiltrados, (p) => p.prazo ?? p.criadoEm);

  const pagarFiltradas = myGuiasFiscais
    .filter((g) => {
      if (filtroPagar === "Todos") return true;
      const st = statusGuia(g, hojeIso);
      if (filtroPagar === "Em aberto") return st === "Em aberto";
      if (filtroPagar === "Vencidos") return st === "Vencido";
      return st === "Pago";
    })
    .filter((g) => g.tipo.toLowerCase().includes(buscaPagar.trim().toLowerCase()));
  const pagarAgrupadas = agruparPorMes(pagarFiltradas, (g) => g.competencia);

  // "Minha gestão financeira" — contas/carteiras e lançamentos que o PRÓPRIO
  // cliente cadastra pra organizar a empresa dele; não tem relação com o
  // financeiro da Eleven (honorários/guias/boletos).
  function saldoConta(contaId: string): number {
    const conta = myContas.find((c) => c.id === contaId);
    if (!conta) return 0;
    const soma = myLancamentos
      .filter((l) => l.contaId === contaId)
      .reduce((s, l) => s + (l.tipo === "Entrada" ? l.valor : -l.valor), 0);
    return conta.saldoInicial + soma;
  }
  const saldoTotalGestao = myContas.reduce((s, c) => s + saldoConta(c.id), 0);
  const lancamentosFiltradosGestao = myLancamentos
    .filter((l) => contaFiltro === "todas" || l.contaId === contaFiltro)
    .sort((a, b) => b.data.localeCompare(a.data));
  const lancamentosAgrupadosGestao = agruparPorMes(lancamentosFiltradosGestao, (l) => l.data);
  const categoriasSugeridas = [...new Set([...CATEGORIAS_LANCAMENTO_CLIENTE_SUGERIDAS, ...myLancamentos.map((l) => l.categoria)])];

  function abrirNovoLancamento() {
    setEditandoLancamentoId(null);
    setFormTipo("Entrada");
    setFormData(hojeIso);
    setFormDescricao("");
    setFormCategoria("");
    setFormValor("");
    setFormContaId(contaFiltro !== "todas" ? contaFiltro : (myContas[0]?.id ?? ""));
    setFormLancamentoAberto(true);
  }

  function abrirEdicaoLancamento(l: LancamentoFinanceiroCliente) {
    setEditandoLancamentoId(l.id);
    setFormTipo(l.tipo);
    setFormData(l.data);
    setFormDescricao(l.descricao);
    setFormCategoria(l.categoria);
    setFormValor(String(l.valor));
    setFormContaId(l.contaId);
    setFormLancamentoAberto(true);
  }

  function salvarLancamento() {
    const valorNum = Number(formValor.replace(/\./g, "").replace(",", "."));
    if (!formDescricao.trim() || !formContaId || !formData || !(valorNum > 0)) return;
    if (editandoLancamentoId) {
      updateLancamentoFinanceiroCliente(editandoLancamentoId, {
        tipo: formTipo,
        data: formData,
        descricao: formDescricao.trim(),
        categoria: formCategoria.trim() || "Outros",
        valor: valorNum,
        contaId: formContaId,
      });
    } else {
      addLancamentoFinanceiroCliente({
        id: `lanc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        clienteId,
        contaId: formContaId,
        data: formData,
        descricao: formDescricao.trim(),
        categoria: formCategoria.trim() || "Outros",
        tipo: formTipo,
        valor: valorNum,
        criadoEm: new Date().toISOString(),
      });
    }
    setFormLancamentoAberto(false);
  }

  function criarConta() {
    if (!novaContaNome.trim()) return;
    const id = `conta-${Date.now()}`;
    addContaFinanceiraCliente({ id, clienteId, nome: novaContaNome.trim(), saldoInicial: 0, criadoEm: new Date().toISOString() });
    setNovaContaNome("");
    setNovaContaAberta(false);
    setContaFiltro(id);
  }

  function excluirConta(id: string) {
    if (!confirm("Excluir esta conta e todos os lançamentos dela? Essa ação não pode ser desfeita.")) return;
    deleteContaFinanceiraCliente(id);
    if (contaFiltro === id) setContaFiltro("todas");
  }

  /** Recálculo OFICIAL (via Integra Contador/SERPRO) — gera um DARF/DAS novo
   * e válido junto à Receita Federal, diferente da estimativa local. O
   * próprio cliente pode disparar (igual ao app do NIBO); atualiza a mesma
   * guia que a equipe vê em Fiscal > Guias fiscais. */
  async function recalcularOficialmente(guia: typeof myGuiasFiscais[number]) {
    setRecalculandoOficial(true);
    setErroRecalculoOficial(null);
    try {
      const [ano, mes] = guia.competencia.split("-");
      if (guia.tipo === "DAS") {
        const resultados = await recalcularDasSimplesNacionalOficial({
          cnpjContribuinte: clienteCnpj,
          periodoApuracao: `${ano}${mes}`,
        });
        const primeiro = resultados[0];
        if (primeiro) {
          updateGuiaFiscal(guia.id, {
            vencimento: primeiro.vencimento ?? guia.vencimento,
            valorOriginal: primeiro.valor ?? guia.valorOriginal,
            numeroDocumento: primeiro.numeroDocumento ?? guia.numeroDocumento,
            codigoBarras: primeiro.codigoBarras ?? guia.codigoBarras,
            pixCopiaECola: primeiro.pixCopiaECola ?? guia.pixCopiaECola,
            arquivoUrl: primeiro.arquivoUrl,
            paga: false,
            dataPagamento: undefined,
          });
        }
      } else {
        const resultado = await recalcularGuiaDctfWebOficial({
          cnpjContribuinte: clienteCnpj,
          categoria: "GERAL_MENSAL",
          anoPA: ano,
          mesPA: mes,
        });
        updateGuiaFiscal(guia.id, {
          vencimento: resultado.vencimento ?? guia.vencimento,
          valorOriginal: resultado.valor ?? guia.valorOriginal,
          numeroDocumento: resultado.numeroDocumento ?? guia.numeroDocumento,
          codigoBarras: resultado.codigoBarras ?? guia.codigoBarras,
          pixCopiaECola: resultado.pixCopiaECola ?? guia.pixCopiaECola,
          arquivoUrl: resultado.arquivoUrl,
          paga: false,
          dataPagamento: undefined,
        });
      }
    } catch (err) {
      setErroRecalculoOficial(err instanceof Error ? err.message : "Não foi possível recalcular o documento agora.");
    } finally {
      setRecalculandoOficial(false);
    }
  }

  return (
    <div className="min-h-screen bg-sand-50 pb-24">
      <header className="border-b border-sand-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <EleveLogo markClassName="h-7 w-7" showTagline />
          <Button variant="ghost" size="sm" onClick={() => { logout(); router.push("/login"); }}>
            <LogOut className="size-3.5" /> Sair
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-5 py-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-wine-600">Portal do cliente</p>
          <h1 className="font-display text-2xl font-semibold text-sand-900">{clienteNome}</h1>
          <p className="text-xs text-sand-500">{client.dados.cnpj}</p>
        </div>

        {activeTab === "inicio" && (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Card>
                <CardContent className="p-4">
                  <p className="text-[11px] text-sand-500">Situação</p>
                  <div className="mt-1.5"><StatusBadge status={client.status} /></div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-[11px] text-sand-500">Regime tributário</p>
                  <p className="mt-1 text-sm font-semibold text-sand-900">{client.dados.regimeTributario}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-[11px] text-sand-500">Mensalidade</p>
                  <p className="mt-1 text-sm font-semibold text-sand-900">{formatCurrency(client.financeiro.valorMensal)}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-[11px] text-sand-500">Responsável</p>
                  <p className="mt-1 text-sm font-semibold text-sand-900">{teamName(client.responsaveis.relacionamento ?? "")}</p>
                </CardContent>
              </Card>
            </div>

            {alertas.length > 0 && (
              <Card className="border-status-danger/30">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-status-danger" /> Avisos importantes</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 pt-4">
                  {alertas.map((a) => (
                    <div
                      key={a.id}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs",
                        a.grave ? "border-status-danger/30 bg-status-danger/5" : "border-status-warning/30 bg-status-warning/5"
                      )}
                    >
                      <div className="min-w-0">
                        <p className={cn("truncate font-medium", a.grave ? "text-status-danger" : "text-status-warning")}>{a.titulo}</p>
                        <p className="text-sand-500">{a.descricao}</p>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-wine-900 via-wine-800 to-wine-700 p-5 text-cream-50 shadow-sm">
              <p className="text-xs font-medium text-wine-100">Pagamentos em aberto</p>
              <p className="mt-1 text-3xl font-bold">{formatCurrency(totalEmAberto)}</p>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-wine-700/60 pt-3 text-center">
                <div>
                  <p className="text-[10px] text-wine-200">Próximos 7 dias</p>
                  <p className="mt-0.5 text-sm font-semibold">{formatCurrency(totalProximos7)}</p>
                </div>
                <div className="border-x border-wine-700/60">
                  <p className="text-[10px] text-wine-200">Hoje</p>
                  <p className="mt-0.5 text-sm font-semibold">{formatCurrency(totalHoje)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-wine-200">Vencido</p>
                  <p className="mt-0.5 text-sm font-semibold text-wine-200">{formatCurrency(totalVencido)}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <PortalCounterCard
                icon={Receipt}
                label="A pagar"
                count={guiasAbertas.length}
                onClick={() => setSheetAberto("pagar")}
              />
              <PortalCounterCard
                icon={Send}
                label="A enviar"
                count={myPendenciasAbertas.length}
                onClick={() => setSheetAberto("enviar")}
              />
              <PortalCounterCard
                icon={Inbox}
                label="Recebidos"
                count={myDocsRecebidos.length}
                onClick={() => setSheetAberto("recebidos")}
              />
            </div>

            <PortalHomeCard
              icon={Archive}
              title="Arquivo permanente"
              subtitle="Documentos e certificados da sua empresa"
              onClick={() => setActiveTab("documentos")}
            />

            <div className="grid grid-cols-2 gap-3">
              <PortalHomeCard
                icon={PiggyBank}
                title="Minha gestão financeira"
                subtitle={myContas.length > 0 ? `Saldo: ${formatCurrency(saldoTotalGestao)}` : "Organize as finanças da sua empresa"}
                onClick={() => setGestaoAberta(true)}
              />
              <PortalHomeCard
                icon={LayoutDashboard}
                title="Painel do mês"
                subtitle="Checklist e faturamento"
                onClick={() => setActiveTab("financeiro")}
              />
              <PortalHomeCard
                icon={MessageCircle}
                title="Fale com a Eleven"
                subtitle="Dúvidas e contato"
                onClick={() => setActiveTab("fale")}
              />
              <PortalHomeCard
                icon={PlayCircle}
                title="Comece por aqui"
                subtitle="Como usar o portal"
                onClick={() => setComeceAqui((v) => !v)}
              />
            </div>

            {comeceAqui && (
              <Card className="border-wine-200 bg-wine-50/40">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><PlayCircle className="size-4 text-wine-600" /> Como usar o portal</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 pt-4 text-xs text-sand-700">
                  <p>1. Na aba <strong>Documentos</strong>, veja o que a Eleven já te enviou e o que ainda falta você enviar.</p>
                  <p>2. Na aba <strong>Notas</strong>, acompanhe as notas fiscais emitidas pela sua empresa.</p>
                  <p>3. Na aba <strong>Financeiro</strong>, veja honorários, boletos e o painel de obrigações do mês.</p>
                  <p>4. Ficou com dúvida? Use a aba <strong>Fale conosco</strong> pra falar direto com a Eleven.</p>
                </CardContent>
              </Card>
            )}
          </>
        )}

        {activeTab === "documentos" && (
          <>
            <PendenciasCard pendencias={myPendencias} />

            <div className="grid gap-6 sm:grid-cols-2">
              <Card>
                <CardHeader className="flex-col items-start">
                  <CardTitle className="flex items-center gap-2"><FileText className="size-4 text-wine-600" /> Documentos</CardTitle>
                  {categoriasComDocs.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFiltroCategoria("Todos")}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          filtroCategoria === "Todos" ? "border-wine-600 bg-wine-700 text-cream-50" : "border-sand-300 bg-white text-sand-600 hover:bg-sand-100"
                        )}
                      >
                        Todos
                      </button>
                      {categoriasComDocs.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setFiltroCategoria(c)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                            filtroCategoria === c ? "border-wine-600 bg-wine-700 text-cream-50" : "border-sand-300 bg-white text-sand-600 hover:bg-sand-100"
                          )}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-2 pt-4">
                  {docsFiltrados.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-sand-200 px-3 py-2 text-xs">
                      <span className="min-w-0">
                        <span className="block truncate text-sand-800">{d.nome}</span>
                        <span className="text-sand-400">{d.categoria}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-sand-400">{formatDate(d.dataArquivo)}</span>
                        {d.url ? (
                          <a
                            href={d.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Visualizar / baixar"
                            className="flex size-6 items-center justify-center rounded-md text-sand-400 hover:bg-sand-100 hover:text-wine-700"
                          >
                            <Eye className="size-3.5" />
                          </a>
                        ) : (
                          <span title="Arquivo indisponível" className="flex size-6 items-center justify-center text-sand-200">
                            <Eye className="size-3.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {docsFiltrados.length === 0 && <p className="text-xs text-sand-400">Nenhum documento disponível.</p>}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-wine-600" /> Certificados</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 pt-4">
                  {myCerts.map((c) => (
                    <div key={c.id} className="flex items-center justify-between rounded-lg border border-sand-200 px-3 py-2 text-xs">
                      <span className="text-sand-800">{c.tipo}</span>
                      <StatusBadge status={c.status} />
                    </div>
                  ))}
                  {myCerts.length === 0 && <p className="text-xs text-sand-400">Nenhum certificado cadastrado.</p>}
                </CardContent>
              </Card>
            </div>

            {myLicencas.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><BadgeCheck className="size-4 text-wine-600" /> Licenças e vencimentos</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 pt-4">
                  {myLicencas.map((l) => (
                    <div key={l.id} className="rounded-lg border border-sand-200 px-3 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sand-900">{l.nome}</span>
                        <StatusBadge status={l.status} />
                      </div>
                      <p className="mt-1 text-sand-500">Vence {formatDate(l.dataVencimento)}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </>
        )}

        {activeTab === "notas" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><FileBadge className="size-4 text-wine-600" /> Notas fiscais emitidas</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 pt-4">
              {myNotasFiscais.map((n) => (
                <div key={n.id} className="rounded-lg border border-sand-200 px-3 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sand-900">{n.competencia}</span>
                    <StatusBadge status={n.status} />
                  </div>
                  <p className="mt-1 text-sand-500">
                    Nº {n.numeroNota ?? "—"} · {formatCurrency(n.valor ? n.valor : client.financeiro.valorMensal)}
                  </p>
                </div>
              ))}
              {myNotasFiscais.length === 0 && (
                <p className="py-6 text-center text-xs text-sand-400">Nenhuma nota fiscal emitida ainda.</p>
              )}
            </CardContent>
          </Card>
        )}

        {activeTab === "financeiro" && (
          <>
            <FaturamentoDashboardCard faturamento={myFaturamento} />

            <ChecklistMensalCard clienteId={client.id} clienteNome={clienteNome} />

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><ClipboardList className="size-4 text-wine-600" /> Obrigações</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-4">
                {myObligations.map((o) => (
                  <div key={o.id} className="rounded-lg border border-sand-200 px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sand-900">{o.tipo}</span>
                      <StatusBadge status={o.status} />
                    </div>
                    <p className="mt-1 text-sand-500">
                      Competência {o.competencia} · Vence {formatDate(o.vencimento)}
                    </p>
                  </div>
                ))}
                {myObligations.length === 0 && (
                  <p className="py-6 text-center text-xs text-sand-400">Nenhuma obrigação no momento.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Receipt className="size-4 text-wine-600" /> Financeiro</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-4">
                {honorarios.map((h) => (
                  <div key={h.key} className="rounded-lg border border-sand-200 px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sand-900">{h.competencia}</span>
                      <StatusBadge status={h.status} />
                    </div>
                    <p className="mt-1 text-sand-500">
                      {formatCurrency(h.valor)} · Vence {formatDate(h.vencimento)}
                    </p>
                  </div>
                ))}
                {honorarios.length === 0 && (
                  <p className="py-6 text-center text-xs text-sand-400">Sem histórico financeiro.</p>
                )}
              </CardContent>
            </Card>

            <GuiasFiscaisCard guias={myGuiasFiscais} />
          </>
        )}

        {activeTab === "fale" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><MessageCircle className="size-4 text-wine-600" /> Fale com a Eleven</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-4">
              {dadosEscritorio.whatsapp && (
                <a
                  href={whatsappLink(dadosEscritorio.whatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg border border-sand-200 px-3 py-3 text-sm hover:bg-sand-50"
                >
                  <span className="flex items-center gap-2 text-sand-800"><MessageCircle className="size-4 text-status-success" /> WhatsApp</span>
                  <ChevronRight className="size-4 text-sand-400" />
                </a>
              )}
              {dadosEscritorio.telefone && (
                <a
                  href={`tel:${dadosEscritorio.telefone.replace(/\D/g, "")}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-sand-200 px-3 py-3 text-sm hover:bg-sand-50"
                >
                  <span className="flex items-center gap-2 text-sand-800"><Phone className="size-4 text-wine-600" /> {dadosEscritorio.telefone}</span>
                  <ChevronRight className="size-4 text-sand-400" />
                </a>
              )}
              {dadosEscritorio.email && (
                <a
                  href={`mailto:${dadosEscritorio.email}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-sand-200 px-3 py-3 text-sm hover:bg-sand-50"
                >
                  <span className="flex items-center gap-2 text-sand-800"><Mail className="size-4 text-wine-600" /> {dadosEscritorio.email}</span>
                  <ChevronRight className="size-4 text-sand-400" />
                </a>
              )}
              {dadosEscritorio.horarioAtendimento && (
                <p className="text-xs text-sand-500">Horário de atendimento: {dadosEscritorio.horarioAtendimento}</p>
              )}
              {!temContato && <p className="text-xs text-sand-400">Dados de contato não cadastrados ainda.</p>}
            </CardContent>
          </Card>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-sand-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-stretch justify-between px-2">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.value;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => setActiveTab(t.value)}
                className={cn(
                  "flex flex-1 flex-col items-center gap-1 px-1 py-2.5 text-[10px] font-medium transition-colors",
                  active ? "text-wine-700" : "text-sand-400 hover:text-sand-600"
                )}
              >
                <Icon className={cn("size-5", active && "text-wine-700")} />
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      <PortalSheet open={sheetAberto === "recebidos"} onClose={() => setSheetAberto(null)} icon={Inbox} title="Recebidos">
        <SheetFiltros busca={buscaRecebidos} onBusca={setBuscaRecebidos} />
        <div className="space-y-4">
          {recebidosAgrupados.map(([mes, docs]) => (
            <div key={mes}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sand-400">{mes}</p>
              <div className="space-y-2">
                {docs.map((d) => (
                  <div key={d.id} className="rounded-xl border border-sand-200 bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-sand-900">{d.nome}</p>
                      <span className="shrink-0 rounded-full bg-sand-100 px-2 py-0.5 text-[10px] font-medium text-sand-600">{d.categoria}</span>
                    </div>
                    <p className="mt-1 text-xs text-sand-500">Recebido em {formatDate(d.dataArquivo)}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {recebidosAgrupados.length === 0 && <p className="py-8 text-center text-sm text-sand-400">Nenhum documento encontrado.</p>}
        </div>
      </PortalSheet>

      <PortalSheet open={sheetAberto === "enviar"} onClose={() => setSheetAberto(null)} icon={Send} title="A enviar">
        <SheetFiltros
          busca={buscaEnviar}
          onBusca={setBuscaEnviar}
          filtros={["Todos", "Pendentes", "Concluídos"] as const}
          filtroAtivo={filtroEnviar}
          onFiltro={setFiltroEnviar}
        />
        <div className="space-y-4">
          {enviarAgrupados.map(([mes, itens]) => (
            <div key={mes}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sand-400">{mes}</p>
              <div className="space-y-2">
                {itens.map((p) => (
                  <div key={p.id} className="rounded-xl border border-sand-200 bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-sand-900">{p.titulo}</p>
                      <StatusBadge status={p.status} />
                    </div>
                    {p.prazo && <p className="mt-1 text-xs text-sand-500">Prazo: {formatDate(p.prazo)}</p>}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {enviarAgrupados.length === 0 && <p className="py-8 text-center text-sm text-sand-400">Nada por aqui.</p>}
        </div>
      </PortalSheet>

      <PortalSheet open={sheetAberto === "pagar"} onClose={() => setSheetAberto(null)} icon={Receipt} title="A pagar">
        <SheetFiltros
          busca={buscaPagar}
          onBusca={setBuscaPagar}
          filtros={["Todos", "Em aberto", "Vencidos", "Pagos"] as const}
          filtroAtivo={filtroPagar}
          onFiltro={setFiltroPagar}
        />
        <div className="space-y-4">
          {pagarAgrupadas.map(([mes, guias]) => (
            <div key={mes}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sand-400">{mes}</p>
              <div className="space-y-2">
                {guias.map((g) => {
                  const st = statusGuia(g, hojeIso);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => { setDetalheGuiaId(g.id); setRecalculoDetalhe(null); setErroRecalculoOficial(null); }}
                      className={cn(
                        "w-full rounded-xl border border-sand-200 bg-white p-3 text-left transition-colors hover:border-wine-300",
                        st === "Vencido" && "border-l-4 border-l-status-danger"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-sand-900">{g.tipo}</p>
                        <StatusBadge status={st} />
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs text-sand-500">
                        <p>Venc.: {formatDate(g.vencimento)}</p>
                        <p>Compet.: {competenciaLabel(g.competencia)}</p>
                        <p className="font-semibold text-sand-800">{formatCurrency(g.valorOriginal)}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {pagarAgrupadas.length === 0 && <p className="py-8 text-center text-sm text-sand-400">Nenhuma guia encontrada.</p>}
        </div>
      </PortalSheet>

      {(() => {
        const guiaDetalhe = myGuiasFiscais.find((g) => g.id === detalheGuiaId);
        if (!guiaDetalhe) return null;
        const statusDetalhe = statusGuia(guiaDetalhe, hojeIso);
        const vencida = statusDetalhe === "Vencido";
        return (
          <PortalSheet
            open={!!detalheGuiaId}
            onClose={() => { setDetalheGuiaId(null); setRecalculoDetalhe(null); setErroRecalculoOficial(null); }}
            icon={Receipt}
            title="A pagar"
          >
            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-sand-900">{NOME_TIPO_GUIA[guiaDetalhe.tipo] ?? guiaDetalhe.tipo}</p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <p className="text-2xl font-bold text-sand-900">{formatCurrency(guiaDetalhe.valorOriginal)}</p>
                  <StatusBadge status={statusDetalhe} />
                </div>
              </div>

              <div className="rounded-xl border border-sand-200 bg-white">
                <div className="flex items-center justify-between px-3.5 py-3 text-sm">
                  <span className="text-sand-500">Vencimento</span>
                  <span className="font-medium text-sand-900">{formatDate(guiaDetalhe.vencimento)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-sand-100 px-3.5 py-3 text-sm">
                  <span className="text-sand-500">Competência</span>
                  <span className="font-medium text-sand-900">{competenciaLabel(guiaDetalhe.competencia)}</span>
                </div>
              </div>

              {guiaDetalhe.arquivoUrl && (
                <a
                  href={guiaDetalhe.arquivoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 rounded-xl border border-sand-200 bg-sand-50 px-3.5 py-3 text-sm font-medium text-sand-800 hover:bg-sand-100"
                >
                  <Eye className="size-4 text-wine-600" /> Visualizar documento
                </a>
              )}

              {guiaDetalhe.arquivoUrl && (
                <button
                  type="button"
                  onClick={() => compartilharGuia(guiaDetalhe.arquivoUrl!)}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-sand-200 bg-sand-50 px-3.5 py-3 text-left text-sm font-medium text-sand-800 hover:bg-sand-100"
                >
                  <Share className="size-4 text-wine-600" /> Compartilhar guia
                </button>
              )}

              {guiaDetalhe.codigoBarras && (
                <button
                  type="button"
                  onClick={() => copiar("barras", guiaDetalhe.codigoBarras!)}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-sand-200 bg-sand-50 px-3.5 py-3 text-left text-sm font-medium text-sand-800 hover:bg-sand-100"
                >
                  {copiado === "barras" ? <Copy className="size-4 text-status-success" /> : <Barcode className="size-4 text-wine-600" />}
                  {copiado === "barras" ? "Código copiado!" : "Copiar código de barras"}
                </button>
              )}

              {guiaDetalhe.pixCopiaECola && (
                <button
                  type="button"
                  onClick={() => copiar("pix", guiaDetalhe.pixCopiaECola!)}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-sand-200 bg-sand-50 px-3.5 py-3 text-left text-sm font-medium text-sand-800 hover:bg-sand-100"
                >
                  {copiado === "pix" ? <Copy className="size-4 text-status-success" /> : <QrCode className="size-4 text-wine-600" />}
                  {copiado === "pix" ? "Código copiado!" : "Copiar código do PIX"}
                </button>
              )}

              <div className="flex items-center justify-between rounded-xl border border-sand-200 bg-white px-3.5 py-3">
                <span className="text-sm font-medium text-sand-800">Marcar como pago</span>
                <Switch
                  checked={!!guiaDetalhe.paga}
                  onCheckedChange={(checked) =>
                    updateGuiaFiscal(guiaDetalhe.id, checked ? { paga: true, dataPagamento: hojeIso } : { paga: false, dataPagamento: undefined })
                  }
                />
              </div>

              {vencida && !guiaDetalhe.paga && (guiaDetalhe.tipo === "DARF" || guiaDetalhe.tipo === "DAS") && (
                <>
                  <p className="text-xs text-status-danger">
                    Documento vencido. Caso não tenha sido pago, recalcule pra gerar o documento atualizado direto com a
                    Receita Federal.
                  </p>
                  {erroRecalculoOficial && <p className="rounded-md bg-status-danger/5 px-2.5 py-2 text-xs text-status-danger">{erroRecalculoOficial}</p>}
                  <Button className="w-full" disabled={recalculandoOficial} onClick={() => recalcularOficialmente(guiaDetalhe)}>
                    <Calculator className="size-3.5" /> {recalculandoOficial ? "Recalculando..." : "Recalcular documento"}
                  </Button>
                </>
              )}

              {vencida && !guiaDetalhe.paga && guiaDetalhe.tipo !== "DARF" && guiaDetalhe.tipo !== "DAS" && (
                <>
                  <p className="text-xs text-status-danger">
                    Documento vencido. Caso não tenha sido pago, recalcule pra ver o valor atualizado com a multa de mora.
                  </p>
                  {recalculoDetalhe && (
                    <p className="rounded-md bg-sand-50 px-2.5 py-2 text-xs text-sand-700">
                      {recalculoDetalhe.diasAtraso} dia{recalculoDetalhe.diasAtraso === 1 ? "" : "s"} de atraso — multa de{" "}
                      {recalculoDetalhe.percentualMulta.toFixed(2)}% ({formatCurrency(recalculoDetalhe.valorMulta)}). Valor atualizado:{" "}
                      <strong>{formatCurrency(recalculoDetalhe.valorAtualizado)}</strong>.
                    </p>
                  )}
                  <Button
                    className="w-full"
                    onClick={() => setRecalculoDetalhe(recalcularGuiaFiscal(guiaDetalhe.valorOriginal, guiaDetalhe.vencimento))}
                  >
                    <Calculator className="size-3.5" /> Recalcular documento
                  </Button>
                  <p className="text-[10px] text-sand-400">
                    Estimativa (multa de mora de 0,33% ao dia, até 20%) — não substitui a guia oficial atualizada.
                  </p>
                </>
              )}
            </div>
          </PortalSheet>
        );
      })()}

      <PortalSheet open={gestaoAberta} onClose={() => setGestaoAberta(false)} icon={PiggyBank} title="Minha gestão financeira">
        <div className="space-y-4">
          <div className="rounded-xl border border-sand-200 bg-sand-50 p-3.5">
            <p className="text-[11px] text-sand-500">Saldo total</p>
            <p className="mt-0.5 text-xl font-bold text-sand-900">{formatCurrency(saldoTotalGestao)}</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setContaFiltro("todas")}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                contaFiltro === "todas" ? "border-wine-600 bg-wine-700 text-cream-50" : "border-sand-300 bg-white text-sand-600 hover:bg-sand-100"
              )}
            >
              Todas
            </button>
            {myContas.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setContaFiltro(c.id)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  contaFiltro === c.id ? "border-wine-600 bg-wine-700 text-cream-50" : "border-sand-300 bg-white text-sand-600 hover:bg-sand-100"
                )}
              >
                {c.nome}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setNovaContaAberta((v) => !v)}
              className="flex items-center gap-1 rounded-full border border-dashed border-sand-300 px-2.5 py-1 text-[11px] font-medium text-sand-500 hover:bg-sand-100"
            >
              <Plus className="size-3" /> Nova conta
            </button>
          </div>

          {novaContaAberta && (
            <div className="flex items-center gap-2 rounded-lg border border-sand-200 bg-white p-2">
              <input
                value={novaContaNome}
                onChange={(e) => setNovaContaNome(e.target.value)}
                placeholder="Nome da conta (ex: Conta PJ, Caixinha)"
                className="w-full bg-transparent px-1 text-sm text-sand-800 outline-none placeholder:text-sand-400"
              />
              <Button size="sm" onClick={criarConta}>Criar</Button>
            </div>
          )}

          {contaFiltro !== "todas" && myContas.some((c) => c.id === contaFiltro) && (
            <div className="flex items-center justify-between rounded-lg bg-wine-50/60 px-3 py-2 text-xs text-sand-700">
              <span>
                Saldo desta conta: <strong className="text-sand-900">{formatCurrency(saldoConta(contaFiltro))}</strong>
              </span>
              <button type="button" onClick={() => excluirConta(contaFiltro)} className="flex items-center gap-1 text-status-danger hover:underline">
                <Trash2 className="size-3" /> Excluir conta
              </button>
            </div>
          )}

          {myContas.length === 0 ? (
            <p className="py-8 text-center text-sm text-sand-400">Crie uma conta acima pra começar a organizar a gestão financeira da sua empresa.</p>
          ) : (
            <>
              <Button size="sm" variant="outline" className="w-full" onClick={abrirNovoLancamento}>
                <Plus className="size-3.5" /> Novo lançamento
              </Button>

              {formLancamentoAberto && (
                <div className="space-y-2.5 rounded-xl border border-wine-200 bg-wine-50/30 p-3.5">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormTipo("Entrada")}
                      className={cn(
                        "flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors",
                        formTipo === "Entrada" ? "border-status-success bg-status-success/10 text-status-success" : "border-sand-200 bg-white text-sand-500"
                      )}
                    >
                      Entrada
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormTipo("Saída")}
                      className={cn(
                        "flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors",
                        formTipo === "Saída" ? "border-status-danger bg-status-danger/10 text-status-danger" : "border-sand-200 bg-white text-sand-500"
                      )}
                    >
                      Saída
                    </button>
                  </div>
                  <input
                    value={formDescricao}
                    onChange={(e) => setFormDescricao(e.target.value)}
                    placeholder="Descrição"
                    className="w-full rounded-lg border border-sand-200 bg-white px-3 py-2 text-sm text-sand-800 outline-none placeholder:text-sand-400"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={formValor}
                      onChange={(e) => setFormValor(e.target.value)}
                      placeholder="Valor"
                      className="w-full rounded-lg border border-sand-200 bg-white px-3 py-2 text-sm text-sand-800 outline-none placeholder:text-sand-400"
                    />
                    <input
                      type="date"
                      value={formData}
                      onChange={(e) => setFormData(e.target.value)}
                      className="w-full rounded-lg border border-sand-200 bg-white px-3 py-2 text-sm text-sand-800 outline-none"
                    />
                  </div>
                  <input
                    list="categorias-gestao-financeira"
                    value={formCategoria}
                    onChange={(e) => setFormCategoria(e.target.value)}
                    placeholder="Categoria (ex: Vendas, Fornecedores)"
                    className="w-full rounded-lg border border-sand-200 bg-white px-3 py-2 text-sm text-sand-800 outline-none placeholder:text-sand-400"
                  />
                  <datalist id="categorias-gestao-financeira">
                    {categoriasSugeridas.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  <select
                    value={formContaId}
                    onChange={(e) => setFormContaId(e.target.value)}
                    className="w-full rounded-lg border border-sand-200 bg-white px-3 py-2 text-sm text-sand-800 outline-none"
                  >
                    {myContas.map((c) => (
                      <option key={c.id} value={c.id}>{c.nome}</option>
                    ))}
                  </select>
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" className="flex-1" onClick={salvarLancamento}>Salvar</Button>
                    <Button size="sm" variant="ghost" className="flex-1" onClick={() => setFormLancamentoAberto(false)}>Cancelar</Button>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                {lancamentosAgrupadosGestao.map(([mes, itens]) => (
                  <div key={mes}>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sand-400">{mes}</p>
                    <div className="space-y-2">
                      {itens.map((l) => (
                        <div key={l.id} className="rounded-xl border border-sand-200 bg-white p-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-medium text-sand-900">{l.descricao}</p>
                            <p className={cn("shrink-0 text-sm font-semibold", l.tipo === "Entrada" ? "text-status-success" : "text-status-danger")}>
                              {l.tipo === "Entrada" ? "+" : "−"} {formatCurrency(l.valor)}
                            </p>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <p className="truncate text-xs text-sand-500">
                              {formatDate(l.data)} · {l.categoria} · {myContas.find((c) => c.id === l.contaId)?.nome ?? "—"}
                            </p>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => abrirEdicaoLancamento(l)}
                                className="flex size-6 items-center justify-center rounded text-sand-400 hover:bg-sand-100 hover:text-sand-700"
                              >
                                <Pencil className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteLancamentoFinanceiroCliente(l.id)}
                                className="flex size-6 items-center justify-center rounded text-sand-400 hover:bg-sand-100 hover:text-status-danger"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {lancamentosAgrupadosGestao.length === 0 && <p className="py-8 text-center text-sm text-sand-400">Nenhum lançamento ainda.</p>}
              </div>
            </>
          )}
        </div>
      </PortalSheet>
    </div>
  );
}

function PortalCounterCard({
  icon: Icon,
  label,
  count,
  onClick,
}: {
  icon: typeof Home;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 rounded-2xl border border-sand-200 bg-white px-2 py-3.5 text-center shadow-sm transition-colors hover:border-wine-300 hover:bg-wine-50/20"
    >
      <span className="relative flex size-9 items-center justify-center rounded-lg bg-wine-50">
        <Icon className="size-[18px] text-wine-600" />
        {count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-wine-700 px-1 text-[10px] font-semibold text-cream-50">
            {count}
          </span>
        )}
      </span>
      <span className="text-xs font-semibold leading-tight text-sand-900">{label}</span>
    </button>
  );
}

function PortalSheet({
  open,
  onClose,
  icon: Icon,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  icon: typeof Home;
  title: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center">
      <button type="button" aria-label="Fechar" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="relative z-10 flex max-h-[85vh] w-full max-w-5xl flex-col rounded-t-2xl bg-white shadow-xl">
        <div className="flex justify-center pt-2.5">
          <span className="h-1 w-10 rounded-full bg-sand-200" />
        </div>
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-sand-900">
            <Icon className="size-4 text-wine-600" /> {title}
          </span>
          <button type="button" onClick={onClose} className="flex size-7 items-center justify-center rounded-full text-sand-500 hover:bg-sand-100">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">{children}</div>
      </div>
    </div>
  );
}

function SheetFiltros<F extends string>({
  busca,
  onBusca,
  filtros,
  filtroAtivo,
  onFiltro,
}: {
  busca: string;
  onBusca: (v: string) => void;
  filtros?: readonly F[];
  filtroAtivo?: F;
  onFiltro?: (f: F) => void;
}) {
  return (
    <div className="sticky top-0 -mx-5 space-y-2.5 bg-white px-5 pb-3 pt-1">
      {filtros && filtros.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {filtros.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onFiltro?.(f)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                filtroAtivo === f ? "border-wine-600 bg-wine-700 text-cream-50" : "border-sand-300 bg-white text-sand-600 hover:bg-sand-100"
              )}
            >
              {f}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2 rounded-lg border border-sand-200 bg-sand-50 px-3 py-2">
        <Search className="size-4 shrink-0 text-sand-400" />
        <input
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
          placeholder="Buscar..."
          className="w-full bg-transparent text-sm text-sand-800 outline-none placeholder:text-sand-400"
        />
      </div>
    </div>
  );
}

function PortalHomeCard({
  icon: Icon,
  title,
  subtitle,
  onClick,
}: {
  icon: typeof Home;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2.5 rounded-2xl border border-sand-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-wine-300 hover:bg-wine-50/20"
    >
      <span className="flex size-9 items-center justify-center rounded-lg bg-wine-50">
        <Icon className="size-[18px] text-wine-600" />
      </span>
      <span className="text-sm font-semibold leading-tight text-sand-900">{title}</span>
      <span className="text-xs leading-tight text-sand-500">{subtitle}</span>
    </button>
  );
}

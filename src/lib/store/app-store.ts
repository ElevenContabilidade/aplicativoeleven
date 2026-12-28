"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { syncLicencaAlerts } from "@/lib/licenca-alerts";
import { syncCertificadoAlerts } from "@/lib/certificado-alerts";
import { syncFiscalAlerts } from "@/lib/fiscal-alerts";
import { syncDocumentoAlerts } from "@/lib/documento-alerts";
import { syncReajusteAlerts } from "@/lib/reajuste-alerts";
import { syncTaskAlerts } from "@/lib/task-alerts";
import { ETAPAS_ABERTURA_EMPRESA, ONBOARDING_TEMPLATE } from "@/lib/types";
import { useAuthStore } from "@/lib/store/auth-store";
import { createClient } from "@/lib/supabase/client";
import { parsePermissaoKey } from "@/lib/permissoes";
import { formatCurrency } from "@/lib/utils";
import type { RotinaDesativada, RegraVencimento } from "@/lib/obrigacoes-departamentos";

/** Nome de quem está logado no momento, para registrar no histórico de
 * ações do colaborador (quem criou/editou o quê). */
function autorAtual(team: TeamMember[]): string {
  const { kind, userId, email } = useAuthStore.getState();
  if (kind === "equipe" && userId) {
    const m = team.find((t) => t.id === userId);
    if (m) return m.nome;
  }
  return email ?? "Sistema";
}

/** Lista de competências "YYYY-MM" de `inicio` até `fim`, ambos inclusive. */
function competenciasEntre(inicio: string, fim: string): string[] {
  const resultado: string[] = [];
  let [ano, mes] = inicio.split("-").map(Number);
  const [anoFim, mesFim] = fim.split("-").map(Number);
  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    resultado.push(`${ano}-${String(mes).padStart(2, "0")}`);
    mes++;
    if (mes > 12) {
      mes = 1;
      ano++;
    }
  }
  return resultado;
}

function novaHistoricoEntry(team: TeamMember[], acao: string): HistoricoAcaoUsuario {
  return { id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, acao, autor: autorAtual(team), data: new Date().toISOString() };
}

/** Registra um evento no log de auditoria global (tela "Auditoria") — só
 * pras ações de maior risco (exclusões, ciclo de vida de cliente/colaborador,
 * honorário, permissões), não pra toda edição de campo. */
function logAuditoria(acao: string, modulo: string, detalhe?: string) {
  const entry: AuditLogEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    data: new Date().toISOString(),
    autor: autorAtual(useAppStore.getState().team),
    acao,
    modulo,
    detalhe,
  };
  useAppStore.setState((s) => ({ auditLog: [entry, ...s.auditLog] }));
  pushFinanceiro("auditLog", entry.id, null, entry);
}

/** Clientes e Financeiro (Etapa 3 da migração) ficam numa tabela genérica
 * no Supabase — cada linha guarda um item inteiro (cliente, recebimento,
 * boleto etc.) como JSON, marcado por `tipo`. Evita ter que desenhar e
 * manter uma tabela relacional própria pra cada um dos ~9 tipos de dado
 * financeiro, que têm formato bem diferente entre si. */
/** Toda escrita no Supabase aqui é "dispara e esquece" (a UI já atualizou
 * local antes de chamar isso) — sem isso, uma escrita que falha (RLS,
 * queda de rede, etc.) fica só no console, e a próxima sincronização
 * (Realtime ou F5) sobrescreve a tela com o estado do banco, fazendo a
 * mudança "sumir" sem explicação nenhuma. Um alerta na hora, com o erro de
 * verdade, é o que permite descobrir a causa real em vez de ficar
 * adivinhando. */
function avisarErroPersistencia(mensagem: string) {
  console.error(mensagem);
  if (typeof window !== "undefined") {
    alert(`${mensagem}\n\nEssa alteração pode não ter sido salva — se ela sumir depois de atualizar a página, tente de novo ou avise o suporte com essa mensagem.`);
  }
}
/** Quantas gravações no Supabase ainda não terminaram — enquanto esse
 * número for maior que zero, a sincronização em tempo real (use-financeiro-
 * sync.ts) espera antes de recarregar a tabela inteira, pra não "pisar" por
 * cima de uma edição local que ainda não chegou no banco (ver
 * `temGravacoesFinanceirasPendentes`). Preencher um campo e ver o valor
 * voltar sozinho, precisando digitar de novo, era exatamente essa corrida:
 * a recarga chegava com o estado de ANTES da gravação em andamento. */
let gravacoesFinanceirasPendentes = 0;
export function temGravacoesFinanceirasPendentes(): boolean {
  return gravacoesFinanceirasPendentes > 0;
}
function pushFinanceiro(tipo: string, id: string, clienteId: string | null, data: unknown) {
  gravacoesFinanceirasPendentes++;
  void createClient()
    .from("dados_financeiros")
    .upsert({ tipo, id, cliente_id: clienteId, data }, { onConflict: "tipo,id" })
    .then(({ error }) => {
      gravacoesFinanceirasPendentes--;
      if (error) avisarErroPersistencia(`Erro ao salvar dado financeiro (${tipo}): ${error.message}`);
    });
}
function deleteFinanceiro(tipo: string, id: string) {
  gravacoesFinanceirasPendentes++;
  void createClient()
    .from("dados_financeiros")
    .delete()
    .eq("tipo", tipo)
    .eq("id", id)
    .then(({ error }) => {
      gravacoesFinanceirasPendentes--;
      if (error) avisarErroPersistencia(`Erro ao excluir dado financeiro (${tipo}): ${error.message}`);
    });
}
/** Some com a linha do cliente e com tudo que referencia esse cliente
 * (boletos, notas fiscais mensais, recebimentos de parceiro). */
function deleteFinanceiroPorCliente(clienteId: string) {
  gravacoesFinanceirasPendentes++;
  void createClient()
    .from("dados_financeiros")
    .delete()
    .eq("cliente_id", clienteId)
    .then(({ error }) => {
      gravacoesFinanceirasPendentes--;
      if (error) avisarErroPersistencia(`Erro ao excluir dados financeiros do cliente: ${error.message}`);
    });
}
/** Reflete no Supabase a mudança que uma action de cliente acabou de fazer
 * localmente — chamada depois do `set()`, lendo o cliente já atualizado
 * direto da store. */
function pushCliente(clientId: string) {
  const client = useAppStore.getState().clients.find((c) => c.id === clientId);
  if (client) pushFinanceiro("clients", clientId, clientId, client);
}
/** Reconstrói o checklist de onboarding de um cliente a partir do template
 * atual, casando pelo texto (label) pra preservar o que já foi concluído.
 * O id é sempre gerado pela posição atual (`ob-${clienteId}-${indice}`),
 * nunca reaproveitado de um item salvo — dados antigos (de antes dessa
 * normalização rodar em todo carregamento) podem ter dois itens com o
 * mesmo id depois de o template mudar de ordem algumas vezes, e
 * toggleOnboardingItem atualiza TODO item cujo id bate com o clicado, então
 * marcar um sem querer desmarcava outro. Rodar isso sempre que os clientes
 * chegam do Supabase cura esses ids duplicados de vez, mesmo sem migração. */
function normalizarOnboarding(client: Client): Client {
  const byLabel = new Map(client.onboarding.map((o) => [o.label, o]));
  return {
    ...client,
    onboarding: ONBOARDING_TEMPLATE.map((label, i) => {
      const match = byLabel.get(label);
      return {
        id: `ob-${client.id}-${i}`,
        label,
        concluido: match?.concluido ?? false,
        dataConclusao: match?.dataConclusao,
      };
    }),
  };
}
import type {
  TeamMember,
  HistoricoAcaoUsuario,
  Lead,
  LeadStage,
  Client,
  ClientStatus,
  DadosCadastrais,
  Responsaveis,
  Socio,
  Contato,
  FinanceiroCliente,
  HistoricoFinanceiro,
  Task,
  Obligation,
  ProcessoSocietario,
  Certificado,
  CertificadoStatus,
  Documento,
  Pendencia,
  TipoDocumentoRecorrente,
  EnvioMensalDocumento,
  StatusEnvioMensal,
  Anotacao,
  TimelineEvent,
  AppNotification,
  OnboardingChecklistItem,
  ServicoExtra,
  Licenca,
  Indicacao,
  DepartamentoChave,
  EtapaProcesso,
  ChecklistEntry,
  ChecklistStatus,
  DispensaRotina,
  ServicoPortfolio,
  Recebimento,
  Parcelamento,
  EnvioParcelamento,
  StatusEnvioParcelamento,
  BoletoMensal,
  NotaFiscalMensal,
  FaturamentoMensal,
  GuiaFiscal,
  TipoObrigacao,
  ContaFinanceiraCliente,
  LancamentoFinanceiroCliente,
  RecebimentoParceiroMensal,
  ExtraParceiro,
  PagamentoExtraParceiroMensal,
  DadosEscritorio,
  SistemaEscritorio,
  SenhaPortalEscritorio,
  DespesaAvulsa,
  PagamentoSistemaMensal,
  ContratoAssinatura,
  Funcionario,
  ConvencaoColetiva,
  CrcRegistroInfo,
  CrcTipoRegistro,
  CrcUfComunicada,
  CrcAnuidade,
  CrcEleicao,
  CrcDeclaracaoCoaf,
  ScriptDepartamento,
  Script,
  ConteudoPost,
  FeriasRegistro,
  RescisaoChecklistItem,
  AuditLogEntry,
} from "@/lib/types";
import { RESCISAO_CHECKLIST } from "@/lib/types";
import { periodoAtivo } from "@/lib/ferias";

interface AppState {
  team: TeamMember[];
  dadosEscritorio: DadosEscritorio;
  sistemasEscritorio: SistemaEscritorio[];
  senhasPortais: SenhaPortalEscritorio[];
  metaMensalClientes: number;
  despesasAvulsas: DespesaAvulsa[];
  pagamentosSistemas: PagamentoSistemaMensal[];
  contratosAssinatura: ContratoAssinatura[];
  funcionarios: Funcionario[];
  convencoesColetivas: ConvencaoColetiva[];
  crcRegistroPessoal: CrcRegistroInfo;
  crcRegistroEmpresa: CrcRegistroInfo;
  crcUfs: CrcUfComunicada[];
  crcAnuidades: CrcAnuidade[];
  crcEleicoes: CrcEleicao[];
  crcDeclaracoesCoaf: CrcDeclaracaoCoaf[];
  scriptsDepartamentos: ScriptDepartamento[];
  scripts: Script[];
  conteudoPosts: ConteudoPost[];
  leads: Lead[];
  clients: Client[];
  tasks: Task[];
  obligations: Obligation[];
  processosSocietarios: ProcessoSocietario[];
  certificados: Certificado[];
  documentos: Documento[];
  pendencias: Pendencia[];
  tiposDocumentoRecorrente: TipoDocumentoRecorrente[];
  enviosMensaisDocumento: EnvioMensalDocumento[];
  anotacoes: Anotacao[];
  timeline: TimelineEvent[];
  notifications: AppNotification[];
  servicosExtras: ServicoExtra[];
  licencas: Licenca[];
  dispensasRotina: DispensaRotina[];
  rotinasDesativadas: RotinaDesativada[];
  regrasVencimentoOverride: Record<string, RegraVencimento>;
  indicacoes: Indicacao[];
  servicosPortfolio: ServicoPortfolio[];
  recebimentos: Recebimento[];
  parcelamentos: Parcelamento[];
  enviosParcelamento: EnvioParcelamento[];
  boletosMensais: BoletoMensal[];
  notasFiscaisMensais: NotaFiscalMensal[];
  faturamentoMensal: FaturamentoMensal[];
  guiasFiscais: GuiaFiscal[];
  tiposObrigacao: TipoObrigacao[];
  contasFinanceirasCliente: ContaFinanceiraCliente[];
  lancamentosFinanceirosCliente: LancamentoFinanceiroCliente[];
  recebimentosParceiro: RecebimentoParceiroMensal[];
  extrasParceiro: ExtraParceiro[];
  pagamentosExtrasParceiro: PagamentoExtraParceiroMensal[];
  checklistContabil: ChecklistEntry[];
  checklistFiscal: ChecklistEntry[];
  checklistPessoal: ChecklistEntry[];
  checklistMei: ChecklistEntry[];
  /** Matriz de permissões por colaborador, chave `${memberId}-${modulo}-${acao}`
   * (mesmo formato usado na tela de Equipe). Ausência de chave = liberado. */
  permissoes: Record<string, boolean>;
  /** Fica `false` até a primeira carga de `permissoes` vinda do Supabase.
   * Enquanto isso, uma tela que decide o que mostrar com base em permissão
   * (ex: cards financeiros no Início) deve tratar como "sem acesso ainda"
   * em vez do padrão "liberado" de `temPermissao` — senão um colaborador
   * restrito vê o dado sensível piscar na tela antes da restrição chegar. */
  permissoesCarregadas: boolean;
  /** Fica `true` só depois que a primeira carga de `dados_financeiros` (via
   * useSupabaseFinanceiroSync) termina — o layout usa isso pra segurar a
   * tela de carregamento em vez de renderizar as páginas com a store ainda
   * vazia (mesmo problema do `permissoesCarregadas`, mas pra todos os
   * módulos: sem isso, campos como o do CRC aparecem em branco e só
   * preenchem um instante depois). */
  financeiroCarregado: boolean;
  /** Log de auditoria (tela "Auditoria") — quem fez o quê, cobrindo as ações
   * de maior risco: exclusões, ciclo de vida de cliente/colaborador,
   * honorário e permissões. */
  auditLog: AuditLogEntry[];

  updatePermissoes: (patch: Record<string, boolean>) => void;
  /** team/permissoes agora vêm do Supabase (Etapa 1 da migração) — essas
   * duas actions são usadas só pra aplicar o que chegou de lá na store
   * local, nunca chamadas direto pela UI. */
  setTeamFromSupabase: (team: TeamMember[]) => void;
  setPermissoesFromSupabase: (permissoes: Record<string, boolean>) => void;
  setAuditLogFromSupabase: (auditLog: AuditLogEntry[]) => void;
  setFinanceiroCarregado: () => void;
  updateDadosEscritorio: (patch: Partial<DadosEscritorio>) => void;
  addSistemaEscritorio: (sistema: SistemaEscritorio) => void;
  updateSistemaEscritorio: (id: string, patch: Partial<SistemaEscritorio>) => void;
  deleteSistemaEscritorio: (id: string) => void;
  addSenhaPortal: (senha: SenhaPortalEscritorio) => void;
  updateSenhaPortal: (id: string, patch: Partial<SenhaPortalEscritorio>) => void;
  deleteSenhaPortal: (id: string) => void;
  updateMetaMensalClientes: (valor: number) => void;
  addDespesaAvulsa: (despesa: DespesaAvulsa) => void;
  updateDespesaAvulsa: (id: string, patch: Partial<DespesaAvulsa>) => void;
  deleteDespesaAvulsa: (id: string) => void;
  updatePagamentoSistema: (sistemaId: string, competencia: string, patch: Partial<PagamentoSistemaMensal>) => void;
  addContratoAssinatura: (contrato: ContratoAssinatura) => void;
  updateContratoAssinatura: (id: string, patch: Partial<ContratoAssinatura>) => void;
  deleteContratoAssinatura: (id: string) => void;
  addFuncionario: (funcionario: Funcionario) => void;
  updateFuncionario: (id: string, patch: Partial<Funcionario>) => void;
  deleteFuncionario: (id: string) => void;
  addConvencaoColetiva: (convencao: ConvencaoColetiva) => void;
  updateConvencaoColetiva: (id: string, patch: Partial<ConvencaoColetiva>) => void;
  deleteConvencaoColetiva: (id: string) => void;
  updateCrcRegistro: (tipo: CrcTipoRegistro, patch: Partial<CrcRegistroInfo>) => void;
  addCrcUf: (uf: CrcUfComunicada) => void;
  updateCrcUf: (id: string, patch: Partial<CrcUfComunicada>) => void;
  deleteCrcUf: (id: string) => void;
  addCrcAnuidade: (anuidade: CrcAnuidade) => void;
  updateCrcAnuidade: (id: string, patch: Partial<CrcAnuidade>) => void;
  deleteCrcAnuidade: (id: string) => void;
  addCrcEleicao: (eleicao: CrcEleicao) => void;
  deleteCrcEleicao: (id: string) => void;
  addCrcDeclaracaoCoaf: (declaracao: CrcDeclaracaoCoaf) => void;
  updateCrcDeclaracaoCoaf: (id: string, patch: Partial<CrcDeclaracaoCoaf>) => void;
  deleteCrcDeclaracaoCoaf: (id: string) => void;
  addScriptDepartamento: (departamento: ScriptDepartamento) => void;
  updateScriptDepartamento: (id: string, patch: Partial<ScriptDepartamento>) => void;
  deleteScriptDepartamento: (id: string) => void;
  addScript: (script: Script) => void;
  updateScript: (id: string, patch: Partial<Script>) => void;
  deleteScript: (id: string) => void;
  addConteudoPost: (post: ConteudoPost) => void;
  updateConteudoPost: (id: string, patch: Partial<ConteudoPost>) => void;
  deleteConteudoPost: (id: string) => void;
  confirmarPeriodoFerias: (funcionarioId: string) => void;
  desfazerUltimoPeriodoFerias: (funcionarioId: string) => void;
  adicionarHistoricoFeriasAntigo: (funcionarioId: string) => void;
  editarHistoricoFeriasEntry: (funcionarioId: string, posicao: number, patch: Partial<FeriasRegistro>) => void;
  updateDecimo13: (funcionarioId: string, ano: string, patch: Partial<{ primeiraParcelaPaga: boolean; segundaParcelaPaga: boolean }>) => void;
  iniciarRescisao: (funcionarioId: string, dataDesligamento: string, motivo?: string) => void;
  toggleRescisaoItem: (funcionarioId: string, itemId: string) => void;
  moveLead: (leadId: string, stage: LeadStage, autor: string) => void;
  addLead: (lead: Lead) => void;
  updateLead: (leadId: string, patch: Partial<Lead>) => void;
  deleteLead: (leadId: string) => void;
  updateTask: (taskId: string, patch: Partial<Task>) => void;
  addTask: (task: Task) => void;
  deleteTask: (taskId: string) => void;
  addObligation: (obligation: Obligation) => void;
  updateObligation: (obligationId: string, patch: Partial<Obligation>) => void;
  deleteObligation: (obligationId: string) => void;
  toggleOnboardingItem: (clientId: string, itemId: string) => void;
  addAnotacao: (nota: Anotacao) => void;
  addTimelineEvent: (event: TimelineEvent) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (viewerId?: string) => void;
  addClient: (client: Client) => void;
  deleteClient: (clientId: string) => void;
  updateClientStatus: (clientId: string, status: ClientStatus) => void;
  updateClientTags: (clientId: string, tags: string[]) => void;
  updateTeamMemberClientes: (memberId: string, clientIds: string[]) => void;
  addTeamMember: (member: TeamMember) => void;
  updateTeamMember: (memberId: string, patch: Partial<TeamMember>) => void;
  deleteTeamMember: (memberId: string) => void;
  updateClientDados: (clientId: string, patch: Partial<DadosCadastrais>) => void;
  salvarCadastroCliente: (clientId: string, patch: Partial<DadosCadastrais>, segmento: string) => void;
  marcarClientesParceiro: (clientIds: string[], nomeParceiro: string, setoresAtendidos: DepartamentoChave[]) => void;
  updateClientResponsaveis: (clientId: string, patch: Partial<Responsaveis>) => void;
  addSocio: (clientId: string, socio: Socio) => void;
  updateSocio: (clientId: string, socioId: string, patch: Partial<Socio>) => void;
  deleteSocio: (clientId: string, socioId: string) => void;
  addContato: (clientId: string, contato: Contato) => void;
  updateContato: (clientId: string, contatoId: string, patch: Partial<Contato>) => void;
  deleteContato: (clientId: string, contatoId: string) => void;
  updateFinanceiroCliente: (clientId: string, patch: Partial<FinanceiroCliente>) => void;
  addHistoricoCliente: (clientId: string, entry: HistoricoFinanceiro) => void;
  updateHistoricoCliente: (clientId: string, entryId: string, patch: Partial<HistoricoFinanceiro>) => void;
  deleteHistoricoCliente: (clientId: string, entryId: string) => void;
  addDocumento: (doc: Documento) => void;
  deleteDocumento: (id: string) => void;
  // Só pra aplicar localmente o que veio do Supabase — nunca chamada direto pela UI.
  setDocumentosFromSupabase: (documentos: Documento[]) => void;
  addPendencia: (pendencia: Pendencia) => void;
  updatePendencia: (id: string, patch: Partial<Pendencia>) => void;
  deletePendencia: (id: string) => void;
  setPendenciasFromSupabase: (pendencias: Pendencia[]) => void;
  addTipoDocumentoRecorrente: (tipo: TipoDocumentoRecorrente) => void;
  updateTipoDocumentoRecorrente: (id: string, patch: Partial<TipoDocumentoRecorrente>) => void;
  deleteTipoDocumentoRecorrente: (id: string) => void;
  setTiposDocumentoRecorrenteFromSupabase: (tipos: TipoDocumentoRecorrente[]) => void;
  setEnvioMensal: (clienteId: string, tipoId: string, competencia: string, status: StatusEnvioMensal, documentoId?: string) => void;
  setEnviosMensaisDocumentoFromSupabase: (envios: EnvioMensalDocumento[]) => void;
  addProcessoSocietario: (processo: ProcessoSocietario) => void;
  updateProcessoSocietario: (id: string, patch: Partial<ProcessoSocietario>) => void;
  deleteProcessoSocietario: (id: string) => void;
  addEtapaProcesso: (processoId: string, etapa: EtapaProcesso) => void;
  setEtapaStatus: (processoId: string, etapaId: string, status: ChecklistStatus) => void;
  deleteEtapaProcesso: (processoId: string, etapaId: string) => void;
  addCertificado: (certificado: Certificado) => void;
  updateCertificado: (id: string, patch: Partial<Certificado>) => void;
  deleteCertificado: (id: string) => void;
  addRecebimento: (entry: Recebimento) => void;
  updateRecebimento: (id: string, patch: Partial<Recebimento>) => void;
  deleteRecebimento: (id: string) => void;
  addServicoExtra: (entry: ServicoExtra) => void;
  updateServicoExtra: (id: string, patch: Partial<ServicoExtra>) => void;
  deleteServicoExtra: (id: string) => void;
  addParcelamento: (parcelamento: Parcelamento) => void;
  updateParcelamento: (id: string, patch: Partial<Parcelamento>) => void;
  deleteParcelamento: (id: string) => void;
  setEnvioParcelamento: (parcelamentoId: string, competencia: string, status: StatusEnvioParcelamento) => void;
  updateBoleto: (
    clienteId: string,
    competencia: string,
    patch: Partial<Pick<BoletoMensal, "status" | "valor" | "vencimento" | "removido" | "recebido" | "dataRecebimento" | "valorRecebido" | "banco">>
  ) => void;
  updateNotaFiscal: (clienteId: string, competencia: string, patch: Partial<Pick<NotaFiscalMensal, "status" | "valor" | "numeroNota" | "removido">>) => void;
  updateFaturamentoMensal: (
    clienteId: string,
    competencia: string,
    patch: Partial<
      Pick<FaturamentoMensal, "faturamento" | "imposto" | "observacao" | "pgdasUrl" | "vencimento" | "dataPagamento" | "rbt12" | "anexo" | "tributos">
    >
  ) => void;
  deleteFaturamentoMensal: (clienteId: string, competencia: string) => void;
  addGuiaFiscal: (guia: GuiaFiscal) => void;
  updateGuiaFiscal: (id: string, patch: Partial<GuiaFiscal>) => void;
  deleteGuiaFiscal: (id: string) => void;
  addTipoObrigacao: (tipo: TipoObrigacao) => void;
  updateTipoObrigacao: (id: string, patch: Partial<TipoObrigacao>) => void;
  deleteTipoObrigacao: (id: string) => void;
  addContaFinanceiraCliente: (conta: ContaFinanceiraCliente) => void;
  updateContaFinanceiraCliente: (id: string, patch: Partial<Pick<ContaFinanceiraCliente, "nome" | "saldoInicial">>) => void;
  deleteContaFinanceiraCliente: (id: string) => void;
  addLancamentoFinanceiroCliente: (lancamento: LancamentoFinanceiroCliente) => void;
  updateLancamentoFinanceiroCliente: (id: string, patch: Partial<LancamentoFinanceiroCliente>) => void;
  deleteLancamentoFinanceiroCliente: (id: string) => void;
  updateRecebimentoParceiro: (
    clienteId: string,
    competencia: string,
    patch: Partial<Pick<RecebimentoParceiroMensal, "status" | "valor" | "valorPago" | "dataPagamento" | "removido" | "banco" | "tipoPessoa">>
  ) => void;
  addExtraParceiro: (extra: ExtraParceiro) => void;
  updateExtraParceiro: (id: string, patch: Partial<ExtraParceiro>) => void;
  deleteExtraParceiro: (id: string) => void;
  updatePagamentoExtraParceiro: (
    extraParceiroId: string,
    competencia: string,
    patch: Partial<Pick<PagamentoExtraParceiroMensal, "status" | "valorPago" | "dataPagamento" | "removido" | "banco" | "tipoPessoa">>
  ) => void;
  updateNotaDepartamento: (clientId: string, depto: DepartamentoChave, nota: string) => void;
  // Etapa 3 da migração — Clientes e Financeiro vêm do Supabase agora
  // (tabela genérica `dados_financeiros`); essas setters só aplicam
  // localmente o que veio de lá, nunca chamadas direto pela UI.
  setClientsFromSupabase: (clients: Client[]) => void;
  setRecebimentosFromSupabase: (recebimentos: Recebimento[]) => void;
  setParcelamentosFromSupabase: (parcelamentos: Parcelamento[]) => void;
  setEnviosParcelamentoFromSupabase: (envios: EnvioParcelamento[]) => void;
  setBoletosMensaisFromSupabase: (boletos: BoletoMensal[]) => void;
  setNotasFiscaisMensaisFromSupabase: (notas: NotaFiscalMensal[]) => void;
  setFaturamentoMensalFromSupabase: (faturamentoMensal: FaturamentoMensal[]) => void;
  setGuiasFiscaisFromSupabase: (guiasFiscais: GuiaFiscal[]) => void;
  setTiposObrigacaoFromSupabase: (tiposObrigacao: TipoObrigacao[]) => void;
  setContasFinanceirasClienteFromSupabase: (contas: ContaFinanceiraCliente[]) => void;
  setLancamentosFinanceirosClienteFromSupabase: (lancamentos: LancamentoFinanceiroCliente[]) => void;
  setRecebimentosParceiroFromSupabase: (recebimentos: RecebimentoParceiroMensal[]) => void;
  setExtrasParceiroFromSupabase: (extras: ExtraParceiro[]) => void;
  setPagamentosExtrasParceiroFromSupabase: (pagamentos: PagamentoExtraParceiroMensal[]) => void;
  setDespesasAvulsasFromSupabase: (despesas: DespesaAvulsa[]) => void;
  setPagamentosSistemasFromSupabase: (pagamentos: PagamentoSistemaMensal[]) => void;
  // Etapa 4 da migração — todo o resto que ainda só vivia no navegador
  // (localStorage) agora também vem da mesma tabela genérica
  // `dados_financeiros`; essas setters só aplicam localmente o que veio
  // de lá, nunca chamadas direto pela UI.
  setLeadsFromSupabase: (leads: Lead[]) => void;
  setTasksFromSupabase: (tasks: Task[]) => void;
  setObligationsFromSupabase: (obligations: Obligation[]) => void;
  setProcessosSocietariosFromSupabase: (processos: ProcessoSocietario[]) => void;
  setCertificadosFromSupabase: (certificados: Certificado[]) => void;
  setAnotacoesFromSupabase: (anotacoes: Anotacao[]) => void;
  setTimelineFromSupabase: (timeline: TimelineEvent[]) => void;
  setServicosExtrasFromSupabase: (servicos: ServicoExtra[]) => void;
  setLicencasFromSupabase: (licencas: Licenca[]) => void;
  setDispensasRotinaFromSupabase: (dispensas: DispensaRotina[]) => void;
  setRotinasDesativadasFromSupabase: (rotinas: RotinaDesativada[]) => void;
  setRegrasVencimentoOverrideFromSupabase: (regras: Record<string, RegraVencimento>) => void;
  setIndicacoesFromSupabase: (indicacoes: Indicacao[]) => void;
  setServicosPortfolioFromSupabase: (servicos: ServicoPortfolio[]) => void;
  setChecklistContabilFromSupabase: (checklist: ChecklistEntry[]) => void;
  setChecklistFiscalFromSupabase: (checklist: ChecklistEntry[]) => void;
  setChecklistPessoalFromSupabase: (checklist: ChecklistEntry[]) => void;
  setChecklistMeiFromSupabase: (checklist: ChecklistEntry[]) => void;
  setSistemasEscritorioFromSupabase: (sistemas: SistemaEscritorio[]) => void;
  setSenhasPortaisFromSupabase: (senhas: SenhaPortalEscritorio[]) => void;
  setDadosEscritorioFromSupabase: (dados: DadosEscritorio) => void;
  setMetaMensalClientesFromSupabase: (valor: number) => void;
  setContratosAssinaturaFromSupabase: (contratos: ContratoAssinatura[]) => void;
  setFuncionariosFromSupabase: (funcionarios: Funcionario[]) => void;
  setConvencoesColetivasFromSupabase: (convencoesColetivas: ConvencaoColetiva[]) => void;
  setCrcRegistroPessoalFromSupabase: (registro: CrcRegistroInfo) => void;
  setCrcRegistroEmpresaFromSupabase: (registro: CrcRegistroInfo) => void;
  setCrcUfsFromSupabase: (ufs: CrcUfComunicada[]) => void;
  setCrcAnuidadesFromSupabase: (anuidades: CrcAnuidade[]) => void;
  setCrcEleicoesFromSupabase: (eleicoes: CrcEleicao[]) => void;
  setCrcDeclaracoesCoafFromSupabase: (declaracoes: CrcDeclaracaoCoaf[]) => void;
  setScriptsDepartamentosFromSupabase: (departamentos: ScriptDepartamento[]) => void;
  setScriptsFromSupabase: (scripts: Script[]) => void;
  setConteudoPostsFromSupabase: (posts: ConteudoPost[]) => void;
  /** Aplica quais alertas já foram lidos (o resto do conteúdo do alerta é
   * recalculado localmente a partir de licenças/certificados/clientes/
   * checklist fiscal, que já vêm do Supabase — só o "lida" precisa vir de
   * lá pra valer em qualquer aparelho). */
  applyNotificationsLidas: (idsLidos: string[]) => void;
  addLicenca: (licenca: Licenca) => void;
  updateLicenca: (id: string, patch: Partial<Licenca>) => void;
  deleteLicenca: (id: string) => void;
  addDispensaRotina: (dispensa: DispensaRotina) => void;
  deleteDispensaRotina: (id: string) => void;
  addRotinaDesativada: (rotina: RotinaDesativada) => void;
  deleteRotinaDesativada: (id: string) => void;
  updateRegrasVencimentoOverride: (regras: Record<string, RegraVencimento>) => void;
  addIndicacao: (indicacao: Indicacao) => void;
  updateIndicacao: (id: string, patch: Partial<Indicacao>) => void;
  deleteIndicacao: (id: string) => void;
  addServicoPortfolio: (servico: ServicoPortfolio) => void;
  updateServicoPortfolio: (id: string, patch: Partial<ServicoPortfolio>) => void;
  deleteServicoPortfolio: (id: string) => void;
  setChecklistContabil: (clienteId: string, competencia: string, rotina: string, status: ChecklistStatus | null) => void;
  setChecklistFiscal: (clienteId: string, competencia: string, rotina: string, status: ChecklistStatus | null) => void;
  setChecklistPessoal: (clienteId: string, competencia: string, rotina: string, status: ChecklistStatus | null) => void;
  setChecklistMei: (clienteId: string, competencia: string, rotina: string, status: ChecklistStatus | null) => void;
  resyncAlerts: () => void;
}

// Prefixos reconhecidos pelos sync*Alerts abaixo — cada um só limpa/rebuilda
// os próprios ids, preservando tudo o mais em "others" indefinidamente. Sem
// esse filtro final, qualquer notificação de um tipo que já saiu do código
// (ou veio de localStorage antigo, de antes do Supabase) ficava presa pra
// sempre na lista, sendo recarregada a cada sessão.
const PREFIXOS_ALERTA_CONHECIDOS = [
  "task-alert-",
  "lic-alert-",
  "cert-alert-",
  "fiscal-iss-alert-",
  "reajuste-alert-",
  "doc-alert-",
];

function syncAllAlerts(
  notifications: AppNotification[],
  licencas: Licenca[],
  certificados: Certificado[],
  clients: Client[],
  checklistFiscal: ChecklistEntry[],
  documentos: Documento[],
  tasks: Task[]
): AppNotification[] {
  const atualizadas = syncTaskAlerts(
    syncReajusteAlerts(
      syncDocumentoAlerts(
        syncFiscalAlerts(
          syncCertificadoAlerts(syncLicencaAlerts(notifications, licencas, clients), certificados, clients),
          checklistFiscal,
          clients
        ),
        documentos,
        clients
      ),
      clients
    ),
    tasks,
    clients
  );
  return atualizadas.filter((n) => PREFIXOS_ALERTA_CONHECIDOS.some((p) => n.id.startsWith(p)));
}

// Todos os arrays abaixo começam vazios de propósito, mesmo os que já
// tiveram dados de demonstração (seed) embutidos aqui antes: essa store é
// sempre substituída pelos dados reais do Supabase logo depois do primeiro
// load (useSupabaseTeamSync/useSupabaseFinanceiroSync/etc.), mas nesse
// intervalo — todo F5 — o que estiver aqui aparece na tela antes. Deixar
// dado de demonstração aqui fazia telas como o Início "piscarem" números
// fictícios por uma fração de segundo antes dos reais chegarem.
const initial = {
  team: [] as TeamMember[],
  leads: [] as Lead[],
  clients: [] as Client[],
  tasks: [] as Task[],
  obligations: [] as Obligation[],
  processosSocietarios: [] as ProcessoSocietario[],
  certificados: [] as Certificado[],
  documentos: [] as Documento[],
  pendencias: [] as Pendencia[],
  tiposDocumentoRecorrente: [] as TipoDocumentoRecorrente[],
  enviosMensaisDocumento: [] as EnvioMensalDocumento[],
  anotacoes: [] as Anotacao[],
  timeline: [] as TimelineEvent[],
  notifications: [] as AppNotification[],
  servicosExtras: [] as ServicoExtra[],
  licencas: [] as Licenca[],
  dispensasRotina: [] as DispensaRotina[],
  rotinasDesativadas: [] as RotinaDesativada[],
  regrasVencimentoOverride: {} as Record<string, RegraVencimento>,
  indicacoes: [] as Indicacao[],
  servicosPortfolio: [] as ServicoPortfolio[],
  recebimentos: [] as Recebimento[],
  parcelamentos: [] as Parcelamento[],
  enviosParcelamento: [] as EnvioParcelamento[],
  boletosMensais: [] as BoletoMensal[],
  notasFiscaisMensais: [] as NotaFiscalMensal[],
  faturamentoMensal: [] as FaturamentoMensal[],
  guiasFiscais: [] as GuiaFiscal[],
  tiposObrigacao: [] as TipoObrigacao[],
  contasFinanceirasCliente: [] as ContaFinanceiraCliente[],
  lancamentosFinanceirosCliente: [] as LancamentoFinanceiroCliente[],
  recebimentosParceiro: [] as RecebimentoParceiroMensal[],
  extrasParceiro: [] as ExtraParceiro[],
  pagamentosExtrasParceiro: [] as PagamentoExtraParceiroMensal[],
  checklistContabil: [],
  checklistFiscal: [],
  checklistPessoal: [],
  checklistMei: [],
  permissoes: {},
  permissoesCarregadas: false,
  financeiroCarregado: false,
  auditLog: [] as AuditLogEntry[],
  dadosEscritorio: {
    razaoSocial: "Eleven Contabilidade & Consultoria",
    nomeFantasia: "Eleven",
    cnpj: "",
    email: "contato@somoselevencontabilidade.com",
    site: "",
    telefone: "",
    whatsapp: "",
    instagram: "",
    endereco: "",
    cidade: "",
    estado: "",
    cep: "",
    horarioAtendimento: "Segunda a sexta, 9h às 18h",
  },
  sistemasEscritorio: [],
  senhasPortais: [],
  metaMensalClientes: 5,
  despesasAvulsas: [],
  pagamentosSistemas: [],
  contratosAssinatura: [],
  funcionarios: [],
  convencoesColetivas: [],
  crcRegistroPessoal: {} as CrcRegistroInfo,
  crcRegistroEmpresa: {} as CrcRegistroInfo,
  crcUfs: [] as CrcUfComunicada[],
  crcAnuidades: [] as CrcAnuidade[],
  crcEleicoes: [] as CrcEleicao[],
  crcDeclaracoesCoaf: [] as CrcDeclaracaoCoaf[],
  scriptsDepartamentos: [] as ScriptDepartamento[],
  scripts: [] as Script[],
  conteudoPosts: [] as ConteudoPost[],
};

type ChecklistArrayKey = "checklistFiscal" | "checklistContabil" | "checklistPessoal";

interface RotinaVinculada {
  setor: ChecklistArrayKey;
  rotina: string;
  prefixoId: string;
}

/** Colunas de setores diferentes que representam o mesmo evento real na
 * prática do escritório — ex: o Fiscal "contabiliza os movimentos" e
 * "exporta pro contábil", e é exatamente isso que o Contábil enxerga como
 * "Importar Fiscal"; da mesma forma, "Importar DP" é o mesmo evento visto
 * do lado do Pessoal e do lado do Contábil. Marcar qualquer rotina de um
 * grupo (OK, Dispensada, ou voltando pra Pendente) marca as outras do
 * mesmo grupo automaticamente, nos checklists dos dois setores — ninguém
 * precisa marcar a mesma coisa duas vezes em telas diferentes. */
const GRUPOS_CHECKLIST_VINCULADOS: RotinaVinculada[][] = [
  [
    { setor: "checklistFiscal", rotina: "Contabilizar movimentos", prefixoId: "chkf" },
    { setor: "checklistFiscal", rotina: "Exportar pro contábil", prefixoId: "chkf" },
    { setor: "checklistContabil", rotina: "Importar Fiscal", prefixoId: "chk" },
  ],
  [
    { setor: "checklistPessoal", rotina: "Importar DP", prefixoId: "chkp" },
    { setor: "checklistContabil", rotina: "Importar DP", prefixoId: "chk" },
  ],
];

function alvosChecklistVinculado(setorOrigem: ChecklistArrayKey, rotina: string): RotinaVinculada[] {
  const grupo = GRUPOS_CHECKLIST_VINCULADOS.find((g) => g.some((i) => i.setor === setorOrigem && i.rotina === rotina));
  if (grupo) return grupo;
  const prefixoId = setorOrigem === "checklistFiscal" ? "chkf" : setorOrigem === "checklistPessoal" ? "chkp" : "chk";
  return [{ setor: setorOrigem, rotina, prefixoId }];
}

/** Aplica um status de checklist a todas as rotinas vinculadas (ver
 * GRUPOS_CHECKLIST_VINCULADOS), devolvendo os 3 arrays já atualizados —
 * quando a rotina não faz parte de nenhum grupo, só o próprio array muda,
 * igual ao comportamento de antes dessa ligação existir. */
function aplicarChecklistVinculado(
  s: Pick<AppState, ChecklistArrayKey>,
  setorOrigem: ChecklistArrayKey,
  clienteId: string,
  competencia: string,
  rotina: string,
  status: ChecklistStatus | null
): Pick<AppState, ChecklistArrayKey> {
  let checklistFiscal = s.checklistFiscal;
  let checklistContabil = s.checklistContabil;
  let checklistPessoal = s.checklistPessoal;
  for (const alvo of alvosChecklistVinculado(setorOrigem, rotina)) {
    const arr = alvo.setor === "checklistFiscal" ? checklistFiscal : alvo.setor === "checklistContabil" ? checklistContabil : checklistPessoal;
    const id = `${alvo.prefixoId}-${clienteId}-${competencia}-${alvo.rotina}`;
    const existing = arr.find((e) => e.clienteId === clienteId && e.competencia === competencia && e.rotina === alvo.rotina);
    const next: ChecklistEntry[] = !status
      ? arr.filter((e) => e !== existing)
      : existing
        ? arr.map((e) => (e === existing ? { ...e, status } : e))
        : [...arr, { id, clienteId, competencia, rotina: alvo.rotina, status }];
    if (alvo.setor === "checklistFiscal") checklistFiscal = next;
    else if (alvo.setor === "checklistContabil") checklistContabil = next;
    else checklistPessoal = next;
  }
  return { checklistFiscal, checklistContabil, checklistPessoal };
}

/** Replica no Supabase (push ou delete) cada rotina vinculada afetada —
 * espelha exatamente o que aplicarChecklistVinculado fez no estado local. */
function pushChecklistVinculado(
  setorOrigem: ChecklistArrayKey,
  clienteId: string,
  competencia: string,
  rotina: string,
  status: ChecklistStatus | null
) {
  for (const alvo of alvosChecklistVinculado(setorOrigem, rotina)) {
    const id = `${alvo.prefixoId}-${clienteId}-${competencia}-${alvo.rotina}`;
    if (!status) deleteFinanceiro(alvo.setor, id);
    else pushFinanceiro(alvo.setor, id, clienteId, { id, clienteId, competencia, rotina: alvo.rotina, status });
  }
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      ...initial,

      moveLead: (leadId, stage, autor) => {
        set((s) => ({
          leads: s.leads.map((l) => {
            if (l.id !== leadId) return l;
            const historico = [
              ...l.historico,
              {
                id: `h-${Date.now()}`,
                data: new Date().toISOString().slice(0, 10),
                autor,
                descricao: `Movido de "${l.stage}" para "${stage}"`,
                deStage: l.stage,
                paraStage: stage,
              },
            ];
            return { ...l, stage, historico, dataUltimoContato: new Date().toISOString().slice(0, 10) };
          }),
        }));
        const lead = useAppStore.getState().leads.find((l) => l.id === leadId);
        if (lead) pushFinanceiro("leads", leadId, null, lead);
      },

      addLead: (lead) => {
        set((s) => ({ leads: [lead, ...s.leads] }));
        pushFinanceiro("leads", lead.id, null, lead);
      },
      updateLead: (leadId, patch) => {
        set((s) => ({ leads: s.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)) }));
        const lead = useAppStore.getState().leads.find((l) => l.id === leadId);
        if (lead) pushFinanceiro("leads", leadId, null, lead);
      },
      deleteLead: (leadId) => {
        const lead = useAppStore.getState().leads.find((l) => l.id === leadId);
        set((s) => ({ leads: s.leads.filter((l) => l.id !== leadId) }));
        deleteFinanceiro("leads", leadId);
        if (lead) logAuditoria("Lead excluído", "Comercial", lead.nome);
      },

      updateTask: (taskId, patch) => {
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)) }));
        set((s) => ({ notifications: syncTaskAlerts(s.notifications, s.tasks, s.clients) }));
        const task = useAppStore.getState().tasks.find((t) => t.id === taskId);
        if (task) pushFinanceiro("tasks", taskId, task.clienteId ?? null, task);
      },

      addTask: (task) => {
        set((s) => ({ tasks: [task, ...s.tasks] }));
        set((s) => ({ notifications: syncTaskAlerts(s.notifications, s.tasks, s.clients) }));
        pushFinanceiro("tasks", task.id, task.clienteId ?? null, task);
      },
      deleteTask: (taskId) => {
        const task = useAppStore.getState().tasks.find((t) => t.id === taskId);
        set((s) => ({ tasks: s.tasks.filter((t) => t.id !== taskId) }));
        set((s) => ({ notifications: syncTaskAlerts(s.notifications, s.tasks, s.clients) }));
        deleteFinanceiro("tasks", taskId);
        if (task) logAuditoria("Tarefa excluída", "Tarefas", task.titulo);
      },
      addObligation: (obligation) => {
        set((s) => ({ obligations: [obligation, ...s.obligations] }));
        pushFinanceiro("obligations", obligation.id, obligation.clienteId ?? null, obligation);
      },
      updateObligation: (obligationId, patch) => {
        set((s) => ({ obligations: s.obligations.map((o) => (o.id === obligationId ? { ...o, ...patch } : o)) }));
        const obligation = useAppStore.getState().obligations.find((o) => o.id === obligationId);
        if (obligation) pushFinanceiro("obligations", obligationId, obligation.clienteId ?? null, obligation);
      },
      deleteObligation: (obligationId) => {
        const obligation = useAppStore.getState().obligations.find((o) => o.id === obligationId);
        set((s) => ({ obligations: s.obligations.filter((o) => o.id !== obligationId) }));
        deleteFinanceiro("obligations", obligationId);
        if (obligation) logAuditoria("Obrigação excluída", "Obrigações", `${obligation.tipo} — ${obligation.competencia}`);
      },

      toggleOnboardingItem: (clientId, itemId) => {
        set((s) => ({
          clients: s.clients.map((c) => {
            if (c.id !== clientId) return c;
            const onboarding: OnboardingChecklistItem[] = c.onboarding.map((item) =>
              item.id === itemId
                ? {
                    ...item,
                    concluido: !item.concluido,
                    dataConclusao: !item.concluido ? new Date().toISOString().slice(0, 10) : undefined,
                  }
                : item
            );
            // Assim que o onboarding chega a 100%, o cliente passa sozinho para
            // Ativo — só quando ele ainda estava em Onboarding (não mexe em
            // status definidos manualmente, como Suspenso ou Encerrado).
            const completo = onboarding.length > 0 && onboarding.every((item) => item.concluido);
            const status = completo && c.status === "Onboarding" ? "Ativo" : c.status;
            return { ...c, onboarding, status };
          }),
        }));
        pushCliente(clientId);
      },

      addAnotacao: (nota) => {
        set((s) => ({ anotacoes: [nota, ...s.anotacoes] }));
        pushFinanceiro("anotacoes", nota.id, nota.clienteId, nota);
      },
      addTimelineEvent: (event) => {
        set((s) => ({ timeline: [event, ...s.timeline] }));
        pushFinanceiro("timeline", event.id, event.clienteId, event);
      },

      // Só o "lida" precisa ir pro banco — o resto do alerta é recalculado
      // localmente a partir de dados que já vêm do Supabase.
      markNotificationRead: (id) => {
        set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, lida: true } : n)) }));
        pushFinanceiro("notificacoesLidas", id, null, { id, lida: true });
      },
      markAllNotificationsRead: (viewerId) => {
        // Sem viewerId, marca só os alertas gerais (sem destinatário) — não
        // dá pra silenciar de vez o aviso pessoal de outro colaborador.
        const visivel = (n: AppNotification) => !n.destinatarioId || n.destinatarioId === viewerId;
        set((s) => ({ notifications: s.notifications.map((n) => (visivel(n) ? { ...n, lida: true } : n)) }));
        for (const n of useAppStore.getState().notifications) {
          if (visivel(n)) pushFinanceiro("notificacoesLidas", n.id, null, { id: n.id, lida: true });
        }
      },

      addClient: (client) => {
        set((s) => ({ clients: [client, ...s.clients] }));
        pushCliente(client.id);
        logAuditoria("Cliente cadastrado", "Clientes", client.dados.razaoSocial);
        // Melhor esforço — cria de uma vez a pasta do cliente e as 6
        // subpastas por setor no Drive, mesmo sem Drive conectado o
        // cadastro do cliente não deve travar por isso.
        void fetch("/api/integracoes/google-drive/criar-pastas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clienteId: client.id, clienteNome: client.dados.razaoSocial }),
        }).catch((err) => console.error("Erro ao criar pastas no Drive:", err));
      },
      deleteClient: (clientId) => {
        const clienteExcluido = useAppStore.getState().clients.find((c) => c.id === clientId);
        set((s) => ({
          clients: s.clients.filter((c) => c.id !== clientId),
          tasks: s.tasks.filter((t) => t.clienteId !== clientId),
          obligations: s.obligations.filter((o) => o.clienteId !== clientId),
          processosSocietarios: s.processosSocietarios.filter((p) => p.clienteId !== clientId),
          certificados: s.certificados.filter((c) => c.clienteId !== clientId),
          documentos: s.documentos.filter((d) => d.clienteId !== clientId),
          anotacoes: s.anotacoes.filter((a) => a.clienteId !== clientId),
          timeline: s.timeline.filter((t) => t.clienteId !== clientId),
          servicosExtras: s.servicosExtras.filter((se) => se.clienteId !== clientId),
          licencas: s.licencas.filter((l) => l.clienteId !== clientId),
          dispensasRotina: s.dispensasRotina.filter((d) => d.clienteId !== clientId),
          indicacoes: s.indicacoes.filter((i) => i.clienteId !== clientId),
          boletosMensais: s.boletosMensais.filter((b) => b.clienteId !== clientId),
          recebimentosParceiro: s.recebimentosParceiro.filter((r) => r.clienteId !== clientId),
          checklistContabil: s.checklistContabil.filter((e) => e.clienteId !== clientId),
          checklistFiscal: s.checklistFiscal.filter((e) => e.clienteId !== clientId),
          checklistPessoal: s.checklistPessoal.filter((e) => e.clienteId !== clientId),
          checklistMei: s.checklistMei.filter((e) => e.clienteId !== clientId),
        }));
        deleteFinanceiroPorCliente(clientId);
        if (clienteExcluido) {
          logAuditoria("Cliente excluído", "Clientes", clienteExcluido.dados.razaoSocial);
        }
      },
      updateClientStatus: (clientId, status) => {
        const cliente = useAppStore.getState().clients.find((c) => c.id === clientId);
        set((s) => ({ clients: s.clients.map((c) => (c.id === clientId ? { ...c, status } : c)) }));
        pushCliente(clientId);
        if (cliente) {
          logAuditoria("Status do cliente alterado", "Clientes", `${cliente.dados.razaoSocial}: ${cliente.status} → ${status}`);
        }
      },
      updateClientTags: (clientId, tags) => {
        set((s) => ({ clients: s.clients.map((c) => (c.id === clientId ? { ...c, tags } : c)) }));
        pushCliente(clientId);
      },
      updateTeamMemberClientes: (memberId, clientIds) => {
        set((s) => ({
          team: s.team.map((m) =>
            m.id === memberId
              ? { ...m, clientesVinculados: clientIds, historico: [...(m.historico ?? []), novaHistoricoEntry(s.team, "Empresas vinculadas atualizadas")] }
              : m
          ),
        }));
        void createClient()
          .from("profiles")
          .update({ clientes_vinculados: clientIds })
          .eq("id", memberId)
          .then(({ error }) => error && console.error("Erro ao salvar empresas vinculadas:", error.message));
      },
      // Só otimista — a criação de verdade (usuário de login + linha em
      // profiles) acontece via /api/colaboradores/criar (precisa da secret
      // key, roda no servidor). Essa action só reflete na tela na hora,
      // enquanto o Realtime não confirma o insert vindo do banco.
      addTeamMember: (member) => {
        set((s) => ({
          team: [...s.team, { ...member, historico: [novaHistoricoEntry(s.team, "Cadastro criado")] }],
        }));
        logAuditoria("Colaborador cadastrado", "Equipe", member.nome);
      },
      updateTeamMember: (memberId, patch) => {
        set((s) => ({
          team: s.team.map((m) =>
            m.id === memberId
              ? { ...m, ...patch, historico: [...(m.historico ?? []), novaHistoricoEntry(s.team, "Dados atualizados")] }
              : m
          ),
        }));
        const membroAtualizado = useAppStore.getState().team.find((m) => m.id === memberId);
        if (membroAtualizado) logAuditoria("Colaborador atualizado", "Equipe", membroAtualizado.nome);
        const dbPatch: Record<string, unknown> = {};
        if (patch.nome !== undefined) dbPatch.nome = patch.nome;
        if (patch.email !== undefined) dbPatch.email = patch.email;
        if (patch.celular !== undefined) dbPatch.celular = patch.celular;
        if (patch.perfil !== undefined) dbPatch.perfil = patch.perfil;
        if (patch.departamentos !== undefined) dbPatch.departamentos = patch.departamentos;
        if (patch.avatarColor !== undefined) dbPatch.avatar_color = patch.avatarColor;
        if (patch.ativo !== undefined) dbPatch.ativo = patch.ativo;
        if (patch.clientesVinculados !== undefined) dbPatch.clientes_vinculados = patch.clientesVinculados;
        if (Object.keys(dbPatch).length > 0) {
          void createClient()
            .from("profiles")
            .update(dbPatch)
            .eq("id", memberId)
            .then(({ error }) => error && console.error("Erro ao salvar colaborador:", error.message));
        }
      },
      // Exclui o usuário de login de verdade — precisa da secret key, então
      // só o backend consegue (rota /api/colaboradores/excluir). Aqui só
      // tira da tela na hora; a rota já cuida de apagar em profiles também
      // (cascade), e o Realtime confirma.
      deleteTeamMember: (memberId) => {
        const membroExcluido = useAppStore.getState().team.find((m) => m.id === memberId);
        set((s) => ({ team: s.team.filter((m) => m.id !== memberId) }));
        void fetch("/api/colaboradores/excluir", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: memberId }),
        }).catch((err) => console.error("Erro ao excluir colaborador:", err));
        if (membroExcluido) logAuditoria("Colaborador excluído", "Equipe", membroExcluido.nome);
      },
      updatePermissoes: (patch) => {
        set((s) => ({ permissoes: { ...s.permissoes, ...patch } }));
        const rows = Object.entries(patch)
          .map(([key, allowed]) => {
            const parsed = parsePermissaoKey(key);
            return parsed ? { member_id: parsed.memberId, modulo: parsed.modulo, acao: parsed.acao, allowed } : null;
          })
          .filter((r): r is { member_id: string; modulo: string; acao: string; allowed: boolean } => r !== null);
        if (rows.length > 0) {
          void createClient()
            .from("permissions")
            .upsert(rows, { onConflict: "member_id,modulo,acao" })
            .then(({ error }) => error && console.error("Erro ao salvar permissões:", error.message));
          const membro = useAppStore.getState().team.find((m) => m.id === rows[0].member_id);
          const detalhe = rows.map((r) => `${r.modulo}/${r.acao}: ${r.allowed ? "liberado" : "bloqueado"}`).join(", ");
          logAuditoria("Permissões alteradas", "Equipe", membro ? `${membro.nome} — ${detalhe}` : detalhe);
        }
      },
      setTeamFromSupabase: (team) => set({ team }),
      setPermissoesFromSupabase: (permissoes) => set({ permissoes, permissoesCarregadas: true }),
      setAuditLogFromSupabase: (auditLog) => set({ auditLog }),
      setFinanceiroCarregado: () => set({ financeiroCarregado: true }),
      updateDadosEscritorio: (patch) => {
        set((s) => ({ dadosEscritorio: { ...s.dadosEscritorio, ...patch } }));
        pushFinanceiro("dadosEscritorio", "default", null, useAppStore.getState().dadosEscritorio);
      },
      addSistemaEscritorio: (sistema) => {
        set((s) => ({ sistemasEscritorio: [...s.sistemasEscritorio, sistema] }));
        pushFinanceiro("sistemasEscritorio", sistema.id, null, sistema);
      },
      updateSistemaEscritorio: (id, patch) => {
        set((s) => ({ sistemasEscritorio: s.sistemasEscritorio.map((sis) => (sis.id === id ? { ...sis, ...patch } : sis)) }));
        const sistema = useAppStore.getState().sistemasEscritorio.find((sis) => sis.id === id);
        if (sistema) pushFinanceiro("sistemasEscritorio", id, null, sistema);
      },
      deleteSistemaEscritorio: (id) => {
        const sistema = useAppStore.getState().sistemasEscritorio.find((sis) => sis.id === id);
        set((s) => ({ sistemasEscritorio: s.sistemasEscritorio.filter((sis) => sis.id !== id) }));
        deleteFinanceiro("sistemasEscritorio", id);
        if (sistema) logAuditoria("Sistema excluído", "Dados do Escritório", sistema.nome);
      },
      addSenhaPortal: (senha) => {
        set((s) => ({ senhasPortais: [...s.senhasPortais, senha] }));
        pushFinanceiro("senhasPortais", senha.id, null, senha);
      },
      updateSenhaPortal: (id, patch) => {
        set((s) => ({ senhasPortais: s.senhasPortais.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)) }));
        const senha = useAppStore.getState().senhasPortais.find((sp) => sp.id === id);
        if (senha) pushFinanceiro("senhasPortais", id, null, senha);
      },
      deleteSenhaPortal: (id) => {
        set((s) => ({ senhasPortais: s.senhasPortais.filter((sp) => sp.id !== id) }));
        deleteFinanceiro("senhasPortais", id);
      },
      updateMetaMensalClientes: (valor) => {
        set({ metaMensalClientes: valor });
        pushFinanceiro("metaMensalClientes", "default", null, { valor });
      },
      addDespesaAvulsa: (despesa) => {
        set((s) => ({ despesasAvulsas: [...s.despesasAvulsas, despesa] }));
        pushFinanceiro("despesasAvulsas", despesa.id, null, despesa);
      },
      updateDespesaAvulsa: (id, patch) => {
        set((s) => ({ despesasAvulsas: s.despesasAvulsas.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
        const item = useAppStore.getState().despesasAvulsas.find((d) => d.id === id);
        if (item) pushFinanceiro("despesasAvulsas", id, null, item);
      },
      deleteDespesaAvulsa: (id) => {
        const despesa = useAppStore.getState().despesasAvulsas.find((d) => d.id === id);
        set((s) => ({ despesasAvulsas: s.despesasAvulsas.filter((d) => d.id !== id) }));
        deleteFinanceiro("despesasAvulsas", id);
        if (despesa) logAuditoria("Despesa excluída", "Financeiro", `${despesa.descricao} (${formatCurrency(despesa.valor)})`);
      },
      updatePagamentoSistema: (sistemaId, competencia, patch) => {
        const id = `pagsis-${sistemaId}-${competencia}`;
        set((s) => {
          const existente = s.pagamentosSistemas.find((p) => p.id === id);
          if (existente) {
            return { pagamentosSistemas: s.pagamentosSistemas.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
          }
          return {
            pagamentosSistemas: [...s.pagamentosSistemas, { id, sistemaId, competencia, status: "Em aberto", ...patch }],
          };
        });
        const item = useAppStore.getState().pagamentosSistemas.find((p) => p.id === id);
        if (item) pushFinanceiro("pagamentosSistemas", id, null, item);
      },
      addContratoAssinatura: (contrato) => {
        set((s) => ({ contratosAssinatura: [...s.contratosAssinatura, contrato] }));
        pushFinanceiro("contratosAssinatura", contrato.id, contrato.clienteId, contrato);
      },
      updateContratoAssinatura: (id, patch) => {
        set((s) => ({
          contratosAssinatura: s.contratosAssinatura.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        }));
        const contrato = useAppStore.getState().contratosAssinatura.find((c) => c.id === id);
        if (contrato) pushFinanceiro("contratosAssinatura", id, contrato.clienteId, contrato);
      },
      deleteContratoAssinatura: (id) => {
        const contrato = useAppStore.getState().contratosAssinatura.find((c) => c.id === id);
        set((s) => ({ contratosAssinatura: s.contratosAssinatura.filter((c) => c.id !== id) }));
        deleteFinanceiro("contratosAssinatura", id);
        if (contrato) logAuditoria("Contrato de assinatura excluído", "Clientes", contrato.nomeArquivo);
      },
      addFuncionario: (funcionario) => {
        set((s) => ({ funcionarios: [...s.funcionarios, funcionario] }));
        pushFinanceiro("funcionarios", funcionario.id, funcionario.clienteId, funcionario);
      },
      updateFuncionario: (id, patch) => {
        set((s) => ({ funcionarios: s.funcionarios.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === id);
        if (funcionario) pushFinanceiro("funcionarios", id, funcionario.clienteId, funcionario);
      },
      deleteFuncionario: (id) => {
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === id);
        set((s) => ({ funcionarios: s.funcionarios.filter((f) => f.id !== id) }));
        deleteFinanceiro("funcionarios", id);
        if (funcionario) logAuditoria("Funcionário excluído", "Departamento Pessoal", funcionario.nome);
      },
      addConvencaoColetiva: (convencao) => {
        set((s) => ({ convencoesColetivas: [convencao, ...s.convencoesColetivas] }));
        pushFinanceiro("convencoesColetivas", convencao.id, null, convencao);
      },
      updateConvencaoColetiva: (id, patch) => {
        set((s) => ({ convencoesColetivas: s.convencoesColetivas.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
        const convencao = useAppStore.getState().convencoesColetivas.find((c) => c.id === id);
        if (convencao) pushFinanceiro("convencoesColetivas", id, null, convencao);
      },
      deleteConvencaoColetiva: (id) => {
        set((s) => ({ convencoesColetivas: s.convencoesColetivas.filter((c) => c.id !== id) }));
        deleteFinanceiro("convencoesColetivas", id);
      },
      updateCrcRegistro: (tipo, patch) => {
        if (tipo === "pessoal") {
          set((s) => ({ crcRegistroPessoal: { ...s.crcRegistroPessoal, ...patch } }));
          pushFinanceiro("crcRegistroPessoal", "default", null, useAppStore.getState().crcRegistroPessoal);
        } else {
          set((s) => ({ crcRegistroEmpresa: { ...s.crcRegistroEmpresa, ...patch } }));
          pushFinanceiro("crcRegistroEmpresa", "default", null, useAppStore.getState().crcRegistroEmpresa);
        }
      },
      addCrcUf: (uf) => {
        set((s) => ({ crcUfs: [...s.crcUfs, uf] }));
        pushFinanceiro("crcUfs", uf.id, null, uf);
      },
      updateCrcUf: (id, patch) => {
        set((s) => ({ crcUfs: s.crcUfs.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));
        const uf = useAppStore.getState().crcUfs.find((u) => u.id === id);
        if (uf) pushFinanceiro("crcUfs", id, null, uf);
      },
      deleteCrcUf: (id) => {
        set((s) => ({ crcUfs: s.crcUfs.filter((u) => u.id !== id) }));
        deleteFinanceiro("crcUfs", id);
      },
      addCrcAnuidade: (anuidade) => {
        set((s) => ({ crcAnuidades: [...s.crcAnuidades, anuidade] }));
        pushFinanceiro("crcAnuidades", anuidade.id, null, anuidade);
      },
      updateCrcAnuidade: (id, patch) => {
        set((s) => ({ crcAnuidades: s.crcAnuidades.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));
        const anuidade = useAppStore.getState().crcAnuidades.find((a) => a.id === id);
        if (anuidade) pushFinanceiro("crcAnuidades", id, null, anuidade);
      },
      deleteCrcAnuidade: (id) => {
        set((s) => ({ crcAnuidades: s.crcAnuidades.filter((a) => a.id !== id) }));
        deleteFinanceiro("crcAnuidades", id);
      },
      addCrcEleicao: (eleicao) => {
        set((s) => ({ crcEleicoes: [...s.crcEleicoes, eleicao] }));
        pushFinanceiro("crcEleicoes", eleicao.id, null, eleicao);
      },
      deleteCrcEleicao: (id) => {
        set((s) => ({ crcEleicoes: s.crcEleicoes.filter((e) => e.id !== id) }));
        deleteFinanceiro("crcEleicoes", id);
      },
      addCrcDeclaracaoCoaf: (declaracao) => {
        set((s) => ({ crcDeclaracoesCoaf: [...s.crcDeclaracoesCoaf, declaracao] }));
        pushFinanceiro("crcDeclaracoesCoaf", declaracao.id, null, declaracao);
      },
      updateCrcDeclaracaoCoaf: (id, patch) => {
        set((s) => ({ crcDeclaracoesCoaf: s.crcDeclaracoesCoaf.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
        const declaracao = useAppStore.getState().crcDeclaracoesCoaf.find((d) => d.id === id);
        if (declaracao) pushFinanceiro("crcDeclaracoesCoaf", id, null, declaracao);
      },
      deleteCrcDeclaracaoCoaf: (id) => {
        set((s) => ({ crcDeclaracoesCoaf: s.crcDeclaracoesCoaf.filter((d) => d.id !== id) }));
        deleteFinanceiro("crcDeclaracoesCoaf", id);
      },
      addScriptDepartamento: (departamento) => {
        set((s) => ({ scriptsDepartamentos: [...s.scriptsDepartamentos, departamento] }));
        pushFinanceiro("scriptsDepartamentos", departamento.id, null, departamento);
      },
      updateScriptDepartamento: (id, patch) => {
        set((s) => ({
          scriptsDepartamentos: s.scriptsDepartamentos.map((d) => (d.id === id ? { ...d, ...patch } : d)),
        }));
        const departamento = useAppStore.getState().scriptsDepartamentos.find((d) => d.id === id);
        if (departamento) pushFinanceiro("scriptsDepartamentos", id, null, departamento);
      },
      deleteScriptDepartamento: (id) => {
        const scriptsDoDepartamento = useAppStore.getState().scripts.filter((sc) => sc.departamentoId === id);
        set((s) => ({
          scriptsDepartamentos: s.scriptsDepartamentos.filter((d) => d.id !== id),
          scripts: s.scripts.filter((sc) => sc.departamentoId !== id),
        }));
        deleteFinanceiro("scriptsDepartamentos", id);
        for (const sc of scriptsDoDepartamento) deleteFinanceiro("scripts", sc.id);
      },
      addScript: (script) => {
        set((s) => ({ scripts: [...s.scripts, script] }));
        pushFinanceiro("scripts", script.id, null, script);
      },
      updateScript: (id, patch) => {
        set((s) => ({ scripts: s.scripts.map((sc) => (sc.id === id ? { ...sc, ...patch } : sc)) }));
        const script = useAppStore.getState().scripts.find((sc) => sc.id === id);
        if (script) pushFinanceiro("scripts", id, null, script);
      },
      deleteScript: (id) => {
        set((s) => ({ scripts: s.scripts.filter((sc) => sc.id !== id) }));
        deleteFinanceiro("scripts", id);
      },
      addConteudoPost: (post) => {
        set((s) => ({ conteudoPosts: [...s.conteudoPosts, post] }));
        pushFinanceiro("conteudoPosts", post.id, null, post);
      },
      updateConteudoPost: (id, patch) => {
        set((s) => ({ conteudoPosts: s.conteudoPosts.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
        const post = useAppStore.getState().conteudoPosts.find((p) => p.id === id);
        if (post) pushFinanceiro("conteudoPosts", id, null, post);
      },
      deleteConteudoPost: (id) => {
        set((s) => ({ conteudoPosts: s.conteudoPosts.filter((p) => p.id !== id) }));
        deleteFinanceiro("conteudoPosts", id);
      },
      confirmarPeriodoFerias: (funcionarioId) => {
        set((s) => ({
          funcionarios: s.funcionarios.map((f) => {
            if (f.id !== funcionarioId || !f.feriasProgramadasInicio || !f.feriasProgramadasFim) return f;
            const { indice, periodoInicio, periodoFim } = periodoAtivo(f);
            const registro: FeriasRegistro = {
              indice,
              periodoInicio,
              periodoFim,
              feriasInicio: f.feriasProgramadasInicio,
              feriasFim: f.feriasProgramadasFim,
            };
            return {
              ...f,
              historicoFerias: [...f.historicoFerias, registro],
              feriasProgramadasInicio: undefined,
              feriasProgramadasFim: undefined,
            };
          }),
        }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === funcionarioId);
        if (funcionario) pushFinanceiro("funcionarios", funcionarioId, funcionario.clienteId, funcionario);
      },
      /** Desfaz a última confirmação de férias (ex: confirmada no período
       * aquisitivo errado por engano) — tira o último registro de
       * historicoFerias e devolve as datas pra "férias programadas", pra
       * conferir e confirmar de novo certo. Só mexe no último porque o
       * período ativo é sempre calculado por historicoFerias.length (ver
       * periodoAtivo em lib/ferias.ts): remover um registro do meio
       * deixaria os índices seguintes incoerentes. */
      desfazerUltimoPeriodoFerias: (funcionarioId) => {
        set((s) => ({
          funcionarios: s.funcionarios.map((f) => {
            if (f.id !== funcionarioId || f.historicoFerias.length === 0) return f;
            const ultimo = f.historicoFerias[f.historicoFerias.length - 1];
            return {
              ...f,
              historicoFerias: f.historicoFerias.slice(0, -1),
              feriasProgramadasInicio: ultimo.feriasInicio,
              feriasProgramadasFim: ultimo.feriasFim,
            };
          }),
        }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === funcionarioId);
        if (funcionario) pushFinanceiro("funcionarios", funcionarioId, funcionario.clienteId, funcionario);
      },
      /** Insere um período aquisitivo mais antigo no INÍCIO do histórico —
       * usado quando se descobre (ex: comparando com o eSocial) que faltam
       * períodos de anos anteriores que nunca foram lançados no sistema
       * (bem comum em quem só passou a registrar férias regularmente depois
       * de alguns anos). Como cada período aquisitivo depende de quantos
       * vieram antes dele (ver periodoAtivo em lib/ferias.ts), inserir um no
       * início recalcula o período aquisitivo (não o gozo, que já foi
       * registrado de verdade) de TODOS os que já existiam, pra continuarem
       * corretos. O novo período nasce sem data de gozo — preencha pelo
       * campo editável do histórico (ou deixe em branco se a férias
       * daquele período nunca foi tirada). */
      adicionarHistoricoFeriasAntigo: (funcionarioId) => {
        set((s) => ({
          funcionarios: s.funcionarios.map((f) => {
            if (f.id !== funcionarioId) return f;
            const comNovo: FeriasRegistro[] = [
              { indice: 0, periodoInicio: "", periodoFim: "", feriasInicio: "", feriasFim: "" },
              ...f.historicoFerias,
            ];
            const historicoFerias = comNovo.map((r, i) => {
              const { periodoInicio, periodoFim } = periodoAtivo({ dataAdmissao: f.dataAdmissao, historicoFerias: new Array(i) });
              return { ...r, indice: i, periodoInicio, periodoFim };
            });
            return { ...f, historicoFerias };
          }),
        }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === funcionarioId);
        if (funcionario) pushFinanceiro("funcionarios", funcionarioId, funcionario.clienteId, funcionario);
      },
      /** Edita um registro específico do histórico de férias (pela posição
       * no array) — usado pra corrigir/preencher a data de gozo de um
       * período inserido com adicionarHistoricoFeriasAntigo, ou pra ajustar
       * um registro já existente que foi lançado errado. */
      editarHistoricoFeriasEntry: (funcionarioId, posicao, patch) => {
        set((s) => ({
          funcionarios: s.funcionarios.map((f) => {
            if (f.id !== funcionarioId) return f;
            const historicoFerias = f.historicoFerias.map((r, i) => (i === posicao ? { ...r, ...patch } : r));
            return { ...f, historicoFerias };
          }),
        }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === funcionarioId);
        if (funcionario) pushFinanceiro("funcionarios", funcionarioId, funcionario.clienteId, funcionario);
      },
      updateDecimo13: (funcionarioId, ano, patch) => {
        set((s) => ({
          funcionarios: s.funcionarios.map((f) => {
            if (f.id !== funcionarioId) return f;
            const existente = f.decimosTerceiros.find((d) => d.ano === ano);
            const decimosTerceiros = existente
              ? f.decimosTerceiros.map((d) => (d.ano === ano ? { ...d, ...patch } : d))
              : [...f.decimosTerceiros, { ano, primeiraParcelaPaga: false, segundaParcelaPaga: false, ...patch }];
            return { ...f, decimosTerceiros };
          }),
        }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === funcionarioId);
        if (funcionario) pushFinanceiro("funcionarios", funcionarioId, funcionario.clienteId, funcionario);
      },
      iniciarRescisao: (funcionarioId, dataDesligamento, motivo) => {
        set((s) => ({
          funcionarios: s.funcionarios.map((f) =>
            f.id === funcionarioId
              ? {
                  ...f,
                  ativo: false,
                  rescisao: {
                    dataDesligamento,
                    motivo,
                    checklist: RESCISAO_CHECKLIST.map((label, i) => ({ id: `resc-${funcionarioId}-${i}`, label, concluido: false })),
                  },
                }
              : f
          ),
        }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === funcionarioId);
        if (funcionario) pushFinanceiro("funcionarios", funcionarioId, funcionario.clienteId, funcionario);
      },
      toggleRescisaoItem: (funcionarioId, itemId) => {
        set((s) => ({
          funcionarios: s.funcionarios.map((f) => {
            if (f.id !== funcionarioId || !f.rescisao) return f;
            const checklist = f.rescisao.checklist.map((item: RescisaoChecklistItem) =>
              item.id === itemId ? { ...item, concluido: !item.concluido } : item
            );
            return { ...f, rescisao: { ...f.rescisao, checklist } };
          }),
        }));
        const funcionario = useAppStore.getState().funcionarios.find((f) => f.id === funcionarioId);
        if (funcionario) pushFinanceiro("funcionarios", funcionarioId, funcionario.clienteId, funcionario);
      },
      updateClientDados: (clientId, patch) => {
        set((s) => ({
          clients: s.clients.map((c) => (c.id === clientId ? { ...c, dados: { ...c.dados, ...patch } } : c)),
        }));
        pushCliente(clientId);
      },
      // Atualiza dados cadastrais + segmento numa única `set()`/`pushCliente()` —
      // fazer em duas actions separadas (dois `set()` + dois pushes independentes
      // pro mesmo registro) cria uma corrida: o primeiro push ainda carrega o
      // segmento antigo, e se a resposta dele chegar depois do segundo (que já
      // tem o valor novo), ele sobrescreve o save de volta pro valor antigo.
      salvarCadastroCliente: (clientId, patch, segmento) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId
              ? {
                  ...c,
                  dados: { ...c.dados, ...patch },
                  segmento,
                  // Cliente de parceiro sempre paga via PIX (controlado em
                  // Parceiros, fora do fluxo de boleto) — marcando aqui
                  // evita cadastro desatualizado dizendo outra forma.
                  financeiro: patch.clienteParceiro
                    ? { ...c.financeiro, formaPagamento: "PIX" }
                    : c.financeiro,
                }
              : c
          ),
        }));
        pushCliente(clientId);
      },
      marcarClientesParceiro: (clientIds, nomeParceiro, setoresAtendidos) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            clientIds.includes(c.id)
              ? {
                  ...c,
                  dados: { ...c.dados, clienteParceiro: true, nomeParceiro, setoresAtendidos },
                  financeiro: { ...c.financeiro, formaPagamento: "PIX" },
                }
              : c
          ),
        }));
        for (const clientId of clientIds) pushCliente(clientId);
      },
      updateClientResponsaveis: (clientId, patch) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId ? { ...c, responsaveis: { ...c.responsaveis, ...patch } } : c
          ),
        }));
        pushCliente(clientId);
      },

      addSocio: (clientId, socio) => {
        set((s) => ({
          clients: s.clients.map((c) => (c.id === clientId ? { ...c, socios: [socio, ...c.socios] } : c)),
        }));
        pushCliente(clientId);
      },
      updateSocio: (clientId, socioId, patch) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId
              ? { ...c, socios: c.socios.map((so) => (so.id === socioId ? { ...so, ...patch } : so)) }
              : c
          ),
        }));
        pushCliente(clientId);
      },
      deleteSocio: (clientId, socioId) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId ? { ...c, socios: c.socios.filter((so) => so.id !== socioId) } : c
          ),
        }));
        pushCliente(clientId);
      },

      addContato: (clientId, contato) => {
        set((s) => ({
          clients: s.clients.map((c) => (c.id === clientId ? { ...c, contatos: [contato, ...c.contatos] } : c)),
        }));
        pushCliente(clientId);
      },
      updateContato: (clientId, contatoId, patch) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId
              ? { ...c, contatos: c.contatos.map((co) => (co.id === contatoId ? { ...co, ...patch } : co)) }
              : c
          ),
        }));
        pushCliente(clientId);
      },
      deleteContato: (clientId, contatoId) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId ? { ...c, contatos: c.contatos.filter((co) => co.id !== contatoId) } : c
          ),
        }));
        pushCliente(clientId);
      },

      updateFinanceiroCliente: (clientId, patch) => {
        const before = useAppStore.getState().clients.find((c) => c.id === clientId);
        // Cliente de parceiro: o valor mensal alimenta direto o "Histórico de
        // honorários" (e o MRR de parceiros) pra toda competência que ainda
        // não tem um valor próprio travado — ao trocar o valor mensal,
        // congela o valor ANTIGO nas competências passadas (antes do mês
        // real atual) antes de aplicar o novo, pra não retroagir meses já
        // fechados.
        if (before?.dados.clienteParceiro && patch.valorMensal !== undefined && patch.valorMensal !== before.financeiro.valorMensal) {
          const inicio = before.financeiro.inicioObrigacoes || before.financeiro.inicioContrato;
          const hoje = new Date();
          const mesAtualReal = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
          if (inicio) {
            const competenciasPassadas = competenciasEntre(inicio.slice(0, 7), mesAtualReal).filter((c) => c < mesAtualReal);
            const recebimentosAtuais = useAppStore.getState().recebimentosParceiro;
            for (const competencia of competenciasPassadas) {
              const id = `parc-${clientId}-${competencia}`;
              const existente = recebimentosAtuais.find((r) => r.id === id);
              if (existente?.valor !== undefined) continue;
              useAppStore.getState().updateRecebimentoParceiro(clientId, competencia, { valor: before.financeiro.valorMensal });
            }
          }
        }
        set((s) => ({
          clients: s.clients.map((c) => (c.id === clientId ? { ...c, financeiro: { ...c.financeiro, ...patch } } : c)),
        }));
        pushCliente(clientId);
        if (before && patch.valorMensal !== undefined && patch.valorMensal !== before.financeiro.valorMensal) {
          logAuditoria(
            "Honorário do cliente alterado",
            "Clientes",
            `${before.dados.razaoSocial}: ${formatCurrency(before.financeiro.valorMensal)} → ${formatCurrency(patch.valorMensal)}`
          );
        }
      },

      addHistoricoCliente: (clientId, entry) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId ? { ...c, historicoFinanceiro: [entry, ...c.historicoFinanceiro] } : c
          ),
        }));
        pushCliente(clientId);
      },
      updateHistoricoCliente: (clientId, entryId, patch) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId
              ? {
                  ...c,
                  historicoFinanceiro: c.historicoFinanceiro.map((h) => (h.id === entryId ? { ...h, ...patch } : h)),
                }
              : c
          ),
        }));
        pushCliente(clientId);
      },
      deleteHistoricoCliente: (clientId, entryId) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId
              ? { ...c, historicoFinanceiro: c.historicoFinanceiro.filter((h) => h.id !== entryId) }
              : c
          ),
        }));
        pushCliente(clientId);
      },

      // Otimista — o registro de verdade em `documents` já foi feito por
      // /api/documentos/upload (que também cuida do envio pro Drive); aqui
      // só reflete na tela na hora, enquanto o Realtime não confirma.
      addDocumento: (doc) => set((s) => ({ documentos: [doc, ...s.documentos] })),
      // Some da tela na hora; a exclusão de verdade (linha em `documents` +
      // arquivo no Drive) acontece em /api/documentos/excluir.
      deleteDocumento: (id) => {
        const documento = useAppStore.getState().documentos.find((d) => d.id === id);
        set((s) => ({ documentos: s.documentos.filter((d) => d.id !== id) }));
        void fetch("/api/documentos/excluir", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        }).catch((err) => console.error("Erro ao excluir documento:", err));
        if (documento) logAuditoria("Documento excluído", "Documentos", documento.nome);
      },
      setDocumentosFromSupabase: (documentos) =>
        set((s) => ({ documentos, notifications: syncDocumentoAlerts(s.notifications, documentos, s.clients) })),
      addPendencia: (pendencia) => {
        set((s) => ({ pendencias: [pendencia, ...s.pendencias] }));
        void createClient()
          .from("pendencias")
          .insert({
            id: pendencia.id,
            cliente_id: pendencia.clienteId,
            titulo: pendencia.titulo,
            tipo: pendencia.tipo,
            prazo: pendencia.prazo || null,
            status: pendencia.status,
            responsavel_id: pendencia.responsavelId || null,
          })
          .then(({ error }) => error && console.error("Erro ao salvar pendência:", error.message));
      },
      updatePendencia: (id, patch) => {
        set((s) => ({ pendencias: s.pendencias.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
        const dbPatch: Record<string, unknown> = {};
        if (patch.titulo !== undefined) dbPatch.titulo = patch.titulo;
        if (patch.tipo !== undefined) dbPatch.tipo = patch.tipo;
        if (patch.prazo !== undefined) dbPatch.prazo = patch.prazo || null;
        if (patch.status !== undefined) dbPatch.status = patch.status;
        if (Object.keys(dbPatch).length > 0) {
          void createClient()
            .from("pendencias")
            .update(dbPatch)
            .eq("id", id)
            .then(({ error }) => error && console.error("Erro ao atualizar pendência:", error.message));
        }
      },
      deletePendencia: (id) => {
        set((s) => ({ pendencias: s.pendencias.filter((p) => p.id !== id) }));
        void createClient()
          .from("pendencias")
          .delete()
          .eq("id", id)
          .then(({ error }) => error && console.error("Erro ao excluir pendência:", error.message));
      },
      setPendenciasFromSupabase: (pendencias) => set({ pendencias }),
      addTipoDocumentoRecorrente: (tipo) => {
        set((s) => ({ tiposDocumentoRecorrente: [...s.tiposDocumentoRecorrente, tipo] }));
        void createClient()
          .from("tipos_documento_recorrente")
          .insert({ id: tipo.id, cliente_id: tipo.clienteId, nome: tipo.nome, ativo: tipo.ativo, categoria: tipo.categoria ?? null })
          .then(({ error }) => error && console.error("Erro ao salvar tipo de documento recorrente:", error.message));
      },
      updateTipoDocumentoRecorrente: (id, patch) => {
        set((s) => ({
          tiposDocumentoRecorrente: s.tiposDocumentoRecorrente.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }));
        const dbPatch: Record<string, unknown> = {};
        if (patch.nome !== undefined) dbPatch.nome = patch.nome;
        if (patch.ativo !== undefined) dbPatch.ativo = patch.ativo;
        if (patch.categoria !== undefined) dbPatch.categoria = patch.categoria ?? null;
        if (Object.keys(dbPatch).length > 0) {
          void createClient()
            .from("tipos_documento_recorrente")
            .update(dbPatch)
            .eq("id", id)
            .then(({ error }) => error && console.error("Erro ao atualizar tipo de documento recorrente:", error.message));
        }
      },
      deleteTipoDocumentoRecorrente: (id) => {
        set((s) => ({ tiposDocumentoRecorrente: s.tiposDocumentoRecorrente.filter((t) => t.id !== id) }));
        void createClient()
          .from("tipos_documento_recorrente")
          .delete()
          .eq("id", id)
          .then(({ error }) => error && console.error("Erro ao excluir tipo de documento recorrente:", error.message));
      },
      setTiposDocumentoRecorrenteFromSupabase: (tiposDocumentoRecorrente) => set({ tiposDocumentoRecorrente }),
      // Passa pelo backend (rota /api/documentos/envio-mensal) porque quem
      // chama isso é, em regra, o Portal do Cliente — sem sessão Supabase
      // Auth, então não passaria pela RLS de uma escrita direta daqui.
      setEnvioMensal: (clienteId, tipoId, competencia, status, documentoId) => {
        const id = `${tipoId}-${competencia}`;
        set((s) => {
          const existe = s.enviosMensaisDocumento.some((e) => e.id === id);
          const envio: EnvioMensalDocumento = { id, clienteId, tipoId, competencia, status, documentoId };
          return {
            enviosMensaisDocumento: existe
              ? s.enviosMensaisDocumento.map((e) => (e.id === id ? envio : e))
              : [...s.enviosMensaisDocumento, envio],
          };
        });
        void fetch("/api/documentos/envio-mensal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clienteId, tipoId, competencia, status, documentoId }),
        }).catch((err) => console.error("Erro ao salvar envio mensal:", err));
      },
      setEnviosMensaisDocumentoFromSupabase: (enviosMensaisDocumento) => set({ enviosMensaisDocumento }),
      setClientsFromSupabase: (clients) => set({ clients: clients.map(normalizarOnboarding) }),
      setRecebimentosFromSupabase: (recebimentos) => set({ recebimentos }),
      setParcelamentosFromSupabase: (parcelamentos) => set({ parcelamentos }),
      setEnviosParcelamentoFromSupabase: (enviosParcelamento) => set({ enviosParcelamento }),
      setBoletosMensaisFromSupabase: (boletosMensais) => set({ boletosMensais }),
      setNotasFiscaisMensaisFromSupabase: (notasFiscaisMensais) => set({ notasFiscaisMensais }),
      setFaturamentoMensalFromSupabase: (faturamentoMensal) => set({ faturamentoMensal }),
      setGuiasFiscaisFromSupabase: (guiasFiscais) => set({ guiasFiscais }),
      setTiposObrigacaoFromSupabase: (tiposObrigacao) => set({ tiposObrigacao }),
      setContasFinanceirasClienteFromSupabase: (contasFinanceirasCliente) => set({ contasFinanceirasCliente }),
      setLancamentosFinanceirosClienteFromSupabase: (lancamentosFinanceirosCliente) => set({ lancamentosFinanceirosCliente }),
      setRecebimentosParceiroFromSupabase: (recebimentosParceiro) => set({ recebimentosParceiro }),
      setExtrasParceiroFromSupabase: (extrasParceiro) => set({ extrasParceiro }),
      setPagamentosExtrasParceiroFromSupabase: (pagamentosExtrasParceiro) => set({ pagamentosExtrasParceiro }),
      setDespesasAvulsasFromSupabase: (despesasAvulsas) => set({ despesasAvulsas }),
      setPagamentosSistemasFromSupabase: (pagamentosSistemas) => set({ pagamentosSistemas }),
      setLeadsFromSupabase: (leads) => set({ leads }),
      setTasksFromSupabase: (tasks) =>
        set((s) => ({ tasks, notifications: syncTaskAlerts(s.notifications, tasks, s.clients) })),
      setObligationsFromSupabase: (obligations) => set({ obligations }),
      setProcessosSocietariosFromSupabase: (processosSocietarios) => set({ processosSocietarios }),
      setCertificadosFromSupabase: (certificados) =>
        set((s) => ({ certificados, notifications: syncCertificadoAlerts(s.notifications, certificados, s.clients) })),
      setAnotacoesFromSupabase: (anotacoes) => set({ anotacoes }),
      setTimelineFromSupabase: (timeline) => set({ timeline }),
      setServicosExtrasFromSupabase: (servicosExtras) => set({ servicosExtras }),
      setLicencasFromSupabase: (licencas) =>
        set((s) => ({ licencas, notifications: syncLicencaAlerts(s.notifications, licencas, s.clients) })),
      setDispensasRotinaFromSupabase: (dispensasRotina) => set({ dispensasRotina }),
      setRotinasDesativadasFromSupabase: (rotinasDesativadas) => set({ rotinasDesativadas }),
      setRegrasVencimentoOverrideFromSupabase: (regrasVencimentoOverride) => set({ regrasVencimentoOverride }),
      setIndicacoesFromSupabase: (indicacoes) => set({ indicacoes }),
      setServicosPortfolioFromSupabase: (servicosPortfolio) => set({ servicosPortfolio }),
      setChecklistContabilFromSupabase: (checklistContabil) => set({ checklistContabil }),
      setChecklistFiscalFromSupabase: (checklistFiscal) =>
        set((s) => ({ checklistFiscal, notifications: syncFiscalAlerts(s.notifications, checklistFiscal, s.clients) })),
      setChecklistPessoalFromSupabase: (checklistPessoal) => set({ checklistPessoal }),
      setChecklistMeiFromSupabase: (checklistMei) => set({ checklistMei }),
      setSistemasEscritorioFromSupabase: (sistemasEscritorio) => set({ sistemasEscritorio }),
      setSenhasPortaisFromSupabase: (senhasPortais) => set({ senhasPortais }),
      setDadosEscritorioFromSupabase: (dadosEscritorio) => set({ dadosEscritorio }),
      setMetaMensalClientesFromSupabase: (metaMensalClientes) => set({ metaMensalClientes }),
      setContratosAssinaturaFromSupabase: (contratosAssinatura) => set({ contratosAssinatura }),
      setFuncionariosFromSupabase: (funcionarios) => set({ funcionarios }),
      setConvencoesColetivasFromSupabase: (convencoesColetivas) => set({ convencoesColetivas }),
      setCrcRegistroPessoalFromSupabase: (crcRegistroPessoal) => set({ crcRegistroPessoal }),
      setCrcRegistroEmpresaFromSupabase: (crcRegistroEmpresa) => set({ crcRegistroEmpresa }),
      setCrcUfsFromSupabase: (crcUfs) => set({ crcUfs }),
      setCrcAnuidadesFromSupabase: (crcAnuidades) => set({ crcAnuidades }),
      setCrcEleicoesFromSupabase: (crcEleicoes) => set({ crcEleicoes }),
      setCrcDeclaracoesCoafFromSupabase: (crcDeclaracoesCoaf) => set({ crcDeclaracoesCoaf }),
      setScriptsDepartamentosFromSupabase: (scriptsDepartamentos) => set({ scriptsDepartamentos }),
      setScriptsFromSupabase: (scripts) => set({ scripts }),
      setConteudoPostsFromSupabase: (conteudoPosts) => set({ conteudoPosts }),
      applyNotificationsLidas: (idsLidos) =>
        set((s) => {
          const lidos = new Set(idsLidos);
          return { notifications: s.notifications.map((n) => (lidos.has(n.id) ? { ...n, lida: true } : n)) };
        }),

      addProcessoSocietario: (processo) => {
        set((s) => ({ processosSocietarios: [processo, ...s.processosSocietarios] }));
        pushFinanceiro("processosSocietarios", processo.id, processo.clienteId ?? null, processo);
      },

      updateProcessoSocietario: (id, patch) => {
        set((s) => ({
          processosSocietarios: s.processosSocietarios.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        }));
        const processo = useAppStore.getState().processosSocietarios.find((p) => p.id === id);
        if (processo) pushFinanceiro("processosSocietarios", id, processo.clienteId ?? null, processo);
      },

      deleteProcessoSocietario: (id) => {
        const processo = useAppStore.getState().processosSocietarios.find((p) => p.id === id);
        set((s) => ({ processosSocietarios: s.processosSocietarios.filter((p) => p.id !== id) }));
        deleteFinanceiro("processosSocietarios", id);
        if (processo) logAuditoria("Processo societário excluído", "Societário", processo.tipoServico);
      },

      addEtapaProcesso: (processoId, etapa) => {
        set((s) => ({
          processosSocietarios: s.processosSocietarios.map((p) =>
            p.id === processoId ? { ...p, etapas: [...(p.etapas ?? []), etapa] } : p
          ),
        }));
        const processo = useAppStore.getState().processosSocietarios.find((p) => p.id === processoId);
        if (processo) pushFinanceiro("processosSocietarios", processoId, processo.clienteId ?? null, processo);
      },

      setEtapaStatus: (processoId, etapaId, status) => {
        set((s) => ({
          processosSocietarios: s.processosSocietarios.map((p) => {
            if (p.id !== processoId) return p;
            const etapas = (p.etapas ?? []).map((e) => (e.id === etapaId ? { ...e, status } : e));
            // Checklist 100% completo (toda etapa OK ou Dispensada) finaliza o
            // processo sozinho — sem isso, "Concluídos" e "Tempo médio" (que só
            // olham status === "Finalizado") nunca enxergavam um processo com
            // todas as etapas feitas, a não ser que alguém trocasse o campo
            // Status à parte, manualmente, depois de já ter marcado tudo.
            const todasConcluidas = etapas.length > 0 && etapas.every((e) => e.status === "OK" || e.status === "Dispensada");
            if (todasConcluidas && p.status !== "Finalizado") {
              return { ...p, etapas, status: "Finalizado", dataConclusao: p.dataConclusao ?? new Date().toISOString().slice(0, 10) };
            }
            return { ...p, etapas };
          }),
        }));
        const processo = useAppStore.getState().processosSocietarios.find((p) => p.id === processoId);
        if (processo) pushFinanceiro("processosSocietarios", processoId, processo.clienteId ?? null, processo);
      },

      deleteEtapaProcesso: (processoId, etapaId) => {
        set((s) => ({
          processosSocietarios: s.processosSocietarios.map((p) => {
            if (p.id !== processoId) return p;
            const etapas = (p.etapas ?? []).filter((e) => e.id !== etapaId);
            // Mesma regra de setEtapaStatus: excluir a última etapa pendente
            // também pode deixar o checklist 100% completo.
            const todasConcluidas = etapas.length > 0 && etapas.every((e) => e.status === "OK" || e.status === "Dispensada");
            if (todasConcluidas && p.status !== "Finalizado") {
              return { ...p, etapas, status: "Finalizado", dataConclusao: p.dataConclusao ?? new Date().toISOString().slice(0, 10) };
            }
            return { ...p, etapas };
          }),
        }));
        const processo = useAppStore.getState().processosSocietarios.find((p) => p.id === processoId);
        if (processo) pushFinanceiro("processosSocietarios", processoId, processo.clienteId ?? null, processo);
      },

      addCertificado: (certificado) => {
        set((s) => {
          const certificados = [certificado, ...s.certificados];
          return { certificados, notifications: syncCertificadoAlerts(s.notifications, certificados, s.clients) };
        });
        pushFinanceiro("certificados", certificado.id, certificado.clienteId, certificado);
      },

      updateCertificado: (id, patch) => {
        set((s) => {
          const certificados = s.certificados.map((c) => (c.id === id ? { ...c, ...patch } : c));
          return { certificados, notifications: syncCertificadoAlerts(s.notifications, certificados, s.clients) };
        });
        const certificado = useAppStore.getState().certificados.find((c) => c.id === id);
        if (certificado) pushFinanceiro("certificados", id, certificado.clienteId, certificado);
      },

      deleteCertificado: (id) => {
        set((s) => {
          const certificados = s.certificados.filter((c) => c.id !== id);
          return { certificados, notifications: syncCertificadoAlerts(s.notifications, certificados, s.clients) };
        });
        deleteFinanceiro("certificados", id);
      },

      addRecebimento: (entry) => {
        set((s) => ({ recebimentos: [entry, ...s.recebimentos] }));
        pushFinanceiro("recebimentos", entry.id, null, entry);
      },
      updateRecebimento: (id, patch) => {
        set((s) => ({ recebimentos: s.recebimentos.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
        const item = useAppStore.getState().recebimentos.find((r) => r.id === id);
        if (item) pushFinanceiro("recebimentos", id, null, item);
      },
      deleteRecebimento: (id) => {
        const recebimento = useAppStore.getState().recebimentos.find((r) => r.id === id);
        set((s) => ({ recebimentos: s.recebimentos.filter((r) => r.id !== id) }));
        deleteFinanceiro("recebimentos", id);
        if (recebimento) logAuditoria("Recebimento excluído", "Financeiro", `${recebimento.nome} (${formatCurrency(recebimento.valor)})`);
      },
      addServicoExtra: (entry) => {
        set((s) => ({ servicosExtras: [entry, ...s.servicosExtras] }));
        pushFinanceiro("servicosExtras", entry.id, entry.clienteId, entry);
      },
      updateServicoExtra: (id, patch) => {
        set((s) => ({ servicosExtras: s.servicosExtras.map((se) => (se.id === id ? { ...se, ...patch } : se)) }));
        const item = useAppStore.getState().servicosExtras.find((se) => se.id === id);
        if (item) pushFinanceiro("servicosExtras", id, item.clienteId, item);
      },
      deleteServicoExtra: (id) => {
        const servicoExtra = useAppStore.getState().servicosExtras.find((se) => se.id === id);
        set((s) => ({ servicosExtras: s.servicosExtras.filter((se) => se.id !== id) }));
        deleteFinanceiro("servicosExtras", id);
        if (servicoExtra) logAuditoria("Serviço extra excluído", "Financeiro", `${servicoExtra.servico} (${formatCurrency(servicoExtra.valor)})`);
      },

      addParcelamento: (parcelamento) => {
        set((s) => ({ parcelamentos: [parcelamento, ...s.parcelamentos] }));
        pushFinanceiro("parcelamentos", parcelamento.id, null, parcelamento);
      },
      updateParcelamento: (id, patch) => {
        set((s) => ({ parcelamentos: s.parcelamentos.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
        const item = useAppStore.getState().parcelamentos.find((p) => p.id === id);
        if (item) pushFinanceiro("parcelamentos", id, null, item);
      },
      deleteParcelamento: (id) => {
        const parcelamento = useAppStore.getState().parcelamentos.find((p) => p.id === id);
        set((s) => ({
          parcelamentos: s.parcelamentos.filter((p) => p.id !== id),
          enviosParcelamento: s.enviosParcelamento.filter((e) => e.parcelamentoId !== id),
        }));
        deleteFinanceiro("parcelamentos", id);
        if (parcelamento) logAuditoria("Parcelamento excluído", "Parcelamentos", `${parcelamento.clienteNome} — ${parcelamento.nome}`);
        // Os envios desse parcelamento já saíram da tela acima — isso só limpa as linhas correspondentes no banco.
        void createClient()
          .from("dados_financeiros")
          .delete()
          .eq("tipo", "enviosParcelamento")
          .like("id", `env-${id}-%`)
          .then(({ error }) => error && console.error("Erro ao excluir envios do parcelamento:", error.message));
      },
      setEnvioParcelamento: (parcelamentoId, competencia, status) => {
        const id = `env-${parcelamentoId}-${competencia}`;
        set((s) => {
          const exists = s.enviosParcelamento.some((e) => e.id === id);
          return {
            enviosParcelamento: exists
              ? s.enviosParcelamento.map((e) => (e.id === id ? { ...e, status } : e))
              : [...s.enviosParcelamento, { id, parcelamentoId, competencia, status }],
          };
        });
        const item = useAppStore.getState().enviosParcelamento.find((e) => e.id === id);
        if (item) pushFinanceiro("enviosParcelamento", id, null, item);
      },

      updateBoleto: (clienteId, competencia, patch) => {
        const id = `bol-${clienteId}-${competencia}`;
        set((s) => {
          const exists = s.boletosMensais.some((b) => b.id === id);
          return {
            boletosMensais: exists
              ? s.boletosMensais.map((b) => (b.id === id ? { ...b, ...patch } : b))
              : [...s.boletosMensais, { id, clienteId, competencia, status: "Não emitido", ...patch }],
          };
        });
        const item = useAppStore.getState().boletosMensais.find((b) => b.id === id);
        if (item) pushFinanceiro("boletosMensais", id, clienteId, item);
      },

      updateNotaFiscal: (clienteId, competencia, patch) => {
        const id = `nfse-${clienteId}-${competencia}`;
        set((s) => {
          const exists = s.notasFiscaisMensais.some((n) => n.id === id);
          return {
            notasFiscaisMensais: exists
              ? s.notasFiscaisMensais.map((n) => (n.id === id ? { ...n, ...patch } : n))
              : [...s.notasFiscaisMensais, { id, clienteId, competencia, status: "Não emitida", ...patch }],
          };
        });
        const item = useAppStore.getState().notasFiscaisMensais.find((n) => n.id === id);
        if (item) pushFinanceiro("notasFiscaisMensais", id, clienteId, item);
      },

      updateFaturamentoMensal: (clienteId, competencia, patch) => {
        const id = `fat-${clienteId}-${competencia}`;
        set((s) => {
          const exists = s.faturamentoMensal.some((f) => f.id === id);
          return {
            faturamentoMensal: exists
              ? s.faturamentoMensal.map((f) => (f.id === id ? { ...f, ...patch } : f))
              : [...s.faturamentoMensal, { id, clienteId, competencia, ...patch }],
          };
        });
        const item = useAppStore.getState().faturamentoMensal.find((f) => f.id === id);
        if (item) pushFinanceiro("faturamentoMensal", id, clienteId, item);
      },

      deleteFaturamentoMensal: (clienteId, competencia) => {
        const id = `fat-${clienteId}-${competencia}`;
        set((s) => ({ faturamentoMensal: s.faturamentoMensal.filter((f) => f.id !== id) }));
        deleteFinanceiro("faturamentoMensal", id);
      },

      addGuiaFiscal: (guia) => {
        set((s) => ({ guiasFiscais: [guia, ...s.guiasFiscais] }));
        pushFinanceiro("guiasFiscais", guia.id, guia.clienteId, guia);
      },
      updateGuiaFiscal: (id, patch) => {
        set((s) => ({ guiasFiscais: s.guiasFiscais.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
        const guia = useAppStore.getState().guiasFiscais.find((g) => g.id === id);
        if (guia) pushFinanceiro("guiasFiscais", id, guia.clienteId, guia);
      },
      deleteGuiaFiscal: (id) => {
        const guia = useAppStore.getState().guiasFiscais.find((g) => g.id === id);
        set((s) => ({ guiasFiscais: s.guiasFiscais.filter((g) => g.id !== id) }));
        deleteFinanceiro("guiasFiscais", id);
        if (guia) logAuditoria("Guia fiscal excluída", "Guias Fiscais", `${guia.tipo} — ${guia.competencia}`);
      },

      addTipoObrigacao: (tipo) => {
        set((s) => ({ tiposObrigacao: [tipo, ...s.tiposObrigacao] }));
        pushFinanceiro("tiposObrigacao", tipo.id, null, tipo);
      },
      updateTipoObrigacao: (id, patch) => {
        set((s) => ({ tiposObrigacao: s.tiposObrigacao.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
        const tipo = useAppStore.getState().tiposObrigacao.find((t) => t.id === id);
        if (tipo) pushFinanceiro("tiposObrigacao", id, null, tipo);
      },
      deleteTipoObrigacao: (id) => {
        set((s) => ({ tiposObrigacao: s.tiposObrigacao.filter((t) => t.id !== id) }));
        deleteFinanceiro("tiposObrigacao", id);
      },

      addContaFinanceiraCliente: (conta) => {
        set((s) => ({ contasFinanceirasCliente: [...s.contasFinanceirasCliente, conta] }));
        pushFinanceiro("contasFinanceirasCliente", conta.id, conta.clienteId, conta);
      },
      updateContaFinanceiraCliente: (id, patch) => {
        set((s) => ({ contasFinanceirasCliente: s.contasFinanceirasCliente.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
        const item = useAppStore.getState().contasFinanceirasCliente.find((c) => c.id === id);
        if (item) pushFinanceiro("contasFinanceirasCliente", id, item.clienteId, item);
      },
      deleteContaFinanceiraCliente: (id) => {
        const lancamentosDaConta = useAppStore.getState().lancamentosFinanceirosCliente.filter((l) => l.contaId === id);
        set((s) => ({
          contasFinanceirasCliente: s.contasFinanceirasCliente.filter((c) => c.id !== id),
          lancamentosFinanceirosCliente: s.lancamentosFinanceirosCliente.filter((l) => l.contaId !== id),
        }));
        deleteFinanceiro("contasFinanceirasCliente", id);
        for (const l of lancamentosDaConta) deleteFinanceiro("lancamentosFinanceirosCliente", l.id);
      },
      addLancamentoFinanceiroCliente: (lancamento) => {
        set((s) => ({ lancamentosFinanceirosCliente: [...s.lancamentosFinanceirosCliente, lancamento] }));
        pushFinanceiro("lancamentosFinanceirosCliente", lancamento.id, lancamento.clienteId, lancamento);
      },
      updateLancamentoFinanceiroCliente: (id, patch) => {
        set((s) => ({
          lancamentosFinanceirosCliente: s.lancamentosFinanceirosCliente.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        }));
        const item = useAppStore.getState().lancamentosFinanceirosCliente.find((l) => l.id === id);
        if (item) pushFinanceiro("lancamentosFinanceirosCliente", id, item.clienteId, item);
      },
      deleteLancamentoFinanceiroCliente: (id) => {
        set((s) => ({ lancamentosFinanceirosCliente: s.lancamentosFinanceirosCliente.filter((l) => l.id !== id) }));
        deleteFinanceiro("lancamentosFinanceirosCliente", id);
      },

      updateRecebimentoParceiro: (clienteId, competencia, patch) => {
        const id = `parc-${clienteId}-${competencia}`;
        set((s) => {
          const exists = s.recebimentosParceiro.some((r) => r.id === id);
          return {
            recebimentosParceiro: exists
              ? s.recebimentosParceiro.map((r) => (r.id === id ? { ...r, ...patch } : r))
              : [...s.recebimentosParceiro, { id, clienteId, competencia, status: "Em aberto", ...patch }],
          };
        });
        const item = useAppStore.getState().recebimentosParceiro.find((r) => r.id === id);
        if (item) pushFinanceiro("recebimentosParceiro", id, clienteId, item);
      },
      addExtraParceiro: (extra) => {
        set((s) => ({ extrasParceiro: [...s.extrasParceiro, extra] }));
        pushFinanceiro("extrasParceiro", extra.id, null, extra);
      },
      updateExtraParceiro: (id, patch) => {
        set((s) => ({ extrasParceiro: s.extrasParceiro.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
        const item = useAppStore.getState().extrasParceiro.find((e) => e.id === id);
        if (item) pushFinanceiro("extrasParceiro", id, null, item);
      },
      deleteExtraParceiro: (id) => {
        set((s) => ({ extrasParceiro: s.extrasParceiro.filter((e) => e.id !== id) }));
        deleteFinanceiro("extrasParceiro", id);
      },
      updatePagamentoExtraParceiro: (extraParceiroId, competencia, patch) => {
        const id = `pagextra-${extraParceiroId}-${competencia}`;
        set((s) => {
          const existente = s.pagamentosExtrasParceiro.find((p) => p.id === id);
          if (existente) {
            return { pagamentosExtrasParceiro: s.pagamentosExtrasParceiro.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
          }
          return {
            pagamentosExtrasParceiro: [
              ...s.pagamentosExtrasParceiro,
              { id, extraParceiroId, competencia, status: "Em aberto", ...patch },
            ],
          };
        });
        const item = useAppStore.getState().pagamentosExtrasParceiro.find((p) => p.id === id);
        if (item) pushFinanceiro("pagamentosExtrasParceiro", id, null, item);
      },

      updateNotaDepartamento: (clientId, depto, nota) => {
        set((s) => ({
          clients: s.clients.map((c) =>
            c.id === clientId
              ? {
                  ...c,
                  notasDepartamentos: {
                    ...c.notasDepartamentos,
                    [depto]: { nota, atualizadoEm: new Date().toISOString().slice(0, 10) },
                  },
                }
              : c
          ),
        }));
        pushCliente(clientId);
      },

      addLicenca: (licenca) => {
        set((s) => {
          const licencas = [licenca, ...s.licencas];
          return { licencas, notifications: syncLicencaAlerts(s.notifications, licencas, s.clients) };
        });
        pushFinanceiro("licencas", licenca.id, licenca.clienteId, licenca);
      },
      updateLicenca: (id, patch) => {
        set((s) => {
          const licencas = s.licencas.map((l) => (l.id === id ? { ...l, ...patch } : l));
          return { licencas, notifications: syncLicencaAlerts(s.notifications, licencas, s.clients) };
        });
        const licenca = useAppStore.getState().licencas.find((l) => l.id === id);
        if (licenca) pushFinanceiro("licencas", id, licenca.clienteId, licenca);
      },
      deleteLicenca: (id) => {
        const licenca = useAppStore.getState().licencas.find((l) => l.id === id);
        set((s) => {
          const licencas = s.licencas.filter((l) => l.id !== id);
          return { licencas, notifications: syncLicencaAlerts(s.notifications, licencas, s.clients) };
        });
        deleteFinanceiro("licencas", id);
        if (licenca) logAuditoria("Licença excluída", "Licenças", licenca.nome);
      },

      addDispensaRotina: (dispensa) => {
        set((s) => ({ dispensasRotina: [dispensa, ...s.dispensasRotina] }));
        pushFinanceiro("dispensasRotina", dispensa.id, dispensa.clienteId, dispensa);
      },
      deleteDispensaRotina: (id) => {
        set((s) => ({ dispensasRotina: s.dispensasRotina.filter((d) => d.id !== id) }));
        deleteFinanceiro("dispensasRotina", id);
      },
      addRotinaDesativada: (rotina) => {
        set((s) => ({ rotinasDesativadas: [rotina, ...s.rotinasDesativadas] }));
        pushFinanceiro("rotinasDesativadas", rotina.id, null, rotina);
      },
      deleteRotinaDesativada: (id) => {
        set((s) => ({ rotinasDesativadas: s.rotinasDesativadas.filter((r) => r.id !== id) }));
        deleteFinanceiro("rotinasDesativadas", id);
      },
      updateRegrasVencimentoOverride: (regrasVencimentoOverride) => {
        set({ regrasVencimentoOverride });
        pushFinanceiro("regrasVencimentoOverride", "default", null, { valor: regrasVencimentoOverride });
      },

      addIndicacao: (indicacao) => {
        set((s) => ({ indicacoes: [indicacao, ...s.indicacoes] }));
        pushFinanceiro("indicacoes", indicacao.id, indicacao.clienteId, indicacao);
      },
      updateIndicacao: (id, patch) => {
        set((s) => ({ indicacoes: s.indicacoes.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
        const indicacao = useAppStore.getState().indicacoes.find((i) => i.id === id);
        if (indicacao) pushFinanceiro("indicacoes", id, indicacao.clienteId, indicacao);
      },
      deleteIndicacao: (id) => {
        const indicacao = useAppStore.getState().indicacoes.find((i) => i.id === id);
        set((s) => ({ indicacoes: s.indicacoes.filter((i) => i.id !== id) }));
        deleteFinanceiro("indicacoes", id);
        if (indicacao) logAuditoria("Indicação excluída", "Clientes", indicacao.nomeIndicado);
      },

      addServicoPortfolio: (servico) => {
        set((s) => ({ servicosPortfolio: [servico, ...s.servicosPortfolio] }));
        pushFinanceiro("servicosPortfolio", servico.id, null, servico);
      },
      updateServicoPortfolio: (id, patch) => {
        set((s) => ({
          servicosPortfolio: s.servicosPortfolio.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)),
        }));
        const servico = useAppStore.getState().servicosPortfolio.find((sp) => sp.id === id);
        if (servico) pushFinanceiro("servicosPortfolio", id, null, servico);
      },
      deleteServicoPortfolio: (id) => {
        const servico = useAppStore.getState().servicosPortfolio.find((sp) => sp.id === id);
        set((s) => ({ servicosPortfolio: s.servicosPortfolio.filter((sp) => sp.id !== id) }));
        deleteFinanceiro("servicosPortfolio", id);
        if (servico) logAuditoria("Serviço do portfólio excluído", "Portfólio", servico.nome);
      },

      setChecklistContabil: (clienteId, competencia, rotina, status) => {
        set((s) => {
          const patch = aplicarChecklistVinculado(s, "checklistContabil", clienteId, competencia, rotina, status);
          return {
            ...patch,
            ...(patch.checklistFiscal !== s.checklistFiscal
              ? { notifications: syncFiscalAlerts(s.notifications, patch.checklistFiscal, s.clients) }
              : {}),
          };
        });
        pushChecklistVinculado("checklistContabil", clienteId, competencia, rotina, status);
      },

      setChecklistFiscal: (clienteId, competencia, rotina, status) => {
        set((s) => {
          const patch = aplicarChecklistVinculado(s, "checklistFiscal", clienteId, competencia, rotina, status);
          return { ...patch, notifications: syncFiscalAlerts(s.notifications, patch.checklistFiscal, s.clients) };
        });
        pushChecklistVinculado("checklistFiscal", clienteId, competencia, rotina, status);
      },

      setChecklistPessoal: (clienteId, competencia, rotina, status) => {
        set((s) => {
          const patch = aplicarChecklistVinculado(s, "checklistPessoal", clienteId, competencia, rotina, status);
          return {
            ...patch,
            ...(patch.checklistFiscal !== s.checklistFiscal
              ? { notifications: syncFiscalAlerts(s.notifications, patch.checklistFiscal, s.clients) }
              : {}),
          };
        });
        pushChecklistVinculado("checklistPessoal", clienteId, competencia, rotina, status);
      },

      setChecklistMei: (clienteId, competencia, rotina, status) => {
        const id = `chkm-${clienteId}-${competencia}-${rotina}`;
        set((s) => {
          const existing = s.checklistMei.find(
            (e) => e.clienteId === clienteId && e.competencia === competencia && e.rotina === rotina
          );
          if (!status) {
            return { checklistMei: s.checklistMei.filter((e) => e !== existing) };
          }
          if (existing) {
            return {
              checklistMei: s.checklistMei.map((e) => (e === existing ? { ...e, status } : e)),
            };
          }
          return {
            checklistMei: [...s.checklistMei, { id, clienteId, competencia, rotina, status }],
          };
        });
        if (!status) deleteFinanceiro("checklistMei", id);
        else pushFinanceiro("checklistMei", id, clienteId, { id, clienteId, competencia, rotina, status });
      },

      resyncAlerts: () =>
        set((s) => ({
          notifications: syncAllAlerts(s.notifications, s.licencas, s.certificados, s.clients, s.checklistFiscal, s.documentos, s.tasks),
        })),
    }),
    {
      name: "eleven-hub-store",
      version: 16,
      // Praticamente nada é persistido aqui — tudo já foi migrado pro
      // Supabase (Etapas 1 a 4) e é recarregado a cada sessão + mantido em
      // sincronia por Realtime, então guardar no localStorage só arriscaria
      // mostrar dado desatualizado antes da store terminar de buscar do
      // banco. `notifications` continua local (é recalculado a partir do
      // resto, só o "lida" vem do banco via applyNotificationsLidas) — por
      // isso também precisa ficar de fora daqui; sem essa exclusão, alertas
      // de tipos que já saíram do código (ou ficaram "congelados" com a
      // data de quando o navegador salvou) voltavam do localStorage a cada
      // carregamento e nunca mais eram limpos.
      partialize: (state) => {
        /* eslint-disable @typescript-eslint/no-unused-vars */
        const {
          team,
          permissoes,
          permissoesCarregadas,
          financeiroCarregado,
          auditLog,
          documentos,
          pendencias,
          notifications,
          tiposDocumentoRecorrente,
          enviosMensaisDocumento,
          clients,
          recebimentos,
          parcelamentos,
          enviosParcelamento,
          boletosMensais,
          notasFiscaisMensais,
          faturamentoMensal,
          guiasFiscais,
          contasFinanceirasCliente,
          lancamentosFinanceirosCliente,
          recebimentosParceiro,
          extrasParceiro,
          pagamentosExtrasParceiro,
          despesasAvulsas,
          pagamentosSistemas,
          leads,
          tasks,
          obligations,
          processosSocietarios,
          certificados,
          anotacoes,
          timeline,
          servicosExtras,
          licencas,
          indicacoes,
          servicosPortfolio,
          checklistContabil,
          checklistFiscal,
          checklistPessoal,
          checklistMei,
          sistemasEscritorio,
          senhasPortais,
          dadosEscritorio,
          metaMensalClientes,
          contratosAssinatura,
          funcionarios,
          crcRegistroPessoal,
          crcRegistroEmpresa,
          crcUfs,
          crcAnuidades,
          crcEleicoes,
          crcDeclaracoesCoaf,
          scriptsDepartamentos,
          scripts,
          conteudoPosts,
          ...rest
        } = state;
        /* eslint-enable @typescript-eslint/no-unused-vars */
        return rest;
      },
      // Fill in fields added to existing records after they were first persisted,
      // so browsers with older cached state don't crash on undefined arrays.
      migrate: (persistedState: unknown) => {
        const state = persistedState as (Partial<AppState> & Record<string, unknown>) | undefined;
        if (state?.processosSocietarios) {
          state.processosSocietarios = state.processosSocietarios.map((p) => {
            const migratedEtapas: EtapaProcesso[] = (p.etapas ?? []).map((e) => {
              const old = e as unknown as { feito?: boolean; status?: ChecklistStatus };
              return { ...e, status: old.status ?? (old.feito ? "OK" : "Pendente") };
            });
            // "Abertura de empresa" always ships the same 27-step checklist. Older
            // sessions may have it persisted under a previous wording/order of
            // ETAPAS_ABERTURA_EMPRESA, which broke the "Por etapa" view (every cell
            // showed "—" and nothing was clickable, since the lookup by `descricao`
            // text no longer matched anything). Rebuild it here so it always has
            // exactly one entry per current step, reusing the saved status/id by
            // matching on descrição first and falling back to position.
            if (p.tipoServico === "Abertura de empresa" && migratedEtapas.length > 0) {
              const byDescricao = new Map(migratedEtapas.map((e) => [e.descricao, e]));
              return {
                ...p,
                etapas: ETAPAS_ABERTURA_EMPRESA.map((descricao, i) => {
                  const match = byDescricao.get(descricao) ?? migratedEtapas[i];
                  return match
                    ? { ...match, descricao }
                    : {
                        id: `et${i}`,
                        descricao,
                        responsavelId: p.responsavelId,
                        inicio: p.dataAbertura,
                        prazo: p.prazo ?? p.dataAbertura,
                        status: "Pendente" as ChecklistStatus,
                      };
                }),
              };
            }
            return { ...p, etapas: migratedEtapas };
          });
        }
        // The certificado status list was collapsed from 8 granular steps down to
        // Válido/Aguardando Renovação/Vencido — remap anything saved under the old set.
        if (state?.certificados) {
          const legacyStatusMap: Record<string, string> = {
            "Agendamento solicitado": "Aguardando Renovação",
            "Agendamento realizado": "Aguardando Renovação",
            "Aguardando validação": "Aguardando Renovação",
            "Renovação próxima": "Aguardando Renovação",
            Validado: "Válido",
            "Certificado aprovado": "Válido",
            Entregue: "Válido",
          };
          state.certificados = state.certificados.map((c) => ({
            ...c,
            status: (legacyStatusMap[c.status] ?? c.status) as CertificadoStatus,
          }));
        }
        // Onboarding checklist was rewritten to match the real setup workflow
        // (Fortes, e-Social, Nibo, etc.) — rebuild every client's checklist from
        // the current template, keeping the saved status for any item whose
        // label still matches and starting new items as pendente. The id is
        // always regenerated from the item's current position: an earlier
        // version of this migration reused a matched item's old id (assigned
        // under a previous template's ordering) while giving unmatched items a
        // fresh id based on the *new* position — two different items could end
        // up sharing an id across repeated reorders, so checking one silently
        // checked both (toggleOnboardingItem updates every item whose id
        // matches). Ids generated purely from the current index can't collide.
        if (state?.clients) {
          state.clients = state.clients.map((c) => {
            const byLabel = new Map((c.onboarding ?? []).map((o) => [o.label, o]));
            return {
              ...c,
              onboarding: ONBOARDING_TEMPLATE.map((label, i) => {
                const match = byLabel.get(label);
                return {
                  id: `ob-${c.id}-${i}`,
                  label,
                  concluido: match?.concluido ?? false,
                  dataConclusao: match?.dataConclusao,
                };
              }),
            };
          });
        }
        // Parcelamentos originally launched with only a "competencia" (YYYY-MM)
        // field. It was replaced by a full "dataInicio" date (to match the
        // "data de início do processo" pattern used elsewhere) plus new
        // "nome"/"cnpj"/"quantidadeParcelas" fields — backfill old records so
        // they don't disappear from the year/month filters.
        if (state?.parcelamentos) {
          state.parcelamentos = state.parcelamentos.map((p) => {
            const old = p as unknown as { competencia?: string; nome?: string; dataInicio?: string; tipo: string; cnpj?: string; cnpjCpf?: string };
            return {
              ...p,
              nome: old.nome ?? old.tipo,
              dataInicio: old.dataInicio ?? (old.competencia ? `${old.competencia}-01` : new Date().toISOString().slice(0, 10)),
              // O campo "cnpj" foi renomeado para "cnpjCpf" para deixar claro que
              // também aceita CPF, usado para identificar o cliente do parcelamento.
              cnpjCpf: old.cnpjCpf ?? old.cnpj,
            };
          });
          // A parcelamento used to carry one send status for the whole plan. It now
          // repeats every month for "quantidadeParcelas" months, with a separate
          // Enviado/Não enviado status per competência (EnvioParcelamento) — split
          // any legacy per-plan status into an entry for its first competência.
          const legacyEnvios: EnvioParcelamento[] = [];
          for (const p of state.parcelamentos) {
            const old = p as unknown as { status?: StatusEnvioParcelamento; dataInicio: string };
            if (old.status) {
              const competencia = old.dataInicio.slice(0, 7);
              legacyEnvios.push({ id: `env-${p.id}-${competencia}`, parcelamentoId: p.id, competencia, status: old.status });
            }
          }
          const existingEnvioIds = new Set(((state.enviosParcelamento as EnvioParcelamento[]) ?? []).map((e) => e.id));
          state.enviosParcelamento = [
            ...((state.enviosParcelamento as EnvioParcelamento[]) ?? []),
            ...legacyEnvios.filter((e) => !existingEnvioIds.has(e.id)),
          ];
        }
        // A conta "u1" (Kauane Gomes) é a sócia/chefe e deve enxergar todos os
        // setores, com o e-mail real dela — não o de demonstração do seed.
        // Idempotente e auto-corretivo: roda em todo carregamento e também
        // tira esse e-mail de qualquer outro cadastro (ex: colaboradores de
        // teste criados sem querer com o mesmo e-mail), porque só pode
        // pertencer a uma pessoa e o login usa o e-mail pra identificar quem
        // é quem.
        if (state?.team) {
          const EMAIL_KAUANE = "kauanegomescontadora@gmail.com";
          state.team = state.team.map((m) => {
            if (m.id === "u1") {
              return {
                ...m,
                nome: "Kauane Gomes",
                email: EMAIL_KAUANE,
                departamentos: ["Comercial", "Relacionamento", "Fiscal", "Contábil", "Pessoal", "Societário", "Financeiro", "Atendimento"],
              };
            }
            if (m.email.toLowerCase() === EMAIL_KAUANE.toLowerCase()) {
              return { ...m, email: `${m.id}@teste.eleven.com.br` };
            }
            return m;
          });
        }
        // Uma versão anterior bloqueava automaticamente TODOS os módulos de
        // qualquer colaborador sem nenhuma permissão configurada — passou
        // da conta: quem cadastra um colaborador espera que ele comece com
        // acesso normal e só restrinja pontualmente o que não deve ver (ex:
        // Financeiro), não que perca acesso a tudo. Desfaz esse bloqueio em
        // massa (nenhuma permissão explícita ainda tinha sido configurada
        // de propósito por ninguém, então é seguro voltar pro padrão
        // "liberado" limpando tudo).
        if (state) state.permissoes = {};
        return state;
      },
      // Recompute "licença vencendo" alerts on every load so the day countdown
      // (e.g. "vencendo em N dias") stays accurate, not just when a licença is edited.
      onRehydrateStorage: () => (state) => {
        state?.resyncAlerts();
      },
    }
  )
);

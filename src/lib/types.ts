// Domain types for the Eleven Hub CRM / gestão platform.

export type Departamento =
  | "Comercial"
  | "Relacionamento"
  | "Fiscal"
  | "Contábil"
  | "Pessoal"
  | "Societário"
  | "Financeiro"
  | "Atendimento";

export type PerfilEquipe =
  | "Administrador"
  | "Gestor"
  | "Comercial"
  | "Fiscal"
  | "Contábil"
  | "Departamento Pessoal"
  | "Societário"
  | "Financeiro"
  | "Atendimento";

export interface TeamMember {
  id: string;
  nome: string;
  email: string;
  celular?: string;
  perfil: PerfilEquipe;
  departamentos: Departamento[];
  avatarColor: string;
  ativo: boolean;
  /** Clientes que esse colaborador pode visualizar. Vazio/ausente = vê todos
   * os clientes (padrão); preenchido = fica restrito só a esses. */
  clientesVinculados?: string[];
  historico?: HistoricoAcaoUsuario[];
  /** Convite de acesso ainda não ativado pelo colaborador (senha temporária
   * abaixo). Envio de e-mail real ainda não está configurado — por enquanto
   * a senha é exibida na tela para quem cadastrou repassar manualmente. */
  senhaDefinida?: boolean;
  senhaTemporaria?: string;
}

/** Dados cadastrais e de contato da própria Eleven (o escritório), não de
 * um cliente — exibidos/editados na tela "Dados do escritório". */
export interface DadosEscritorio {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  inscricaoMunicipal?: string;
  telefone?: string;
  whatsapp?: string;
  email?: string;
  site?: string;
  instagram?: string;
  endereco?: string;
  cidade?: string;
  estado?: string;
  cep?: string;
  horarioAtendimento?: string;
}

// ---------- Gestão do CRC (Conselho Regional de Contabilidade) ----------

/** Um dos dois registros no CRC que o escritório mantém: o profissional
 * (pessoa física, o(a) contador(a) responsável) e o da empresa contábil. */
export interface CrcRegistroInfo {
  numero?: string;
  dataRegistro?: string;
  codigoAcesso?: string;
  linkDrive?: string;
  /** Site do CRC de origem usado pra comunicar exercício profissional em
   * outra UF — só faz sentido no registro pessoal (é o "portal do CRC de
   * origem do registro" citado no passo a passo da tela de UFs). */
  linkPortalUf?: string;
  /** Senha usada especificamente nesse site de comunicação de UF — separada
   * de `codigoAcesso` de propósito: são logins diferentes (o código de
   * acesso é do registro em si, essa é do portal de comunicação). */
  senhaComunicacaoUf?: string;
}

/** Comunicação de exercício profissional numa UF diferente da sede — o
 * CRC exige isso quando o escritório presta serviço em outro estado.
 * `pessoalData`/`empresaData` ficam vazios até serem comunicados. */
export interface CrcUfComunicada {
  id: string;
  estado: string;
  pessoalData?: string;
  empresaData?: string;
}

export type CrcTipoRegistro = "pessoal" | "empresa";

export interface CrcAnuidade {
  id: string;
  tipo: CrcTipoRegistro;
  ano: string;
  valor: number;
  status: StatusContaPagar;
  dataPagamento?: string;
}

export interface CrcEleicao {
  id: string;
  ano: string;
  descricao?: string;
  data?: string;
  link?: string;
}

export interface CrcDeclaracaoCoaf {
  id: string;
  ano: string;
  status: "Enviada" | "Pendente";
  dataEnvio?: string;
  link?: string;
}

// ---------- Scripts (mensagens prontas por departamento) ----------

/** Departamento é livre (a Kauane cria/renomeia os próprios), não usa o
 * enum fixo `DepartamentoChave` — cada escritório organiza do seu jeito. */
export interface ScriptDepartamento {
  id: string;
  nome: string;
}

export interface Script {
  id: string;
  departamentoId: string;
  titulo: string;
  /** Vazio = "sem mensagem ainda" na listagem. */
  mensagem?: string;
}

/** Módulo "Controle de conteúdo" — calendário/Kanban de posts de redes
 * sociais (substitui a planilha de Reels/Carrossel que a Kauane já usava). */
export const CONTEUDO_FORMATOS = ["Reels", "Carrossel", "Story", "Post estático", "Vídeo longo"] as const;
export type ConteudoFormato = (typeof CONTEUDO_FORMATOS)[number];

export const CONTEUDO_STATUS = ["A fazer", "Em andamento", "Concluído"] as const;
export type ConteudoStatus = (typeof CONTEUDO_STATUS)[number];

export interface ConteudoImagem {
  id: string;
  nome: string;
  /** Guardada como data URL direto no registro (sem bucket de storage
   * configurado ainda) — ok pro volume de imagens de referência de um
   * calendário de conteúdo, mas não é o lugar pra vídeos/arquivos grandes. */
  dataUrl: string;
}

export interface ConteudoPost {
  id: string;
  data: string;
  formato: ConteudoFormato;
  tema: string;
  status: ConteudoStatus;
  /** Como o conteúdo vai ser organizado/roteirizado. */
  organizacao?: string;
  /** Link de onde está o material de apoio (doc, conversa do Claude, etc.). */
  linkDocumento?: string;
  imagens: ConteudoImagem[];
  visualizacoes?: number;
  salvamentos?: number;
  compartilhamentos?: number;
  comentarios?: number;
  observacoes?: string;
  responsavelId?: string;
}

/** Setor interno do escritório que usa um sistema/ferramenta — eixo
 * diferente do `DepartamentoChave` (que descreve setor de atendimento ao
 * CLIENTE); aqui é só pra organizar a tela "Sistemas e ferramentas" por
 * quem usa cada ferramenta dentro da Eleven. */
export const SETORES_SISTEMA = ["Comercial", "Administrativo", "Contábil", "Fiscal", "Financeiro", "Parceria"] as const;
export type SetorSistema = (typeof SETORES_SISTEMA)[number];

export type SituacaoSistema = "Ativo" | "Cancelado";

/** Uma mudança no valor mensal de um SistemaEscritorio — a partir de qual
 * competência aquele valor passou a valer. Resolve o valor de um mês
 * específico (ver valorSistemaNaCompetencia em contas-pagar.ts) sem que
 * editar o valor atual mude retroativamente meses já passados. */
export interface SistemaValorHistorico {
  competencia: string; // "YYYY-MM"
  valorMensal: number;
}

/** Sistema/ferramenta pago pelo escritório (ex: Domínio Sistemas, Nibo,
 * Certificado A1, portal de algum órgão) — acessos, senha e cobrança
 * mensal, geridos na tela "Dados do escritório". */
export interface SistemaEscritorio {
  id: string;
  nome: string;
  login?: string;
  senha?: string;
  link?: string;
  valorMensal?: number;
  /** Histórico de mudanças do valor mensal, mais antigo primeiro. Ausente/
   * vazio = valorMensal sempre valeu (sistema que nunca teve o valor
   * alterado desde que esse histórico passou a existir). */
  historicoValor?: SistemaValorHistorico[];
  diaVencimento?: number;
  observacoes?: string;
  setores?: SetorSistema[];
  /** Ausente = Ativo (registros antigos, de antes desse campo existir,
   * continuam contando como ativos). */
  situacao?: SituacaoSistema;
  valorImplementacao?: number;
  formaCobranca?: string;
  telefoneSuporte?: string;
  emailSuporte?: string;
  /** IDs dos clientes que usam esse sistema — ausente/undefined significa
   * "todos os clientes" (comportamento padrão, mantém o rateio igual pra
   * quem nunca mexeu nisso). Quando definido, só esses clientes dividem o
   * custo desse sistema em Rentabilidade. */
  clientesQueUsam?: string[];
}

/** Login/senha de um portal que o escritório usa pra atender os clientes em
 * geral (ex: SEFAZ, SEFIN, e-CAC) — não é um sistema pago nem pertence a um
 * cliente específico, só um acesso institucional guardado pra consulta
 * rápida em "Dados do escritório". */
export interface SenhaPortalEscritorio {
  id: string;
  nomePortal: string;
  usuario?: string;
  senha: string;
  link?: string;
  observacoes?: string;
}

// ---------- Contas a pagar ----------

export type StatusContaPagar = "Pago" | "Em aberto";

/** Despesa avulsa lançada direto em Contas a pagar (aluguel, salário,
 * qualquer gasto que não seja um dos sistemas cadastrados). */
export interface DespesaAvulsa {
  id: string;
  descricao: string;
  categoria?: string;
  valor: number;
  vencimento: string;
  status: StatusContaPagar;
  dataPagamento?: string;
  /** Mesma regra do SistemaEscritorio.clientesQueUsam: ausente = rateia
   * entre todos os clientes; definido = só entre esses. */
  clientesQueUsam?: string[];
}

/** Status de pagamento mensal de um sistema/ferramenta (SistemaEscritorio)
 * em Contas a pagar — um registro por sistema+competência. */
export interface PagamentoSistemaMensal {
  id: string;
  sistemaId: string;
  competencia: string;
  status: StatusContaPagar;
  dataPagamento?: string;
}

export interface HistoricoAcaoUsuario {
  id: string;
  acao: string;
  autor: string;
  data: string;
}

// ---------- Comercial / CRM ----------

export const LEAD_STAGES = [
  "Lead recebido",
  "Primeiro contato",
  "Contato realizado",
  "Qualificação",
  "Reunião agendada",
  "Reunião realizada",
  "Proposta enviada",
  "Negociação",
  "Aguardando retorno",
  "Fechado",
  "Perdido",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export type LeadOrigem =
  | "Instagram"
  | "Google"
  | "Site"
  | "WhatsApp"
  | "Indicação"
  | "Prospecção ativa"
  | "Parceiro"
  | "Evento"
  | "Outro";

/** Serviço de interesse comercial de um lead. Além da lista sugerida, o
 *  usuário pode cadastrar serviços novos direto no formulário — por isso
 *  é texto livre, não uma união fixa. */
export type ServicoInteresse = string;

export interface LeadHistoricoEntry {
  id: string;
  data: string;
  autor: string;
  descricao: string;
  deStage?: LeadStage;
  paraStage?: LeadStage;
}

export type TipoServicoLead = "Recorrente" | "Esporádico";

export type LembreteReuniao = "Nenhum" | "No dia" | "1 dia antes" | "1 hora antes";

export interface ReuniaoLead {
  data: string; // "YYYY-MM-DD"
  horario?: string; // "HH:MM" — só quando "incluir horário" está marcado
  dataTermino?: string; // "YYYY-MM-DD"
  lembrete?: LembreteReuniao;
}

/** Nomes padrão das 3 etapas de condução pós-contato — a Kauane pode
 * renomear/adicionar outras direto no lead, mas todo lead novo já nasce
 * com essas 3. */
export const ETAPAS_CONDUCAO_PADRAO = ["Segundo contato", "Terceiro contato", "Encerramento"] as const;

export const MENSAGENS_CONDUCAO_PADRAO: Record<(typeof ETAPAS_CONDUCAO_PADRAO)[number], string> = {
  "Segundo contato": "Olá [nome], bom dia, tudo bem?\nPreciso garantir que o seu atendimento foi concluído.\nVocê conseguiu analisar nossa resposta?",
  "Terceiro contato": "Olá [nome], passando novamente por aqui — ainda tem interesse em seguir com a proposta? Fico à disposição pra qualquer dúvida.",
  Encerramento: "Olá [nome], como não tivemos retorno, vamos encerrar esse atendimento por aqui. Qualquer coisa, é só chamar quando quiser retomar!",
};

export interface EtapaConducaoLead {
  id: string;
  nome: string;
  concluido: boolean;
  data?: string;
  mensagem?: string;
}

export interface Lead {
  id: string;
  nome: string;
  empresa?: string;
  cpf?: string;
  cnpj?: string;
  telefone: string;
  whatsapp?: string;
  email?: string;
  cidade: string;
  estado: string;

  segmento?: string;
  profissao?: string;
  atividade?: string;
  regimeTributarioAtual?: string;
  faturamentoEstimado?: number;
  numeroFuncionarios?: number;
  quantidadeSocios?: number;
  jaTemCnpj?: boolean;
  /** Se a assessoria combinada é recorrente (mensal) ou um serviço avulso. */
  tipoServico?: TipoServicoLead;
  /** Serviço escolhido no catálogo do Portfólio (ver ServicoPortfolio) —
   * complementa servicosInteresse, que continua livre pra marcar múltiplos
   * interesses; esse aqui é o serviço principal/específico negociado. */
  servicoPortfolioId?: string;

  /** Senha do portal gov.br do lead — só preenchida quando ele já
   * compartilha esse acesso durante o atendimento (ex: abertura de MEI). */
  senhaGov?: string;

  /** Preenchido quando o lead é marcado "Perdido" — por que não fechou. */
  motivoPerda?: string;

  reuniao?: ReuniaoLead;
  /** Checklist de follow-up pós-contato (Segundo contato, Terceiro contato,
   * Encerramento) — cada lead novo já nasce com as 3 etapas padrão. */
  conducao?: EtapaConducaoLead[];

  servicosInteresse: ServicoInteresse[];
  origem: LeadOrigem;
  /** Preenchido quando origem é "Indicação" — o cliente da Eleven que indicou
   * esse lead. Gera automaticamente um registro na aba "Indicações" desse
   * cliente (ver sincronizarIndicacaoDoLead). */
  clienteIndicadorId?: string;
  /** % de comissão combinada pela indicação. */
  comissaoIndicacaoPercentual?: number;

  stage: LeadStage;
  responsavelId: string;
  valorEstimado: number;
  /** Mensalidade que o lead pagaria pela assessoria recorrente — separado do
   * "valor estimado" porque esse pode ser o valor de um serviço avulso (ex:
   * abertura de empresa), não necessariamente a mensalidade. Usado como
   * honorário do cliente ao converter o lead (ver createClientFromLead). */
  valorAssessoriaMensal?: number;
  proximaAcao?: string;
  dataUltimoContato: string;
  dataEntrada: string;

  observacoes?: string;
  /** Proposta comercial enviada ao lead (PDF/doc) — sobe pro Drive numa
   * subpasta própria de leads (ver ensureLeadFolder). */
  propostaNome?: string;
  propostaUrl?: string;

  historico: LeadHistoricoEntry[];
}

// ---------- Cliente 360 ----------

export const CLIENT_STATUS = [
  "Lead",
  "Em negociação",
  "Onboarding",
  "Implantação",
  "Ativo",
  "Com pendência",
  "Suspenso",
  "Em processo de cancelamento",
  "Encerrado",
] as const;
export type ClientStatus = (typeof CLIENT_STATUS)[number];

export interface Socio {
  id: string;
  nome: string;
  cpf: string;
  senhaGovBr?: string;
  percentual: number;
  telefone?: string;
  email?: string;
  administrador: boolean;
  representanteLegal?: boolean;
  dataEntrada: string;
}

export interface Contato {
  id: string;
  nome: string;
  papel: "Financeiro" | "Administrativo" | "Sócio" | "RH" | "Outro";
  telefone?: string;
  email?: string;
}

export interface Responsaveis {
  comercial?: string;
  relacionamento?: string;
  fiscal?: string;
  contabil?: string;
  pessoal?: string;
  societario?: string;
  financeiro?: string;
}

export interface DadosCadastrais {
  razaoSocial: string;
  nomeFantasia?: string;
  cnpj: string;
  inscricaoEstadual?: string;
  inscricaoMunicipal?: string;
  nire?: string;
  senhaPrefeituraPortalNacional?: string;
  /** Código de acesso do Simples Nacional/MEI (gera no site do SN sem
   * certificado digital nem gov.br) — login diferente da senha da
   * prefeitura/portal nacional acima e do gov.br dos sócios. */
  codigoAcessoSimplesNacional?: string;
  linkDrive?: string;
  cnaePrincipal: string;
  cnaesSecundarios: string[];
  naturezaJuridica: string;
  dataAbertura: string;
  capitalSocial: number;
  regimeTributario: "MEI" | "Simples Nacional" | "Lucro Presumido" | "Lucro Real" | "Doméstica";
  municipio: string;
  estado: string;
  endereco: string;
  /** Só faz sentido para regime MEI — libera as rotinas fiscais/contábeis de
   * quem normalmente é dispensado delas (PGDAS, DAS, EFDs, balancete etc.). */
  contabilidadeRegular?: boolean;
  /** Só faz sentido para regime MEI — libera as rotinas mensais fixas/variáveis
   * do Departamento Pessoal para quem tem folha de pagamento. */
  possuiFolhaMei?: boolean;
  /** Marcado quando este cliente é de um parceiro (outro escritório) e a
   * Eleven presta apenas alguns setores para ele — os demais checklists
   * (Fiscal/Contábil/Departamento Pessoal) não listam esse cliente. */
  clienteParceiro?: boolean;
  nomeParceiro?: string;
  setoresAtendidos?: DepartamentoChave[];
  /** Cliente de parceiro que não usa nada da estrutura do escritório
   * (sistemas, ferramentas) — fica de fora do rateio de despesas em
   * Rentabilidade, então o custo dele ali é sempre zero. */
  naoUsaDespesasEscritorio?: boolean;
  /** Marcado quando este cadastro nasceu do fluxo rápido "novo cliente" do
   * Societário (só nome, sem os demais dados) — fica de fora da tela de
   * Clientes até alguém completar o cadastro de verdade lá. */
  criadoViaSocietario?: boolean;
  /** Libera o cliente nos controles de Férias, 13º salário e Rescisão do
   * Departamento Pessoal — sem isso marcado, o cliente não aparece lá. */
  possuiFuncionarios?: boolean;
}

export interface OnboardingChecklistItem {
  id: string;
  label: string;
  concluido: boolean;
  dataConclusao?: string;
}

export const ONBOARDING_TEMPLATE = [
  "Cadastrar no aplicativo de gestão",
  "Criar Grupo do WhatsApp com logo do Cliente",
  "Fazer o contrato de prestação de serviços",
  "Verificar se o contrato contábil foi assinado",
  "Fazer o e-CNPJ",
  "Cadastrar na Fortes",
  "Enviar eventos Esocial",
  "Adicionar Cliente no Nibo",
  "Enviar convite Nibo",
  "Enviar Vídeo do Nibo",
  "Adicionar Cliente na Veri",
  "Fazer procuração ECAC",
  "Fazer procuração FGTS",
  "Fazer a opção DET",
  "Cadastrar no banco para emissão de boletos",
  "Cadastrar na prefeitura para emissão de NFSE",
  "Salvar documentos no permanente do NIBO",
  "Salvar documentos no Drive",
  "Marcar Reunião de Integração",
] as const;

export interface FinanceiroCliente {
  valorMensal: number;
  vencimentoDia: number;
  formaPagamento: string;
  inicioContrato: string;
  /** Competência (YYYY-MM) a partir da qual as obrigações/rotinas desse
   * cliente passam a aparecer em Fiscal/Contábil/Pessoal/MEI — ausente =
   * usa o mesmo mês de inicioContrato (comportamento padrão). Existe
   * separado porque às vezes o contrato é assinado no fim de um mês (ex:
   * Halle, assinado no final de outubro) mas o primeiro mês de rotina de
   * verdade só começa no mês seguinte. */
  inicioObrigacoes?: string;
  /** Competência (YYYY-MM) a partir da qual as obrigações/rotinas desse
   * cliente PARAM de aparecer em Fiscal/Contábil/Pessoal/MEI/Obrigações e no
   * MRR/Financeiro — ausente = não tem corte (comportamento padrão). Existe
   * pra quando a empresa é baixada/encerrada no meio do caminho (ex: ativa
   * até a competência 10/2026, baixada a partir de 11/2026): sem isso,
   * marcar o cliente como "Encerrado" o escondia também dos meses
   * anteriores, em que ele ainda era atendido de verdade — apagando o
   * histórico de obrigações e pagamentos já fechados daquele período. */
  fimObrigacoes?: string;
  reajuste?: string;
  /** Data do último reajuste de honorário aplicado — quando ausente, o
   * início do contrato vale como referência. Alimenta o alerta de "reajuste
   * pendente" (12+ meses sem reajustar) em Alertas/Relatórios. */
  dataUltimoReajuste?: string;
  statusFinanceiro: "Pago" | "Em aberto" | "Atrasado" | "Negociado" | "Cancelado";
}

export interface HistoricoFinanceiro {
  id: string;
  competencia: string;
  servico?: string;
  valor: number;
  vencimento: string;
  pagamento?: string;
  status: "Pago" | "Em aberto" | "Atrasado" | "Negociado" | "Cancelado";
}

export type TipoPessoaRecebimento = "PF" | "PJ";

/** Recebimento avulso, não vinculado a um cadastro de cliente — nome digitado livremente.
 * Quando o CNPJ/CPF bate com um cliente cadastrado, aparece automaticamente no
 * "Histórico de honorários" do perfil dele assim que marcado como Pago. */
export interface Recebimento {
  id: string;
  nome: string;
  cnpjCpf?: string;
  competencia: string;
  servico?: string;
  valor: number;
  vencimento: string;
  pagamento?: string;
  status: "Pago" | "Em aberto" | "Atrasado" | "Negociado" | "Cancelado";
  banco?: string;
  tipoPessoa: TipoPessoaRecebimento;
}

export interface ServicoExtra {
  id: string;
  servico: string;
  clienteId: string;
  valor: number;
  responsavelId: string;
  data: string;
  pagamento?: string;
  status: "Pago" | "Em aberto" | "Atrasado" | "Negociado" | "Cancelado";
}

/** Tabela de preços dos serviços que a Eleven vende (Portfólio). */
export interface ServicoPortfolio {
  id: string;
  /** Número de catálogo (ex: 1 em "01. Abertura de empresa") — serve só pra
   * ordenar/identificar visualmente, não tem significado por si só. */
  numero?: number;
  nome: string;
  /** Regime/tipo de pessoa a que esse serviço se aplica (ex: "Simples
   * Nacional", "MEI", "Pessoa física") — texto livre, mostrado entre
   * parênteses ao lado do nome no catálogo. */
  categoria?: string;
  valor: number;
}

export interface Anotacao {
  id: string;
  clienteId: string;
  autor: string;
  data: string;
  texto: string;
  marcador?: "atencao" | "estrategico" | "oportunidade" | "documento" | "urgente";
}

export interface TimelineEvent {
  id: string;
  clienteId: string;
  data: string;
  autor: string;
  tipo: "ligacao" | "mensagem" | "reuniao" | "email" | "solicitacao" | "tarefa" | "documento" | "crm";
  descricao: string;
}

export type DepartamentoChave = "fiscal" | "contabil" | "pessoal";

/** Um cliente normal é atendido por todos os setores. Cliente de parceiro só
 * é atendido nos setores marcados em "setoresAtendidos" — os checklists dos
 * demais setores nem listam esse cliente. */
export function setorAtendidoPelaEleven(client: Pick<Client, "dados">, setor: DepartamentoChave): boolean {
  if (!client.dados.clienteParceiro) return true;
  return client.dados.setoresAtendidos?.includes(setor) ?? false;
}

/** Nomes distintos dos parceiros cadastrados nos clientes, ordenados —
 * usado pra popular o filtro "Mostrar só do parceiro X" nos checklists. */
export function nomesParceirosDistintos(clients: Pick<Client, "dados">[]): string[] {
  return [...new Set(clients.map((c) => c.dados.nomeParceiro).filter((n): n is string => !!n))].sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );
}

/** Todos os nomes de parceiro já conhecidos pelo sistema — tanto os que têm
 * cliente vinculado (nomeParceiro) quanto os que só têm valor extra
 * recorrente (ExtraParceiro.nomeParceiro) — usado pra sugerir o parceiro em
 * qualquer campo do app (ex: processo societário) sem depender de já ter um
 * cliente marcado com aquele nome. */
export function nomesParceirosConhecidos(
  clients: Pick<Client, "dados">[],
  extrasParceiro: Pick<ExtraParceiro, "nomeParceiro">[]
): string[] {
  const nomes = new Set(nomesParceirosDistintos(clients));
  for (const e of extrasParceiro) if (e.nomeParceiro?.trim()) nomes.add(e.nomeParceiro.trim());
  return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Um cliente só entra num checklist de rotinas (Fiscal/Contábil/Pessoal/
 * MEI) a partir da competência em que as obrigações começam —
 * financeiro.inicioObrigacoes quando preenchido (ex: contrato assinado no
 * fim de outubro, mas a rotina só começa em novembro), senão cai no mesmo
 * mês de financeiro.inicioContrato. `competencia` pode ser "YYYY-MM"
 * (mensal) ou "YYYY" (anual). */
export function clienteAtivoNaCompetencia(client: Pick<Client, "financeiro">, competencia: string): boolean {
  const inicio = client.financeiro.inicioObrigacoes || client.financeiro.inicioContrato;
  if (inicio && competencia < inicio.slice(0, competencia.length)) return false;
  const fim = client.financeiro.fimObrigacoes;
  if (fim && competencia >= fim.slice(0, competencia.length)) return false;
  return true;
}

/** Cliente em status de serviço de verdade (Ativo/Com pendência/Onboarding)
 * sempre conta — quem já parou (Suspenso/Em processo de cancelamento/
 * Encerrado) só entra nas rotinas/MRR quando financeiro.fimObrigacoes está
 * marcado, porque aí clienteAtivoNaCompetencia já sabe filtrar certinho por
 * competência (deixa passar os meses anteriores ao corte, barra os
 * posteriores); sem o corte marcado, mantém o comportamento de sempre
 * (some de tudo assim que para de ser atendido). */
export function clienteEmServicoOuComCorteMarcado(client: Pick<Client, "status" | "financeiro">): boolean {
  if (client.status === "Ativo" || client.status === "Com pendência" || client.status === "Onboarding") return true;
  return !!client.financeiro.fimObrigacoes;
}

export interface NotaDepartamento {
  nota: string;
  atualizadoEm?: string;
}

export interface Client {
  id: string;
  status: ClientStatus;
  dados: DadosCadastrais;
  socios: Socio[];
  contatos: Contato[];
  responsaveis: Responsaveis;
  segmento: string;
  tags: string[];
  financeiro: FinanceiroCliente;
  historicoFinanceiro: HistoricoFinanceiro[];
  onboarding: OnboardingChecklistItem[];
  notasDepartamentos?: Partial<Record<DepartamentoChave, NotaDepartamento>>;
  numeroFuncionarios?: number;
  leadOrigemId?: string;
  criadoEm: string;
}

// ---------- Licenças e vencimentos ----------

export const LICENCA_STATUS = ["Regular", "Vencendo", "Vencida", "Em renovação"] as const;
export type LicencaStatus = (typeof LICENCA_STATUS)[number];

export interface Licenca {
  id: string;
  clienteId: string;
  nome: string;
  status: LicencaStatus;
  dataEmissao?: string;
  dataVencimento: string;
  documentoId?: string;
  observacao?: string;
}

// ---------- Indicações ----------

export const INDICACAO_STATUS = ["Novo", "Em contato", "Convertido", "Perdido"] as const;
export type IndicacaoStatus = (typeof INDICACAO_STATUS)[number];

export interface Indicacao {
  id: string;
  clienteId: string;
  nomeIndicado: string;
  empresa?: string;
  contato?: string;
  status: IndicacaoStatus;
  data: string;
  observacao?: string;
  /** % de comissão combinada pela indicação. */
  comissaoPercentual?: number;
  /** Id do lead que gerou essa indicação automaticamente (quando a origem do
   * lead é "Indicação") — permite achar/atualizar o mesmo registro em vez de
   * duplicar quando o lead for editado de novo. */
  leadId?: string;
}

// ---------- Tarefas ----------

export type TaskPrioridade = "Baixa" | "Normal" | "Alta" | "Urgente";
export type TaskStatus =
  | "Não iniciada"
  | "Em andamento"
  | "Aguardando cliente"
  | "Aguardando órgão"
  | "Em análise"
  | "Concluída"
  | "Cancelada";

export interface Subtask {
  id: string;
  titulo: string;
  concluida: boolean;
}

export interface TaskComment {
  id: string;
  autor: string;
  data: string;
  texto: string;
}

export interface Task {
  id: string;
  titulo: string;
  descricao?: string;
  /** Cliente único da tarefa (caso comum). Em tarefa de vários clientes de
   * uma vez (ex: "Enviar boletos dia 05"), guarda o primeiro — é o que as
   * telas de um cliente específico usam pra listar as tarefas dele. */
  clienteId?: string;
  /** Presente só quando a tarefa é sobre mais de um cliente ao mesmo tempo
   * — a lista completa, incluindo o próprio clienteId. Ausente = tarefa de
   * um cliente só (ou nenhum). */
  clienteIds?: string[];
  departamento: Departamento;
  responsavelId: string;
  prioridade: TaskPrioridade;
  prazo: string;
  status: TaskStatus;
  recorrencia?: "Mensal" | "Semanal" | "Anual" | "Nenhuma";
  subtarefas: Subtask[];
  comentarios: TaskComment[];
}

// ---------- Obrigações ----------

export type ObligationStatus =
  | "A fazer"
  | "Em andamento"
  | "Concluído"
  | "Não aplicável"
  | "Aguardando informação"
  | "Em atraso";

export const OBLIGATION_STATUS: ObligationStatus[] = [
  "A fazer",
  "Em andamento",
  "Aguardando informação",
  "Em atraso",
  "Concluído",
  "Não aplicável",
];

export interface Obligation {
  id: string;
  tipo: string;
  clienteId: string;
  competencia: string;
  responsavelId: string;
  vencimento: string;
  status: ObligationStatus;
  dataConclusao?: string;
  protocolo?: string;
  observacoes?: string;
}

// ---------- Societário ----------

export type ProcessoSocietarioStatus =
  | "Solicitado"
  | "Documentação"
  | "Protocolo"
  | "Em análise"
  | "Exigência"
  | "Aprovado"
  | "Finalizado";

export interface EtapaProcesso {
  id: string;
  descricao: string;
  responsavelId: string;
  inicio: string;
  prazo: string;
  status: ChecklistStatus;
}

/**
 * Checklist padrão de uma abertura de empresa, agrupado pelas mesmas fases
 * do controle societário (Junta Comercial, Receita Federal, Prefeitura,
 * Estado, sistemas internos e demais obrigações).
 */
export const ETAPAS_ABERTURA_EMPRESA = [
  "Viabilidade",
  "DBE",
  "FCN/Integrador",
  "Pagamento Taxa",
  "Registro",
  "Gerar CNPJ",
  "Opção pelo Simples",
  "Procuração ECAC",
  "Inscrição Municipal",
  "Liberar emissão de NFSe",
  "Alvará",
  "Licenças",
  "Inscrição Estadual",
  "DTE/Sintegra",
  "Bombeiro",
  "Certificado Digital",
  "Cadastro no sistema contábil",
  "Cadastro no sistema de gestão",
  "Cadastro no banco (boleto)",
  "Fazer a opção do DET",
  "Fazer procuração FGTS",
  "Fazer contrato de prestação de serviço",
  "Marcar reunião de integração",
  "Adicionar dados do cliente nas planilhas",
  "Guardar documentos no Drive",
  "Enviar eventos eSocial",
  "Enviar DCTFWeb",
] as const;

/** Faixas de colunas de ETAPAS_ABERTURA_EMPRESA, com a cor de cada fase do controle societário. */
export const ETAPAS_ABERTURA_GRUPOS = [
  { label: "Junta Comercial", count: 5, color: "#2E5F7F" },
  { label: "Receita Federal", count: 3, color: "#4A7A8C" },
  { label: "Prefeitura", count: 4, color: "#B4691F" },
  { label: "Estado", count: 3, color: "#7A1F1F" },
  { label: "Demais obrigações", count: 12, color: "#9A5A72" },
] as const;

/** Checklist de uma alteração contratual, no mesmo formato do de abertura. */
export const ETAPAS_ALTERACAO_EMPRESA = [
  "Levantamento dos dados da alteração",
  "Preenchimento no formulário",
  "Viabilidade",
  "DBE",
  "FCN/Integrador",
  "Pagamento Taxa",
  "Registro",
  "Atualizar CNPJ",
  "Atualizar Inscrição Municipal",
  "Atualizar Alvará",
  "Atualizar Licenças",
  "Atualizar Inscrição Estadual",
  "DTE/Sintegra",
  "Atualizar Bombeiro",
  "Atualizar Fortes",
  "Atualizar Veri",
  "Atualizar aplicativo de gestão",
  "Atualizar no banco",
  "Guardar documentos no Drive",
] as const;

/** Faixas de colunas de ETAPAS_ALTERACAO_EMPRESA, com a cor de cada fase. */
export const ETAPAS_ALTERACAO_GRUPOS = [
  { label: "Levantamento e elaboração", count: 2, color: "#5C1420" },
  { label: "Junta Comercial", count: 5, color: "#2E5F7F" },
  { label: "Receita Federal", count: 1, color: "#4A7A8C" },
  { label: "Prefeitura", count: 3, color: "#B4691F" },
  { label: "Estado", count: 3, color: "#7A1F1F" },
  { label: "Demais obrigações", count: 5, color: "#9A5A72" },
] as const;

/** Checklist de uma baixa de empresa, no mesmo formato do de abertura/alteração. */
export const ETAPAS_BAIXA_EMPRESA = [
  "Enviar proposta comercial",
  "Receber pagamento dos 50%",
  "Cliente preencheu o Google Formulário",
  "E-CPF ou GOV.BR",
  "DBE",
  "FCN",
  "Assinar documentos",
  "Enviar documentos para a Junta",
  "Processo concluído na Junta Comercial",
  "Baixa da Inscrição Municipal",
  "Baixa da Inscrição Estadual",
  "Gerar CNDs",
] as const;

/** Faixas de colunas de ETAPAS_BAIXA_EMPRESA, com a cor de cada fase. */
export const ETAPAS_BAIXA_GRUPOS = [
  { label: "Comercial e levantamento", count: 3, color: "#5C1420" },
  { label: "Documentação e acessos", count: 3, color: "#2E5F7F" },
  { label: "Assinatura e protocolo", count: 3, color: "#4A7A8C" },
  { label: "Baixas e encerramento", count: 3, color: "#9A5A72" },
] as const;

/** Checklist de desenquadramento do MEI, no mesmo formato do de abertura —
 * com todos os órgãos (Junta Comercial, Receita Federal, Prefeitura e
 * Estado reaproveitados do checklist de Alteração), já que desenquadrar
 * também é uma mudança de dados da empresa. */
export const ETAPAS_DESENQUADRAMENTO_EMPRESA = [
  "Viabilidade",
  "DBE",
  "FCN/Integrador",
  "Pagamento Taxa",
  "Registro",
  "Confirmar bem a data do desenquadramento",
  "Solicitar o desenquadramento no portal",
  "Atualizar Inscrição Municipal",
  "Atualizar Alvará",
  "Atualizar Licenças",
  "Atualizar Inscrição Estadual",
  "DTE/Sintegra",
] as const;

/** Faixas de colunas de ETAPAS_DESENQUADRAMENTO_EMPRESA, com a cor de cada fase. */
export const ETAPAS_DESENQUADRAMENTO_GRUPOS = [
  { label: "Junta Comercial", count: 5, color: "#2E5F7F" },
  { label: "Receita Federal", count: 2, color: "#4A7A8C" },
  { label: "Prefeitura", count: 3, color: "#B4691F" },
  { label: "Estado", count: 2, color: "#7A1F1F" },
] as const;

export type PagamentoProcesso = "Pago" | "Parcial" | "Pendente";

export interface ProcessoSocietario {
  id: string;
  /** Ausente = processo avulso, sem vínculo com um cadastro de cliente (ver
   * clienteNomeAvulso) — ex: só uma abertura de MEI avulsa, alguém que não
   * virou cliente de assessoria. Só existe um Client de verdade (e esse
   * campo passa a ser preenchido) quando alguém clica "Virou cliente". */
  clienteId?: string;
  /** Nome de quem contratou o processo, só usado enquanto ele é avulso (sem
   * clienteId) — use nomeDoProcessoSocietario() pra resolver o nome certo. */
  clienteNomeAvulso?: string;
  tipoServico: string;
  responsavelId: string;
  orgao?: string;
  protocolo?: string;
  dataAbertura: string;
  prazo?: string;
  status: ProcessoSocietarioStatus;
  pendencias?: string;
  observacoes?: string;
  etapas: EtapaProcesso[];
  valorProcesso?: number;
  pagamento?: PagamentoProcesso;
  dataPagamento?: string;
  /** Quanto já entrou, só usado quando pagamento é "Parcial" — ex: cliente
   * pagou metade do valorProcesso e vai quitar o resto depois. */
  valorPago?: number;
  /** Data em que o restante (valorProcesso - valorPago) foi ou vai ser pago —
   * só usado quando pagamento é "Parcial", pra não perder a data do
   * pagamento parcial original (dataPagamento) quando o resto cai depois. */
  dataPagamentoRestante?: string;
  /** Banco em que o pagamento caiu — sem isso o processo fica de fora quando
   * o Financeiro filtra o "Recebido" por banco/tipo de pessoa. */
  banco?: string;
  tipoPessoa?: TipoPessoaRecebimento;
  /** Preenchida automaticamente quando o status vira "Finalizado" (e limpa
   * se voltar pra outro status) — usada pra calcular o tempo médio de
   * cada tipo de processo. */
  dataConclusao?: string;
  /** Documentos anexados ao processo (procuração, comprovantes etc.), salvos
   * no Drive do escritório — ver uploadAnexoProcessoSocietario. */
  anexos?: ProcessoAnexo[];
  /** Parceiro que indicou/trouxe esse processo (mesmo nome usado em
   * Client.dados.nomeParceiro) — permite medir quanto cada parceiro rendeu
   * em processos societários, e, se o cliente avulso "virar cliente", liga
   * o cadastro novo a esse mesmo parceiro automaticamente. */
  parceiro?: string;
}

export interface ProcessoAnexo {
  id: string;
  nome: string;
  url: string;
  enviadoEm: string; // "YYYY-MM-DD"
}

// ---------- Parcelamentos ----------

export type StatusEnvioParcelamento = "Enviado" | "Não enviado";

export interface Parcelamento {
  id: string;
  clienteNome: string;
  cnpjCpf?: string; // identifica o cliente do parcelamento (CNPJ ou CPF)
  /** Preenchido quando o parcelamento é de um cliente já cadastrado — vínculo
   * direto (por id) com o Client, mais confiável que casar por nome/CNPJ.
   * Sem isso, o parcelamento ainda pode ser "avulso" (cliente que não tem
   * cadastro completo) e segue casando por clienteNome/cnpjCpf. */
  clienteId?: string;
  nome: string;
  quantidadeParcelas?: number; // em quantas X — define por quantos meses o parcelamento se repete
  dataInicio: string; // "YYYY-MM-DD" — mês/ano da 1ª parcela
  observacoes?: string;
  criadoEm: string;
}

/** Um parcelamento existe (e precisa ser enviado) em cada competência dentro de
 * sua faixa de parcelas — este é o status de envio de UMA dessas competências. */
export interface EnvioParcelamento {
  id: string;
  parcelamentoId: string;
  competencia: string; // "YYYY-MM"
  status: StatusEnvioParcelamento;
}

// ---------- Boletos mensais ----------

export type StatusEmissaoBoleto = "Emitido" | "Não emitido";

/** Status de emissão do boleto de UM cliente em UMA competência. Valor e
 * vencimento vêm por padrão do cadastro financeiro do cliente (client.financeiro),
 * mas podem ser ajustados aqui para aquela competência específica (valor/vencimento
 * pontuais). "removido" tira o boleto da lista daquele mês (ex: cliente não precisou). */
export interface BoletoMensal {
  id: string;
  clienteId: string;
  competencia: string; // "YYYY-MM"
  status: StatusEmissaoBoleto;
  valor?: number;
  vencimento?: string; // "YYYY-MM-DD"
  removido?: boolean;
  /** Marcado quando o cliente efetivamente pagou o boleto. Alimenta o
   * dashboard do Financeiro (some para "Recebido" em vez de "Em aberto"). */
  recebido?: boolean;
  dataRecebimento?: string; // "YYYY-MM-DD"
  /** Valor efetivamente recebido — pode diferir de "valor" por juros/multa ou desconto. */
  valorRecebido?: number;
  /** Banco em que o boleto caiu — alimenta o filtro de banco do Financeiro. */
  banco?: string;
}

// ---------- NFSe mensal ----------

export type StatusEmissaoNfse = "Emitida" | "Não emitida";

/** Controle de emissão da nota fiscal de serviço eletrônica que o escritório
 * emite pro cliente todo mês. Valor vem por padrão do cadastro financeiro do
 * cliente (client.financeiro), mas pode ser ajustado por competência. */
export interface NotaFiscalMensal {
  id: string;
  clienteId: string;
  competencia: string; // "YYYY-MM"
  status: StatusEmissaoNfse;
  valor?: number;
  numeroNota?: string;
  removido?: boolean;
}

// ---------- Faturamento e impostos do cliente ----------

/** Faturamento e imposto pago pelo cliente numa competência — lançado à mão
 * pela equipe a partir da guia do mês (PGDAS no Simples Nacional, DAS no MEI
 * etc.), pra alimentar o dashboard de faturamento no Portal do Cliente. */
export interface FaturamentoMensal {
  id: string;
  clienteId: string;
  competencia: string; // "YYYY-MM"
  faturamento?: number;
  imposto?: number;
  observacao?: string;
  /** Link do PGDAS/guia lido automaticamente que gerou este lançamento —
   * fica salvo no Drive do cliente (categoria Guias) pra conferência depois. */
  pgdasUrl?: string;
  /** Vencimento do DAS dessa competência ("YYYY-MM-DD") — lido do Extrato
   * quando disponível, ou estimado (dia 20 do mês seguinte) quando não. */
  vencimento?: string;
  /** Preenchida quando o pagamento é confirmado (manual ou lido do Extrato)
   * — a situação exibida ("Pago"/"A vencer"/"Atrasado") deriva dela. */
  dataPagamento?: string;
  /** Anexo do Simples Nacional dessa apuração (I a V). */
  anexo?: string;
  /** RBT12 declarado nessa apuração (receita bruta dos 12 meses anteriores
   * ao PA) — vem direto do PGDAS/Extrato quando disponível. */
  rbt12?: number;
  /** Quebra do DAS por tributo, quando o PGDAS/Extrato traz o detalhamento —
   * alimenta o gráfico "Para onde vai o imposto". */
  tributos?: {
    irpj?: number;
    csll?: number;
    cofins?: number;
    pis?: number;
    inss?: number;
    icms?: number;
    ipi?: number;
    iss?: number;
  };
}

// ---------- Guias fiscais (DARF, GPS, DAS) ----------

export const TIPOS_GUIA_FISCAL = ["DARF", "GPS", "DAS"] as const;
export type TipoGuiaFiscal = (typeof TIPOS_GUIA_FISCAL)[number];

/** Guia de recolhimento (DARF/GPS/DAS) lida automaticamente do PDF ou
 * lançada à mão — fica disponível pro cliente ver no Portal e recalcular
 * o valor atualizado se pagar depois do vencimento (multa de mora). */
export interface GuiaFiscal {
  id: string;
  clienteId: string;
  tipo: TipoGuiaFiscal;
  competencia: string; // "YYYY-MM"
  vencimento: string; // "YYYY-MM-DD"
  valorOriginal: number;
  numeroDocumento?: string;
  observacao?: string;
  /** Link do PDF da guia, salvo no Drive do cliente (categoria Guias). */
  arquivoUrl?: string;
  /** Linha digitável (código de barras) lida do próprio PDF, pra o cliente
   * copiar e colar no banco sem precisar abrir o documento. */
  codigoBarras?: string;
  /** Código PIX "copia e cola" (BR Code), decodificado do QR code do próprio
   * PDF — não existe como texto no documento, só dentro da imagem do QR. */
  pixCopiaECola?: string;
  paga?: boolean;
  dataPagamento?: string;
}

/** Cadastro de "tipos de obrigação" (Obrigações → Configurações → Lista de
 * obrigações), no modelo do NIBO: cada obrigação cadastrada aqui descreve um
 * tipo de documento/rotina (nome, departamento, frequência, regra de
 * vencimento) usado pra diferenciar e padronizar os documentos entregues aos
 * clientes — não se confunde com as rotinas automáticas de departamento
 * (Fiscal/Contábil/DP/MEI) já existentes em obrigacoes-departamentos.ts. */
export const TIPOS_DE_OBRIGACAO = ["Pagamento", "Declaração", "Cadastral"] as const;
export type TipoDeObrigacao = (typeof TIPOS_DE_OBRIGACAO)[number];

export const FREQUENCIAS_OBRIGACAO = ["Mensal", "Bimestral", "Trimestral", "Semestral", "Anual", "Única"] as const;
export type FrequenciaObrigacao = (typeof FREQUENCIAS_OBRIGACAO)[number];

export const AJUSTES_DATA_NAO_UTIL = [
  "Dias Corridos - Antecipa",
  "Dias Corridos - Posterga",
  "Dias Úteis - Antecipa",
  "Dias Úteis - Posterga",
] as const;
export type AjusteDataNaoUtil = (typeof AJUSTES_DATA_NAO_UTIL)[number];

/** Vencimento específico pra uma competência (mês ou ano, conforme a
 * frequência) que sobrescreve o vencimento calculado pela regra padrão. */
export interface VencimentoEspecificoObrigacao {
  competencia: string; // "AAAA" (frequência Anual/Única) ou "AAAA-MM"
  frequencia?: FrequenciaObrigacao;
  novaMetaInterna?: number;
  novoVencimento?: string; // "YYYY-MM-DD"
}

export interface TipoObrigacao {
  id: string;
  nome: string;
  tipoDeObrigacao: TipoDeObrigacao;
  departamento: string;
  apelido?: string;
  status: "Ativo" | "Inativo";
  entregaSomenteFisica: boolean;
  controleVencimento: boolean;
  metaInterna?: number;
  recalculo: boolean;
  roboPadrao: boolean;
  frequencia: FrequenciaObrigacao;
  /** Mês de vencimento (1-12) — usado quando a frequência não é Mensal. */
  mesVencimento?: number;
  diaVencimento: number;
  ajusteDataNaoUtil: AjusteDataNaoUtil;
  sabadoDiaUtil: boolean;
  permissaoAcesso: boolean;
  vencimentosEspecificos: VencimentoEspecificoObrigacao[];
}

/** Conta/carteira que o PRÓPRIO cliente cria no Portal pra organizar a
 * gestão financeira da empresa dele (ex.: "Conta PJ", "Caixinha", "Cartão") —
 * não tem relação com o financeiro da Eleven (honorários/guias/boletos). */
export interface ContaFinanceiraCliente {
  id: string;
  clienteId: string;
  nome: string;
  saldoInicial: number;
  criadoEm: string;
}

export const TIPOS_LANCAMENTO_FINANCEIRO_CLIENTE = ["Entrada", "Saída"] as const;
export type TipoLancamentoFinanceiroCliente = (typeof TIPOS_LANCAMENTO_FINANCEIRO_CLIENTE)[number];

export const CATEGORIAS_LANCAMENTO_CLIENTE_SUGERIDAS = [
  "Vendas",
  "Serviços prestados",
  "Fornecedores",
  "Folha de pagamento",
  "Impostos e taxas",
  "Aluguel",
  "Energia/Água/Internet",
  "Marketing",
  "Transporte",
  "Outros",
];

/** Lançamento manual que o cliente registra em uma de suas contas, pra
 * acompanhar entradas e saídas da própria empresa dentro do Portal. */
export interface LancamentoFinanceiroCliente {
  id: string;
  clienteId: string;
  contaId: string;
  data: string; // "YYYY-MM-DD"
  descricao: string;
  categoria: string;
  tipo: TipoLancamentoFinanceiroCliente;
  valor: number;
  criadoEm: string;
}

// ---------- Recebimentos de parceiros ----------

export type StatusPagamentoParceiro = "Pago" | "Em aberto";

/** Controle mensal do que os clientes de parceiro pagam via PIX — não entram
 * em Boletos. Valor vem por padrão do cadastro financeiro do cliente
 * (client.financeiro.valorMensal), mas pode ser ajustado por competência. */
export interface RecebimentoParceiroMensal {
  id: string;
  clienteId: string;
  competencia: string; // "YYYY-MM"
  status: StatusPagamentoParceiro;
  valor?: number;
  /** Quanto o parceiro já pagou de fato nesse mês — pode ser menor que o
   * valor total (pagamento parcial/adiantamento). Ausente = comportamento
   * antigo (segue só o campo status). */
  valorPago?: number;
  dataPagamento?: string; // "YYYY-MM-DD"
  removido?: boolean;
  /** Banco em que o PIX caiu. */
  banco?: string;
  tipoPessoa?: TipoPessoaRecebimento;
}

/** Valor extra recorrente que um parceiro (não um cliente específico) paga
 * todo mês — ex: cobrança à parte por um sistema usado só por aquele
 * parceiro. Fica agrupado dentro do total do parceiro em Parceiros, mas
 * fora do que vem do cadastro de cada cliente. Mesmo padrão de
 * SistemaEscritorio: o valor é único e recorrente (editar aqui muda em
 * todos os meses); o que varia mês a mês (status/pagamento) fica em
 * PagamentoExtraParceiroMensal. */
export interface ExtraParceiro {
  id: string;
  nomeParceiro: string;
  descricao: string;
  valorMensal: number;
  /** Competência (YYYY-MM) a partir da qual esse valor passa a valer —
   * ausente = sempre valeu, igual FinanceiroCliente.inicioContrato. */
  inicioCompetencia?: string;
  /** Última competência (YYYY-MM) em que esse extra ainda aparece — ausente
   * = recorrente pra sempre (comportamento padrão). Igual a inicioCompetencia
   * = lançamento único, que some da lista depois daquele mês. Usado pra
   * extra avulso de parceiro (ex: indicação pontual), sem precisar de um
   * campo de parceiro dentro do Recebimento genérico. */
  fimCompetencia?: string;
}

/** Controle mensal (status/pagamento) de um ExtraParceiro — mesmo papel de
 * PagamentoSistemaMensal pros sistemas do escritório. */
export interface PagamentoExtraParceiroMensal {
  id: string;
  extraParceiroId: string;
  competencia: string; // "YYYY-MM"
  status: StatusPagamentoParceiro;
  /** Quanto já foi pago de fato nesse mês — ver RecebimentoParceiroMensal.valorPago. */
  valorPago?: number;
  dataPagamento?: string; // "YYYY-MM-DD"
  removido?: boolean;
  /** Banco em que o PIX caiu. */
  banco?: string;
  tipoPessoa?: TipoPessoaRecebimento;
}

// ---------- Certificados digitais ----------

export const CERTIFICADO_STATUS = ["Válido", "Aguardando Renovação", "Vencido"] as const;
export type CertificadoStatus = (typeof CERTIFICADO_STATUS)[number];

const DIAS_AGUARDANDO_RENOVACAO_CERTIFICADO = 15;

/** Status do certificado calculado na hora a partir do vencimento — não é
 * mais um campo escolhido à mão: vencido (já passou), aguardando renovação
 * (faltam 15 dias ou menos) ou válido (fora dessas duas janelas). */
export function statusAutomaticoCertificado(dataVencimento: string): CertificadoStatus {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const vencimento = new Date(`${dataVencimento}T00:00:00`);
  const dias = Math.round((vencimento.getTime() - hoje.getTime()) / 86_400_000);
  if (dias < 0) return "Vencido";
  if (dias <= DIAS_AGUARDANDO_RENOVACAO_CERTIFICADO) return "Aguardando Renovação";
  return "Válido";
}

export interface Certificado {
  id: string;
  clienteId: string;
  documento: string; // CPF/CNPJ
  tipo: "e-CPF A1" | "e-CNPJ A1" | "e-CPF A3" | "e-CNPJ A3";
  dataEmissao?: string;
  dataValidacao?: string;
  dataVencimento: string;
  protocolo?: string;
  status: CertificadoStatus;
  valor: number;
  formaPagamento?: string;
  responsavelId: string;
  documentoId?: string;
  senha?: string;
}

// ---------- Documentos ----------

export type DocumentoCategoria =
  | "Contratos"
  | "Documentos societários"
  | "Certificados"
  | "Procurações"
  | "Guias"
  | "Folha"
  | "Fiscal"
  | "Contábil"
  | "Relatórios"
  | "Comprovantes"
  | "Licenças"
  | "Extratos bancários"
  | "Notas fiscais"
  | "Boletos"
  | "Outros";

export interface Documento {
  id: string;
  clienteId: string;
  nome: string;
  categoria: DocumentoCategoria;
  dataArquivo: string;
  responsavelId: string;
  tamanho: string;
  /** Link do arquivo no Google Drive do escritório. */
  url?: string;
}

// ---------- Checklist mensal de documentos do cliente ----------
// (o que o escritório espera receber todo mês, tipo por tipo, tipo o
// checklist de rotinas fiscais só que do lado do Portal do Cliente)

export type StatusEnvioMensal = "Pendente" | "Em andamento" | "Concluído" | "Nada a enviar";
export const STATUS_ENVIO_MENSAL: StatusEnvioMensal[] = ["Pendente", "Em andamento", "Concluído", "Nada a enviar"];

export interface TipoDocumentoRecorrente {
  id: string;
  clienteId: string;
  nome: string;
  ativo: boolean;
  criadoEm: string;
  /** Em qual pasta/categoria o documento enviado pelo cliente cai — sem
   * isso definido, cai em "Outros" (pasta Docs Empresa). */
  categoria?: DocumentoCategoria;
}

export interface EnvioMensalDocumento {
  /** `${tipoId}-${competencia}` */
  id: string;
  clienteId: string;
  tipoId: string;
  /** "YYYY-MM" */
  competencia: string;
  status: StatusEnvioMensal;
  documentoId?: string;
}

// ---------- Painel de pendências (o que o escritório aguarda do cliente) ----------

export type PendenciaTipo = "Documento" | "Assinatura" | "Informação" | "Outro";
export type PendenciaStatus = "Pendente" | "Concluída";

export interface Pendencia {
  id: string;
  clienteId: string;
  titulo: string;
  tipo: PendenciaTipo;
  prazo?: string;
  status: PendenciaStatus;
  responsavelId?: string;
  criadoEm: string;
}

// ---------- Assinatura eletrônica (Autentique) ----------

export type StatusAssinatura = "Enviado" | "Assinado" | "Recusado" | "Erro";

export interface SignatarioContrato {
  publicId?: string;
  nome: string;
  email: string;
  assinado: boolean;
  recusado: boolean;
  dataAssinatura?: string;
  linkAssinatura?: string;
}

/** Envio de um contrato pra assinatura eletrônica via Autentique. O PDF em si
 * fica guardado só do lado da Autentique (não duplicamos no localStorage) —
 * aqui a gente rastreia só o id do documento lá e o status de cada
 * signatário, atualizado sob demanda pela rota de status. */
export interface ContratoAssinatura {
  id: string;
  clienteId: string;
  nomeArquivo: string;
  documentId: string;
  status: StatusAssinatura;
  signatarios: SignatarioContrato[];
  sandbox: boolean;
  /** Link do PDF assinado na Autentique, disponível assim que todo mundo assina. */
  pdfAssinadoUrl?: string;
  erro?: string;
  criadoEm: string;
  atualizadoEm: string;
}

// ---------- Log de auditoria ----------

/** Um evento de "quem fez o quê" no sistema, pra tela de Auditoria — cobre
 * as ações de maior risco (exclusões, ciclo de vida de cliente/colaborador,
 * mudanças de honorário e de permissão), não toda edição de campo. */
export interface AuditLogEntry {
  id: string;
  data: string; // ISO datetime
  autor: string;
  acao: string;
  modulo: string;
  detalhe?: string;
}

// ---------- Notificações ----------

export type NotificationTipo =
  | "urgente"
  | "certificado"
  | "comercial"
  | "financeiro"
  | "tarefa"
  | "licenca"
  | "fiscal"
  | "documento"
  | "reajuste";

export interface AppNotification {
  id: string;
  tipo: NotificationTipo;
  titulo: string;
  descricao: string;
  data: string;
  lida: boolean;
  href?: string;
  /** Ausente = alerta geral, visível pra equipe inteira (ex: licença
   * vencendo). Quando definido, só aparece pra esse colaborador (ex: "tarefa
   * atribuída a você"). */
  destinatarioId?: string;
}

// ---------- Checklist de rotinas contábeis ----------

export const ROTINAS_CONTABEIS_MENSAIS = [
  "Receber extratos bancários PDF e OFX",
  "Cobrar dos clientes documentos faltantes",
  "Classificar",
  "Importar DP",
  "Importar Fiscal",
  "Imposto",
  "Conciliar Banco",
  "Conciliar cliente e fornecedores",
  "Validar balancete com cliente",
] as const;

export const ROTINAS_CONTABEIS_ANUAIS = [
  "Balanço",
  "DRE",
  "DLPA",
  "DMPL",
  "Notas Explicativas",
  "Livro Diário",
  "Registro Junta Comercial",
  "Envio SPED ECD",
] as const;

export const CHECKLIST_STATUS = ["OK", "Pendente", "Em andamento", "Dispensada"] as const;
export type ChecklistStatus = (typeof CHECKLIST_STATUS)[number];

export interface ChecklistEntry {
  id: string;
  clienteId: string;
  /** "YYYY-MM" para rotinas mensais, "YYYY" para rotinas anuais. */
  competencia: string;
  rotina: string;
  status: ChecklistStatus;
}

/** Marca que um cliente nunca precisa cumprir essa rotina (ex: dispensado
 * de uma obrigação por decisão contábil) — o checklist passa a mostrar
 * "Dispensada" automaticamente em todo mês sem marcação própria, até que
 * algum mês específico seja marcado manualmente (o que sempre tem
 * prioridade sobre essa dispensa permanente). */
export interface DispensaRotina {
  id: string;
  clienteId: string;
  setor: "Fiscal" | "Contábil" | "Departamento Pessoal" | "MEI";
  rotina: string;
}

// ---------- Checklist de rotinas fiscais ----------

export const ROTINAS_FISCAIS_MENSAIS = [
  "Importação de Notas",
  "Classificação de documentos fiscais",
  "Fechamento do PGDAS",
  "Envio da guia do DAS",
  "Emissão de livros fiscais",
  "Emissão guia DAE",
  "DeSTDA",
  "EFD-ICMS",
  "EFD-Reinf",
  "GIA-ST",
  "Encerramento ISS",
  "Checar recebimento das guias pelo cliente",
  "Contabilizar movimentos",
  "Exportar pro contábil",
] as const;

/**
 * Obrigação fiscal anual varia por enquadramento tributário — e clientes da
 * área da saúde (tag #Saúde) acumulam a DMED além da obrigação do regime.
 */
export function obrigacaoAnualPorRegime(regime: DadosCadastrais["regimeTributario"]): string {
  if (regime === "MEI") return "DASN-MEI";
  if (regime === "Simples Nacional") return "DEFIS";
  if (regime === "Doméstica") return "—";
  return "ECF";
}

/** Empregador doméstico não tem obrigação fiscal anual (nem DEFIS/DASN-MEI/ECF
 * — é regido só pelo eSocial doméstico, mensal, à parte desse checklist). */
export function rotinasFiscaisAnuais(client: Pick<Client, "dados" | "tags">): string[] {
  if (client.dados.regimeTributario === "Doméstica") return [];
  const base = obrigacaoAnualPorRegime(client.dados.regimeTributario);
  return client.tags.includes("#Saúde") ? [base, "DMED"] : [base];
}

/** Rotinas exclusivas de quem apura pelo regime normal (PGDAS, DAS, EFDs,
 * livros fiscais...) — um MEI "puro" não faz nada disso, só quando o
 * cadastro marca "contabilidade regular" (cliente que, mesmo sendo MEI,
 * mantém contabilidade completa). */
const ROTINAS_EXCLUSIVAS_REGIME_NORMAL = [
  "Fechamento do PGDAS",
  "Envio da guia do DAS",
  "Emissão de livros fiscais",
  "DeSTDA",
  "EFD-ICMS",
  "EFD-Reinf",
  "GIA-ST",
  "Encerramento ISS",
] as const;

/** Rotinas fiscais mensais aplicáveis ao cliente, seguindo o regime tributário
 * cadastrado em Clientes: as rotinas do regime normal (PGDAS, DAS, EFDs etc.)
 * só entram para o MEI se o cadastro marcar "contabilidade regular" — sem
 * isso, ficam travadas. A emissão do DAS MEI em si tem módulo próprio (MEI),
 * não entra nesse checklist. */
export function rotinasFiscaisMensaisFor(client: Pick<Client, "dados">): string[] {
  if (client.dados.regimeTributario === "Doméstica") return [];
  const isMei = client.dados.regimeTributario === "MEI";
  if (isMei && !client.dados.contabilidadeRegular) {
    return ROTINAS_FISCAIS_MENSAIS.filter((r) => !(ROTINAS_EXCLUSIVAS_REGIME_NORMAL as readonly string[]).includes(r));
  }
  return [...ROTINAS_FISCAIS_MENSAIS];
}

/** Rotinas contábeis (mensais ou anuais) aplicáveis ao cliente — um MEI só
 * tem contabilidade formal (e, portanto, essas rotinas) quando o cadastro
 * marca "contabilidade regular"; sem isso, nenhuma rotina contábil se aplica.
 * Empregador doméstico (pessoa física) nunca tem contabilidade formal. */
export function rotinasContabeisFor(client: Pick<Client, "dados">, rotinas: readonly string[]): string[] {
  if (client.dados.regimeTributario === "Doméstica") return [];
  if (client.dados.regimeTributario === "MEI" && !client.dados.contabilidadeRegular) return [];
  return [...rotinas];
}

/** Rotinas mensais fixas/variáveis do Departamento Pessoal aplicáveis ao
 * cliente — um MEI só tem folha de pagamento (e, portanto, essas rotinas)
 * quando o cadastro marca "possui folha"; sem isso, nenhuma se aplica. */
export function rotinasPessoalMensalFor(client: Pick<Client, "dados">, rotinas: readonly string[]): string[] {
  if (client.dados.regimeTributario === "MEI" && !client.dados.possuiFolhaMei) return [];
  return [...rotinas];
}

// ---------- Checklist de rotinas do Departamento Pessoal ----------

export const ROTINAS_PESSOAL_FIXAS = [
  "Solicitar documentação da folha de pagamento",
  "Conferência folha de ponto e variáveis da folha",
  "Processar e enviar recibos/folhas de pagamento",
  "Entrega da DCTFWeb",
  "Emissão e Envio do FGTS",
  "Emissão e Envio do INSS e IRRF",
] as const;

export const ROTINAS_PESSOAL_VARIAVEIS = [
  "Classificar",
  "Lançar no sistema",
  "Importar DP",
  "Conciliar Banco",
  "Validar balanço com cliente",
] as const;

/** Obrigação anual do Departamento Pessoal — só se aplica a clientes com folha ativa. */
export const ROTINA_PESSOAL_ANUAL = "DCTFWeb 13ª";

export function possuiFuncionarios(client: Pick<Client, "numeroFuncionarios">): boolean {
  return (client.numeroFuncionarios ?? 0) > 0;
}

// ---------- Checklist mensal exclusivo do MEI ----------

export const ROTINAS_MEI = [
  "Emissão de DAS MEI",
  "Solicitar extratos aos cliente",
  "Conferir Notas Emitidas",
  "Preencher a Planilha",
  "Gerar o relatório",
] as const;

// ---------- Funcionários (Férias, 13º e Rescisão) ----------

export type TipoFuncionario = "CLT" | "MEI" | "Doméstico";

/** Um período aquisitivo de férias já concluído (férias programadas e
 * confirmadas) — histórico usado pra saber em que período aquisitivo o
 * funcionário está agora (índice = historicoFerias.length). */
export interface FeriasRegistro {
  indice: number;
  periodoInicio: string;
  periodoFim: string;
  feriasInicio: string;
  feriasFim: string;
}

export interface Decimo13Registro {
  ano: string;
  primeiraParcelaPaga: boolean;
  segundaParcelaPaga: boolean;
}

export const RESCISAO_CHECKLIST = [
  "03 vias Rescisão Contratual (2 do funcionário, 1 da empresa)",
  "02 vias Aviso (1 do funcionário, 1 da empresa)",
  "01 via Ficha do Funcionário (empresa)",
  "02 vias Cálculo de médias (1 do funcionário, 1 da empresa)",
  "01 via Ocorrências (funcionário)",
  "02 vias Carta de recomendação (funcionário)",
  "03 vias PPP (2 do funcionário, 1 da empresa — Técnico de segurança do trabalho)",
  "Extrato do FGTS atualizado (funcionário e empresa)",
  "02 vias ASO Demissional (1 da empresa, 1 do funcionário — funcionário precisa fazer)",
  "01 via Comprovante de rendimentos para IR (funcionário)",
  "Seguro-desemprego (canhoto com a empresa, restante com o funcionário)",
  "Multa FGTS",
] as const;

export interface RescisaoChecklistItem {
  id: string;
  label: string;
  concluido: boolean;
}

export interface Rescisao {
  dataDesligamento: string;
  motivo?: string;
  checklist: RescisaoChecklistItem[];
}

export interface Funcionario {
  id: string;
  clienteId: string;
  nome: string;
  dataAdmissao: string;
  tipo: TipoFuncionario;
  observacoes?: string;
  ativo: boolean;
  historicoFerias: FeriasRegistro[];
  /** Datas programadas pro período aquisitivo em aberto (ainda não
   * confirmadas em historicoFerias). */
  feriasProgramadasInicio?: string;
  feriasProgramadasFim?: string;
  decimosTerceiros: Decimo13Registro[];
  rescisao?: Rescisao;
}

// ---------- Convenções coletivas ----------

/**
 * Convenção/acordo coletivo de um sindicato — não é por cliente (vários
 * clientes podem cair na mesma categoria/sindicato), fica como uma
 * biblioteca única em Departamento Pessoal. Guarda tanto o anexo (PDF da
 * convenção, salvo no Drive do escritório) quanto um resumo direto na tela
 * dos pontos que mais importam no dia a dia (piso salarial, principais
 * direitos/obrigações), pra não precisar abrir o PDF toda vez.
 */
export interface ConvencaoColetiva {
  id: string;
  /** Nome curto pra exibir em destaque (ex: "Sindicato Borracharia SP") —
   * o sindicato (nome legal completo) continua guardado abaixo, só não é o
   * mais prático de ler rapidamente numa lista. */
  apelido?: string;
  sindicato: string;
  categoria?: string;
  numeroRegistroMte?: string;
  vigenciaInicio: string;
  vigenciaFim: string;
  pisoSalarial?: number;
  /** Tabela de pisos por função, quando a convenção define mais de um (ex:
   * "a) Confeiteiro, Padeiro... R$ 1.859,00", "b) Auxiliares... R$ 1.750,00")
   * em vez de um valor único — lida da cláusula de piso salarial. */
  pisosSalariais?: ConvencaoPisoSalarial[];
  /** % do reajuste salarial do período (cláusula de reajuste). */
  reajusteSalarialPct?: number;
  /** % da contribuição confederativa (descontada do empregado). */
  contribuicaoConfederativaPct?: number;
  /** Algumas convenções cobram a contribuição confederativa (geralmente da
   * empresa/patronal) como valor fixo em R$ em vez de %. */
  contribuicaoConfederativaValor?: number;
  /** % da contribuição assistencial dos empregados. */
  contribuicaoAssistencialPct?: number;
  /** Idem contribuicaoConfederativaValor, pra contribuição assistencial. */
  contribuicaoAssistencialValor?: number;
  /** Data-base da categoria, em texto livre (ex: "primeiro de junho"). */
  dataBase?: string;
  /** Clientes ou categoria de empresas abrangidos por essa convenção —
   * texto livre (ex: "Comércio varejista — CE", ou nomes específicos). */
  abrangencia?: string;
  /** Clientes cadastrados que pertencem a esse sindicato/categoria. */
  clientesIds?: string[];
  /** Resumo dos principais direitos/obrigações/benefícios — anotado à mão,
   * pra consulta rápida sem precisar abrir o PDF. */
  resumo?: string;
  /** Biblioteca de cláusulas lida automaticamente do PDF (número, título,
   * texto, agrupadas pelos cabeçalhos de seção do próprio documento) — o
   * "resumo por tópicos" completo, sem precisar abrir o PDF pra achar uma
   * cláusula específica (ex: contribuições, adicionais, estabilidades). */
  clausulas?: ConvencaoClausula[];
  /** Pontos-chave extraídos automaticamente das cláusulas (vale-alimentação,
   * jornada, estabilidade, multas etc.) — um resumo rápido em tópicos pra não
   * precisar abrir/buscar na biblioteca de cláusulas inteira. */
  pontosImportantes?: string[];
  anexoNome?: string;
  anexoUrl?: string;
}

export interface ConvencaoClausula {
  /** Grupo/tópico macro onde essa cláusula está (ex: "CONTRIBUIÇÕES SINDICAIS"). */
  grupo?: string;
  /** "Cláusula Sexagésima Quinta" */
  numero: string;
  /** "DA CONTRIBUIÇÃO CONFEDERATIVA DO EMPREGADO" */
  titulo: string;
  texto: string;
}

export interface ConvencaoPisoSalarial {
  /** "CONFEITEIRO, PADEIRO, COZINHEIRO..." */
  funcao: string;
  /** Valor em R$, quando a função tem um valor explícito (ausente quando o
   * texto diz só "um salário-mínimo vigente", sem número). */
  valor?: number;
  /** Texto original do valor ("R$ 1.859,00" ou "um salário-mínimo vigente"). */
  valorTexto: string;
}

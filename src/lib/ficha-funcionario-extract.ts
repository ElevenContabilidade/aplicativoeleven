const DATE_RE = /(\d{2})\/(\d{2})\/(\d{4})/;
const CNPJ_RE = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/;

function toIso(match: RegExpMatchArray): string {
  const [, dd, mm, yyyy] = match;
  return `${yyyy}-${mm}-${dd}`;
}

function findCnpj(text: string): string | undefined {
  return text.match(CNPJ_RE)?.[0];
}

/**
 * O "Registro de Empregado" extrai o nome fora de ordem: o valor (nome) vem
 * ANTES do título da seção "Dados Pessoais", enquanto o rótulo "Nome:" só
 * aparece bem depois (já associado a outro campo) — não dá pra usar o rótulo.
 * O código do funcionário (6 dígitos, ex: "000002") sempre aparece logo antes
 * do nome nessa mesma ordem invertida, servindo de âncora confiável: nenhum
 * outro campo da ficha (CEP, código de município, atividade econômica) tem
 * exatamente 6 dígitos consecutivos como token isolado.
 */
function findNome(text: string): string | undefined {
  const match = text.match(/\b\d{6}\b\s+(.+?)\s+Dados Pessoais\b/);
  return match?.[1].trim();
}

/** Mesma inversão da ficha: a data de admissão vem antes do rótulo "Admissão:". */
function findAdmissao(text: string): string | undefined {
  const match = text.match(new RegExp(`${DATE_RE.source}\\s+Admiss[ãa]o:`));
  return match ? toIso(match) : undefined;
}

function findPeriodo(text: string, label: string): { inicio: string; fim: string } | undefined {
  const idx = text.indexOf(label);
  if (idx === -1) return undefined;
  const slice = text.slice(idx, idx + label.length + 40);
  const datas = [...slice.matchAll(new RegExp(DATE_RE.source, "g"))];
  if (datas.length < 2) return undefined;
  return { inicio: toIso(datas[0]), fim: toIso(datas[1]) };
}

export interface FichaFuncionario {
  cnpj?: string;
  nome?: string;
  /** "YYYY-MM-DD" */
  admissao?: string;
  /** Período aquisitivo impresso na ficha — só pra conferência; o período
   * ativo de verdade é sempre recalculado a partir da admissão (ver
   * lib/ferias.ts periodoAtivo), não lido daqui. */
  periodoAquisitivoInicio?: string;
  periodoAquisitivoFim?: string;
  /** "Período de Gozo" — vira feriasProgramadasInicio/Fim ao confirmar. */
  feriasInicio?: string;
  feriasFim?: string;
}

function parseBlocoFortes(blocoText: string): FichaFuncionario {
  const periodoAquisitivo = findPeriodo(blocoText, "Período Aquisitivo:");
  const gozo = findPeriodo(blocoText, "Período de Gozo:");
  return {
    cnpj: findCnpj(blocoText),
    nome: findNome(blocoText),
    admissao: findAdmissao(blocoText),
    periodoAquisitivoInicio: periodoAquisitivo?.inicio,
    periodoAquisitivoFim: periodoAquisitivo?.fim,
    feriasInicio: gozo?.inicio,
    feriasFim: gozo?.fim,
  };
}

/** Pega um trecho de `text` começando em `label` (ou undefined se não achar),
 * limitado a `window` caracteres — mesma técnica de pgdas-extract.ts. */
function sliceAfter(text: string, label: string, window: number): string | undefined {
  const idx = text.indexOf(label);
  if (idx === -1) return undefined;
  return text.slice(idx, idx + window);
}

/**
 * Relatório "Dados Cadastrais e Contratuais do Trabalhador" do próprio
 * eSocial (bem diferente do "Registro de Empregado" de software de folha):
 * ordem de leitura normal (rótulo antes do valor), mas duas seções —
 * "EMPREGADOR:" e "EMPREGADO:" — repetem os mesmos rótulos ("Nome:",
 * "CPF:"), então cada campo precisa ser lido dentro da fatia certa pra não
 * pegar o nome/documento errado. Empregador pode ser pessoa física (CPF,
 * caso comum de patrão doméstico) ou jurídica (CNPJ) — aceita os dois. Só
 * traz cadastro + admissão: esse relatório não tem férias, 13º nem
 * rescisão.
 */
function parseEsocial(text: string): FichaFuncionario {
  const empregadorSlice = sliceAfter(text, "EMPREGADOR:", 150);
  const documento = empregadorSlice?.match(/CPF:\s*(\d{11})|CNPJ:\s*(\d{14})/);
  const empregadoSlice = sliceAfter(text, "EMPREGADO:", 150);
  const nome = empregadoSlice?.match(/Nome:\s*(.+?)\s*CPF:/)?.[1].trim();
  const admissaoMatch = text.match(new RegExp(`Data da Admiss[ãa]o:\\s*${DATE_RE.source}`));
  return {
    cnpj: documento ? (documento[1] ?? documento[2]) : undefined,
    nome,
    admissao: admissaoMatch ? toIso(admissaoMatch) : undefined,
  };
}

/**
 * Lê uma ou mais fichas de funcionário do texto de um PDF — reconhece dois
 * formatos diferentes (cada um com sua própria lógica de leitura, por causa
 * da ordem diferente que cada um usa) e devolve tudo no mesmo formato:
 *
 * - "Registro de Empregado" (software de folha, ex: Fortes) — traz
 *   admissão e férias (Período de Gozo); várias fichas podem vir coladas
 *   num único PDF, uma por página.
 * - "Dados Cadastrais e Contratuais do Trabalhador" (relatório do próprio
 *   eSocial) — só traz cadastro + admissão (sem férias/13º/rescisão); o
 *   PDF inteiro é SEMPRE um único trabalhador, mesmo com várias páginas.
 *
 * Nenhum dos dois traz 13º ou rescisão: o campo "Desligamento" do Registro
 * de Empregado vem em ordem trocada demais pra extrair com segurança, e o
 * relatório do eSocial não tem nada sobre isso — ficam de fora até aparecer
 * um documento de rescisão de verdade pra basear o parser nele.
 */
export function extractFichasFuncionario(rawText: string): FichaFuncionario[] {
  const text = rawText.replace(/\s+/g, " ");

  if (text.includes("Dados Cadastrais e Contratuais do") && text.includes("EMPREGADOR:")) {
    const ficha = parseEsocial(text);
    return ficha.nome ? [ficha] : [];
  }

  const blocos = text
    .split(/(?=REGISTRO DE EMPREGADO)/i)
    .map((b) => b.trim())
    .filter(Boolean);
  return blocos.map(parseBlocoFortes).filter((f) => !!f.nome);
}

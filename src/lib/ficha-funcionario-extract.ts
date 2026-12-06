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

function parseBloco(blocoText: string): FichaFuncionario {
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

/**
 * Lê um ou mais "Registro de Empregado" do texto de um PDF (cada ficha vira
 * um item) — formato padrão de ficha de funcionário (dados contratuais +
 * férias), uma por página normalmente, mas também aceita várias fichas
 * coladas num único PDF. Só traz admissão e férias (Período de Gozo): a
 * ficha não tem 13º nem rescisão, e o campo "Desligamento" da ficha vem em
 * ordem trocada demais pra extrair com segurança — fica de fora até
 * aparecer um documento de rescisão de verdade pra basear o parser nele.
 */
export function extractFichasFuncionario(rawText: string): FichaFuncionario[] {
  const text = rawText.replace(/\s+/g, " ");
  const blocos = text
    .split(/(?=REGISTRO DE EMPREGADO)/i)
    .map((b) => b.trim())
    .filter(Boolean);
  return blocos.map(parseBloco).filter((f) => !!f.nome);
}

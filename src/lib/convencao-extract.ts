import type { ConvencaoClausula, ConvencaoPisoSalarial } from "@/lib/types";

const MESES: Record<string, string> = {
  janeiro: "01", fevereiro: "02", março: "03", marco: "03", abril: "04",
  maio: "05", junho: "06", julho: "07", agosto: "08", setembro: "09",
  outubro: "10", novembro: "11", dezembro: "12",
};
const MES_NOME_RE = Object.keys(MESES).join("|");
/** "01º de junho de 2025" ou "31 de maio de 2027" — convenções escrevem a
 * data por extenso, diferente da ficha de funcionário (dd/mm/aaaa). */
const DATA_EXTENSA_RE = new RegExp(`(\\d{1,2})º?\\s+de\\s+(${MES_NOME_RE})\\s+de\\s+(\\d{4})`, "i");

function toIsoExtenso(match: RegExpMatchArray): string {
  const [, dia, mesNome, ano] = match;
  const mes = MESES[mesNome.toLowerCase()];
  return `${ano}-${mes}-${dia.padStart(2, "0")}`;
}

function findNumeroRegistroMte(text: string): string | undefined {
  return text.match(/NÚMERO DE REGISTRO NO MTE:\s*(\S+)/i)?.[1];
}

/** Toda convenção tem dois sindicatos (patronal e dos trabalhadores) — prioriza
 * o dos trabalhadores (é o que importa pros direitos/obrigações que a Kauane
 * quer acompanhar), caindo no primeiro que achar se não identificar qual é.
 * A frase entre o nome do sindicato e o CNPJ varia bastante entre documentos
 * ("CNPJ n. X", "pessoa jurídica de direito privado, inscrita no CNPJ sob nº
 * X"...) — em vez de tentar prever todas, ancora direto no formato do NÚMERO
 * do CNPJ (sempre igual), que é o ponto fixo confiável, e depois limpa
 * qualquer sobra de frase de ligação colada no fim do nome capturado. O
 * número às vezes vem com espaço solto no meio (ex: "0001- 28", artefato da
 * extração do PDF) — o padrão tolera isso. */
const CNPJ_NUMERO_RE = "\\d{2}\\.\\s?\\d{3}\\.\\s?\\d{3}\\/\\s?\\d{4}\\s?-\\s?\\d{2}";
const SINDICATO_CONECTOR_RE =
  /,?\s*(pessoa jurídica de direito privado,?\s*)?(inscrit[ao] no )?CNPJ(\/MF)?\s*(sob\s*)?(o\s+)?(n[ºo°.]?\s*)?:?\s*$/i;
function findSindicato(text: string): string | undefined {
  // Às vezes o sindicato dos trabalhadores vem abreviado ("SIND TRAB NA IND
  // DA CONSTRUÇÃO..." em vez de "SINDICATO DOS TRABALHADORES...") — \bSIND\b
  // sozinho (sem "ICATO") também bate, e o teste de qual é "dos
  // trabalhadores" aceita "TRAB" abreviado também.
  const re = new RegExp(`\\bSIND(?:ICATO)?\\b\\s+(.{5,250}?)${CNPJ_NUMERO_RE}`, "gi");
  const candidatos = [...text.matchAll(re)].map((m) => `SINDICATO ${m[1].replace(SINDICATO_CONECTOR_RE, "").trim().replace(/,$/, "").trim()}`);
  if (candidatos.length === 0) return undefined;
  const dosTrabalhadores = candidatos.find((c) => /TRABALHADOR|EMPREGADO|\bTRAB\b/i.test(c));
  return dosTrabalhadores ?? candidatos[0];
}

/** Documentos sem o cabeçalho padrão do Mediador às vezes mencionam
 * "vigência" várias vezes antes da cláusula de verdade (cabeçalho repetido
 * em toda página, datas em formato numérico em alguma cláusula de reajuste
 * etc.) — tenta cada ocorrência da palavra até achar uma com as duas datas
 * por extenso de verdade, em vez de desistir na primeira que não serve. */
function findVigencia(text: string): { inicio?: string; fim?: string } {
  for (const m of text.matchAll(/VIG[ÊE]NCIA/gi)) {
    const slice = text.slice(m.index, m.index + 300);
    const datas = [...slice.matchAll(new RegExp(DATA_EXTENSA_RE.source, "gi"))];
    if (datas.length >= 2) return { inicio: toIsoExtenso(datas[0]), fim: toIsoExtenso(datas[1]) };
  }
  return {};
}

/** Algumas convenções repetem a frase-padrão do Mediador antes de dizer a
 * categoria de verdade ("abrangerá a(s) categoria(s)   A presente Convenção
 * Coletiva de Trabalho abrangerá a categoria dos trabalhadores..."), que sem
 * esse corte vinha inteira pro campo Categoria. */
const CATEGORIA_PREAMBULO_RE = /^A presente Convenção Coletiva de Trabalho abrangerá a\s+categoria\s+/i;
function findAbrangencia(text: string): { categoria?: string; abrangencia?: string } {
  const match = text.match(/categoria\(s\)\s*(.+?)\s*,\s*com abrangência territorial em\s*(.+?)\s*\./i);
  if (match) {
    const [, categoriaBruta, territorio] = match;
    const categoria = categoriaBruta.replace(CATEGORIA_PREAMBULO_RE, "").trim();
    return { categoria, abrangencia: `${categoria} — ${territorio.trim()}` };
  }
  // Documentos que não vêm do padrão de exportação do Mediador descrevem a
  // categoria com texto livre, sem o "com abrangência territorial em" —
  // ex: "abrange os empregados... no âmbito da categoria econômica - X".
  const matchLivre = text.match(/categoria\s+econ[ôo]mica\s*-\s*(.+?)\s*(?:integrante|representad|\.)/i);
  if (matchLivre) {
    const categoria = matchLivre[1].trim();
    return { categoria, abrangencia: categoria };
  }
  return {};
}

/** Nem toda convenção tem um piso único ("piso salarial de R$ X") — muitas
 * listam um piso por função (a, b, c...). Sem a frase exata, cai pro
 * primeiro valor em R$ mencionado logo depois de "piso salarial" (geral-
 * mente o da função que abre a lista) — aproximado, mas melhor que nada. */
function parseValorBR(valor: string): number {
  return Number(valor.replace(/\./g, "").replace(",", "."));
}
function findPisoSalarial(text: string): number | undefined {
  const direto = text.match(/piso salarial de R\$\s*([\d.,]+)/i);
  if (direto) return parseValorBR(direto[1]);
  // Documentos que descrevem o reajuste como "X%, com referência ao salário
  // de R$Y, ficando um piso Z" — o valor que importa é Z (o piso NOVO), não
  // Y (a referência antiga) — às vezes vem sem "R$" na frente mesmo.
  const ficandoPiso = text.match(/ficando\s+(?:um\s+)?piso\s+(?:de\s+)?(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i);
  if (ficandoPiso) return parseValorBR(ficandoPiso[1]);
  const idx = text.search(/piso salarial/i);
  if (idx === -1) return undefined;
  const janela = text.slice(idx, idx + 600);
  const valor = janela.match(/R\$\s*([\d.,]+)/);
  return valor ? parseValorBR(valor[1]) : undefined;
}

function findPercentualPerto(text: string, ancora: string, janela = 600): number | undefined {
  const idx = text.search(new RegExp(ancora, "i"));
  if (idx === -1) return undefined;
  const slice = text.slice(idx, idx + janela);
  const match = slice.match(/([\d]+(?:,\d+)?)\s*%/);
  return match ? Number(match[1].replace(",", ".")) : undefined;
}

/** Contribuições sindicais (confederativa/assistencial) às vezes são um
 * valor fixo em R$ em vez de %, geralmente as cobradas da empresa (patronal)
 * — pega o primeiro valor em R$ perto do âncora, só quando não achou %. */
function findValorPerto(text: string, ancora: string, janela = 600): number | undefined {
  const idx = text.search(new RegExp(ancora, "i"));
  if (idx === -1) return undefined;
  const slice = text.slice(idx, idx + janela);
  const match = slice.match(/R\$\s*([\d.,]+)/);
  return match ? Number(match[1].replace(/\./g, "").replace(",", ".")) : undefined;
}

/** Entre "data-base" e a palavra "em" (que introduz o mês) às vezes vem uma
 * oração inteira colada ("data-base da categoria, incluindo os referidos
 * pisos salariais, em 01º de janeiro") — a janela de até 80 chars absorve
 * esse tipo de inciso sem precisar prever o texto exato dele. */
function findDataBase(text: string): string | undefined {
  const match = text.match(/data-base[^.]{0,80}?\bem\s*([^.,]+)/i);
  return match?.[1].trim();
}

/** Muitas convenções (ex: panificação) não têm um piso único — listam um
 * valor por função na própria cláusula de piso salarial, item por item ("a)
 * Confeiteiro...: R$ X; b) Auxiliares...: R$ Y..."). O separador entre a
 * função e o valor varia (":", "," ou nada) — por isso é opcional aqui. Nem
 * toda função tem um valor em R$: "um salário-mínimo vigente" também conta
 * (sem número, mas ainda é informação útil pro dashboard).
 *
 * Busca direto no texto (não na biblioteca de cláusulas já separada) porque
 * algumas convenções escrevem o título da cláusula sem hífen ("CLÁUSULA
 * SEGUNDA PISOS" em vez de "CLÁUSULA SEGUNDA - PISOS"), o que o parser de
 * cláusulas (CLAUSULA_RE, que exige hífen) não reconhece como cláusula
 * nenhuma — aqui usa só "CLÁUSULA ... PISO" como âncora, sem depender do
 * hífen, até a próxima cláusula começar. */
function extractPisosSalariais(text: string): ConvencaoPisoSalarial[] {
  const idx = text.search(/CL[ÁA]USULA[^.]{0,40}PISO/i);
  if (idx === -1) return [];
  const restoDaProxima = text.slice(idx + 10).search(/CL[ÁA]USULA\s+[A-ZÀ-Ú]/i);
  const corpo = restoDaProxima === -1 ? text.slice(idx, idx + 3000) : text.slice(idx, idx + 10 + restoDaProxima);
  const pisos: ConvencaoPisoSalarial[] = [];
  const re = /\b([a-z])\)\s*([A-ZÀ-Ú][^:;.]+?)\s*[:,]?\s*((?:R\$\s*[\d.,]+)|(?:um sal[áa]rio[- ]m[íi]nimo[^;.]*))/gi;
  const matches = [...corpo.matchAll(re)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const funcao = m[2].trim();
    // Algumas convenções mostram o salário-mínimo de referência ANTES de
    // calcular o piso de verdade ("= salario mínimo de 2026 = R$ 1.621,00 +
    // (...) então o valor do piso fica R$ 1.701,00") — o primeiro R$ do item
    // não é o piso, é só a base do cálculo. Quando aparece "fica R$X" no
    // item inteiro (até o próximo item começar), esse é o valor certo.
    const fimItem = matches[i + 1]?.index ?? corpo.length;
    const itemTexto = corpo.slice(m.index, fimItem);
    const ficaMatch = itemTexto.match(/fica\s+(?:o\s+)?(?:valor\s+do\s+piso\s+)?R\$\s*([\d.,]+)/i);
    let valorTexto: string;
    let valor: number | undefined;
    if (ficaMatch) {
      valorTexto = `R$ ${ficaMatch[1]}`;
      valor = Number(ficaMatch[1].replace(/\./g, "").replace(",", "."));
    } else {
      valorTexto = m[3].trim();
      const valorMatch = valorTexto.match(/R\$\s*([\d.,]+)/);
      valor = valorMatch ? Number(valorMatch[1].replace(/\./g, "").replace(",", ".")) : undefined;
    }
    pisos.push({ funcao, valor, valorTexto });
  }
  return pisos;
}

// ---------- Cláusulas (biblioteca de tópicos) ----------

const LETRA = "A-Za-zÀ-ÿ";
/** Onde o título da cláusula termina e o corpo (texto corrido) começa — bate
 * tanto numa palavra "Maiúscula+minúscula" comum ("As empresas...") quanto
 * numa palavra de uma letra só ("A presente...", "É vedada...") quanto num
 * marcador de lista colado ("a)A partir de..."). */
const CLAUSULA_STOP_LOOKAHEAD = `(?=[A-ZÀ-Ú][a-zà-ú]|(?<![${LETRA}])[A-ZÀ-Ú](?![${LETRA}])\\s[a-zà-ú]|[a-zà-ú]\\))`;
const CLAUSULA_RE = new RegExp(
  `CL[ÁA]USULA\\s+([A-ZÀ-ÚÇÃÕ]+(?:\\s+[A-ZÀ-ÚÇÃÕ]+)*)\\s*-\\s*([A-ZÀ-ÚÇÃÕ0-9()º\\/.,–\\-\\s]+?)\\s*${CLAUSULA_STOP_LOOKAHEAD}`,
  "g"
);

function isMostlyUpper(s: string): boolean {
  const letras = s.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letras.length < 2) return false;
  const upper = letras.replace(/[^A-ZÀ-Ý]/g, "");
  return upper.length === letras.length;
}

/** O cabeçalho da PRÓXIMA seção (ex: "ISONOMIA SALARIAL") vem colado no fim
 * do corpo da cláusula anterior, sem nenhuma marcação própria — só dá pra
 * separar olhando pro último ponto final: se o que vem depois dele é todo
 * maiúsculo e curto, é um cabeçalho de seção, não parte do texto da cláusula. */
function separarCabecalhoFinal(corpo: string): { corpo: string; header?: string } {
  const idx = corpo.lastIndexOf(". ");
  if (idx === -1) return { corpo };
  const depois = corpo.slice(idx + 2).trim();
  if (depois && isMostlyUpper(depois) && depois.length < 150 && depois.split(" ").length <= 15) {
    return { corpo: corpo.slice(0, idx + 1).trim(), header: depois };
  }
  return { corpo };
}

/**
 * Quebra o texto inteiro da convenção em cláusulas (número + título + corpo),
 * agrupadas pelos cabeçalhos de seção do próprio documento (ex: "SALÁRIOS,
 * REAJUSTES E PAGAMENTO", "CONTRIBUIÇÕES SINDICAIS") — é a "biblioteca por
 * tópicos" que a Kauane pediu, pra nunca precisar abrir o PDF pra lembrar uma
 * cláusula específica.
 */
export function extractClausulas(rawText: string): ConvencaoClausula[] {
  const text = rawText.replace(/\s+/g, " ");
  const matches = [...text.matchAll(CLAUSULA_RE)];
  const clausulas: ConvencaoClausula[] = [];
  let grupoAtual: string | undefined;
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const inicioCorpo = m.index! + m[0].length;
    const fimCorpo = matches[i + 1]?.index ?? text.length;
    let corpoBruto = text.slice(inicioCorpo, fimCorpo).trim();
    const corte = corpoBruto.search(/\bPRESIDENTE\b|\bANEXOS?\b/);
    if (corte !== -1) corpoBruto = corpoBruto.slice(0, corte).trim();
    const { corpo, header } = separarCabecalhoFinal(corpoBruto);
    clausulas.push({ grupo: grupoAtual, numero: `Cláusula ${m[1].trim()}`, titulo: m[2].trim(), texto: corpo });
    if (header) grupoAtual = header;
  }
  return clausulas;
}

// ---------- Pontos importantes (resumo rápido em tópicos) ----------

/** Tópicos que mais importam pro dia a dia do Departamento Pessoal — cada um
 * vira um bullet (rótulo + primeira frase da cláusula correspondente), pra
 * dar um resumo rápido sem precisar abrir a biblioteca de cláusulas inteira
 * procurando. Ordem = prioridade de exibição. */
const TOPICOS_IMPORTANTES: { label: string; re: RegExp }[] = [
  { label: "Vale-alimentação/refeição", re: /ALIMENTA[ÇC][ÃA]O|REFEI[ÇC][ÃA]O|CESTA B[ÁA]SICA/ },
  { label: "Auxílio-creche", re: /CRECHE/ },
  { label: "Jornada de trabalho", re: /JORNADA\s+DE\s+TRABALHO/ },
  { label: "Horas extras", re: /HORA(S)?\s+EXTRA/ },
  { label: "Adicional noturno", re: /ADICIONAL\s+NOTURNO/ },
  { label: "Estabilidade", re: /ESTABILIDADE/ },
  { label: "Décimo terceiro salário", re: /D[ÉE]CIMO\s+TERCEIRO/ },
  { label: "Equipamento de proteção (EPI)", re: /EQUIPAMENTO(S)?\s+DE\s+PROTE[ÇC][ÃA]O|\bEPI\b/ },
  { label: "Aviso prévio / rescisão", re: /AVISO\s+PR[ÉE]VIO|RESCIS[ÃA]O/ },
  { label: "Plano de saúde / assistência médica", re: /PLANO\s+DE\s+SA[ÚU]DE|ASSIST[ÊE]NCIA\s+M[ÉE]DICA/ },
  { label: "Seguro de vida", re: /SEGURO\s+DE\s+VIDA/ },
  { label: "Férias", re: /\bF[ÉE]RIAS\b/ },
  { label: "Multa por descumprimento", re: /MULTA/ },
];

/** Primeira frase do corpo da cláusula (até o primeiro ". Maiúscula"),
 * truncada — o bullet não precisa do texto legal inteiro, só o essencial. */
function primeiraFrase(texto: string, max = 180): string {
  const fim = texto.search(/\.\s+[A-ZÀ-Ú]/);
  const frase = fim === -1 ? texto : texto.slice(0, fim + 1);
  return frase.length > max ? `${frase.slice(0, max - 1).trimEnd()}…` : frase;
}

/** Varre a biblioteca de cláusulas já extraída e monta até um bullet por
 * tópico da lista acima (o primeiro que bater em cada um), formato
 * "Rótulo: primeira frase da cláusula". */
export function extractPontosImportantes(clausulas: ConvencaoClausula[]): string[] {
  const pontos: string[] = [];
  for (const { label, re } of TOPICOS_IMPORTANTES) {
    const clausula = clausulas.find((c) => re.test(c.titulo));
    if (clausula) pontos.push(`${label}: ${primeiraFrase(clausula.texto)}`);
  }
  return pontos;
}

export interface ConvencaoExtraida {
  sindicato?: string;
  categoria?: string;
  numeroRegistroMte?: string;
  vigenciaInicio?: string;
  vigenciaFim?: string;
  pisoSalarial?: number;
  pisosSalariais: ConvencaoPisoSalarial[];
  abrangencia?: string;
  reajusteSalarialPct?: number;
  contribuicaoConfederativaPct?: number;
  contribuicaoConfederativaValor?: number;
  contribuicaoAssistencialPct?: number;
  contribuicaoAssistencialValor?: number;
  dataBase?: string;
  clausulas: ConvencaoClausula[];
  pontosImportantes: string[];
}

/**
 * Best-effort: lê sindicato, categoria/abrangência, vigência, piso salarial e
 * os principais percentuais (reajuste, contribuições) de uma Convenção
 * Coletiva de Trabalho registrada no Mediador/MTE — formato bem padronizado
 * nesse tipo de documento. Datas vêm por extenso ("01º de junho de 2025"),
 * diferente das fichas de funcionário. Também devolve a biblioteca completa
 * de cláusulas (extractClausulas), pra montar o resumo por tópicos.
 */
export function extractConvencaoColetiva(rawText: string): ConvencaoExtraida {
  const text = rawText.replace(/\s+/g, " ");
  const vigencia = findVigencia(text);
  const abrangencia = findAbrangencia(text);
  const clausulas = extractClausulas(text);
  const pisosSalariais = extractPisosSalariais(text);
  return {
    sindicato: findSindicato(text),
    categoria: abrangencia.categoria,
    numeroRegistroMte: findNumeroRegistroMte(text),
    vigenciaInicio: vigencia.inicio,
    vigenciaFim: vigencia.fim,
    // Prefere o menor piso da tabela por função (quando existe) — o
    // fallback genérico de texto às vezes pega um valor de OUTRA cláusula
    // (ex: um valor fixo de reajuste) que por coincidência aparece antes.
    pisoSalarial: pisosSalariais.find((p) => p.valor !== undefined)?.valor ?? findPisoSalarial(text),
    pisosSalariais,
    abrangencia: abrangencia.abrangencia,
    // Sem "de" no final do âncora — algumas convenções dizem "reajuste
    // salarial MÍNIMO de X%", e a palavra no meio quebrava a busca.
    reajusteSalarialPct: findPercentualPerto(text, "reajuste salarial"),
    contribuicaoConfederativaPct: findPercentualPerto(text, "Contribuição Confederativa"),
    // Só busca o valor fixo em R$ quando não achou %, pra não duplicar a
    // mesma informação de duas formas quando o documento já usa percentual.
    contribuicaoConfederativaValor: findPercentualPerto(text, "Contribuição Confederativa")
      ? undefined
      : findValorPerto(text, "Contribuição Confederativa"),
    // O título da cláusula do empregado varia bastante ("dos Empregados",
    // "Mensal (Laboral)"...) — sem exigir esse texto exato, só "Contribuição
    // Assistencial" puro, que bate com a primeira ocorrência no documento
    // (sempre a do empregado/laboral, antes da do empregador/patronal).
    contribuicaoAssistencialPct: findPercentualPerto(text, "Contribuição Assistencial"),
    contribuicaoAssistencialValor: findPercentualPerto(text, "Contribuição Assistencial")
      ? undefined
      : findValorPerto(text, "Contribuição Assistencial"),
    dataBase: findDataBase(text),
    clausulas,
    pontosImportantes: extractPontosImportantes(clausulas),
  };
}

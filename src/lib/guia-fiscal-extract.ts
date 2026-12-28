/** Valor em R$ no formato brasileiro (1.234,56). */
const CURRENCY_RE = /-?\d{1,3}(?:\.\d{3})*,\d{2}/;
const DATE_RE = /(\d{2})\/(\d{2})\/(\d{4})/;
const CNPJ_RE = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/;

const MESES_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function parseBRLNumber(raw: string): number {
  return Number(raw.replace(/\./g, "").replace(",", "."));
}

/** Todas as posições onde `keyword` aparece em `text` (case-insensitive). */
function allIndexesOf(text: string, keyword: string): number[] {
  const lower = text.toLowerCase();
  const indexes: number[] = [];
  let from = 0;
  for (;;) {
    const idx = lower.indexOf(keyword, from);
    if (idx === -1) break;
    indexes.push(idx);
    from = idx + keyword.length;
  }
  return indexes;
}

/** Tenta cada palavra-chave (na ordem) e, para cada uma, todas as ocorrências
 * no texto — retorna o primeiro trecho após alguma ocorrência que combine com
 * `matcher`. Necessário porque em várias guias o rótulo mais óbvio ("Data de
 * Vencimento") aparece isolado num cabeçalho de tabela, longe do valor real,
 * enquanto uma ocorrência posterior do mesmo termo (ex: dentro da composição
 * do documento) vem colada no valor. */
function nearAny(text: string, keywords: string[], window: number, matcher: RegExp): RegExpMatchArray | undefined {
  for (const keyword of keywords) {
    for (const idx of allIndexesOf(text, keyword)) {
      const match = text.slice(idx, idx + window).match(matcher);
      if (match) return match;
    }
  }
  return undefined;
}

function currencyNear(text: string, keywords: string[], window = 120): number | undefined {
  const match = nearAny(text, keywords, window, CURRENCY_RE);
  return match ? parseBRLNumber(match[0]) : undefined;
}

/** Em vez do PRIMEIRO valor em R$ após a palavra-chave, pega o ÚLTIMO dentro
 * da janela — necessário pra linha "Totais" da composição do documento
 * (DARF/GPS padrão Receita Federal), que lista Principal/Multa/Juros/Total
 * em sequência: o valor que interessa (Total) é sempre o último da linha,
 * nunca o primeiro (que é o Principal). */
function currencyLastNear(text: string, keywords: string[], window = 150): number | undefined {
  for (const keyword of keywords) {
    for (const idx of allIndexesOf(text, keyword)) {
      const slice = text.slice(idx, idx + window);
      const matches = [...slice.matchAll(new RegExp(CURRENCY_RE, "g"))];
      if (matches.length > 0) return parseBRLNumber(matches[matches.length - 1][0]);
    }
  }
  return undefined;
}

function dateNear(text: string, keywords: string[], window = 60): string | undefined {
  const match = nearAny(text, keywords, window, DATE_RE);
  if (!match) return undefined;
  const [, dd, mm, yyyy] = match;
  return `${yyyy}-${mm}-${dd}`;
}

const MES_EXTENSO_RE = new RegExp(`(${MESES_PT.join("|")})\\s*/\\s*(\\d{4})`, "i");

/** Não usa `(?<!\d\/)` só decorativo: sem isso, "18/09/2026" (uma data
 * comum de vencimento) seria lido como competência "09/2026" — o mm/aaaa
 * bate como substring de qualquer dd/mm/aaaa. */
function competenciaDoTrecho(slice: string): string | undefined {
  const numerico = slice.match(/(?<!\d\/)(\d{2})\/(\d{4})(?!\d)/);
  if (numerico) return `${numerico[2]}-${numerico[1]}`;

  const porExtenso = slice.match(MES_EXTENSO_RE);
  if (porExtenso) {
    const mes = MESES_PT.indexOf(porExtenso[1].toLowerCase()) + 1;
    return `${porExtenso[2]}-${String(mes).padStart(2, "0")}`;
  }
  return undefined;
}

/** "Período de Apuração" pode vir como "agosto/2026" (nome do mês) ou
 * "08/2026" (numérico) dependendo da guia. */
function competenciaNear(text: string, keywords: string[], window = 60): string | undefined {
  for (const keyword of keywords) {
    for (const idx of allIndexesOf(text, keyword)) {
      const encontrada = competenciaDoTrecho(text.slice(idx, idx + window));
      if (encontrada) return encontrada;
    }
  }
  return undefined;
}

/** Último recurso quando a competência não aparece colada em nenhum rótulo
 * conhecido — comum em guias GPS/DARF-INSS, onde o rótulo "Período de
 * Apuração" fica isolado num cabeçalho e o valor real só aparece bem mais
 * adiante, junto da composição do documento como "PA:08/2026". */
function competenciaFallbackGlobal(text: string): string | undefined {
  const pa = text.match(/pa\s*:\s*(\d{2})\/(\d{4})/i);
  if (pa) return `${pa[2]}-${pa[1]}`;
  return competenciaDoTrecho(text);
}

const VENCIMENTO_KEYWORDS = ["pagar este documento até", "pagar até", "data de vencimento", "vencimento"];
const VALOR_KEYWORDS = ["valor total do documento", "valor total a recolher", "valor total a pagar", "total a pagar", "valor total"];
const COMPETENCIA_KEYWORDS = ["período de apuração", "competência"];
const NUMERO_DOCUMENTO_KEYWORDS = ["número do documento", "numero do documento", "código de receita", "codigo de receita"];
/** Formato comum do número/código de barras do documento (ex:
 * "07.20.26352.2075798-2" ou "07.16.26351.8579187-7") — vários grupos de
 * dígitos separados por ponto, terminando em "-dígito". Usa ponto (não
 * barra) de propósito, pra nunca confundir com uma data dd/mm/aaaa. */
const NUMERO_DOCUMENTO_RE = /\d{2}(?:\.\d+){2,}-\d+/;

/** Linha digitável padrão Receita Federal/INSS pras guias de arrecadação:
 * 4 blocos de 11 dígitos + 1 dígito verificador cada (48 dígitos no total),
 * separados por espaço — diferente do boleto bancário comum (47 dígitos em
 * 5 blocos). Pega a PRIMEIRA ocorrência (a que vem isolada, perto de
 * "Autenticação Mecânica" — a segunda, mais pro fim do documento, costuma
 * vir colada em outros textos como CNPJ/Número/Valor). */
const CODIGO_BARRAS_RE = /(\d{11})\s*(\d)\s+(\d{11})\s*(\d)\s+(\d{11})\s*(\d)\s+(\d{11})\s*(\d)/;

function extractCodigoBarras(text: string): string | undefined {
  const match = text.match(CODIGO_BARRAS_RE);
  return match ? match.slice(1, 9).join("") : undefined;
}

const TIPO_GUIA_KEYWORDS: { tipo: "DAS" | "GPS" | "DARF"; keywords: string[] }[] = [
  { tipo: "DAS", keywords: ["simples nacional", "documento de arrecadação do simples"] },
  { tipo: "GPS", keywords: ["guia da previdência social", "guia da previdencia social"] },
  { tipo: "DARF", keywords: ["documento de arrecadação de receitas federais", "darf"] },
];

/** Adivinha o tipo da guia (DARF/GPS/DAS) pelo conteúdo do PDF (mais
 * confiável) e, na falta disso, pelo nome do arquivo — sempre fica editável
 * depois, isso é só um ponto de partida pra importação em lote. */
export function adivinharTipoGuiaFiscal(nomeArquivo: string, texto: string): "DAS" | "GPS" | "DARF" {
  const lowerTexto = texto.toLowerCase();
  for (const { tipo, keywords } of TIPO_GUIA_KEYWORDS) {
    if (keywords.some((k) => lowerTexto.includes(k))) return tipo;
  }

  const upperNome = nomeArquivo.toUpperCase();
  for (const { tipo } of TIPO_GUIA_KEYWORDS) {
    if (new RegExp(`\\b${tipo}\\b`).test(upperNome)) return tipo;
  }

  return "DAS";
}

export interface ExtractedGuiaFiscal {
  cnpj?: string;
  competencia?: string; // "YYYY-MM"
  vencimento?: string; // "YYYY-MM-DD"
  valor?: number;
  numeroDocumento?: string;
  codigoBarras?: string;
}

/** Best-effort: lê CNPJ, competência, vencimento e valor total de uma guia
 * de recolhimento (DARF/GPS/DAS) a partir do texto do PDF. O layout varia
 * bastante entre os três tipos de guia — funciona melhor com DARF (modelo
 * padrão da Receita Federal); GPS e DAS podem precisar de ajuste depois de
 * testar com exemplos reais. */
export function extractGuiaFiscal(rawText: string): ExtractedGuiaFiscal {
  const text = rawText.replace(/\s+/g, " ");
  const cnpjIdx = text.toLowerCase().indexOf("cnpj");
  const cnpjSlice = cnpjIdx !== -1 ? text.slice(cnpjIdx, cnpjIdx + 60) : text;

  return {
    cnpj: cnpjSlice.match(CNPJ_RE)?.[0] ?? text.match(CNPJ_RE)?.[0],
    competencia: competenciaNear(text, COMPETENCIA_KEYWORDS, 150) ?? competenciaFallbackGlobal(text),
    vencimento: dateNear(text, VENCIMENTO_KEYWORDS),
    // Tenta primeiro o rótulo direto de valor; na falta dele, pega o último
    // valor em R$ da linha "Totais" da composição do documento (padrão
    // Receita Federal: Principal/Multa/Juros/Total em sequência — o último
    // é sempre o Total).
    valor: currencyNear(text, VALOR_KEYWORDS) ?? currencyLastNear(text, ["totais"], 200),
    numeroDocumento: nearAny(text, NUMERO_DOCUMENTO_KEYWORDS, 80, NUMERO_DOCUMENTO_RE)?.[0],
    codigoBarras: extractCodigoBarras(text),
  };
}

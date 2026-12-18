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

/** Toda convenção tem dois sindicatos (patronal e dos trabalhadores),
 * ambos no formato "SINDICATO ..., CNPJ n. ..." — prioriza o dos
 * trabalhadores (é o que importa pros direitos/obrigações que a Kauane
 * quer acompanhar), caindo no primeiro que achar se não identificar qual é. */
function findSindicato(text: string): string | undefined {
  const candidatos = [...text.matchAll(/SINDICATO[^,]*?,\s*CNPJ/gi)].map((m) => m[0].replace(/,\s*CNPJ$/i, "").trim());
  if (candidatos.length === 0) return undefined;
  const dosTrabalhadores = candidatos.find((c) => /TRABALHADOR|EMPREGADO/i.test(c));
  return dosTrabalhadores ?? candidatos[0];
}

function findVigencia(text: string): { inicio?: string; fim?: string } {
  const idx = text.search(/VIG[ÊE]NCIA/i);
  if (idx === -1) return {};
  const slice = text.slice(idx, idx + 300);
  const datas = [...slice.matchAll(new RegExp(DATA_EXTENSA_RE.source, "gi"))];
  if (datas.length < 2) return {};
  return { inicio: toIsoExtenso(datas[0]), fim: toIsoExtenso(datas[1]) };
}

function findAbrangencia(text: string): { categoria?: string; abrangencia?: string } {
  const match = text.match(/categoria\(s\)\s*(.+?)\s*,\s*com abrangência territorial em\s*(.+?)\s*\./i);
  if (!match) return {};
  const [, categoria, territorio] = match;
  return { categoria: categoria.trim(), abrangencia: `${categoria.trim()} — ${territorio.trim()}` };
}

function findPisoSalarial(text: string): number | undefined {
  const match = text.match(/piso salarial de R\$\s*([\d.,]+)/i);
  if (!match) return undefined;
  return Number(match[1].replace(/\./g, "").replace(",", "."));
}

export interface ConvencaoExtraida {
  sindicato?: string;
  categoria?: string;
  numeroRegistroMte?: string;
  vigenciaInicio?: string;
  vigenciaFim?: string;
  pisoSalarial?: number;
  abrangencia?: string;
}

/**
 * Best-effort: lê sindicato, categoria/abrangência, vigência e piso salarial
 * de uma Convenção Coletiva de Trabalho registrada no Mediador/MTE — formato
 * bem padronizado nesse tipo de documento (cláusulas numeradas sempre nessa
 * ordem: Vigência e Data-Base, Abrangência, Piso Salarial). Datas vêm por
 * extenso ("01º de junho de 2025"), diferente das fichas de funcionário.
 */
export function extractConvencaoColetiva(rawText: string): ConvencaoExtraida {
  const text = rawText.replace(/\s+/g, " ");
  const vigencia = findVigencia(text);
  const abrangencia = findAbrangencia(text);
  return {
    sindicato: findSindicato(text),
    categoria: abrangencia.categoria,
    numeroRegistroMte: findNumeroRegistroMte(text),
    vigenciaInicio: vigencia.inicio,
    vigenciaFim: vigencia.fim,
    pisoSalarial: findPisoSalarial(text),
    abrangencia: abrangencia.abrangencia,
  };
}

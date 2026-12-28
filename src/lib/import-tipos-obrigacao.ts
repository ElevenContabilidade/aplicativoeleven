import * as XLSX from "xlsx";
import {
  TIPOS_DE_OBRIGACAO,
  FREQUENCIAS_OBRIGACAO,
  type TipoObrigacao,
  type TipoDeObrigacao,
  type FrequenciaObrigacao,
} from "@/lib/types";

function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Cada campo aceita várias formas de cabeçalho de planilha — igual ao
 * export "Lista de Obrigações" do NIBO Contador (Obrigação, Tipo de
 * obrigação, Departamento, Apelido, Frequência, Status, Leitura automática),
 * mas aceita variações de nome. */
const ALIASES: Record<string, string[]> = {
  nome: ["obrigacao", "nomedaobrigacao", "nome"],
  tipoDeObrigacao: ["tipodeobrigacao", "tipo"],
  departamento: ["departamento", "departamentodaobrigacao"],
  apelido: ["apelido", "apelidodaobrigacao"],
  frequencia: ["frequencia"],
  status: ["status", "statusdaobrigacao"],
  roboPadrao: ["leituraautomatica", "robopadrao", "robo"],
};

export interface LinhaTipoObrigacaoImportada {
  linha: number;
  nome: string;
  tipoDeObrigacao: TipoDeObrigacao;
  departamento: string;
  apelido: string;
  frequencia: FrequenciaObrigacao;
  status: "Ativo" | "Inativo";
  roboPadrao: boolean;
  erro?: string;
}

/** Lê o export "Lista de Obrigações" (CSV ou Excel) e devolve as linhas
 * cruas, uma por tipo de obrigação — não importa a ordem das colunas nem o
 * texto exato do cabeçalho. O relatório do NIBO tem linhas de título antes
 * do cabeçalho de verdade ("Nibo Contador - Lista de Obrigações",
 * "Escritório ..."), então acha a linha cujo texto bate exatamente com um
 * dos aliases (ex.: "Obrigação") em vez de assumir que a primeira linha da
 * planilha já é o cabeçalho da tabela. */
export async function lerPlanilhaTiposObrigacao(file: File): Promise<LinhaTipoObrigacaoImportada[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", raw: true, cellDates: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" });

  const aliasesNome = ALIASES.nome.map(normalizar);
  const headerRowIndex = matriz.findIndex((linha) => linha.some((celula) => aliasesNome.includes(normalizar(String(celula)))));
  if (headerRowIndex === -1) return [];

  const headers = matriz[headerRowIndex].map((h) => String(h));
  const rows = matriz
    .slice(headerRowIndex + 1)
    .filter((linha) => linha.some((celula) => String(celula ?? "").trim() !== ""))
    .map((linha) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => (obj[h] = linha[i] ?? ""));
      return obj;
    });
  if (rows.length === 0) return [];

  const headerPorCampo: Record<string, string | undefined> = {};
  for (const [campo, aliases] of Object.entries(ALIASES)) {
    headerPorCampo[campo] = headers.find((h) => aliases.includes(normalizar(h)));
  }

  function valor(row: Record<string, unknown>, campo: string): string {
    const header = headerPorCampo[campo];
    if (!header) return "";
    return String(row[header] ?? "").trim();
  }

  function acharTipoDeObrigacao(texto: string): TipoDeObrigacao {
    const alvo = normalizar(texto);
    return TIPOS_DE_OBRIGACAO.find((t) => normalizar(t) === alvo) ?? "Pagamento";
  }

  function acharFrequencia(texto: string): FrequenciaObrigacao {
    const alvo = normalizar(texto);
    return FREQUENCIAS_OBRIGACAO.find((f) => normalizar(f) === alvo) ?? "Única";
  }

  return rows.map((row, i) => {
    const nome = valor(row, "nome");
    const linha: LinhaTipoObrigacaoImportada = {
      linha: headerRowIndex + 2 + i,
      nome,
      tipoDeObrigacao: acharTipoDeObrigacao(valor(row, "tipoDeObrigacao")),
      departamento: valor(row, "departamento") || "Departamento Pessoal",
      apelido: valor(row, "apelido"),
      frequencia: acharFrequencia(valor(row, "frequencia")),
      status: normalizar(valor(row, "status")) === "inativo" ? "Inativo" : "Ativo",
      roboPadrao: normalizar(valor(row, "roboPadrao")) === "sim",
    };
    if (!nome) linha.erro = "Sem nome da obrigação.";
    return linha;
  });
}

/** Monta o TipoObrigacao completo a partir de uma linha já validada da
 * planilha — os campos que o export do NIBO não traz (meta interna, dia de
 * vencimento, ajuste de data não útil etc.) ficam no padrão, pra Kauane
 * ajustar depois pelo cadastro se precisar de uma regra de vencimento mais
 * fina pra alguma obrigação específica. */
export function tipoObrigacaoDeLinha(linha: LinhaTipoObrigacaoImportada): TipoObrigacao {
  return {
    id: `obr-import-${Date.now()}-${linha.linha}`,
    nome: linha.nome,
    tipoDeObrigacao: linha.tipoDeObrigacao,
    departamento: linha.departamento,
    apelido: linha.apelido || undefined,
    status: linha.status,
    entregaSomenteFisica: false,
    controleVencimento: linha.frequencia !== "Única",
    recalculo: false,
    roboPadrao: linha.roboPadrao,
    frequencia: linha.frequencia,
    diaVencimento: 10,
    ajusteDataNaoUtil: "Dias Corridos - Antecipa",
    sabadoDiaUtil: false,
    permissaoAcesso: false,
    vencimentosEspecificos: [],
  };
}

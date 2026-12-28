import { isFeriadoNacional } from "@/lib/feriados";
import type { TipoObrigacao } from "@/lib/types";

function isDiaUtilObrigacao(d: Date, sabadoDiaUtil: boolean): boolean {
  const diaSemana = d.getDay();
  if (diaSemana === 0) return false; // domingo nunca é dia útil
  if (diaSemana === 6) return sabadoDiaUtil;
  return !isFeriadoNacional(d);
}

function ajustar(d: Date, ajuste: TipoObrigacao["ajusteDataNaoUtil"], sabadoDiaUtil: boolean): Date {
  if (isDiaUtilObrigacao(d, sabadoDiaUtil)) return d;
  const passo = ajuste.endsWith("Antecipa") ? -1 : 1;
  const r = new Date(d);
  while (!isDiaUtilObrigacao(r, sabadoDiaUtil)) r.setDate(r.getDate() + passo);
  return r;
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Calcula o vencimento ("YYYY-MM-DD") de um tipo de obrigação pra uma
 * competência ("AAAA" ou "AAAA-MM", conforme a frequência) — espelha o botão
 * "Simular vencimento" do NIBO. Respeita um vencimento específico cadastrado
 * pra essa competência antes de aplicar a regra padrão (mês/dia + ajuste de
 * data não útil). */
export function calcularVencimentoObrigacao(tipo: TipoObrigacao, competencia: string): string | undefined {
  const especifico = tipo.vencimentosEspecificos.find((v) => v.competencia === competencia);
  if (especifico?.novoVencimento) return especifico.novoVencimento;

  const [anoStr, mesStr] = competencia.split("-");
  const ano = Number(anoStr);
  if (!ano) return undefined;
  const mes = tipo.frequencia === "Mensal" ? Number(mesStr) || 1 : tipo.mesVencimento ?? (Number(mesStr) || 1);
  if (!mes || mes < 1 || mes > 12) return undefined;

  const ultimoDiaDoMes = new Date(ano, mes, 0).getDate();
  const dia = Math.min(tipo.diaVencimento, ultimoDiaDoMes);
  const base = new Date(ano, mes - 1, dia);
  const ajustada = ajustar(base, tipo.ajusteDataNaoUtil, tipo.sabadoDiaUtil);
  return toIso(ajustada);
}

import { differenceInCalendarDays, parseISO, format } from "date-fns";

export type StatusConvencao = "Vigente" | "Próxima do vencimento" | "Vencida";

/** Convenções coletivas costumam ser renovadas anualmente (data-base da
 * categoria) — 60 dias de antecedência dá tempo de acompanhar a
 * negociação/renovação do sindicato antes de vencer de verdade. */
export function statusConvencaoColetiva(vigenciaFim: string, hoje: string = format(new Date(), "yyyy-MM-dd")): StatusConvencao {
  const dias = differenceInCalendarDays(parseISO(vigenciaFim), parseISO(hoje));
  if (dias < 0) return "Vencida";
  if (dias <= 60) return "Próxima do vencimento";
  return "Vigente";
}

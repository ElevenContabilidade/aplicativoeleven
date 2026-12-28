import type { GuiaFiscal } from "@/lib/types";

export type StatusGuiaFiscal = "Pago" | "Vencido" | "Em aberto";

/** Status de uma guia fiscal (DARF/GPS/DAS) hoje — usado tanto no Portal do
 * cliente quanto na tela da equipe que acompanha as guias já carregadas. */
export function statusGuiaFiscal(
  guia: Pick<GuiaFiscal, "paga" | "vencimento">,
  hojeIso: string = new Date().toISOString().slice(0, 10)
): StatusGuiaFiscal {
  if (guia.paga) return "Pago";
  return guia.vencimento < hojeIso ? "Vencido" : "Em aberto";
}

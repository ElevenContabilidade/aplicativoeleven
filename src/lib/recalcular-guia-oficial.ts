import { extractPdfText } from "@/lib/pdf-text";
import { extractGuiaFiscal } from "@/lib/guia-fiscal-extract";
import { extractPixCopiaECola } from "@/lib/pix-qr-extract";
import type { CategoriaDctfWeb } from "@/lib/integra-contador";

function base64ParaArquivo(base64: string, nomeArquivo: string): File {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new File([bytes], nomeArquivo, { type: "application/pdf" });
}

interface ResultadoRecalculoOficial {
  /** Data URI (`data:application/pdf;base64,...`) com o PDF recalculado —
   * propositalmente NÃO sobe pro Drive nem vira um Documento do cliente, pra
   * não acumular um arquivo novo no Drive a cada recálculo. */
  arquivoUrl: string;
  vencimento?: string;
  valor?: number;
  numeroDocumento?: string;
  codigoBarras?: string;
  pixCopiaECola?: string;
}

/** Pede ao Integra Contador (SERPRO) um DARF/DCTFWeb já recalculado e
 * oficial e já extrai os campos atualizados — pronto pra atualizar a
 * GuiaFiscal. */
export async function recalcularGuiaDctfWebOficial(params: {
  cnpjContribuinte: string;
  categoria: CategoriaDctfWeb;
  anoPA: string;
  mesPA?: string;
  dataAcolhimentoProposta?: string;
}): Promise<ResultadoRecalculoOficial> {
  const res = await fetch("/api/integra-contador/recalcular-guia", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      cnpjContribuinte: params.cnpjContribuinte,
      categoria: params.categoria,
      anoPA: params.anoPA,
      mesPA: params.mesPA,
      dataProposta: params.dataAcolhimentoProposta,
    }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error ?? "Não foi possível recalcular a guia.");

  const arquivo = base64ParaArquivo(data.pdfBase64, `DARF-recalculado-${params.anoPA}${params.mesPA ?? ""}.pdf`);
  const texto = await extractPdfText(arquivo).catch(() => "");
  const extraido = texto ? extractGuiaFiscal(texto) : {};
  const pixCopiaECola = await extractPixCopiaECola(arquivo).catch(() => undefined);

  return {
    arquivoUrl: `data:application/pdf;base64,${data.pdfBase64}`,
    vencimento: extraido.vencimento,
    valor: extraido.valor,
    numeroDocumento: extraido.numeroDocumento,
    codigoBarras: extraido.codigoBarras,
    pixCopiaECola,
  };
}

/** Mesma ideia, pro DAS do Simples Nacional (PGDAS-D) — pode devolver mais
 * de uma guia pro mesmo período (ex: parcelas), por isso retorna uma lista. */
export async function recalcularDasSimplesNacionalOficial(params: {
  cnpjContribuinte: string;
  periodoApuracao: string; // "AAAAMM"
  dataConsolidacao?: string;
}): Promise<ResultadoRecalculoOficial[]> {
  const res = await fetch("/api/integra-contador/recalcular-guia", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tipo: "DAS",
      cnpjContribuinte: params.cnpjContribuinte,
      periodoApuracao: params.periodoApuracao,
      dataProposta: params.dataConsolidacao,
    }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error ?? "Não foi possível recalcular o DAS.");

  const resultados: ResultadoRecalculoOficial[] = [];
  for (const item of data.resultados as { pdfBase64: string }[]) {
    const arquivo = base64ParaArquivo(item.pdfBase64, `DAS-recalculado-${params.periodoApuracao}.pdf`);
    const texto = await extractPdfText(arquivo).catch(() => "");
    const extraido = texto ? extractGuiaFiscal(texto) : {};
    const pixCopiaECola = await extractPixCopiaECola(arquivo).catch(() => undefined);
    resultados.push({
      arquivoUrl: `data:application/pdf;base64,${item.pdfBase64}`,
      vencimento: extraido.vencimento,
      valor: extraido.valor,
      numeroDocumento: extraido.numeroDocumento,
      codigoBarras: extraido.codigoBarras,
      pixCopiaECola,
    });
  }
  return resultados;
}

import { subirArquivoEmPedacos } from "@/lib/drive-chunk-upload";

/** Sobe o PDF de uma convenção coletiva pro Drive do escritório (via
 * /api/convencoes/anexar-documento + upload em pedaços) e devolve o nome do
 * arquivo e o link do Drive, pra salvar em ConvencaoColetiva.anexoNome/anexoUrl. */
export async function uploadAnexoConvencao(params: { file: File; convencaoId: string; sindicato: string }): Promise<{ nome: string; url: string }> {
  const iniciar = await fetch("/api/convencoes/anexar-documento", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      convencaoId: params.convencaoId,
      sindicato: params.sindicato,
      filename: params.file.name,
      mimeType: params.file.type || "application/octet-stream",
    }),
  });
  const data = await iniciar.json();
  if (!data.ok) throw new Error(data.error ?? "Não foi possível enviar o documento.");

  const arquivo = await subirArquivoEmPedacos(data.uploadUrl, params.file);
  return { nome: params.file.name, url: arquivo.webViewLink };
}

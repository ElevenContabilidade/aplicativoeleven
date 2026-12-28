import jsQR from "jsqr";

/** Procura um QR code de PIX (BR Code, EMV — começa com "000201") dentro das
 * páginas de um PDF, renderizando cada página num canvas e decodificando com
 * jsQR. Mais confiável que ler o texto do PDF porque o código PIX só existe
 * dentro da própria imagem do QR, nunca como texto solto no documento. */
export async function extractPixCopiaECola(file: File): Promise<string | undefined> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 3 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const resultado = jsQR(imageData.data, imageData.width, imageData.height);
    if (resultado?.data?.startsWith("000201")) return resultado.data;
  }
  return undefined;
}

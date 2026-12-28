import { NextResponse } from "next/server";
import { gerarGuiaDctfWeb, gerarDasSimplesNacional, CATEGORIAS_DCTFWEB, type CategoriaDctfWeb } from "@/lib/integra-contador";

// Precisa do runtime Node.js (não Edge) — a chamada ao SERPRO exige
// apresentar o certificado digital via mTLS, usando `https.Agent` nativo.
export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.json();
  const { tipo, cnpjContribuinte, categoria, anoPA, mesPA, periodoApuracao, dataProposta } = body ?? {};

  if (typeof cnpjContribuinte !== "string" || !cnpjContribuinte) {
    return NextResponse.json({ ok: false, error: "CNPJ do cliente não informado." }, { status: 400 });
  }

  try {
    if (tipo === "DAS") {
      if (typeof periodoApuracao !== "string" || !/^\d{6}$/.test(periodoApuracao)) {
        return NextResponse.json({ ok: false, error: "Período de apuração inválido (esperado AAAAMM)." }, { status: 400 });
      }
      const resultados = await gerarDasSimplesNacional({
        cnpjContribuinte,
        periodoApuracao,
        dataConsolidacao: typeof dataProposta === "string" && dataProposta ? dataProposta : undefined,
      });
      return NextResponse.json({ ok: true, resultados });
    }

    if (typeof categoria !== "string" || !CATEGORIAS_DCTFWEB.includes(categoria as CategoriaDctfWeb)) {
      return NextResponse.json({ ok: false, error: "Categoria do DCTFWeb inválida." }, { status: 400 });
    }
    if (typeof anoPA !== "string" || !/^\d{4}$/.test(anoPA)) {
      return NextResponse.json({ ok: false, error: "Ano de apuração inválido (esperado AAAA)." }, { status: 400 });
    }

    const { pdfBase64 } = await gerarGuiaDctfWeb({
      cnpjContribuinte,
      categoria: categoria as CategoriaDctfWeb,
      anoPA,
      mesPA: typeof mesPA === "string" && mesPA ? mesPA : undefined,
      dataAcolhimentoProposta: typeof dataProposta === "string" && dataProposta ? dataProposta : undefined,
    });
    return NextResponse.json({ ok: true, pdfBase64 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Falha ao consultar o Integra Contador." },
      { status: 502 }
    );
  }
}

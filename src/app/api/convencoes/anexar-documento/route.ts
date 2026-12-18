import { NextResponse } from "next/server";
import { ensureConvencaoColetivaFolder, iniciarUploadResumable, GoogleDriveNaoConectadoError } from "@/lib/google-drive";

export async function POST(request: Request) {
  const body = await request.json();
  const { convencaoId, sindicato, filename, mimeType } = body ?? {};

  if (typeof convencaoId !== "string" || typeof sindicato !== "string" || typeof filename !== "string" || typeof mimeType !== "string") {
    return NextResponse.json({ ok: false, error: "Requisição inválida." }, { status: 400 });
  }

  try {
    const folderId = await ensureConvencaoColetivaFolder(convencaoId, sindicato);
    const uploadUrl = await iniciarUploadResumable(folderId, filename, mimeType);
    return NextResponse.json({ ok: true, uploadUrl });
  } catch (err) {
    if (err instanceof GoogleDriveNaoConectadoError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
    }
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Erro ao enviar o arquivo." }, { status: 502 });
  }
}

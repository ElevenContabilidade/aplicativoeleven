"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, Loader2, UploadCloud, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAppStore } from "@/lib/store/app-store";
import { useAuthStore } from "@/lib/store/auth-store";
import { uploadDocumento } from "@/lib/upload-documento";
import { TIPOS_GUIA_FISCAL, type TipoGuiaFiscal, type Client } from "@/lib/types";
import { extractPdfText } from "@/lib/pdf-text";
import { extractGuiaFiscal, adivinharTipoGuiaFiscal } from "@/lib/guia-fiscal-extract";
import { extractPixCopiaECola } from "@/lib/pix-qr-extract";
import { onlyDigits } from "@/lib/cnpj";
import { formatBytes } from "@/lib/utils";

interface Rascunho {
  key: string;
  file: File;
  clienteId: string;
  tipo: TipoGuiaFiscal;
  competencia: string; // "YYYY-MM"
  vencimento: string; // "YYYY-MM-DD"
  valor: string;
  numeroDocumento: string;
  codigoBarras?: string;
  pixCopiaECola?: string;
  avisoExtracao?: string;
}

function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Tenta adivinhar o cliente dono da guia — primeiro pelo CNPJ lido dentro
 * do próprio PDF (mais confiável), depois pelo nome do arquivo (CNPJ embutido
 * no nome ou razão social/nome fantasia). Sempre fica editável depois. */
function adivinharCliente(cnpjExtraido: string | undefined, nomeArquivo: string, clients: Client[]): Client | undefined {
  if (cnpjExtraido) {
    const digits = onlyDigits(cnpjExtraido);
    const porCnpj = clients.find((c) => onlyDigits(c.dados.cnpj) === digits);
    if (porCnpj) return porCnpj;
  }

  const base = nomeArquivo.replace(/\.[^.]+$/, "");
  const digitsNome = onlyDigits(base);
  const porDigitosNoNome = clients.find((c) => {
    const cnpjDigits = onlyDigits(c.dados.cnpj);
    return cnpjDigits.length >= 11 && digitsNome.includes(cnpjDigits);
  });
  if (porDigitosNoNome) return porDigitosNoNome;

  const normBase = normalizar(base);
  return clients.find((c) => {
    const normNome = normalizar(c.dados.nomeFantasia ?? "");
    const normRazao = normalizar(c.dados.razaoSocial ?? "");
    return (normNome.length >= 4 && normBase.includes(normNome)) || (normRazao.length >= 4 && normBase.includes(normRazao));
  });
}

async function montarRascunho(file: File, clients: Client[]): Promise<Rascunho> {
  const key = `${file.name}-${file.size}-${file.lastModified}`;
  let texto = "";
  let avisoExtracao: string | undefined;

  try {
    texto = await extractPdfText(file);
    if (!texto.trim()) avisoExtracao = "PDF sem texto (provavelmente digitalizado) — preencha manualmente.";
  } catch {
    avisoExtracao = "Não foi possível ler este arquivo — preencha manualmente.";
  }

  const extraido = texto ? extractGuiaFiscal(texto) : {};
  const cliente = adivinharCliente(extraido.cnpj, file.name, clients);
  if (!avisoExtracao && (!cliente || !extraido.vencimento || extraido.valor === undefined)) {
    avisoExtracao = "Alguns campos não foram identificados — confira antes de importar.";
  }

  const pixCopiaECola = await extractPixCopiaECola(file).catch(() => undefined);

  return {
    key,
    file,
    clienteId: cliente?.id ?? "",
    tipo: adivinharTipoGuiaFiscal(file.name, texto),
    competencia: extraido.competencia ?? "",
    vencimento: extraido.vencimento ?? "",
    valor: extraido.valor !== undefined ? String(extraido.valor) : "",
    numeroDocumento: extraido.numeroDocumento ?? "",
    codigoBarras: extraido.codigoBarras,
    pixCopiaECola,
    avisoExtracao,
  };
}

export function GuiaFiscalBulkImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const clients = useAppStore((s) => s.clients);
  const addGuiaFiscal = useAppStore((s) => s.addGuiaFiscal);
  const addDocumento = useAppStore((s) => s.addDocumento);
  const { userId } = useAuthStore();

  const [rascunhos, setRascunhos] = useState<Rascunho[]>([]);
  const [lendo, setLendo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [resultado, setResultado] = useState<{ sucesso: number; erros: { nome: string; motivo: string }[] } | null>(null);
  const [visualizandoKey, setVisualizandoKey] = useState<string | null>(null);

  const visualizando = rascunhos.find((r) => r.key === visualizandoKey) ?? null;
  const previewUrl = useMemo(
    () => (visualizando ? URL.createObjectURL(visualizando.file) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recria só quando troca de arquivo, não a cada edição de campo
    [visualizando?.key]
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function reset() {
    setRascunhos([]);
    setResultado(null);
    setProgresso(0);
    setVisualizandoKey(null);
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setResultado(null);
    setLendo(true);
    try {
      const novos = await Promise.all(Array.from(fileList).map((f) => montarRascunho(f, clients)));
      setRascunhos((atual) => [...atual, ...novos.filter((n) => !atual.some((a) => a.key === n.key))]);
    } finally {
      setLendo(false);
    }
  }

  function updateRascunho(key: string, patch: Partial<Rascunho>) {
    setRascunhos((atual) => atual.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function removerRascunho(key: string) {
    setRascunhos((atual) => atual.filter((r) => r.key !== key));
    setVisualizandoKey((atual) => (atual === key ? null : atual));
  }

  const prontos = rascunhos.filter((r) => r.clienteId && r.competencia && r.vencimento && r.valor);
  const incompletos = rascunhos.length - prontos.length;

  async function handleImportar() {
    if (prontos.length === 0) return;
    setImportando(true);
    setProgresso(0);
    const erros: { nome: string; motivo: string }[] = [];
    const importadosKeys: string[] = [];

    for (const r of prontos) {
      const cliente = clients.find((c) => c.id === r.clienteId);
      if (!cliente) {
        erros.push({ nome: r.file.name, motivo: "Cliente não encontrado." });
        continue;
      }
      try {
        const doc = await uploadDocumento({
          file: r.file,
          clienteId: r.clienteId,
          clienteNome: cliente.dados.razaoSocial,
          categoria: "Guias",
          responsavelId: userId ?? undefined,
        });
        addDocumento(doc);
        addGuiaFiscal({
          id: `guia-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          clienteId: r.clienteId,
          tipo: r.tipo,
          competencia: r.competencia,
          vencimento: r.vencimento,
          valorOriginal: Number(r.valor) || 0,
          numeroDocumento: r.numeroDocumento || undefined,
          codigoBarras: r.codigoBarras,
          pixCopiaECola: r.pixCopiaECola,
          arquivoUrl: doc.url,
          paga: false,
        });
        importadosKeys.push(r.key);
      } catch (err) {
        erros.push({ nome: r.file.name, motivo: err instanceof Error ? err.message : "Falha ao enviar o arquivo." });
      }
      setProgresso((n) => n + 1);
    }

    setRascunhos((atual) => atual.filter((r) => !importadosKeys.includes(r.key)));
    setResultado({ sucesso: importadosKeys.length, erros });
    setImportando(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !importando) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className={visualizando ? "max-w-6xl" : "max-w-5xl"}>
        <DialogHeader>
          <DialogTitle>{visualizando ? visualizando.file.name : "Carregar guias fiscais em lote"}</DialogTitle>
        </DialogHeader>

        {visualizando ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-[70vh] overflow-hidden rounded-lg border border-sand-200 bg-sand-50">
              {previewUrl && <iframe src={previewUrl} title={visualizando.file.name} className="size-full" />}
            </div>
            <div className="space-y-3 overflow-y-auto pr-1">
              <div>
                <label className="mb-1 block text-xs font-medium text-sand-600">Cliente</label>
                <Select value={visualizando.clienteId} onValueChange={(v) => updateRascunho(visualizando.key, { clienteId: v })}>
                  <SelectTrigger><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (<SelectItem key={c.id} value={c.id}>{c.dados.razaoSocial}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-sand-600">Tipo de documento</label>
                <Select value={visualizando.tipo} onValueChange={(v) => updateRascunho(visualizando.key, { tipo: v as TipoGuiaFiscal })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TIPOS_GUIA_FISCAL.map((t) => (<SelectItem key={t} value={t}>{t}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-sand-600">Competência</label>
                  <Input type="month" value={visualizando.competencia} onChange={(e) => updateRascunho(visualizando.key, { competencia: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-sand-600">Vencimento</label>
                  <Input type="date" value={visualizando.vencimento} onChange={(e) => updateRascunho(visualizando.key, { vencimento: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-sand-600">Valor total</label>
                  <Input type="number" value={visualizando.valor} onChange={(e) => updateRascunho(visualizando.key, { valor: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-sand-600">Nº documento</label>
                  <Input value={visualizando.numeroDocumento} onChange={(e) => updateRascunho(visualizando.key, { numeroDocumento: e.target.value })} placeholder="Opcional" />
                </div>
              </div>

              {(visualizando.tipo === "DARF" || visualizando.tipo === "DAS") && (
                <div className="rounded-lg border border-wine-200 bg-wine-50/40 p-3 text-xs text-sand-700">
                  <p className="font-medium text-sand-800">Recálculo oficial disponível</p>
                  <p className="mt-1">
                    Guias {visualizando.tipo} já podem ser recalculadas junto à Receita Federal (Integra Contador) depois de
                    carregadas — isso fica disponível em <strong>Fiscal → Guias fiscais</strong>, não aqui na importação.
                  </p>
                </div>
              )}

              {visualizando.avisoExtracao && (
                <p className="flex items-center gap-1.5 text-xs text-status-warning">
                  <AlertTriangle className="size-3.5 shrink-0" /> {visualizando.avisoExtracao}
                </p>
              )}

              <Button type="button" variant="outline" className="w-full" onClick={() => setVisualizandoKey(null)}>
                Voltar pra lista
              </Button>
            </div>
          </div>
        ) : (
        <div className="space-y-3">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sand-300 bg-sand-50 px-4 py-6 text-center hover:border-wine-400 hover:bg-wine-50">
            <UploadCloud className="size-5 text-wine-500" />
            <span className="text-xs font-medium text-sand-700">
              {lendo ? "Lendo arquivos..." : "Clique para selecionar várias guias (DARF, GPS, DAS) de uma vez"}
            </span>
            <input
              type="file"
              accept=".pdf"
              multiple
              className="hidden"
              disabled={lendo || importando}
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>

          {resultado && (
            <div className="rounded-lg border border-sand-200 bg-sand-50 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-medium text-status-success">
                <CheckCircle2 className="size-3.5" /> {resultado.sucesso} guia{resultado.sucesso === 1 ? "" : "s"} carregada{resultado.sucesso === 1 ? "" : "s"} — já disponível no portal do cliente.
              </p>
              {resultado.erros.length > 0 && (
                <div className="mt-1.5 text-status-danger">
                  <p className="flex items-center gap-1.5 font-medium">
                    <AlertTriangle className="size-3.5" /> {resultado.erros.length} falharam — continuam na lista abaixo pra você tentar de novo:
                  </p>
                  <ul className="ml-5 list-disc">
                    {resultado.erros.map((e, i) => (<li key={i}>{e.nome}: {e.motivo}</li>))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {rascunhos.length > 0 && (
            <>
              <p className="text-[11px] text-sand-500">
                Tentei adivinhar o cliente (pelo CNPJ dentro do próprio PDF) e já li competência, vencimento e valor — confira e ajuste antes de carregar.
                {incompletos > 0 && (
                  <span className="ml-1 font-medium text-status-warning">
                    {incompletos} arquivo{incompletos === 1 ? "" : "s"} sem cliente, competência, vencimento e/ou valor definido — não {incompletos === 1 ? "vai" : "vão"} ser carregado{incompletos === 1 ? "" : "s"} até preencher.
                  </span>
                )}
              </p>
              <div className="max-h-96 overflow-y-auto rounded-lg border border-sand-200">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-40">Arquivo</TableHead>
                      <TableHead className="w-48">Cliente</TableHead>
                      <TableHead className="w-20">Tipo</TableHead>
                      <TableHead className="w-28">Competência</TableHead>
                      <TableHead className="w-32">Vencimento</TableHead>
                      <TableHead className="w-24">Valor</TableHead>
                      <TableHead className="w-28">Nº documento</TableHead>
                      <TableHead className="w-8" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rascunhos.map((r) => (
                      <TableRow key={r.key} className={!r.clienteId || !r.competencia || !r.vencimento || !r.valor ? "bg-status-warning-bg/40" : undefined}>
                        <TableCell className="max-w-40">
                          <button
                            type="button"
                            onClick={() => setVisualizandoKey(r.key)}
                            className="flex items-center gap-1 text-left hover:underline"
                            title="Visualizar PDF"
                          >
                            <Eye className="size-3 shrink-0 text-wine-600" />
                            <span className="block truncate text-xs font-medium text-sand-800">{r.file.name}</span>
                          </button>
                          <span className="text-[10px] text-sand-400">{formatBytes(r.file.size)}</span>
                          {r.avisoExtracao && <span className="block text-[10px] text-status-warning">{r.avisoExtracao}</span>}
                        </TableCell>
                        <TableCell>
                          <Select value={r.clienteId} onValueChange={(v) => updateRascunho(r.key, { clienteId: v })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                            <SelectContent>
                              {clients.map((c) => (<SelectItem key={c.id} value={c.id}>{c.dados.razaoSocial}</SelectItem>))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Select value={r.tipo} onValueChange={(v) => updateRascunho(r.key, { tipo: v as TipoGuiaFiscal })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {TIPOS_GUIA_FISCAL.map((t) => (<SelectItem key={t} value={t}>{t}</SelectItem>))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input type="month" value={r.competencia} onChange={(e) => updateRascunho(r.key, { competencia: e.target.value })} className="h-8 text-xs" />
                        </TableCell>
                        <TableCell>
                          <Input type="date" value={r.vencimento} onChange={(e) => updateRascunho(r.key, { vencimento: e.target.value })} className="h-8 text-xs" />
                        </TableCell>
                        <TableCell>
                          <Input type="number" value={r.valor} onChange={(e) => updateRascunho(r.key, { valor: e.target.value })} className="h-8 text-xs" />
                        </TableCell>
                        <TableCell>
                          <Input value={r.numeroDocumento} onChange={(e) => updateRascunho(r.key, { numeroDocumento: e.target.value })} placeholder="Opcional" className="h-8 text-xs" />
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => removerRascunho(r.key)}
                            title="Remover da lista"
                            className="flex size-6 items-center justify-center rounded-md text-sand-400 hover:bg-status-danger-bg hover:text-status-danger"
                          >
                            <X className="size-3.5" />
                          </button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}

          {importando && (
            <p className="flex items-center gap-1.5 text-xs text-sand-500">
              <Loader2 className="size-3.5 animate-spin" /> Carregando {progresso} de {prontos.length}...
            </p>
          )}
        </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={importando}>Fechar</Button>
          {rascunhos.length > 0 && (
            <Button type="button" onClick={handleImportar} disabled={importando || prontos.length === 0}>
              {importando ? "Carregando..." : `Carregar ${prontos.length} guia${prontos.length === 1 ? "" : "s"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

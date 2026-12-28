"use client";

import { useState } from "react";
import { FileSpreadsheet, UploadCloud, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAppStore } from "@/lib/store/app-store";
import {
  lerPlanilhaTiposObrigacao,
  tipoObrigacaoDeLinha,
  type LinhaTipoObrigacaoImportada,
} from "@/lib/import-tipos-obrigacao";

function normalizarChave(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function ImportarTiposObrigacaoDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const tiposObrigacao = useAppStore((s) => s.tiposObrigacao);
  const addTipoObrigacao = useAppStore((s) => s.addTipoObrigacao);

  const [linhas, setLinhas] = useState<LinhaTipoObrigacaoImportada[] | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [lendo, setLendo] = useState(false);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [importando, setImportando] = useState(false);
  const [importados, setImportados] = useState<number | null>(null);

  function reset() {
    setLinhas(null);
    setNomeArquivo("");
    setErroArquivo(null);
    setImportados(null);
  }

  async function handleFile(file: File | null) {
    if (!file) return;
    setNomeArquivo(file.name);
    setErroArquivo(null);
    setImportados(null);
    setLendo(true);
    try {
      const resultado = await lerPlanilhaTiposObrigacao(file);
      if (resultado.length === 0) {
        setErroArquivo("Não encontramos a tabela de obrigações nesse arquivo (esperava colunas como \"Obrigação\", \"Departamento\"...).");
        setLinhas(null);
      } else {
        setLinhas(resultado);
      }
    } catch {
      setErroArquivo("Não foi possível ler esse arquivo. Confira se é um .csv ou .xlsx válido.");
      setLinhas(null);
    } finally {
      setLendo(false);
    }
  }

  const existentes = new Set(tiposObrigacao.map((t) => normalizarChave(t.apelido || t.nome)));
  const comErro = linhas?.filter((l) => l.erro) ?? [];
  const duplicadas = linhas?.filter((l) => !l.erro && existentes.has(normalizarChave(l.apelido || l.nome))) ?? [];
  const novas = linhas?.filter((l) => !l.erro && !existentes.has(normalizarChave(l.apelido || l.nome))) ?? [];

  async function handleImportar() {
    if (novas.length === 0) return;
    setImportando(true);
    // Em lotes pequenos com uma pausa entre eles, pra não disparar centenas
    // de gravações simultâneas no Supabase de uma vez (mesmo problema já
    // visto em outras importações em lote do app).
    const TAMANHO_LOTE = 15;
    for (let i = 0; i < novas.length; i += TAMANHO_LOTE) {
      for (const linha of novas.slice(i, i + TAMANHO_LOTE)) {
        addTipoObrigacao(tipoObrigacaoDeLinha(linha));
      }
      if (i + TAMANHO_LOTE < novas.length) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    setImportando(false);
    setImportados(novas.length);
    setLinhas(null);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar lista de obrigações</DialogTitle>
        </DialogHeader>

        {importados !== null ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <CheckCircle2 className="size-8 text-status-success" />
            <p className="text-sm font-medium text-sand-800">
              {importados} obrigaç{importados === 1 ? "ão importada" : "ões importadas"} com sucesso.
            </p>
          </div>
        ) : !linhas ? (
          <div className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sand-300 bg-sand-50 px-4 py-8 text-center hover:border-wine-400 hover:bg-wine-50">
              <UploadCloud className="size-6 text-wine-500" />
              <span className="text-sm font-medium text-sand-700">
                {lendo ? "Lendo arquivo..." : nomeArquivo || "Clique para escolher o arquivo (.csv, .xlsx ou .xls)"}
              </span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                disabled={lendo}
                onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
              />
            </label>
            {erroArquivo && (
              <p className="flex items-center gap-1.5 text-xs text-status-danger">
                <AlertTriangle className="size-3.5" /> {erroArquivo}
              </p>
            )}
            <div className="rounded-lg border border-sand-200 bg-sand-50 p-3 text-[11px] text-sand-500">
              <p className="mb-1 flex items-center gap-1.5 font-medium text-sand-700">
                <FileSpreadsheet className="size-3.5" /> Feito pra ler direto o export &quot;Lista de Obrigações&quot; do NIBO Contador
              </p>
              <p>Colunas reconhecidas: Obrigação, Tipo de obrigação, Departamento, Apelido, Frequência, Status, Leitura automática.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-sand-700">{novas.length} pronta{novas.length === 1 ? "" : "s"} para importar</span>
              {duplicadas.length > 0 && (
                <span className="text-sand-400">{duplicadas.length} já cadastrada{duplicadas.length === 1 ? "" : "s"} — será pulada</span>
              )}
              {comErro.length > 0 && (
                <span className="flex items-center gap-1 text-status-danger">
                  <AlertTriangle className="size-3.5" /> {comErro.length} linha{comErro.length === 1 ? "" : "s"} sem nome — não {comErro.length === 1 ? "será importada" : "serão importadas"}
                </span>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto rounded-lg border border-sand-200">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Obrigação</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Departamento</TableHead>
                    <TableHead>Apelido</TableHead>
                    <TableHead>Frequência</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhas.map((l) => {
                    const duplicada = !l.erro && existentes.has(normalizarChave(l.apelido || l.nome));
                    return (
                      <TableRow key={l.linha} className={l.erro ? "bg-status-danger-bg/40" : duplicada ? "opacity-50" : undefined}>
                        <TableCell>
                          {l.erro ? <span className="text-status-danger">{l.erro}</span> : l.nome}
                        </TableCell>
                        <TableCell>{l.tipoDeObrigacao}</TableCell>
                        <TableCell>{l.departamento}</TableCell>
                        <TableCell className="text-sand-500">{l.apelido || "—"}</TableCell>
                        <TableCell>{l.frequencia}</TableCell>
                        <TableCell>
                          {duplicada ? <Badge variant="neutral">Já existe</Badge> : <Badge variant="info">{l.status}</Badge>}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        <DialogFooter>
          {linhas && importados === null && (
            <Button type="button" variant="outline" onClick={() => setLinhas(null)}>
              Escolher outro arquivo
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {importados !== null ? "Fechar" : "Cancelar"}
          </Button>
          {linhas && importados === null && (
            <Button type="button" onClick={handleImportar} disabled={novas.length === 0 || importando}>
              {importando ? "Importando..." : `Importar ${novas.length} obrigaç${novas.length === 1 ? "ão" : "ões"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useMemo, useState } from "react";
import { FileUp, Loader2, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useAppStore } from "@/lib/store/app-store";
import { uploadAnexoConvencao } from "@/lib/upload-anexo-convencao";
import { extractPdfText } from "@/lib/pdf-text";
import { extractConvencaoColetiva } from "@/lib/convencao-extract";
import type { ConvencaoClausula, ConvencaoColetiva, ConvencaoPisoSalarial } from "@/lib/types";
import { formatBytes } from "@/lib/utils";

type ExtractState = "idle" | "extracting" | "found" | "not-found" | "unsupported" | "error";

export function ConvencaoFormDialog({
  open,
  onOpenChange,
  convencao,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  convencao: ConvencaoColetiva | null;
}) {
  const clients = useAppStore((s) => s.clients);
  const addConvencaoColetiva = useAppStore((s) => s.addConvencaoColetiva);
  const updateConvencaoColetiva = useAppStore((s) => s.updateConvencaoColetiva);

  const [apelido, setApelido] = useState(convencao?.apelido ?? "");
  const [sindicato, setSindicato] = useState(convencao?.sindicato ?? "");
  const [categoria, setCategoria] = useState(convencao?.categoria ?? "");
  const [numeroRegistroMte, setNumeroRegistroMte] = useState(convencao?.numeroRegistroMte ?? "");
  const [vigenciaInicio, setVigenciaInicio] = useState(convencao?.vigenciaInicio ?? "");
  const [vigenciaFim, setVigenciaFim] = useState(convencao?.vigenciaFim ?? "");
  const [pisoSalarial, setPisoSalarial] = useState(convencao?.pisoSalarial?.toString() ?? "");
  const [reajusteSalarialPct, setReajusteSalarialPct] = useState(convencao?.reajusteSalarialPct?.toString() ?? "");
  const [contribuicaoConfederativaPct, setContribuicaoConfederativaPct] = useState(convencao?.contribuicaoConfederativaPct?.toString() ?? "");
  const [contribuicaoConfederativaValor, setContribuicaoConfederativaValor] = useState(convencao?.contribuicaoConfederativaValor?.toString() ?? "");
  const [contribuicaoAssistencialPct, setContribuicaoAssistencialPct] = useState(convencao?.contribuicaoAssistencialPct?.toString() ?? "");
  const [contribuicaoAssistencialValor, setContribuicaoAssistencialValor] = useState(convencao?.contribuicaoAssistencialValor?.toString() ?? "");
  const [dataBase, setDataBase] = useState(convencao?.dataBase ?? "");
  const [abrangencia, setAbrangencia] = useState(convencao?.abrangencia ?? "");
  const [clientesIds, setClientesIds] = useState<string[]>(convencao?.clientesIds ?? []);
  const [resumo, setResumo] = useState(convencao?.resumo ?? "");
  const [clausulas, setClausulas] = useState<ConvencaoClausula[] | undefined>(convencao?.clausulas);
  const [pontosImportantes, setPontosImportantes] = useState<string[] | undefined>(convencao?.pontosImportantes);
  const [pisosSalariais, setPisosSalariais] = useState<ConvencaoPisoSalarial[] | undefined>(convencao?.pisosSalariais);
  const [file, setFile] = useState<File | null>(null);
  const [extractState, setExtractState] = useState<ExtractState>("idle");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const clientesOrdenados = useMemo(
    () => [...clients].sort((a, b) => a.dados.razaoSocial.localeCompare(b.dados.razaoSocial, "pt-BR")),
    [clients]
  );

  function reset() {
    setApelido(""); setSindicato(""); setCategoria(""); setNumeroRegistroMte("");
    setVigenciaInicio(""); setVigenciaFim(""); setPisoSalarial("");
    setReajusteSalarialPct(""); setContribuicaoConfederativaPct(""); setContribuicaoConfederativaValor("");
    setContribuicaoAssistencialPct(""); setContribuicaoAssistencialValor(""); setDataBase("");
    setAbrangencia(""); setClientesIds([]); setResumo(""); setClausulas(undefined); setPontosImportantes(undefined);
    setPisosSalariais(undefined); setFile(null); setExtractState("idle"); setErro(null);
  }

  function toggleCliente(clienteId: string) {
    setClientesIds((atual) => (atual.includes(clienteId) ? atual.filter((id) => id !== clienteId) : [...atual, clienteId]));
  }

  async function handleFile(selected: File | null) {
    setFile(selected);
    if (!selected) {
      setExtractState("idle");
      return;
    }
    if (selected.type !== "application/pdf") {
      setExtractState("unsupported");
      return;
    }
    setExtractState("extracting");
    try {
      const texto = await extractPdfText(selected);
      const dados = extractConvencaoColetiva(texto);
      if (dados.sindicato) setSindicato(dados.sindicato);
      if (dados.categoria) setCategoria(dados.categoria);
      if (dados.numeroRegistroMte) setNumeroRegistroMte(dados.numeroRegistroMte);
      if (dados.vigenciaInicio) setVigenciaInicio(dados.vigenciaInicio);
      if (dados.vigenciaFim) setVigenciaFim(dados.vigenciaFim);
      if (dados.pisoSalarial) setPisoSalarial(String(dados.pisoSalarial));
      if (dados.reajusteSalarialPct) setReajusteSalarialPct(String(dados.reajusteSalarialPct));
      if (dados.contribuicaoConfederativaPct) setContribuicaoConfederativaPct(String(dados.contribuicaoConfederativaPct));
      if (dados.contribuicaoConfederativaValor) setContribuicaoConfederativaValor(String(dados.contribuicaoConfederativaValor));
      if (dados.contribuicaoAssistencialPct) setContribuicaoAssistencialPct(String(dados.contribuicaoAssistencialPct));
      if (dados.contribuicaoAssistencialValor) setContribuicaoAssistencialValor(String(dados.contribuicaoAssistencialValor));
      if (dados.dataBase) setDataBase(dados.dataBase);
      if (dados.abrangencia) setAbrangencia(dados.abrangencia);
      if (dados.clausulas.length > 0) setClausulas(dados.clausulas);
      if (dados.pontosImportantes.length > 0) setPontosImportantes(dados.pontosImportantes);
      if (dados.pisosSalariais.length > 0) setPisosSalariais(dados.pisosSalariais);
      const achouAlgo = !!(dados.sindicato || dados.vigenciaInicio || dados.pisoSalarial);
      setExtractState(achouAlgo ? "found" : "not-found");
    } catch {
      setExtractState("error");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sindicato.trim() || !vigenciaInicio || !vigenciaFim) return;

    setSalvando(true);
    setErro(null);
    try {
      const id = convencao?.id ?? `conv-${Date.now()}`;
      let anexoNome = convencao?.anexoNome;
      let anexoUrl = convencao?.anexoUrl;
      if (file) {
        const anexo = await uploadAnexoConvencao({ file, convencaoId: id, sindicato: sindicato.trim() });
        anexoNome = anexo.nome;
        anexoUrl = anexo.url;
      }

      const dados: ConvencaoColetiva = {
        id,
        apelido: apelido.trim() || undefined,
        sindicato: sindicato.trim(),
        categoria: categoria.trim() || undefined,
        numeroRegistroMte: numeroRegistroMte.trim() || undefined,
        vigenciaInicio,
        vigenciaFim,
        pisoSalarial: pisoSalarial ? Number(pisoSalarial.replace(",", ".")) : undefined,
        reajusteSalarialPct: reajusteSalarialPct ? Number(reajusteSalarialPct.replace(",", ".")) : undefined,
        contribuicaoConfederativaPct: contribuicaoConfederativaPct ? Number(contribuicaoConfederativaPct.replace(",", ".")) : undefined,
        contribuicaoConfederativaValor: contribuicaoConfederativaValor ? Number(contribuicaoConfederativaValor.replace(",", ".")) : undefined,
        contribuicaoAssistencialPct: contribuicaoAssistencialPct ? Number(contribuicaoAssistencialPct.replace(",", ".")) : undefined,
        contribuicaoAssistencialValor: contribuicaoAssistencialValor ? Number(contribuicaoAssistencialValor.replace(",", ".")) : undefined,
        dataBase: dataBase.trim() || undefined,
        abrangencia: abrangencia.trim() || undefined,
        clientesIds: clientesIds.length > 0 ? clientesIds : undefined,
        resumo: resumo.trim() || undefined,
        clausulas,
        pontosImportantes,
        pisosSalariais,
        anexoNome,
        anexoUrl,
      };

      if (convencao) updateConvencaoColetiva(id, dados);
      else addConvencaoColetiva(dados);

      reset();
      onOpenChange(false);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível enviar o arquivo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{convencao ? "Editar convenção coletiva" : "Nova convenção coletiva"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <Label className="mb-1 block">Anexo (PDF da convenção)</Label>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sand-300 bg-sand-50 px-4 py-5 text-center hover:border-wine-400 hover:bg-wine-50">
              <FileUp className="size-5 text-wine-500" />
              <span className="text-xs font-medium text-sand-700">
                {file ? file.name : convencao?.anexoNome ? `Substituir "${convencao.anexoNome}"` : "Clique para anexar o PDF — preenche os campos abaixo sozinho"}
              </span>
              {file && <span className="text-[11px] text-sand-400">{formatBytes(file.size)}</span>}
              <input type="file" accept=".pdf" className="hidden" onChange={(e) => handleFile(e.target.files?.[0] ?? null)} />
            </label>
            {extractState === "extracting" && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-sand-500">
                <Loader2 className="size-3 animate-spin" /> Lendo o arquivo para identificar os dados...
              </p>
            )}
            {extractState === "found" && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-status-success">
                <Sparkles className="size-3" /> Dados preenchidos automaticamente — confira antes de salvar.
              </p>
            )}
            {extractState === "not-found" && (
              <p className="mt-1.5 text-[11px] text-sand-500">Não encontramos os dados no texto do PDF. Preencha manualmente.</p>
            )}
            {extractState === "unsupported" && (
              <p className="mt-1.5 text-[11px] text-sand-500">
                Extração automática funciona só para PDF com texto (não fotos). Preencha os campos manualmente.
              </p>
            )}
            {extractState === "error" && (
              <p className="mt-1.5 text-[11px] text-status-danger">Não foi possível ler este PDF. Preencha os campos manualmente.</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label className="mb-1 block">Nome curto (apelido)</Label>
              <Input value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="Ex: Sindicato Borracharia SP" />
            </div>
            <div className="col-span-2">
              <Label className="mb-1 block">Sindicato *</Label>
              <Input value={sindicato} onChange={(e) => setSindicato(e.target.value)} placeholder="Ex: Sindicato dos Empregados Domésticos de..." required />
            </div>
            <div>
              <Label className="mb-1 block">Categoria</Label>
              <Input value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder="Ex: Comércio varejista" />
            </div>
            <div>
              <Label className="mb-1 block">Nº registro MTE</Label>
              <Input value={numeroRegistroMte} onChange={(e) => setNumeroRegistroMte(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1 block">Vigência início *</Label>
              <Input type="date" value={vigenciaInicio} onChange={(e) => setVigenciaInicio(e.target.value)} required />
            </div>
            <div>
              <Label className="mb-1 block">Vigência fim *</Label>
              <Input type="date" value={vigenciaFim} onChange={(e) => setVigenciaFim(e.target.value)} required />
            </div>
            <div>
              <Label className="mb-1 block">Piso salarial (R$)</Label>
              <Input type="number" step="0.01" min="0" value={pisoSalarial} onChange={(e) => setPisoSalarial(e.target.value)} placeholder="0,00" />
            </div>
            <div>
              <Label className="mb-1 block">Data-base</Label>
              <Input value={dataBase} onChange={(e) => setDataBase(e.target.value)} placeholder="Ex: primeiro de junho" />
            </div>
            <div>
              <Label className="mb-1 block">Reajuste salarial (%)</Label>
              <Input type="number" step="0.01" min="0" value={reajusteSalarialPct} onChange={(e) => setReajusteSalarialPct(e.target.value)} placeholder="0,00" />
            </div>
            <div>
              <Label className="mb-1 block">Contribuição confederativa (%)</Label>
              <Input type="number" step="0.01" min="0" value={contribuicaoConfederativaPct} onChange={(e) => setContribuicaoConfederativaPct(e.target.value)} placeholder="0,00" />
            </div>
            <div>
              <Label className="mb-1 block">Contribuição confederativa — valor fixo (R$)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={contribuicaoConfederativaValor}
                onChange={(e) => setContribuicaoConfederativaValor(e.target.value)}
                placeholder="0,00"
                title="Quando a convenção cobra um valor fixo em vez de percentual (geralmente da empresa/patronal)"
              />
            </div>
            <div>
              <Label className="mb-1 block">Contribuição assistencial dos empregados (%)</Label>
              <Input type="number" step="0.01" min="0" value={contribuicaoAssistencialPct} onChange={(e) => setContribuicaoAssistencialPct(e.target.value)} placeholder="0,00" />
            </div>
            <div>
              <Label className="mb-1 block">Contribuição assistencial — valor fixo (R$)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={contribuicaoAssistencialValor}
                onChange={(e) => setContribuicaoAssistencialValor(e.target.value)}
                placeholder="0,00"
                title="Quando a convenção cobra um valor fixo em vez de percentual (geralmente da empresa/patronal)"
              />
            </div>
            <div className="col-span-2">
              <Label className="mb-1 block">Abrangência</Label>
              <Input
                value={abrangencia}
                onChange={(e) => setAbrangencia(e.target.value)}
                placeholder="Categoria/território cobertos por essa convenção"
              />
            </div>
            <div className="col-span-2">
              <Label className="mb-1 block">Clientes vinculados</Label>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-sand-200 p-2">
                {clientesOrdenados.length === 0 && <p className="p-2 text-xs text-sand-400">Nenhum cliente cadastrado ainda.</p>}
                {clientesOrdenados.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-sand-50">
                    <Checkbox checked={clientesIds.includes(c.id)} onCheckedChange={() => toggleCliente(c.id)} />
                    {c.dados.razaoSocial}
                  </label>
                ))}
              </div>
            </div>
            <div className="col-span-2">
              <Label className="mb-1 block">Resumo — direitos, obrigações, benefícios</Label>
              <Textarea
                value={resumo}
                onChange={(e) => setResumo(e.target.value)}
                className="min-h-24"
                placeholder="Ex: Vale alimentação R$ 250, adicional noturno 30%, data-base janeiro..."
              />
            </div>
          </div>
          {erro && <p className="text-xs text-status-danger">{erro}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>
              {salvando ? <><Loader2 className="size-3.5 animate-spin" /> Salvando...</> : convencao ? "Salvar alterações" : "Adicionar convenção"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

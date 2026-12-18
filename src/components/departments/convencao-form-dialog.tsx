"use client";

import { useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store/app-store";
import { uploadAnexoConvencao } from "@/lib/upload-anexo-convencao";
import type { ConvencaoColetiva } from "@/lib/types";
import { formatBytes } from "@/lib/utils";

export function ConvencaoFormDialog({
  open,
  onOpenChange,
  convencao,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  convencao: ConvencaoColetiva | null;
}) {
  const addConvencaoColetiva = useAppStore((s) => s.addConvencaoColetiva);
  const updateConvencaoColetiva = useAppStore((s) => s.updateConvencaoColetiva);

  const [sindicato, setSindicato] = useState(convencao?.sindicato ?? "");
  const [categoria, setCategoria] = useState(convencao?.categoria ?? "");
  const [numeroRegistroMte, setNumeroRegistroMte] = useState(convencao?.numeroRegistroMte ?? "");
  const [vigenciaInicio, setVigenciaInicio] = useState(convencao?.vigenciaInicio ?? "");
  const [vigenciaFim, setVigenciaFim] = useState(convencao?.vigenciaFim ?? "");
  const [pisoSalarial, setPisoSalarial] = useState(convencao?.pisoSalarial?.toString() ?? "");
  const [abrangencia, setAbrangencia] = useState(convencao?.abrangencia ?? "");
  const [resumo, setResumo] = useState(convencao?.resumo ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function reset() {
    setSindicato(""); setCategoria(""); setNumeroRegistroMte("");
    setVigenciaInicio(""); setVigenciaFim(""); setPisoSalarial("");
    setAbrangencia(""); setResumo(""); setFile(null); setErro(null);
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
        sindicato: sindicato.trim(),
        categoria: categoria.trim() || undefined,
        numeroRegistroMte: numeroRegistroMte.trim() || undefined,
        vigenciaInicio,
        vigenciaFim,
        pisoSalarial: pisoSalarial ? Number(pisoSalarial.replace(",", ".")) : undefined,
        abrangencia: abrangencia.trim() || undefined,
        resumo: resumo.trim() || undefined,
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
          <div className="grid grid-cols-2 gap-3">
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
            <div className="col-span-2">
              <Label className="mb-1 block">Piso salarial (R$)</Label>
              <Input type="number" step="0.01" min="0" value={pisoSalarial} onChange={(e) => setPisoSalarial(e.target.value)} placeholder="0,00" />
            </div>
            <div className="col-span-2">
              <Label className="mb-1 block">Abrangência</Label>
              <Input
                value={abrangencia}
                onChange={(e) => setAbrangencia(e.target.value)}
                placeholder="Clientes ou categoria de empresas cobertos por essa convenção"
              />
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
            <div className="col-span-2">
              <Label className="mb-1 block">Anexo (PDF da convenção)</Label>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sand-300 bg-sand-50 px-4 py-5 text-center hover:border-wine-400 hover:bg-wine-50">
                <FileUp className="size-5 text-wine-500" />
                <span className="text-xs font-medium text-sand-700">
                  {file ? file.name : convencao?.anexoNome ? `Substituir "${convencao.anexoNome}"` : "Clique para anexar o PDF"}
                </span>
                {file && <span className="text-[11px] text-sand-400">{formatBytes(file.size)}</span>}
                <input type="file" accept=".pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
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

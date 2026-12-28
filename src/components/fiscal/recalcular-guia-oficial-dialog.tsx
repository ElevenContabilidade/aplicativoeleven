"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppStore } from "@/lib/store/app-store";
import { useAuthStore } from "@/lib/store/auth-store";
import { recalcularGuiaDctfWebOficial, recalcularDasSimplesNacionalOficial } from "@/lib/recalcular-guia-oficial";
import { CATEGORIAS_DCTFWEB, type CategoriaDctfWeb } from "@/lib/integra-contador";
import { onlyDigits } from "@/lib/cnpj";
import type { GuiaFiscal, Client } from "@/lib/types";

export function RecalcularGuiaOficialDialog({
  open,
  onOpenChange,
  guia,
  cliente,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  guia: GuiaFiscal | null;
  cliente: Client | undefined;
}) {
  const updateGuiaFiscal = useAppStore((s) => s.updateGuiaFiscal);
  const addDocumento = useAppStore((s) => s.addDocumento);
  const { userId } = useAuthStore();

  const [categoria, setCategoria] = useState<CategoriaDctfWeb>("GERAL_MENSAL");
  const [dataProposta, setDataProposta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (!guia) return null;

  const suportado = guia.tipo === "DARF" || guia.tipo === "DAS";
  const [ano, mes] = guia.competencia.split("-");

  async function confirmar() {
    if (!guia || !cliente) return;
    setEnviando(true);
    setErro(null);
    try {
      const cnpjContribuinte = onlyDigits(cliente.dados.cnpj);
      const dataPropostaFormatada = dataProposta ? dataProposta.replace(/-/g, "") : undefined;

      if (guia.tipo === "DAS") {
        const resultados = await recalcularDasSimplesNacionalOficial({
          clienteId: cliente.id,
          clienteNome: cliente.dados.razaoSocial,
          cnpjContribuinte,
          periodoApuracao: `${ano}${mes}`,
          dataConsolidacao: dataPropostaFormatada,
          responsavelId: userId ?? undefined,
        });
        for (const r of resultados) addDocumento(r.documento);
        const primeiro = resultados[0];
        if (primeiro) {
          updateGuiaFiscal(guia.id, {
            vencimento: primeiro.vencimento ?? guia.vencimento,
            valorOriginal: primeiro.valor ?? guia.valorOriginal,
            numeroDocumento: primeiro.numeroDocumento ?? guia.numeroDocumento,
            codigoBarras: primeiro.codigoBarras ?? guia.codigoBarras,
            pixCopiaECola: primeiro.pixCopiaECola ?? guia.pixCopiaECola,
            arquivoUrl: primeiro.documento.url,
            paga: false,
            dataPagamento: undefined,
          });
        }
        if (resultados.length > 1) {
          alert(`O Simples Nacional devolveu ${resultados.length} guias para este período — todas foram salvas nos Documentos do cliente; a guia principal foi atualizada com a primeira.`);
        }
      } else {
        const resultado = await recalcularGuiaDctfWebOficial({
          clienteId: cliente.id,
          clienteNome: cliente.dados.razaoSocial,
          cnpjContribuinte,
          categoria,
          anoPA: ano,
          mesPA: mes,
          dataAcolhimentoProposta: dataPropostaFormatada,
          responsavelId: userId ?? undefined,
        });
        addDocumento(resultado.documento);
        updateGuiaFiscal(guia.id, {
          vencimento: resultado.vencimento ?? guia.vencimento,
          valorOriginal: resultado.valor ?? guia.valorOriginal,
          numeroDocumento: resultado.numeroDocumento ?? guia.numeroDocumento,
          codigoBarras: resultado.codigoBarras ?? guia.codigoBarras,
          pixCopiaECola: resultado.pixCopiaECola ?? guia.pixCopiaECola,
          arquivoUrl: resultado.documento.url,
          paga: false,
          dataPagamento: undefined,
        });
      }

      onOpenChange(false);
      setDataProposta("");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao gerar o documento oficial.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !enviando && onOpenChange(v)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gerar documento oficial (Integra Contador)</DialogTitle>
        </DialogHeader>

        {!cliente ? (
          <p className="text-sm text-status-danger">Cliente não encontrado.</p>
        ) : !suportado ? (
          <p className="text-sm text-sand-600">
            Geração oficial ainda não está disponível pra guias do tipo <strong>{guia.tipo}</strong> — só DARF (via
            DCTFWeb) e DAS (via Simples Nacional) por enquanto.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-status-warning/30 bg-status-warning/5 p-3 text-xs text-status-warning">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <p>
                Isso faz um pedido real à Receita Federal (via Integra Contador/SERPRO) e gera um documento
                oficial novo pra <strong>{cliente.dados.razaoSocial}</strong>, substituindo os dados desta guia
                pelos valores atualizados. Exige que o cliente já tenha procuração eletrônica concedida no e-CAC
                pro CNPJ da Eleven.
              </p>
            </div>

            {guia.tipo === "DARF" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-sand-600">Categoria (DCTFWeb)</label>
                <Select value={categoria} onValueChange={(v) => setCategoria(v as CategoriaDctfWeb)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIAS_DCTFWEB.map((c) => (<SelectItem key={c} value={c}>{c}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-sand-600">
                {guia.tipo === "DAS" ? "Data de consolidação (opcional, deve ser futura)" : "Data de pagamento proposta (opcional)"}
              </label>
              <Input type="date" value={dataProposta} onChange={(e) => setDataProposta(e.target.value)} />
              <p className="mt-1 text-[11px] text-sand-400">Deixe em branco pra usar a data vigente.</p>
            </div>

            {erro && <p className="text-xs text-status-danger">{erro}</p>}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={enviando}>Cancelar</Button>
          {suportado && cliente && (
            <Button type="button" onClick={confirmar} disabled={enviando}>
              {enviando ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {enviando ? "Gerando..." : "Gerar documento oficial"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Paperclip, Search, Users, Wallet, Percent, CalendarClock, Landmark, ListChecks } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MetricCard } from "@/components/dashboard/metric-card";
import { useAppStore } from "@/lib/store/app-store";
import { statusConvencaoColetiva, type StatusConvencao } from "@/lib/convencoes-coletivas";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import type { ConvencaoColetiva } from "@/lib/types";

const STATUS_STYLE: Record<StatusConvencao, "success" | "warning" | "danger"> = {
  Vigente: "success",
  "Próxima do vencimento": "warning",
  Vencida: "danger",
};

export function ConvencaoDetailDialog({ convencao, onClose }: { convencao: ConvencaoColetiva | null; onClose: () => void }) {
  const clients = useAppStore((s) => s.clients);
  const [busca, setBusca] = useState("");
  const [grupoAberto, setGrupoAberto] = useState<string | null>(null);

  const clausulas = useMemo(() => convencao?.clausulas ?? [], [convencao]);
  const grupos = useMemo(() => {
    const porGrupo = new Map<string, typeof clausulas>();
    for (const c of clausulas) {
      const chave = c.grupo ?? "Outras cláusulas";
      porGrupo.set(chave, [...(porGrupo.get(chave) ?? []), c]);
    }
    return [...porGrupo.entries()];
  }, [clausulas]);

  const buscaLower = busca.trim().toLowerCase();
  const gruposFiltrados = useMemo(() => {
    if (!buscaLower) return grupos;
    return grupos
      .map(([grupo, itens]) => [
        grupo,
        itens.filter((c) => c.titulo.toLowerCase().includes(buscaLower) || c.texto.toLowerCase().includes(buscaLower)),
      ] as const)
      .filter(([, itens]) => itens.length > 0);
  }, [grupos, buscaLower]);

  if (!convencao) return null;
  const status = statusConvencaoColetiva(convencao.vigenciaFim);
  const clientesVinculados = clients.filter((c) => convencao.clientesIds?.includes(c.id));

  return (
    <Dialog open={!!convencao} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg">{convencao.apelido || convencao.sindicato}</DialogTitle>
          {convencao.apelido && <p className="text-xs text-sand-500">{convencao.sindicato}</p>}
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={STATUS_STYLE[status]}>{status}</Badge>
          <span className="text-xs text-sand-400">
            Vigência {formatDate(convencao.vigenciaInicio)} – {formatDate(convencao.vigenciaFim)}
            {convencao.numeroRegistroMte && ` · Registro MTE ${convencao.numeroRegistroMte}`}
          </span>
        </div>
        {convencao.categoria && (
          <p className="text-xs text-sand-600">
            <span className="font-semibold text-sand-700">Categoria:</span> {convencao.categoria}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {!!convencao.pisoSalarial && <MetricCard label="Piso salarial" value={formatCurrency(convencao.pisoSalarial)} icon={Wallet} tone="wine" />}
          {!!convencao.reajusteSalarialPct && <MetricCard label="Reajuste salarial" value={`${convencao.reajusteSalarialPct}%`} icon={Percent} />}
          {!!convencao.contribuicaoConfederativaPct && (
            <MetricCard label="Contrib. confederativa" value={`${convencao.contribuicaoConfederativaPct}%`} icon={Landmark} />
          )}
          {!convencao.contribuicaoConfederativaPct && !!convencao.contribuicaoConfederativaValor && (
            <MetricCard label="Contrib. confederativa" value={formatCurrency(convencao.contribuicaoConfederativaValor)} icon={Landmark} />
          )}
          {!!convencao.contribuicaoAssistencialPct && (
            <MetricCard label="Contrib. assistencial" value={`${convencao.contribuicaoAssistencialPct}%`} icon={Landmark} />
          )}
          {!convencao.contribuicaoAssistencialPct && !!convencao.contribuicaoAssistencialValor && (
            <MetricCard label="Contrib. assistencial" value={formatCurrency(convencao.contribuicaoAssistencialValor)} icon={Landmark} />
          )}
          {convencao.dataBase && <MetricCard label="Data-base" value={convencao.dataBase} icon={CalendarClock} />}
          <MetricCard label="Clientes vinculados" value={clientesVinculados.length} icon={Users} />
        </div>

        {!!convencao.pisosSalariais?.length && (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-sand-700">
              <Wallet className="size-3.5 text-wine-600" /> Pisos salariais por função
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Função</TableHead>
                  <TableHead className="w-36 text-right">Piso</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {convencao.pisosSalariais.map((p, i) => (
                  <TableRow key={i}>
                    <TableCell className="text-xs">{p.funcao}</TableCell>
                    <TableCell className="text-right text-xs font-semibold text-wine-700">
                      {p.valor ? formatCurrency(p.valor) : p.valorTexto}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {!!convencao.pontosImportantes?.length && (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-sand-700">
              <ListChecks className="size-3.5 text-wine-600" /> Pontos importantes
            </p>
            <ul className="space-y-1.5 rounded-lg border border-sand-200 bg-sand-50 p-3">
              {convencao.pontosImportantes.map((ponto, i) => {
                const [rotulo, ...resto] = ponto.split(": ");
                return (
                  <li key={i} className="flex gap-1.5 text-xs text-sand-700">
                    <span className="mt-0.5 text-wine-600">•</span>
                    <span>
                      <span className="font-semibold">{rotulo}:</span> {resto.join(": ")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {clientesVinculados.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-semibold text-sand-700">Clientes vinculados</p>
            <div className="flex flex-wrap gap-1.5">
              {clientesVinculados.map((c) => (
                <Badge key={c.id} variant="outline">{c.dados.razaoSocial}</Badge>
              ))}
            </div>
          </div>
        )}

        {convencao.abrangencia && (
          <div>
            <p className="mb-1 text-xs font-semibold text-sand-700">Abrangência</p>
            <p className="text-xs text-sand-600">{convencao.abrangencia}</p>
          </div>
        )}

        {convencao.resumo && (
          <div>
            <p className="mb-1 text-xs font-semibold text-sand-700">Resumo</p>
            <p className="whitespace-pre-wrap rounded-lg bg-sand-50 p-3 text-xs text-sand-700">{convencao.resumo}</p>
          </div>
        )}

        {convencao.anexoUrl && (
          <a href={convencao.anexoUrl} target="_blank" rel="noreferrer" className="flex w-fit items-center gap-1.5 text-xs text-wine-700 hover:underline">
            <Paperclip className="size-3.5" /> {convencao.anexoNome ?? "Ver anexo"}
          </a>
        )}

        {clausulas.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-sand-700">Cláusulas por tópico ({clausulas.length})</p>
            </div>
            <div className="relative mb-2">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-sand-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por palavra (ex: contribuição, hora extra, vale)"
                className="pl-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              {gruposFiltrados.map(([grupo, itens]) => {
                const aberto = grupoAberto === grupo || !!buscaLower;
                return (
                  <div key={grupo} className="rounded-lg border border-sand-200">
                    <button
                      type="button"
                      onClick={() => setGrupoAberto(grupoAberto === grupo ? null : grupo)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-sand-800 hover:bg-sand-50"
                    >
                      <span>{grupo}</span>
                      <span className="flex items-center gap-1.5 text-[11px] font-normal text-sand-400">
                        {itens.length} cláusula{itens.length === 1 ? "" : "s"}
                        <ChevronDown className={cn("size-3.5 transition-transform", aberto && "rotate-180")} />
                      </span>
                    </button>
                    {aberto && (
                      <div className="space-y-2 border-t border-sand-200 p-3">
                        {itens.map((c, i) => (
                          <div key={i} className="text-xs">
                            <p className="font-semibold text-sand-700">
                              {c.numero} — {c.titulo}
                            </p>
                            <p className="mt-0.5 text-sand-600">{c.texto}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {gruposFiltrados.length === 0 && <p className="py-4 text-center text-xs text-sand-400">Nenhuma cláusula bate com essa busca.</p>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

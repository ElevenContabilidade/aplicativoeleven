"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppStore } from "@/lib/store/app-store";
import type { Client, FinanceiroCliente } from "@/lib/types";

const STATUS_FINANCEIRO: FinanceiroCliente["statusFinanceiro"][] = ["Pago", "Em aberto", "Atrasado", "Negociado", "Cancelado"];

export function FinanceiroClienteForm({ client }: { client: Client }) {
  const updateFinanceiroCliente = useAppStore((s) => s.updateFinanceiroCliente);
  const [form, setForm] = useState<FinanceiroCliente>(client.financeiro);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  function set<K extends keyof FinanceiroCliente>(key: K, value: FinanceiroCliente[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    updateFinanceiroCliente(client.id, form);
    setSavedAt(Date.now());
    setTimeout(() => setSavedAt(null), 2500);
  }

  return (
    <Card>
      <CardContent className="p-5">
        <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-3">
          <div>
            <Label className="mb-1 block">Valor mensal (R$)</Label>
            <Input type="number" step="0.01" value={form.valorMensal} onChange={(e) => set("valorMensal", Number(e.target.value))} />
          </div>
          <div>
            <Label className="mb-1 block">Vencimento (dia)</Label>
            <Input type="number" min="1" max="31" value={form.vencimentoDia} onChange={(e) => set("vencimentoDia", Number(e.target.value))} />
          </div>
          <div>
            <Label className="mb-1 block">Forma de pagamento</Label>
            <Input value={form.formaPagamento} onChange={(e) => set("formaPagamento", e.target.value)} />
          </div>
          <div>
            <Label className="mb-1 block">Início do contrato</Label>
            <Input type="date" value={form.inicioContrato} onChange={(e) => set("inicioContrato", e.target.value)} />
          </div>
          <div>
            <Label className="mb-1 block">Início das obrigações (opcional)</Label>
            <Input
              type="month"
              value={form.inicioObrigacoes ?? ""}
              onChange={(e) => set("inicioObrigacoes", e.target.value || undefined)}
            />
            <p className="mt-1 text-[11px] text-sand-400">
              Deixe em branco pra usar o mesmo mês do início do contrato. Preencha só quando o contrato for assinado num mês mas as
              rotinas de Fiscal/Contábil/Pessoal/MEI só devem começar a aparecer no mês seguinte (ex: contrato assinado no fim de
              outubro, obrigações começando em novembro).
            </p>
          </div>
          <div>
            <Label className="mb-1 block">Fim das obrigações (opcional)</Label>
            <Input
              type="month"
              value={form.fimObrigacoes ?? ""}
              onChange={(e) => set("fimObrigacoes", e.target.value || undefined)}
            />
            <p className="mt-1 text-[11px] text-sand-400">
              Preencha quando a empresa for baixada/encerrada no meio do caminho: a partir desse mês (inclusive), o cliente some das
              rotinas de Fiscal/Contábil/Pessoal/MEI, de Obrigações e do MRR — os meses anteriores continuam normalmente, mesmo
              marcando o cadastro como &quot;Encerrado&quot;. Ex: ativo até 10/2026, baixado a partir de 11/2026 → preencha 2026-11.
            </p>
          </div>
          <div>
            <Label className="mb-1 block">Reajuste</Label>
            <Input value={form.reajuste ?? ""} onChange={(e) => set("reajuste", e.target.value)} placeholder="Ex: anual, IGP-M" />
          </div>
          <div>
            <Label className="mb-1 block">Data do último reajuste</Label>
            <Input
              type="date"
              value={form.dataUltimoReajuste ?? ""}
              onChange={(e) => set("dataUltimoReajuste", e.target.value || undefined)}
            />
          </div>
          <div>
            <Label className="mb-1 block">Status financeiro</Label>
            <Select value={form.statusFinanceiro} onValueChange={(v) => set("statusFinanceiro", v as FinanceiroCliente["statusFinanceiro"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUS_FINANCEIRO.map((s) => (<SelectItem key={s} value={s}>{s}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 flex items-center gap-3 pt-1 sm:col-span-3">
            <Button type="submit" size="sm">Salvar alterações</Button>
            {savedAt && (
              <span className="flex items-center gap-1 text-[11px] font-medium text-status-success">
                <Check className="size-3.5" /> Dados salvos
              </span>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

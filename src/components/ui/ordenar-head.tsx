"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Cabeçalho de coluna clicável pra ordenar (asc -> desc -> sem ordenação),
 * com seta indicando a direção ativa — genérico o bastante pra qualquer
 * tabela (C é o tipo das colunas daquela tabela específica). */
export function OrdenarHead<C extends string>({
  column,
  label,
  active,
  direction,
  onClick,
}: {
  column: C;
  label: string;
  active: boolean;
  direction: "asc" | "desc";
  onClick: (column: C) => void;
}) {
  const Icon = active ? (direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <TableHead>
      <button
        type="button"
        onClick={() => onClick(column)}
        className={cn("flex items-center gap-1 hover:text-wine-700", active && "text-wine-700")}
      >
        {label}
        <Icon className={cn("size-3", !active && "text-sand-300")} />
      </button>
    </TableHead>
  );
}

"use client";

import Link from "next/link";
import { IconoCarpeta, IconoChevron } from "../iconos";
import { Marca } from "../marca";
import type { ItemNav } from "./riel";

/** Barra superior compacta (<1280 px): marca, menú de secciones y salida. */
export function BarraSuperior({
  secciones,
  activa,
  onSalir,
}: {
  secciones: ItemNav[];
  activa: string | null;
  onSalir: (e: { preventDefault: () => void }) => void;
}) {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 bg-superficie px-4 py-2 shadow-tarjeta sm:px-8 xl:hidden">
      <Link href="/" onNavigate={onSalir} aria-label="Verbatim: abrir otro expediente" className="flex min-h-11 items-center rounded-sm">
        <Marca grande />
      </Link>
      <div className="relative ml-auto min-w-0 max-w-[14rem] flex-1 sm:max-w-xs">
        <label htmlFor="menu-secciones" className="sr-only">
          Ir a una sección
        </label>
        <select
          id="menu-secciones"
          value={activa ?? ""}
          onChange={(e) => {
            const el = document.getElementById(`seccion-${e.target.value}`);
            el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
          }}
          className="h-11 w-full appearance-none truncate rounded-md border border-control bg-superficie pl-3 pr-9 text-sm font-medium text-texto shadow-campo"
        >
          <option value="" disabled>
            Secciones
          </option>
          {secciones.map((s) => (
            <option key={s.id} value={s.id}>
              {s.titulo} ({s.n})
            </option>
          ))}
        </select>
        <IconoChevron className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-texto-3" />
      </div>
      <Link
        href="/"
        onNavigate={onSalir}
        aria-label="Abrir otro expediente"
        title="Abrir otro expediente"
        className="presionable inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-md bg-relleno text-texto-2 hover:bg-relleno-2 hover:text-texto lg:w-auto lg:px-3.5"
      >
        <IconoCarpeta className="size-4" />
        <span className="hidden text-sm font-medium lg:inline">Abrir otro expediente</span>
      </Link>
    </header>
  );
}

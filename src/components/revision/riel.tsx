"use client";

import Link from "next/link";
import { urlDocumento } from "../archivos";
import { banderaDe } from "../banderas";
import { IconoCarpeta, IconoSalida } from "../iconos";
import { Marca } from "../marca";

export type ItemNav = { id: string; titulo: string; n: number };

/** Barra lateral oscura: secciones, documentos del expediente y salida. Solo ≥1280 px. */
export function Riel({
  plantilla,
  secciones,
  activa,
  nAlertas,
  documentos,
  slug,
  demo,
  docActivo,
  onAbrirDoc,
  onAlertas,
  onSalir,
}: {
  plantilla: string;
  secciones: ItemNav[];
  activa: string | null;
  nAlertas: number;
  documentos: string[];
  slug: string | undefined;
  demo: boolean;
  docActivo: string | null;
  onAbrirDoc: (doc: string) => void;
  onAlertas: () => void;
  onSalir: (e: { preventDefault: () => void }) => void;
}) {
  const fila = "flex min-h-8 items-center justify-between gap-3 rounded-md px-2 py-1.5 text-[13.5px] transition-colors duration-150";
  return (
    <aside
      aria-label="Navegación de la revisión"
      className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto bg-riel px-4 py-5 text-riel-texto xl:flex"
    >
      <Link href="/" onNavigate={onSalir} aria-label="Verbatim: abrir otro expediente" className="inline-flex w-fit rounded-sm px-2 py-1">
        <Marca grande sobreOscuro />
      </Link>

      <nav aria-label="Secciones">
        <h2 className="truncate px-2 pb-2 text-[11px] font-medium tracking-[0.02em] text-riel-texto-2" title={plantilla}>
          {plantilla}
        </h2>
        <ul className="space-y-0.5">
          {secciones.map((s) => (
            <li key={s.id}>
              <a
                href={`#seccion-${s.id}`}
                aria-current={activa === s.id ? "true" : undefined}
                className={`${fila} ${activa === s.id ? "bg-riel-activo text-white" : "text-riel-texto hover:bg-riel-hover"}`}
              >
                <span className="min-w-0 truncate">{s.titulo}</span>
                <span className="tabular-nums text-riel-texto-2">{s.n}</span>
              </a>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={onAlertas}
              className={`${fila} w-full text-left text-riel-texto hover:bg-riel-hover`}
            >
              <span>Alertas</span>
              <span className="tabular-nums text-riel-texto-2">{nAlertas}</span>
            </button>
          </li>
        </ul>
      </nav>

      <section aria-labelledby="riel-expediente">
        <h2 id="riel-expediente" className="px-2 pb-2 text-[11px] font-medium tracking-[0.02em] text-riel-texto-2">
          Expediente · {documentos.length} {documentos.length === 1 ? "documento" : "documentos"}
        </h2>
        <ul className="space-y-0.5">
          {documentos.map((d) => {
            const url = urlDocumento(slug, d);
            return (
              <li key={d} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onAbrirDoc(d)}
                  aria-label={`Ver ${d} en el panel`}
                  title={d}
                  aria-current={docActivo === d ? "true" : undefined}
                  className={`flex min-h-8 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors duration-150 ${
                    docActivo === d ? "bg-riel-activo text-white" : "text-riel-texto hover:bg-riel-hover"
                  }`}
                >
                  <i aria-hidden className="bandera" style={{ ["--bandera-color" as string]: banderaDe(documentos, d) }} />
                  <span translate="no" className="folio min-w-0 truncate text-[12.5px]">
                    {d}
                  </span>
                </button>
                {url && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Abrir ${d} en una pestaña nueva`}
                    className="grid size-8 shrink-0 place-items-center rounded-md text-riel-texto-2 transition-colors duration-150 hover:bg-riel-hover hover:text-white"
                  >
                    <IconoSalida className="size-4" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mt-auto space-y-3">
        <Link
          href="/"
          onNavigate={onSalir}
          className={`${fila} justify-start gap-2 text-riel-texto hover:bg-riel-hover`}
        >
          <IconoCarpeta className="size-4 text-riel-texto-2" />
          Abrir otro expediente
        </Link>
        {demo && (
          <p className="px-2 text-xs leading-[1.5] text-riel-texto-2">
            Expediente de demostración. Datos y fuentes externas ficticios.
          </p>
        )}
      </div>
    </aside>
  );
}

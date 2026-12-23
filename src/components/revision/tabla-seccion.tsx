"use client";

import { useEffect, useRef, useState } from "react";
import type { DatoVerificado } from "@/motor/tipos";
import { confirmable, sinRespaldo } from "@/motor/verificacion";
import { urlDocumento } from "../archivos";
import { banderaDe } from "../banderas";
import type { Seccion } from "../extraccion";
import { fechasLegibles } from "../formato";
import { IconoCheck, IconoChevron, IconoLapiz } from "../iconos";
import { ChipFuente } from "./fuente";
import { ESTADOS, estadoDe, idFila, type Estado, type FilaDato } from "./modelo";

const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];

/** Columnas de la tabla: solo cuando el ancho disponible alcanza; si no, cada dato es una tarjeta. */
const COLUMNAS = "@2xl:grid @2xl:grid-cols-[7rem_minmax(0,1fr)_9rem_6rem] @2xl:gap-x-4";

type Props = {
  seccion: Seccion;
  numero: number;
  slug: string | undefined;
  documentos: string[];
  correcciones: Record<string, string>;
  aceptados: Set<string>;
  seleccionFila: string | null;
  editandoId: string | null;
  onCorregir: (ruta: string, dato: DatoVerificado, valor: string, enter: boolean) => void;
  onAceptar: (ruta: string) => void;
  onEditar: (ruta: string | null) => void;
  onAbrir: (fila: FilaDato) => void;
};

export function TablaSeccion({ seccion, numero, ...resto }: Props) {
  const { slug, documentos, correcciones, aceptados, seleccionFila, editandoId, onCorregir, onAceptar, onEditar, onAbrir } = resto;
  const datos = seccion.filas.filter((f) => f.tipo === "dato");
  const hechos = datos.filter((f) => aceptados.has(f.id)).length;
  const idTitulo = `titulo-seccion-${seccion.id}`;
  const romano = ROMANOS[numero - 1] ?? String(numero);

  return (
    <section id={`seccion-${seccion.id}`} aria-labelledby={idTitulo} className="scroll-mt-20 xl:scroll-mt-6">
      <div className="flex items-baseline justify-between gap-4 pb-3">
        <h2 id={idTitulo} className="text-base font-semibold tracking-[-0.01em]">
          {romano}. {seccion.titulo}
        </h2>
        {datos.length > 0 && (
          <span className="shrink-0 text-sm tabular-nums text-texto-3">
            {hechos} de {datos.length} aceptados
          </span>
        )}
      </div>
      <div role="table" aria-label={seccion.titulo} className="@2xl:rounded-lg @2xl:bg-superficie @2xl:shadow-suave">
        <div role="rowgroup" className="hidden @2xl:block">
          <div role="row" className={`${COLUMNAS} border-b border-borde px-4 pb-2 pt-3 text-xs font-medium text-texto-3`}>
            <span role="columnheader">Campo</span>
            <span role="columnheader">Dato y cita textual</span>
            <span role="columnheader">Verificación</span>
            <span role="columnheader">
              <span className="sr-only">Acción</span>
            </span>
          </div>
        </div>
        <div role="rowgroup">
          {seccion.filas.map((f) =>
            f.tipo === "dato" ? (
              <Dato
                key={f.id}
                fila={f}
                slug={slug}
                documentos={documentos}
                correccion={correcciones[f.id]}
                aceptado={aceptados.has(f.id)}
                seleccionada={seleccionFila === f.id}
                editando={editandoId === f.id}
                onCorregir={onCorregir}
                onAceptar={onAceptar}
                onEditar={onEditar}
                onAbrir={onAbrir}
              />
            ) : f.tipo === "grupo" ? (
              <div key={f.id} role="row" className="pb-2 pt-5 @2xl:px-4">
                <span role="cell">
                  <h3 className="break-words text-sm font-semibold">
                    {f.titulo}
                    {f.detalle && <span className="ml-2 font-normal text-texto-2">{f.detalle}</span>}
                  </h3>
                </span>
              </div>
            ) : (
              <div key={f.id} role="row" className="py-3 text-sm text-texto-3 @2xl:px-4">
                <span role="cell">{f.texto}</span>
              </div>
            ),
          )}
        </div>
      </div>
    </section>
  );
}

const MARCA_CITA: Partial<Record<Estado, string>> = {
  verificado: "marca",
  visual: "marca-visual",
  no_coincide: "line-through decoration-error",
};

/** Cita textual de la fuente. Solo ofrece desplegarla cuando no cabe en tres líneas. */
function Cita({ texto, estado, nombre }: { texto: string; estado: Estado; nombre: string }) {
  const parrafo = useRef<HTMLParagraphElement>(null);
  const [abierta, setAbierta] = useState(false);
  const [cortada, setCortada] = useState(false);

  useEffect(() => {
    const el = parrafo.current;
    if (!el || abierta) return;
    const ro = new ResizeObserver(() => setCortada(el.scrollHeight > el.clientHeight + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [texto, abierta]);

  return (
    <div className="mt-1 max-w-[64ch]">
      <p ref={parrafo} className={`break-words text-[13.5px] leading-[1.6] text-texto-2 ${abierta ? "" : "line-clamp-3"}`}>
        <span className="sr-only">Cita textual: </span>“<span className={MARCA_CITA[estado]}>{texto}</span>”
      </p>
      {cortada && (
        <button
          type="button"
          aria-expanded={abierta}
          onClick={() => setAbierta(!abierta)}
          className="inline-flex min-h-11 items-center gap-1 rounded-sm text-xs font-medium text-texto-3 hover:text-texto lg:min-h-6"
        >
          <IconoChevron className={`size-3.5 transition-transform duration-150 ${abierta ? "rotate-180" : ""}`} />
          {abierta ? "Ver menos" : "Ver completa"}
          <span className="sr-only"> la cita de {nombre}</span>
        </button>
      )}
    </div>
  );
}

function Dato({
  fila,
  slug,
  documentos,
  correccion,
  aceptado,
  seleccionada,
  editando,
  onCorregir,
  onAceptar,
  onEditar,
  onAbrir,
}: {
  fila: FilaDato;
  slug: string | undefined;
  documentos: string[];
  correccion: string | undefined;
  aceptado: boolean;
  seleccionada: boolean;
  editando: boolean;
  onCorregir: Props["onCorregir"];
  onAceptar: Props["onAceptar"];
  onEditar: Props["onEditar"];
  onAbrir: Props["onAbrir"];
}) {
  const dato = fila.dato;
  const editado = correccion !== undefined;
  const estado = estadoDe(dato);
  const confirmado = aceptado && !editado && confirmable(dato);
  // Sin corregir ni confirmar, este valor no llega al documento: se muestra tachado.
  const falta = sinRespaldo(fila.id, dato);
  const descartado = falta !== null && !editado && !confirmado;
  const v = ESTADOS[estado];
  const mostrado = editado ? correccion : (dato.valor ?? "");
  const nombre = fila.contexto ? `${fila.etiqueta}, ${fila.contexto}` : fila.etiqueta;
  const volver = useRef(false);

  // Elegida: la fila se levanta y sobresale de la tabla. Aceptada: tinte verde.
  const fondo = seleccionada ? "bg-elevada" : aceptado ? "bg-exito-suave" : "bg-superficie @2xl:bg-transparent";
  return (
    <div
      id={idFila(fila.id)}
      role="row"
      data-estado={estado}
      className={`relative mb-3 flex scroll-mt-24 flex-col gap-3 rounded-lg p-4 transition-[box-shadow,background-color] duration-150 @2xl:mb-0 @2xl:items-start @2xl:gap-y-0 @2xl:border-b @2xl:py-4 @2xl:last:border-b-0 ${COLUMNAS} ${fondo} ${
        seleccionada
          ? "z-10 shadow-elevada @2xl:-mx-2 @2xl:border-transparent @2xl:px-6"
          : "shadow-suave @2xl:rounded-none @2xl:border-borde @2xl:px-4 @2xl:shadow-none @2xl:last:rounded-b-lg"
      }`}
    >
      <div role="rowheader" className="break-words text-sm text-texto-2 @2xl:pt-0.5">
        {fila.etiqueta}
      </div>

      <div role="cell" className="min-w-0">
        {editando ? (
          <Editor
            nombre={nombre}
            inicial={mostrado}
            confirma={confirmable(dato) ? dato.valor : null}
            onTerminar={(valor, foco) => {
              volver.current = foco;
              onEditar(null);
              if (valor !== null) onCorregir(fila.id, dato, valor, foco);
            }}
          />
        ) : (
          <button
            type="button"
            ref={(el) => {
              if (el && volver.current) {
                volver.current = false;
                el.focus();
              }
            }}
            onClick={() => onEditar(fila.id)}
            aria-label={`Corregir ${nombre}: ${mostrado ? fechasLegibles(mostrado) : "Sin dato en el expediente"}${estado === "no_coincide" && !editado ? " (cita no coincide)" : ""}${descartado ? " (no llega al documento)" : ""}${confirmado ? " (confirmado)" : ""}`}
            className="group -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-2 rounded-md px-2 py-1 text-left transition-colors duration-150 hover:bg-relleno @2xl:min-h-8"
          >
            <span className="min-w-0 flex-1 break-words">
              {mostrado ? (
                <span
                  className={`text-[15px] tabular-nums ${
                    descartado ? "text-texto-3 line-through decoration-error" : "font-semibold tracking-[-0.01em] text-texto"
                  }`}
                >
                  {fechasLegibles(mostrado)}
                </span>
              ) : (
                <span className="text-[15px] text-texto-3">Sin dato en el expediente</span>
              )}
              {confirmado && (
                <span className="ml-2 inline-block whitespace-nowrap rounded-sm bg-relleno px-1.5 align-[0.1em] text-xs font-medium text-texto">
                  Confirmado
                </span>
              )}
              {editado && (
                <>
                  <span className="ml-2 inline-block whitespace-nowrap rounded-sm bg-relleno px-1.5 align-[0.1em] text-xs font-medium text-texto">
                    Corregido
                  </span>
                  {dato.valor && (
                    <span className="mt-0.5 block text-sm font-normal text-texto-3 line-through">{fechasLegibles(dato.valor)}</span>
                  )}
                </>
              )}
            </span>
            <IconoLapiz className="mt-1 size-4 shrink-0 text-texto-3 opacity-60 transition-opacity duration-150 group-hover:text-texto group-hover:opacity-100 group-focus-visible:opacity-100" />
          </button>
        )}

        {dato.cita ? (
          <Cita texto={dato.cita} estado={estado} nombre={nombre} />
        ) : estado === "no_encontrado" && !dato.valor ? (
          <p className="mt-1 text-[13.5px] text-texto-3">Ningún documento menciona este dato. Captúralo o déjalo vacío.</p>
        ) : null}

        <div className="mt-1.5">
          {dato.documento ? (
            <ChipFuente
              documento={dato.documento}
              pagina={dato.pagina}
              color={banderaDe(documentos, dato.documento)}
              url={urlDocumento(slug, dato.documento, dato.pagina)}
              seleccionada={seleccionada}
              onAbrir={() => onAbrir(fila)}
            />
          ) : estado !== "no_encontrado" ? (
            <span className="folio inline-flex min-h-8 items-center text-texto-3">Sin fuente en el expediente</span>
          ) : null}
        </div>
      </div>

      <div role="cell" className="@2xl:pt-0.5">
        <span className={`inline-flex items-start gap-1.5 text-[13px] font-medium ${v.cls}`}>
          <v.Icono className="mt-0.5 size-4 shrink-0" />
          {v.texto}
        </span>
        {estado === "no_coincide" && !editado && <span className="mt-1 block text-xs text-error">No aparece en la página citada.</span>}
        {falta === "sin_cita" && descartado && (
          <span className="mt-1 block text-xs text-texto-2">Confírmalo o corrígelo para que llegue al documento.</span>
        )}
      </div>

      <div role="cell" className="flex flex-col gap-1.5">
        {!mostrado && !editando && (
          <button
            type="button"
            onClick={() => onEditar(fila.id)}
            aria-label={`Capturar ${nombre}`}
            className="presionable inline-flex h-11 items-center justify-center rounded-md bg-relleno px-3 text-[13px] font-medium text-texto hover:bg-relleno-2 @2xl:h-9"
          >
            Capturar
          </button>
        )}
        <button
          type="button"
          aria-pressed={aceptado}
          aria-label={`${aceptado ? "Quitar aceptación de" : "Aceptar"} ${nombre}`}
          onClick={() => onAceptar(fila.id)}
          className={`presionable inline-flex h-11 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-medium @2xl:h-9 ${
            aceptado
              ? "bg-exito text-sobre-exito shadow-boton"
              : "bg-relleno text-texto hover:bg-relleno-2"
          }`}
        >
          {aceptado && <IconoCheck className="size-4" />}
          {aceptado ? "Aceptado" : "Aceptar"}
        </button>
      </div>
    </div>
  );
}

/** Editor en línea: Enter guarda (o confirma, si no se cambió un valor sin verificar), Esc descarta, salir del campo guarda. */
function Editor({
  nombre,
  inicial,
  confirma,
  onTerminar,
}: {
  nombre: string;
  inicial: string;
  /** Valor extraído sin verificar: Enter con ese mismo valor lo confirma. */
  confirma: string | null;
  /** `valor` es null si se descartó; `foco` indica que se cerró con el teclado: hay que devolver el foco al valor. */
  onTerminar: (valor: string | null, foco: boolean) => void;
}) {
  const [borrador, setBorrador] = useState(inicial);
  const cancelado = useRef(false);
  const foco = useRef(false);
  const hecho = useRef(false);

  function cerrar() {
    if (hecho.current) return;
    hecho.current = true;
    onTerminar(cancelado.current ? null : borrador, foco.current);
  }

  return (
    <>
      <textarea
        autoFocus
        aria-label={`Corregir ${nombre}`}
        value={borrador}
        onChange={(e) => setBorrador(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={cerrar}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            foco.current = true;
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            cancelado.current = true;
            foco.current = true;
            e.currentTarget.blur();
          }
        }}
        rows={Math.min(8, Math.max(2, Math.ceil(borrador.length / 40)))}
        className="w-full rounded-md border border-texto bg-superficie px-2.5 py-1.5 text-[15px] shadow-campo focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-enlace"
      />
      <p className="mt-1 text-xs text-texto-3">
        {confirma !== null && borrador.trim() === confirma.trim()
          ? "Enter confirma el valor extraído · Esc lo deja como está"
          : "Enter guarda la corrección · Esc la descarta"}
      </p>
    </>
  );
}

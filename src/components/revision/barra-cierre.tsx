"use client";

import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import { SIN_DESPACHO, SIN_SESION, SOLO_SOCIO } from "@/lib/mensajes";
import { Estatus, type Revision } from "@/motor/tipos";
import { humanizar } from "../etiquetas";
import { IconoAlerta, IconoCheck, IconoDescarga, IconoGiro, IconoX } from "../iconos";
import type { Cierre, Trabajo } from "../revision-guardada";
import { useMedia } from "../usar-media";

const TEXTO: Partial<Record<Estatus, string>> = {
  procedente: "Procedente",
  procedente_con_observaciones: "Procedente con observaciones",
  no_procedente: "No procedente",
};

const CAMPO =
  "block w-full rounded-md border border-control bg-superficie px-3 text-base text-texto shadow-campo transition-colors duration-150 hover:border-texto-3 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-enlace sm:text-sm";

/** Etiqueta corta del segmento a ≥1024 px, donde la barra cabe en una sola fila. */
const CORTO: Partial<Record<Estatus, string>> = { procedente_con_observaciones: "Con observaciones" };

/** Motivo del bloqueo cuando la barra es de una fila. */
const BLOQUEO_CORTO: Record<string, string> = {
  [SIN_SESION]: "Inicia sesión",
  [SIN_DESPACHO]: "Elige un despacho",
  [SOLO_SOCIO]: "Solo el socio descarga",
};

export function BarraCierre({
  resultado,
  plantilla,
  trabajo,
  confirmados,
  onCierre,
  onDescargado,
  sinDatos = false,
}: {
  resultado: { modo?: string; slug?: string };
  plantilla: string;
  trabajo: Trabajo;
  /** Rutas de los valores sin cita verificada que el revisor confirmó. */
  confirmados: string[];
  onCierre: (cambio: Partial<Cierre>) => void;
  /** Recibe el trabajo que lleva el Word, que puede no ser ya el de la pantalla. */
  onDescargado: (trabajo: Trabajo) => void;
  sinDatos?: boolean;
}) {
  const { correcciones, estatus, observaciones, abogado } = trabajo;
  const [descargando, setDescargando] = useState(false);
  const [aviso, setMensaje] = useState<{ error: boolean; texto: string; trabajo?: Trabajo } | null>(null);
  // «Descargado» deja de ser cierto en cuanto el trabajo cambia.
  const mensaje = aviso?.trabajo && aviso.trabajo !== trabajo ? null : aviso;
  const area = useRef<HTMLTextAreaElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const cambios = [
    [Object.keys(correcciones).length, "corrección", "correcciones"] as const,
    [confirmados.length, "valor confirmado", "valores confirmados"] as const,
  ]
    .filter(([n]) => n > 0)
    .map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  // A ≥1024 px la barra es de una fila: las observaciones crecen solo al enfocarlas, con CSS.
  const fila = useMedia("(min-width: 64rem)");

  // En la barra apilada crece con el texto, hasta 3 líneas; en una fila manda el CSS.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = fila ? "" : "auto";
    if (!fila) el.style.height = `${Math.min(el.scrollHeight, 84)}px`;
  }, [observaciones, fila]);

  const demo = resultado.modo === "demo" ? resultado.slug : undefined;
  // Solo orienta la interfaz: quien decide es /api/dictamen.
  const { isLoaded, isSignedIn, orgId, has } = useAuth();
  const bloqueo = demo
    ? null
    : !isLoaded
      ? "Comprobando tu sesión…"
      : !isSignedIn
        ? SIN_SESION
        : !orgId
          ? SIN_DESPACHO
          : !has({ role: "org:admin" })
            ? SOLO_SOCIO
            : null;

  async function descargar() {
    if (!estatus || sinDatos || bloqueo) return;
    setDescargando(true);
    setMensaje(null);
    try {
      const revision: Revision = { estatus, observaciones, correcciones, confirmados, abogado: abogado.trim() || undefined };
      const res = await fetch(demo ? "/api/dictamen?demo=1" : "/api/dictamen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // En demo basta el nombre del expediente: el servidor recalcula el resultado.
        body: JSON.stringify(demo ? { plantilla, demo, revision } : { plantilla, resultado, revision }),
      }).catch(() => {
        throw new Error("No hay conexión con el servidor. Revisa tu red y vuelve a descargar.");
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(
          res.status === 401 || res.status === 403
            ? (json?.error ?? SIN_SESION)
            : `No se pudo generar el documento (código ${res.status}). Inicia una nueva consulta y vuelve a descargarlo.`,
        );
      }
      const nombre = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1];
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = nombre ?? "verbatim.docx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      onDescargado(trabajo);
      setMensaje({ error: false, trabajo, texto: nombre ? `Descargado: ${nombre}` : "Documento descargado" });
    } catch (e) {
      setMensaje({ error: true, texto: e instanceof Error ? e.message : "No se pudo generar el documento. Vuelve a intentarlo." });
    } finally {
      setDescargando(false);
    }
  }

  const ayuda = sinDatos
    ? "No hay datos extraídos para generar el documento."
    : bloqueo
      ? bloqueo
      : !estatus
      ? "Elige el estatus para habilitar la descarga."
        : cambios.length === 0
          ? "Sin correcciones al documento."
          : `Incluye ${cambios.join(" y ")}.`;
  const corta = sinDatos
    ? "Sin datos extraídos"
    : bloqueo
      ? (BLOQUEO_CORTO[bloqueo] ?? bloqueo)
      : !estatus
        ? "Elige el estatus"
        : cambios.length > 1
          ? `${Object.keys(correcciones).length + confirmados.length} cambios`
          : (cambios[0] ?? "Sin correcciones");
  const listo = !!mensaje && !mensaje.error;

  return (
    <>
      {/* A ≥1024 px la barra va fija y ocupa el ancho de la tabla y el panel: este espacio evita que tape el final. */}
      <div aria-hidden className="mt-auto hidden h-[4.75rem] lg:block" />
      <section aria-label="Decisión del documento" className="z-20 mt-auto bg-superficie pb-[env(safe-area-inset-bottom)] shadow-barra lg:fixed lg:bottom-0 lg:left-0 xl:left-[15.5rem] lg:right-0 lg:mt-0 lg:h-[4.75rem] lg:pb-0">
        <div className="grid gap-x-6 gap-y-4 px-4 py-4 sm:px-6 lg:h-full lg:grid-cols-[auto_minmax(0,1fr)_13rem_auto] lg:items-end lg:gap-x-4 lg:gap-y-0 lg:py-[0.625rem]">
          <div className="min-w-0">
            <span id="etq-estatus" className="block text-xs font-medium text-texto-2 lg:leading-4">
              Estatus del documento
            </span>
            <ToggleGroup
              aria-labelledby="etq-estatus"
              value={estatus ? [estatus] : []}
              onValueChange={(v) => {
                onCierre({ estatus: (v[0] as Estatus | undefined) ?? null });
                setMensaje(null);
              }}
              className="mt-1 flex flex-col gap-0.5 rounded-md bg-relleno p-0.5 shadow-campo sm:inline-flex sm:flex-row"
            >
              {Estatus.options.map((e) => (
                <Toggle
                  key={e}
                  value={e}
                  aria-label={TEXTO[e] ?? humanizar(e)}
                  title={TEXTO[e] ?? humanizar(e)}
                  className="presionable flex h-11 items-center justify-center whitespace-nowrap rounded-[5px] px-4 text-[13px] font-medium text-texto-2 outline-none not-data-[pressed]:hover:bg-elevada not-data-[pressed]:hover:text-texto not-data-[pressed]:hover:shadow-suave focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-enlace data-[pressed]:bg-acento data-[pressed]:text-sobre-acento data-[pressed]:shadow-boton sm:h-10 lg:h-[2.125rem] lg:px-3"
                >
                  {CORTO[e] ? (
                    <>
                      <span className="lg:hidden">{TEXTO[e]}</span>
                      <span className="hidden lg:inline">{CORTO[e]}</span>
                    </>
                  ) : (
                    (TEXTO[e] ?? humanizar(e))
                  )}
                </Toggle>
              ))}
            </ToggleGroup>
          </div>
          <div className="grid min-w-0 gap-x-4 gap-y-3 md:grid-cols-[minmax(0,1fr)_14rem] lg:contents">
            <label className="block min-w-0 whitespace-nowrap text-xs font-medium text-texto-2 lg:leading-4">
              Observaciones <span className="font-normal text-texto-3 lg:hidden 2xl:inline">(van en el documento)</span>
              <span className="relative mt-1 block lg:h-9">
                <textarea
                  ref={area}
                  value={observaciones}
                  onChange={(e) => onCierre({ observaciones: e.target.value })}
                  rows={1}
                  placeholder="Ej.: falta la INE"
                  className={`${CAMPO} h-11 min-h-11 resize-none overflow-y-auto py-[0.6rem] leading-5 font-normal lg:absolute lg:bottom-0 lg:h-9 lg:min-h-0 lg:py-[0.4rem] lg:transition-[height,box-shadow] lg:duration-150 lg:focus:z-10 lg:focus:h-28 lg:focus:shadow-tarjeta`}
                />
              </span>
            </label>
            <label className="block min-w-0 text-xs font-medium text-texto-2 lg:leading-4">
              Abogado responsable
              <input
                value={abogado}
                onChange={(e) => onCierre({ abogado: e.target.value })}
                autoComplete="name"
                maxLength={120}
                placeholder="Lic. María Ejemplo"
                className={`${CAMPO} mt-1 h-11 font-normal lg:h-9`}
              />
            </label>
          </div>
          <div className="flex flex-col gap-1.5 lg:gap-1">
            {/* A ≥1024 px el motivo va corto, a la altura de las otras etiquetas; el completo es el del párrafo. */}
            <span aria-hidden className={`hidden text-xs leading-4 tabular-nums lg:block ${listo ? "text-exito" : "text-texto-3"}`}>
              {listo ? "Descargado" : corta}
            </span>
            <button
              ref={boton}
              type="button"
              disabled={!estatus || sinDatos || !!bloqueo || descargando}
              onClick={descargar}
              title={ayuda}
              aria-describedby="ayuda-descarga"
              className="presionable order-first inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-acento px-5 text-sm font-medium text-sobre-acento shadow-boton hover:bg-acento-fuerte disabled:cursor-not-allowed disabled:bg-relleno disabled:text-texto-3 disabled:shadow-none sm:w-auto sm:self-start lg:order-none lg:h-9"
            >
              {descargando ? <IconoGiro /> : <IconoDescarga />}
              {descargando ? "Generando documento…" : "Descargar Word"}
            </button>
            <div
              className={`flex max-w-xs items-start gap-1 text-xs tabular-nums ${
                mensaje?.error
                  ? "text-error lg:absolute lg:bottom-full lg:right-6 lg:mb-2 lg:max-w-sm lg:rounded-md lg:bg-elevada lg:py-1 lg:pl-3 lg:pr-1 lg:shadow-elevada"
                  : `lg:sr-only ${mensaje ? "text-exito" : "text-texto-3"}`
              }`}
            >
              {mensaje && (mensaje.error ? <IconoAlerta className="size-4 shrink-0 lg:mt-1" /> : <IconoCheck className="size-4 shrink-0" />)}
              <p id="ayuda-descarga" aria-live="polite" className={mensaje?.error ? "lg:py-1" : ""}>
                {mensaje?.texto ?? ayuda}
              </p>
              {mensaje?.error && (
                <button
                  type="button"
                  aria-label="Cerrar el aviso"
                  onClick={() => {
                    setMensaje(null);
                    boton.current?.focus();
                  }}
                  className="hidden size-6 shrink-0 place-items-center rounded-sm text-texto-2 hover:bg-relleno hover:text-texto lg:grid"
                >
                  <IconoX className="size-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

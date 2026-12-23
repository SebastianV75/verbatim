"use client";

import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { useAuth } from "@clerk/nextjs";
import { useRef, useState } from "react";
import { SIN_DESPACHO, SIN_SESION, SOLO_SOCIO } from "@/lib/mensajes";
import { Estatus } from "@/motor/tipos";
import { humanizar } from "../etiquetas";
import { IconoAlerta, IconoCheck, IconoDescarga, IconoGiro } from "../iconos";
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

export function BarraCierre({
  resultado,
  plantilla,
  correcciones,
  sinDatos = false,
}: {
  resultado: { modo?: string; slug?: string };
  plantilla: string;
  correcciones: Record<string, string>;
  sinDatos?: boolean;
}) {
  const [estatus, setEstatus] = useState<Estatus | null>(null);
  const [observaciones, setObservaciones] = useState("");
  const [abogado, setAbogado] = useState("");
  const [descargando, setDescargando] = useState(false);
  const [mensaje, setMensaje] = useState<{ error: boolean; texto: string } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const n = Object.keys(correcciones).length;
  // A ≥1024 px la barra es de una fila: las observaciones crecen solo al enfocarlas, con CSS.
  const fila = useMedia("(min-width: 64rem)");

  // Crece con el texto hasta 3 líneas.
  function ajustar() {
    const el = area.current;
    if (!el || fila) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 84)}px`;
  }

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
      const revision = { estatus, observaciones, correcciones, abogado: abogado.trim() || undefined };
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
      setMensaje({ error: false, texto: nombre ? `Descargado: ${nombre}` : "Documento descargado" });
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
        : n === 0
          ? "Sin correcciones al documento."
          : n === 1
            ? "Incluye 1 corrección."
            : `Incluye ${n} correcciones.`;

  return (
    <>
      {/* A ≥1024 px la barra va fija y ocupa el ancho de la tabla y el panel: este espacio evita que tape el final. */}
      <div aria-hidden className="mt-auto hidden h-[4.75rem] lg:block" />
      <section aria-label="Decisión del documento" className="z-20 mt-auto bg-superficie pb-[env(safe-area-inset-bottom)] shadow-barra lg:fixed lg:bottom-0 lg:left-0 xl:left-[15.5rem] lg:right-0 lg:mt-0 lg:h-[4.75rem] lg:pb-0">
        <div className="grid gap-x-6 gap-y-4 px-4 py-4 sm:px-6 lg:h-full lg:grid-cols-[auto_minmax(0,1fr)_13rem_auto] lg:items-end lg:gap-x-4 lg:gap-y-0 lg:py-[0.625rem]">
          <div className="min-w-0 lg:order-1">
            <span id="etq-estatus" className="block text-xs font-medium text-texto-2 lg:leading-4">
              Estatus del documento
            </span>
            <ToggleGroup
              aria-labelledby="etq-estatus"
              value={estatus ? [estatus] : []}
              onValueChange={(v) => {
                setEstatus((v[0] as Estatus | undefined) ?? null);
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
          <div className="flex flex-col gap-1.5 lg:order-4 lg:gap-0">
            <span title={ayuda} className="block">
              <button
                type="button"
                disabled={!estatus || sinDatos || !!bloqueo || descargando}
                onClick={descargar}
                aria-describedby="ayuda-descarga"
                className="presionable inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-acento px-5 text-sm font-medium text-sobre-acento shadow-boton hover:bg-acento-fuerte disabled:cursor-not-allowed disabled:bg-relleno disabled:text-texto-3 disabled:shadow-none sm:w-auto lg:h-9"
              >
                {descargando ? <IconoGiro /> : <IconoDescarga />}
                {descargando ? "Generando documento…" : "Descargar Word"}
              </button>
            </span>
            <p
              id="ayuda-descarga"
              aria-live="polite"
              className={`flex max-w-xs items-start gap-1 text-xs tabular-nums ${
                mensaje
                  ? `${mensaje.error ? "text-error" : "text-exito"} lg:absolute lg:bottom-full lg:right-6 lg:mb-2 lg:max-w-sm lg:rounded-md lg:bg-elevada lg:px-3 lg:py-2 lg:shadow-elevada`
                  : "text-texto-3 lg:sr-only"
              }`}
            >
              {mensaje && (mensaje.error ? <IconoAlerta className="size-4 shrink-0" /> : <IconoCheck className="size-4 shrink-0" />)}
              {mensaje?.texto ?? ayuda}
            </p>
          </div>
          <div className="grid min-w-0 gap-x-4 gap-y-3 md:grid-cols-[minmax(0,1fr)_14rem] lg:contents">
            <label className="block min-w-0 whitespace-nowrap text-xs font-medium text-texto-2 lg:order-2 lg:leading-4">
              Observaciones <span className="font-normal text-texto-3 lg:hidden 2xl:inline">(van en el documento)</span>
              <span className="relative mt-1 block lg:h-9">
                <textarea
                  ref={area}
                  value={observaciones}
                  onChange={(e) => {
                    setObservaciones(e.target.value);
                    ajustar();
                  }}
                  rows={1}
                  placeholder="Ej.: actualizar la identificación del apoderado"
                  className={`${CAMPO} h-11 resize-none overflow-y-auto placeholder-shown:overflow-hidden placeholder-shown:whitespace-nowrap py-[0.6rem] leading-5 font-normal lg:absolute lg:bottom-0 lg:h-9 lg:py-[0.4rem] lg:transition-[height,box-shadow] lg:duration-150 lg:focus:z-10 lg:focus:h-28 lg:focus:shadow-tarjeta`}
                />
              </span>
            </label>
            <label className="block min-w-0 text-xs font-medium text-texto-2 lg:order-3 lg:leading-4">
              Abogado responsable
              <input
                value={abogado}
                onChange={(e) => setAbogado(e.target.value)}
                autoComplete="name"
                maxLength={120}
                placeholder="Lic. María Ejemplo"
                className={`${CAMPO} mt-1 h-11 font-normal lg:h-9`}
              />
            </label>
          </div>
        </div>
      </section>
    </>
  );
}

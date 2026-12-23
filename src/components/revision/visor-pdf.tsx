"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { paginaSinTexto, ubicarCita } from "@/motor/citas";
import { IconoAjustarPagina, IconoMas, IconoMenos, IconoMira } from "../iconos";
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";

type Documento = Awaited<ReturnType<typeof getDocumentProxy>>;
type Pagina = Awaited<ReturnType<Documento["getPage"]>>;
type Contenido = Awaited<ReturnType<Pagina["getTextContent"]>>;
type Item = Contenido["items"][number];
type ItemTexto = Extract<Item, { str: string }>;

export type Tono = "verificado" | "visual" | "no-coincide";

type Rect = { left: number; top: number; width: number; height: number };
type Info = {
  clave: string;
  pag: Pagina | null;
  /** Medidas de la página a escala 1 (puntos PDF). */
  w: number;
  h: number;
  /** Resaltados a escala 1. */
  marcas: Rect[];
  /** Alto de letra de la línea resaltada, a escala 1. */
  letra: number;
  sinTexto: boolean;
  noEncontrada: boolean;
  /** Aviso cuando la página no se puede mostrar. */
  fallo: string | null;
};
type Pendiente = { tipo: "cita" } | { tipo: "centro"; fx: number; fy: number };

/** Alto de letra, en píxeles de pantalla, con el que se lee cómodo la línea resaltada. */
const LETRA_LEGIBLE = 13;
const ESCALA_MAX = 4;
const PASO = 1.25;
const AREA_MAX_CANVAS = 16e6;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

// Un documento por URL: cambiar de fila no vuelve a descargar ni a parsear.
const documentos = new Map<string, Promise<Documento>>();

function cargarDocumento(url: string): Promise<Documento> {
  let p = documentos.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => getDocumentProxy(new Uint8Array(buf)));
    p.catch(() => documentos.delete(url));
    documentos.set(url, p);
  }
  return p;
}

const NO_ABRE = "No se pudo abrir el documento";
const sinPagina = (clave: string, fallo: string): Info => ({
  clave,
  pag: null,
  w: 0,
  h: 0,
  marcas: [],
  letra: 0,
  sinTexto: false,
  noEncontrada: false,
  fallo,
});

const esTexto = (i: Item): i is ItemTexto => "str" in i;
const esEspacio = (c: string) => /\s/.test(c);

/** Texto de la página, armado igual que en el servidor (`extractText` de unpdf). */
const textoDe = (items: ItemTexto[]) => items.map((it) => it.str + (it.hasEOL ? "\n" : "")).join("");

/** Localiza `cita` y devuelve cada carácter visible con su item y su posición dentro de él. */
function localizar(items: ItemTexto[], cita: string) {
  const tramo = ubicarCita(textoDe(items), cita);
  if (!tramo) return null;
  const origen: { item: number; pos: number }[] = [];
  let base = 0;
  items.forEach((it, item) => {
    const hasta = Math.min(it.str.length, tramo.fin - base);
    for (let pos = Math.max(0, tramo.ini - base); pos < hasta; pos++) {
      if (!esEspacio(it.str[pos])) origen.push({ item, pos });
    }
    base += it.str.length + (it.hasEOL ? 1 : 0);
  });
  return origen;
}

let ctxMedida: CanvasRenderingContext2D | null | undefined;
function medidor() {
  if (ctxMedida === undefined) ctxMedida = document.createElement("canvas").getContext("2d");
  return ctxMedida;
}
function familia(estilos: Contenido["styles"], fontName: string) {
  return estilos[fontName]?.fontFamily || "sans-serif";
}

function rectangulos(
  items: ItemTexto[],
  tramo: { item: number; pos: number }[],
  viewport: { transform: number[]; scale: number },
  util: { transform: (a: number[], b: number[]) => number[] },
  estilos: Contenido["styles"],
): Rect[] {
  const porItem = new Map<number, { min: number; max: number }>();
  for (const { item, pos } of tramo) {
    const r = porItem.get(item);
    if (r) {
      r.min = Math.min(r.min, pos);
      r.max = Math.max(r.max, pos);
    } else porItem.set(item, { min: pos, max: pos });
  }
  const rects: Rect[] = [];
  for (const [n, { min, max }] of porItem) {
    const it = items[n];
    const alto0 = it.height || Math.hypot(it.transform[2], it.transform[3]);
    const medir = medidor();
    if (medir) medir.font = `${Math.max(alto0, 1)}px ${familia(estilos, it.fontName)}`;
    const total = medir?.measureText(it.str).width || 0;
    // Proporción horizontal de un tramo: por anchura de texto medida; si no hay canvas, por nº de caracteres.
    const frac = (pos: number) =>
      medir && total ? medir.measureText(it.str.slice(0, pos)).width / total : pos / Math.max(it.str.length, 1);
    const f0 = frac(min);
    const f1 = frac(max + 1);
    const tx = util.transform(viewport.transform, it.transform);
    const ancho = it.width * viewport.scale;
    const alto = (it.height || Math.hypot(it.transform[2], it.transform[3])) * viewport.scale;
    rects.push({
      left: tx[4] + ancho * f0,
      top: tx[5] - alto,
      width: ancho * (f1 - f0),
      height: alto * 1.15,
    });
  }
  return rects;
}

export function VisorPagina({
  url,
  pagina,
  cita,
  tono = "verificado",
  controles = true,
  ajuste = "cita",
  ancla = 0.5,
}: {
  url: string;
  pagina: number;
  cita: string | null;
  tono?: Tono;
  /** Botones de zoom. Se ocultan en el uso decorativo de la portada. */
  controles?: boolean;
  /** "cita": escala a la que se lee la línea resaltada. "ancho": la página completa a lo ancho. */
  ajuste?: "cita" | "ancho";
  /** Fracción de la altura visible donde queda la línea resaltada al centrarla. */
  ancla?: number;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const desplazable = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const previa = useRef<Promise<unknown>>(Promise.resolve());
  const pendiente = useRef<Pendiente | null>({ tipo: "cita" });
  const [medida, setMedida] = useState({ w: 0, h: 0 });
  const [info, setInfo] = useState<Info | null>(null);
  const [zoom, setZoom] = useState<{ clave: string; escala: number } | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const clave = `${url}|${pagina}|${cita}`;
  const vig = info?.clave === clave ? info : null;
  const falloRender = fallo === clave;

  // Tamaño disponible: se mide la caja fija, no la que tiene scroll, para que
  // las barras de desplazamiento no cambien la escala y provoquen otro render.
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setMedida({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Carga la página y localiza la cita (a escala 1; los resaltados se escalan al dibujar).
  useEffect(() => {
    let vivo = true;
    pendiente.current = { tipo: "cita" };
    (async () => {
      try {
        const [doc, pdfjs] = await Promise.all([cargarDocumento(url), getResolvedPDFJS()]);
        if (!Number.isInteger(pagina) || pagina < 1 || pagina > doc.numPages) {
          const total = `${doc.numPages} ${doc.numPages === 1 ? "página" : "páginas"}`;
          if (vivo) setInfo(sinPagina(clave, `El documento tiene ${total}; la página ${pagina} no existe`));
          return;
        }
        const pag = await doc.getPage(pagina);
        const contenido = await pag.getTextContent();
        if (!vivo) return;
        const base = pag.getViewport({ scale: 1 });
        const items = contenido.items.filter(esTexto);
        const sinTexto = paginaSinTexto(textoDe(items));
        let marcas: Rect[] = [];
        let falta = false;
        if (cita && !sinTexto) {
          const tramo = localizar(items, cita);
          if (tramo) marcas = rectangulos(items, tramo, base, pdfjs.Util, contenido.styles);
          else falta = true;
        }
        const primera = marcas.reduce<Rect | null>((a, b) => (!a || b.top < a.top ? b : a), null);
        setInfo({
          clave,
          pag,
          w: base.width,
          h: base.height,
          marcas,
          letra: primera ? primera.height / 1.15 : 0,
          sinTexto,
          noEncontrada: falta,
          fallo: null,
        });
      } catch {
        if (vivo) setInfo(sinPagina(clave, NO_ABRE));
      }
    })();
    return () => {
      vivo = false;
    };
  }, [url, pagina, cita, clave]);

  // Escalas, en píxeles de pantalla por punto del PDF.
  const ajusteAncho = vig && vig.w && medida.w ? medida.w / vig.w : 0;
  const ajustePagina = vig && vig.w && medida.w && medida.h ? Math.min((medida.w - 16) / vig.w, (medida.h - 16) / vig.h) : 0;
  const automatica =
    ajuste === "cita" && vig?.marcas.length
      ? clamp(Math.max(LETRA_LEGIBLE / vig.letra, ajusteAncho * 1.25), ajusteAncho, 3)
      : ajusteAncho;
  const manual = zoom?.clave === clave ? zoom.escala : null;
  const escala = Math.round((manual ?? automatica) * 1000) / 1000;
  const escalaMin = Math.min(ajustePagina, escala) || escala;

  // Dibuja el canvas a la escala actual; cancela el dibujo en curso si algo cambia.
  useEffect(() => {
    const pag = vig?.pag;
    if (!vig || !pag || !escala) return;
    let vivo = true;
    let tarea: { cancel: () => void; promise: Promise<unknown> } | null = null;
    const t = setTimeout(async () => {
      try {
        await previa.current;
        const canvas = lienzo.current;
        if (!vivo || !canvas) return;
        const viewport = pag.getViewport({ scale: escala });
        let dpr = Math.min(window.devicePixelRatio || 1, 2);
        const area = viewport.width * viewport.height;
        if (area * dpr * dpr > AREA_MAX_CANVAS) dpr = Math.max(1, Math.sqrt(AREA_MAX_CANVAS / area));
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("canvas");
        tarea = pag.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        previa.current = tarea.promise.catch(() => {});
        await tarea.promise;
      } catch (e) {
        if (!vivo || (e as { name?: string })?.name === "RenderingCancelledException") return;
        setFallo(clave);
      }
    }, 60);
    return () => {
      vivo = false;
      clearTimeout(t);
      tarea?.cancel();
    };
  }, [vig, escala, clave]);

  // Coloca el desplazamiento: sobre la cita al abrir; en el mismo punto al acercar o alejar.
  useLayoutEffect(() => {
    const el = desplazable.current;
    const p = pendiente.current;
    if (!el || !p || !vig || vig.fallo || !escala || !medida.w) return;
    pendiente.current = null;
    if (p.tipo === "centro") {
      el.scrollLeft = p.fx * el.scrollWidth - el.clientWidth / 2;
      el.scrollTop = p.fy * el.scrollHeight - el.clientHeight / 2;
      return;
    }
    const m = vig.marcas.reduce<Rect | null>((a, b) => (!a || b.top < a.top ? b : a), null);
    if (!m) {
      el.scrollTo({ left: 0, top: 0 });
      return;
    }
    const x = m.left * escala;
    const ancho = m.width * escala;
    const izq = ancho > el.clientWidth - 32 ? x - 16 : x + ancho / 2 - el.clientWidth / 2;
    const arriba = (m.top + m.height / 2) * escala - el.clientHeight * ancla;
    el.scrollTo({ left: Math.max(0, izq), top: Math.max(0, arriba) });
  }, [vig, escala, medida.w, medida.h, tick, ancla]);

  function acercar(factor: number) {
    const el = desplazable.current;
    if (!el || !vig) return;
    const sig = clamp(escala * factor, escalaMin, ESCALA_MAX);
    if (Math.abs(sig - escala) < 0.001) return;
    pendiente.current = {
      tipo: "centro",
      fx: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
      fy: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
    };
    setZoom({ clave, escala: sig });
    setTick((n) => n + 1);
  }
  function ajustarPagina() {
    pendiente.current = { tipo: "centro", fx: 0.5, fy: 0.5 };
    setZoom({ clave, escala: ajustePagina });
    setTick((n) => n + 1);
  }
  function irACita() {
    pendiente.current = { tipo: "cita" };
    setZoom(null);
    setTick((n) => n + 1);
  }

  const estado: "cargando" | "listo" | "error" = !vig ? "cargando" : vig.fallo || falloRender ? "error" : "listo";
  const hayMarcas = !!vig?.marcas.length;
  const color =
    tono === "no-coincide"
      ? "rgba(255,120,120,.5)"
      : tono === "visual"
        ? "rgba(140,200,255,.55)"
        : undefined;
  const pct = ajusteAncho ? Math.round((escala / ajusteAncho) * 100) : 0;
  const BTN =
    "presionable grid size-11 shrink-0 place-items-center rounded-md text-texto-2 hover:bg-relleno hover:text-texto disabled:cursor-not-allowed disabled:opacity-40 lg:size-8";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {controles && (
        <div role="toolbar" aria-label="Zoom de la página" className="flex items-center gap-0.5 border-b border-borde px-1.5 py-1">
          <button type="button" aria-label="Alejar" title="Alejar" disabled={estado !== "listo" || escala <= escalaMin + 0.001} onClick={() => acercar(1 / PASO)} className={BTN}>
            <IconoMenos className="size-4" />
          </button>
          <span aria-hidden className="min-w-[4.5ch] text-center text-xs tabular-nums text-texto-3">
            {pct ? `${pct} %` : ""}
          </span>
          <button type="button" aria-label="Acercar" title="Acercar" disabled={estado !== "listo" || escala >= ESCALA_MAX - 0.001} onClick={() => acercar(PASO)} className={BTN}>
            <IconoMas className="size-4" />
          </button>
          <span className="flex-1" />
          <button type="button" aria-label="Ajustar a la página" title="Ajustar a la página" disabled={estado !== "listo"} onClick={ajustarPagina} className={BTN}>
            <IconoAjustarPagina className="size-4" />
          </button>
          <button type="button" aria-label="Ir a la cita" title="Ir a la cita" disabled={estado !== "listo" || !hayMarcas} onClick={irACita} className={BTN}>
            <IconoMira className="size-4" />
          </button>
        </div>
      )}
      <div role="status" className="px-3 py-2 text-[13px] text-texto-2 empty:hidden">
        {estado === "cargando" && "Cargando documento…"}
        {estado === "error" && (vig?.fallo ?? NO_ABRE)}
        {estado === "listo" && vig?.sinTexto && "Página escaneada: coteja la cita visualmente"}
        {estado === "listo" && !vig?.sinTexto && vig?.noEncontrada && "La cita no aparece en esta página"}
      </div>
      <div ref={caja} className="relative min-h-0 flex-1 overflow-hidden">
        <div
          ref={desplazable}
          role="region"
          aria-label="Página del documento"
          tabIndex={controles ? 0 : -1}
          className={`absolute inset-0 flex overscroll-contain ${controles ? "overflow-auto" : "overflow-hidden"}`}
        >
          <div
            className="relative m-auto shrink-0"
            hidden={estado !== "listo"}
            style={vig && escala ? { width: vig.w * escala, height: vig.h * escala } : undefined}
          >
            <canvas
              ref={lienzo}
              className="block"
              style={vig && escala ? { width: vig.w * escala, height: vig.h * escala } : undefined}
            />
            {vig?.marcas.map((r, i) => (
              <span
                key={i}
                data-marca
                className="pointer-events-none absolute"
                style={{
                  left: r.left * escala,
                  top: r.top * escala,
                  width: r.width * escala,
                  height: r.height * escala,
                  background: "var(--marca, rgba(255,225,74,.55))",
                  mixBlendMode: "multiply",
                  ...(color ? ({ "--marca": color } as React.CSSProperties) : null),
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

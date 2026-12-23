"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { guardarArchivos } from "@/components/archivos";
import { IconoAlerta, IconoCheck, IconoFlecha } from "@/components/iconos";
import { Progreso } from "@/components/inicio/progreso";
import { ZonaArchivos } from "@/components/inicio/zona-archivos";
import { LIMITE_ENVIO_BYTES, LIMITE_ENVIO_TEXTO } from "@/components/limite";
import { Marca } from "@/components/marca";
import { Muestra } from "@/components/inicio/muestra";
import { CLAVE_REVISION, hayTrabajoGuardado } from "@/components/revision-guardada";
import { SalirExpediente } from "@/components/revision/salir-expediente";
import { AvisoSesion, Sesion } from "@/components/sesion";
import type { Demo, Entrada } from "@/motor/tipos";

type InfoPlantilla = {
  id: string;
  nombre: string;
  descripcion: string;
  entradas: Entrada[];
  demos: Demo[];
};

const PREFERIDA = "dictamen-persona-moral";
const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const esRfc = (id: string) => id.toLowerCase() === "rfc";
const EJEMPLOS: Record<string, string> = {
  razonSocial: "Comercializadora Ejemplo, S.A. de C.V.",
  rfc: "ABC190315T12",
  nombre: "María Pérez Ejemplo",
  domicilioDeclarado: "Calle Ejemplo 100, Colonia Centro, C.P. 31000",
};

const AVISO = "flex items-start gap-2 rounded-md bg-error-suave p-3 text-sm text-error";
const TITULO = "text-xl font-semibold";
const INPUT_BASE =
  "mt-1.5 h-11 w-full rounded-md border bg-superficie px-3 text-base shadow-campo transition-colors duration-150 hover:border-texto-3 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-enlace sm:h-10 sm:text-sm";

export default function Inicio() {
  const router = useRouter();
  const [plantillas, setPlantillas] = useState<InfoPlantilla[] | null>(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [idElegido, setIdElegido] = useState(PREFERIDA);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [archivos, setArchivos] = useState<File[]>([]);
  const [proceso, setProceso] = useState<{ demo: boolean } | null>(null);
  const [error, setError] = useState<{ origen: "formulario" | "demo"; texto: string } | null>(null);
  const [intentado, setIntentado] = useState(false);
  // Envío en espera de que el revisor acepte perder el trabajo del expediente anterior.
  const [enEspera, setEnEspera] = useState<{ demo?: Demo } | null>(null);
  const envio = useRef<AbortController | null>(null);
  const refError = useRef<HTMLParagraphElement | null>(null);
  const refMesa = useRef<HTMLDivElement>(null);
  const refDemos = useRef<HTMLHeadingElement>(null);
  const esperaDemos = useRef(false);

  useEffect(() => {
    let vigente = true;
    fetch("/api/plantillas")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((lista: InfoPlantilla[]) => vigente && setPlantillas(lista))
      .catch(() => vigente && setErrorCarga(true));
    return () => {
      vigente = false;
    };
  }, [recarga]);

  // Al fallar el envío, el aviso queda fuera de pantalla en móvil: lo trae a la vista y le da el foco.
  useEffect(() => {
    if (!error) return;
    refError.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    refError.current?.focus({ preventScroll: true });
  }, [error]);

  // Sin enlace a #demos: agregaría una entrada al historial y el botón Atrás dejaría de volver aquí.
  function irADemos() {
    const demos = refDemos.current;
    esperaDemos.current = !demos;
    (demos ?? refMesa.current)?.scrollIntoView({ block: "start" });
    demos?.focus({ preventScroll: true });
  }
  // Si se pidieron mientras cargaban los formatos, se va a ellas en cuanto aparecen.
  useEffect(() => {
    if (plantillas && esperaDemos.current) irADemos();
  }, [plantillas]);

  // Next conserva esta página al navegar: sin esto, Atrás mostraría la pantalla de progreso.
  // El envío también se cancela: su resultado reemplazaría al expediente que se está revisando.
  useEffect(
    () => () => {
      setProceso(null);
      setEnEspera(null);
      envio.current?.abort();
    },
    [],
  );

  const plantilla = plantillas?.find((p) => p.id === idElegido) ?? plantillas?.[0];

  function errorDe(e: Entrada): string | null {
    const v = (valores[e.id] ?? "").trim();
    if (!v) return e.requerido ? `Completa el campo «${e.etiqueta}» para continuar.` : null;
    if (esRfc(e.id) && !RFC_RE.test(v)) return "Revisa el RFC: debe tener 12 o 13 caracteres, como ABC190315T12.";
    return null;
  }
  const errorArchivos = intentado && archivos.length === 0 ? "Agrega al menos un PDF del expediente." : null;

  async function enviar(demo?: Demo, aceptado = false) {
    if (!plantilla) return;
    setError(null);
    if (!demo) {
      setIntentado(true);
      const invalida = plantilla.entradas.find((e) => errorDe(e));
      if (invalida) {
        document.getElementById(`entrada-${invalida.id}`)?.focus();
        return;
      }
      if (archivos.length === 0) return;
      if (archivos.reduce((n, f) => n + f.size, 0) > LIMITE_ENVIO_BYTES) return;
    }
    if (!aceptado && hayTrabajoGuardado(sessionStorage)) {
      setEnEspera({ demo });
      return;
    }
    const control = new AbortController();
    envio.current = control;
    setProceso({ demo: !!demo });
    window.scrollTo({ top: 0 });
    try {
      const fd = new FormData();
      fd.set("plantilla", plantilla.id);
      if (demo) {
        fd.set("demo", demo.slug);
        for (const [k, v] of Object.entries(demo.entradas)) fd.set(k, v);
      } else {
        for (const e of plantilla.entradas) fd.set(e.id, (valores[e.id] ?? "").trim());
        for (const f of archivos) fd.append("files", f);
      }
      const res = await fetch(demo ? "/api/consulta?demo=1" : "/api/consulta", {
        method: "POST",
        body: fd,
        signal: control.signal,
      }).catch(() => {
        throw new Error("No hay conexión con el servidor. Revisa tu red y vuelve a intentarlo.");
      });
      if (res.status === 413) {
        throw new Error(`El expediente es demasiado grande para enviarse (límite de ${LIMITE_ENVIO_TEXTO} por envío).`);
      }
      // La respuesta puede no ser JSON (por ejemplo, un error de texto plano del hosting).
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        throw new Error(
          json?.error ?? `No se pudo procesar el expediente (código ${res.status}). Vuelve a intentarlo o abre un expediente de demostración.`,
        );
      }
      if (control.signal.aborted) return;
      guardarArchivos(demo ? [] : archivos);
      sessionStorage.setItem("resultado", JSON.stringify(json));
      sessionStorage.removeItem(CLAVE_REVISION);
      router.push("/consulta");
    } catch (e) {
      if (control.signal.aborted) return;
      setProceso(null);
      setError({
        origen: demo ? "demo" : "formulario",
        texto: e instanceof Error ? e.message : "No se pudo procesar el expediente. Vuelve a intentarlo.",
      });
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <SalirExpediente
        abierto={!!enEspera}
        onAbierto={(abierto) => !abierto && setEnEspera(null)}
        onSeguir={() => router.push("/consulta")}
        onSalir={() => enviar(enEspera?.demo, true)}
      />
      <header>
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <Marca grande />
          <div className="flex min-w-0 items-center gap-5">
            <p className="hidden text-sm text-texto-3 md:block">Revisión documental con fuente verificable</p>
            <Sesion />
          </div>
        </div>
      </header>
      <main className="flex flex-1 flex-col">
        {proceso && plantilla ? (
          <div className="mx-auto w-full max-w-[1200px] px-4 pb-24 sm:px-8">
            <Progreso demo={proceso.demo} titulo={plantilla.nombre} />
          </div>
        ) : (
          <>
            <section
              aria-labelledby="titulo-inicio"
              className="mx-auto grid w-full max-w-[1200px] items-center gap-8 px-4 pb-12 pt-6 sm:px-8 sm:pb-14 sm:pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:pb-16 lg:pt-10"
            >
              <div>
                <h1
                  id="titulo-inicio"
                  className="text-balance text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-3xl"
                >
                  Cada dato del formato, con su cita en el expediente.
                </h1>
                <p className="mt-6 max-w-[54ch] text-lg text-texto-2">
                  Verbatim llena el formato con los documentos del expediente y anota junto a cada dato el documento, la
                  página y la cita textual. El sistema comprueba que la cita exista en el PDF.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <button
                    type="button"
                    onClick={irADemos}
                    className="presionable inline-flex h-11 items-center justify-center gap-2 rounded-md bg-acento px-5 font-medium text-sobre-acento shadow-boton hover:bg-acento-fuerte"
                  >
                    Probar con un ejemplo
                    <IconoFlecha className="size-4 rotate-90" />
                  </button>
                  <p className="text-sm text-texto-3">Datos ficticios, sin cuenta.</p>
                </div>
              </div>
              <Muestra />
            </section>

            {/* Mesa de trabajo: un tono por debajo del encabezado; las tarjetas se levantan sobre ella. */}
            <div ref={refMesa} className="flex-1 bg-lienzo">
              <div className="mx-auto w-full max-w-[1200px] px-4 pb-24 pt-10 sm:px-8 lg:pt-14">
                {errorCarga ? (
                  <div role="alert" className="max-w-md">
                    <p className={AVISO}>
                      <IconoAlerta className="mt-0.5 size-4 shrink-0" />
                      No se pudieron cargar los formatos porque el servidor no respondió. Revisa tu conexión y vuelve a
                      intentarlo.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorCarga(false);
                        setRecarga((n) => n + 1);
                      }}
                      className="presionable mt-3 h-11 rounded-md bg-acento px-4 font-medium text-sobre-acento shadow-boton hover:bg-acento-fuerte"
                    >
                      Cargar de nuevo
                    </button>
                  </div>
                ) : !plantilla ? (
                  <div className="space-y-4" aria-busy="true" aria-label="Cargando formatos">
                    <div className="h-24 animate-pulse rounded-lg bg-relleno" />
                    <div className="h-72 animate-pulse rounded-lg bg-relleno" />
                  </div>
                ) : (
                  <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-16">
                    <form
                      noValidate
                      aria-labelledby="titulo-consulta"
                      onSubmit={(e) => {
                        e.preventDefault();
                        enviar();
                      }}
                      className="min-w-0"
                    >
                      <h2 id="titulo-consulta" className="sr-only">
                        Nueva consulta
                      </h2>
                      <fieldset>
                        <legend className={TITULO}>Formato</legend>
                        <div className="mt-4 grid gap-3">
                          {plantillas!.map((p) => {
                            const activa = p.id === plantilla.id;
                            return (
                              <label
                                key={p.id}
                                className={`relative flex cursor-pointer items-start gap-3 rounded-lg p-4 transition-[background-color,box-shadow] duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-enlace ${
                                  activa ? "bg-elevada shadow-tarjeta" : "bg-superficie/55 hover:bg-superficie hover:shadow-suave"
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="plantilla"
                                  value={p.id}
                                  checked={activa}
                                  onChange={() => {
                                    setIdElegido(p.id);
                                    setIntentado(false);
                                    setError(null);
                                  }}
                                  className="sr-only"
                                />
                                <span
                                  aria-hidden
                                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${
                                    activa ? "border-acento bg-acento text-sobre-acento" : "border-control"
                                  }`}
                                >
                                  {activa && <IconoCheck className="size-3" />}
                                </span>
                                <span className="min-w-0">
                                  <span className={`block text-base ${activa ? "font-semibold" : "font-medium text-texto-2"}`}>
                                    {p.nombre}
                                  </span>
                                  <span className="mt-0.5 block max-w-[64ch] text-sm text-texto-2">{p.descripcion}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      <fieldset className="mt-10">
                        <legend className={TITULO}>Datos de la consulta</legend>
                        <div className="mt-4 grid gap-5 sm:grid-cols-2">
                          {plantilla.entradas.map((e) => {
                            const rfc = esRfc(e.id);
                            const v = valores[e.id] ?? "";
                            const err = intentado || (rfc && v.length >= 12) ? errorDe(e) : null;
                            return (
                              <div key={e.id} className="min-w-0">
                                <label htmlFor={`entrada-${e.id}`} className="text-sm font-medium">
                                  {e.etiqueta}
                                  {!e.requerido && <span className="font-normal text-texto-3"> (opcional)</span>}
                                </label>
                                <input
                                  id={`entrada-${e.id}`}
                                  value={v}
                                  placeholder={EJEMPLOS[e.id]}
                                  required={e.requerido}
                                  aria-invalid={!!err}
                                  aria-describedby={err ? `error-${e.id}` : undefined}
                                  maxLength={rfc ? 13 : undefined}
                                  autoComplete="off"
                                  spellCheck={false}
                                  onChange={(ev) =>
                                    setValores((prev) => ({
                                      ...prev,
                                      [e.id]: rfc ? ev.target.value.toUpperCase().replace(/\s/g, "") : ev.target.value,
                                    }))
                                  }
                                  className={`${INPUT_BASE} ${rfc ? "font-mono" : ""} ${err ? "border-error" : "border-control"}`}
                                />
                                {err && (
                                  <p id={`error-${e.id}`} role="alert" className="mt-1.5 text-sm text-error">
                                    {err}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </fieldset>

                      <div className="mt-10">
                        <h2 className={TITULO}>Expediente</h2>
                        <ZonaArchivos archivos={archivos} onCambio={setArchivos} error={errorArchivos} />
                      </div>
                      {error?.origen === "formulario" && (
                        <p ref={refError} tabIndex={-1} role="alert" className={`mt-5 outline-none ${AVISO}`}>
                          <IconoAlerta className="mt-0.5 size-4 shrink-0" />
                          {error.texto}
                        </p>
                      )}
                      <div className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-3">
                        <button
                          type="submit"
                          className="presionable inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-acento px-5 font-medium text-sobre-acento shadow-boton hover:bg-acento-fuerte sm:w-auto"
                        >
                          Procesar expediente
                          <IconoFlecha className="size-4" />
                        </button>
                        <p className="text-sm text-texto-3">Tarda de 30 a 90 segundos según el número de páginas.</p>
                      </div>
                      <AvisoSesion />
                    </form>

                    {plantilla.demos.length > 0 && (
                      <section aria-labelledby="titulo-demos" className="min-w-0 lg:sticky lg:top-6">
                        <h2 id="titulo-demos" ref={refDemos} tabIndex={-1} className={`scroll-mt-6 outline-none ${TITULO}`}>
                          Expedientes de demostración
                        </h2>
                        <p className="mt-2 text-sm text-texto-2">
                          Datos ficticios que se abren al instante, con la revisión completa.
                        </p>
                        {error?.origen === "demo" && (
                          <p ref={refError} tabIndex={-1} role="alert" className={`mt-4 outline-none ${AVISO}`}>
                            <IconoAlerta className="mt-0.5 size-4 shrink-0" />
                            {error.texto}
                          </p>
                        )}
                        <ul className="mt-5 grid gap-3">
                          {plantilla.demos.map((d) => (
                            <li key={d.slug}>
                              <button
                                type="button"
                                onClick={() => enviar(d)}
                                className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-4 rounded-lg bg-superficie p-4 text-left shadow-suave transition-[transform,box-shadow,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:bg-elevada hover:shadow-tarjeta active:translate-y-0 active:shadow-suave focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-enlace"
                              >
                                <span className="min-w-0">
                                  <span className="block text-base font-semibold">{d.nombre}</span>
                                  {Object.entries(d.entradas).map(([k, v]) => (
                                    <span
                                      key={k}
                                      className={`block break-words ${esRfc(k) ? "folio mt-1 text-texto-3" : "mt-0.5 text-sm text-texto-2"}`}
                                    >
                                      {v}
                                    </span>
                                  ))}
                                </span>
                                <span className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-medium text-texto">
                                  Abrir
                                  <IconoFlecha className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

"use client";

import { Dialog } from "@base-ui/react/dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { alternarAceptado, corregir, estaConfirmado, type Cambios } from "@/components/cambios";
import { etiquetasDe, humanizar } from "@/components/etiquetas";
import { construirSecciones, contar } from "@/components/extraccion";
import { fmtFecha } from "@/components/formato";
import { IconoX } from "@/components/iconos";
import { Marca } from "@/components/marca";
import {
  guardarRevision,
  huella,
  leerRevision,
  sinDescargar,
  type Cierre,
  type Trabajo,
} from "@/components/revision-guardada";
import { useMedia } from "@/components/usar-media";
import { BarraCierre } from "@/components/revision/barra-cierre";
import { BarraSuperior } from "@/components/revision/barra-superior";
import { Medidor } from "@/components/revision/medidor";
import { aplanar, irAFila, type FilaDato, type Seleccion } from "@/components/revision/modelo";
import { ListaAlertas } from "@/components/revision/panel-alertas";
import { PanelDocumento } from "@/components/revision/panel-documento";
import { PanelFuentes } from "@/components/revision/panel-fuentes";
import { PanelLateral, type PestanaPanel } from "@/components/revision/panel-lateral";
import { Riel } from "@/components/revision/riel";
import { SalirExpediente } from "@/components/revision/salir-expediente";
import { Sesion } from "@/components/sesion";
import { TablaSeccion } from "@/components/revision/tabla-seccion";
import type { DatoVerificado, Entrada, ResultadoConsulta } from "@/motor/tipos";

type Info = { id: string; nombre: string; entradas: Entrada[] };

export default function Consulta() {
  const [resultado, setResultado] = useState<ResultadoConsulta | null>(null);
  const [listo, setListo] = useState(false);

  // Next conserva esta página al salir y repite el efecto al volver: aquí se nota si el expediente es otro.
  useEffect(() => {
    let leido: ResultadoConsulta | null = null;
    try {
      const raw = sessionStorage.getItem("resultado");
      if (raw) leido = JSON.parse(raw);
    } catch {}
    // sessionStorage solo existe en el cliente: se lee después del montaje.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResultado((antes) => (antes && antes.generadoEn === leido?.generadoEn ? antes : leido));
    setListo(true);
  }, []);

  if (!resultado) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-8">
        <div className="pb-5">
          <Marca grande />
        </div>
        {listo ? (
          <>
            <h1 className="mt-10 text-2xl font-semibold">No hay un expediente abierto</h1>
            <p className="mt-3 text-texto-2">
              La revisión aparece aquí después de procesar un expediente o abrir uno de demostración.
            </p>
            <Link
              href="/"
              className="presionable mt-6 inline-flex h-11 items-center rounded-md bg-acento px-5 font-medium text-sobre-acento shadow-boton hover:bg-acento-fuerte"
            >
              Abrir un expediente
            </Link>
          </>
        ) : (
          <div aria-busy="true" aria-label="Cargando la consulta" className="mt-6 space-y-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-relleno" />
            ))}
          </div>
        )}
      </main>
    );
  }

  // La clave evita que la revisión de un expediente se quede en el siguiente.
  return <Revision key={resultado.generadoEn} resultado={resultado} />;
}

function Revision({ resultado }: { resultado: ResultadoConsulta }) {
  const [guardada] = useState(() => leerRevision(sessionStorage, resultado.generadoEn));
  const [info, setInfo] = useState<Info | null>(null);
  const [cambios, setCambios] = useState<Cambios>(() => ({
    correcciones: guardada.trabajo.correcciones,
    aceptados: new Set(guardada.trabajo.aceptados),
  }));
  const { correcciones, aceptados } = cambios;
  const [cierre, setCierre] = useState<Cierre>(guardada.trabajo);
  const trabajo = useMemo<Trabajo>(
    () => ({
      correcciones,
      aceptados: [...aceptados],
      estatus: cierre.estatus,
      observaciones: cierre.observaciones,
      abogado: cierre.abogado,
    }),
    [correcciones, aceptados, cierre],
  );
  // Huella del trabajo que ya está en un Word descargado, o que el revisor aceptó perder al salir.
  const [descargado, setDescargado] = useState(guardada.descargado);
  const router = useRouter();
  const [saliendo, setSaliendo] = useState(false);
  // undefined = automática (primer dato verificado); null = ninguna.
  const [seleccion, setSeleccion] = useState<Seleccion | null | undefined>(undefined);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [pestana, setPestana] = useState<PestanaPanel>("documento");
  const [hoja, setHoja] = useState(false);
  const [activa, setActiva] = useState<string | null>(null);
  const lg = useMedia("(min-width: 64rem)");

  useEffect(() => {
    fetch("/api/plantillas")
      .then((r) => r.json())
      .then((l: Info[]) => setInfo(l.find((p) => p.id === resultado.plantilla) ?? null))
      .catch(() => {});
  }, [resultado.plantilla]);

  useEffect(() => {
    guardarRevision(sessionStorage, resultado.generadoEn, trabajo, descargado);
  }, [resultado, trabajo, descargado]);

  const textos = useMemo(() => etiquetasDe(resultado.plantilla), [resultado]);
  const secciones = useMemo(
    () => construirSecciones(resultado.extraccion, textos),
    [resultado, textos],
  );
  const conteo = useMemo(() => contar(secciones), [secciones]);
  const datos = useMemo(() => aplanar(secciones), [secciones]);
  const confirmados = useMemo(
    () => datos.filter((d) => estaConfirmado(cambios, d.fila.id, d.fila.dato)).map((d) => d.fila.id),
    [datos, cambios],
  );
  const porId = useMemo(() => new Map(datos.map((d) => [d.fila.id, d])), [datos]);
  const nombres = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of datos) m.set(d.fila.id, d.fila.contexto === d.fila.etiqueta ? d.fila.etiqueta : `${d.fila.contexto}: ${d.fila.etiqueta}`);
    return m;
  }, [datos]);
  const nav = useMemo(
    () => secciones.map((s) => ({ id: s.id, titulo: s.titulo, n: s.filas.filter((f) => f.tipo === "dato").length })),
    [secciones],
  );

  // Sección activa al desplazarse.
  const visibles = useRef(new Set<string>());
  useEffect(() => {
    if (nav.length === 0) return;
    const vistas = visibles.current;
    vistas.clear();
    const io = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          const id = e.target.id.replace(/^seccion-/, "");
          if (e.isIntersecting) vistas.add(id);
          else vistas.delete(id);
        }
        const primera = nav.find((s) => vistas.has(s.id));
        if (primera) setActiva(primera.id);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    for (const s of nav) {
      const el = document.getElementById(`seccion-${s.id}`);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [nav]);

  const { slug } = resultado;
  const documentos = resultado.documentos;
  const alertas = resultado.alertas ?? [];
  const hayAltas = alertas.some((a) => a.nivel === "alta");
  const entradas = Object.entries(resultado.entradas ?? {}).filter(([, v]) => v);
  const [principal, ...resto] = entradas;
  const nombrePlantilla = info?.nombre ?? humanizar(resultado.plantilla);

  const inicial = datos.find((d) => d.estado === "verificado" && d.fila.dato.documento && d.fila.dato.pagina);
  const sel: Seleccion | null =
    seleccion !== undefined
      ? seleccion
      : inicial
        ? {
            fila: inicial.fila.id,
            documento: inicial.fila.dato.documento!,
            pagina: inicial.fila.dato.pagina!,
            cita: inicial.fila.dato.cita,
          }
        : null;
  const datoSel = sel?.fila ? (porId.get(sel.fila) ?? null) : null;

  const guardarValor = (ruta: string, dato: DatoVerificado, valor: string, enter: boolean) =>
    setCambios((c) => corregir(c, ruta, dato, valor, enter));
  const aceptar = (ruta: string) => setCambios((c) => alternarAceptado(c, ruta));

  function salir(e: { preventDefault: () => void }) {
    if (!sinDescargar(trabajo, descargado)) return;
    e.preventDefault();
    setSaliendo(true);
  }

  function abrir(s: Seleccion) {
    setSeleccion(s);
    setPestana("documento");
    if (!lg) setHoja(true);
  }
  const abrirFila = (f: FilaDato) =>
    f.dato.documento &&
    abrir({ fila: f.id, documento: f.dato.documento, pagina: f.dato.pagina ?? 1, cita: f.dato.cita });
  const abrirDocumento = (documento: string, pagina = 1) => abrir({ fila: null, documento, pagina, cita: null });

  function corregirDesdePanel(id: string) {
    setHoja(false);
    setEditandoId(id);
    irAFila(id);
  }

  const panelDocumento = (
    <PanelDocumento
      seleccion={sel}
      dato={datoSel}
      slug={slug}
      documentos={documentos}
      correccion={sel?.fila ? correcciones[sel.fila] : undefined}
      aceptado={!!sel?.fila && aceptados.has(sel.fila)}
      onAceptar={aceptar}
      onCorregir={corregirDesdePanel}
    />
  );
  const bloqueAlertas = (
    <div className="space-y-8">
      <ListaAlertas
        alertas={alertas}
        slug={slug}
        documentos={documentos}
        nombres={nombres}
        revisado={confirmados.length > 0 || Object.keys(correcciones).length > 0}
        onAbrir={abrirDocumento}
      />
      <PanelFuentes fuentes={resultado.fuentes} t={textos} nivel={lg ? 3 : 2} />
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1fr)_25rem] xl:grid-cols-[15.5rem_minmax(0,1fr)_26rem] 2xl:grid-cols-[15.5rem_minmax(0,1fr)_30rem]">
      <a
        href="#revision"
        className="sr-only z-40 rounded-md bg-acento px-4 py-2 font-medium text-sobre-acento focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Ir a la revisión de datos
      </a>

      <Riel
        plantilla={nombrePlantilla}
        secciones={nav}
        activa={activa ?? nav[0]?.id ?? null}
        nAlertas={alertas.length}
        documentos={documentos}
        slug={slug}
        demo={resultado.modo === "demo"}
        docActivo={sel && !sel.fila ? sel.documento : null}
        onAbrirDoc={(d) => abrirDocumento(d)}
        onAlertas={() => setPestana("alertas")}
        onSalir={salir}
      />

      <div className="flex min-h-dvh min-w-0 flex-col bg-lienzo">
        <BarraSuperior secciones={nav} activa={activa ?? nav[0]?.id ?? null} onSalir={salir} />
        <main id="revision" tabIndex={-1} className="@container min-w-0 flex-1 px-4 pb-16 pt-8 focus:outline-none sm:px-6">
          <header>
            <div className="-mt-2 flex items-center justify-between gap-4">
              <p className="min-w-0 text-[13px] text-texto-3">{nombrePlantilla}</p>
              <Sesion />
            </div>
            <h1 className="mt-1 break-words text-[28px] font-semibold leading-[1.15] tracking-[-0.025em]">
              {principal?.[1] ?? "Revisión del expediente"}
            </h1>
            <p className="mt-2 text-[13px] text-texto-3">
              {resto.map(([k, v]) => (
                <span key={k}>
                  {info?.entradas.find((e) => e.id === k)?.etiqueta ?? textos.campo(k)}{" "}
                  <b className={`font-medium text-texto-2 ${k.toLowerCase() === "rfc" ? "folio text-[13px]" : ""}`}>{v}</b>
                  {" · "}
                </span>
              ))}
              Generado {fmtFecha(resultado.generadoEn)} ·{" "}
              {resultado.modo === "demo" ? "Expediente de demostración" : "Expediente cargado"}
            </p>
            <Medidor datos={datos} aceptados={aceptados} conteo={conteo} />
          </header>

          <div className="mt-10 space-y-12">
            {secciones.length === 0 ? (
              <p className="rounded-lg bg-superficie p-6 text-sm text-texto-2 shadow-suave">
                No se extrajeron datos de este expediente. Revisa los documentos y vuelve a procesarlo.
              </p>
            ) : (
              secciones.map((s, i) => (
                <TablaSeccion
                  key={s.id}
                  seccion={s}
                  numero={i + 1}
                  slug={slug}
                  documentos={documentos}
                  correcciones={correcciones}
                  aceptados={aceptados}
                  seleccionFila={sel?.fila ?? null}
                  editandoId={editandoId}
                  onCorregir={guardarValor}
                  onAceptar={aceptar}
                  onEditar={setEditandoId}
                  onAbrir={abrirFila}
                />
              ))
            )}
            {!lg && (
              <section aria-labelledby="titulo-alertas" className="scroll-mt-20">
                <h2 id="titulo-alertas" className="pb-3 text-base font-semibold tracking-[-0.01em]">
                  Alertas <span className="font-normal tabular-nums text-texto-3">({alertas.length})</span>
                </h2>
                {bloqueAlertas}
              </section>
            )}
          </div>
        </main>
        <BarraCierre
          resultado={resultado}
          plantilla={resultado.plantilla}
          trabajo={trabajo}
          confirmados={confirmados}
          onCierre={(c) => setCierre((antes) => ({ ...antes, ...c }))}
          onDescargado={(t) => setDescargado(huella(t))}
          sinDatos={datos.length === 0}
        />
      </div>

      {lg && (
        <aside
          aria-label="Documento y alertas"
          className="sticky top-0 h-[calc(100dvh-4.75rem)] min-w-0 self-start bg-hundido"
        >
          <PanelLateral
            pestana={pestana}
            onPestana={setPestana}
            nAlertas={alertas.length}
            hayAltas={hayAltas}
            documento={panelDocumento}
            alertas={bloqueAlertas}
          />
        </aside>
      )}

      <SalirExpediente
        abierto={saliendo}
        onAbierto={setSaliendo}
        onSalir={() => {
          setDescargado(huella(trabajo));
          router.push("/");
        }}
      />

      <Dialog.Root open={hoja && !lg} onOpenChange={setHoja}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/40" />
          <Dialog.Popup className="fixed inset-0 z-50 flex flex-col bg-hundido text-texto outline-none">
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <Dialog.Title className="text-base font-semibold">Documento</Dialog.Title>
              <Dialog.Close
                aria-label="Cerrar el documento"
                className="presionable grid size-11 place-items-center rounded-md bg-elevada text-texto-2 shadow-suave hover:text-texto hover:shadow-tarjeta"
              >
                <IconoX className="size-4" />
              </Dialog.Close>
            </div>
            <div className="min-h-0 flex-1 pb-[env(safe-area-inset-bottom)]">{panelDocumento}</div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

import {
  Constructor,
  NO_ENCONTRADO,
  Paragraph,
  Table,
  AlignmentType,
  campo,
  cap,
  empaquetarDocx,
  h1,
  lineas,
  notaDeAlertas,
  parrafo,
  t,
  tabla,
} from "@/motor/docx";
import { diaDe } from "@/lib/cuota";
import type { DatoVerificado, Estatus, Revision, ResultadoConsulta, Sello } from "@/motor/tipos";
import type { ExtraccionVerificada, FuentesExternas } from "./esquema";

const ESTATUS: Record<Estatus, string> = {
  procedente: "PROCEDENTE",
  procedente_con_observaciones: "PROCEDENTE CON OBSERVACIONES",
  no_procedente: "NO PROCEDENTE",
};

/** Genera el Dictamen Legal de Persona Moral en Word (editable). */
export async function generarDocx(
  resultado: ResultadoConsulta<ExtraccionVerificada, FuentesExternas>,
  revision: Revision,
  sello?: Sello,
): Promise<Buffer> {
  const e = resultado.extraccion;
  // La fecha del dictamen es la de su consulta; las fuentes externas llevan la suya (sección 7).
  const fecha = diaDe(new Date(resultado.generadoEn));
  const c = new Constructor(revision.correcciones ?? {}, fecha);
  const razonSocial = c.vigente("datosGenerales.denominacion", resultado.entradas.razonSocial ?? "");
  const rfc = c.vigente("datosGenerales.rfc", resultado.entradas.rfc ?? "");
  const g = e.datosGenerales;
  const abogado = revision.abogado?.trim() ?? "";
  const hijos: (Paragraph | Table)[] = [];

  hijos.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [t("Dictamen Legal de Persona Moral", { bold: true, size: 40, color: "1F3A5F" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [t(`${razonSocial} — RFC ${rfc || "no disponible"}`, { size: 22, color: "555555" })],
    }),
  );

  // Sin RFC en el expediente ni corrección, queda el que capturó el usuario, y se dice.
  const soloCapturado = rfc && g.rfc.valor === null && !revision.correcciones["datosGenerales.rfc"]?.trim();

  // 1
  hijos.push(h1("1. Datos generales"));
  hijos.push(
    campo("Denominación", c.dato("datosGenerales.denominacion", g.denominacion)),
    campo(
      "RFC",
      soloCapturado
        ? [t(rfc), c.nota("RFC capturado al iniciar la consulta. No se encontró en el expediente.")]
        : c.dato("datosGenerales.rfc", g.rfc),
    ),
    campo("Folio mercantil", c.dato("datosGenerales.folioMercantil", g.folioMercantil)),
    campo("Domicilio social", c.dato("datosGenerales.domicilioSocial", g.domicilioSocial)),
    campo("Duración", c.dato("datosGenerales.duracion", g.duracion)),
  );

  // 2
  hijos.push(h1("2. Constitución y objeto social"));
  hijos.push(
    campo("Fecha de constitución", c.dato("datosGenerales.fechaConstitucion", g.fechaConstitucion)),
    campo("Escritura número", c.dato("datosGenerales.numeroEscritura", g.numeroEscritura)),
    campo("Notario", c.dato("datosGenerales.notario", g.notario)),
    campo("Ciudad de la notaría", c.dato("datosGenerales.ciudadNotaria", g.ciudadNotaria)),
    campo("Objeto social", c.dato("objetoSocial", e.objetoSocial)),
  );

  // 3
  hijos.push(h1("3. Capital social y accionistas"));
  hijos.push(campo("Capital social", c.dato("capitalSocial.capitalTotal", e.capitalSocial.capitalTotal)));
  if (e.capitalSocial.accionistas.length) {
    hijos.push(
      tabla(
        ["Accionista", "Acciones", "Porcentaje"],
        e.capitalSocial.accionistas.map((a, i) => [
          c.dato(`capitalSocial.accionistas[${i}].nombre`, a.nombre),
          c.dato(`capitalSocial.accionistas[${i}].acciones`, a.acciones),
          c.dato(`capitalSocial.accionistas[${i}].porcentaje`, a.porcentaje),
        ]),
      ),
    );
  } else hijos.push(parrafo([t(NO_ENCONTRADO, { italics: true })]));

  // 4
  hijos.push(h1("4. Administración"));
  hijos.push(campo("Órgano de administración", c.dato("administracion.tipo", e.administracion.tipo)));
  if (e.administracion.integrantes.length) {
    hijos.push(
      tabla(
        ["Nombre", "Cargo"],
        e.administracion.integrantes.map((a, i) => [
          c.dato(`administracion.integrantes[${i}].nombre`, a.nombre),
          c.dato(`administracion.integrantes[${i}].cargo`, a.cargo),
        ]),
      ),
    );
  }

  // 5
  hijos.push(h1("5. Apoderados y facultades"));
  if (e.apoderados.length) {
    // Un "no" por ausencia no trae cita: se escribe tal cual, no como dato faltante.
    const sino = (ruta: string, d: DatoVerificado) =>
      c.dato(ruta, { ...d, valor: d.valor && cap(d.valor) }, { valorSinCita: true });
    hijos.push(
      tabla(
        ["Apoderado", "Escritura / fecha", "Pleitos y cobranzas", "Administración", "Dominio", "Títulos de crédito", "Revocado"],
        e.apoderados.map((a, i) => {
          const p = `apoderados[${i}]`;
          return [
            c.dato(`${p}.nombre`, a.nombre),
            [...c.dato(`${p}.escritura`, a.escritura), t(" / "), ...c.dato(`${p}.fecha`, a.fecha)],
            sino(`${p}.facultades.pleitosCobranzas`, a.facultades.pleitosCobranzas),
            sino(`${p}.facultades.actosAdministracion`, a.facultades.actosAdministracion),
            sino(`${p}.facultades.actosDominio`, a.facultades.actosDominio),
            sino(`${p}.facultades.titulosCredito`, a.facultades.titulosCredito),
            sino(`${p}.revocado`, a.revocado),
          ];
        }),
      ),
    );
  } else hijos.push(parrafo([t(NO_ENCONTRADO, { italics: true })]));

  // 6
  hijos.push(h1("6. Reformas"));
  if (e.reformas.length) {
    for (const [i, r] of e.reformas.entries()) {
      hijos.push(
        parrafo([
          t(`Escritura `, { bold: true }),
          ...c.dato(`reformas[${i}].escritura`, r.escritura),
          t(" de fecha ", { bold: true }),
          ...c.dato(`reformas[${i}].fecha`, r.fecha),
          t(": ", { bold: true }),
          ...c.dato(`reformas[${i}].descripcion`, r.descripcion),
        ]),
      );
    }
  } else hijos.push(parrafo([t("No se identificaron reformas en el expediente.")]));

  // 7
  hijos.push(h1("7. Consultas externas"));
  const f = resultado.fuentes;
  if (!f) {
    hijos.push(parrafo([t("No se obtuvieron consultas externas para este RFC.", { italics: true })]));
  } else {
    const fc = `fecha de consulta ${f.fechaConsulta}`;
    hijos.push(
      campo("SIGER (simulado)", [
        t(
          `${f.siger.denominacion}; folio ${f.siger.folioMercantil}; inscrita el ${f.siger.fechaInscripcion}; actos: ${f.siger.actosInscritos.join("; ") || "ninguno"} — ${fc}`,
        ),
      ]),
      campo("Listas SAT 69-B / OFAC / PEP (simulado)", [
        t(
          f.listas.length
            ? f.listas
                .map((l) => `${l.lista}: posible coincidencia entre "${l.nombreBuscado}" y "${l.nombreEncontrado}" (similitud ${Math.round(l.similitud * 100)}%), pendiente de decisión del abogado`)
                .join("; ")
            : "Sin coincidencias",
        ),
        t(` — ${fc}`),
      ]),
      campo("Juicios (simulado)", [
        t(
          f.juicios.length
            ? f.juicios.map((j) => `${j.tipo}, exp. ${j.expediente}, ${j.juzgado}, ${j.estado}`).join("; ")
            : "Sin juicios registrados",
        ),
        t(` — ${fc}`),
      ]),
      campo("Identificaciones INE (simulado)", [
        t(
          f.ine.length
            ? f.ine.map((i) => `${i.nombre}: ${i.vigente ? "vigente" : "NO vigente"} hasta ${i.vigenciaHasta}`).join("; ")
            : "Sin consultas",
        ),
        t(` — ${fc}`),
      ]),
      campo("Domicilio en mapas (simulado)", [
        t(
          `${f.maps.domicilio} — tipo de lugar: ${f.maps.tipoLugar}; ${f.maps.coincideConGiro ? "coincide" : "no coincide"} con el giro — ${fc}`,
        ),
      ]),
    );
  }

  // 8
  hijos.push(h1("8. Alertas y observaciones"));
  if (resultado.alertas.length) {
    hijos.push(
      tabla(
        ["Nivel", "Tipo", "Descripción", "Fuente"],
        resultado.alertas.map((a) => [
          [t(cap(a.nivel), { bold: a.nivel === "alta", size: 18 })],
          [t(cap(a.tipo), { size: 18 })],
          [t(a.mensaje, { size: 18 })],
          [t(a.fuente ?? "—", { size: 16 })],
        ]),
      ),
    );
  } else hijos.push(parrafo([t("No se generaron alertas.")]));
  hijos.push(...notaDeAlertas(revision.correcciones, resultado.fuentes !== null));

  // 9
  hijos.push(h1("9. Conclusión"));
  hijos.push(
    parrafo([t("Estatus del dictamen: ", { bold: true }), t(ESTATUS[revision.estatus], { bold: true, color: "1F3A5F" })]),
    parrafo([t("Observaciones del abogado: ", { bold: true })]),
    parrafo(lineas(revision.observaciones.trim() || "Sin observaciones adicionales.")),
    new Paragraph({ spacing: { before: 600 }, children: [t("______________________________________")] }),
    parrafo([t(abogado ? `Revisó: ${abogado}` : "Revisó: ______________________________")]),
    parrafo([t("Cédula profesional: ______________________________")]),
    parrafo([t(`Fecha: ${fecha}`)]),
    new Paragraph({
      spacing: { before: 240 },
      children: [t("Documento generado como borrador; requiere revisión y firma del abogado responsable.", { italics: true, size: 16, color: "777777" })],
    }),
  );

  return empaquetarDocx({
    titulo: `Dictamen Legal de Persona Moral — ${razonSocial}`,
    encabezado: "Verbatim — borrador para revisión del abogado",
    hijos,
    footnotes: c.footnotes,
    sello,
  });
}

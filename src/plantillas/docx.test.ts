import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { procesar } from "@/motor/proceso";
import { Revision, type ResultadoConsulta } from "@/motor/tipos";
import { obtenerPlantilla } from "@/plantillas";

/** Genera el Word de un expediente demo y devuelve su texto por párrafo, con las notas al pie. */
async function word(
  idPlantilla: string,
  slug: string,
  revision: Partial<Revision>,
  ajustar: (r: ResultadoConsulta) => void = () => {},
) {
  const plantilla = obtenerPlantilla(idPlantilla)!;
  const demo = plantilla.demos.find((d) => d.slug === slug)!;
  const resultado = await procesar({ plantilla, entradas: demo.entradas, archivos: [], demo: slug });
  ajustar(resultado);
  const zip = await JSZip.loadAsync(
    await plantilla.generarDocx(resultado, Revision.parse({ estatus: "procedente", ...revision })),
  );
  const xml = (n: string) => zip.file(n)!.async("string");
  const texto = (s: string) =>
    s
      .replace(/<w:br\/>/g, "\n")
      .replace(/<w:footnoteReference w:id="(\d+)"\/>/g, "[$1]")
      .replace(/<[^>]+>/g, "")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
  const parrafos = (await xml("word/document.xml")).split("</w:p>").map(texto);
  const notas = new Map(
    [...(await xml("word/footnotes.xml")).matchAll(/<w:footnote [^>]*w:id="(\d+)"[^>]*>([^]*?)<\/w:footnote>/g)].map(
      (m) => [m[1], texto(m[2])],
    ),
  );
  /** Párrafo que empieza así, con cada llamada cambiada por el texto de su nota. */
  const linea = (inicio: string) =>
    parrafos.find((p) => p.startsWith(inicio))?.replace(/\[(\d+)\]/g, (_, n) => ` {${notas.get(n)}}`);
  /** Celdas de la fila de una tabla que empieza así. */
  const fila = (inicio: string, celdas: number) => {
    const i = parrafos.findIndex((p) => p.startsWith(inicio));
    return parrafos.slice(i, i + celdas).map((p) => p.replace(/\[(\d+)\]/g, (_, n) => ` {${notas.get(n)}}`));
  };
  return { parrafos, linea, fila };
}

const DICTAMEN = "dictamen-persona-moral";
const DOMICILIO = "verificacion-domicilio";

test("cada corrección del revisor llega al Word, sea cual sea el dato", async () => {
  for (const [id, slug] of [
    [DICTAMEN, "empresa-limpia"],
    [DICTAMEN, "empresa-con-problemas"],
    [DOMICILIO, "domicilio-correcto"],
  ]) {
    const plantilla = obtenerPlantilla(id)!;
    const { extraccion } = await procesar({ plantilla, entradas: {}, archivos: [], demo: slug });
    const correcciones: Record<string, string> = {};
    const recorrer = (v: unknown, ruta: string) => {
      if (Array.isArray(v)) v.forEach((x, i) => recorrer(x, `${ruta}[${i}]`));
      else if (v && typeof v === "object") {
        if ("verificacion" in v) correcciones[ruta] = `CORREGIDO <${ruta}>`;
        else for (const [k, x] of Object.entries(v)) recorrer(x, ruta ? `${ruta}.${k}` : k);
      }
    };
    recorrer(extraccion, "");
    const { parrafos } = await word(id, slug, { correcciones });
    const todo = parrafos.join("\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    assert.deepEqual(Object.values(correcciones).filter((c) => !todo.includes(c)), [], slug);
  }
});

test("el RFC lleva la nota de su fuente, o dice que solo lo capturó el usuario", async () => {
  const limpia = await word(DICTAMEN, "empresa-limpia", {});
  assert.match(limpia.linea("RFC: ")!, /^RFC: CVN190315AB1 \{Fuente: acta-constitutiva\.pdf, p\. 3 — «CVN190315AB1»/);
  const sinRfc = await word(DICTAMEN, "empresa-con-problemas", {});
  assert.match(sinRfc.linea("RFC: ")!, /^RFC: GIS180622KX4 \{RFC capturado al iniciar la consulta\. No se encontró en el expediente\.\}/);
});

test("un RFC y una denominación corregidos también cambian en el título", async () => {
  const { parrafos, linea } = await word(DICTAMEN, "empresa-con-problemas", {
    correcciones: { "datosGenerales.rfc": "SAM180622AB1", "datosGenerales.denominacion": "Sierra Alta, S.A." },
  });
  assert.ok(parrafos.includes("Sierra Alta, S.A. — RFC SAM180622AB1"));
  assert.match(linea("RFC: ")!, /^RFC: SAM180622AB1 \{Corregido por el abogado revisor/);
  assert.match(linea("Denominación: ")!, /^Denominación: Sierra Alta, S\.A\. \{Corregido por el abogado revisor/);
});

test("si el revisor confirma el RFC capturado, la nota dice que fue el revisor", async () => {
  const { linea } = await word(DICTAMEN, "empresa-con-problemas", {
    correcciones: { "datosGenerales.rfc": "GIS180622KX4" },
  });
  assert.match(linea("RFC: ")!, /^RFC: GIS180622KX4 \{Corregido por el abogado revisor/);
});

test("un «no» sin cita se escribe como No; corregido, la nota dice que el original no traía cita", async () => {
  const antes = await word(DICTAMEN, "empresa-con-problemas", {});
  assert.deepEqual(antes.fila("Iván Eduardo", 7).slice(4), ["No", "No", "No"]);
  const { fila } = await word(DICTAMEN, "empresa-con-problemas", {
    correcciones: { "apoderados[0].facultades.actosDominio": "Sí", "apoderados[0].revocado": "Sí" },
  });
  const nota = "{Corregido por el abogado revisor. Valor extraído, sin cita del expediente: No.}";
  assert.deepEqual(fila("Iván Eduardo", 7).slice(4), [`Sí ${nota}`, "No", `Sí ${nota}`]);
});

test("la fecha del documento es la de la consulta, en horario de México", async () => {
  // 23 de diciembre a las 19:30 en México; en UTC ya es 24.
  const tarde = (r: ResultadoConsulta) => void (r.generadoEn = "2026-12-24T01:30:00.000Z");
  const dictamen = await word(DICTAMEN, "empresa-limpia", {}, tarde);
  assert.ok(dictamen.parrafos.includes("Fecha: 2026-12-23"));
  assert.match(dictamen.linea("Duración: ")!, /fecha de consulta 2026-12-23/);
  const ficha = await word(DOMICILIO, "domicilio-correcto", {}, tarde);
  assert.ok(ficha.parrafos.includes("Fecha de consulta: 2026-12-23"));
  assert.ok(ficha.parrafos.includes("Fecha: 2026-12-23"));
});

test("la antigüedad del comprobante se cuenta con el mismo día que imprime la ficha", async () => {
  const plantilla = obtenerPlantilla(DOMICILIO)!;
  const { extraccion } = await procesar({ plantilla, entradas: {}, archivos: [], demo: "domicilio-correcto" });
  (extraccion as { fechaEmision: { valor: string } }).fechaEmision.valor = "2026-09-23";
  const vencido = (generadoEn: string) =>
    plantilla.generarAlertas({ extraccion, fuentes: null, entradas: {}, generadoEn }).some((a) => /3 meses/.test(a.mensaje));
  assert.equal(vencido("2026-12-24T01:30:00.000Z"), false); // 23 de diciembre, 19:30 en México
  assert.equal(vencido("2026-12-24T18:00:00.000Z"), true);
});

test("las observaciones conservan sus saltos de línea", async () => {
  const observaciones = "Primera.\nSegunda.";
  const dictamen = await word(DICTAMEN, "empresa-limpia", { observaciones });
  assert.ok(dictamen.parrafos.includes(observaciones));
  const ficha = await word(DOMICILIO, "domicilio-correcto", { observaciones });
  assert.ok(ficha.parrafos.includes(`Observaciones del revisor: ${observaciones}`));
});

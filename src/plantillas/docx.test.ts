import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { exportar } from "@/motor/exportar";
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
  const { nombre, archivo } = await exportar(plantilla, resultado, Revision.parse({ estatus: "procedente", ...revision }));
  const zip = await JSZip.loadAsync(archivo);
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
  return { nombre, parrafos, linea, fila, todo: parrafos.join("\n") };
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

test("las alertas del Word siguen las correcciones de facultades y revocación", async () => {
  const antes = await word(DICTAMEN, "empresa-con-problemas", {});
  assert.match(antes.todo, /Iván Eduardo Salgado Preciado no cuenta con facultades para títulos de crédito ni actos de dominio/);
  assert.doesNotMatch(antes.todo, /Las alertas toman en cuenta/);

  const dominio = await word(DICTAMEN, "empresa-con-problemas", {
    correcciones: { "apoderados[0].facultades.actosDominio": "Sí" },
  });
  assert.match(dominio.todo, /Iván Eduardo Salgado Preciado no cuenta con facultades para títulos de crédito\./);
  assert.doesNotMatch(dominio.todo, /actos de dominio/);
  assert.match(dominio.todo, /Las alertas toman en cuenta las correcciones del abogado/);

  const revocado = await word(DICTAMEN, "empresa-con-problemas", { correcciones: { "apoderados[0].revocado": "Sí" } });
  const i = revocado.parrafos.findIndex((p) => /Iván Eduardo Salgado Preciado aparece revocado/.test(p));
  assert.equal(revocado.parrafos[i + 1], "Corregido por el abogado revisor");
});

test("una corrección quita la alerta de dato faltante y no se presenta como dato del expediente", async () => {
  const quitarFolio = (r: ResultadoConsulta) => {
    const g = (r.extraccion as { datosGenerales: Record<string, object> }).datosGenerales;
    g.folioMercantil = { valor: null, documento: null, pagina: null, cita: null, verificacion: "no_encontrado" };
  };
  const falta = await word(DICTAMEN, "empresa-limpia", {}, quitarFolio);
  assert.match(falta.todo, /No se encontró folio mercantil en el expediente/);
  const { todo } = await word(
    DICTAMEN,
    "empresa-limpia",
    { correcciones: { "datosGenerales.folioMercantil": "N-1", "datosGenerales.rfc": "XAXX010101000" } },
    quitarFolio,
  );
  assert.doesNotMatch(todo, /No se encontró folio mercantil/);
  assert.match(todo, /El folio mercantil corregido por el revisor \(N-1\) difiere del consultado en SIGER/);
  assert.match(todo, /El RFC capturado \(CVN190315AB1\) no coincide con el corregido por el revisor \(XAXX010101000\)/);
});

test("una corrección quita la alerta de cita no encontrada de ese dato", async () => {
  const romperCita = (r: ResultadoConsulta) => {
    (r.extraccion as { objetoSocial: { verificacion: string } }).objetoSocial.verificacion = "cita_no_coincide";
  };
  const antes = await word(DICTAMEN, "empresa-limpia", {}, romperCita);
  assert.match(antes.todo, /Dato sin respaldo en el documento \(objetoSocial\)/);
  const { todo } = await word(DICTAMEN, "empresa-limpia", { correcciones: { objetoSocial: "Comercio" } }, romperCita);
  assert.doesNotMatch(todo, /Dato sin respaldo/);
});

test("las alertas de la ficha de domicilio siguen las correcciones", async () => {
  const antes = await word(DOMICILIO, "domicilio-con-observaciones", {});
  assert.match(antes.todo, /El código postal del comprobante \(31183\) no coincide con el declarado \(31136\)/);
  const { todo } = await word(DOMICILIO, "domicilio-con-observaciones", {
    correcciones: { "domicilio.codigoPostal": "31136" },
  });
  assert.doesNotMatch(todo, /no coincide con el declarado \(31136\)/);
  assert.match(todo, /Las alertas toman en cuenta las correcciones del abogado/);
  const otro = await word(DOMICILIO, "domicilio-correcto", { correcciones: { titular: "Otra Persona" } });
  assert.match(otro.todo, /El titular según la corrección del revisor \("Otra Persona"\) no coincide con el declarado .*\(Corregido por el abogado revisor\)/);
});

test("el nombre del archivo usa el RFC corregido", async () => {
  assert.equal((await word(DICTAMEN, "empresa-con-problemas", {})).nombre, "dictamen-GIS180622KX4.docx");
  const { nombre } = await word(DICTAMEN, "empresa-con-problemas", { correcciones: { "datosGenerales.rfc": " sam-180622-ab1 " } });
  assert.equal(nombre, "dictamen-SAM180622AB1.docx");
});

/** Cambia la verificación de un dato del dictamen; las demos no traen citas que no coincidan. */
const marcar = (campo: string, cambios: object) => (r: ResultadoConsulta) =>
  void Object.assign((r.extraccion as { datosGenerales: Record<string, object> }).datosGenerales[campo], cambios);

test("un valor confirmado cuya cita no coincide llega al Word, y la nota dice quién lo confirmó", async () => {
  const roto = marcar("duracion", { verificacion: "cita_no_coincide" });
  const antes = await word(DICTAMEN, "empresa-limpia", {}, roto);
  assert.match(antes.linea("Duración: ")!, /^Duración: No encontrado en el expediente/);
  assert.match(antes.todo, /Dato sin respaldo en el documento \(datosGenerales\.duracion\)/);
  const { linea, todo } = await word(DICTAMEN, "empresa-limpia", { confirmados: ["datosGenerales.duracion"] }, roto);
  assert.match(
    linea("Duración: ")!,
    /^Duración: 99 años \{Confirmado por el abogado revisor\. La cita extraída no se encontró en el texto del documento: acta-constitutiva\.pdf, p\. \d+ — «/,
  );
  assert.doesNotMatch(linea("Duración: ")!, /Fuente:/);
  assert.doesNotMatch(todo, /Dato sin respaldo/);
  assert.match(todo, /Las alertas toman en cuenta/);
});

test("un valor confirmado de una página escaneada o sin cita lleva la nota del revisor", async () => {
  const antes = await word(DICTAMEN, "empresa-con-problemas", {});
  assert.match(antes.fila("Iván Eduardo", 7)[0], /verificar contra documento escaneado/);
  assert.match(antes.todo, /Revisar contra el documento escaneado: 5 dato/);
  const { fila, todo } = await word(DICTAMEN, "empresa-con-problemas", {
    confirmados: ["apoderados[0].nombre", "apoderados[0].facultades.actosDominio"],
  });
  const celdas = fila("Iván Eduardo", 7);
  assert.match(celdas[0], /^Iván Eduardo Salgado Preciado \{Confirmado por el abogado revisor\. Página escaneada/);
  assert.equal(celdas[4], "No {Confirmado por el abogado revisor. El valor extraído no trae cita del expediente.}");
  assert.match(todo, /Revisar contra el documento escaneado: 4 dato/);
});

test("confirmar no cambia un dato con cita verificada ni inventa uno que falta", async () => {
  const { linea } = await word(DICTAMEN, "empresa-con-problemas", {
    confirmados: ["datosGenerales.duracion", "datosGenerales.rfc"],
  });
  assert.match(linea("Duración: ")!, /^Duración: 75 años \{Fuente: /);
  assert.match(linea("RFC: ")!, /\{RFC capturado al iniciar la consulta/);
});

test("una corrección pesa más que una confirmación del mismo dato", async () => {
  const { linea } = await word(
    DICTAMEN,
    "empresa-limpia",
    { confirmados: ["datosGenerales.duracion"], correcciones: { "datosGenerales.duracion": "50 años" } },
    marcar("duracion", { verificacion: "cita_no_coincide" }),
  );
  assert.match(linea("Duración: ")!, /^Duración: 50 años \{Corregido por el abogado revisor/);
});

test("un RFC extraído sin cita explica por qué su campo dice que no se encontró", async () => {
  const { linea } = await word(
    DICTAMEN,
    "empresa-limpia",
    {},
    marcar("rfc", { documento: null, pagina: null, cita: null, verificacion: "no_encontrado" }),
  );
  assert.equal(
    linea("RFC: "),
    "RFC: No encontrado en el expediente {Se extrajo un valor, pero sin una cita del expediente que lo respalde.}",
  );
});

test("las alertas entienden lo que el revisor escribe con sus palabras", async () => {
  const facultades = async (dominio: string, revocado: string) =>
    (
      await word(DICTAMEN, "empresa-con-problemas", {
        correcciones: { "apoderados[0].facultades.actosDominio": dominio, "apoderados[0].revocado": revocado },
      })
    ).todo;
  for (const no of ["Ninguna", "Sin facultades", "no cuenta"]) assert.match(await facultades(no, "No"), /ni actos de dominio\./, no);
  for (const si of ["Sí", "Sin limitaciones", "Ninguna limitación"]) assert.doesNotMatch(await facultades(si, "No"), /actos de dominio/, si);
  for (const no of ["Sin revocación", "No revocado", "No ha sido revocado", "Revocación: no"]) assert.doesNotMatch(await facultades("Sí", no), /aparece revocado/, no);
  for (const si of ["Sí", "Revocado", "Fue revocado en 2023", "Poder revocado", "Revocación parcial"]) assert.match(await facultades("Sí", si), /aparece revocado/, si);

  const rfc = await word(DICTAMEN, "empresa-limpia", { correcciones: { "datosGenerales.rfc": "cvn-190315-ab1" } });
  assert.doesNotMatch(rfc.todo, /RFC capturado/);

  const domicilio = async (correcciones: Record<string, string>) =>
    (await word(DOMICILIO, "domicilio-con-observaciones", { correcciones })).todo;
  assert.doesNotMatch(await domicilio({ "domicilio.codigoPostal": "C.P. 31136" }), /El código postal/);
  for (const f of ["1 de enero de 2020", "1 ene 2020", "01/01/2020"])
    assert.match(await domicilio({ fechaEmision: f }), /más de 3 meses de antigüedad: emitido el 2020-01-01/, f);
  assert.match(await domicilio({ fechaEmision: "31/02/2020" }), /No se pudo interpretar la fecha de emisión \("31\/02\/2020"\)/);
});

test("la fuente de una alerta distingue lo que corrigió el revisor de lo que dice el expediente", async () => {
  const fuenteDe = async (correcciones: Record<string, string>, alerta: RegExp) => {
    const { parrafos } = await word(DICTAMEN, "empresa-con-problemas", { correcciones });
    return parrafos[parrafos.findIndex((p) => alerta.test(p)) + 1];
  };
  const mixta = /^\S+\.pdf p\. \d+; con valores corregidos por el abogado revisor$/;
  assert.match(await fuenteDe({}, /La reforma 37,481/), /^reforma-estatutos\.pdf p\. \d+$/);
  assert.match(await fuenteDe({ "reformas[0].escritura": "9,999" }, /La reforma 9,999/), mixta);
  assert.match(await fuenteDe({ "apoderados[0].nombre": "Juan Pérez" }, /Juan Pérez no cuenta/), mixta);
});

test("sin consultas externas, la nota de las alertas no las menciona", async () => {
  const { todo } = await word(DICTAMEN, "empresa-limpia", { correcciones: { objetoSocial: "Comercio" } }, (r) => {
    r.fuentes = null;
  });
  assert.match(todo, /Las alertas toman en cuenta/);
  assert.doesNotMatch(todo, /consultas externas se hicieron/);
});

test("la fuente de una alerta solo habla de confirmar cuando se confirmó lo que dice", async () => {
  const despues = async (revision: Partial<Revision>, mensaje: string) => {
    const { parrafos } = await word(DICTAMEN, "empresa-con-problemas", revision);
    return parrafos[parrafos.findIndex((p) => p.includes(mensaje)) + 1];
  };
  const facultades = "no cuenta con facultades";
  assert.equal(await despues({ confirmados: ["apoderados[0].nombre"] }, facultades), await despues({}, facultades));
  assert.match(await despues({}, facultades), /^poder-especial\.pdf p\. \d+$/);

  const { parrafos } = await word(
    DICTAMEN,
    "empresa-limpia",
    { confirmados: ["datosGenerales.rfc"] },
    marcar("rfc", { valor: "XXX190315AB1", verificacion: "cita_no_coincide" }),
  );
  const i = parrafos.findIndex((p) => p.startsWith("El RFC capturado"));
  assert.match(parrafos[i], /el extraído del expediente \(XXX190315AB1\)/);
  assert.match(parrafos[i + 1], /^acta-constitutiva\.pdf p\. \d+ \(confirmado por el abogado revisor\)$/);
});

test("la nota de las alertas nombra solo lo que hizo el revisor", async () => {
  const nota = async (revision: Partial<Revision>) =>
    (await word(DICTAMEN, "empresa-con-problemas", revision)).parrafos.find((p) => p.startsWith("Las alertas toman"));
  const correcciones = { "datosGenerales.duracion": "50 años" };
  const confirmados = ["apoderados[0].nombre"];
  assert.match((await nota({ correcciones }))!, /las correcciones del abogado/);
  assert.match((await nota({ confirmados }))!, /las confirmaciones del abogado/);
  assert.match((await nota({ correcciones, confirmados }))!, /las correcciones y confirmaciones del abogado/);
  assert.equal(await nota({ confirmados: ["datosGenerales.duracion", "no.existe"] }), undefined);
});

test("un valor extraído vacío es un dato que no se encontró, sin nota de valor extraído", async () => {
  const { linea } = await word(
    DICTAMEN,
    "empresa-limpia",
    {},
    marcar("duracion", { valor: " ", documento: null, pagina: null, cita: null, verificacion: "no_encontrado" }),
  );
  assert.equal(linea("Duración: "), "Duración: No encontrado en el expediente");
});

test("la alerta de razón social cita el documento de la denominación que muestra", async () => {
  const { parrafos } = await word(DICTAMEN, "empresa-con-problemas", {}, (r) => {
    r.entradas.razonSocial = "Otra Empresa, S.A. de C.V.";
    marcar("denominacion", { valor: "Grupo Industrial Sierra Alta, S.A. de C.V.", documento: "acta-constitutiva.pdf", pagina: 1 })(r);
  });
  const i = parrafos.findIndex((p) => p.startsWith("La razón social capturada"));
  assert.match(parrafos[i], /Sierra Alta Manufacturas/);
  assert.match(parrafos[i + 1], /^reforma-estatutos\.pdf p\. \d+$/);
});

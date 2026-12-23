import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { listarPlantillas } from "@/plantillas";
import { normalizarTexto, ubicarCita } from "./citas";
import { obtenerTextosPorPagina } from "./documentos";
import { verificarCitas } from "./verificacion";
import type { Dato, DatoVerificado } from "./tipos";

const PAGINA =
  "ESTATUTOS. La duración de la sociedad será de 99 años.\nCapital mínimo: $1,000,000.00 M.N., «totalmente suscrito» — sección 3.5\nCOMISARIO: Tomás Quiroga";
const EXPEDIENTE = { "acta.pdf": [PAGINA, "p. 2"], "ilegible.pdf": [] };

const estado = (cambios: Partial<Dato>, textos: Record<string, string[]> = EXPEDIENTE) =>
  verificarCitas({ d: { valor: "x", documento: "acta.pdf", pagina: 1, cita: "99 años", ...cambios } }, textos).d;
const verificacion = (cambios: Partial<Dato>) => estado(cambios).verificacion;

test("verifica una cita que está en la página, sin importar acentos, comillas, guiones ni saltos", () => {
  for (const cita of [
    "La duración de la sociedad será de 99 años",
    "la duracion de la SOCIEDAD",
    '"totalmente suscrito" - sección',
    "99 años. Capital mínimo",
    "$1,000,000.00",
  ]) {
    assert.equal(verificacion({ cita }), "verificado", cita);
  }
});

test("no verifica una cita inventada, de un solo carácter ni cortada a media palabra o a media cifra", () => {
  for (const cita of ["99 meses", "a", "$", "…", "uración de la sociedad", "de 9", "$1,000", "000.00", "sección 3"]) {
    assert.equal(verificacion({ cita }), "cita_no_coincide", cita);
  }
  const enPagina = (texto: string, cita: string) => ubicarCita(texto, cita) !== null;
  assert.equal(enPagina("Capital: $1'000,000.00 M.N.", "$1"), false);
  assert.equal(enPagina("Capital: $1,000,000.50 M.N.", "$1,000,000"), false);
  assert.equal(enPagina("RFC CVN190315AB1", "CVN190315AB"), false);
  assert.equal(enPagina("Escritura 48,215", "Escritura 48"), false);
});

test("acepta la cita si lo pegado al final no cambia lo citado", () => {
  for (const [texto, cita] of [
    ["Capital: $1,000,000.00 M.N.", "$1,000,000"],
    ["Notario Tomás Quiroga1, titular", "Tomás Quiroga"],
    ["ARTÍCULO 5o. Objeto", "ARTÍCULO 5"],
    ["conforme al art. 5o de la ley", "art. 5"],
    ["Cláusula 12ª. Objeto", "Cláusula 12"],
  ]) {
    assert.ok(ubicarCita(texto, cita), cita);
  }
});

test("rechaza domicilios, series y claves cortados", () => {
  for (const [texto, cita] of [
    ["Calle Roble No. 12A, Centro", "Calle Roble No. 12"],
    ["Interior 4O, Centro", "Interior 4"],
    ["cuenta 00123A", "cuenta 00123"],
    ["acciones Serie A1", "acciones Serie A"],
    ["Torre B2, piso 3", "Torre B"],
    ["RFC CVN-190315-AB1", "CVN-190315-AB"],
    ["Superficie de 120 m2.", "120 m"],
  ]) {
    assert.equal(ubicarCita(texto, cita), null, cita);
  }
});

test("una página enorme no bloquea el servidor", () => {
  const texto = "La sociedad 1234 ".repeat(20_000);
  const inicio = performance.now();
  for (let i = 0; i < 35; i++) assert.equal(ubicarCita(texto, "a socieda"), null);
  assert.ok(performance.now() - inicio < 5_000);
});

test("sigue buscando si la primera aparición está a media palabra", () => {
  const tramo = ubicarCita("contrarreforma y reforma", "Reforma");
  assert.deepEqual(tramo, { ini: 17, fin: 24 });
});

test("una cita en blanco cuenta como dato sin cita", () => {
  assert.equal(verificacion({ cita: "  \n " }), "no_encontrado");
});

test("un documento o una página que no existen no pasan por escaneo", () => {
  for (const cambios of [{ documento: "otro.pdf" }, { documento: "constructor" }, { pagina: 40 }, { pagina: -1 }, { pagina: 1.5 }]) {
    assert.equal(verificacion(cambios), "cita_no_coincide", JSON.stringify(cambios));
  }
});

test("una página sin texto o un archivo ilegible se cotejan a la vista", () => {
  assert.equal(verificacion({ pagina: 2 }), "verificacion_visual");
  assert.equal(verificacion({ documento: "ilegible.pdf" }), "verificacion_visual");
});

test("devuelve el nombre real del documento y no adivina entre dos iguales", () => {
  assert.equal(estado({ documento: "carpeta/ACTA.pdf" }).documento, "acta.pdf");
  // macOS entrega los nombres con el acento separado.
  const separado = "fusión.pdf".normalize("NFD");
  assert.equal(estado({ documento: "fusión.pdf" }, { [separado]: [PAGINA] }).documento, separado);
  assert.equal(estado({ documento: "acta.pdf" }, { "a/acta.pdf": [PAGINA], "b/acta.pdf": [PAGINA] }).verificacion, "cita_no_coincide");
});

test("el tramo ubicado son los caracteres originales que se resaltan", () => {
  const { ini, fin } = ubicarCita(PAGINA, "'TOTALMENTE  SUSCRITO'")!;
  assert.equal(PAGINA.slice(ini, fin), "«totalmente suscrito»");
  // Acento como carácter aparte, y una cita que cruza de línea.
  const nfd = "La sesio\u0301n\nordinaria";
  const t = ubicarCita(nfd, "sesión ordinaria")!;
  assert.equal(nfd.slice(t.ini, t.fin), "sesio\u0301n\nordinaria");
  // Caracteres de dos unidades UTF-16: el tramo no los parte.
  const doble = ubicarCita("x \u{1D400}\u{1D401} y", "\u{1D400}\u{1D401}")!;
  assert.deepEqual(doble, { ini: 2, fin: 6 });
});

function hojas(v: unknown, out: DatoVerificado[] = []): DatoVerificado[] {
  if (v && typeof v === "object") {
    if ("verificacion" in v) out.push(v as DatoVerificado);
    else Object.values(v).forEach((x) => hojas(x, out));
  }
  return out;
}

const demos = listarPlantillas().flatMap((p) => p.demos.map((d) => d.slug));
/** Datos con cita de los expedientes con páginas escaneadas; en los demás, todo debe verificarse. */
const ESCANEADOS: Record<string, number> = { "empresa-con-problemas": 5 };

for (const slug of demos) {
  test(`demo ${slug}: cada cita lleva al texto de su fuente`, async () => {
    const dir = path.join(process.cwd(), "expedientes-demo", slug);
    const textos: Record<string, string[]> = {};
    for (const n of (await readdir(dir)).filter((n) => n.endsWith(".pdf"))) {
      textos[n] = await obtenerTextosPorPagina(n, await readFile(path.join(dir, n)));
    }
    const extraccion = JSON.parse(await readFile(path.join(dir, "esperado.json"), "utf8"));
    const conCita = hojas(verificarCitas(extraccion, textos)).filter((d) => d.valor && d.cita);
    assert.ok(conCita.length > 0);
    assert.deepEqual(conCita.filter((d) => d.verificacion === "cita_no_coincide"), []);
    assert.equal(conCita.filter((d) => d.verificacion === "verificacion_visual").length, ESCANEADOS[slug] ?? 0);
    for (const d of conCita.filter((d) => d.verificacion === "verificado")) {
      const pagina = textos[d.documento!][d.pagina! - 1];
      const { ini, fin } = ubicarCita(pagina, d.cita!)!;
      assert.equal(normalizarTexto(pagina.slice(ini, fin)), normalizarTexto(d.cita!));
    }
  });
}

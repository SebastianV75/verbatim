/**
 * Prueba la extracción real contra los expedientes de demostración.
 * Uso: npx tsx scripts/probar-extraccion.ts [slug...]
 */
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { normalizarTexto } from "../src/motor/citas";
import { textosDeArchivos } from "../src/motor/documentos";
import { configuracionModelo, extraer } from "../src/motor/extraccion";
import type { Archivo, Dato, DatoVerificado } from "../src/motor/tipos";
import { verificarCitas } from "../src/motor/verificacion";
import { dictamenPersonaMoral as plantilla } from "../src/plantillas/dictamen-persona-moral";

/** Campos de redacción libre: no se comparan al pie de la letra. */
const LIBRES = /(^objetoSocial|\.descripcion|\.domicilioSocial)$/;

/** Todos los datos (hojas) de una extracción, por ruta. */
function hojas(v: unknown, ruta = "", out = new Map<string, Dato>()) {
  if (Array.isArray(v)) v.forEach((x, i) => hojas(x, `${ruta}[${i}]`, out));
  else if (v && typeof v === "object") {
    if ("valor" in v && "cita" in v) out.set(ruta, v as Dato);
    else for (const [k, x] of Object.entries(v)) hojas(x, ruta ? `${ruta}.${k}` : k, out);
  }
  return out;
}

const igual = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : normalizarTexto(a) === normalizarTexto(b);

async function probar(slug: string) {
  const dir = path.join(process.cwd(), "expedientes-demo", slug);
  const archivos: Archivo[] = await Promise.all(
    (await readdir(dir))
      .filter((n) => n.toLowerCase().endsWith(".pdf"))
      .sort()
      .map(async (nombre) => ({ nombre, tipo: "application/pdf", datos: await readFile(path.join(dir, nombre)) })),
  );
  const esperado = hojas(JSON.parse(await readFile(path.join(dir, "esperado.json"), "utf8")));

  const inicio = Date.now();
  const extraccion = await extraer(plantilla, archivos);
  const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
  const obtenido = hojas(verificarCitas(extraccion, await textosDeArchivos(archivos)));

  let comparados = 0;
  let aciertos = 0;
  const fallos: string[] = [];
  for (const [ruta, e] of esperado) {
    if (LIBRES.test(ruta)) continue;
    comparados++;
    const o = obtenido.get(ruta);
    if (o && igual(o.valor, e.valor)) aciertos++;
    else fallos.push(`  ${ruta}: esperado ${JSON.stringify(e.valor)}, obtenido ${JSON.stringify(o?.valor)}`);
  }
  const conteo: Record<string, number> = {};
  let conCita = 0;
  for (const d of obtenido.values() as Iterable<DatoVerificado>) {
    if (!d.cita) continue;
    conCita++;
    conteo[d.verificacion] = (conteo[d.verificacion] ?? 0) + 1;
  }
  const sobrantes = [...obtenido.keys()].filter((r) => !esperado.has(r)).length;

  console.log(`\n== ${slug} (${segundos} s)`);
  console.log(`Campos iguales: ${aciertos}/${comparados} (${((100 * aciertos) / comparados).toFixed(0)}%)`);
  console.log(`Citas verificadas: ${conteo.verificado ?? 0}/${conCita}`, conteo);
  if (sobrantes) console.log(`Datos de más: ${sobrantes}`);
  if (fallos.length) console.log(fallos.join("\n"));
}

async function main() {
  for (const archivo of [".env.local", ".env"]) {
    if (existsSync(archivo)) process.loadEnvFile(archivo);
  }
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) {
    console.log("Omitido: no hay ANTHROPIC_API_KEY ni OPENAI_API_KEY (ver .env.example).");
    return;
  }
  const { nombre, modelo } = configuracionModelo();
  console.log(`Proveedor: ${nombre}, modelo: ${modelo}`);
  const slugs = process.argv.slice(2);
  for (const slug of slugs.length ? slugs : plantilla.demos.map((d) => d.slug)) {
    try {
      await probar(slug);
    } catch (e) {
      console.error(`\n== ${slug}: ${e instanceof Error ? e.message : e}`);
      process.exitCode = 1;
    }
  }
}

void main();

import assert from "node:assert/strict";
import { test } from "node:test";
import { guardarRevision, hayTrabajoGuardado, huella, leerRevision, sinDescargar, SIN_TRABAJO, type Trabajo } from "./revision-guardada";

const almacen = (inicial?: string) => {
  let valor = inicial ?? null;
  return { getItem: () => valor, setItem: (_: string, v: string) => void (valor = v) };
};
const trabajo: Trabajo = {
  correcciones: { "datosGenerales.rfc": "SAM180622AB1", "datosGenerales.duracion": "50 años" },
  aceptados: ["datosGenerales.rfc", "objetoSocial"],
  estatus: "procedente_con_observaciones",
  observaciones: "Falta la INE",
  abogado: "Lic. María Ejemplo",
};

test("la revisión completa se recupera al recargar", () => {
  const s = almacen();
  guardarRevision(s, "2026-01-01T00:00:00Z", trabajo, huella(trabajo));
  assert.deepEqual(leerRevision(s, "2026-01-01T00:00:00Z"), { trabajo, descargado: huella(trabajo) });
});

test("la revisión de otro expediente o un contenido dañado no se aplica", () => {
  const s = almacen();
  guardarRevision(s, "2026-01-01T00:00:00Z", trabajo, null);
  const vacia = { trabajo: SIN_TRABAJO, descargado: null };
  assert.deepEqual(leerRevision(s, "2026-01-02T00:00:00Z"), vacia);
  for (const roto of [undefined, "{", "{}", '{"generadoEn":"x","trabajo":{"aceptados":3},"descargado":null}'])
    assert.deepEqual(leerRevision(almacen(roto), "x"), vacia, roto);
});

test("un almacén lleno o bloqueado no rompe la revisión", () => {
  const falla = () => {
    throw new Error("QuotaExceededError");
  };
  assert.doesNotThrow(() => guardarRevision({ setItem: falla }, "x", trabajo, null));
  assert.deepEqual(leerRevision({ getItem: falla }, "x").trabajo, SIN_TRABAJO);
});

test("pide confirmar solo si hay trabajo que no está en el último Word", () => {
  assert.equal(sinDescargar(SIN_TRABAJO, null), false);
  for (const parte of [
    { correcciones: { x: "1" } },
    { aceptados: ["x"] },
    { estatus: "procedente" as const },
    { observaciones: "a" },
    { abogado: "a" },
  ])
    assert.equal(sinDescargar({ ...SIN_TRABAJO, ...parte }, null), true, JSON.stringify(parte));
  assert.equal(sinDescargar(trabajo, huella(trabajo)), false);
  assert.equal(sinDescargar({ ...trabajo, aceptados: [...trabajo.aceptados].reverse() }, huella(trabajo)), false);
  assert.equal(sinDescargar({ ...trabajo, observaciones: "Otra" }, huella(trabajo)), true);
});

test("se sabe si el expediente guardado tiene trabajo antes de reemplazarlo", () => {
  const datos = new Map<string, string>();
  const s = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
  assert.equal(hayTrabajoGuardado(s), false);
  s.setItem("resultado", JSON.stringify({ generadoEn: "a" }));
  assert.equal(hayTrabajoGuardado(s), false);
  guardarRevision(s, "a", trabajo, null);
  assert.equal(hayTrabajoGuardado(s), true);
  guardarRevision(s, "a", trabajo, huella(trabajo));
  assert.equal(hayTrabajoGuardado(s), false);
  guardarRevision(s, "otro", trabajo, null);
  assert.equal(hayTrabajoGuardado(s), false);
});

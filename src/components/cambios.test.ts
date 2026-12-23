import assert from "node:assert/strict";
import { test } from "node:test";
import type { DatoVerificado, Verificacion } from "@/motor/tipos";
import { alternarAceptado, corregir, estaConfirmado, SIN_CAMBIOS } from "./cambios";

const dato = (verificacion: Verificacion, valor: string | null = "99 años"): DatoVerificado => ({
  valor,
  documento: "acta.pdf",
  pagina: 1,
  cita: "99 años",
  verificacion,
});

test("Enter sin cambiar un valor con cita que no coincide lo confirma; salir del campo no", () => {
  const d = dato("cita_no_coincide");
  const enter = corregir(SIN_CAMBIOS, "x", d, "99 años", true);
  assert.deepEqual(enter.correcciones, {});
  assert.equal(estaConfirmado(enter, "x", d), true);
  assert.equal(estaConfirmado(corregir(SIN_CAMBIOS, "x", d, "99 años", false), "x", d), false);
});

test("«Aceptar» confirma un valor sin verificar, y otra vez lo quita", () => {
  const d = dato("cita_no_coincide");
  const c = alternarAceptado(SIN_CAMBIOS, "x");
  assert.equal(estaConfirmado(c, "x", d), true);
  assert.equal(estaConfirmado(alternarAceptado(c, "x"), "x", d), false);
});

test("no se confirma un dato verificado ni uno sin valor", () => {
  for (const d of [dato("verificado"), dato("no_encontrado", null)]) {
    assert.equal(corregir(SIN_CAMBIOS, "x", d, d.valor ?? "", true).aceptados.size, 0);
    assert.equal(estaConfirmado(alternarAceptado(SIN_CAMBIOS, "x"), "x", d), false);
  }
});

test("quitar una corrección aceptada no confirma el valor extraído", () => {
  const d = dato("cita_no_coincide");
  const corregido = alternarAceptado(corregir(SIN_CAMBIOS, "x", d, "50 años", true), "x");
  assert.deepEqual(corregido.correcciones, { x: "50 años" });
  assert.equal(estaConfirmado(corregido, "x", d), false);
  const original = corregir(corregido, "x", d, "99 años", false);
  assert.deepEqual(original.correcciones, {});
  assert.equal(estaConfirmado(original, "x", d), false);
});

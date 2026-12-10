# Ejemplos de salida

Salidas reales del **modo demo**, generadas sin ninguna clave de modelo (sin llamadas de pago) con `pnpm dev` y la API:

```bash
curl -X POST localhost:3000/api/consulta \
  -F plantilla=dictamen-persona-moral -F demo=empresa-con-problemas \
  --form-string razonSocial="Grupo Industrial Sierra Alta, S.A. de C.V." \
  --form-string rfc=GIS180622KX4
```

| Archivo | Plantilla | Alertas | Datos por estado |
|---|---|---|---|
| `empresa-limpia.json` | dictamen-persona-moral | 0 | 32 verificados, 1 no encontrado |
| `empresa-con-problemas.json` | dictamen-persona-moral | 6 | 25 verificados, 5 visuales, 4 no encontrados |
| `empresa-en-lista.json` | dictamen-persona-moral | 2 | 34 verificados, 1 no encontrado |
| `domicilio-correcto.json` | verificacion-domicilio | 0 | 11 verificados |
| `domicilio-con-observaciones.json` | verificacion-domicilio | 2 | 11 verificados |
| `dictamen-empresa-con-problemas.docx` | dictamen-persona-moral | n/a | Word generado con `POST /api/dictamen` (se descarga como `dictamen-GIS180622KX4.docx`) |

Cómo leer un JSON: `extraccion` contiene cada dato como `{ valor, documento, pagina, cita, verificacion }`; `fuentes` son las respuestas simuladas; `alertas` son las reglas deterministas; `modo` es `demo`.

El Word se generó con la revisión `{ "estatus": "procedente_con_observaciones", "abogado": "Lic. Ejemplo Demostración", "observaciones": "...", "correcciones": {} }` sobre `empresa-con-problemas.json`.

**Dependen de la fecha de consulta.** Las fuentes simuladas y la antigüedad del comprobante se calculan con la fecha del día (aquí, 2026-11-28). En `domicilio-con-observaciones` la alerta de antigüedad (más de 3 meses, comprobante del 2026-06-18) aparece desde hoy; en `domicilio-correcto` (comprobante del 2026-11-05) aparecería pasados 3 meses.

Todos los datos son ficticios.

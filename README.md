# Verbatim

**Palabra por palabra: cada dato con su fuente.**

[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-16-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)
![Modo demo sin cuenta](https://img.shields.io/badge/modo%20demo-sin%20cuenta-2ea44f)

Verbatim convierte un expediente de PDFs (actas, poderes, comprobantes, incluso escaneados) en un formato Word lleno y listo para que un abogado lo revise y lo firme. Cada dato lleva su documento, su página y la cita textual de donde salió, y **el código comprueba que esa cita exista en esa página del PDF**. Si no existe, el dato queda marcado.

Proyecto del track "SI for Paperwork" (Equity Link). Pensado para abogados y analistas de cumplimiento en México.

**[Probar la demo en vivo: verbatim-app-ten.vercel.app](https://verbatim-app-ten.vercel.app)** (cinco expedientes de ejemplo, sin registro).

![Portada de Verbatim: la página del acta con la cita resaltada y, encima, el dato con su fuente](docs/capturas/portada.png)

## Probarlo en 1 minuto

1. Abre la [demo](https://verbatim-app-ten.vercel.app). En la portada, en «Expedientes de demostración», pulsa **Abrir** en «Empresa con problemas».
2. En la revisión, la franja de celdas resume el expediente: amarillo es una cita verificada, azul una página escaneada por cotejar a simple vista y borde rojo punteado un dato no encontrado. Elige cualquier fila: el panel derecho abre el PDF real en la página citada, con la cita resaltada.
3. Abre la pestaña **Alertas** (6 en este expediente) para ver las reglas del cruce con las fuentes externas simuladas.
4. En la barra inferior elige un estatus (por ejemplo «Con observaciones») y pulsa **Descargar Word**. Cada dato del documento lleva su fuente en una nota al pie, y el archivo trae la marca «DEMOSTRACIÓN».

La demo no pide cuenta ni llama a ningún modelo: la verificación de citas, las alertas y el Word se ejecutan de verdad sobre expedientes ficticios. Para jueces y su asistente de código hay una guía más completa en [docs/evaluacion.md](docs/evaluacion.md).

## El problema

En despachos, bancos, notarías y áreas de cumplimiento, una persona lee actas, poderes, contratos e identificaciones para llenar un formato: un dictamen, una ficha de cliente, una verificación. Es lento, se repite con cada cliente y es fácil pasar algo por alto.

Las herramientas que automatizan esto entregan el dato sin mostrar de dónde sale. Nadie firma un documento que no puede auditar, así que el trabajo se rehace a mano.

## La solución

Verbatim extrae los datos del expediente y los entrega con su respaldo, para que un experto revise, corrija y firme.

```
PDF → texto por página → extracción (valor + documento + página + cita)
    → verificación de citas (código) → fuentes externas → alertas
    → revisión humana → Word editable con notas al pie
```

1. **Subir.** Se carga el expediente en PDF y se capturan las entradas de la plantilla (por ejemplo, razón social y RFC).
2. **Extraer y verificar.** El modelo devuelve, por cada dato, valor, documento, página y cita literal. El código, no el modelo, comprueba que la cita esté en esa página. Las páginas escaneadas sin texto se marcan para verificación visual.
3. **Revisar y exportar.** El motor cruza los datos con fuentes externas y levanta alertas con reglas deterministas. La persona corrige campo por campo, decide el estatus y descarga el Word.

![Revisión de un expediente: tabla de datos con citas, panel con la página del PDF y barra de decisión](docs/capturas/revision.png)

La revisión funciona también en el teléfono: la tabla ocupa todo el ancho y el documento se abre en una hoja a pantalla completa. Las capturas son del expediente de demostración «Empresa con problemas» (datos ficticios), en producción.

![Vista móvil: portada y revisión a 390 px](docs/capturas/movil.png)

## Qué lo hace confiable

- **La fuente se verifica por código, no por el modelo.** Después de la extracción, `verificarCitas()` ([src/motor/verificacion.ts](src/motor/verificacion.ts)) busca cada cita en el texto de esa página de ese PDF, ya normalizado (sin acentos, mayúsculas ni espacios de más). Cuatro estados: `verificado`, `verificacion_visual` (página escaneada), `no_encontrado` y `cita_no_coincide`.
- **Lo dudoso se ve.** Un dato sin respaldo no se presenta como bueno: su celda, su insignia y su alerta lo distinguen de uno verificado.
- **El humano decide.** El sistema propone; la persona corrige cada campo y firma. El estatus (procedente, procedente con observaciones o no procedente) lo elige quien revisa.
- **Alertas deterministas.** Reglas en código, sin modelo, para datos faltantes, inconsistencias entre documentos, coincidencias en listas, vigencias y facultades.
- **Trazabilidad.** El Word de un resultado real termina con quién lo elaboró, su despacho y la fecha, leídos de Clerk en el servidor.

Limitaciones honestas (fuentes externas simuladas, Clerk en instancia de desarrollo, entre otras) están en [docs/evaluacion.md](docs/evaluacion.md#limitaciones-conocidas).

## Plantillas incluidas

| Id | Formato | Entradas | Expedientes de ejemplo |
|---|---|---|---|
| `dictamen-persona-moral` | Dictamen Legal de Persona Moral | `razonSocial`, `rfc` | `empresa-limpia`, `empresa-con-problemas`, `empresa-en-lista` |
| `verificacion-domicilio` | Ficha de verificación de domicilio | `nombre`, `domicilioDeclarado` | `domicilio-correcto`, `domicilio-con-observaciones` |

El dictamen es el caso del track: con razón social, RFC y el expediente, genera el dictamen en Word con fuente por dato, alertas y espacio para la revisión del abogado. La plantilla de domicilio se agregó sin modificar nada en `src/motor/`.

El mismo motor sirve para cualquier trámite que consista en leer documentos y llenar un formato con respaldo: due diligence, alta de clientes y verificación KYC, revisiones de notarías y de cumplimiento, verificación de domicilio, identidad o facultades de un apoderado.

## Arquitectura en breve

- `src/motor/`: motor genérico. Contrato `Plantilla`, texto por página (`unpdf`), extracción con proveedor de modelo, verificación de citas, orquestación (`procesar()`) y utilidades del Word.
- `src/plantillas/`: registro y una carpeta por formato (esquema, instrucciones, fuentes, alertas, Word).
- `src/app/`, `src/components/`: interfaz (portada, revisión, panel del PDF con pdf.js) y rutas de API (`consulta`, `dictamen`, `documento`, `plantillas`).
- `src/proxy.ts`, `src/lib/`: sesión, despachos, roles y cuota con Clerk.
- `expedientes-demo/` y `data/`: expedientes ficticios en PDF con su extracción de referencia y respuestas simuladas de fuentes externas.

Más detalle en [docs/arquitectura.md](docs/arquitectura.md); salidas reales en [docs/ejemplos/](docs/ejemplos/).

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, [unpdf](https://github.com/unjs/unpdf) (texto por página y pdf.js), [docx](https://docx.js.org) (Word), Zod (validación de la extracción), Clerk (sesión y despachos), Claude (Anthropic) u OpenAI como proveedor del modelo. Desplegado en Vercel.

## Correrlo en local

Requiere Node.js 22 o superior (en Node 20 no se puede leer el texto de los PDF).

```bash
git clone https://github.com/SebastianV75/verbatim.git
cd verbatim
pnpm install --frozen-lockfile
cp .env.example .env.local   # completa las dos claves de Clerk
pnpm dev                  # http://localhost:3000
```

**Clerk es obligatorio para arrancar**, también en modo demo: sin `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` y `CLERK_SECRET_KEY` la aplicación compila, pero cada petición falla con «Clerk keys are missing». Copia claves de desarrollo desde el [panel de Clerk](https://dashboard.clerk.com/~/api-keys); el propio mensaje de error de Clerk indica también `npx clerk@latest init`, que no requiere cuenta y escribe claves temporales de desarrollo.

Variables de `.env.example`:

| Variable | Para qué sirve |
|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk (obligatorias). |
| `ANTHROPIC_API_KEY` | Modo real con Claude (proveedor por defecto, modelo `claude-opus-5-5`). |
| `OPENAI_API_KEY` | Modo real con OpenAI (modelo por defecto `gpt-6.2-sol`). |
| `PROVEEDOR_MODELO` | `anthropic` u `openai`. Si se deja vacío se elige por la llave presente. |
| `MODELO` | Reemplaza el modelo del proveedor. |
| `LIMITE_CONSULTAS_DIARIAS` | Consultas reales por despacho y por día (por defecto 20). |

**Modo demo (sin clave de modelo).** Si no hay ninguna clave de modelo, la aplicación usa los expedientes de `expedientes-demo/` con su extracción de referencia (`esperado.json`). Verificación de citas, fuentes simuladas, alertas y Word se ejecutan de verdad, y no se llama a ningún servicio de pago.

**Modo real.** Con una clave de modelo definida, los PDF que se suben usan extracción real. Pide sesión y despacho de Clerk.

Otros comandos (todos existen en `package.json`, salvo el último, que se ejecuta con `npx`):

```bash
pnpm build                                     # compilación de producción
pnpm lint
pnpm test                                      # verificación de citas, también sobre los PDF de la demo
npx tsx scripts/probar-extraccion.ts [slug...]    # extracción real contra los demos del dictamen (requiere clave de modelo)
```

`pnpm test` no necesita claves ni red. En cada PR y en `main`, GitHub Actions ([ci.yml](.github/workflows/ci.yml)) corre lint, pruebas, tipos y build, sin claves. Para comprobar la verificación de citas a mano, ver [docs/evaluacion.md](docs/evaluacion.md#cómo-comprobar-la-verificación-de-citas).

### Medición con extracción real

Con `scripts/probar-extraccion.ts` y `claude-opus-5-5` sobre los tres expedientes del dictamen, en una corrida del equipo (no se repite en la demo, porque requiere clave de pago):

| Expediente | Citas verificadas |
|---|---|
| `empresa-limpia` | 32/32 |
| `empresa-con-problemas` | 27/32, y 5 pendientes de verificación visual (poder escaneado, solo imagen) |
| `empresa-en-lista` | 36/36 |

Costo aproximado reportado: entre US$0.16 y US$0.18 por expediente.

## Sesión, despachos y cuota (Clerk)

La demo queda abierta sin cuenta. Trabajar con un expediente propio pide sesión.

| Uso | Detalle |
|---|---|
| Sesión | Botón «Entrar», menú de usuario y páginas `/entrar` y `/registro` con los componentes de Clerk, con los colores de la aplicación y textos en español. |
| Despachos | Cada despacho es una organización de Clerk. Toda consulta real se hace dentro de la organización activa. |
| Roles | `org:admin` es el socio que emite; `org:member` es el analista. Ambos consultan y revisan; solo el socio descarga el Word de un resultado real. |
| Cuota | Las consultas reales de cada despacho se cuentan por día (hora del centro de México) en `privateMetadata` de la organización. Al llegar a `LIMITE_CONSULTAS_DIARIAS` se responde 429. |
| Trazabilidad | El Word de un resultado real termina con «Elaborado por», correo, despacho y fecha. |

Qué protege cada capa:

- `src/proxy.ts` rechaza sin sesión los `POST` a `/api/consulta` y `/api/dictamen` que no lleven `?demo=1`. No lee el cuerpo, así que esa marca no concede nada.
- Las rutas deciden por el campo `demo` del cuerpo. Con `demo`, la consulta usa el expediente ficticio y nunca llama al modelo. Sin `demo`, exigen sesión, despacho y, para exportar, el rol de socio.
- Al exportar una demo, el servidor descarta el resultado del navegador, lo recalcula desde el expediente ficticio y marca el Word como «DEMOSTRACIÓN». Las correcciones y observaciones del revisor sí se aplican, y `pnpm test` comprueba que ninguna corrección se pierda.

Límites conocidos: el contador de cuota no es atómico (peticiones simultáneas pueden pasarse del límite); un intento real cuenta aunque después falle; el resultado de una consulta vive en el navegador, así que el rol limita quién emite, pero el servidor no firma ni compara ese contenido.

En el panel de Clerk hay que activar correo y Google como métodos de acceso y Organizations con los roles `org:admin` y `org:member`.

## Estructura del repositorio

```
src/motor/            motor genérico (contrato, verificación, extracción, Word)
src/plantillas/       una carpeta por formato + registro (index.ts)
src/app/              páginas y rutas de API
src/components/       interfaz de portada y revisión
src/lib/              Clerk: despacho, roles, cuota
src/proxy.ts          primera barrera de sesión
expedientes-demo/     5 expedientes ficticios (PDF) con esperado.json
data/                 respuestas simuladas de fuentes externas
docs/                 arquitectura, guía de evaluación, ejemplos y capturas
scripts/              generadores de PDF de ejemplo y prueba de extracción real
llms.txt              índice para asistentes de código
```

## Agregar una plantilla

Un formato nuevo es una carpeta en `src/plantillas/<id>/`, sin tocar el motor:

1. `esquema.ts`: esquema Zod de los datos; cada hoja es un `Dato` (valor, documento, página, cita).
2. `instrucciones.ts`: guía, campo por campo, para la extracción.
3. `fuentes.ts` y `alertas.ts`: consulta de fuentes externas y reglas de alertas.
4. `docx.ts`: generador del Word.
5. `index.ts`: implementa el contrato `Plantilla` y se registra en `src/plantillas/index.ts`.

Agrega también un expediente de ejemplo con su `esperado.json` en `expedientes-demo/`. La interfaz y la API se generan a partir de la plantilla registrada. El contrato completo y el paso a paso están en [docs/arquitectura.md](docs/arquitectura.md#cómo-agregar-una-plantilla).

## Datos ficticios

Todos los datos, personas, empresas, RFC, notarías y documentos de los expedientes de ejemplo son ficticios, y cada página de los PDF lo indica. Las fuentes externas (registro público, listas, juicios, INE, mapas) están simuladas: no se consulta ningún servicio real.

## Contribuir

Los aportes son bienvenidos: abre un issue para proponer una plantilla o un cambio, o un pull request desde una rama nueva. Antes de enviarlo, corre `pnpm lint`, `pnpm test` y `pnpm build`.

## Licencia

[MIT](LICENSE).

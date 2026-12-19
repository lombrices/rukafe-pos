# Arquitectura completa de Rukafe POS

Dec 18, 2026 · @Claudia

Documento de arquitectura y estado real de implementación. El esquema `001` y los datos de demostración están cargados en Supabase. El backend ya contiene los flujos básicos de negocio; la conexión de las pantallas a la API y el despliegue siguen pendientes.

## Estado de implementación · 18 de diciembre de 2026

| Área | Estado |
| --- | --- |
| Monorepo y frontend | `frontend/` usa Next.js con rutas `/login`, `/vender`, `/carta`, `/inventario` y `/dashboard`; `packages/domain` contiene las reglas compartidas. Publicaciones no aparece en la navegación. |
| Backend | `backend/` usa NestJS, Kysely sobre `pg`, autenticación por cookie y roles `dueno`/`barista`. Hay endpoints de lectura de carta, mesas, comandas, cobro, ventas, inventario, compras y dashboard. La edición completa de carta, adicionales y promociones aún falta. |
| Supabase | Conexión PostgreSQL comprobada. Migración `001_create_database_completo.sql` aplicada y verificada: 27 tablas, siete enums y 70 índices en `public`. Se cargaron 8 categorías, 49 productos, 1 promoción, 16 insumos y 8 mesas de ejemplo. `db.generated.ts` coincide con el esquema `public`. |
| Estado de la app | Carta, Vender, Inventario y Dashboard todavía usan el estado local del prototipo. No registrar ventas reales compartidas entre dispositivos hasta completar las fases 2 a 4. |
| Entornos | `docker-compose.yml` ofrece PostgreSQL local para desarrollo y CI. Supabase aloja la base remota; faltan el despliegue de Next.js/NestJS, los respaldos operativos y los usuarios reales. |

La cadena de conexión y la contraseña están solo en `backend/.env` local, ignorado por Git. Para aplicar migraciones nuevas se usa una conexión separada cuando esté disponible; el backend actual usa el pooler de sesión. La verificación del certificado CA de Supabase queda pendiente antes de producción.

## Resumen y decisión de frontend

La arquitectura usa un monorepo con tres partes: el frontend en **Next.js**, el backend en **NestJS** con **PostgreSQL alojado en Supabase**, y un paquete compartido con las reglas de negocio del prototipo. El repositorio comenzó como Vite + React; la migración a Next.js y la base de NestJS ya están implementadas.

**Por qué migrar a Next.js en vez de mantener Vite:**

- Es tu stack preferido, así que el proyecto queda alineado con lo que mantienes en otros trabajos.
- La app necesita inicio de sesión. Next.js resuelve rutas protegidas con `middleware.ts` y una cookie de sesión, sin armar un router a mano.
- Cada sección (Vender, Carta, Inventario, Dashboard) pasa a ser una ruta propia (`/vender`, `/carta`…), con URL que se puede recargar y compartir.
- Las pantallas React con Tailwind se trasladaron casi sin cambios y se eliminó `vite-plugin-singlefile`. El repositorio en `localStorage` sigue hasta completar la integración con la API.

**Cómo se usa Next.js aquí.** Un POS es una app de pantalla viva, no un sitio con SEO. Las pantallas siguen siendo componentes de cliente (`'use client'`) que llaman a la API de NestJS. Next.js aporta rutas, layout, sesión y build; la lógica de negocio no vive en Next.js (no se usan Server Actions ni route handlers para el negocio), así no queda duplicada con NestJS.

**Las reglas se comparten, no se copian.** `src/domain` del prototipo (precios, recetas, FIFO, métricas) pasó a `packages/domain`. El frontend usa las reglas puras y el backend usa precios y recetas compartidos en el cobro. El descuento por lote se ejecuta en `InventarioRepository` dentro de la misma transacción. Los tests del prototipo se conservan en `frontend/src/__tests__`.

## Estructura del monorepo

Un solo repositorio con npm workspaces. Los nombres `frontend/` y `backend/` calzan con la ruta de la fuente de verdad (`backend/src/database/migrations/001_create_database_completo.sql`).

```
rukafe-pos/
├─ package.json                 # workspaces: frontend, backend, packages/*
├─ docker-compose.yml           # PostgreSQL 16 local para desarrollo y tests
├─ .github/workflows/ci.yml     # typecheck, lint y tests de todo el repo
├─ packages/
│  └─ domain/                   # reglas puras en TS, sin React ni Nest
│     ├─ src/types.ts           # entidades (Product, Presentation, Sale…)
│     ├─ src/rules/             # pricing, inventory (FIFO), metrics, promos, tips
├─ frontend/                    # Next.js (App Router)
│  ├─ app/login/
│  ├─ app/[screen]/             # vender, carta, inventario, dashboard
│  ├─ middleware.ts            # valida sesión con NestJS; sin sesión → /login
│  ├─ src/ui/                  # componentes y pantallas actuales
│  ├─ src/application/         # hooks actuales; TanStack Query pendiente
│  └─ src/infrastructure/      # estado local temporal; cliente API pendiente
└─ backend/                     # NestJS
   ├─ src/main.ts
   ├─ src/common/              # guard de sesión y roles
   ├─ src/database/
   │  ├─ migrations/001_create_database_completo.sql   # fuente de verdad
   │  ├─ database.module.ts    # pool pg + Kysely
   │  └─ db.generated.ts       # tipos generados desde public en Supabase
   └─ src/modules/             # auth, carta, mesas, comandas, cobros, inventario, compras, dashboard
```

**Acceso a datos: Kysely sobre `pg`, sin ORM.** Como el archivo SQL es la fuente de verdad, un ORM que genera o sincroniza el esquema (TypeORM `synchronize`, migraciones de Prisma) chocaría con esa regla. Kysely es un constructor de consultas tipado: los tipos se generan leyendo la base (`kysely-codegen`), las consultas son SQL legible y las transacciones con `SELECT … FOR UPDATE` son explícitas.

**Estado en el frontend.** El `store.tsx` actual aún guarda y persiste el estado local. En las fases 2 a 4 se reemplaza por TanStack Query: cada hook pedirá a la API lo que necesita, guardará en caché e invalidará tras una mutación. El estado de pantalla (comanda activa, panel abierto) seguirá en React.

## Flujo Frontend → API → Controller → Service → Repository → PostgreSQL

Toda operación sigue el mismo camino, y cada capa tiene una sola tarea. El ejemplo es cobrar una comanda.

*Diagram: Al cobrar, la petición baja capa por capa y solo el repository toca PostgreSQL (flujo de capas · ejemplo: cobrar una comanda)*

El controller no tiene reglas de negocio y el service no escribe SQL. Las reglas puras (precios, recetas, FIFO) viven en `packages/domain`, que usan tanto el hook del frontend, para mostrar el total al instante, como el service, que es el que manda al cobrar.

## Módulos NestJS previstos

El diseño contempla diez módulos activos y dos reservados. Hoy están implementados `auth`, lectura de `carta`, `mesas`, `comandas`, `cobros`, `inventario`, `compras` y `dashboard`. La edición de `carta`, `adicionales` y `promociones` queda por implementar. Los módulos de negocio usan controller, service y repository; el test de integración del cobro ejercita PostgreSQL real.

| Módulo | Responsabilidad | Tablas que usa | Depende de |
| --- | --- | --- | --- |
| `auth` | Inicio y cierre de sesión, sesión actual, roles | usuario | — |
| `carta` | Categorías, líneas, productos, presentaciones, precios por modalidad, temporada y recetas | categoria, linea, producto, presentacion, precio, receta\_linea | inventario (insumos) |
| `adicionales` | Grupos de opciones con mínimo y máximo, opciones con precio y receta | grupo\_opcion, opcion, producto\_grupo\_opcion, opcion\_receta\_linea | carta |
| `promociones` | Promos con productos incluidos, precio propio y días de la semana | promocion, promocion\_item, promocion\_dia | carta |
| `mesas` | Mesas configurables (hoy 8 de ejemplo) | mesa | — |
| `comandas` | Abrir comanda por mesa o para llevar, agregar y quitar con + y −, comprometido | comanda, comanda\_item, comanda\_item\_opcion | carta, adicionales, promociones |
| `cobros` | Cobrar: venta con copia de precios, pagos, propina, descuento FIFO; anular venta | venta, venta\_detalle, venta\_detalle\_opcion, pago | comandas, inventario |
| `inventario` | Insumos, stock por lotes, alertas (stock bajo, lote por vencer), ajustes y mermas | insumo, lote, movimiento\_inventario | — |
| `compras` | Registrar compra: crea lotes con costo y vencimiento | compra, compra\_detalle, lote | inventario |
| `dashboard` | Ventas del día y del período, productos estrella, por línea, propinas, margen | solo lectura de ventas | — |
| `publicaciones` | En pausa por tu decisión. Carpeta reservada, sin tablas ni endpoints | — | — |
| `sii` | Boleta electrónica. Fase posterior | documento\_tributario (se agrega en esa fase) | cobros |

Los módulos se comunican llamando al **service** del otro, nunca a su repository. Así `cobros` usa `InventarioService.consumir(tx, requerimientos)` y la regla FIFO queda en un solo lugar. Las operaciones que tocan varios módulos reciben la transacción (`tx`) como argumento.

**Roles.** `dueno` puede todo. `barista` vende, cobra y registra compras, pero no edita precios, carta ni anula ventas. Se aplica con un `RolesGuard` y el decorador `@Roles('dueno')`.

## Esquema de base de datos aprobado y aplicado

Son 27 tablas en cinco grupos: acceso, carta, comandas, ventas e inventario. Parte del modelo del [plan de la carta](https://claude.ai/artifact/KpVAiNtkxNGFqzy4LNnTjh) y agrega lo que el prototipo ya hace (promociones, mesas, lotes, compras). La fuente de verdad es `backend/src/database/migrations/001_create_database_completo.sql`, aplicada a Supabase el 18 de diciembre de 2026. La verificación posterior encontró las 27 tablas y los siete enums esperados.

Decisiones de diseño:

- **Montos en pesos enteros** (`integer`, CLP sin decimales). Cantidades de insumo en `numeric(12,3)` (g, ml o unidades).
- **El precio vive en la presentación y la modalidad**, con `vigente_desde`. Cambiar un precio inserta una fila nueva; el historial no se pierde.
- **El stock no se guarda como número suelto: es la suma de los lotes.** Todo insumo tiene lotes, también los no perecibles (con `vence_en` nulo). Así el FIFO, el costo real y el vencimiento usan la misma lógica, y cada cambio deja un `movimiento_inventario`.
- **La venta guarda una copia** (nombre, presentación, precio, opciones y costo). Si la carta cambia, el historial y el Dashboard no.
- **Lo comprometido no se guarda:** se calcula desde las comandas abiertas.
- **Publicaciones y SII no tienen tablas todavía.** Se agregan en su fase, con tu aprobación.

*Diagram: La venta copia la carta y descuenta los lotes: así el historial no cambia (esquema por grupos · 27 tablas)*

La comanda apunta a la carta mientras está abierta; al cobrar, la venta guarda su propia copia y descuenta los lotes, por eso un cambio de precio no altera ventas pasadas.

```sql
-- Ejemplo abreviado del diseño. No ejecutar: el archivo 001 contiene el SQL completo aplicado.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE rol_usuario      AS ENUM ('dueno', 'barista');
CREATE TYPE modalidad        AS ENUM ('servir', 'llevar');
CREATE TYPE unidad_medida    AS ENUM ('g', 'ml', 'u');
CREATE TYPE estado_comanda   AS ENUM ('abierta', 'cobrada', 'anulada');
CREATE TYPE estado_venta     AS ENUM ('valida', 'anulada');
CREATE TYPE medio_pago       AS ENUM ('efectivo', 'tarjeta', 'transferencia');
CREATE TYPE tipo_documento   AS ENUM ('boleta', 'factura');
CREATE TYPE tipo_movimiento  AS ENUM ('compra', 'venta', 'ajuste', 'merma', 'anulacion');

-- Acceso
CREATE TABLE usuario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  email citext UNIQUE NOT NULL,              -- requiere extensión citext
  password_hash text NOT NULL,               -- argon2id
  rol rol_usuario NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now()
);

-- Carta
CREATE TABLE categoria (id uuid PK, nombre text NOT NULL, orden int NOT NULL, oculta boolean DEFAULT false);
CREATE TABLE linea     (id uuid PK, nombre text UNIQUE NOT NULL);                 -- Especialidad, Marley
CREATE TABLE producto  (id uuid PK, categoria_id uuid FK, linea_id uuid FK NULL,
                        nombre text NOT NULL, de_temporada boolean DEFAULT false,
                        activo boolean DEFAULT true, orden int, creado_en, actualizado_en);
CREATE TABLE presentacion (id uuid PK, producto_id uuid FK ON DELETE CASCADE, nombre text, orden int);
CREATE TABLE precio    (id uuid PK, presentacion_id uuid FK, modalidad modalidad,
                        monto integer CHECK (monto >= 0), vigente_desde timestamptz DEFAULT now(),
                        UNIQUE (presentacion_id, modalidad, vigente_desde));
CREATE TABLE receta_linea (id uuid PK, presentacion_id uuid FK, modalidad modalidad NULL,  -- NULL = ambas
                        insumo_id uuid FK, cantidad numeric(12,3) CHECK (cantidad > 0));
CREATE TABLE grupo_opcion (id uuid PK, nombre text, min_sel int DEFAULT 0, max_sel int,
                        CHECK (min_sel <= max_sel));
CREATE TABLE opcion    (id uuid PK, grupo_opcion_id uuid FK, nombre text, monto integer DEFAULT 0, activo boolean);
CREATE TABLE producto_grupo_opcion (producto_id uuid FK, grupo_opcion_id uuid FK, orden int,
                        PRIMARY KEY (producto_id, grupo_opcion_id));
CREATE TABLE opcion_receta_linea (id uuid PK, opcion_id uuid FK, insumo_id uuid FK, cantidad numeric(12,3));
CREATE TABLE promocion (id uuid PK, nombre text, monto integer, activa boolean DEFAULT true, creado_en);
CREATE TABLE promocion_item (promocion_id uuid FK, presentacion_id uuid FK, cantidad int,
                        PRIMARY KEY (promocion_id, presentacion_id));
CREATE TABLE promocion_dia  (promocion_id uuid FK, dia_semana smallint CHECK (dia_semana BETWEEN 0 AND 6),
                        PRIMARY KEY (promocion_id, dia_semana));      -- 0 = lunes

-- Mesas y comandas
CREATE TABLE mesa    (id uuid PK, numero int UNIQUE NOT NULL, activa boolean DEFAULT true);
CREATE TABLE comanda (id uuid PK, mesa_id uuid FK NULL, nombre_cliente text NULL, modalidad modalidad,
                      estado estado_comanda DEFAULT 'abierta', abierta_en timestamptz, cerrada_en timestamptz,
                      usuario_id uuid FK,
                      CHECK (mesa_id IS NOT NULL OR modalidad = 'llevar'));
CREATE UNIQUE INDEX comanda_mesa_abierta ON comanda (mesa_id) WHERE estado = 'abierta';
CREATE TABLE comanda_item (id uuid PK, comanda_id uuid FK ON DELETE CASCADE,
                      presentacion_id uuid FK NULL, promocion_id uuid FK NULL,
                      cantidad int CHECK (cantidad > 0), creado_en,
                      CHECK ((presentacion_id IS NULL) <> (promocion_id IS NULL)));
CREATE TABLE comanda_item_opcion (comanda_item_id uuid FK ON DELETE CASCADE, opcion_id uuid FK,
                      PRIMARY KEY (comanda_item_id, opcion_id));

-- Ventas y cobros
CREATE TABLE venta (id uuid PK, numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
                    comanda_id uuid UNIQUE FK, modalidad modalidad, etiqueta text,   -- "Mesa 3", "Llevar: Ana"
                    subtotal integer, propina integer DEFAULT 0, total integer,
                    tipo_documento tipo_documento DEFAULT 'boleta',              -- solo se registra; el SII es la fase 6
                    estado estado_venta DEFAULT 'valida', vendida_en timestamptz DEFAULT now(),
                    usuario_id uuid FK, clave_idempotencia uuid UNIQUE,
                    CHECK (total = subtotal + propina));
CREATE TABLE venta_detalle (id uuid PK, venta_id uuid FK, producto_id uuid, presentacion_id uuid NULL,
                    promocion_id uuid NULL, nombre text, presentacion_nombre text,
                    cantidad int, precio_unitario integer, costo_unitario integer);
CREATE TABLE venta_detalle_opcion (venta_detalle_id uuid FK, opcion_id uuid, nombre text, monto integer);
CREATE TABLE pago  (id uuid PK, venta_id uuid FK, medio medio_pago, monto integer CHECK (monto > 0));

-- Inventario y compras
CREATE TABLE insumo (id uuid PK, nombre text UNIQUE, unidad unidad_medida, stock_minimo numeric(12,3),
                     perecible boolean DEFAULT false, activo boolean DEFAULT true);
CREATE TABLE compra (id uuid PK, proveedor text NULL, comprada_en date, total integer, usuario_id uuid FK, nota text);
CREATE TABLE compra_detalle (id uuid PK, compra_id uuid FK, insumo_id uuid FK, cantidad numeric(12,3),
                     costo_unitario numeric(12,4), vence_en date NULL);
CREATE TABLE lote (id uuid PK, insumo_id uuid FK, compra_detalle_id uuid FK NULL,
                   cantidad_inicial numeric(12,3), cantidad_disponible numeric(12,3) CHECK (cantidad_disponible >= 0),
                   costo_unitario numeric(12,4), vence_en date NULL, recibido_en timestamptz DEFAULT now());
CREATE INDEX lote_fifo ON lote (insumo_id, vence_en NULLS LAST, recibido_en) WHERE cantidad_disponible > 0;
CREATE TABLE movimiento_inventario (id uuid PK, insumo_id uuid FK, lote_id uuid FK NULL,
                   tipo tipo_movimiento, cantidad numeric(12,3),          -- negativa = salida
                   venta_id uuid FK NULL, compra_id uuid FK NULL, motivo text NULL,
                   usuario_id uuid FK, creado_en timestamptz DEFAULT now());

CREATE INDEX venta_fecha ON venta (vendida_en) WHERE estado = 'valida';
```

El borrador abrevia `PK`, `FK` y algunos `NOT NULL` para que se lea. El archivo final los escribe completos, con nombres de constraint explícitos y los índices de cada clave foránea.

## Endpoints principales

API REST bajo `/api/v1`, JSON, validación con `class-validator` y documentación OpenAPI generada en `/api/docs`. Los tipos del cliente del frontend se generan desde ese OpenAPI, así un cambio de contrato rompe el typecheck y no la app en producción.

| Método y ruta | Qué hace | Rol |
| --- | --- | --- |
| `POST /auth/login` | Valida email y contraseña, deja la cookie de sesión | público |
| `POST /auth/logout` · `GET /auth/me` | Cierra sesión · usuario actual y rol | todos |
| `GET /carta` | Carta completa para Vender (categorías, productos, presentaciones, precio vigente por modalidad, adicionales, promos de hoy) en una sola respuesta | todos |
| `POST/PATCH/DELETE /carta/categorias/:id` | Crear, renombrar, ocultar categoría | dueño |
| `POST/PATCH/DELETE /carta/productos/:id` | Producto con presentaciones, precios, receta y grupos de adicionales | dueño |
| `PATCH /carta/productos/:id/activo` | Encender o apagar un producto de temporada | dueño |
| `GET/POST/PATCH/DELETE /adicionales/grupos/:id` | Grupos de opciones y sus opciones | dueño |
| `GET/POST/PATCH/DELETE /promociones/:id` | Promos con productos y días | dueño |
| `GET /mesas` | Mesas con su comanda abierta, si tiene | todos |
| `GET /comandas?estado=abierta` | Comandas abiertas con total parcial | todos |
| `POST /comandas` | Abre comanda (mesa o para llevar con nombre) | todos |
| `POST /comandas/:id/items` | Agrega una línea (presentación o promo, opciones, cantidad); si ya existe igual, suma | todos |
| `PATCH /comandas/:id/items/:itemId` | Cambia la cantidad (+ y −); en 0 la quita | todos |
| `DELETE /comandas/:id` | Anula una comanda sin cobrar | todos |
| `POST /comandas/:id/cobrar` | Cobra: crea venta (con boleta o factura), pagos y propina, descuenta insumos (header `Idempotency-Key`) | todos |
| `GET /ventas?desde&hasta` · `GET /ventas/:id` | Historial de ventas | todos |
| `POST /ventas/:id/anular` | Anula la venta y devuelve los insumos a sus lotes | dueño |
| `GET /inventario/insumos` | Insumos con stock (suma de lotes), comprometido, libre y alertas | todos |
| `POST/PATCH /inventario/insumos/:id` | Crear o editar insumo y mínimo de alerta | dueño |
| `POST /inventario/ajustes` | Ajuste o merma con motivo | todos |
| `GET /inventario/movimientos?insumoId` | Trazabilidad de un insumo | dueño |
| `POST /compras` · `GET /compras` | Registra compra (crea lotes) · historial | todos |
| `GET /dashboard/resumen?desde&hasta` | Ventas, ticket promedio, propinas, margen, por medio de pago | dueño |
| `GET /dashboard/productos?desde&hasta` | Productos estrella y venta por línea | dueño |

El frontend sigue mostrando el stock y el total al instante: calcula con `packages/domain` sobre los datos de `GET /carta` y `GET /inventario/insumos`. El backend vuelve a calcular todo al cobrar; nunca confía en el total que manda el navegador.

## Transacciones clave

**Cobrar una comanda es una sola transacción:** o queda la venta con sus pagos y el inventario descontado, o no queda nada. `CobrosService.cobrar()` hace esto dentro de `db.transaction()`:

1. Busca la venta por `clave_idempotencia`. Si ya existe (doble toque, red lenta), devuelve esa misma venta sin cobrar de nuevo.
2. Bloquea la comanda con `SELECT … FOR UPDATE` y verifica que siga `abierta`. Si otra tablet la cobró un segundo antes, responde 409.
3. Lee las líneas con el precio vigente, las opciones y las promos, y calcula subtotal, propina y total con `packages/domain`. Si los pagos no suman el total, responde 422.
4. Calcula los requerimientos de insumos: receta de la presentación para la modalidad (las líneas con modalidad nula aplican a ambas), más la receta de cada opción, por la cantidad.
5. Por cada insumo, bloquea sus lotes con stock en orden FIFO (`ORDER BY vence_en NULLS LAST, recibido_en FOR UPDATE`) y los va consumiendo: primero el que vence antes. Cada lote tocado deja un `movimiento_inventario` tipo `venta` con la cantidad negativa.
6. Con los lotes consumidos calcula el costo real de cada línea y lo guarda en `venta_detalle.costo_unitario` (sirve para el margen del Dashboard).
7. Inserta `venta`, `venta_detalle`, `venta_detalle_opcion` y `pago`, y marca la comanda como `cobrada`.
8. Confirma la transacción y responde con la venta y los insumos que cambiaron, para destacar en Inventario.

**Si un insumo no alcanza.** El café ya se sirvió, así que no se bloquea el cobro. Se consume lo que haya, se registra un movimiento `ajuste` con motivo “faltante al cobrar” y el insumo aparece en “Necesita atención”. Es la misma idea del prototipo, que hoy deja el stock en cero.

**Anular una venta** (solo dueño) hace lo inverso en una transacción: devuelve cada cantidad al mismo lote según sus movimientos, crea movimientos `anulacion` y marca la venta `anulada`. Nada se borra.

**Registrar una compra** crea `compra`, sus `compra_detalle` y un `lote` por línea con costo y vencimiento, más un movimiento `compra` por lote.

**Concurrencia entre tablets.** Los bloqueos por fila evitan que dos cobros descuenten el mismo lote a la vez. Para que las otras pantallas vean comandas nuevas, TanStack Query refresca cada pocos segundos; si más adelante hace falta tiempo real, se agrega un canal SSE en `comandas` sin cambiar el resto.

## Integración SII (fase posterior)

La boleta electrónica queda fuera del primer MVP, pero el diseño ya le deja espacio. La recomendación es emitir a través de un proveedor de facturación electrónica con API, en vez de integrarse directo con el SII: el proveedor maneja el certificado digital, los folios (CAF) y el timbre, que son la parte más costosa de construir y mantener. Qué proveedor usar se decide en esa fase, comparando precio y API con Rukafe.

Cómo encaja:

- Se agrega el módulo `sii` y una tabla `documento_tributario` (venta, tipo de documento, folio, estado, respuesta del proveedor, PDF). Se crea en esa fase, con tu aprobación, como un cambio a `001_create_database_completo.sql`.
- El cobro no espera al SII. La transacción de cobro guarda la venta y deja un registro pendiente de emitir; un proceso aparte lo envía al proveedor y reintenta si falla. Así una caída del proveedor no detiene la caja.
- La boleta se emite por el total sin propina: la propina es voluntaria y va aparte. Esto se confirma con el contador de Rukafe.
- Anular una venta ya boleteada genera la nota de crédito correspondiente por el mismo proceso.

Datos a pedir a Rukafe para esa fase: RUT y giro, si hoy emiten boleta electrónica o en papel, si tienen certificado digital, y si los pagos con tarjeta ya generan comprobante en su terminal (en ese caso, cómo se evita duplicar la boleta).

## Despliegue y estrategia de tests

**Despliegue.** Tres piezas: el frontend Next.js, la API NestJS como contenedor y PostgreSQL en Supabase. La base remota ya existe; todavía no se eligió dónde alojar frontend y API ni se configuraron los respaldos y ambientes operativos. Esas decisiones pertenecen a la fase 5.

- Frontend y API bajo el mismo dominio (la app en el dominio de Rukafe y la API en `/api` o en un subdominio `api.`) para que la cookie de sesión sea `HttpOnly`, `Secure` y `SameSite=Lax` sin configurar CORS abierto.
- Dos ambientes: `staging` (se despliega con cada merge a `main`) y `produccion` (se despliega al crear un tag de versión).
- La base se crea aplicando `001_create_database_completo.sql` con un script `npm run db:apply`; no hay sincronización automática de esquema.
- Secretos (`DATABASE_URL`, `SESSION_SECRET`) solo en las variables del proveedor, nunca en el repo.

**Tests por capa.**

| Capa | Herramienta | Qué cubre |
| --- | --- | --- |
| `packages/domain` | Vitest | Precios por modalidad, adicionales, promos por día, FIFO por vencimiento, comprometido, métricas. Se mueven los tests actuales de `rules.test.ts` |
| Services de NestJS | Node test runner con `tsx` | Sesión firmada e invalidación al cerrar sesión; quedan más reglas por cubrir |
| Repositories y transacciones | Node test runner con PostgreSQL real del CI | Cobro completo, idempotencia y anulación que devuelve stock; faltan pruebas de concurrencia y de faltante |
| API | Supertest (e2e) | Contratos, validación de DTO, códigos 401, 403, 409 y 422 |
| Frontend | Vitest + Testing Library | Hooks y componentes de Vender, Carta e Inventario contra la API simulada con MSW |
| Flujo completo | Playwright | Iniciar sesión → abrir mesa → agregar productos → cobrar → ver stock y Dashboard actualizados |

El CI corre `typecheck`, `lint`, tests y builds, con PostgreSQL 16 de servicio para aplicar `001`, cargar datos de ejemplo y probar cobro, idempotencia y anulación contra la base. Playwright contra staging sigue pendiente.

## Fases de implementación y estado

Cada fase se revisa antes de integrarse a `main`, con tests y typecheck en verde. El prototipo mantiene datos locales hasta que la fase 3 lo reemplace.

1. **Fase 0: monorepo y frontend en Next.js — implementada.** Código en `frontend/`, reglas en `packages/domain`, rutas por sección. Los tests del prototipo permanecen en `frontend/src/__tests__`. Sigue usando datos locales.
2. **Fase 1: base del backend — base implementada.** NestJS, `docker-compose`, esquema `001` aplicado a Supabase, módulo `auth` con inicio de sesión y roles, CI. Falta crear usuarios reales y completar la configuración operativa.
3. **Fase 2: carta — parcial.** `GET /carta` devuelve la carta desde PostgreSQL. Faltan escrituras de categorías, productos, adicionales y promociones y conectar el editor del frontend.
4. **Fase 3: vender e inventario — backend implementado, frontend pendiente.** Existen `mesas`, `comandas`, `cobros`, `inventario` y `compras`, con transacción de cobro FIFO. Vender e Inventario aún usan `localStorage` y deben pasar a la API.
5. **Fase 4: dashboard — backend parcial.** Existen consultas de resumen, medios de pago y productos. Falta conectarlas al frontend y completar las métricas por línea.
6. **Fase 5: despliegue.** Staging y producción, respaldos, carga de la carta real y los usuarios de Rukafe.
7. **Fase 6: SII.** Proveedor de boleta electrónica, con su cambio de esquema aparte.

Publicaciones sigue en pausa y no entra en ninguna fase hasta que la retomes.

**Decisiones aprobadas y estado:**

- [x] Migrar el frontend a Next.js dentro de un monorepo con `frontend/`, `backend/` y `packages/domain`.
- [x] Usar Kysely sobre `pg`, sin ORM que genere el esquema.
- [x] Crear y aplicar `backend/src/database/migrations/001_create_database_completo.sql` con 27 tablas y sus enums.
- [x] Implementar cobro que no se bloquee por faltante de insumo y registre el faltante.
- [x] Seguir el orden de fases, partiendo por la fase 0.

**Dudas abiertas:** número real de mesas, si el barista puede registrar compras, alojamiento de frontend y API, dominio, respaldos operativos y las dudas de la carta que siguen pendientes en el [plan de la carta](https://claude.ai/artifact/KpVAiNtkxNGFqzy4LNnTjh).

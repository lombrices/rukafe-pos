# Desplegar Ruka.fe POS en producción

- **Base de datos:** un proyecto **nuevo** de Supabase, solo para el café. No uses la base de desarrollo: tiene datos de demostración y la usa el equipo.
- **API (NestJS):** Render, con `render.yaml`. Plan pagado y región Virginia.
- **Página (Next.js):** Vercel. La página llama a `/api/v1/*` en su propio dominio y Next.js reenvía esas llamadas a Render con `API_INTERNAL_URL`, así que la cookie de sesión queda en el dominio de la página.

Todo va en la costa este de EE. UU. (Supabase `us-east-1` y Render Virginia) para que la API y la base estén cerca: cobrar o guardar un producto hace varias consultas seguidas.

## 1. Base de datos en Supabase

1. En Supabase, crea un proyecto nuevo, por ejemplo `rukafe-produccion`, en la región **East US (North Virginia)**. Guarda la contraseña de la base en un gestor de contraseñas.
2. Para un café con ventas reales conviene el plan **Pro**: el gratis no tiene respaldos diarios y pausa el proyecto tras una semana sin uso.
3. En **Connect**, copia la URI de **Session pooler** (puerto `5432`) y reemplaza `[YOUR-PASSWORD]` por la contraseña. Usa esa y no la de *Transaction pooler* (puerto `6543`): la API necesita una conexión de sesión para enterarse al tiro de los cambios en la carta.

## 2. Preparar la base desde tu equipo

Desde la raíz del repositorio, con `main` al día (`git pull` y `npm install`). Guarda la URI en una variable de la terminal sin que quede en el historial ni en `backend/.env`, que debe seguir apuntando a la base de desarrollo:

```bash
read -rs PROD_DATABASE_URL && export PROD_DATABASE_URL
```

Pega la URI y presiona Enter (no se ve al escribir). Después:

```bash
DATABASE_URL="$PROD_DATABASE_URL" npm run db:apply
```

```bash
DATABASE_URL="$PROD_DATABASE_URL" npm run db:seed-carta -- --prueba
```

```bash
DATABASE_URL="$PROD_DATABASE_URL" npm run db:seed-carta
```

```bash
DATABASE_URL="$PROD_DATABASE_URL" npm run db:owner -- "Nombre Dueña" correo@ejemplo.cl
```

- `db:apply` crea las tablas.
- `db:seed-carta -- --prueba` carga la carta y la deshace, para comprobar que todo entra. Sin `--prueba` la carga de verdad: 37 productos con sus tamaños, precios y adicionales, sin insumos ni recetas. Solo funciona con la carta vacía.
- `db:owner` crea la cuenta de la dueña y pide la contraseña en la terminal.

Las variables de la terminal tienen prioridad sobre `backend/.env`, así que estos comandos van a la base de producción. Al terminar, cierra la terminal o ejecuta `unset PROD_DATABASE_URL`.

## 3. API en Render

1. En Render, **New → Blueprint**, conecta `lombrices/rukafe-pos` y elige la rama `main`. Render lee `render.yaml` y crea `rukafe-api` (Docker, plan Starter, Virginia).
2. Cuando pida `DATABASE_URL`, pega la URI de producción del paso 1. `SESSION_SECRET` lo genera Render.
3. Antes de cada despliegue Render ejecuta `npm run db:apply` (`preDeployCommand`), así que las migraciones nuevas se aplican solas.
4. Cuando el servicio esté activo, abre `https://<tu-api>.onrender.com/api/v1/health`. Debe responder `{"status":"ok"}`. En los registros debe aparecer `[CartaCache] Carta en memoria; se renueva con cada cambio`. Copia la URL base, sin `/api/v1/health`.

## 4. Página en Vercel

El plan gratis de Vercel (Hobby) es solo para uso no comercial; para el café usa **Pro**.

1. **Add New → Project**, importa `lombrices/rukafe-pos`, por ejemplo con el nombre `rukafe`.
2. **Framework:** Next.js. **Root Directory:** `frontend`. Activa **Include source files outside of the Root Directory**, para que Vercel vea `packages/domain` y el `package-lock.json` del monorepo.
3. **Build Command:** `cd .. && npm run build -w packages/domain && npm run build -w frontend`. Deja la instalación y la carpeta de salida por defecto.
4. Variable de entorno **`API_INTERNAL_URL`** = la URL base HTTPS de Render, sin `/` final, en el entorno **Production**. Se lee al compilar: si cambia, hay que volver a desplegar.
5. No pongas `DATABASE_URL` ni `SESSION_SECRET` en Vercel: solo los usa la API.
6. Despliega. Si el café tiene dominio propio, agrégalo en **Settings → Domains**.

## 5. Verificación

- `https://<tu-pagina>/api/v1/health` debe responder `{"status":"ok"}`: comprueba que Vercel llega a Render.
- Inicia sesión con la cuenta de la dueña. Debe llevar a Vender.
- En Vender, agrega las mesas del local. En Carta, revisa los productos y precios. En Inventario, crea los insumos y luego asígnalos a las recetas desde Carta.
- Haz una venta de prueba y anúlala desde el Dashboard.

## Actualizaciones

- Cada vez que algo entra a `main`, Render y Vercel vuelven a desplegar solos. Render aplica antes las migraciones.
- Una migración nueva debe agregarse a `backend/scripts/apply-migration.ts` y ser idempotente (`IF NOT EXISTS`, `CREATE OR REPLACE`), porque se ejecuta en cada despliegue.
- Si un despliegue falla en `db:apply`, Render no reemplaza la versión que está funcionando.

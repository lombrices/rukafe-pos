# Ruka.fe POS

Para desplegar en producción (Supabase, Render y Vercel), consulta [DEPLOY.md](DEPLOY.md). Para un entorno de prueba, [DEPLOY_STAGING.md](DEPLOY_STAGING.md).

Monorepo con frontend en Next.js, backend en NestJS (ESM) y PostgreSQL. Las pantallas Vender, Carta, Inventario y Dashboard leen y escriben en la API con TanStack Query: comandas, cobros con varios medios de pago, compras, ajustes y mermas quedan compartidos entre dispositivos. Antes de usarlo con ventas reales faltan los usuarios de Rukafe y el despliegue (fase 5).

## Requisitos

Node.js 22, npm y PostgreSQL 16. `docker compose` puede levantar PostgreSQL si está instalado.

## Preparar el entorno

```bash
npm ci
docker compose up -d postgres
export DATABASE_URL=postgres://rukafe:rukafe_local@localhost:5432/rukafe
export SESSION_SECRET="una-clave-aleatoria-de-al-menos-32-caracteres"
npm run db:apply
npm run db:seed-demo # Solo en una base vacía, para pruebas
npm run db:seed-carta # Carta real del café en una base nueva de producción (sin insumos ni recetas); --prueba la carga y la deshace
npm run db:owner -- "Nombre Dueña" duena@rukafe.cl
```

`db:apply` instala `001` en una base vacía y comprueba `002` y `003` en una base existente. Las migraciones `002` (archivado) y `003` (personas por comanda y tipo de documento) ya se aplicaron al proyecto Supabase configurado. La migración inicial `001` no se volverá a aplicar. Guarda los secretos en variables de entorno. En producción, configura `API_INTERNAL_URL` en Next.js si la API no está en `http://localhost:3001`.

### Usar Supabase para PostgreSQL

1. En el proyecto de Supabase, abre **Connect → Connection string**. Copia la URI de **Session pooler** para `DATABASE_URL` si tu servidor solo tiene IPv4; usa **Direct connection** si tiene IPv6. Para `MIGRATION_DATABASE_URL`, usa la URI de **Direct connection** cuando esté disponible. No uses el pooler en modo *transaction* para esta API.
2. En `backend/.env`, agrega `DATABASE_URL=...` y `MIGRATION_DATABASE_URL=...` con las URI copiadas y la contraseña de la **base de datos**. Los comandos del backend leen ese archivo automáticamente. Para cifrar sin certificado CA, añade `sslmode=require&uselibpqcompat=true` a cada URL: esta versión de `pg` interpreta `sslmode=require` como verificación completa si se omite `uselibpqcompat=true`. Para verificar también la identidad del servidor, usa el certificado CA del proyecto y `sslmode=verify-full`. Las variables `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` no reemplazan estas conexiones. No incluyas contraseñas en el repositorio ni en el frontend.
3. Ejecuta `npm run db:check` para verificar la conexión de la API y `npm run db:check -- --migration` para la conexión de migración. Después ejecuta `npm run db:apply` para instalar o comprobar las migraciones y crea el usuario dueño con `npm run db:owner -- "Nombre" correo@ejemplo.cl`. El comando solicita la contraseña sin mostrarla en pantalla ni dejarla en el historial del shell.

Supabase aquí aloja PostgreSQL. La API de Supabase y sus claves públicas no se usan para vender o cobrar: esas operaciones pasan por NestJS. El login actual también sigue en NestJS. La base local de `docker-compose.yml` sirve para desarrollo y CI.

## Ejecutar

En dos terminales con las variables anteriores:

```bash
npm run dev -w backend  # http://localhost:3001/api/docs
npm run dev              # http://localhost:3000/login
```

La cookie de sesión es `HttpOnly`, `SameSite=Lax` y dura 8 horas. Al cerrar sesión se invalidan las sesiones de ese usuario. El middleware de Next.js redirige a `/login`; la API valida la firma, vigencia, usuario activo y rol en cada petición protegida.

## Verificar

```bash
npm run typecheck
npm run lint
RUKAFE_INTEGRATION_TEST=1 npm test   # con DATABASE_URL apuntando a una base de pruebas (su nombre debe contener "test")
npm run build
```

Sin `RUKAFE_INTEGRATION_TEST=1` se omiten las pruebas que necesitan PostgreSQL. Las e2e de la API (Supertest) arrancan la app compilada, por eso `npm test -w backend` compila antes.

El esquema está en [`backend/src/database/migrations/001_create_database_completo.sql`](backend/src/database/migrations/001_create_database_completo.sql). Las reglas puras y el contrato de la API (`@rukafe/domain/api`) están en `packages/domain`, con sus tests y los datos de ejemplo en `packages/domain/fixtures`. Las pantallas están en `frontend/src/ui`.

## Estado de las fases

- Fase 0: monorepo, rutas Next.js y reglas compartidas.
- Fase 1: esquema de 27 tablas aplicado a Supabase PostgreSQL 17 el 18 de diciembre de 2026 y verificado contra el archivo SQL; tipos Kysely generados, base NestJS, autenticación, roles y CI. Se cargaron productos, insumos y mesas de ejemplo. Las migraciones `002` y `003` se aplicaron a Supabase. Faltan usuarios reales y verificación del certificado CA de Supabase antes de producción.
- Fases 2 a 4: carta, adicionales y promociones editables; mesas, comandas, cobro FIFO con faltante, anulación de ventas, inventario (compras, ajustes, mermas, movimientos) y dashboard conectados al frontend. El Dashboard tiene pestañas Resumen, Carta e Inventario, filtros Hoy / Semana / Mes / Fechas con comparación contra los mismos días del período anterior, cálculos en PostgreSQL en hora de Chile (`/dashboard/resumen`, `/dashboard/carta`, `/dashboard/inventario`) y exportación de las ventas del período a CSV para Excel. Pendiente: pruebas de frontend con MSW y Playwright contra staging.
- Fases 5 y 6: despliegue y SII, pendientes.

Publicaciones permanece fuera de la navegación. Su pantalla del prototipo queda en el historial de `main` para retomarla en una fase futura.

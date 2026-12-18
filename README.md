# Ruka.fe POS

Monorepo en migración desde el prototipo Vite. El frontend usa Next.js y el backend NestJS ya tiene autenticación, carta de lectura, comandas, cobros, inventario, compras y resumen de ventas sobre PostgreSQL. **Las pantallas aún usan datos locales del prototipo.** No uses esta versión para registrar ventas reales entre varios dispositivos.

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
npm run db:owner -- "Nombre Dueña" duena@rukafe.cl
```

`db:apply` solo admite una base vacía; **la migración 001 ya está aplicada al proyecto Supabase configurado**. No la ejecutes de nuevo allí. Guarda los secretos en variables de entorno. En producción, configura `API_INTERNAL_URL` en Next.js si la API no está en `http://localhost:3001`.

### Usar Supabase para PostgreSQL

1. En el proyecto de Supabase, abre **Connect → Connection string**. Copia la URI de **Session pooler** para `DATABASE_URL` si tu servidor solo tiene IPv4; usa **Direct connection** si tiene IPv6. Para `MIGRATION_DATABASE_URL`, usa la URI de **Direct connection** cuando esté disponible. No uses el pooler en modo *transaction* para esta API.
2. En `backend/.env`, agrega `DATABASE_URL=...` y `MIGRATION_DATABASE_URL=...` con las URI copiadas y la contraseña de la **base de datos**. Los comandos del backend leen ese archivo automáticamente. Para cifrar sin certificado CA, añade `sslmode=require&uselibpqcompat=true` a cada URL: esta versión de `pg` interpreta `sslmode=require` como verificación completa si se omite `uselibpqcompat=true`. Para verificar también la identidad del servidor, usa el certificado CA del proyecto y `sslmode=verify-full`. Las variables `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` no reemplazan estas conexiones. No incluyas contraseñas en el repositorio ni en el frontend.
3. Ejecuta `npm run db:check` para verificar la conexión de la API y `npm run db:check -- --migration` para la conexión de migración. Después aplica `npm run db:apply` **una sola vez** al proyecto nuevo y crea el usuario dueño con `npm run db:owner -- "Nombre" correo@ejemplo.cl`. El comando solicita la contraseña sin mostrarla en pantalla ni dejarla en el historial del shell.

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
npm test
npm run build
npm run build -w backend
```

El esquema está en [`backend/src/database/migrations/001_create_database_completo.sql`](backend/src/database/migrations/001_create_database_completo.sql). Las reglas puras están en `packages/domain`; las pantallas actuales están en `frontend/src`. Los tests de las reglas del prototipo siguen en `frontend/src/__tests__`.

## Estado de las fases

- Fase 0: monorepo, rutas Next.js y reglas compartidas. El prototipo aún persiste en `localStorage`.
- Fase 1: esquema de 27 tablas aplicado a Supabase PostgreSQL 17 el 18 de diciembre de 2026 y verificado contra el archivo SQL; tipos Kysely generados, base NestJS, autenticación, roles y CI. Se cargaron productos, insumos y mesas de ejemplo. Faltan usuarios reales y verificación del certificado CA de Supabase antes de producción.
- Fases 2 a 4: backend de carta de lectura, comandas, cobros, inventario, compras y dashboard agregado. Falta la edición completa de carta y reemplazar el estado local del frontend por API y TanStack Query.
- Fases 5 y 6: despliegue y SII, pendientes.

Publicaciones permanece fuera de la navegación. Su código del prototipo se conserva para una fase futura.

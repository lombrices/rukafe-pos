# Desplegar Ruka.fe POS para pruebas

> `render.yaml` ahora describe la API de **producción** (ver [DEPLOY.md](DEPLOY.md)). Para un entorno de prueba, crea en Render un **Web Service** desde el repositorio con el mismo Dockerfile (`./backend/Dockerfile`, contexto `.`), plan gratis y las variables de abajo, en vez de usar el Blueprint.

La página Next.js se aloja en Vercel, la API NestJS en Render y PostgreSQL en el proyecto Supabase ya configurado. La página usa `/api/v1/*` en su propio dominio; Next.js reenvía esas solicitudes a Render mediante `API_INTERNAL_URL`. La cookie de sesión queda asociada al dominio de la página.

## 1. API en Render

1. Sube `render.yaml` y el código a `main` en GitHub.
2. En Render, crea un **Web Service** desde `lombrices/rukafe-pos` con runtime Docker, Dockerfile `./backend/Dockerfile`, contexto `.`, comprobación `/api/v1/health` y las variables `NODE_ENV=production` y `PORT=10000`.
3. Cuando Render pida `DATABASE_URL`, pega la URI de **Session pooler** de Supabase con contraseña y TLS. Puedes usar la conexión que ya funciona en `backend/.env` local. No pegues esa URI en GitHub ni en Vercel. Agrega también `SESSION_SECRET` con un valor aleatorio de al menos 32 caracteres.
4. Espera a que el servicio esté activo y visita `https://<tu-api>.onrender.com/api/v1/health`. Debe responder `{"status":"ok"}`. Copia la URL base de la API, sin `/api/v1/health`.

El esquema `001` y las migraciones `002` y `003` ya están aplicados a la base Supabase actual. En otra base, ejecuta `npm run db:apply` antes de iniciar esta versión de la API. Esta base contiene datos de demostración; úsala solo para pruebas. El plan gratis de Render puede tardar en despertar después de estar inactivo; abre primero la URL de salud si la página parece demorarse.

## 2. Página en Vercel

1. En Vercel, **Add New → Project**, importa `lombrices/rukafe-pos` y crea un proyecto llamado, por ejemplo, `rukafe-staging`.
2. Selecciona **Next.js** y **Root Directory: `frontend`**. Activa **Include source files outside of the Root Directory** para que Vercel tenga acceso a `packages/domain` y al `package-lock.json` del monorepo.
3. En **Build Command**, usa `cd .. && npm run build -w packages/domain && npm run build -w frontend`. Deja la instalación automática de npm y la carpeta de salida predeterminada de Next.js.
4. Agrega la variable de entorno `API_INTERNAL_URL` con la URL base HTTPS de Render, sin `/` final. Asígnala al entorno que vayas a desplegar en Vercel. La reescritura se configura durante la compilación, por lo que hay que volver a desplegar la página si cambia esa URL.
5. Despliega y abre `https://<tu-pagina>.vercel.app/login`. Comprueba también `https://<tu-pagina>.vercel.app/api/v1/health` y luego inicia sesión con un usuario de prueba.

No configures `DATABASE_URL` ni `SESSION_SECRET` en Vercel: solo la API los necesita. El frontend tampoco necesita las claves públicas de Supabase para estas pantallas.

## 3. Verificación

- La URL de salud de Render y la URL `/api/v1/health` de Vercel deben responder `{"status":"ok"}`.
- El login debe redirigir a `/vender`; abre Carta, Inventario y Dashboard para comprobar las lecturas.
- Una comanda de prueba debe aparecer desde otro dispositivo con la misma base de pruebas. Evita ventas reales en este entorno.

Si no tienes usuario de prueba, créalo desde tu equipo con `npm run db:owner -- "Nombre" correo@ejemplo.cl` y la conexión Supabase de `backend/.env`. El comando solicita la contraseña de forma interactiva. Para el despliegue de uso real, usa otra base de datos, usuarios reales y un plan de API que no se suspenda por inactividad.

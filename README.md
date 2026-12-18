# Rukafe POS · prototipo

Prototipo funcional de la web para **Ruka.fe**, cafetería de especialidad en Neltume (Hackatón Neltume).
Incluye punto de venta con comandas por mesa, carta editable con promociones, inventario de insumos clave,
publicaciones para Instagram y dashboard de ventas.

Stack: React 18 + TypeScript + Vite + Tailwind CSS + Lucide + Recharts. Los datos se guardan en `localStorage`
(no hay backend todavía).

## Requisitos

- Node.js 18 o superior (probado con Node 22)
- npm

## Instalación y uso

```bash
npm install
npm run dev          # servidor de desarrollo en http://localhost:5173
```

Otros comandos:

```bash
npm test             # tests de reglas de negocio (Vitest)
npm run typecheck    # chequeo de tipos con TypeScript
npm run build        # genera dist/index.html autocontenido (un solo archivo)
```

## Secciones de la app

| Sección        | Qué hace |
|----------------|----------|
| Vender         | Comandas abiertas por mesa y pedidos para llevar, productos con + y −, propinas y cobro |
| Carta          | Edición de categorías, productos, presentaciones (taza / Chico, Mediano, Grande), adicionales, recetas y promociones |
| Inventario     | 8 a 10 insumos clave, compras, vencimiento de perecibles, stock comprometido y alertas |
| Publicaciones  | Ideas de posts por reglas sobre los datos, calendario de historias y galería de fotos (en pausa) |
| Dashboard      | KPIs, productos estrella, venta por hora y por día, resultado de promociones |

## Arquitectura en capas

```
src/
  domain/            Reglas puras, sin React ni persistencia
    types.ts         Entidades: Product, Variant, Recipe, Ingredient, Sale, Photo, ScheduledSlot…
    rules/
      catalog.ts     Presentaciones, adicionales y edición de la carta
      pricing.ts     Precio servir/llevar, variantes, promociones, costo de receta
      tips.ts        Cálculo de propina (%, monto libre, redondeo)
      orders.ts      Comandas abiertas
      inventory.ts   Descuento por receta, FIFO por vencimiento, compras, alertas
      metrics.ts     KPIs, productos estrella, venta por hora/día, resultado de promociones
      suggestions.ts Ideas para Instagram, rotación de fotos, calendario, recordatorios
      dates.ts       Utilidades de fechas
  application/       Casos de uso y hooks que conectan el dominio con la UI
    usecases.ts      checkout, registerPurchase, scheduleIdea, toggleSkip, setPause… (estado → estado)
    store.tsx        Estado único de la app, compartido por todas las secciones
    hooks/           usePOS, useCatalog, useInventory, usePublications, useDashboard
  infrastructure/    Repositorio de estado (localStorage). En el MVP real: API NestJS + PostgreSQL
  data/              Carta real de Rukafe, recetas e insumos referenciales, historial simulado, fotos
  ui/                Componentes y pantallas, sin lógica de negocio
  __tests__/         Tests de las reglas de negocio
public/photos/       Fotos usadas en la carta y las publicaciones
```

La regla es que la UI solo llama a hooks de `application/`, y `application/` solo usa funciones puras de `domain/`.
Así las reglas se testean sin React y el repositorio de `infrastructure/` se puede cambiar por una API sin tocar la UI.

## Flujo conectado

`Vender → payOrder() → checkout()` valida stock, descuenta insumos según la receta del modo (para llevar usa más
leche y un vaso), guarda la venta con su propina, y el store único actualiza Inventario y Dashboard al instante.
Lo pedido en comandas abiertas cuenta como stock comprometido hasta que se cobra. Una promoción creada en Carta
(o agendada desde Publicaciones) aplica el descuento en Vender y su resultado se mide en Dashboard.

## Tests

`src/__tests__/rules.test.ts` cubre propinas, recetas e inventario, flujo de venta, comandas abiertas, reglas de
Instagram, y la carta (presentaciones, adicionales, edición, recetas y promociones).

```bash
npm test
```

## Notas

Los precios de la carta vienen de la carta real (diciembre 2026). Los precios de pastelería y tortas, las recetas
y los costos son referenciales y hay que confirmarlos con el cliente.

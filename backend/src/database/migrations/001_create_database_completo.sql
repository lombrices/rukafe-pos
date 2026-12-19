BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE TYPE rol_usuario AS ENUM ('dueno', 'barista');
CREATE TYPE modalidad AS ENUM ('servir', 'llevar');
CREATE TYPE unidad_medida AS ENUM ('g', 'ml', 'u');
CREATE TYPE estado_comanda AS ENUM ('abierta', 'cobrada', 'anulada');
CREATE TYPE estado_venta AS ENUM ('valida', 'anulada');
CREATE TYPE medio_pago AS ENUM ('efectivo', 'tarjeta', 'transferencia');
CREATE TYPE tipo_documento AS ENUM ('boleta', 'factura');
CREATE TYPE tipo_movimiento AS ENUM ('compra', 'venta', 'ajuste', 'merma', 'anulacion');

CREATE TABLE usuario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL,
  email citext NOT NULL UNIQUE, password_hash text NOT NULL, rol rol_usuario NOT NULL,
  activo boolean NOT NULL DEFAULT true, session_version integer NOT NULL DEFAULT 0,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE categoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL UNIQUE,
  orden integer NOT NULL DEFAULT 0, oculta boolean NOT NULL DEFAULT false
);
CREATE TABLE linea (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL UNIQUE
);
CREATE TABLE producto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id uuid NOT NULL REFERENCES categoria(id), linea_id uuid REFERENCES linea(id),
  nombre text NOT NULL, de_temporada boolean NOT NULL DEFAULT false,
  activo boolean NOT NULL DEFAULT true, orden integer NOT NULL DEFAULT 0,
  creado_en timestamptz NOT NULL DEFAULT now(), actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE presentacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), producto_id uuid NOT NULL REFERENCES producto(id) ON DELETE CASCADE,
  nombre text NOT NULL, orden integer NOT NULL DEFAULT 0, activa boolean NOT NULL DEFAULT true,
  CONSTRAINT presentacion_nombre_unico UNIQUE (producto_id, nombre)
);
CREATE TABLE precio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), presentacion_id uuid NOT NULL REFERENCES presentacion(id),
  modalidad modalidad NOT NULL, monto integer NOT NULL CHECK (monto >= 0),
  disponible boolean NOT NULL DEFAULT true, vigente_desde timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT precio_vigencia_unica UNIQUE (presentacion_id, modalidad, vigente_desde)
);
CREATE TABLE insumo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL UNIQUE,
  unidad unidad_medida NOT NULL, stock_minimo numeric(12,3) NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
  perecible boolean NOT NULL DEFAULT false, activo boolean NOT NULL DEFAULT true
);
CREATE TABLE receta_linea (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), presentacion_id uuid NOT NULL REFERENCES presentacion(id) ON DELETE CASCADE,
  modalidad modalidad, insumo_id uuid NOT NULL REFERENCES insumo(id),
  cantidad numeric(12,3) NOT NULL CHECK (cantidad > 0),
  CONSTRAINT receta_linea_unica UNIQUE NULLS NOT DISTINCT (presentacion_id, modalidad, insumo_id)
);
CREATE TABLE grupo_opcion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL,
  min_sel integer NOT NULL DEFAULT 0 CHECK (min_sel >= 0),
  max_sel integer NOT NULL CHECK (max_sel >= 0), activo boolean NOT NULL DEFAULT true,
  CHECK (min_sel <= max_sel)
);
CREATE TABLE opcion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), grupo_opcion_id uuid NOT NULL REFERENCES grupo_opcion(id) ON DELETE CASCADE,
  nombre text NOT NULL, monto integer NOT NULL DEFAULT 0 CHECK (monto >= 0),
  activo boolean NOT NULL DEFAULT true, CONSTRAINT opcion_nombre_unico UNIQUE (grupo_opcion_id, nombre)
);
CREATE TABLE producto_grupo_opcion (
  producto_id uuid NOT NULL REFERENCES producto(id) ON DELETE CASCADE,
  grupo_opcion_id uuid NOT NULL REFERENCES grupo_opcion(id), orden integer NOT NULL DEFAULT 0,
  PRIMARY KEY (producto_id, grupo_opcion_id)
);
CREATE TABLE opcion_receta_linea (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), opcion_id uuid NOT NULL REFERENCES opcion(id) ON DELETE CASCADE,
  insumo_id uuid NOT NULL REFERENCES insumo(id), cantidad numeric(12,3) NOT NULL CHECK (cantidad > 0),
  CONSTRAINT opcion_receta_unica UNIQUE (opcion_id, insumo_id)
);
CREATE TABLE promocion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL,
  monto integer NOT NULL CHECK (monto >= 0), activa boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE promocion_item (
  promocion_id uuid NOT NULL REFERENCES promocion(id) ON DELETE CASCADE,
  presentacion_id uuid NOT NULL REFERENCES presentacion(id),
  cantidad integer NOT NULL CHECK (cantidad > 0), PRIMARY KEY (promocion_id, presentacion_id)
);
CREATE TABLE promocion_dia (
  promocion_id uuid NOT NULL REFERENCES promocion(id) ON DELETE CASCADE,
  dia_semana smallint NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  PRIMARY KEY (promocion_id, dia_semana)
);
CREATE TABLE mesa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero integer NOT NULL UNIQUE CHECK (numero > 0),
  activa boolean NOT NULL DEFAULT true
);
CREATE TABLE comanda (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mesa_id uuid REFERENCES mesa(id),
  nombre_cliente text, modalidad modalidad NOT NULL, estado estado_comanda NOT NULL DEFAULT 'abierta',
  abierta_en timestamptz NOT NULL DEFAULT now(), cerrada_en timestamptz,
  usuario_id uuid NOT NULL REFERENCES usuario(id),
  adultos integer CHECK (adultos > 0), ninos integer CHECK (ninos >= 0),
  CONSTRAINT comanda_ubicacion CHECK (mesa_id IS NOT NULL OR modalidad = 'llevar'),
  -- Personas en la mesa (para estadísticas): obligatorias al servir, vacías para llevar.
  CONSTRAINT comanda_personas CHECK (CASE WHEN modalidad = 'servir' THEN adultos IS NOT NULL AND ninos IS NOT NULL
    ELSE adultos IS NULL AND ninos IS NULL END)
);
CREATE UNIQUE INDEX comanda_mesa_abierta ON comanda(mesa_id) WHERE estado = 'abierta';
CREATE TABLE comanda_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), comanda_id uuid NOT NULL REFERENCES comanda(id) ON DELETE CASCADE,
  presentacion_id uuid REFERENCES presentacion(id), promocion_id uuid REFERENCES promocion(id),
  cantidad integer NOT NULL CHECK (cantidad > 0), creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comanda_item_tipo CHECK ((presentacion_id IS NULL) <> (promocion_id IS NULL))
);
CREATE TABLE comanda_item_opcion (
  comanda_item_id uuid NOT NULL REFERENCES comanda_item(id) ON DELETE CASCADE,
  opcion_id uuid NOT NULL REFERENCES opcion(id), PRIMARY KEY (comanda_item_id, opcion_id)
);
CREATE TABLE venta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  comanda_id uuid NOT NULL UNIQUE REFERENCES comanda(id), modalidad modalidad NOT NULL,
  etiqueta text NOT NULL, subtotal integer NOT NULL CHECK (subtotal >= 0),
  propina integer NOT NULL DEFAULT 0 CHECK (propina >= 0), total integer NOT NULL,
  tipo_documento tipo_documento NOT NULL DEFAULT 'boleta',
  estado estado_venta NOT NULL DEFAULT 'valida', vendida_en timestamptz NOT NULL DEFAULT now(),
  usuario_id uuid NOT NULL REFERENCES usuario(id), clave_idempotencia uuid NOT NULL UNIQUE,
  CONSTRAINT venta_total CHECK (total = subtotal + propina)
);
CREATE TABLE venta_detalle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venta_id uuid NOT NULL REFERENCES venta(id),
  producto_id uuid NOT NULL, presentacion_id uuid, promocion_id uuid,
  nombre text NOT NULL, presentacion_nombre text,
  cantidad integer NOT NULL CHECK (cantidad > 0), precio_unitario integer NOT NULL CHECK (precio_unitario >= 0),
  costo_unitario numeric(12,4) NOT NULL DEFAULT 0 CHECK (costo_unitario >= 0)
);
CREATE TABLE venta_detalle_opcion (
  venta_detalle_id uuid NOT NULL REFERENCES venta_detalle(id), opcion_id uuid NOT NULL,
  nombre text NOT NULL, monto integer NOT NULL CHECK (monto >= 0),
  PRIMARY KEY (venta_detalle_id, opcion_id)
);
CREATE TABLE pago (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venta_id uuid NOT NULL REFERENCES venta(id),
  medio medio_pago NOT NULL, monto integer NOT NULL CHECK (monto > 0)
);
CREATE TABLE compra (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proveedor text,
  comprada_en date NOT NULL DEFAULT CURRENT_DATE, total integer NOT NULL CHECK (total >= 0),
  usuario_id uuid NOT NULL REFERENCES usuario(id), nota text
);
CREATE TABLE compra_detalle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), compra_id uuid NOT NULL REFERENCES compra(id),
  insumo_id uuid NOT NULL REFERENCES insumo(id), cantidad numeric(12,3) NOT NULL CHECK (cantidad > 0),
  costo_unitario numeric(12,4) NOT NULL CHECK (costo_unitario >= 0), vence_en date
);
CREATE TABLE lote (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), insumo_id uuid NOT NULL REFERENCES insumo(id),
  compra_detalle_id uuid REFERENCES compra_detalle(id),
  cantidad_inicial numeric(12,3) NOT NULL CHECK (cantidad_inicial > 0),
  cantidad_disponible numeric(12,3) NOT NULL CHECK (cantidad_disponible >= 0),
  costo_unitario numeric(12,4) NOT NULL CHECK (costo_unitario >= 0),
  vence_en date, recibido_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lote_cantidad CHECK (cantidad_disponible <= cantidad_inicial)
);
CREATE TABLE movimiento_inventario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), insumo_id uuid NOT NULL REFERENCES insumo(id),
  lote_id uuid REFERENCES lote(id), tipo tipo_movimiento NOT NULL,
  cantidad numeric(12,3) NOT NULL CHECK (cantidad <> 0),
  venta_id uuid REFERENCES venta(id), compra_id uuid REFERENCES compra(id), motivo text,
  usuario_id uuid NOT NULL REFERENCES usuario(id), creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX producto_categoria_idx ON producto(categoria_id);
CREATE INDEX producto_linea_idx ON producto(linea_id);
CREATE INDEX presentacion_producto_idx ON presentacion(producto_id);
CREATE INDEX precio_actual_idx ON precio(presentacion_id, modalidad, vigente_desde DESC);
CREATE INDEX receta_insumo_idx ON receta_linea(insumo_id);
CREATE INDEX opcion_grupo_idx ON opcion(grupo_opcion_id);
CREATE INDEX opcion_receta_insumo_idx ON opcion_receta_linea(insumo_id);
CREATE INDEX promocion_item_presentacion_idx ON promocion_item(presentacion_id);
CREATE INDEX producto_grupo_opcion_grupo_idx ON producto_grupo_opcion(grupo_opcion_id);
CREATE INDEX comanda_usuario_idx ON comanda(usuario_id);
CREATE INDEX comanda_item_comanda_idx ON comanda_item(comanda_id);
CREATE INDEX comanda_item_presentacion_idx ON comanda_item(presentacion_id);
CREATE INDEX comanda_item_promocion_idx ON comanda_item(promocion_id);
CREATE INDEX comanda_item_opcion_opcion_idx ON comanda_item_opcion(opcion_id);
CREATE INDEX venta_usuario_idx ON venta(usuario_id);
CREATE INDEX venta_fecha_idx ON venta(vendida_en) WHERE estado = 'valida';
CREATE INDEX venta_detalle_venta_idx ON venta_detalle(venta_id);
CREATE INDEX venta_detalle_opcion_opcion_idx ON venta_detalle_opcion(opcion_id);
CREATE INDEX pago_venta_idx ON pago(venta_id);
CREATE INDEX compra_usuario_idx ON compra(usuario_id);
CREATE INDEX compra_detalle_compra_idx ON compra_detalle(compra_id);
CREATE INDEX compra_detalle_insumo_idx ON compra_detalle(insumo_id);
CREATE INDEX lote_compra_detalle_idx ON lote(compra_detalle_id);
CREATE INDEX lote_fifo_idx ON lote(insumo_id, vence_en NULLS LAST, recibido_en) WHERE cantidad_disponible > 0;
CREATE INDEX movimiento_insumo_fecha_idx ON movimiento_inventario(insumo_id, creado_en DESC);
CREATE INDEX movimiento_lote_idx ON movimiento_inventario(lote_id);
CREATE INDEX movimiento_venta_idx ON movimiento_inventario(venta_id);
CREATE INDEX movimiento_compra_idx ON movimiento_inventario(compra_id);
CREATE INDEX movimiento_usuario_idx ON movimiento_inventario(usuario_id);
COMMIT;

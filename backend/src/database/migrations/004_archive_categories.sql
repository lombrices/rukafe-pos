-- Categorías eliminadas desde Carta. Si ningún producto suyo tiene historial,
-- la categoría se borra de verdad; si alguno estuvo en comandas o promociones,
-- queda archivada (fuera de Carta y Vender) para no romper ese historial.
ALTER TABLE categoria ADD COLUMN IF NOT EXISTS archivada_en timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'producto' AND column_name = 'archivado_en') THEN
    ALTER TABLE producto ADD COLUMN archivado_en timestamptz;
    -- Antes, eliminar dejaba inactivo al producto. Los productos de temporada
    -- también pueden estar inactivos, así que solo recuperamos los permanentes.
    UPDATE producto SET archivado_en = actualizado_en
      WHERE activo = false AND de_temporada = false;
  END IF;
END $$;
ALTER TABLE promocion ADD COLUMN IF NOT EXISTS archivada_en timestamptz;

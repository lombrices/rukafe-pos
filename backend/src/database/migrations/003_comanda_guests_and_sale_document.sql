-- Completa las columnas que faltan en bases creadas antes de los datos de
-- personas por mesa y del tipo de documento de venta.
ALTER TABLE comanda ADD COLUMN IF NOT EXISTS adultos integer;
ALTER TABLE comanda ADD COLUMN IF NOT EXISTS ninos integer;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.comanda'::regclass AND conname = 'comanda_adultos_check') THEN
    ALTER TABLE comanda ADD CONSTRAINT comanda_adultos_check CHECK (adultos > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.comanda'::regclass AND conname = 'comanda_ninos_check') THEN
    ALTER TABLE comanda ADD CONSTRAINT comanda_ninos_check CHECK (ninos >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.comanda'::regclass AND conname = 'comanda_personas') THEN
    ALTER TABLE comanda ADD CONSTRAINT comanda_personas CHECK (
      CASE WHEN modalidad = 'servir' THEN adultos IS NOT NULL AND ninos IS NOT NULL
      ELSE adultos IS NULL AND ninos IS NULL END
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typname = 'tipo_documento') THEN
    CREATE TYPE tipo_documento AS ENUM ('boleta', 'factura');
  END IF;
END $$;

ALTER TABLE venta ADD COLUMN IF NOT EXISTS tipo_documento tipo_documento NOT NULL DEFAULT 'boleta';

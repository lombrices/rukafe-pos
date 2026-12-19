-- Avisa por LISTEN/NOTIFY (canal carta_changed) cada vez que cambia algo que la API guarda
-- en memoria como la carta. Así cada API que use esta base renueva su copia al tiro, aunque
-- el cambio venga de otra API, de un script o del editor SQL. El aviso sale al confirmar la
-- transacción y PostgreSQL junta los repetidos.
CREATE OR REPLACE FUNCTION notify_carta_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('carta_changed', TG_TABLE_NAME);
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['categoria', 'linea', 'producto', 'presentacion', 'precio', 'receta_linea',
    'grupo_opcion', 'opcion', 'producto_grupo_opcion', 'opcion_receta_linea', 'promocion', 'promocion_item', 'promocion_dia']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_notify_carta', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION notify_carta_changed()', t || '_notify_carta', t);
  END LOOP;
END $$;

/** Zona horaria del local: los días y horas del Dashboard se cuentan en hora de Chile. */
export const LOCAL_TZ = 'America/Santiago';

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: LOCAL_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Fecha de hoy (YYYY-MM-DD) en hora de Chile, sin importar la zona del servidor. */
export const localToday = (now = new Date()) => dayFormat.format(now);

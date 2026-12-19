import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor, OnModuleDestroy, OnModuleInit, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import pg from 'pg';
import { finalize, type Observable } from 'rxjs';
import type { CatalogSnapshot } from './carta.repository.js';

/** Canal que avisan los triggers de la migración 005 cuando cambia una tabla de la carta. */
export const CARTA_CHANNEL = 'carta_changed';
/** Con el aviso de la base funcionando, la copia vale hasta que algo cambie; esto es solo un respaldo. */
const TTL_LISTENING_MS = 5 * 60_000;
/** Sin aviso (sin triggers o sin conexión), otra API sobre la misma base podría cambiar la carta. */
const TTL_FALLBACK_MS = 10_000;
const RECONNECT_MS = 5_000;

/**
 * Copia en memoria de la carta. Leerla cuesta un viaje a Supabase (~200 ms) y se lee al agregar
 * a una comanda, listar comandas, ver inventario y cobrar. Se descarta:
 * - al terminar cualquier escritura de esta API que toque la carta (InvalidatesCarta), y
 * - cuando PostgreSQL avisa por LISTEN/NOTIFY que otra API cambió la carta.
 * Si el aviso no funciona, la copia dura solo TTL_FALLBACK_MS.
 */
@Injectable()
export class CartaCache implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('CartaCache');
  private value?: { snapshot: CatalogSnapshot; expires: number };
  private inflight?: Promise<CatalogSnapshot>;
  /** Sube en cada invalidación: una lectura que empezó antes no puede guardar datos viejos. */
  private generation = 0;
  private listener?: pg.Client;
  private listening = false;
  private stopped = false;
  private retry?: NodeJS.Timeout;

  async get(load: () => Promise<CatalogSnapshot>): Promise<CatalogSnapshot> {
    if (this.value && this.value.expires > Date.now()) return this.value.snapshot;
    if (this.inflight) return this.inflight;
    const generation = this.generation;
    const pending = load().then((snapshot) => {
      if (generation === this.generation) {
        this.value = { snapshot, expires: Date.now() + (this.listening ? TTL_LISTENING_MS : TTL_FALLBACK_MS) };
      }
      return snapshot;
    }).finally(() => { if (this.inflight === pending) this.inflight = undefined; });
    this.inflight = pending;
    return pending;
  }

  invalidate() {
    this.generation++;
    this.value = undefined;
    this.inflight = undefined;
  }

  async onModuleInit() {
    if (process.env.CARTA_CACHE === 'off') { this.stopped = true; return; }
    await this.listen();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.retry);
    await this.listener?.end().catch(() => undefined);
  }

  private async listen() {
    if (this.stopped || !process.env.DATABASE_URL) return;
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    this.listener = client;
    const lost = (reason: string) => {
      if (this.listener !== client) return;
      this.listener = undefined;
      this.listening = false;
      this.invalidate();
      client.end().catch(() => undefined);
      if (!this.stopped) {
        this.log.warn(`Sin aviso de cambios de la carta (${reason}); reintento en ${RECONNECT_MS / 1000} s`);
        this.retry = setTimeout(() => void this.listen(), RECONNECT_MS);
      }
    };
    client.on('error', (error) => lost(error.message));
    client.on('end', () => lost('conexión cerrada'));
    client.on('notification', (message) => { if (message.channel === CARTA_CHANNEL) this.invalidate(); });
    try {
      await client.connect();
      await client.query(`LISTEN ${CARTA_CHANNEL}`);
      // Solo se confía en el aviso si los triggers existen y la conexión entrega notificaciones
      // (un pooler en modo transacción acepta LISTEN pero nunca avisa).
      const triggers = await client.query(`SELECT 1 FROM pg_proc WHERE proname = 'notify_carta_changed'`);
      const delivered = triggers.rowCount ? await this.selfTest(client) : false;
      this.listening = delivered;
      this.invalidate();
      if (delivered) this.log.log('Carta en memoria; se renueva con cada cambio');
      else this.log.warn(`Carta en memoria por ${TTL_FALLBACK_MS / 1000} s: ${triggers.rowCount ? 'la base no entrega avisos' : 'falta la migración 005 (npm run db:apply)'}`);
    } catch (error) {
      lost(error instanceof Error ? error.message : String(error));
    }
  }

  private async selfTest(client: pg.Client) {
    const token = `prueba-${process.pid}-${Date.now()}`;
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => { client.off('notification', onMessage); resolve(false); }, 3000);
      const onMessage = (message: pg.Notification) => {
        if (message.payload !== token) return;
        clearTimeout(timer);
        client.off('notification', onMessage);
        resolve(true);
      };
      client.on('notification', onMessage);
      client.query('SELECT pg_notify($1, $2)', [CARTA_CHANNEL, token]).catch(() => { clearTimeout(timer); resolve(false); });
    });
  }
}

const INVALIDATES_CARTA = 'invalidatesCarta';
/** Marca un controlador o método cuyas escrituras cambian la carta. */
export const InvalidatesCarta = () => SetMetadata(INVALIDATES_CARTA, true);

/** Descarta la copia en memoria al terminar (bien o mal) una escritura marcada con InvalidatesCarta. */
@Injectable()
export class CartaCacheInterceptor implements NestInterceptor {
  constructor(private readonly cache: CartaCache, private readonly reflector: Reflector) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const marked = this.reflector.getAllAndOverride<boolean>(INVALIDATES_CARTA, [context.getHandler(), context.getClass()]);
    const method = context.getType() === 'http' ? context.switchToHttp().getRequest<{ method: string }>().method : 'GET';
    if (!marked || method === 'GET') return next.handle();
    return next.handle().pipe(finalize(() => this.cache.invalidate()));
  }
}

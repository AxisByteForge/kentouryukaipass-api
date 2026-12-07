import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/infra/database/schemas/index';

/**
 * Conexão parada há mais tempo que isso é descartada antes do próximo uso.
 * O Neon encerra conexões ociosas (o banco suspende após ~5 min sem uso), mas
 * a Lambda congelada não percebe: a primeira consulta depois da pausa caía
 * num socket morto e respondia 500 ("Failed query"). Os timers do cliente
 * (idle_timeout) não rodam com a Lambda congelada, por isso a checagem é
 * feita aqui, pelo relógio, a cada uso.
 */
export const DB_IDLE_RESET_MS = 60_000;

const createClient = () =>
  postgres(process.env.DATABASE_URL ?? '', {
    // Lambda atende uma requisição por vez: uma conexão basta
    max: 1,
    idle_timeout: 20,
    max_lifetime: 60 * 5,
    connect_timeout: 10
  });

const createDb = (client: postgres.Sql) => drizzle(client, { schema });

export type Database = ReturnType<typeof createDb>;

let client: postgres.Sql | undefined;
let instance: Database | undefined;
let lastUsedAt = 0;

// Conexão criada no primeiro uso, não na importação: em produção a
// DATABASE_URL vem do Parameter Store (loadSecrets) e só existe depois que o
// handler começa a rodar.
export const getDb = (now: number = Date.now()): Database => {
  if (instance && client && now - lastUsedAt > DB_IDLE_RESET_MS) {
    const stale = client;
    instance = undefined;
    client = undefined;
    // Fecha sem esperar: a conexão antiga já pode estar morta
    stale.end({ timeout: 0 }).catch(() => {});
  }
  if (!instance) {
    client = createClient();
    instance = createDb(client);
  }
  lastUsedAt = now;
  return instance;
};

export const db = new Proxy({} as Database, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === 'function' ? value.bind(real) : value;
  }
});

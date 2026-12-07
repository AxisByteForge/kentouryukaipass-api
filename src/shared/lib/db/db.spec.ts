import { beforeEach, describe, expect, it, vi } from 'vitest';

const end = vi.fn().mockResolvedValue(undefined);
const postgresMock = vi.fn(() => ({ end }));
vi.mock('postgres', () => ({ default: postgresMock }));
vi.mock('drizzle-orm/postgres-js', () => ({
  drizzle: vi.fn((client: unknown) => ({ client }))
}));
vi.mock('@/infra/database/schemas/index', () => ({}));

describe('getDb', () => {
  beforeEach(() => {
    vi.resetModules();
    postgresMock.mockClear();
    end.mockClear();
  });

  it('reaproveita a conexão em uso contínuo', async () => {
    const { getDb } = await import('./index');
    const first = getDb(1_000);
    const second = getDb(30_000);
    expect(second).toBe(first);
    expect(postgresMock).toHaveBeenCalledTimes(1);
  });

  it('descarta a conexão parada há mais de 1 minuto (Neon já a encerrou)', async () => {
    const { getDb, DB_IDLE_RESET_MS } = await import('./index');
    const first = getDb(1_000);
    const second = getDb(1_000 + DB_IDLE_RESET_MS + 1);
    expect(second).not.toBe(first);
    expect(postgresMock).toHaveBeenCalledTimes(2);
    expect(end).toHaveBeenCalledWith({ timeout: 0 });
  });
});

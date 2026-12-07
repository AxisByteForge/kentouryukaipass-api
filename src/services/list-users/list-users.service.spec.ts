import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listUsers } from './list-users.service';
import { findUsers } from '@/infra/database/repository/user/user-db.service';
import { getAdminScope } from '@/services/admin-scope/admin-scope.service';
import { right } from '@/shared/types/either';
import type { AdminScope } from '@/shared/utils/adminScope';

vi.mock('@/shared/lib/db', () => ({ db: {} }));
vi.mock('@/infra/database/repository/user/user-db.service');
vi.mock('@/services/admin-scope/admin-scope.service');

const president: AdminScope = {
  adminId: 'admin-1',
  role: 'president',
  email: 'presidente@example.com',
  dojoIds: []
};
const sensei: AdminScope = {
  adminId: 'admin-2',
  role: 'sensei',
  email: 'sensei@example.com',
  dojoIds: ['dojo-a']
};

const base = {
  name: 'Ana',
  lastName: 'Souza',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

describe('ListUsers Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAdminScope).mockResolvedValue(right(president));
  });

  it('presidente: repassa os filtros e vê todos os dojos', async () => {
    vi.mocked(findUsers).mockResolvedValue({ data: [], total: 0 });

    const result = await listUsers({
      adminId: 'admin-1',
      status: 'approved',
      search: 'ana',
      rank: 'Verde',
      card: 'expired',
      limit: 20,
      offset: 40
    });

    expect(findUsers).toHaveBeenCalledWith({
      status: 'approved',
      search: 'ana',
      rank: 'Verde',
      card: 'expired',
      limit: 20,
      offset: 40,
      scopeDojoIds: undefined
    });
    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value).toMatchObject({ total: 0, limit: 20, offset: 40 });
    }
  });

  it('sensei: a consulta fica presa aos dojos dele', async () => {
    vi.mocked(getAdminScope).mockResolvedValue(right(sensei));
    vi.mocked(findUsers).mockResolvedValue({ data: [], total: 0 });

    await listUsers({ adminId: 'admin-2', limit: 20, offset: 0 });

    expect(findUsers).toHaveBeenCalledWith(
      expect.objectContaining({ scopeDojoIds: ['dojo-a'] })
    );
  });

  it('sensei: filtrar por dojo de outro sensei é recusado (403)', async () => {
    vi.mocked(getAdminScope).mockResolvedValue(right(sensei));

    const result = await listUsers({
      adminId: 'admin-2',
      dojoId: 'dojo-x',
      limit: 20,
      offset: 0
    });

    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) expect(result.value.statusCode).toBe(403);
    expect(findUsers).not.toHaveBeenCalled();
  });

  it('adds the card validity to each user', async () => {
    vi.mocked(findUsers).mockResolvedValue({
      total: 2,
      data: [
        {
          ...base,
          id: 'u1',
          email: 'a@x.com',
          status: 'approved',
          paymentDetails: {
            alreadyPaid: true,
            status: 'approved',
            paidAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }
        },
        { ...base, id: 'u2', email: 'b@x.com', status: 'revoked' }
      ]
    });

    const result = await listUsers({
      adminId: 'admin-1',
      limit: 20,
      offset: 0
    });

    expect(result.isRight()).toBe(true);
    if (result.isRight()) {
      expect(result.value.users.map((u) => u.validity.reason)).toEqual([
        'valid',
        'revoked'
      ]);
    }
  });
});

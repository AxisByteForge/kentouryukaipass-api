import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findAdminById } from '@/infra/database/repository/admins/admins-db.service';
import {
  createDojo,
  findDojoById,
  findDojoByName,
  listDojos,
  updateDojo
} from '@/infra/database/repository/dojos/dojos-db.service';
import { requirePresident } from '@/services/admin-scope/admin-scope.service';
import { left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import type { AdminScope } from '@/shared/utils/adminScope';
import {
  createDojoAsPresident,
  listPublicDojos,
  updateDojoAsPresident
} from './dojos.service';

vi.mock('@/shared/lib/db', () => ({ db: {} }));
vi.mock('@/infra/database/repository/admins/admins-db.service');
vi.mock('@/infra/database/repository/dojos/dojos-db.service');
vi.mock('@/services/admin-scope/admin-scope.service');

const dojo = {
  id: 'dojo-1',
  name: 'Puro Impacto',
  city: 'São Paulo/SP',
  isHeadquarters: true,
  senseis: [{ id: 'admin-1', name: 'Jeovaldo Barreto' }],
  practitioners: 12
};
const denied = left<Failure, AdminScope>({
  reason: 'Only the president can do this',
  statusCode: 403
});

describe('Dojos Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requirePresident).mockResolvedValue(
      right({ adminId: 'p', role: 'president', email: 'p@x.com', dojoIds: [] })
    );
  });

  it('lista pública não expõe senseis nem contagem', async () => {
    vi.mocked(listDojos).mockResolvedValue([dojo]);
    const result = await listPublicDojos();
    if (result.isRight()) {
      expect(result.value.dojos).toEqual([
        {
          id: 'dojo-1',
          name: 'Puro Impacto',
          city: 'São Paulo/SP',
          isHeadquarters: true
        }
      ]);
    }
  });

  it('só o presidente cria dojo', async () => {
    vi.mocked(requirePresident).mockResolvedValue(denied);
    const result = await createDojoAsPresident({
      adminId: 's',
      name: 'Novo',
      city: 'Taubaté/SP'
    });
    if (result.isLeft()) expect(result.value.statusCode).toBe(403);
    expect(createDojo).not.toHaveBeenCalled();
  });

  it('não deixa dois dojos com o mesmo nome (409)', async () => {
    vi.mocked(findDojoByName).mockResolvedValue(dojo);
    const result = await createDojoAsPresident({
      adminId: 'p',
      name: 'puro impacto',
      city: 'São Paulo/SP'
    });
    if (result.isLeft()) expect(result.value.statusCode).toBe(409);
  });

  it('cria o dojo com mais de um sensei (sem repetir)', async () => {
    vi.mocked(findDojoByName).mockResolvedValue(null);
    vi.mocked(findAdminById).mockResolvedValue({
      id: 'admin-9',
      name: 'Marcos',
      lastName: 'Tanaka',
      email: 'm@x.com',
      cpf: '',
      phone: '',
      role: 'sensei',
      createdAt: ''
    });
    vi.mocked(createDojo).mockResolvedValue('dojo-2');
    vi.mocked(findDojoById).mockResolvedValue({ ...dojo, id: 'dojo-2' });

    const result = await createDojoAsPresident({
      adminId: 'p',
      name: 'Dojo Novo',
      city: 'Taubaté/SP',
      senseiIds: ['admin-9', 'admin-8', 'admin-9']
    });
    expect(result.isRight()).toBe(true);
    expect(createDojo).toHaveBeenCalledWith(
      expect.objectContaining({ senseiIds: ['admin-9', 'admin-8'] })
    );
  });

  it('sensei inexistente é recusado (404)', async () => {
    vi.mocked(findDojoByName).mockResolvedValue(null);
    vi.mocked(findAdminById).mockResolvedValue(null);
    const result = await createDojoAsPresident({
      adminId: 'p',
      name: 'Dojo Novo',
      city: 'Taubaté/SP',
      senseiIds: ['nao-existe']
    });
    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) expect(result.value.statusCode).toBe(404);
    expect(createDojo).not.toHaveBeenCalled();
  });

  it('lista vazia tira todos os senseis (o dojo fica com o presidente)', async () => {
    vi.mocked(findDojoById).mockResolvedValue(dojo);
    await updateDojoAsPresident({
      adminId: 'p',
      dojoId: 'dojo-1',
      senseiIds: []
    });
    expect(updateDojo).toHaveBeenCalledWith(
      'dojo-1',
      expect.objectContaining({ senseiIds: [] })
    );
  });

  it('editar só o nome não mexe nos senseis', async () => {
    vi.mocked(findDojoById).mockResolvedValue(dojo);
    await updateDojoAsPresident({
      adminId: 'p',
      dojoId: 'dojo-1',
      name: 'Puro Impacto Matriz'
    });
    expect(updateDojo).toHaveBeenCalledWith(
      'dojo-1',
      expect.objectContaining({ senseiIds: undefined })
    );
  });
});

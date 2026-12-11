import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findAdminById } from '@/infra/database/repository/admins/admins-db.service';
import {
  createDojo,
  findDojoById,
  findDojoByName,
  listDojos,
  softDeleteDojo,
  updateDojo
} from '@/infra/database/repository/dojos/dojos-db.service';
import { requireAdminRole } from '@/services/admin-scope/admin-scope.service';
import { left, right } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import type { AdminScope } from '@/shared/utils/adminScope';
import {
  createDojoAsAdmin,
  deleteDojoAsAdmin,
  listPublicDojos,
  updateDojoAsAdmin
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
  zipCode: '01310100',
  street: 'Avenida Paulista',
  number: '1000',
  complement: null,
  neighborhood: 'Bela Vista',
  senseis: [{ id: 'admin-1', name: 'Jeovaldo Barreto' }],
  practitioners: 12
};
const address = {
  zipCode: '12010000',
  street: 'Rua das Flores',
  number: '45',
  neighborhood: 'Centro'
};
const denied = left<Failure, AdminScope>({
  reason: 'Only an admin can do this',
  statusCode: 403
});

describe('Dojos Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdminRole).mockResolvedValue(
      right({ adminId: 'p', role: 'admin', email: 'p@x.com', dojoIds: [] })
    );
  });

  it('lista pública expõe só id e nome dos senseis, sem contagem', async () => {
    vi.mocked(listDojos).mockResolvedValue([dojo]);
    const result = await listPublicDojos();
    if (result.isRight()) {
      expect(result.value.dojos).toEqual([
        {
          id: 'dojo-1',
          name: 'Puro Impacto',
          city: 'São Paulo/SP',
          isHeadquarters: true,
          senseis: [{ id: 'admin-1', name: 'Jeovaldo Barreto' }]
        }
      ]);
    }
  });

  it('só o admin cria dojo', async () => {
    vi.mocked(requireAdminRole).mockResolvedValue(denied);
    const result = await createDojoAsAdmin({
      adminId: 's',
      name: 'Novo',
      city: 'Taubaté/SP',
      ...address
    });
    if (result.isLeft()) expect(result.value.statusCode).toBe(403);
    expect(createDojo).not.toHaveBeenCalled();
  });

  it('não deixa dois dojos com o mesmo nome (409)', async () => {
    vi.mocked(findDojoByName).mockResolvedValue(dojo);
    const result = await createDojoAsAdmin({
      adminId: 'p',
      name: 'puro impacto',
      city: 'São Paulo/SP',
      ...address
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

    const result = await createDojoAsAdmin({
      adminId: 'p',
      name: 'Dojo Novo',
      city: 'Taubaté/SP',
      senseiIds: ['admin-9', 'admin-8', 'admin-9'],
      ...address
    });
    expect(result.isRight()).toBe(true);
    expect(createDojo).toHaveBeenCalledWith(
      expect.objectContaining({ senseiIds: ['admin-9', 'admin-8'] })
    );
  });

  it('admin não entra como sensei de dojo (já vê todos) → 422', async () => {
    vi.mocked(findDojoByName).mockResolvedValue(null);
    vi.mocked(findAdminById).mockResolvedValue({
      id: 'admin-1',
      name: 'Jeovaldo',
      lastName: 'Barreto',
      email: 'j@x.com',
      cpf: '',
      phone: '',
      role: 'admin',
      createdAt: ''
    });
    const result = await createDojoAsAdmin({
      adminId: 'p',
      name: 'Dojo Novo',
      city: 'Taubaté/SP',
      senseiIds: ['admin-1'],
      ...address
    });
    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) expect(result.value.statusCode).toBe(422);
    expect(createDojo).not.toHaveBeenCalled();
  });

  it('sensei inexistente é recusado (404)', async () => {
    vi.mocked(findDojoByName).mockResolvedValue(null);
    vi.mocked(findAdminById).mockResolvedValue(null);
    const result = await createDojoAsAdmin({
      adminId: 'p',
      name: 'Dojo Novo',
      city: 'Taubaté/SP',
      senseiIds: ['nao-existe'],
      ...address
    });
    expect(result.isLeft()).toBe(true);
    if (result.isLeft()) expect(result.value.statusCode).toBe(404);
    expect(createDojo).not.toHaveBeenCalled();
  });

  it('lista vazia tira todos os senseis (o dojo fica com o admin)', async () => {
    vi.mocked(findDojoById).mockResolvedValue(dojo);
    await updateDojoAsAdmin({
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
    await updateDojoAsAdmin({
      adminId: 'p',
      dojoId: 'dojo-1',
      name: 'Puro Impacto Matriz'
    });
    expect(updateDojo).toHaveBeenCalledWith(
      'dojo-1',
      expect.objectContaining({ senseiIds: undefined })
    );
  });

  it('guarda o endereço completo; complemento vazio vira nulo', async () => {
    vi.mocked(findDojoByName).mockResolvedValue(null);
    vi.mocked(createDojo).mockResolvedValue('dojo-3');
    vi.mocked(findDojoById).mockResolvedValue({ ...dojo, id: 'dojo-3' });
    await createDojoAsAdmin({
      adminId: 'p',
      name: 'Dojo Novo',
      city: 'Taubaté/SP',
      ...address,
      complement: ''
    });
    expect(createDojo).toHaveBeenCalledWith(
      expect.objectContaining({ ...address, complement: null })
    );
  });

  it('editar sem endereço não apaga o endereço salvo', async () => {
    vi.mocked(findDojoById).mockResolvedValue(dojo);
    await updateDojoAsAdmin({ adminId: 'p', dojoId: 'dojo-1', name: 'Novo' });
    expect(updateDojo).toHaveBeenCalledWith(
      'dojo-1',
      expect.objectContaining({
        zipCode: undefined,
        street: undefined,
        complement: undefined
      })
    );
  });

  describe('exclusão lógica', () => {
    it('só o admin apaga (403)', async () => {
      vi.mocked(requireAdminRole).mockResolvedValue(denied);
      const result = await deleteDojoAsAdmin({ adminId: 's', dojoId: 'd' });
      if (result.isLeft()) expect(result.value.statusCode).toBe(403);
      expect(softDeleteDojo).not.toHaveBeenCalled();
    });

    it('dojo inexistente ou já apagado (404)', async () => {
      vi.mocked(findDojoById).mockResolvedValue(null);
      const result = await deleteDojoAsAdmin({ adminId: 'p', dojoId: 'x' });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(404);
      expect(softDeleteDojo).not.toHaveBeenCalled();
    });

    it('a matriz não pode ser apagada (422)', async () => {
      vi.mocked(findDojoById).mockResolvedValue(dojo);
      const result = await deleteDojoAsAdmin({
        adminId: 'p',
        dojoId: 'dojo-1'
      });
      expect(result.isLeft()).toBe(true);
      if (result.isLeft()) expect(result.value.statusCode).toBe(422);
      expect(softDeleteDojo).not.toHaveBeenCalled();
    });

    it('apaga só logicamente um dojo comum', async () => {
      vi.mocked(findDojoById).mockResolvedValue({
        ...dojo,
        id: 'dojo-2',
        isHeadquarters: false
      });
      const result = await deleteDojoAsAdmin({
        adminId: 'p',
        dojoId: 'dojo-2'
      });
      expect(result.isRight()).toBe(true);
      expect(softDeleteDojo).toHaveBeenCalledWith('dojo-2');
    });
  });
});

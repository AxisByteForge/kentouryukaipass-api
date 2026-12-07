import { describe, expect, it } from 'vitest';
import {
  type AdminScope,
  canSeeUser,
  reviewDenial,
  visibleDojoIds
} from './adminScope';

const president: AdminScope = {
  adminId: 'p',
  role: 'president',
  email: 'presidente@example.com',
  dojoIds: []
};
const sensei: AdminScope = {
  adminId: 's',
  role: 'sensei',
  email: 'sensei@example.com',
  cpf: '529.982.247-25',
  dojoIds: ['dojo-a', 'dojo-b']
};
const student = {
  dojoId: 'dojo-a',
  rank: 'Verde',
  email: 'aluno@example.com',
  cpf: '11144477735'
};

describe('adminScope', () => {
  it('presidente vê e decide qualquer um, inclusive sem dojo e faixa preta', () => {
    expect(visibleDojoIds(president)).toBeUndefined();
    expect(canSeeUser(president, { dojoId: null })).toBe(true);
    expect(reviewDenial(president, { ...student, rank: 'Preta' })).toBeNull();
  });

  it('sensei vê só os dojos em que é responsável (pode ter mais de um)', () => {
    expect(visibleDojoIds(sensei)).toEqual(['dojo-a', 'dojo-b']);
    expect(canSeeUser(sensei, { dojoId: 'dojo-b' })).toBe(true);
    expect(canSeeUser(sensei, { dojoId: 'dojo-x' })).toBe(false);
    expect(canSeeUser(sensei, { dojoId: null })).toBe(false);
  });

  it('sensei aprova faixa colorida do dojo dele', () => {
    expect(reviewDenial(sensei, student)).toBeNull();
  });

  it('sensei não decide aluno de outro dojo', () => {
    expect(reviewDenial(sensei, { ...student, dojoId: 'dojo-x' })).toBe(
      'not_your_dojo'
    );
  });

  it('faixa preta só o presidente', () => {
    expect(reviewDenial(sensei, { ...student, rank: 'Preta' })).toBe(
      'black_belt'
    );
  });

  it('sensei não aprova o próprio cadastro (mesmo e-mail ou mesmo CPF)', () => {
    expect(
      reviewDenial(sensei, { ...student, email: 'SENSEI@example.com' })
    ).toBe('own_profile');
    expect(reviewDenial(sensei, { ...student, cpf: '52998224725' })).toBe(
      'own_profile'
    );
  });
});

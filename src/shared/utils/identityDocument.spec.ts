import { describe, expect, it } from 'vitest';
import { documentKeyFor, isOwnDocumentKey } from './identityDocument';

const USER = '8357de91-5f58-45ba-927a-6d921644d00a';
const OTHER = 'efc77d4f-530d-458c-96eb-5d5ea92a72d0';

describe('identityDocument', () => {
  it('gera chave única dentro da pasta do usuário', () => {
    const a = documentKeyFor(USER);
    const b = documentKeyFor(USER);
    expect(a).not.toBe(b);
    expect(a.startsWith(`documents/${USER}/`)).toBe(true);
    expect(isOwnDocumentKey(a, USER)).toBe(true);
  });

  it('recusa chave de outro usuário ou fora do padrão', () => {
    expect(isOwnDocumentKey(documentKeyFor(OTHER), USER)).toBe(false);
    expect(isOwnDocumentKey(`documents/${USER}/../${OTHER}/x.jpg`, USER)).toBe(
      false
    );
    expect(isOwnDocumentKey(`users/${USER}/foto.jpg`, USER)).toBe(false);
    expect(isOwnDocumentKey('', USER)).toBe(false);
  });
});

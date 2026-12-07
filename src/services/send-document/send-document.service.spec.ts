import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/infra/storage/s3.service', () => ({
  getPresignedPutUrl: vi.fn()
}));

import { getPresignedPutUrl } from '@/infra/storage/s3.service';
import { sendDocument } from './send-document.service';

const USER = '8357de91-5f58-45ba-927a-6d921644d00a';

describe('sendDocument', () => {
  beforeEach(() => vi.clearAllMocks());

  it('gera chave na pasta do usuário e URL de envio de 15 min', async () => {
    vi.mocked(getPresignedPutUrl).mockResolvedValue('https://signed');
    const result = await sendDocument({ userId: USER, bucketName: 'docs' });

    expect(result.isRight()).toBe(true);
    const value = result.value as { documentKey: string; uploadUrl: string };
    expect(value.uploadUrl).toBe('https://signed');
    expect(value.documentKey).toMatch(
      new RegExp(`^documents/${USER}/[0-9a-f-]{36}\\.jpg$`)
    );
    expect(getPresignedPutUrl).toHaveBeenCalledWith(
      value.documentKey,
      'docs',
      900
    );
  });

  it('falha fechado sem bucket configurado', async () => {
    const previous = process.env.DOCUMENT_BUCKET_NAME;
    delete process.env.DOCUMENT_BUCKET_NAME;
    const result = await sendDocument({ userId: USER });
    process.env.DOCUMENT_BUCKET_NAME = previous;

    expect(result.isLeft()).toBe(true);
    expect(getPresignedPutUrl).not.toHaveBeenCalled();
  });
});

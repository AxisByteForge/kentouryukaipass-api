import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const region = process.env.REGION ?? '';

// WHEN_REQUIRED: sem isso o SDK (>= 3.729) assina a URL pré-assinada com o
// CRC32 de um corpo vazio (x-amz-checksum-crc32=AAAAAA==) e o S3 rejeita o
// upload real do navegador por divergência de checksum.
export const s3Client = new S3Client({
  region,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED'
});

export const getPresignedUploadUrl = async (
  key: string,
  bucketName: string
): Promise<{ photoUrl: string; uploadUrl: string }> => {
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: 'image/jpeg'
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
  const photoUrl = `https://${bucketName}.s3.amazonaws.com/${key}`;

  return { photoUrl, uploadUrl };
};

/** URL de envio (PUT, image/jpeg) para um objeto privado: só devolve a URL. */
export const getPresignedPutUrl = async (
  key: string,
  bucketName: string,
  expiresIn = 900
): Promise<string> =>
  getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: 'image/jpeg'
    }),
    { expiresIn }
  );

/** URL temporária de leitura de um objeto privado (ex.: documento p/ admin). */
export const getPresignedGetUrl = async (
  key: string,
  bucketName: string,
  expiresIn = 900
): Promise<string> =>
  getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: bucketName, Key: key }),
    { expiresIn }
  );

export const objectExists = async (
  key: string,
  bucketName: string
): Promise<boolean> => {
  try {
    await s3Client.send(
      new HeadObjectCommand({ Bucket: bucketName, Key: key })
    );
    return true;
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })
      .$metadata?.httpStatusCode;
    if (status === 404 || (error as Error).name === 'NotFound') return false;
    throw error;
  }
};

export const deleteObject = async (
  key: string,
  bucketName: string
): Promise<void> => {
  await s3Client.send(
    new DeleteObjectCommand({ Bucket: bucketName, Key: key })
  );
};

export interface StoredObject {
  key: string;
  lastModified: Date;
}

/** Lista todos os objetos de um prefixo (pagina de 1000 em 1000). */
export const listObjects = async (
  bucketName: string,
  prefix: string
): Promise<StoredObject[]> => {
  const objects: StoredObject[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken
      })
    );
    for (const item of page.Contents ?? []) {
      if (item.Key && item.LastModified) {
        objects.push({ key: item.Key, lastModified: item.LastModified });
      }
    }
    continuationToken = page.IsTruncated
      ? page.NextContinuationToken
      : undefined;
  } while (continuationToken);
  return objects;
};

/** Apaga objetos em lotes de até 1000 (limite do S3). Retorna quantos. */
export const deleteObjects = async (
  bucketName: string,
  keys: string[]
): Promise<number> => {
  let deleted = 0;
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    const result = await s3Client.send(
      new DeleteObjectsCommand({
        Bucket: bucketName,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true }
      })
    );
    deleted += batch.length - (result.Errors?.length ?? 0);
  }
  return deleted;
};

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { verifyToken } from '@/infra/jwt/jwt.service';
import { sendDocument as sendDocumentService } from '@/services/send-document/send-document.service';
import type { RequestHeaders } from '@/shared/types/headers.type';

export const sendDocument = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  const headers = event.headers as Partial<RequestHeaders>;
  const tokenResult = verifyToken(
    headers.Authorization ?? headers.authorization ?? ''
  );

  if (tokenResult.isLeft()) {
    const { reason, statusCode } = tokenResult.value;
    return { statusCode, body: JSON.stringify({ message: reason }) };
  }

  const result = await sendDocumentService({ userId: tokenResult.value.id });

  if (result.isLeft()) {
    const { reason, statusCode } = result.value;
    return { statusCode, body: JSON.stringify({ message: reason }) };
  }

  return { statusCode: 201, body: JSON.stringify(result.value) };
};

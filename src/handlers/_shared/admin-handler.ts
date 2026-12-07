import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { verifyToken } from '@/infra/jwt/jwt.service';
import type { Either } from '@/shared/types/either';
import type { Failure } from '@/shared/types/failure.type';
import type { RequestHeaders } from '@/shared/types/headers.type';
import { mapZodErrorToFailure } from '@/shared/utils/map-error-to-failure';

export const jsonResponse = (
  statusCode: number,
  body: unknown
): APIGatewayProxyResult => ({ statusCode, body: JSON.stringify(body) });

/**
 * Esqueleto dos handlers de admin: confere o token (precisa ser admin),
 * traduz Either e ZodError em resposta HTTP. A permissão fina (presidente,
 * dojos do sensei) é decidida no service, lendo o banco.
 */
export const adminHandler =
  <T>(
    run: (
      event: APIGatewayProxyEvent,
      adminId: string
    ) => Promise<Either<Failure, T>>,
    successStatus = 200
  ) =>
  async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const headers = event.headers as Partial<RequestHeaders>;
      const token = verifyToken(
        headers.Authorization ?? headers.authorization ?? ''
      );
      if (token.isLeft()) {
        const { reason, statusCode } = token.value;
        return jsonResponse(statusCode, { message: reason });
      }
      if (!token.value.isAdmin) {
        return jsonResponse(403, { message: 'Administrator required' });
      }

      const result = await run(event, token.value.id);
      if (result.isLeft()) {
        const { reason, statusCode } = result.value;
        return jsonResponse(statusCode, { message: reason });
      }
      return jsonResponse(successStatus, result.value);
    } catch (error) {
      if (error instanceof z.ZodError) {
        const failure = mapZodErrorToFailure(error);
        return jsonResponse(failure.statusCode, { message: failure.reason });
      }
      throw error;
    }
  };

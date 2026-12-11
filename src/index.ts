import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
  Context
} from 'aws-lambda';
import { loadSecrets } from '@/infra/secrets/load-secrets';
import { logger } from '@/shared/utils/logger';
import { approveUser } from './handlers/approve-user';
import { authenticate } from './handlers/authenticate';
import { createProfile } from './handlers/create-profile';
import { createUser } from './handlers/create-user';

import { mercadoPagoWebhook } from './handlers/webhook';
import { payCard } from './handlers/pay-card';

import { sendPhoto } from './handlers/send-photo';
import { sendDocument } from './handlers/send-document';

import { signinUser } from './handlers/signin';
import { refreshToken } from './handlers/refresh-token';
import { listPendingUsers } from './handlers/list-pending-users';
import { getMe } from './handlers/get-me';
import { validateCard } from './handlers/validate-card';
import { mercadoPagoReturn } from './handlers/mercado-pago-return';
import { listUsers } from './handlers/list-users';
import { removeUser } from './handlers/remove-user';
import { setCardStatus } from './handlers/set-card-status';
import { isDailyCleanupEvent, runDailyCleanup } from './handlers/daily-cleanup';
import {
  createDojo,
  deleteDojo,
  listDojosAdmin,
  listDojosPublic,
  updateDojo
} from './handlers/dojos';
import {
  adminMe,
  createAdminMember,
  deleteAdminMember,
  listAdminTeam,
  senseiPhotoUpload,
  updateAdminMember
} from './handlers/admin-team';

export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  // Segredos do Parameter Store → process.env (uma vez por instância).
  // Precisa vir antes de qualquer acesso a banco, JWT, Resend ou Mercado Pago.
  try {
    await loadSecrets();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'loadSecrets');
    return {
      statusCode: 500,
      body: JSON.stringify({ message: 'internal server error' })
    };
  }

  // Agendamento diário (EventBridge), não é requisição HTTP
  if (isDailyCleanupEvent(event)) {
    const summary = await runDailyCleanup();
    return { statusCode: 200, body: JSON.stringify(summary) };
  }

  const routes: any = {
    GET: {
      '/api/v1/admins/users/pending': listPendingUsers,
      '/api/v1/admins/users': listUsers,
      '/api/v1/admins/me': adminMe,
      '/api/v1/admins/dojos': listDojosAdmin,
      '/api/v1/admins/team': listAdminTeam,
      '/api/v1/dojos': listDojosPublic,
      '/api/v1/users/me': getMe,
      '/api/v1/cards/validate': validateCard,
      '/api/v1/mercado-pago/return': mercadoPagoReturn
    },
    POST: {
      '/api/v1/admins/approve': approveUser,
      '/api/v1/admins/users/card-status': setCardStatus,
      '/api/v1/admins/users/delete': removeUser,
      '/api/v1/admins/dojos': createDojo,
      '/api/v1/admins/dojos/update': updateDojo,
      '/api/v1/admins/dojos/delete': deleteDojo,
      '/api/v1/admins/team': createAdminMember,
      '/api/v1/admins/team/update': updateAdminMember,
      '/api/v1/admins/team/photo': senseiPhotoUpload,
      '/api/v1/admins/team/delete': deleteAdminMember,
      '/api/v1/users/signup': createUser,
      '/api/v1/users/signin': signinUser,
      '/api/v1/users/profile': createProfile,
      '/api/v1/users/profile/photo': sendPhoto,
      '/api/v1/users/profile/document': sendDocument,
      '/api/v1/users/auth': authenticate,
      '/api/v1/users/refresh-token': refreshToken,
      '/api/v1/users/pay-card': payCard,
      '/api/v1/mercado-pago/webhook': mercadoPagoWebhook
    }
  };

  try {
    // HTTP API com stage nomeado entrega o path com o prefixo do stage
    // (/kentouryukaipass-api/api/v1/...); a tabela de rotas não tem esse prefixo.
    const stage = event.requestContext?.stage;
    const stagePrefix = stage && stage !== '$default' ? `/${stage}` : '';
    const path =
      stagePrefix && event.path.startsWith(`${stagePrefix}/`)
        ? event.path.slice(stagePrefix.length)
        : event.path;

    // Preflight CORS: a rota catch-all $default encaminha o OPTIONS para cá.
    // O API Gateway injeta os headers CORS; basta responder 2xx.
    if (event.httpMethod === 'OPTIONS') {
      return { statusCode: 204, body: '' };
    }

    const handlerFn = routes[event.httpMethod]?.[path];

    if (handlerFn) {
      const task = handlerFn(event);

      const timeout = new Promise<APIGatewayProxyResult>((resolve) => {
        setTimeout(
          () => {
            resolve({
              statusCode: 408,
              body: JSON.stringify({ message: 'timeout' })
            });
          },
          Math.max(0, context.getRemainingTimeInMillis() - 2000)
        );
      });

      const response = await Promise.race([task, timeout]);
      logger(event, response as any);
      return response;
    }

    return {
      statusCode: 404,
      body: JSON.stringify({ message: 'router not found' })
    };
  } catch (error) {
    // Only unexpected runtime errors reach here
    // All business logic errors are handled as Either returns in handlers.
    // A mensagem interna (ex.: SQL de "Failed query") não vai para o cliente;
    // a causa do banco (código e texto do Postgres) vai só para o log.
    const cause = (error as { cause?: { code?: string; message?: string } })
      ?.cause;
    if (cause) {
      console.error('[handler] causa:', cause.code ?? '', cause.message ?? '');
    }
    const response = {
      statusCode: 500,
      body: JSON.stringify({ message: 'internal server error' })
    };
    logger(event, response, error);
    return response;
  }
};

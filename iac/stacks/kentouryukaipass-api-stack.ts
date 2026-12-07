import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53Targets from 'aws-cdk-lib/aws-route53-targets';
import { Construct } from 'constructs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SECRETS_PATH } from '../secrets';

const SERVICE_NAME = 'kentouryukaipass-api';
const REGION = 'us-east-1';

// Zona DNS do domínio (Route 53; registro no registro.br). A API fica em
// api.pass.<domínio>, mapeada na raiz (sem o stage no caminho).
const HOSTED_ZONE = {
  hostedZoneId: 'Z05944221UW8CNRHZNKRX',
  zoneName: 'kentouryukai.com.br'
};
const API_DOMAIN = 'api.pass.kentouryukai.com.br';

export class KentouryukaipassApiStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const photoBucketName = process.env.PROFILE_BUCKET_NAME;
    if (!photoBucketName) {
      throw new Error('PROFILE_BUCKET_NAME vazio no .env');
    }

    // IAM Role para a Lambda. Logs vêm da AWSLambdaBasicExecutionRole; fora
    // isso, só o bucket de fotos e só o que o código usa (s3.service.ts):
    // PutObject (URL pré-assinada), ListBucket e DeleteObject (limpeza diária).
    const lambdaRole = new iam.Role(this, 'ProxyLambdaRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'Lambda execution role for Kentouryukai Pass API',
      roleName: `${SERVICE_NAME}-role`,
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          'service-role/AWSLambdaBasicExecutionRole'
        )
      ]
    });

    lambdaRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:PutObject', 's3:DeleteObject'],
        resources: [`arn:aws:s3:::${photoBucketName}/*`]
      })
    );
    lambdaRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:ListBucket'],
        resources: [`arn:aws:s3:::${photoBucketName}`]
      })
    );

    const logGroup = new logs.LogGroup(this, 'ProxyLambdaLogGroup', {
      logGroupName: `/aws/lambda/${SERVICE_NAME}`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    // Origens do site (CORS da API e do upload de documentos). WEB_ORIGIN
    // aceita várias, separadas por vírgula.
    const webOrigins = (process.env.WEB_ORIGIN || 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);

    // Documentos com CPF (RG/CNH) enviados no cadastro: bucket PRIVADO
    // (nada público; leitura só por link temporário que a API gera para o
    // admin). O documento é apagado quando o admin decide; a expiração de
    // 90 dias é rede de segurança. Ver src/shared/utils/identityDocument.ts
    const documentBucket = new s3.Bucket(this, 'IdentityDocumentsBucket', {
      bucketName: `${SERVICE_NAME}-documents-${this.account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: false,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.PUT],
          allowedOrigins: webOrigins,
          allowedHeaders: ['*'],
          maxAge: 3000
        }
      ],
      lifecycleRules: [
        { id: 'expira-documentos', expiration: cdk.Duration.days(90) }
      ]
    });
    documentBucket.grantPut(lambdaRole);
    documentBucket.grantRead(lambdaRole);
    documentBucket.grantDelete(lambdaRole);

    // Segredos: lidos do Parameter Store em SECRETS_PATH (ver iac/secrets.ts).
    // Leitura só desse caminho; a chave KMS padrão aws/ssm já autoriza a
    // decriptação via SSM para quem pode ler o parâmetro.
    const secretsPathArn = `arn:aws:ssm:${this.region}:${this.account}:parameter${SECRETS_PATH.replace(/\/$/, '')}`;
    lambdaRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParametersByPath'],
        resources: [secretsPathArn, `${secretsPathArn}/*`]
      })
    );

    // Só configuração NÃO secreta (aparece no console e no CloudFormation).
    // Segredo novo vai em iac/secrets.ts, nunca aqui. A AWS limita o total a
    // 4 KB; não volte a pôr STAGE, SERVICE, VERSION, PORT, ACCOUNT_ID ou
    // MERCADO_PAGO_PUBLIC_KEY (nunca usadas).
    const environment: Record<string, string> = {
      NODE_ENV: process.env.NODE_ENV || 'dev',
      REGION: process.env.REGION || REGION,
      SECRETS_PATH,
      // JWT (configuração; as chaves são segredo)
      TOKEN_PREFIX: process.env.TOKEN_PREFIX || '',
      JWT_EXPIRATION: process.env.JWT_EXPIRATION || '',
      JWT_REFRESH_TOKEN_EXPIRATION:
        process.env.JWT_REFRESH_TOKEN_EXPIRATION || '',
      // Email
      RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || '',
      // S3
      PROFILE_BUCKET_NAME: process.env.PROFILE_BUCKET_NAME || '',
      DOCUMENT_BUCKET_NAME: documentBucket.bucketName,
      // Mercado Pago
      MERCADO_PAGO_WEBHOOK_URL: process.env.MERCADO_PAGO_WEBHOOK_URL || '',
      // Anuidade (R$) e prazo do desconto (MM-DD). Vazio = valor padrão do
      // código. Ver src/shared/lib/config/pricing.ts
      PRICE_COLORED: process.env.PRICE_COLORED || '',
      PRICE_COLORED_DISCOUNT: process.env.PRICE_COLORED_DISCOUNT || '',
      PRICE_BLACK: process.env.PRICE_BLACK || '',
      PRICE_BLACK_DISCOUNT: process.env.PRICE_BLACK_DISCOUNT || '',
      DISCOUNT_DEADLINE: process.env.DISCOUNT_DEADLINE || '',
      // Site (retorno do checkout do Mercado Pago)
      WEB_APP_URL: process.env.WEB_APP_URL || '',
      // TEMPORÁRIO (fase de testes): para quem valem os códigos de login
      // fixos. Os códigos em si são segredo (iac/secrets.ts); sem eles, o
      // recurso fica desligado. Ver src/shared/utils/testLogin.ts
      TEST_LOGIN_EMAILS: process.env.TEST_LOGIN_EMAILS || '',
      TEST_ADMIN_LOGIN_EMAILS: process.env.TEST_ADMIN_LOGIN_EMAILS || ''
    };

    const proxyFunction = new lambda.Function(this, 'ProxyFunction', {
      functionName: SERVICE_NAME,
      code: lambda.Code.fromAsset(
        join(dirname(fileURLToPath(import.meta.url)), '../../dist')
      ),
      handler: 'index.handler',
      runtime: lambda.Runtime.NODEJS_24_X,
      timeout: cdk.Duration.seconds(900),
      memorySize: 1024,
      logGroup,
      role: lambdaRole,
      environment,
      description: 'Kentouryukai Pass API (proxy)',
      retryAttempts: 0,
      architecture: lambda.Architecture.X86_64
    });

    // Limpeza diária às 03:00 de Brasília (06:00 UTC): códigos de login
    // velhos, contas abandonadas e fotos sem dono. Chama a mesma Lambda com
    // { job: 'daily-cleanup' } — ver src/handlers/daily-cleanup.
    new events.Rule(this, 'DailyCleanupRule', {
      ruleName: `${SERVICE_NAME}-daily-cleanup`,
      description:
        'Limpeza diária do Kentouryukai Pass (tokens, contas abandonadas, fotos)',
      schedule: events.Schedule.cron({ minute: '0', hour: '6' }),
      targets: [
        new targets.LambdaFunction(proxyFunction, {
          event: events.RuleTargetInput.fromObject({ job: 'daily-cleanup' }),
          retryAttempts: 2
        })
      ]
    });

    // HTTP API em vez de REST API: mesmo comportamento de proxy (qualquer
    // método/caminho cai na mesma Lambda via rota catch-all $default), mas a
    // $1,00/milhão de requisições em vez de $3,50/milhão da REST API.
    // payloadFormatVersion 1.0 mantém o evento no mesmo formato que os
    // handlers já esperam (event.httpMethod, event.path) — zero mudança de código.
    // CORS para o site mobile-first (kentouryukaipass-web). WEB_ORIGIN aceita várias
    // origens separadas por vírgula (webOrigins, acima); o API Gateway responde
    // o preflight OPTIONS sozinho e injeta os headers CORS nas respostas.

    // ID 'ProxyHttpApi' (não 'ProxyApi'): o CloudFormation não troca o tipo de
    // um recurso existente, então a HTTP API nasce com ID lógico novo e a REST
    // API antiga é removida no mesmo deploy (a URL mudou nessa migração).
    const api = new apigatewayv2.HttpApi(this, 'ProxyHttpApi', {
      apiName: SERVICE_NAME,
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: webOrigins,
        allowMethods: [
          apigatewayv2.CorsHttpMethod.GET,
          apigatewayv2.CorsHttpMethod.POST,
          apigatewayv2.CorsHttpMethod.OPTIONS
        ],
        allowHeaders: ['Content-Type', 'Authorization'],
        maxAge: cdk.Duration.hours(1)
      },
      defaultIntegration: new HttpLambdaIntegration(
        'ProxyIntegration',
        proxyFunction,
        { payloadFormatVersion: apigatewayv2.PayloadFormatVersion.VERSION_1_0 }
      )
    });

    // Stage nomeado (em vez do $default implícito): a URL base fica
    // .../kentouryukaipass-api/... O código remove esse prefixo (src/index.ts).
    const stage = new apigatewayv2.HttpStage(this, 'ProxyApiStage', {
      httpApi: api,
      stageName: SERVICE_NAME,
      autoDeploy: true
    });

    // Domínio próprio: certificado HTTPS (validado por DNS na zona) +
    // mapeamento da API na raiz + registro A/AAAA apontando para o gateway.
    // O endereço *.execute-api continua funcionando (com o stage no caminho).
    const zone = route53.HostedZone.fromHostedZoneAttributes(
      this,
      'Zone',
      HOSTED_ZONE
    );
    const certificate = new acm.Certificate(this, 'ApiCertificate', {
      domainName: API_DOMAIN,
      validation: acm.CertificateValidation.fromDns(zone)
    });
    const domainName = new apigatewayv2.DomainName(this, 'ApiDomain', {
      domainName: API_DOMAIN,
      certificate
    });
    new apigatewayv2.ApiMapping(this, 'ApiDomainMapping', {
      api,
      domainName,
      stage
    });
    const apiTarget = route53.RecordTarget.fromAlias(
      new route53Targets.ApiGatewayv2DomainProperties(
        domainName.regionalDomainName,
        domainName.regionalHostedZoneId
      )
    );
    new route53.ARecord(this, 'ApiAliasA', {
      zone,
      recordName: API_DOMAIN,
      target: apiTarget
    });
    new route53.AaaaRecord(this, 'ApiAliasAAAA', {
      zone,
      recordName: API_DOMAIN,
      target: apiTarget
    });

    new cdk.CfnOutput(this, 'ApiCustomDomainUrl', {
      value: `https://${API_DOMAIN}`,
      description: 'Endereço da API no domínio próprio'
    });

    new cdk.CfnOutput(this, 'ProxyFunctionName', {
      value: proxyFunction.functionName,
      description: 'Nome da função Lambda Proxy',
      exportName: `${SERVICE_NAME}-ProxyFunctionName`
    });

    new cdk.CfnOutput(this, 'ProxyFunctionArn', {
      value: proxyFunction.functionArn,
      description: 'ARN da função Lambda Proxy',
      exportName: `${SERVICE_NAME}-ProxyFunctionArn`
    });

    new cdk.CfnOutput(this, 'LambdaRoleArn', {
      value: lambdaRole.roleArn,
      description: 'ARN da role de execução da Lambda',
      exportName: `${SERVICE_NAME}-LambdaRoleArn`
    });

    new cdk.CfnOutput(this, 'ApiGatewayUrl', {
      value: stage.url,
      description: 'Endpoint público do API Gateway (Lambda proxy)',
      exportName: `${SERVICE_NAME}-ApiGatewayUrl`
    });
  }
}

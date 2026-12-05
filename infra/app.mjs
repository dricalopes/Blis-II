import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { App, ArnFormat, CfnOutput, Duration, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib';
import { Bucket, BucketEncryption, BlockPublicAccess, ObjectOwnership } from 'aws-cdk-lib/aws-s3';
import { Distribution, S3OriginAccessControl, ResponseHeadersPolicy, ViewerProtocolPolicy, PriceClass, Signing } from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { HttpApi, HttpMethod, CorsHttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda';
import { Effect, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { CfnDelivery, CfnDeliveryDestination, CfnDeliverySource, LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { scenes, firstBatch } from '../site/rules.mjs';

const app = new App();
const stack = new Stack(app, 'MinutaCertaDemo', { env: { account: process.env.CDK_DEFAULT_ACCOUNT, region:'us-east-1' } });
const enableAi = app.node.tryGetContext('enableAi') === 'true';
const path = file => new URL('../' + file, import.meta.url);
const pitch = readFileSync(path('site/pitch.html'), 'utf8');
const cspHash = tag => "'sha256-" + createHash('sha256').update(pitch.split('<' + tag + '>')[1].split('</' + tag + '>')[0]).digest('base64') + "'";
Tags.of(stack).add('Project', 'MinutaCerta');
Tags.of(stack).add('Environment', 'Hackathon');
const bucket = new Bucket(stack, 'Site', { blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
  encryption: BucketEncryption.S3_MANAGED, objectOwnership:ObjectOwnership.BUCKET_OWNER_ENFORCED,
  enforceSSL: true, removalPolicy: RemovalPolicy.DESTROY });
const policy = new ResponseHeadersPolicy(stack, 'SecurityHeaders', { securityHeadersBehavior: {
  contentTypeOptions: {override:true}, frameOptions:{frameOption:'DENY', override:true},
  strictTransportSecurity:{accessControlMaxAge:Duration.days(365), includeSubdomains:true, override:true},
  referrerPolicy:{referrerPolicy:'no-referrer', override:true},
  contentSecurityPolicy:{contentSecurityPolicy:
    "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; " +
    "style-src 'self' " + cspHash('style') + "; script-src 'self' " + cspHash('script') + "; " +
    "connect-src 'self'" + (enableAi ? " https://*.execute-api.us-east-1.amazonaws.com" : ""), override:true},
} });
const oac = new S3OriginAccessControl(stack, 'OriginAccess', {originAccessControlName:'minuta-certa-demo', signing: Signing.SIGV4_ALWAYS});
const distribution = new Distribution(stack, 'Distribution', { defaultRootObject:'index.html', priceClass:PriceClass.PRICE_CLASS_100,
  defaultBehavior:{origin:S3BucketOrigin.withOriginAccessControl(bucket, {originAccessControl:oac}),
    viewerProtocolPolicy:ViewerProtocolPolicy.REDIRECT_TO_HTTPS, responseHeadersPolicy:policy} });
const logs = name => new LogGroup(stack, name, {retention:RetentionDays.ONE_WEEK, removalPolicy:RemovalPolicy.DESTROY});
const accessLogs = logs('CloudFrontAccessLogs');
const source = new CfnDeliverySource(stack, 'LogSource', {
  name:'minuta-certa-demo-cloudfront', logType:'ACCESS_LOGS',
  resourceArn:stack.formatArn({service:'cloudfront', region:'', resource:'distribution', resourceName:distribution.distributionId,
    arnFormat:ArnFormat.SLASH_RESOURCE_NAME}),
});
const destination = new CfnDeliveryDestination(stack, 'LogDestination', {
  name:'minuta-certa-demo-cloudwatch', outputFormat:'json',
  destinationResourceArn:stack.formatArn({service:'logs', resource:'log-group', resourceName:accessLogs.logGroupName,
    arnFormat:ArnFormat.COLON_RESOURCE_NAME}),
});
new CfnDelivery(stack, 'AccessLogDelivery', {deliverySourceName:source.ref, deliveryDestinationArn:destination.attrArn,
  recordFields:['date','time','cs-method','sc-status','x-edge-result-type']});

if (enableAi) {
  const modelId = 'anthropic.claude-haiku-4-5-20251001-v1:0';
  const profileId = 'us.' + modelId;
  const profileArn = stack.formatArn({service:'bedrock', resource:'inference-profile', resourceName:profileId,
    arnFormat:ArnFormat.SLASH_RESOURCE_NAME});
  const fixtures = JSON.parse(readFileSync(path('site/docs/manifest.json'), 'utf8'));
  const sceneBatches = scenes.map(([,last], i) => [...new Set([firstBatch[i] ?? last, last])]);
  const analysis = new LambdaFunction(stack, 'Analyze', {
    runtime:Runtime.PYTHON_3_12, handler:'index.handler',
    code:Code.fromInline(readFileSync(path('infra/handler.py'), 'utf8') +
      '\nSCENES = ' + JSON.stringify(sceneBatches) +
      '\nMESSAGES = ' + JSON.stringify(readFileSync(path('site/whatsapp_demo.txt'),'utf8').trim().split('\n')) +
      '\nDOCUMENTS = ' + JSON.stringify(fixtures.map(doc => [doc.message, doc.name + ', p. ' + doc.page + ': matrícula ' + doc.number +
        (doc.share ? ', partilha ' + doc.share : '')]))),
    timeout:Duration.seconds(11), memorySize:128, reservedConcurrentExecutions:2,
    logGroup:logs('AnalyzeLogs'), environment:{MODEL_ID:profileId}
  });
  analysis.addToRolePolicy(new PolicyStatement({effect:Effect.ALLOW, actions:['bedrock:InvokeModel'],
    resources:[profileArn]}));
  analysis.addToRolePolicy(new PolicyStatement({effect:Effect.ALLOW, actions:['bedrock:InvokeModel'],
    resources:['us-east-1','us-east-2','us-west-2'].map(region => stack.formatArn({service:'bedrock', region,
      account:'', resource:'foundation-model', resourceName:modelId, arnFormat:ArnFormat.SLASH_RESOURCE_NAME})),
    conditions:{StringEquals:{'bedrock:InferenceProfileArn':profileArn}}}));
  const api = new HttpApi(stack, 'Api', {corsPreflight:{
    allowOrigins:['https://' + distribution.distributionDomainName], allowMethods:[CorsHttpMethod.POST],
    allowHeaders:['content-type'], maxAge:Duration.minutes(10)
  }});
  api.addRoutes({path:'/analisar', methods:[HttpMethod.POST], integration:new HttpLambdaIntegration('Analyzer', analysis)});
  api.defaultStage.node.defaultChild.defaultRouteSettings = {throttlingBurstLimit:2, throttlingRateLimit:1};
  new CfnOutput(stack, 'AnalysisUrl', {value:api.apiEndpoint + '/analisar'});
}
new CfnOutput(stack, 'SiteUrl', {value:'https://' + distribution.distributionDomainName});
new CfnOutput(stack, 'BucketName', {value:bucket.bucketName});
new CfnOutput(stack, 'DistributionId', {value:distribution.distributionId});

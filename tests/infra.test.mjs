import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const account = '123456789012';
const keyArn = `arn:aws:kms:us-east-1:${account}:key/12345678-1234-1234-1234-123456789012`;
const parameterArn = `arn:aws:ssm:us-east-1:${account}:parameter/minuta-certa/demo/presenter-code`;

function synth(context) {
  const out = mkdtempSync(join(tmpdir(), 'minuta-certa-cdk-'));
  try {
    execFileSync(process.execPath, ['infra/app.mjs'], {
      cwd: new URL('../', import.meta.url),
      env: {...process.env, CDK_DEFAULT_ACCOUNT:account, CDK_OUTDIR:out, CDK_CONTEXT_JSON:JSON.stringify(context)}
    });
    return JSON.parse(readFileSync(join(out, 'MinutaCertaDemo.template.json'), 'utf8')).Resources;
  } finally {
    rmSync(out, {recursive:true, force:true});
  }
}

function policies(resources) {
  return Object.values(resources).filter(resource => resource.Type === 'AWS::IAM::Policy').flatMap(
    resource => resource.Properties.PolicyDocument.Statement
  );
}

test('A autorização da Lambda para o SSM só ganha acesso ao KMS quando uma chave é configurada', () => {
  const context = {enableAi:'true', '@aws-cdk/core:enablePartitionLiterals':true};
  assert.equal(policies(synth(context)).some(statement => statement.Action === 'kms:Decrypt'), false);
  const statements = policies(synth({...context, presenterCodeKmsKeyArn:keyArn}));
  assert.deepEqual(statements.filter(statement => statement.Action === 'kms:Decrypt'), [{
    Action:'kms:Decrypt', Effect:'Allow', Resource:keyArn,
    Condition:{StringEquals:{
      'kms:ViaService':{'Fn::Join':['', ['ssm.us-east-1.', {Ref:'AWS::URLSuffix'}]]},
      'kms:EncryptionContext:PARAMETER_ARN':parameterArn
    }}
  }]);
});

#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "$0")/.."

for name in AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_DEFAULT_REGION; do
  if [[ -z "${!name:-}" ]]; then
    printf 'Credenciais STS incompletas: falta %s. Use apenas o formulário seguro.\n' "$name" >&2
    exit 1
  fi
done
if [[ "$AWS_DEFAULT_REGION" != us-east-1 ]]; then
  printf 'A implantação requer AWS_DEFAULT_REGION=us-east-1.\n' >&2
  exit 1
fi
export AWS_PAGER=
if ! aws sts get-caller-identity >/dev/null; then
  printf 'Não foi possível validar a sessão AWS; verifique a validade das credenciais STS.\n' >&2
  exit 1
fi

ai="${ENABLE_AI:-false}"
waf="${ENABLE_WAF:-true}"
kms_key="${PRESENTER_CODE_KMS_KEY_ARN:-}"
if [[ "$ai" != true && "$ai" != false ]]; then echo 'ENABLE_AI deve ser true ou false.' >&2; exit 1; fi
if [[ "$waf" != true && "$waf" != false ]]; then echo 'ENABLE_WAF deve ser true ou false.' >&2; exit 1; fi
cdk_context=(-c enableAi="$ai" -c enableWaf="$waf")
if [[ "$ai" == true ]]; then
  key_option=()
  if [[ -n "$kms_key" ]]; then
    key_option=(--key-id "$kms_key")
    cdk_context+=(-c presenterCodeKmsKeyArn="$kms_key")
  fi
  parameter=/minuta-certa/demo/presenter-code
  if result=$(aws ssm get-parameter --name "$parameter" --query 'Parameter.Type' --output text 2>&1); then
    if [[ "$result" != SecureString ]]; then
      printf 'O parâmetro %s deve ser SecureString.\n' "$parameter" >&2
      exit 1
    fi
  elif [[ "$result" == *'(ParameterNotFound)'* ]]; then
    if [[ ! -t 1 ]] || ! { : > /dev/tty; } 2>/dev/null; then
      printf 'Crie %s no SSM como SecureString por canal seguro ou execute a primeira implantação em um terminal privado.\n' "$parameter" >&2
      exit 1
    fi
    presenter_code=$(python3 -c 'import secrets; print(secrets.token_hex(24))')
    printf '{"Name":"%s","Type":"SecureString","Value":"%s","Tier":"Standard"}' "$parameter" "$presenter_code" |
      aws ssm put-parameter --cli-input-json file:///dev/stdin "${key_option[@]}" >/dev/null
    printf 'Código do apresentador (guarde em local seguro): %s\n' "$presenter_code" > /dev/tty
    unset presenter_code
  else
    printf '%s\n' "$result" >&2
    exit 1
  fi
fi
if [[ "${1:-}" == --bootstrap ]]; then npx --no-install cdk bootstrap; fi
npx --no-install cdk deploy --require-approval never "${cdk_context[@]}" --outputs-file cdk.out/outputs.json

output() {
  node -e 'const fs = require("node:fs"); const s = JSON.parse(fs.readFileSync("cdk.out/outputs.json")); console.log(s.MinutaCertaDemo[process.argv[1]] ?? "")' "$1"
}

bucket=$(output BucketName)
mkdir -p cdk.out/publish
printf 'export const enabled = %s;\n' "$ai" > cdk.out/publish/api-config.js
aws s3 sync site/ "s3://$bucket/" --exclude api-config.js --exclude '*.mjs' --no-progress
aws s3 sync site/ "s3://$bucket/" --exclude '*' --include '*.mjs' --no-guess-mime-type --content-type text/javascript --no-progress
aws s3 cp cdk.out/publish/api-config.js "s3://$bucket/api-config.js" --content-type text/javascript --no-progress
invalidation=$(aws cloudfront create-invalidation --distribution-id "$(output DistributionId)" --paths '/*' --query 'Invalidation.Id' --output text)
aws cloudfront wait invalidation-completed --distribution-id "$(output DistributionId)" --id "$invalidation"
printf 'Acesso: %s\n' "$(output SiteUrl)"

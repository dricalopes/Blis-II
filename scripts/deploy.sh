#!/usr/bin/env bash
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
if [[ "$ai" != true && "$ai" != false ]]; then echo 'ENABLE_AI deve ser true ou false.' >&2; exit 1; fi
if [[ "${1:-}" == --bootstrap ]]; then npx --no-install cdk bootstrap; fi
npx --no-install cdk deploy -c enableAi="$ai" --outputs-file cdk.out/outputs.json

output() {
  node -e 'const fs = require("node:fs"); const s = JSON.parse(fs.readFileSync("cdk.out/outputs.json")); console.log(s.MinutaCertaDemo[process.argv[1]] ?? "")' "$1"
}

bucket=$(output BucketName)
export ANALYSIS_URL=$(output AnalysisUrl)
mkdir -p cdk.out/publish
node -e 'require("node:fs").writeFileSync("cdk.out/publish/api-config.js", "export const api = " + JSON.stringify(process.env.ANALYSIS_URL || null) + ";\n")'
aws s3 sync site/ "s3://$bucket/" --exclude api-config.js --exclude '*.mjs' --no-progress
aws s3 sync site/ "s3://$bucket/" --exclude '*' --include '*.mjs' --no-guess-mime-type --content-type text/javascript --no-progress
aws s3 cp cdk.out/publish/api-config.js "s3://$bucket/api-config.js" --content-type text/javascript --no-progress
invalidation=$(aws cloudfront create-invalidation --distribution-id "$(output DistributionId)" --paths '/*' --query 'Invalidation.Id' --output text)
aws cloudfront wait invalidation-completed --distribution-id "$(output DistributionId)" --id "$invalidation"
printf 'Acesso: %s\n' "$(output SiteUrl)"

from functools import lru_cache
import hmac
import json
import os
import time
import boto3
from botocore.config import Config

bedrock = boto3.client("bedrock-runtime", config=Config(connect_timeout=2, read_timeout=8, retries={"total_max_attempts": 1}))
secret_config = Config(connect_timeout=1, read_timeout=2, retries={"total_max_attempts": 1})
secrets = boto3.client("secretsmanager", config=secret_config)
ssm = boto3.client("ssm", config=secret_config)


@lru_cache(maxsize=1)
def origin_secret(_minute):
    return secrets.get_secret_value(SecretId=os.environ["ORIGIN_SECRET_ARN"])["SecretString"]


@lru_cache(maxsize=1)
def presenter_code(_minute):
    return ssm.get_parameter(Name=os.environ["PRESENTER_CODE_PARAMETER"], WithDecryption=True)["Parameter"]["Value"]


def valid_header(value):
    return isinstance(value, str) and 0 < len(value) <= 128 and value.isascii()


def matches(value, secret):
    return valid_header(secret) and hmac.compare_digest(value, secret)


def response(code, body):
    return {"statusCode": code, "headers": {"content-type": "application/json", "cache-control": "no-store"}, "body": json.dumps(body)}


def handler(event, _context):
    headers = event.get("headers") or {}
    origin = headers.get("x-demo-origin")
    if not valid_header(origin):
        return response(403, {"error": "Origem não autorizada."})
    try:
        minute = int(time.monotonic() // 60)
        if not matches(origin, origin_secret(minute)):
            return response(403, {"error": "Origem não autorizada."})
        code = headers.get("x-demo-code")
        if not valid_header(code) or not matches(code, presenter_code(minute)):
            return response(401, {"error": "Código do apresentador ausente ou inválido."})
    except Exception:
        print("Falha ao validar a autorização da demonstração.")
        return response(503, {"error": "Autorização indisponível."})

    try:
        raw = event.get("body") or ""
        if event.get("isBase64Encoded") or not isinstance(raw, str) or len(raw.encode("utf-8")) > 128:
            return response(400, {"error": "Entrada inválida."})
        request = json.loads(raw)
        if not isinstance(request, dict) or set(request) != {"scene", "count"}:
            return response(400, {"error": "Informe a cena e a quantidade importada."})
        scene, count = request["scene"], request["count"]
        if type(scene) is not int or type(count) is not int or not 1 <= scene <= len(SCENES) or count not in SCENES[scene - 1]:
            return response(400, {"error": "Cena inválida."})
    except (ValueError, TypeError):
        return response(400, {"error": "Entrada inválida."})
    prompt = ("Em português brasileiro, resuma a última etapa jurídica deste caso inteiramente fictício em até duas frases. "
              "Não recomende pagamentos nem afirme aprovação, envio, baixa ou registro a partir de suposição. "
              "O resumo é consultivo e não muda o painel. Histórico disponível na cena:\n" + "\n".join(MESSAGES[:count]))
    if count >= 11:
        prompt += "\nConstatações extraídas dos PDFs já importados:\n" + "\n".join(
            doc for first_count, doc in DOCUMENTS if first_count <= count
        )
    try:
        result = bedrock.invoke_model(modelId=os.environ["MODEL_ID"], contentType="application/json", body=json.dumps({
            "anthropic_version": "bedrock-2023-05-31", "max_tokens": 140, "temperature": 0,
            "messages": [{"role": "user", "content": prompt}],
        }))
        parts = json.loads(result["body"].read())["content"]
        summary = " ".join(part["text"] for part in parts if part.get("type") == "text").strip()
        return response(200, {"summary": summary}) if summary else response(502, {"error": "Resposta indisponível."})
    except Exception:
        print("Falha na consulta ao Bedrock.")
        return response(503, {"error": "Bedrock indisponível."})

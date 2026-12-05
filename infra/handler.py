import json
import os
import boto3
from botocore.config import Config

bedrock = boto3.client("bedrock-runtime", config=Config(connect_timeout=2, read_timeout=8, retries={"total_max_attempts": 1}))


def response(code, body):
    return {"statusCode": code, "headers": {"content-type": "application/json", "cache-control": "no-store"}, "body": json.dumps(body)}


def handler(event, _context):
    try:
        raw = event.get("body") or ""
        if event.get("isBase64Encoded") or len(raw) > 128:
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

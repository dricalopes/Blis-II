import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch


class HandlerTests(unittest.TestCase):
    def setUp(self):
        self.clients = {service: Mock() for service in ("bedrock-runtime", "secretsmanager", "ssm")}
        self.bedrock = self.clients["bedrock-runtime"]
        self.secrets = self.clients["secretsmanager"]
        self.ssm = self.clients["ssm"]
        self.secrets.get_secret_value.return_value = {"SecretString": "test-origin"}
        self.ssm.get_parameter.return_value = {"Parameter": {"Value": "test-presenter"}}
        self.bedrock.invoke_model.return_value = {"body": io.BytesIO(b'{"content":[{"type":"text","text":"Resumo"}]}')}
        spec = importlib.util.spec_from_file_location("handler", Path(__file__).resolve().parents[1] / "infra/handler.py")
        self.module = importlib.util.module_from_spec(spec)
        clients = Mock(client=Mock(side_effect=lambda service, **_: self.clients[service]))
        with patch.dict(sys.modules, {"boto3": clients, "botocore.config": Mock()}):
            spec.loader.exec_module(self.module)
        self.module.SCENES = [[2]]
        self.module.MESSAGES = ["Mensagem fictícia.", "Resposta fictícia."]
        self.environment = patch.dict(os.environ, {
            "ORIGIN_SECRET_ARN": "test-arn", "PRESENTER_CODE_PARAMETER": "/test/code", "MODEL_ID": "test-model"
        })
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def call(self, headers, body='{"scene":1,"count":2}'):
        return self.module.handler({"headers": headers, "body": body}, None)

    def test_direct_requests_fail_without_origin(self):
        self.assertEqual(self.call({"x-demo-code": "test-presenter"})["statusCode"], 403)
        self.secrets.get_secret_value.assert_not_called()
        self.ssm.get_parameter.assert_not_called()
        self.bedrock.invoke_model.assert_not_called()

    def test_forged_origin_fails_even_with_presenter_code(self):
        self.assertEqual(self.call({"x-demo-origin": "forged", "x-demo-code": "test-presenter"})["statusCode"], 403)
        self.ssm.get_parameter.assert_not_called()
        self.bedrock.invoke_model.assert_not_called()

    def test_missing_code(self):
        self.assertEqual(self.call({"x-demo-origin": "test-origin"})["statusCode"], 401)
        self.ssm.get_parameter.assert_not_called()
        self.bedrock.invoke_model.assert_not_called()

    def test_wrong_or_non_ascii_code(self):
        for code in ("wrong", "não"):
            with self.subTest(code=code):
                self.assertEqual(self.call({"x-demo-origin": "test-origin", "x-demo-code": code})["statusCode"], 401)
        self.bedrock.invoke_model.assert_not_called()

    def test_secret_lookup_failure_fails_closed(self):
        self.ssm.get_parameter.side_effect = RuntimeError()
        self.assertEqual(self.call({"x-demo-origin": "test-origin", "x-demo-code": "test-presenter"})["statusCode"], 503)
        self.bedrock.invoke_model.assert_not_called()

    def test_valid_code_cached_and_caps_preserved(self):
        headers = {"x-demo-origin": "test-origin", "x-demo-code": "test-presenter"}
        with patch.object(self.module.time, "monotonic", return_value=60):
            self.assertEqual(self.call(headers, "x" * 129)["statusCode"], 400)
            self.bedrock.invoke_model.assert_not_called()
            self.assertEqual(self.call(headers)["statusCode"], 200)
        self.secrets.get_secret_value.assert_called_once_with(SecretId="test-arn")
        self.ssm.get_parameter.assert_called_once_with(Name="/test/code", WithDecryption=True)
        self.assertEqual(json.loads(self.bedrock.invoke_model.call_args.kwargs["body"])["max_tokens"], 140)

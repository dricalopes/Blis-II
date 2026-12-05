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
        self.clients = {service: Mock() for service in ("bedrock-runtime", "ssm")}
        self.bedrock = self.clients["bedrock-runtime"]
        self.ssm = self.clients["ssm"]
        self.ssm.get_parameter.return_value = {"Parameter": {"Value": "test-presenter"}}
        self.bedrock.invoke_model.return_value = {"body": io.BytesIO(b'{"content":[{"type":"text","text":"Resumo"}]}')}
        spec = importlib.util.spec_from_file_location("handler", Path(__file__).resolve().parents[1] / "infra/handler.py")
        self.module = importlib.util.module_from_spec(spec)
        clients = Mock(client=Mock(side_effect=lambda service, **_: self.clients[service]))
        with patch.dict(sys.modules, {"boto3": clients, "botocore.config": Mock()}):
            spec.loader.exec_module(self.module)
        self.module.MESSAGES = ["Mensagem fictícia.", "Resposta fictícia."]
        self.environment = patch.dict(os.environ, {
            "PRESENTER_CODE_PARAMETER": "/test/code", "MODEL_ID": "test-model"
        })
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def call(self, headers, body='{"sampleThrough":2}', method="POST", path="/api/analisar"):
        return self.module.handler({
            "headers": headers, "body": body, "rawPath": path, "requestContext": {"http": {"method": method}}
        }, None)

    def test_other_paths_fail_before_loading_presenter_code(self):
        self.assertEqual(self.call({"x-demo-code": "test-presenter"}, path="/api/other")["statusCode"], 404)
        self.ssm.get_parameter.assert_not_called()
        self.bedrock.invoke_model.assert_not_called()

    def test_other_methods_fail_before_loading_presenter_code(self):
        self.assertEqual(self.call({"x-demo-code": "test-presenter"}, method="GET")["statusCode"], 405)
        self.ssm.get_parameter.assert_not_called()
        self.bedrock.invoke_model.assert_not_called()

    def test_missing_code(self):
        self.assertEqual(self.call({})["statusCode"], 401)
        self.ssm.get_parameter.assert_not_called()
        self.bedrock.invoke_model.assert_not_called()

    def test_wrong_or_non_ascii_code(self):
        for code in ("wrong", "não"):
            with self.subTest(code=code):
                self.assertEqual(self.call({"x-demo-code": code})["statusCode"], 401)
        self.bedrock.invoke_model.assert_not_called()

    def test_secret_lookup_failure_fails_closed(self):
        self.ssm.get_parameter.side_effect = RuntimeError()
        self.assertEqual(self.call({"x-demo-code": "test-presenter"})["statusCode"], 503)
        self.bedrock.invoke_model.assert_not_called()

    def test_valid_code_cached_and_caps_preserved(self):
        headers = {"x-demo-code": "test-presenter"}
        with patch.object(self.module.time, "monotonic", return_value=60):
            self.assertEqual(self.call(headers, "x" * 129)["statusCode"], 400)
            self.assertEqual(self.call(headers, '{"sampleThrough":2,"chat":"privado"}')["statusCode"], 400)
            self.bedrock.invoke_model.assert_not_called()
            self.assertEqual(self.call(headers)["statusCode"], 200)
        self.ssm.get_parameter.assert_called_once_with(Name="/test/code", WithDecryption=True)
        self.assertEqual(json.loads(self.bedrock.invoke_model.call_args.kwargs["body"])["max_tokens"], 140)

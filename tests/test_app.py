import os, sys, types, unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.environ["GENAI_API_KEY"] = "test"
os.environ["RATE_LIMIT_REQUESTS"] = "1000"

# Stub the Gemini SDK so tests need no network / package.
genai = types.ModuleType("google.genai")
genai.Client = lambda api_key=None: object()
genai.types = types.SimpleNamespace(GenerateContentConfig=lambda **kw: kw)
google = types.ModuleType("google"); google.genai = genai
sys.modules.update({"google": google, "google.genai": genai, "google.genai.types": genai.types})

import app as moto  # noqa: E402


class AppTests(unittest.TestCase):
    def setUp(self):
        self.c = moto.app.test_client()
        self.prompts = []
        def fake(prompt, max_words=None):
            self.prompts.append(prompt)
            return "ok"
        self.p = mock.patch.object(moto, "generate_response", fake)
        self.p.start()

    def tearDown(self):
        self.p.stop()

    def token(self):
        """Load a page (renders the chat widget) and return the session CSRF token."""
        self.c.get("/")
        with self.c.session_transaction() as sess:
            return sess["csrf_token"]

    def chat(self, message, token=None):
        headers = {"X-CSRFToken": token} if token else {}
        return self.c.post("/chat", json={"message": message}, headers=headers)

    def test_pages_load(self):
        for path in ["/", "/car", "/bike", "/fuel_cost", "/car_specification",
                     "/car_comparison", "/bike_specification", "/bike_comparison"]:
            self.assertEqual(self.c.get(path).status_code, 200, path)

    def test_car_comparison_prompt_has_both_vehicles(self):
        a, b = list(moto.car_vehicle_lookup)[0], list(moto.car_vehicle_lookup)[-1]
        r = self.c.post("/car_comparison", data={"company1": a[0], "model1": a[1], "company2": b[0], "model2": b[1]})
        self.assertEqual(r.status_code, 200)
        p = self.prompts[0]
        self.assertIn("VEHICLE 1", p); self.assertIn("VEHICLE 2", p)

    def test_all_variants_reach_prompt(self):
        key = next(k for k, v in moto.rag_exact_lookup.items() if k[0] == "car" and len(v) > 3)
        items = moto.retrieve_selected_vehicle("car", key[1], key[2], top_k=4)
        self.assertEqual(len([i for i in items if i["score"] == 1.0]), 4)

    def test_chat_validation_and_ok(self):
        t = self.token()
        self.assertEqual(self.c.post("/chat", data="x", headers={"X-CSRFToken": t}).status_code, 400)
        self.assertEqual(self.chat(" ", t).status_code, 400)
        r = self.chat("tell me about a honda bike", t)
        self.assertEqual(r.get_json()["response"], "ok")

    def test_chat_requires_csrf_token(self):
        self.token()
        self.assertEqual(self.chat("hi").status_code, 403)
        self.assertEqual(self.chat("hi", "wrong").status_code, 403)
        self.assertEqual(self.prompts, [])

    def test_widget_is_on_pages_with_logo_button(self):
        html = self.c.get("/car_specification").get_data(as_text=True)
        self.assertIn('id="chat-toggle-button"', html)
        self.assertIn("logo-chat.png", html)
        self.assertIn('data-csrf="', html)

    def test_chat_reset(self):
        t = self.token()
        self.chat("hello", t)
        with self.c.session_transaction() as sess:
            self.assertIn("chat_history", sess)
        self.assertEqual(self.c.post("/chat/reset").status_code, 403)
        self.assertEqual(self.c.post("/chat/reset", headers={"X-CSRFToken": t}).status_code, 200)
        with self.c.session_transaction() as sess:
            self.assertNotIn("chat_history", sess)


    def test_error_not_leaked(self):
        with mock.patch.object(moto, "generate_response", side_effect=RuntimeError("secret-detail")):
            a = list(moto.car_vehicle_lookup)[0]
            r = self.c.post("/car_comparison", data={"company1": a[0], "model1": a[1], "company2": a[0], "model2": a[1]})
            self.assertNotIn(b"secret-detail", r.data)

    def test_rate_limit(self):
        with mock.patch.object(moto, "RATE_LIMIT_REQUESTS", 2):
            moto._rate_hits.clear()
            t = self.token()
            codes = [self.chat("hi", t).status_code for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])

    def test_fuel_cost(self):
        r = self.c.post("/fuel_cost", data={"distance": "100", "fuel_efficiency": "20", "fuel_price": "100"})
        self.assertIn(b"500", r.data)

    def test_trim_history_line_boundary(self):
        h = "".join(f"User: line {i}\n" for i in range(500))
        t = moto.trim_history(h, 100)
        self.assertTrue(t.startswith("User:"))


class GeminiConfigTests(unittest.TestCase):
    def fake_client(self, fail_models=()):
        calls = []
        class Models:
            def generate_content(_, model, contents, config):
                calls.append((model, config))
                if model in fail_models:
                    raise RuntimeError("404 models/%s is not found" % model)
                return types.SimpleNamespace(text="hi")
        return types.SimpleNamespace(models=Models()), calls

    def test_default_model(self):
        self.assertEqual(moto.GEMINI_MODEL, "gemini-3.6-flash")
        self.assertEqual(moto.GEMINI_FALLBACK_MODEL, "gemini-3.5-flash-lite")

    def test_flash_config_has_temperature_and_headroom(self):
        cfg = moto.build_generation_config("gemini-3.8-flash")
        self.assertIn("temperature", cfg)
        self.assertEqual(cfg["max_output_tokens"], 300)

    def test_gemini4_config_omits_temperature(self):
        self.assertNotIn("temperature", moto.build_generation_config("gemini-4-argon"))

    def test_falls_back_when_model_unavailable(self):
        fake, calls = self.fake_client(fail_models={"gemini-3.6-flash"})
        with mock.patch.object(moto, "client", fake):
            moto._call_gemini("q", "gemini-3.6-flash")
        self.assertEqual([c[0] for c in calls], ["gemini-3.6-flash", moto.GEMINI_FALLBACK_MODEL])

    def test_other_errors_are_not_retried(self):
        class Boom:
            class models:
                @staticmethod
                def generate_content(**kw): raise RuntimeError("quota exceeded")
        with mock.patch.object(moto, "client", Boom):
            with self.assertRaises(RuntimeError):
                moto._call_gemini("q", "gemini-3.6-flash")


class MaxTokensTests(unittest.TestCase):
    """Thinking can eat the whole output budget and leave no visible text."""

    @staticmethod
    def resp(text, finish="STOP", parts=None):
        cand = types.SimpleNamespace(finish_reason=finish, content=types.SimpleNamespace(parts=parts or []))
        return types.SimpleNamespace(text=text, candidates=[cand])

    def run_with(self, responses):
        seen = []
        queue = list(responses)
        def fake_call(prompt, model, max_tokens=None):
            seen.append(max_tokens)
            return queue.pop(0)
        with mock.patch.object(moto, "client", object()), mock.patch.object(moto, "_call_gemini", fake_call):
            try:
                return moto.generate_response("q"), seen
            except RuntimeError as e:
                return e, seen

    def test_empty_max_tokens_is_retried_with_more_room(self):
        out, seen = self.run_with([self.resp(None, "FinishReason.MAX_TOKENS"), self.resp("Full answer")])
        self.assertEqual(out, "Full answer")
        self.assertEqual(seen, [None, min(moto.GEMINI_MAX_OUTPUT_TOKENS * 4, moto.MAX_RETRY_OUTPUT_TOKENS)])

    def test_partial_answer_is_returned_not_discarded(self):
        out, seen = self.run_with([self.resp("Half an ans", "FinishReason.MAX_TOKENS")])
        self.assertEqual(out, "Half an ans")
        self.assertEqual(len(seen), 1)

    def test_still_empty_after_retry_gives_clear_error(self):
        out, _ = self.run_with([self.resp(None, "MAX_TOKENS"), self.resp(None, "MAX_TOKENS")])
        self.assertIsInstance(out, RuntimeError)
        self.assertIn("token budget", str(out))

    def test_thinking_parts_are_skipped(self):
        parts = [types.SimpleNamespace(text="secret reasoning", thought=True),
                 types.SimpleNamespace(text="Visible answer", thought=False)]
        out, _ = self.run_with([self.resp(None, "STOP", parts)])
        self.assertEqual(out, "Visible answer")

    def test_empty_stop_is_still_an_error(self):
        out, seen = self.run_with([self.resp(None, "STOP")])
        self.assertIsInstance(out, RuntimeError)
        self.assertEqual(len(seen), 1)

    def test_answer_length_limit_is_added_to_prompt(self):
        sent = []
        def fake_call(prompt, model, max_tokens=None):
            sent.append(prompt)
            return self.resp("ok")
        with mock.patch.object(moto, "client", object()), mock.patch.object(moto, "_call_gemini", fake_call):
            moto.generate_response("question")
        self.assertIn("about 300 tokens", sent[0])
        self.assertTrue(sent[0].startswith("question"))
        # the hard budget stays large so thinking cannot starve the answer
        self.assertEqual(moto.GEMINI_MAX_OUTPUT_TOKENS, 300)

    def test_format_instruction_bans_markdown_symbols(self):
        self.assertIn("asterisks", moto.length_instruction())

    def test_answer_length_limit_can_be_disabled(self):
        with mock.patch.object(moto, "GEMINI_ANSWER_TOKENS", 0):
            text = moto.length_instruction()
        self.assertNotIn("LENGTH LIMIT", text)
        self.assertIn("Plain text only", text)   # clean formatting is always requested

    def test_chat_answers_are_limited_to_50_words(self):
        self.assertIn("At most 50 words", moto.length_instruction(50))
        self.assertNotIn("tokens", moto.length_instruction(50))

    def test_tiny_env_budget_is_raised(self):
        import importlib
        with mock.patch.dict(os.environ, {"GEMINI_MAX_OUTPUT_TOKENS": "20"}):
            fresh = importlib.reload(moto)
            self.assertEqual(fresh.GEMINI_MAX_OUTPUT_TOKENS, 100)
        importlib.reload(moto)


if __name__ == "__main__":
    unittest.main()

"""Read one public record. Require a separate action for any hosted model request."""

from unittest.mock import patch

import httpx
from django.test import override_settings

from apps.investigations.providers import Unavailable

from .test_studio_agents import PersonalCase


class ServiceChecks(PersonalCase):
    def call(self, op, service="shopify", status=200, **extra):
        response = self.post("developer/sources", op, service=service, **extra)
        self.assertEqual(response.status_code, status)
        return response.json()

    @patch("apps.gateway.service_checks.structured", side_effect=AssertionError("model"))
    @patch("apps.connectors.catalog_sources.request_json", side_effect=AssertionError("network"))
    def test_captured_sources_check_the_fields_no_external_calls(self, read, model):
        for kind, expected in [("shopify", "currency"), ("huggingface", "task")]:
            sample = self.call("sample", kind)
            self.assertEqual(sample["mode"], "recorded")
            receipt = self.call("compare", kind, snapshot=sample["snapshot"], draft=sample["draft"])
            self.assertEqual(receipt["state"], "hold")
            self.assertEqual(receipt["fields"][expected], "changed")
            approved = self.call(
                "compare", kind, snapshot=sample["snapshot"], draft=sample["reference"]
            )
            self.assertEqual(approved["state"], "match")
            self.assertFalse(self.ws.grants.exists())
        read.assert_not_called()
        model.assert_not_called()

    def test_owner_only_and_snapshot_rejects_tampering_or_wrong_service(self):
        row = self.call("sample")
        self.call("compare", "huggingface", status=400, snapshot=row["snapshot"], draft={})
        self.call("compare", status=400, snapshot=row["snapshot"] + "x", draft={})
        self.call("compare", status=400, snapshot=row["snapshot"], draft=[])
        self.call("sample", "unknown", status=400)
        self.client.logout()
        self.assertIn(
            self.post("developer/sources", "sample", service="shopify").status_code, (401, 403)
        )

    @override_settings(RELAY_EXAMPLES=True)
    @patch("apps.connectors.catalog_sources.request_json")
    @patch("apps.gateway.service_checks.structured")
    def test_practice_never_calls_live_service_or_hosted_provider(self, model, read):
        row = self.call("sample")
        self.call("read", status=400, store="mock.shop", product="sweatpants")
        self.call("suggest", status=400, snapshot=row["snapshot"], draft=row["draft"])
        read.assert_not_called()
        model.assert_not_called()

    @patch("apps.connectors.catalog_sources.request_json")
    def test_live_storefront_uses_named_variant_and_supplied_currency(self, read):
        variants = [
            {
                "title": "Small",
                "price": {"amount": "29.0", "currencyCode": "USD"},
                "availableForSale": True,
            },
            {
                "title": "Large",
                "price": {"amount": "34.25", "currencyCode": "CAD"},
                "availableForSale": False,
            },
        ]
        read.return_value = {
            "data": {
                "product": {"title": "Hoodie", "handle": "hoodie", "variants": {"nodes": variants}}
            }
        }
        row = self.call("read", store="shop-demo", product="hoodie", variant=2)
        self.assertEqual(row["mode"], "live")
        self.assertEqual(
            row["reference"],
            {
                "product": "Hoodie",
                "variant": "Large",
                "price": "34.25",
                "currency": "CAD",
                "available": False,
            },
        )
        self.assertTrue(read.call_args.args[0].startswith("https://shop-demo.myshopify.com/api/"))
        self.call("read", status=400, store="mock.shop", product="hoodie", variant=3)
        read.return_value = {"data": {"product": None}, "errors": [{"message": "private payload"}]}
        self.assertNotIn(
            "private payload",
            str(self.call("read", status=400, store="mock.shop", product="hoodie")),
        )

    @patch("apps.connectors.catalog_sources.request_json")
    def test_live_hub_uses_metadata_and_rejects_incomplete_sources(self, read):
        read.return_value = {
            "id": "demo/item",
            "pipeline_tag": "fill-mask",
            "sha": "a" * 40,
            "gated": False,
            "library_name": "transformers",
            "cardData": {"license": "mit", "raw": "dont-return-me"},
        }
        row = self.call("read", "huggingface", repo="demo/item")
        self.assertEqual(row["reference"]["task"], "fill-mask")
        self.assertEqual(row["reference"]["license"], "mit")
        self.assertNotIn("dont-return-me", str(row))
        self.assertEqual(read.call_args.args[0], "https://huggingface.co/api/models/demo/item")
        read.return_value.pop("pipeline_tag")
        self.call("read", "huggingface", status=400, repo="demo/item")
        read.side_effect = httpx.ConnectError("raw detail")
        self.assertNotIn(
            "raw detail", str(self.call("read", "huggingface", status=400, repo="demo/item"))
        )

    @patch("apps.connectors.catalog_sources.request_json")
    def test_reject_urls_unknown_hosts_and_invalid_input_before_read(self, read):
        for store in ("127.0.0.1", "https://x", "demo.example", "x@y", "a/b", "Bad store"):
            self.call("read", status=400, store=store, product="item")
        for repo in ("../model", "https://localhost", "a/b/c", "u/r?token=test", "a/.."):
            self.call("read", "huggingface", status=400, repo=repo)
        read.assert_not_called()

    @patch("apps.gateway.service_checks.reserve")
    @patch("apps.gateway.service_checks.structured")
    def test_suggestion_is_advisory_and_rechecked_before_use(self, model, reserve):
        row = self.call("sample")
        args = {"snapshot": row["snapshot"], "draft": row["draft"]}
        model.return_value = (
            {"reason": "The price disagrees.", "proposal": row["draft"]},
            {"prompt_tokens": 40, "completion_tokens": 20},
        )
        result = self.call("suggest", **args)
        self.assertEqual(result["state"], "hold")
        self.assertEqual(result["usage"]["input"], 40)
        reserve.assert_called_once()
        model.side_effect = Unavailable("Service unavailable.")
        self.call("suggest", status=503, **args)
        self.assertFalse(self.ws.grants.exists())

    def test_editor_rejects_repeated_fields_and_nonfinite_values(self):
        row = self.call("sample")
        for raw in ['{"price":"35.0","price":42}', '{"total":1e400}', "null", "[1]", "invalid"]:
            self.call("compare", status=400, snapshot=row["snapshot"], text=raw)
        result = self.call("compare", snapshot=row["snapshot"], text='{"price":"35.0"}')
        self.assertEqual(result["fields"]["price"], "match")
        self.assertEqual(result["fields"]["currency"], "missing")

    @override_settings(RELAY_EXAMPLES=True)
    @patch("apps.gateway.service_checks.reserve", side_effect=AssertionError("budget"))
    @patch("apps.gateway.service_checks.structured", side_effect=AssertionError("model"))
    def test_recorded_proposal_is_bound_to_original_inputs_and_rechecked(self, model, reserve):
        for service in ("shopify", "huggingface"):
            item = self.call("sample", service)
            args = {"snapshot": item["snapshot"], "draft": item["draft"]}
            result = self.call("replay", service, **args)
            self.assertEqual(result["state"], "match")
            self.assertTrue(result["recorded"])
            self.assertEqual(result["proposal"], item["reference"])
            self.assertEqual(result["model"], "gemini-3.5-flash-lite")
            self.assertTrue(result["usage"]["input"])
            changed = {**args, "draft": {**item["draft"], "unseen": True}}
            self.call("replay", service, status=400, **changed)
            recorded = {**result, "proposal": item["draft"]}
            with patch(
                "apps.connectors.catalog_sources.recording",
                return_value={"proposal": recorded, "source": item},
            ):
                self.assertEqual(self.call("replay", service, **args)["state"], "hold")

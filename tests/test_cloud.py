import io
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from api import clips


class CloudTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {
            "R2_ENDPOINT": "https://account.r2.cloudflarestorage.com",
            "R2_BUCKET": "test", "R2_ACCESS_KEY_ID": "demo",
            "R2_SECRET_ACCESS_KEY": "test-only", "CLIPLY_UPLOAD_CODE": "a" * 32,
        }))
        self.api = clips.app.test_client()
        client = clips.storage()
        self.enterContext(patch.object(clips, "storage", return_value=client))
        self.put = self.enterContext(patch.object(client, "put_object"))
        self.delete = self.enterContext(patch.object(client, "delete_object"))
        self.enterContext(patch.object(client, "get_object", side_effect=lambda **kw: {
            "Body": io.BytesIO(self.put.call_args.kwargs["Body"])
        }))
        self.head = self.enterContext(patch.object(client, "head_object", return_value={
            "LastModified": datetime.now(timezone.utc), "ContentType": "video/webm", "ContentLength": 5000,
        }))

    def call(self, action, **data):
        return self.api.post("/api/clips", json={"action": action, **data})

    def prepare(self):
        return self.call("prepare", size=5000, mime="video/webm", ttl=900, code="a"*32).json

    def test_permissions_and_limits(self):
        self.assertEqual(self.call("prepare").status_code, 403)
        self.assertEqual(self.call("prepare", code="a"*32, size=2**31+1).status_code, 400)
        self.assertEqual(self.call("info", id="../file").status_code, 404)
        self.put.assert_not_called()

    def test_signed_urls_and_revoke(self):
        ticket = self.prepare()
        key = ticket["id"]
        params = parse_qs(urlparse(ticket["upload"]).query)
        self.assertEqual(params["X-Amz-SignedHeaders"], ["content-length;content-type;host;if-none-match"])
        self.assertNotIn(ticket["password"].encode(), self.put.call_args.kwargs["Body"])
        self.assertEqual(self.call("info", id=key).json["size"], 5000)
        self.assertEqual(self.call("verify", id=key, password="wrong").status_code, 401)
        access = self.call("verify", id=key, password=ticket["password"]).json
        for name in ("playback", "download"):
            url = urlparse(access[name])
            self.assertIn(key + ".video", url.path)
            self.assertLessEqual(int(parse_qs(url.query)["X-Amz-Expires"][0]), 900)
        self.assertEqual(self.call("revoke", id=key, owner="wrong").status_code, 403)
        self.delete.assert_not_called()
        self.assertTrue(self.call("revoke", id=key, owner=ticket["owner"]).json["success"])
        self.assertEqual(self.delete.call_count, 2)

    def test_expiry(self):
        ticket = self.prepare()
        self.head.return_value["LastModified"] -= timedelta(hours=1)
        self.assertEqual(self.call("verify", id=ticket["id"], password=ticket["password"]).status_code, 404)

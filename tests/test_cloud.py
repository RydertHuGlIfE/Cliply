import json
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from api import clips


class CloudTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {
            "APPWRITE_ENDPOINT": "https://test.cloud.appwrite.io/v1",
            "APPWRITE_PROJECT_ID": "demo", "APPWRITE_API_KEY": "test-only",
            "APPWRITE_BUCKET_ID": "private", "CLIPLY_UPLOAD_CODE": "a" * 32,
            "CRON_SECRET": "b" * 32,
        }))
        self.api = clips.app.test_client()
        self.objects = {}
        self.http = self.enterContext(patch.object(clips.http, "request", side_effect=self.storage))

    def storage(self, method, url, headers, fields, redirect):
        self.assertEqual(headers["X-Appwrite-Key"], "test-only")
        self.assertEqual(headers["X-Appwrite-Project"], "demo")
        self.assertFalse(redirect)
        root = "https://test.cloud.appwrite.io/v1/storage/buckets/private/files"
        self.assertTrue(url.startswith(root))
        key = url[len(root):].strip("/").split("/")[0]
        response = clips.urllib3.HTTPResponse
        if method == "POST":
            name, blob, mime = fields["file"]
            self.assertEqual(name, fields["fileId"] + ".bin")
            self.assertLessEqual(len(blob), clips.PART)
            if fields["fileId"] in self.objects:
                return response(status=409)
            self.objects[fields["fileId"]] = blob
            return response(status=201)
        if not key:
            now = datetime.now(timezone.utc).isoformat()
            rows = [{"$id": k, "$createdAt": now if k == "cl" + "f"*30 else "2020-01-01T00:00:00Z"}
                    for k in self.objects]
            return response(status=200, body=json.dumps({"files": rows}).encode())
        if key not in self.objects:
            return response(status=404)
        if method == "DELETE":
            del self.objects[key]
            return response(status=204)
        self.assertTrue(url.endswith("/download"))
        return response(status=200, body=self.objects[key])

    def call(self, action, **data):
        return self.api.post("/api/clips", json={"action": action, **data})

    def prepare(self, size):
        return self.call("prepare", size=size, mime="video/webm", ttl=900, code="a"*32).json

    def send(self, ticket, blob):
        return self.api.post("/api/clips", headers={"X-Cliply-Ticket": ticket},
                             content_type="application/octet-stream", data=blob)

    def read(self, ticket, part=0):
        return self.api.get("/api/clips?part=" + str(part), headers={"X-Cliply-Ticket": ticket})

    def test_limits_and_permissions(self):
        self.assertEqual(self.call("prepare").status_code, 403)
        self.assertEqual(self.call("prepare", code="a"*32, size=2**31+1).status_code, 400)
        self.assertEqual(self.send("bad", b"data").status_code, 403)
        ticket = self.prepare(5)["ticket"]
        self.assertEqual(self.read(ticket).status_code, 403)
        self.assertEqual(self.send(ticket, b"tiny").status_code, 400)
        self.http.assert_not_called()

    def test_large_clip(self):
        size = 53 * 1024**2 + 17
        result = self.prepare(size)
        chunks = []
        for start in range(0, size, clips.PART):
            block = bytes([len(chunks)]) * min(size-start, clips.PART)
            chunks.append(block)
            result = self.send(result["ticket"], block).json
        key = result["id"]
        self.assertNotIn(result["password"].encode(), self.objects[key])
        self.assertEqual(self.call("info", id=key).json["size"], size)
        self.assertEqual(self.call("verify", id=key, password="wrong").status_code, 401)
        access = self.call("verify", id=key, password=result["password"]).json
        self.assertEqual(access["parts"], len(chunks))
        for index, expected in enumerate(chunks):
            self.assertEqual(self.read(access["ticket"], index).data, expected)
        self.assertEqual(self.read(access["ticket"], len(chunks)).status_code, 400)
        self.assertEqual(self.call("revoke", id=key, owner="wrong").status_code, 403)
        self.assertTrue(self.call("revoke", id=key, owner=result["owner"]).json["success"])
        self.assertEqual(self.read(access["ticket"]).status_code, 404)
        self.assertEqual(self.objects, {})

    def test_expiry_and_cleanup(self):
        result = self.send(self.prepare(4)["ticket"], b"data").json
        access = self.call("verify", id=result["id"], password=result["password"]).json
        with patch("api.clips.time.time", return_value=clips.time.time()+901):
            self.assertEqual(self.read(access["ticket"]).status_code, 404)
            self.assertEqual(self.call("info", id=result["id"]).status_code, 404)
        self.assertEqual(self.api.get("/api/clips").status_code, 401)
        self.objects["unrelated"] = self.objects["cl" + "f"*30] = b"keep"
        response = self.api.get("/api/clips", headers={"Authorization": "Bearer " + "b"*32})
        self.assertEqual(response.json["removed"], 2)
        self.assertEqual(set(self.objects), {"unrelated", "cl" + "f"*30})

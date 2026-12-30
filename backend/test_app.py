import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app


class SharingTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.enterContext(patch.object(app, "UPLOAD_DIR", Path(directory.name)))
        self.enterContext(patch.object(app, "clips", {}))
        self.owner = app.app.test_client()
        self.viewer = app.app.test_client()
        self.content = b"sample recording" * 66000

    def upload(self):
        result = self.owner.post("/upload", data=self.content, content_type="video/webm")
        self.assertEqual(result.status_code, 200)
        self.clip_id = result.json["id"]
        self.clip = app.clips[self.clip_id]
        self.video = f"/video/{self.clip_id}"
        self.verify = f"/api{self.video}/verify"
        self.password = result.json["password"]

    def test_encrypted_playback(self):
        self.upload()
        self.assertNotIn(self.content[:64], self.clip.path.read_bytes())
        self.assertNotIn(self.password, self.clip.password_hash)
        self.assertEqual(self.viewer.get(self.video).status_code, 403)
        self.assertEqual(self.viewer.post(self.verify, json={}).status_code, 400)
        self.assertEqual(self.viewer.post(self.verify, json={"password": "wrong"}).status_code, 401)
        result = self.viewer.post(self.verify, json={"password": self.password})
        self.assertTrue(result.json["success"])
        self.assertIn("HttpOnly", result.headers["Set-Cookie"])
        self.assertNotIn("token", result.json)
        self.assertEqual(self.viewer.get(self.video).data, self.content)
        for spec, expected in [
            ("0-0", self.content[:1]),
            ("1048500-1048800", self.content[1048500:1048801]),
            ("1048600-", self.content[1048600:]),
            ("-20", self.content[-20:]),
        ]:
            response = self.viewer.get(self.video, headers={"Range": f"bytes={spec}"})
            self.assertEqual(response.status_code, 206)
            self.assertEqual(response.data, expected)
        bad = self.viewer.get(self.video, headers={"Range": "bytes=9999999-"})
        self.assertEqual(bad.status_code, 416)
        self.assertEqual(self.viewer.delete(self.video).status_code, 403)
        self.assertEqual(self.owner.delete(self.video).status_code, 200)
        self.assertFalse(self.clip.path.exists())
        self.assertEqual(self.viewer.get(self.video).status_code, 404)

    def test_expiry_precedes_cleanup(self):
        self.upload()
        self.viewer.post(self.verify, json={"password": self.password})
        with patch("app.time.time", return_value=self.clip.created + app.TTL + 1):
            self.assertEqual(self.viewer.get(self.video).status_code, 404)
            self.assertEqual(self.owner.get(f"/api{self.video}/info").status_code, 404)
            app.cleanup()
            self.assertFalse(self.clip.path.exists())

    def test_invalid_uploads(self):
        self.assertEqual(self.owner.post("/upload", data=b"hello").status_code, 415)
        with patch.dict(app.app.config, MAX_CONTENT_LENGTH=10):
            response = self.owner.post("/upload", data=self.content, content_type="video/mp4")
            self.assertEqual(response.status_code, 413)
        self.assertFalse(list(app.UPLOAD_DIR.iterdir()))

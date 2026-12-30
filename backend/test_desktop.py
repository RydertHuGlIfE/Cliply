import io
import unittest
from unittest.mock import patch

import app
import desktop_tools as tools

HEADERS = {"X-Cliply-Desktop": "1", "Origin": "http://localhost:5173"}


class DesktopTest(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()

    def test_cross_origin_and_nonlocal_requests_blocked(self):
        for action in ("overlay", "audio"):
            path = "/api/desktop/" + action
            self.assertEqual(self.client.post(path).status_code, 403)
            external = {**HEADERS, "Origin": "https://example.org"}
            self.assertEqual(self.client.post(path, headers=external).status_code, 403)
            response = self.client.post(path, headers=HEADERS, environ_base={"REMOTE_ADDR": "192.0.2.1"})
            self.assertEqual(response.status_code, 403)

    @patch.object(tools, "has_monitor", return_value=True)
    @patch.object(tools.subprocess, "run")
    @patch.object(tools.subprocess, "Popen")
    def test_audio_requires_consent(self, launch, ask, _monitor):
        ask.return_value.returncode = 1
        response = self.client.post("/api/desktop/audio", headers=HEADERS)
        self.assertEqual(response.status_code, 403)
        launch.assert_not_called()

    @patch.object(tools, "has_monitor", return_value=True)
    @patch.object(tools.subprocess, "run")
    @patch.object(tools.subprocess, "Popen")
    @patch.object(tools.select, "select", return_value=([1], [], []))
    def test_audio_stream_and_shutdown(self, _select, launch, ask, _monitor):
        ask.return_value.returncode = 0
        proc = launch.return_value
        proc.poll.return_value = None
        proc.stdout = io.BytesIO(b"test audio")
        response = self.client.post("/api/desktop/audio", headers=HEADERS)
        self.assertIn("--device=@DEFAULT_MONITOR@", launch.call_args.args[0])
        self.assertEqual(response.data, b"test audio")
        response.close()
        proc.terminate.assert_called_once()

    def test_portable_desktops(self):
        for platform in ("win32", "darwin", "linux"):
            with patch.object(tools.sys, "platform", platform), patch.dict(
                    tools.os.environ, {"DISPLAY": ":1", "WAYLAND_DISPLAY": ""}):
                self.assertTrue(tools.overlay_command()[-1].endswith("overlay.py"))

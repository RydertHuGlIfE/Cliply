"""Local-only, optional desktop integrations."""

import importlib.util
import os
import select
import shutil
import subprocess
import sys
import time
from pathlib import Path

from flask import Blueprint, Response, jsonify, request

desktop = Blueprint("desktop", __name__, url_prefix="/api/desktop")
OVERLAY = Path(__file__).resolve().parent.parent / "desktop" / "Overlay.qml"
LOCAL_ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}


@desktop.before_request
def local_only():
    if request.remote_addr not in ("127.0.0.1", "::1"):
        return jsonify(error="Desktop controls are local only."), 403
    if request.method == "POST" and (
        request.headers.get("Origin") not in LOCAL_ORIGINS
        or request.headers.get("X-Cliply-Desktop") != "1"
    ):
        return jsonify(error="Open Cliply on localhost:5173."), 403


def overlay_command():
    """Prefer a native layer on supporting Wayland desktops. Use Qt elsewhere."""
    wayland = os.getenv("WAYLAND_DISPLAY")
    if wayland and shutil.which("quickshell") and OVERLAY.is_file():
        # GNOME, for example, may only offer the XWayland compatibility path.
        if shutil.which("wayland-info"):
            try:
                protocols = subprocess.run(["wayland-info"], capture_output=True, timeout=2)
                if b"zwlr_layer_shell_v1" in protocols.stdout:
                    return ["quickshell", "--no-duplicate", "--path", str(OVERLAY)]
            except (OSError, subprocess.TimeoutExpired):
                pass
        elif "gnome" not in os.getenv("XDG_CURRENT_DESKTOP", "").lower():
            return ["quickshell", "--no-duplicate", "--path", str(OVERLAY)]
    if importlib.util.find_spec("PySide6") and (
        sys.platform in ("darwin", "win32") or os.getenv("DISPLAY")
    ):
        return [sys.executable, str(OVERLAY.with_name("overlay.py"))]
    return None


def has_monitor():
    return bool(sys.platform.startswith("linux") and shutil.which("parec") and shutil.which("zenity")
                and (os.getenv("WAYLAND_DISPLAY") or os.getenv("DISPLAY")))


@desktop.get("/capabilities")
def capabilities():
    return jsonify(overlay=bool(overlay_command()), monitor=has_monitor())


def stop_process(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
    if process.stdout:
        process.stdout.close()


def stream_process(process, blocks, mime):
    # Vite forwards the streaming response. Closing the recording or tab cancels
    # the request, so Flask reaps just the child it started for this recording.
    response = Response(blocks, mimetype=mime, headers={"X-Accel-Buffering": "no"})
    response.call_on_close(lambda: stop_process(process))
    return response


@desktop.post("/overlay")
def overlay():
    command = overlay_command()
    if not command:
        return jsonify(error="Desktop drawing unavailable. Use the preview tools instead."), 503
    env = os.environ.copy()
    if command[0] == sys.executable and sys.platform.startswith("linux"):
        env["QT_QPA_PLATFORM"] = "xcb"
    process = subprocess.Popen(command, env=env)
    try:
        process.wait(timeout=0.45)
        return jsonify(error="Could not open the toolbar. Check the desktop session."), 503
    except subprocess.TimeoutExpired:
        pass

    def heartbeat():
        while process.poll() is None:
            yield b"active\n"
            time.sleep(0.5)

    return stream_process(process, heartbeat(), "text/plain")


@desktop.post("/audio")
def audio():
    if not has_monitor():
        return jsonify(error="No desktop audio monitor. Share a browser tab with audio enabled."), 503
    # This is a separate source from the browser picker. Always ask on the host.
    try:
        decision = subprocess.run([
            "zenity", "--question", "--title=Cliply system audio",
            "--text=Allow Cliply to record ALL sound from this computer's default output for this recording?",
            "--ok-label=Allow system audio", "--cancel-label=Cancel", "--default-cancel",
        ], timeout=60)
    except subprocess.TimeoutExpired:
        return jsonify(error="System audio permission timed out."), 408
    if decision.returncode:
        return jsonify(error="System audio declined. Turn it off to record without it."), 403
    process = subprocess.Popen([
        "parec", "--raw", "--device=@DEFAULT_MONITOR@", "--client-name=Cliply",
        "--format=s16le", "--rate=48000", "--channels=2", "--latency-msec=40",
    ], stdout=subprocess.PIPE, bufsize=0)

    def pcm():
        while process.poll() is None:
            if not select.select([process.stdout], [], [], 0.25)[0]:
                # Keep a suspended monitor responsive to cancellation.
                yield bytes(48000)
                continue
            data = process.stdout.read(8192)
            if not data:
                break
            yield data

    return stream_process(process, pcm(), "application/octet-stream")

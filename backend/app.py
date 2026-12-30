"""Cliply's single-process API for temporary recordings."""

import math
import secrets
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from flask import Flask, Response, jsonify, request
from werkzeug.http import parse_range_header
from werkzeug.security import check_password_hash, generate_password_hash

if __package__:
    from .desktop_tools import desktop
else:
    from desktop_tools import desktop

app = Flask(__name__)
app.register_blueprint(desktop)
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024**3
UPLOAD_DIR = Path(__file__).parent / "uploads" / "temporary"
TTL = 15 * 60
CHUNK = 1024 * 1024
TAG = 16


@dataclass
class Clip:
    path: Path
    size: int
    mime: str
    key: bytes = field(repr=False)
    password_hash: str = field(repr=False)
    owner: str = field(default_factory=lambda: secrets.token_urlsafe(32), repr=False)
    viewer: str = field(default_factory=lambda: secrets.token_urlsafe(32), repr=False)
    created: float = field(default_factory=time.time)
    attempts: list = field(default_factory=list)

    @property
    def ttl(self):
        return max(0, math.ceil(self.created + TTL - time.time()))


clips: dict[str, Clip] = {}
lock = threading.Lock()


def lookup(clip_id):
    with lock:
        clip = clips.get(clip_id)
        if clip and clip.ttl:
            return clip
    return None


def cleanup():
    # Only this application's encrypted files belong to the cleanup task.
    with lock:
        for clip_id, clip in list(clips.items()):
            if not clip.ttl:
                del clips[clip_id]
        active = {clip.path for clip in clips.values()}
    for path in UPLOAD_DIR.glob("*.enc"):
        if path not in active and time.time() - path.stat().st_mtime >= TTL:
            path.unlink(missing_ok=True)


def cleanup_loop():
    while True:
        try:
            cleanup()
        except OSError:
            app.logger.exception("Could not clean up expired recordings")
        time.sleep(30)


@app.after_request
def private_response(response):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    return response


def grant(response, clip_id, clip, role):
    response.set_cookie(
        f"cliply-{role}", getattr(clip, role), path=f"/video/{clip_id}",
        httponly=True, samesite="Strict", secure=request.is_secure, max_age=clip.ttl,
    )
    return response


def authorized(clip, role):
    cookie = request.cookies.get(f"cliply-{role}", "")
    return cookie.isascii() and secrets.compare_digest(cookie, getattr(clip, role))


@app.errorhandler(413)
def too_large(_error):
    return jsonify(error="Recordings must be 2 GiB or smaller."), 413


@app.post("/upload")
def upload():
    if request.mimetype not in ("video/webm", "video/mp4"):
        return jsonify(error="Upload a WebM or MP4 recording."), 415
    if not request.content_length:
        return jsonify(error="The recording is empty or missing its size."), 400

    clip_id = str(uuid.uuid4())
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    path = UPLOAD_DIR / f"{clip_id}.enc"
    password = secrets.token_urlsafe(12)
    key = AESGCM.generate_key(bit_length=256)
    cipher = AESGCM(key)
    # A fresh key per upload makes each chunk index a unique nonce for that key.
    # Read the raw body directly so multipart parsing cannot spool plaintext to disk.
    size = request.content_length
    try:
        with path.open("xb") as output:
            for index, offset in enumerate(range(0, size, CHUNK)):
                length = min(CHUNK, size - offset)
                block = request.stream.read(length)
                if len(block) != length:
                    raise ValueError("Incomplete upload")
                output.write(cipher.encrypt(index.to_bytes(12, "big"), block, clip_id.encode()))
        clip = Clip(path, size, request.mimetype, key,
                    generate_password_hash(password, method="pbkdf2:sha256:1000000"))
    except Exception:
        path.unlink(missing_ok=True)
        raise
    with lock:
        clips[clip_id] = clip
    return grant(jsonify(id=clip_id, password=password, size=size, ttl=clip.ttl,
                         shareUrl=f"/view/{clip_id}"), clip_id, clip, "owner")


@app.get("/api/video/<clip_id>/info")
def info(clip_id):
    clip = lookup(clip_id)
    if not clip:
        return jsonify(error="Recording not found or expired."), 404
    return jsonify(id=clip_id, size=clip.size, ttl=clip.ttl, mime=clip.mime, protected=True)


@app.post("/api/video/<clip_id>/verify")
def verify(clip_id):
    clip = lookup(clip_id)
    if not clip:
        return jsonify(error="Recording not found or expired."), 404
    data = request.get_json(silent=True)
    password = data.get("password") if isinstance(data, dict) else None
    if not isinstance(password, str) or not 0 < len(password) <= 128:
        return jsonify(error="Enter a valid password."), 400
    with lock:
        now = time.monotonic()
        clip.attempts = [t for t in clip.attempts if now - t < 60]
        if len(clip.attempts) >= 10:
            return jsonify(error="Too many attempts. Try again in a minute."), 429
        clip.attempts.append(now)
    if not check_password_hash(clip.password_hash, password):
        return jsonify(error="Incorrect password."), 401
    with lock:
        clip.attempts.clear()
    return grant(jsonify(success=True), clip_id, clip, "viewer")


def read_range(clip_id, clip, start, stop):
    cipher = AESGCM(clip.key)
    with clip.path.open("rb") as source:
        first = start // CHUNK
        source.seek(first * (CHUNK + TAG))
        for index in range(first, (stop - 1) // CHUNK + 1):
            if not clip.ttl or lookup(clip_id) is not clip:
                return
            encrypted = source.read(CHUNK + TAG)
            block = cipher.decrypt(index.to_bytes(12, "big"), encrypted, clip_id.encode())
            offset = index * CHUNK
            yield block[max(0, start - offset):stop - offset]


@app.get("/video/<clip_id>")
def stream(clip_id):
    clip = lookup(clip_id)
    if not clip:
        return jsonify(error="Recording not found or expired."), 404
    if not authorized(clip, "viewer"):
        return jsonify(error="Unlock the recording first."), 403
    headers = {"Accept-Ranges": "bytes"}
    start, stop = 0, clip.size
    partial = "Range" in request.headers
    if partial:
        ranges = parse_range_header(request.headers["Range"])
        bounds = ranges.range_for_length(clip.size) if ranges else None
        if not bounds:
            return Response(status=416, headers={"Content-Range": f"bytes */{clip.size}"})
        start, stop = bounds
        headers["Content-Range"] = f"bytes {start}-{stop - 1}/{clip.size}"
    headers["Content-Length"] = str(stop - start)
    return Response(read_range(clip_id, clip, start, stop), mimetype=clip.mime,
                    status=206 if partial else 200, headers=headers)


@app.delete("/video/<clip_id>")
def delete(clip_id):
    clip = lookup(clip_id)
    if not clip:
        return jsonify(error="Recording not found or expired."), 404
    if not authorized(clip, "owner"):
        return jsonify(error="Only the uploader can revoke the link."), 403
    with lock:
        clips.pop(clip_id, None)
    clip.path.unlink(missing_ok=True)
    return jsonify(success=True)


if __name__ == "__main__":
    threading.Thread(target=cleanup_loop, daemon=True).start()
    app.run(host="127.0.0.1", port=5000)

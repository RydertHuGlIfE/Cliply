"""Stateless Vercel API for private, temporary Appwrite recordings."""
import hashlib
import json
import os
import re
import secrets
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import urllib3
from flask import Flask, Response, jsonify, request
from itsdangerous import BadSignature, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
PART = 4 * 1024**2
MAX_CLIP = 100 * 1024**2
app.config["MAX_CONTENT_LENGTH"] = PART
CONFIG = ("APPWRITE_ENDPOINT", "APPWRITE_PROJECT_ID", "APPWRITE_BUCKET_ID",
          "APPWRITE_API_KEY", "CRON_SECRET")
http = urllib3.PoolManager(timeout=urllib3.Timeout(connect=4, read=20), retries=False)


class StorageError(Exception):
    def __init__(self, status):
        self.status = status


def files(method, path="", fields=None):
    base = os.environ["APPWRITE_ENDPOINT"].rstrip("/")
    bucket = os.environ["APPWRITE_BUCKET_ID"]
    headers = {"X-Appwrite-Project": os.environ["APPWRITE_PROJECT_ID"],
               "X-Appwrite-Key": os.environ["APPWRITE_API_KEY"]}
    response = http.request(method, f"{base}/storage/buckets/{bucket}/files{path}",
                            headers=headers, fields=fields, redirect=False)
    if not 200 <= response.status < 300:
        raise StorageError(response.status)
    return response.data


def store(file_id, body):
    try:
        files("POST", fields={"fileId": file_id, "file": (file_id + ".bin", body, "application/octet-stream")})
    except StorageError as exc:
        if exc.status == 404:
            raise StorageError(400) from exc
        raise


def remove(file_id):
    try:
        files("DELETE", "/" + file_id)
    except StorageError as exc:
        if exc.status != 404:
            raise


def error(message, status):
    return jsonify(error=message), status


@app.errorhandler(urllib3.exceptions.HTTPError)
@app.errorhandler(StorageError)
def storage_error(exc):
    if request.method == "POST" and request.mimetype == "application/octet-stream" and getattr(exc, "status", None) == 400:
        return error("Appwrite could not find this bucket. Check that APPWRITE_BUCKET_ID matches a bucket in this project.", 503)
    if getattr(exc, "status", None) == 404:
        return error("Recording unavailable or expired.", 404)
    return error("Appwrite storage unavailable. Check the bucket, permissions and quota.", 503)


@app.after_request
def private(response):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


def part_id(clip_id, index):
    return f"{clip_id}-{index:03d}"


def signer(purpose):
    return URLSafeTimedSerializer(os.environ["APPWRITE_API_KEY"], salt="cliply-" + purpose)


def equal(value, expected):
    return isinstance(value, str) and secrets.compare_digest(value.encode(), expected.encode())


def prepare(data):
    size, mime, ttl = data.get("size"), data.get("mime"), data.get("ttl")
    if type(size) is not int or not 0 < size <= MAX_CLIP:
        return error("Choose a nonempty recording up to 100 MiB.", 400)
    if mime not in ("video/webm", "video/mp4") or ttl not in (300, 900, 3600):
        return error("Unsupported recording type or duration.", 400)
    state = dict(id="cl" + secrets.token_hex(15), size=size, mime=mime, ttl=ttl, index=0,
                 until=int(time.time()) + 3600)
    return jsonify(ticket=signer("upload").dumps(state), partSize=PART)


def upload():
    # Only a successful write issues the ticket for the next part. A manifest
    # is published after the last part, so incomplete uploads cannot be viewed.
    state = signer("upload").loads(request.headers.get("X-Cliply-Ticket", ""), max_age=3600)
    clip_id, index = state["id"], state["index"]
    if time.time() >= state["until"]:
        return error("Upload expired. Please retry.", 410)
    remaining = state["size"] - index * PART
    body = request.get_data()
    if len(body) != min(PART, remaining):
        return error("Incomplete recording part.", 400)
    store(part_id(clip_id, index), body)
    if remaining > PART:
        state["index"] += 1
        return jsonify(ticket=signer("upload").dumps(state))

    password, owner = secrets.token_urlsafe(12), secrets.token_urlsafe(32)
    meta = dict(password=generate_password_hash(password, method="pbkdf2:sha256:1000000"),
                owner=hashlib.sha256(owner.encode()).hexdigest(), expires=time.time() + state["ttl"],
                size=state["size"], mime=state["mime"], parts=index + 1)
    store(clip_id, json.dumps(meta).encode())
    return jsonify(id=clip_id, password=password, owner=owner, ttl=state["ttl"],
                   shareUrl=f"/view/{clip_id}")


def read_part():
    access = signer("viewer").loads(request.headers.get("X-Cliply-Ticket", ""), max_age=3600)
    index = request.args.get("part", type=int)
    if index is None or not 0 <= index < access["parts"]:
        return error("Invalid part.", 400)
    if time.time() >= access["expires"]:
        return error("Recording expired.", 404)
    body = files("GET", "/" + part_id(access["id"], index) + "/download")
    return Response(body, mimetype="application/octet-stream")


def cleanup():
    if not equal(request.headers.get("Authorization"), "Bearer " + os.environ["CRON_SECRET"]):
        return error("Unauthorized.", 401)
    # A session can upload for one hour and remain available for one more.
    cutoff = time.time() - 3 * 3600
    expired = []
    cursor = None
    while True:
        queries = [{"method": "limit", "values": [100]}]
        if cursor:
            queries.append({"method": "cursorAfter", "values": [cursor]})
        page = json.loads(files("GET", fields=[("queries[]", json.dumps(q)) for q in queries]))["files"]
        for item in page:
            if (re.fullmatch(r"cl[0-9a-f]{30}(-[0-9]{3})?", item["$id"])
                    and datetime.fromisoformat(item["$createdAt"].replace("Z", "+00:00")).timestamp() < cutoff):
                expired.append(item["$id"])
        if len(page) < 100:
            break
        cursor = page[-1]["$id"]
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(remove, expired))
    return jsonify(removed=len(expired))


@app.errorhandler(BadSignature)
def invalid_ticket(_exc):
    return error("Invalid or expired transfer ticket.", 403)


@app.route("/", methods=["GET", "POST"])
@app.route("/api/clips", methods=["GET", "POST"])
def clips():
    if any(not os.environ.get(k) for k in CONFIG):
        return error("Cloud sharing is not configured. You can still download the recording.", 503)
    if request.method == "GET":
        return read_part() if "part" in request.args else cleanup()
    if request.mimetype == "application/octet-stream":
        return upload()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Expected a JSON request.", 400)
    action = data.get("action")
    if action == "prepare":
        return prepare(data)
    clip_id = data.get("id")
    if not isinstance(clip_id, str) or not re.fullmatch("cl[0-9a-f]{30}", clip_id):
        return error("Invalid link.", 404)
    meta = json.loads(files("GET", "/" + clip_id + "/download"))
    if action == "revoke":
        owner = data.get("owner")
        if not isinstance(owner, str) or not secrets.compare_digest(
                hashlib.sha256(owner.encode()).hexdigest(), meta["owner"]):
            return error("Only the uploader can revoke a recording.", 403)
        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(remove, [part_id(clip_id, i) for i in range(meta["parts"])]))
        remove(clip_id)
        return jsonify(success=True)
    remaining = int(meta["expires"] - time.time())
    if remaining <= 0:
        return error("Recording expired.", 404)
    if action == "info":
        return jsonify(ttl=remaining, size=meta["size"], mime=meta["mime"])
    password = data.get("password")
    if action != "verify" or not isinstance(password, str) or not check_password_hash(meta["password"], password):
        return error("Incorrect password.", 401)
    ticket = signer("viewer").dumps(dict(id=clip_id, parts=meta["parts"], expires=meta["expires"]))
    return jsonify(ticket=ticket, parts=meta["parts"])

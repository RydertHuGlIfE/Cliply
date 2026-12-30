"""Vercel control plane. Video bytes go directly between the browser and R2."""
import hashlib
import json
import os
import re
import secrets
import time

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from flask import Flask, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 4096
CONFIG = ("R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "CLIPLY_UPLOAD_CODE")


def storage():
    return boto3.client(
        "s3", endpoint_url=os.environ["R2_ENDPOINT"], region_name="auto",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        config=Config(signature_version="s3v4", request_checksum_calculation="when_required",
                      connect_timeout=4, read_timeout=8, retries={"max_attempts": 1}),
    )


@app.after_request
def private(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


def error(message, status):
    return jsonify(error=message), status


@app.errorhandler(BotoCoreError)
@app.errorhandler(ClientError)
def storage_error(exc):
    if isinstance(exc, ClientError) and exc.response["ResponseMetadata"]["HTTPStatusCode"] == 404:
        return error("Recording unavailable or expired.", 404)
    return error("Storage unavailable. Check the deployment configuration.", 503)


def prepare(data, bucket):
    code = data.get("code")
    if not isinstance(code, str) or not secrets.compare_digest(code.encode(), os.environ["CLIPLY_UPLOAD_CODE"].encode()):
        return error("Invalid uploader code.", 403)
    size, mime, ttl = data.get("size"), data.get("mime"), data.get("ttl")
    if type(size) is not int or not 0 < size <= 2 * 1024**3:
        return error("Choose a nonempty recording up to 2 GiB.", 400)
    if mime not in ("video/webm", "video/mp4") or ttl not in (300, 900, 3600):
        return error("Unsupported recording type or duration.", 400)

    client = storage()
    clip_id = secrets.token_hex(16)
    password, owner = secrets.token_urlsafe(12), secrets.token_urlsafe(32)
    meta = dict(password=generate_password_hash(password, method="pbkdf2:sha256:1000000"),
                owner=hashlib.sha256(owner.encode()).hexdigest(), ttl=ttl, size=size, mime=mime)
    client.put_object(Bucket=bucket, Key=f"clips/{clip_id}.json", Body=json.dumps(meta).encode(),
                      ContentType="application/json")
    url = client.generate_presigned_url("put_object", Params={
        "Bucket": bucket, "Key": f"clips/{clip_id}.video", "ContentType": mime,
        "ContentLength": size, "IfNoneMatch": "*",
    }, ExpiresIn=300)
    return jsonify(id=clip_id, upload=url, password=password, owner=owner, ttl=ttl,
                   shareUrl=f"/view/{clip_id}")


@app.route("/", methods=["POST"])
@app.route("/api/clips", methods=["POST"])
def clips():
    if any(not os.environ.get(key) for key in CONFIG) or len(os.environ["CLIPLY_UPLOAD_CODE"]) < 24:
        return error("Cloud sharing is not configured. You can still download the recording.", 503)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Expected a JSON request.", 400)
    bucket = os.environ["R2_BUCKET"]
    action = data.get("action")
    if action == "prepare":
        return prepare(data, bucket)
    clip_id = data.get("id")
    if not isinstance(clip_id, str) or not re.fullmatch("[a-f0-9]{32}", clip_id):
        return error("Invalid link.", 404)
    client = storage()
    key = f"clips/{clip_id}"
    meta = json.loads(client.get_object(Bucket=bucket, Key=key + ".json")["Body"].read())
    video = {"Bucket": bucket, "Key": key + ".video"}
    if action == "revoke":
        owner = data.get("owner")
        if not isinstance(owner, str) or not secrets.compare_digest(
                hashlib.sha256(owner.encode()).hexdigest(), meta["owner"]):
            return error("Only the uploader can revoke a recording.", 403)
        client.delete_object(**video)
        client.delete_object(Bucket=bucket, Key=key + ".json")
        return jsonify(success=True)

    head = client.head_object(**video)
    deadline = head["LastModified"].timestamp() + meta["ttl"]
    remaining = int(deadline - time.time())
    if remaining <= 0 or head["ContentLength"] != meta["size"] or head["ContentType"] != meta["mime"]:
        return error("Recording unavailable or expired.", 404)
    if action == "info":
        return jsonify(ttl=remaining, size=meta["size"], mime=meta["mime"])
    password = data.get("password")
    if action != "verify" or not isinstance(password, str) or not check_password_hash(meta["password"], password):
        return error("Incorrect password.", 401)
    remaining = int(deadline - time.time())
    if remaining < 1:
        return error("Recording expired.", 404)

    def signed(disposition):
        filename = "cliply." + meta["mime"].split("/")[1]
        return client.generate_presigned_url("get_object", Params={
            **video, "ResponseContentDisposition": f'{disposition}; filename="{filename}"',
            "ResponseCacheControl": "private, no-store",
        }, ExpiresIn=remaining)

    return jsonify(success=True, playback=signed("inline"), download=signed("attachment"))

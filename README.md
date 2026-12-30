# Cliply

Capture a tab, window or display at up to 60 fps. Add a webcam and live annotations, save a PNG frame, or share a password-protected recording. Choose [local setup](#install) for desktop tools or [Vercel deployment](#deploy-on-vercel) for internet sharing.

## Deploy on Vercel

No Cloudflare Tunnel, `cloudflared`, Wrangler, or local Cloudflare login is needed. Use the Cloudflare and Vercel dashboards. The site can record and download without a storage account. Hosted sharing requires R2 and an uploader code.

### How sharing works

```mermaid
sequenceDiagram
    actor Creator
    participant App as Cliply in the browser
    participant API as Vercel /api/clips
    participant R2 as Private Cloudflare R2
    actor Viewer
    Creator->>App: Record, annotate and review locally
    App->>API: Uploader code, size, type and lifetime
    API->>R2: Store password hash, revocation hash and settings
    API-->>App: Signed PUT URL, link, password and owner token
    App->>R2: Upload video directly over HTTPS
    Creator->>Viewer: Share link and password separately
    Viewer->>API: Open link and submit password
    API->>R2: Read metadata and check upload time
    API-->>Viewer: Signed playback and download URLs
    Viewer->>R2: Stream or download directly
    App->>API: Revoke using owner token
    API->>R2: Delete video and metadata
```

**Why two services?** Vercel hosts the frontend and runs a small Python function. Video bytes bypass the [function payload limit](https://vercel.com/docs/functions/limitations). R2 stores two private objects per clip under `clips/`, one video and one JSON metadata file. This avoids a database, server memory state, or a persistent filesystem on Vercel. A function restart does not break links.

**Who can do what?** Anyone can record locally. The site owner's uploader code authorizes a new upload. A separate random password unlocks one clip. The creator's revocation token stays in the current page, so revoke before closing or refreshing it. The R2 secret stays on Vercel. Treat [signed URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) as temporary bearer credentials. Anyone with one can use it until it expires or the object is removed.

**How long does a clip live?** The signed upload URL lasts five minutes. Playback access lasts 5, 15 or 60 minutes from upload completion. The API refuses expired links and limits signed reads to the remaining lifetime. Expiration cannot recall downloads or already buffered data. The bucket lifecycle rule below removes old objects separately, including abandoned uploads. For immediate deletion, use **Revoke link**. The hosted path relies on private R2 storage and provider-managed encryption at rest. It does not implement end-to-end encryption.

### One-time setup

1. In Cloudflare, enable R2, create a dedicated private bucket (for example `cliply-private`), and keep public access disabled. Copy its S3 endpoint, without the bucket name. In **Settings → Object lifecycle rules**, add a rule to delete objects with prefix `clips/` after **1 day**. [R2 lifecycle guide](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).
2. Create an [R2 API token](https://developers.cloudflare.com/r2/api/tokens/) with **Object Read & Write** scoped to this bucket. Save the Access Key ID and Secret Access Key when shown.
3. Import the Git repository into Vercel. Use the **repository root**, select **Other** as the framework preset, and use the build settings from `vercel.json`. The hosted build uses `frontend/dist`, `api/clips.py` and the root `requirements.txt`. The local Flask desktop service is separate.
4. Set the following server-side environment variables in Vercel before deploying. Never use the `VITE_` prefix for credentials. Redeploy after changes.

| Variable | Value |
| --- | --- |
| `R2_ENDPOINT` | S3 endpoint such as `https://ACCOUNT_ID.r2.cloudflarestorage.com` |
| `R2_BUCKET` | Private bucket name |
| `R2_ACCESS_KEY_ID` | R2 access key ID |
| `R2_SECRET_ACCESS_KEY` | R2 secret access key |
| `CLIPLY_UPLOAD_CODE` | A random secret of at least 24 characters shared only with trusted creators |

Generate a code with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Keep secrets in Vercel or an ignored local environment file. The committed `.env.example` contains placeholders only.

5. After deployment, open **R2 → bucket → Settings → CORS policy** and replace the example origin below with your exact production origin, without a trailing slash. Add each trusted custom domain or preview origin separately. [R2 CORS instructions](https://developers.cloudflare.com/r2/buckets/cors/).

```json
[
  {
    "AllowedOrigins": ["https://your-project.vercel.app"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type", "If-None-Match", "Range"],
    "ExposeHeaders": ["ETag", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```

6. Record a test clip, upload it with the creator code, then open the link in a private browser window. Try the wrong and correct passwords, seek, download, revoke, and reload. If uploads fail in the browser, check the exact CORS origin, bucket permissions and endpoint. Before opening the site broadly, configure Vercel rate limits on `/api/clips` and monitor R2 usage. Keep the uploader code private.

### Hosted and local features

| Feature | Vercel | Local |
| --- | --- | --- |
| Screen recording, webcam, browser audio, preview annotations | Yes | Yes |
| Desktop-wide overlay and optional PipeWire audio monitor | No | On supported desktops |
| Sharing | Internet link via private R2 | Same computer via Flask |
| Expiry | 5, 15 or 60 minutes | 15 minutes |

For hosted checks, install the root requirements in a virtual environment and run `python -m unittest discover -s tests -v`. These tests sign real URLs against mocked storage. Run `npm --prefix frontend run build -- --mode hosted` to check the production bundle.

## Install

Use Python 3.11–3.14, Node.js 22.12 or newer with npm, and a desktop browser that supports screen capture and MediaRecorder. Run the commands from the repository root.

**Linux or macOS**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
```

**Windows PowerShell**

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm --prefix frontend ci
```

## Run

Start Flask in one terminal. On Linux or macOS, run

```sh
.venv/bin/python backend/app.py
```

On Windows, run

```powershell
.\.venv\Scripts\python.exe backend\app.py
```

In another terminal, start the frontend on any platform.

```sh
npm --prefix frontend run dev -- --strictPort
```

Open [localhost:5173](http://localhost:5173). Vite forwards API calls to Flask on 127.0.0.1:5000. Keep both terminals running and press Ctrl+C in each to stop. If port 5000 is already in use, free it before starting Flask.

## Record and draw

1. Choose **1080p** or **720p**, and **60 fps** or **30 fps**. These are targets. The display, browser, available CPU, and source determine the actual frame rate. Keep Cliply visible when using the canvas or webcam.
2. Leave **Microphone** off to record without one. **System audio** and **Webcam** are independent.
3. For drawing over other apps, enable **Draw on desktop** and share the **entire display**. For drawing inside Cliply, leave it off and choose a different window or tab to avoid a repeating preview.
4. Click **Start recording** and accept the browser permissions. Use **Pen**, **Highlight**, **Arrow**, **Box**, or **Erase**. Touch any part of a mark with the eraser to remove that whole stroke or shape. Undo restores all marks removed in one swipe. Right-click on the desktop overlay or choose **Pointer** to interact with the app underneath. **Move** changes the toolbar edge. **Hide** collapses it. **Close** exits the toolbar while recording continues.
5. Stop and review the clip. **Download** saves a local WebM or MP4. **Upload & share** creates a link and a separate password. Use **Revoke link** to remove the uploaded copy early.

### Desktop support

The browser drawing tools work without a native overlay. Desktop drawing requires the API and browser to run on the same computer. The toolbar and marks may both appear in a whole-display recording. A tab or single-window capture excludes separate desktop windows.

| Platform | Desktop drawing |
| --- | --- |
| Windows and macOS | The Qt helper uses transparent, always-on-top windows. Grant screen-recording permission to the browser when prompted. |
| Linux with composited X11 | The Qt helper uses the X display. |
| Linux with Wayland | Install Quickshell for a native layer on compositors with layer-shell support. Otherwise Cliply tries Qt over XWayland when available. |

Desktop policies, protected windows, fullscreen apps, or unsupported compositors can prevent overlay capture. Try a short clip first. Use the preview drawing tools if the desktop toolbar is unavailable or excluded. With desktop drawing and no webcam, Cliply records the display track directly to avoid background tab rendering limits.

### System audio

Enable **System audio**, choose a browser tab, and select the browser's audio sharing checkbox. Watch the audio meter while sound is playing. Browser and OS support for window or whole-display audio varies.

On Linux, install `parec` (PulseAudio utilities) and `zenity` for an optional desktop output monitor. PipeWire systems need the PulseAudio compatibility service. **Automatic** uses the browser track when available. If the track is missing, Cliply asks for permission to capture the default output. Select **Desktop output** to use this path directly when the browser track is silent. This captures sound from **all apps** on that output. Cancel the prompt and disable System audio to record silently. Other platforms use the audio shared by the browser.

### Shortcuts and review

Toggle **3s countdown** to give yourself time to switch windows. In the browser preview use **V** for Pointer, **P** for Pen, **H** for Highlight, **A** for Arrow, **B** for Box, **E** for Eraser, and **F** to expand. Use Ctrl/Cmd+Z to undo and Space to pause or resume when focus is outside buttons and fields.

On the review screen you can rename the local file, change playback speed from 0.5× to 2×, or pause and choose **Save frame** to export a PNG. Playback speed only affects the preview.

## Local privacy and sharing

- A recording stays local unless you upload it. Local downloads are ordinary video files. The 2 GiB upload limit applies to each recording.
- Flask encrypts new uploads in 1 MiB chunks using AES-256-GCM, a fresh key per recording and a distinct nonce per chunk. Files live in `backend/uploads/temporary/`. Keys and metadata live in the server process. The server can decrypt the files for authorized playback.
- The server stores a salted PBKDF2-SHA256 password hash with 1,000,000 iterations. Playback and revocation use separate path-scoped HTTP-only cookies. Share passwords separately from links.
- The server checks expiry on every request. A background task removes expired encrypted files. Restarting Flask invalidates links immediately. Earlier plaintext recordings are left untouched.
- Local links point to localhost and work on the same computer. Keep desktop controls bound to loopback. Use the hosted build for remote sharing.

## Checks

```sh
node --test frontend/tests/ink.test.mjs
npm --prefix frontend run lint
npm --prefix frontend run build
.venv/bin/python -m unittest discover -s backend -v
```

Use `.\.venv\Scripts\python.exe` for the Python command on Windows. The backend tests use temporary storage and simulated audio devices.

# Cliply

Capture a tab, window or display at up to 60 fps. Add a webcam and live annotations, save a PNG frame, or share a password-protected recording. Choose [local setup](#install) for desktop tools or [Vercel deployment](#deploy-on-vercel) for internet sharing.

## Deploy on Vercel

Recording and saving locally work without an account. For internet sharing, Vercel serves the UI and Python API, and Appwrite Storage holds recordings in a private bucket.

### One-time setup

1. Create a dedicated project in the [Appwrite Console](https://cloud.appwrite.io). Copy its regional API endpoint and project ID.
2. Under Storage, create a private bucket with ID `cliply-private`. Leave public permissions empty. Allow files of at least 4 MiB and include `bin` if you restrict extensions.
3. Create a [server API key](https://appwrite.io/docs/advanced/platform/api-keys) with only `files.read` and `files.write` scopes. Keep it out of browser code and Git.
4. Generate a random secret for scheduled cleanup.

```sh
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

5. Import the repository root in Vercel using the Other preset. Keep the build settings from [vercel.json](vercel.json). In Project Settings → Environment Variables, set the six production values in [.env.example](.env.example). Never add a `VITE_` prefix.

| Variable | Value |
| --- | --- |
| `APPWRITE_ENDPOINT` | Regional endpoint including `/v1` |
| `APPWRITE_PROJECT_ID` | Project ID |
| `APPWRITE_BUCKET_ID` | The bucket ID shown beside its name in Appwrite Storage |
| `APPWRITE_API_KEY` | Server key from step 3 |
| `CRON_SECRET` | Random secret from step 4 |

6. Deploy or redeploy after changing variables. Record a short clip, enter the upload code, and open the resulting link in a private window. Verify playback with its password, revoke the link from the original tab, then reload the viewer to confirm access is gone.

### How sharing works

```mermaid
flowchart LR
  Recorder -->|Upload code and video parts| API[Vercel API]
  API -->|Private files and metadata| Storage[Appwrite Storage]
  Viewer -->|Password| API
  Storage -->|Video parts| API
  API -->|Authorized download| Viewer
  Cron[Vercel Cron] -->|Daily cleanup| API
```

- Anyone can upload a recording without an account or uploader code, up to 100 MiB per clip. The browser uploads 4 MiB parts through the API to stay below [Vercel's request limit](https://vercel.com/docs/functions/limitations). Only the server contacts Appwrite. Uploads must finish within one hour.
- In the Vercel project, add a Firewall rate limit rule for `POST /api/clips`, keyed by IP, set to 35 requests per 10 minutes, with the action set to block. This allows one full 100 MiB upload in a window while slowing repeated uploads. Vercel Hobby allows one rate limit rule per project. IP limits reduce abuse, but they cannot stop many different IPs.
- After the final part, the API returns a share link, password and owner token. It stores hashes of the password and owner token. Send the password separately. The server can read the video, so sharing is not end-to-end encrypted.
- The viewer exchanges the password for a signed ticket and downloads all parts before playback. Large recordings need enough browser memory and bandwidth. Each shared recording is limited to 100 MiB.
- Links expire after 5, 15 or 60 minutes. To remove the files sooner, revoke from the original tab before closing it. Expiry and revocation cannot recall downloaded copies.
- [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) calls `/api/clips` daily at 03:15 UTC in production. It removes Cliply files older than three hours, including abandoned uploads. Expired files still consume space until cleanup succeeds.

### Hosted and local features

| Feature | Vercel | Local |
| --- | --- | --- |
| Screen recording, webcam, browser audio, preview annotations | Yes | Yes |
| Desktop-wide overlay and optional PipeWire audio monitor | No | On supported desktops |
| Sharing | Internet link via private Appwrite Storage | Same computer via Flask |
| Expiry | 5, 15 or 60 minutes | 15 minutes |

For hosted checks, install the root requirements in a virtual environment and run `python -m unittest discover -s tests -v`. These tests simulate Appwrite Storage and exercise signed transfers, expiry and deletion. Run `npm --prefix frontend run build -- --mode hosted` to check the production bundle.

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

- A recording stays local unless you upload it. Local downloads are ordinary video files. The 100 MiB limit applies to hosted sharing.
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

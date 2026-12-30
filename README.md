# Cliply

Record a screen, window, or tab. Draw over the recording, add a webcam, and download the result or create a password-protected link that expires after 15 minutes. Cliply runs locally with a React frontend and a Flask API.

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

## Privacy and sharing

- A recording stays local unless you upload it. Local downloads are ordinary video files. The 2 GiB upload limit applies to each recording.
- Flask encrypts new uploads in 1 MiB chunks using AES-256-GCM, a fresh key per recording and a distinct nonce per chunk. Files live in `backend/uploads/temporary/`. Keys and metadata live in the server process. The server can decrypt the files for authorized playback.
- The server stores a salted PBKDF2-SHA256 password hash with 1,000,000 iterations. Playback and revocation use separate path-scoped HTTP-only cookies. Share passwords separately from links.
- The server checks expiry on every request. A background task removes expired encrypted files. Restarting Flask invalidates links immediately. Earlier plaintext recordings are left untouched.
- The default links point to localhost and work on the same computer. This setup is for local use. Keep desktop controls bound to loopback. Remote sharing requires a separately hosted HTTPS service.

## Checks

```sh
node --test frontend/tests/ink.test.mjs
npm --prefix frontend run lint
npm --prefix frontend run build
.venv/bin/python -m unittest discover -s backend -v
```

Use `.\.venv\Scripts\python.exe` for the Python command on Windows. The backend tests use temporary storage and simulated audio devices.

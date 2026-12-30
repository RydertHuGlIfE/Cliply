# Cliply

Capture your screen, draw over it while recording, and share short clips with a private link. Cliply runs in the browser on Windows, macOS, and Linux.

## Screenshots

<img width="714" height="958" alt="image" src="https://github.com/user-attachments/assets/4bb2cbeb-88b7-4cab-9eab-200a5c529c48" />

## Features

- Record a browser tab, window, or display at 30 or 60 fps.
- Add webcam, microphone, or browser-provided system audio.
- Annotate the preview with pen, highlighter, arrow, box, and whole-mark eraser tools.
- Use the optional desktop overlay for drawing across apps.
- Review and download recordings, adjust preview speed, and save a frame as PNG.
- Create password-protected share links that expire after 5, 15, or 60 minutes.
- Revoke a hosted link to immediately delete its video parts and metadata from Appwrite Storage.

## Install

Requirements include Node.js 20 or newer and Python 3.10 or newer. Desktop-wide drawing needs the optional Qt helper. Linux Wayland may need Quickshell.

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

Start the local API in one terminal.

```sh
.venv/bin/python backend/app.py
```

On Windows, use `\.venv\Scripts\python.exe backend\app.py`.

Start the frontend in another terminal.

```sh
npm --prefix frontend run dev -- --strictPort
```

Open [http://localhost:5173](http://localhost:5173). Vite forwards local API calls to Flask on `127.0.0.1:5000`. Stop both processes with Ctrl+C.

## Record and draw

1. Choose 1080p or 720p and a target frame rate of 30 or 60 fps. Actual performance depends on the display, browser, and CPU.
2. Choose the screen or window to capture. Enable microphone, system audio, or webcam as needed.
3. For drawing across apps, enable **Draw on desktop** and share the whole display. Otherwise, draw on the preview canvas.
4. Start recording and use the annotation toolbar. The eraser removes the whole mark it touches. Undo restores marks removed in the last erase gesture.
5. Stop to review. Download a local copy, or create a hosted private link. The hosted service accepts clips up to 100 MiB.

### Desktop support

Browser preview drawing works without the native helper. Desktop drawing uses transparent always-on-top windows.

| Platform | Desktop drawing |
| --- | --- |
| Windows and macOS | Qt helper. Grant screen-recording permission when prompted. |
| Linux with composited X11 | Qt helper uses the X display. |
| Linux with Wayland | Quickshell on supported compositors, otherwise Qt over XWayland when available. |

Desktop policies, protected windows, fullscreen apps, or unsupported compositors can prevent overlay capture. Use preview drawing if the overlay is unavailable.

### System audio

Enable **System audio**, choose a browser tab, and select the browser's audio sharing checkbox. Support for window and display audio varies by browser and operating system.

On Linux, install `parec` and `zenity` for the optional desktop output monitor. PipeWire systems need PulseAudio compatibility. The desktop output option captures audio from all apps on that output.

### Shortcuts and review

Use V for Pointer, P for Pen, H for Highlight, A for Arrow, B for Box, E for Eraser, and F to expand the preview. Ctrl/Cmd+Z undoes. Space pauses or resumes when focus is outside buttons and fields.

On review, rename the local file, change preview speed from 0.5× to 2×, or save a paused frame as PNG.

## Sharing and privacy

A recording stays on your device until you choose to share it. Hosted shares are stored in a private Appwrite bucket. Viewers need the link and its separate password. The server can read uploaded video, so hosted sharing is password-protected and uses HTTPS, but it is not end-to-end encrypted.

Expiry stops the viewer from opening the clip right away. Scheduled cleanup deletes the expired files later. **Revoke link** calls Appwrite to delete the hosted video parts and metadata immediately. Downloaded copies cannot be recalled.

Local sharing runs through Flask on the same computer. It encrypts new uploads with AES-256-GCM and removes expired files in the background. Restarting Flask invalidates local links.

## Checks

```sh
node --test frontend/tests/ink.test.mjs
npm --prefix frontend run lint
npm --prefix frontend run build
.venv/bin/python -m unittest discover -s backend -v
```

On Windows, use `\.venv\Scripts\python.exe -m unittest discover -s backend -v`.

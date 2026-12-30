import { openMonitor, openOverlay } from './desktop'

export function stopStream(stream) {
    stream?.getTracks().forEach(track => track.stop())
}

async function videoSource(stream) {
    const video = document.createElement('video')
    video.playsInline = video.muted = true
    video.srcObject = stream
    try {
        await video.play()
        return video
    } catch (error) {
        stopStream(stream)
        throw error
    }
}

export async function chooseScreen({ systemAudio, monitor, desktop, resolution, fps }) {
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
        throw new Error('Screen capture needs a supported desktop browser on localhost or HTTPS.')
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
            frameRate: { ideal: fps, max: 60 },
            width: { ideal: resolution * 16 / 9 }, height: { ideal: resolution },
            ...(desktop && { displaySurface: 'monitor' }),
        },
        audio: systemAudio && !monitor ? { suppressLocalAudioPlayback: false } : false,
        systemAudio: systemAudio && !monitor ? 'include' : 'exclude',
        windowAudio: systemAudio && !monitor ? 'system' : 'exclude',
        selfBrowserSurface: 'exclude',
        preferCurrentTab: false,
    })
    return videoSource(stream)
}

export class Recording {
    constructor(stage) {
        this.stage = stage
        this.controller = new AbortController()
        this.meters = []
        this.streams = []
        this.chunks = []
    }

    async device(constraints) {
        const stream = await navigator.mediaDevices.getUserMedia(constraints)
        if (this.closed) {
            stopStream(stream)
            throw new Error('Recording cancelled.')
        }
        this.streams.push(stream)
        return stream
    }

    async addAudio(options, screen, stream, notify) {
        if (!options.systemAudio && !options.mic) return
        const ctx = this.audioContext = new AudioContext()
        await ctx.resume()
        const destination = ctx.createMediaStreamDestination()
        const input = track => ctx.createMediaStreamSource(new MediaStream([track]))
        const attach = (name, source) => {
            const analyser = ctx.createAnalyser()
            analyser.fftSize = 1024
            const samples = new Float32Array(analyser.fftSize)
            source.connect(analyser).connect(destination)
            this.meters.push({ name, level() {
                analyser.getFloatTimeDomainData(samples)
                let peak = 0
                for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
                return Math.min(1, Math.sqrt(peak))
            } })
        }
        if (options.systemAudio) {
            const track = screen.getAudioTracks().find(t => t.readyState === 'live' && t.enabled)
            if (track && !options.monitor) {
                track.onended = () => notify('Browser audio ended. The screen is still recording.')
                attach('Shared audio', input(track))
            } else {
                notify('Allow desktop audio in the system dialog to include sound from all apps.')
                const monitor = await openMonitor(ctx, this.controller.signal,
                    () => notify('Desktop audio disconnected. The screen is still recording.'))
                attach('Desktop audio', monitor)
                notify('')
            }
        }
        if (options.mic) {
            try {
                const mic = await this.device({ audio: true })
                attach('Microphone', input(mic.getAudioTracks()[0]))
            } catch (err) {
                if (this.closed) throw err
                notify('Microphone unavailable. Recording will continue without it.')
            }
        }
        if (this.meters.length) stream.addTrack(destination.stream.getAudioTracks()[0])
    }

    async start(options, onStop, onError, notify) {
        const stage = this.stage
        const screen = stage.video.srcObject
        const track = screen.getVideoTracks()[0]
        const surface = track.getSettings().displaySurface
        if (options.desktop && surface && surface !== 'monitor') {
            throw new Error('Choose Entire screen to include desktop drawings, or turn off Draw on desktop.')
        }
        if (options.camera) {
            const source = await this.device({ video: { width: 640, height: 480 } })
            stage.camera = await videoSource(source)
        }
        if (this.closed || !screen.active) throw new Error('Screen sharing ended.')
        // A monitor capture already contains Wayland ink. Record the native track
        // directly so switching apps won't throttle video to the tab's paint rate.
        const direct = options.desktop && !options.camera
        if (direct) {
            await track.applyConstraints({
                frameRate: { ideal: options.fps, max: options.fps },
                height: { ideal: options.resolution, max: options.resolution },
                width: { ideal: options.resolution * 16 / 9, max: options.resolution * 16 / 9 },
            })
            stage.suspend()
        }
        // The compositor already paces draws at the selected frame rate. Capture each
        // repaint, avoiding a second unsynchronised timer dropping alternate frames.
        const stream = direct ? new MediaStream([track]) : stage.canvas.captureStream()
        this.streams.push(stream)
        await this.addAudio(options, screen, stream, notify)
        if (options.desktop) {
            await openOverlay(this.controller.signal,
                () => notify('The desktop toolbar was closed. Screen capture is still running.'))
        }
        if (this.closed || !screen.active) throw new Error('Screen sharing ended.')
        const audio = stream.getAudioTracks()
        const types = ['vp8', 'vp9'].map(codec => 'video/webm;codecs=' + codec + (audio.length ? ',opus' : ''))
        const mimeType = [...types, 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type))
        if (!mimeType) throw new Error('This browser cannot record WebM or MP4.')
        const recorder = this.recorder = new MediaRecorder(stream, {
            mimeType, videoBitsPerSecond: options.fps === 60 ? 10_000_000 : 6_000_000,
        })
        recorder.ondataavailable = event => {
            if (event.data.size && !this.closed) this.chunks.push(event.data)
        }
        recorder.onerror = event => {
            if (this.closed) return
            this.close()
            onError(event.error || new Error('The browser could not save this recording.'))
        }
        recorder.onstop = () => {
            if (this.closed) return
            const blob = new Blob(this.chunks, { type: mimeType })
            this.close()
            if (blob.size) onStop(blob)
            else onError(new Error('No frames were captured. Try recording a longer clip.'))
        }
        recorder.start(1000)
        this.started = performance.now()
        this.elapsed = 0
    }

    seconds() {
        const now = this.started === null ? 0 : performance.now() - this.started
        return Math.floor((this.elapsed + now) / 1000)
    }

    pause() {
        if (this.recorder.state === 'recording') {
            this.recorder.pause()
            this.elapsed += performance.now() - this.started
            this.started = null
            return true
        }
        if (this.recorder.state === 'paused') {
            this.recorder.resume()
            this.started = performance.now()
        }
        return false
    }

    stop() {
        if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop()
    }

    close() {
        this.closed = true
        this.controller.abort()
        this.stop()
        this.streams.forEach(stopStream)
        this.audioContext?.close()
        this.stage.camera = null
        this.chunks = []
    }
}

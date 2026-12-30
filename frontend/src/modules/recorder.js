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

export async function chooseScreen(systemAudio) {
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
        throw new Error('Screen capture needs a supported desktop browser on localhost or HTTPS.')
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 60, max: 60 }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: systemAudio,
        selfBrowserSurface: 'exclude',
        preferCurrentTab: false,
    })
    return videoSource(stream)
}

export class Recording {
    constructor(stage) {
        this.stage = stage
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

    async start(options, onStop, onError) {
        const stage = this.stage
        const screen = stage.video.srcObject
        const audio = options.systemAudio ? screen.getAudioTracks() : []
        if (options.mic) audio.push(...(await this.device({ audio: true })).getAudioTracks())
        if (options.camera) {
            const source = await this.device({ video: { width: 640, height: 480 } })
            stage.camera = await videoSource(source)
        }
        if (this.closed || !screen.active) throw new Error('Screen sharing ended.')
        const stream = stage.canvas.captureStream(options.fps)
        this.streams.push(stream)
        if (audio.length > 1) {
            const ctx = this.audioContext = new AudioContext()
            const destination = ctx.createMediaStreamDestination()
            for (const track of audio) ctx.createMediaStreamSource(new MediaStream([track])).connect(destination)
            await ctx.resume()
            stream.addTrack(destination.stream.getAudioTracks()[0])
        } else if (audio.length) {
            stream.addTrack(audio[0])
        }
        if (this.closed) throw new Error('Recording cancelled.')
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
        this.stop()
        this.streams.forEach(stopStream)
        this.audioContext?.close()
        this.stage.camera = null
        this.chunks = []
    }
}

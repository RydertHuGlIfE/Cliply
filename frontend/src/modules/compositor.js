// Paint the screen, camera and ink into the same pixels MediaRecorder receives.
export class CanvasCompositor {
    constructor(canvas) {
        this.canvas = canvas
        this.ctx = canvas.getContext('2d')
        this.ink = document.createElement('canvas')
        this.history = []
        this.cameraSize = 0.24
        this.mirrored = true
        this.cameraPos = { x: 0.97, y: 0.95 }
        this.resize(1600, 900)
    }

    resize(width, height) {
        this.canvas.width = this.ink.width = width
        this.canvas.height = this.ink.height = height
        this.clear()
    }

    show(video, resolution, fps) {
        this.video = video
        const scale = Math.min(1, resolution / video.videoHeight, resolution * 16 / 9 / video.videoWidth)
        const even = n => Math.max(2, Math.round(n * scale / 2) * 2)
        this.resize(even(video.videoWidth), even(video.videoHeight))
        this.fps = fps
        this.nextFrame = 0
        cancelAnimationFrame(this.frame)
        clearInterval(this.background)
        this.loop()
        // Browsers stop animation frames when a different tab becomes active.
        this.background = setInterval(() => {
            if (document.hidden) this.paint()
        }, 1000 / fps)
    }

    loop = (now = performance.now()) => {
        if (now >= this.nextFrame - 1) {
            this.paint()
            const interval = 1000 / this.fps
            this.nextFrame = now - this.nextFrame > interval ? now + interval : this.nextFrame + interval
        }
        this.frame = requestAnimationFrame(this.loop)
    }

    stop() {
        cancelAnimationFrame(this.frame)
        clearInterval(this.background)
        this.video = this.camera = null
        this.resize(1600, 900)
    }

    resizeCamera(percent) {
        this.cameraSize = percent / 100
    }

    mirrorCamera() {
        this.mirrored = !this.mirrored
    }

    cameraRect() {
        const { width, height } = this.canvas
        const size = Math.min(width, height) * this.cameraSize
        return {
            size,
            x: Math.round((width - size) * this.cameraPos.x),
            y: Math.round((height - size) * this.cameraPos.y),
        }
    }

    paint() {
        const { ctx, video, camera, canvas } = this
        const { width, height } = canvas
        if (video?.readyState >= 2) {
            // Letterbox the source if a shared window changes its aspect ratio.
            const scale = Math.min(width / video.videoWidth, height / video.videoHeight)
            const w = video.videoWidth * scale, h = video.videoHeight * scale
            ctx.fillStyle = '#08090a'
            ctx.fillRect(0, 0, width, height)
            ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h)
        } else {
            ctx.clearRect(0, 0, width, height)
        }
        if (camera?.readyState >= 2) {
            const { x, y, size } = this.cameraRect()
            const crop = Math.min(camera.videoWidth, camera.videoHeight)
            ctx.save()
            ctx.translate(x + size / 2, y + size / 2)
            if (this.mirrored) ctx.scale(-1, 1)
            ctx.beginPath()
            ctx.arc(0, 0, size / 2, 0, 2 * Math.PI)
            ctx.clip()
            ctx.drawImage(camera, (camera.videoWidth - crop) / 2, (camera.videoHeight - crop) / 2,
                crop, crop, -size / 2, -size / 2, size, size)
            ctx.strokeStyle = '#ffffff'
            ctx.lineWidth = size * 0.035
            ctx.stroke()
            ctx.restore()
        }
        if (this.history.length || this.stroke) ctx.drawImage(this.ink, 0, 0)
    }

    start(point, tool, color) {
        if (tool === 'cursor') {
            if (!this.camera) return
            const { x, y, size } = this.cameraRect()
            if (Math.hypot(point.x - x - size/2, point.y - y - size/2) <= size/2)
                this.drag = { x: point.x - x, y: point.y - y }
            return
        }
        this.stroke = { tool, color, points: [point] }
        this.redraw()
    }

    move(point) {
        if (this.drag) {
            const { width, height } = this.canvas
            const { size } = this.cameraRect()
            const clamp = n => Math.min(1, Math.max(0, n))
            this.cameraPos = {
                x: clamp((point.x - this.drag.x) / (width - size)),
                y: clamp((point.y - this.drag.y) / (height - size)),
            }
        } else if (this.stroke) {
            this.stroke.points.push(point)
            this.redraw()
        }
    }

    end() {
        this.drag = null
        if (this.stroke) this.history.push(this.stroke)
        this.stroke = null
    }

    undo() {
        this.history.pop()
        this.redraw()
    }

    clear() {
        this.history = []
        this.stroke = this.drag = null
        this.redraw()
    }

    // Rebuild the ink layer only on edits, never for every video frame.
    redraw() {
        const ctx = this.ink.getContext('2d')
        const { width, height } = this.ink
        ctx.clearRect(0, 0, width, height)
        const scale = Math.max(width, height) / 1600
        for (const stroke of [...this.history, this.stroke]) {
            if (!stroke) continue
            const { tool, color, points } = stroke
            const a = points[0], b = points.at(-1)
            ctx.save()
            ctx.strokeStyle = color
            ctx.lineCap = ctx.lineJoin = 'round'
            ctx.lineWidth = scale * (tool === 'eraser' ? 46 : tool === 'marker' ? 30 : 7)
            if (tool === 'eraser') ctx.globalCompositeOperation = 'destination-out'
            if (tool === 'marker') ctx.globalAlpha = 0.4
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            if (tool === 'box') {
                ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y)
            } else if (tool === 'arrow') {
                const angle = Math.atan2(b.y - a.y, b.x - a.x)
                const length = Math.min(scale * 34, Math.hypot(b.y - a.y, b.x - a.x) * 0.45)
                ctx.lineTo(b.x, b.y)
                for (const offset of [-0.55, 0.55]) {
                    ctx.moveTo(b.x, b.y)
                    ctx.lineTo(b.x - length * Math.cos(angle + offset), b.y - length * Math.sin(angle + offset))
                }
            } else {
                for (const p of points) ctx.lineTo(p.x, p.y)
                if (points.length === 1) ctx.lineTo(a.x + 0.01, a.y)
            }
            ctx.stroke()
            ctx.restore()
        }
        if (!this.video) this.paint()
    }
}

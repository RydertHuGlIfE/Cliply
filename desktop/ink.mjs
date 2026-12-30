// The web canvas and Qt desktop surface share the same paths for paint and hit testing.
function outline({ tool, points, scale }) {
    const a = points[0], b = points[points.length - 1]
    if (tool === 'box') return [a, { x: a.x, y: b.y }, b, { x: b.x, y: a.y }, a]
    if (tool === 'arrow') {
        const angle = Math.atan2(b.y - a.y, b.x - a.x)
        const length = Math.min(34 * scale, Math.hypot(b.x - a.x, b.y - a.y) * 0.45)
        const tip = offset => ({
            x: b.x - length * Math.cos(angle + offset),
            y: b.y - length * Math.sin(angle + offset),
        })
        return [a, b, tip(-0.55), b, tip(0.55)]
    }
    return points.length === 1 ? [a, { x: a.x + 0.1, y: a.y }] : points
}

function distance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y
    const projection = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)
    const t = Math.max(0, Math.min(1, projection))
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

function side(a, b, p) {
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
}

// Test the swept eraser segment, including fast moves between pointer events.
function touches(stroke, from, to) {
    const path = outline(stroke)
    const radius = stroke.width / 2 + 6 * stroke.scale
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i]
        if (side(a, b, from) * side(a, b, to) < 0 && side(from, to, a) * side(from, to, b) < 0) return true
        if (distance(from, a, b) <= radius || distance(to, a, b) <= radius ||
            distance(a, from, to) <= radius || distance(b, from, to) <= radius) return true
    }
    return false
}

export class Ink {
    constructor() {
        this.strokes = []
        this.history = []
        this.end()
    }

    save() {
        this.history.push(this.strokes.slice())
        if (this.history.length > 100) this.history.shift()
    }

    begin(point, tool, color, scale) {
        this.end()
        if (tool === 'eraser') {
            this.last = point
            this.move(point)
        } else {
            this.save()
            this.current = { tool, color, points: [point], scale, width: scale * (tool === 'marker' ? 30 : 7) }
            this.strokes.push(this.current)
        }
    }

    move(point) {
        if (this.last) {
            const kept = this.strokes.filter(stroke => !touches(stroke, this.last, point))
            this.last = point
            if (kept.length === this.strokes.length) return false
            if (!this.erased) this.save()
            this.erased = true
            this.strokes = kept
        } else if (this.current) {
            const { points, tool } = this.current
            if (tool === 'box' || tool === 'arrow') points.length = 1
            points.push(point)
        } else return false
        return true
    }

    end() {
        this.last = this.current = null
        this.erased = false
    }

    undo() {
        this.end()
        if (this.history.length) this.strokes = this.history.pop()
    }

    clear() {
        this.end()
        if (this.strokes.length) this.save()
        this.strokes = []
    }

    paint(ctx, width, height) {
        ctx.clearRect(0, 0, width, height)
        ctx.lineCap = ctx.lineJoin = 'round'
        for (const stroke of this.strokes) {
            const path = outline(stroke)
            ctx.strokeStyle = stroke.color
            ctx.lineWidth = stroke.width
            ctx.globalAlpha = stroke.tool === 'marker' ? 0.43 : 1
            ctx.beginPath()
            ctx.moveTo(path[0].x, path[0].y)
            for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y)
            ctx.stroke()
        }
        ctx.globalAlpha = 1
    }
}

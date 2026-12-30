async function connect(name, signal) {
    const response = await fetch('/api/desktop/' + name, {
        method: 'POST', headers: { 'X-Cliply-Desktop': '1' }, signal,
    })
    if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new Error(data?.error || 'The local Cliply desktop helper is unavailable.')
    }
    return response.body.getReader()
}

// Drain the stream so the backend can detect disconnection and close the helper.
async function pump(reader, signal, consume, ended) {
    try {
        while (!signal.aborted) {
            const { done, value } = await reader.read()
            if (done) break
            consume(value)
        }
    } catch {
        // Cancelling a reader on stop is expected.
    } finally {
        if (!signal.aborted) ended()
    }
}

export async function openOverlay(signal, ended) {
    const reader = await connect('overlay', signal)
    pump(reader, signal, () => {}, ended)
}

export async function openMonitor(context, signal, ended) {
    const reader = await connect('audio', signal)
    const output = context.createGain()
    let pending = new Uint8Array()
    let nextStart = 0
    // PipeWire supplies signed 16-bit stereo. HTTP can split a frame anywhere.
    function enqueue(bytes) {
        const data = new Uint8Array(pending.length + bytes.length)
        data.set(pending)
        data.set(bytes, pending.length)
        const frames = Math.floor(data.length / 4)
        pending = data.slice(frames * 4)
        if (!frames) return
        const buffer = context.createBuffer(2, frames, 48000)
        const view = new DataView(data.buffer)
        for (let channel = 0; channel < 2; channel++) {
            const samples = buffer.getChannelData(channel)
            for (let i = 0; i < frames; i++) samples[i] = view.getInt16(i * 4 + channel * 2, true) / 32768
        }
        const now = context.currentTime
        if (nextStart > now + 0.4) return
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(output)
        if (nextStart < now) nextStart = now + 0.06
        source.start(nextStart)
        nextStart += buffer.duration
    }
    const first = await reader.read()
    if (first.done) throw new Error('The desktop audio monitor could not start.')
    enqueue(first.value)
    pump(reader, signal, enqueue, ended)
    return output
}

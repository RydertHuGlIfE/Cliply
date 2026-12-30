export const hosted = import.meta.env.MODE === 'hosted'

export async function cloud(action, params, signal) {
    const response = await fetch('/api/clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, action }),
        signal,
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) throw new Error(data?.error || 'Cloud sharing is unavailable.')
    return data
}

async function transfer(ticket, { part, body, signal }) {
    const headers = { 'X-Cliply-Ticket': ticket }
    if (body) headers['Content-Type'] = 'application/octet-stream'
    const response = await fetch(body ? '/api/clips' : '/api/clips?part=' + part, {
        method: body ? 'POST' : 'GET', headers, body, signal,
    })
    if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new Error(data?.error || 'Transfer failed. Check your connection and try again.')
    }
    return body ? response.json() : response.blob()
}

export async function uploadCloud(blob, onProgress, options) {
    const mime = blob.type.split(';')[0]
    let result = await cloud('prepare', { ttl: options.ttl, size: blob.size, mime })
    const { partSize } = result
    for (let start = 0; start < blob.size; start += partSize) {
        const end = Math.min(start + partSize, blob.size)
        result = await transfer(result.ticket, { body: blob.slice(start, end) })
        onProgress(Math.round(100 * end / blob.size))
    }
    return { ...result, shareUrl: new URL(result.shareUrl, location.origin).href }
}

export async function loadCloud(id, password, info, onProgress, signal) {
    const { ticket, parts } = await cloud('verify', { id, password }, signal)
    const chunks = []
    for (let part = 0; part < parts; part++) {
        chunks.push(await transfer(ticket, { part, signal }))
        onProgress(Math.round(100 * (part + 1) / parts))
    }
    const video = new Blob(chunks, { type: info.mime })
    if (video.size !== info.size) throw new Error('Incomplete recording. Please retry.')
    return video
}

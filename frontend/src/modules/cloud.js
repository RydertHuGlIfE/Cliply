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

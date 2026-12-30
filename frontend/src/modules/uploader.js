import { uploadCloud, hosted } from './cloud'

export async function uploadBlob(blob, onProgress, options) {
    const mime = blob.type.split(';')[0]
    if (hosted) return uploadCloud(blob, onProgress, options)
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', '/upload')
        xhr.responseType = 'json'
        xhr.setRequestHeader('Content-Type', mime)
        xhr.upload.onprogress = event => {
            if (event.lengthComputable) onProgress(Math.round(100 * event.loaded / event.total))
        }
        xhr.onload = () => {
            if (xhr.status === 200 && xhr.response?.id) {
                resolve({ ...xhr.response, shareUrl: new URL(xhr.response.shareUrl, location.origin).href })
            } else {
                reject(new Error(xhr.response?.error || 'Upload failed. Check that the Cliply API is running.'))
            }
        }
        xhr.onerror = () => reject(new Error('Connection lost. Try uploading again.'))
        xhr.send(blob)
    })
}

export function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

export function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60)
    return [minutes, seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
}

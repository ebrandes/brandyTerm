// Content types of the files sent to another machine. Media types come from the artifact viewer.
import { extname } from 'node:path'
import { mediaType } from '../artifact-media.ts'

const MIMES: Record<string, string> = {
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown', '.json': 'application/json',
  '.csv': 'text/csv', '.html': 'text/html', '.htm': 'text/html', '.svg': 'image/svg+xml',
  '.opus': 'audio/ogg', '.aac': 'audio/aac', '.flac': 'audio/flac', '.bmp': 'image/bmp', '.ico': 'image/x-icon',
  // what a page loads next to it: a module script with another type does not run
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.vtt': 'text/vtt', '.xml': 'application/xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json'
}

export const mimeOf = (path: string): string =>
  mediaType(path) ?? MIMES[extname(path).toLowerCase()] ?? 'application/octet-stream'

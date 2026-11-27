// May the system's default app open this without running anything? Used before every shell.openPath.
import { closeSync, openSync, readSync } from 'node:fs'
import { basename, extname } from 'node:path'

/** documents, media and sources no system runs on double click; anything else is only shown in its folder */
const PASSIVE = new Set(
  (
    'md markdown mmd txt text log csv tsv json jsonl yaml yml toml ini xml srt vtt ass pdf rtf doc docx xlsx xls pptx ppt odt ods odp pages numbers key ' +
    'png jpg jpeg gif webp avif heic bmp tif tiff ico svg psd mp4 m4v mov webm mkv avi mp3 wav m4a aac flac ogg opus html htm css scss ts tsx jsx rs go java c h cpp swift kt sql'
  ).split(' ')
)

/** the first bytes of a script or a native program: #!, Windows MZ, ELF, Mach-O (both byte orders, fat) */
const PROGRAM = ['2321', '4d5a', '7f454c46', 'feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe'].map((h) => Buffer.from(h, 'hex'))

function looksLikeProgram(path: string): boolean {
  const head = Buffer.alloc(4)
  const fd = openSync(path, 'r')
  try {
    const read = readSync(fd, head, 0, 4, 0)
    return PROGRAM.some((magic) => magic.length <= read && head.subarray(0, magic.length).equals(magic))
  } finally {
    closeSync(fd)
  }
}

/** `real` must already have its symbolic links followed: the target is what the system opens. */
export function safeToOpen(real: string, isDir: boolean): boolean {
  const ext = extname(basename(real)).slice(1).toLowerCase()
  // a folder with an extension can be a bundle (.app, .workflow, …); "v1.2" is just a version
  if (isDir) return !ext || /^\d+$/.test(ext)
  if (!PASSIVE.has(ext)) return false
  try {
    return !looksLikeProgram(real)
  } catch {
    return false
  }
}

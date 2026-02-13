import { Instance } from "../project/instance"
import { Log } from "../util/log"

export namespace FSContext {
  const log = Log.create({ service: "file.context" })

  interface FileEntry {
    /** mtime of the file when it was last read */
    mtime: number
    /** file size in bytes */
    size: number
    /** number of lines in the file */
    lineCount: number
    /** step number when the file was read (for "already in context" messages) */
    step: number
  }

  interface DirEntry {
    /** max mtime of directory entries when listed */
    mtime: number
    /** serialized listing for comparison */
    hash: string
    /** step number when the dir was listed */
    step: number
  }

  const state = Instance.state(() => {
    const files: { [sessionID: string]: Map<string, FileEntry> } = {}
    const dirs: { [sessionID: string]: Map<string, DirEntry> } = {}
    let stepCounter: { [sessionID: string]: number } = {}
    return { files, dirs, stepCounter }
  })

  function getFiles(sessionID: string) {
    const s = state()
    if (!s.files[sessionID]) s.files[sessionID] = new Map()
    return s.files[sessionID]
  }

  function getDirs(sessionID: string) {
    const s = state()
    if (!s.dirs[sessionID]) s.dirs[sessionID] = new Map()
    return s.dirs[sessionID]
  }

  function getStep(sessionID: string) {
    const s = state()
    if (!s.stepCounter[sessionID]) s.stepCounter[sessionID] = 0
    return ++s.stepCounter[sessionID]
  }

  /** Check if a file is unchanged since last read. Returns the cached entry if unchanged, undefined otherwise. */
  export function checkFile(sessionID: string, filepath: string, currentMtime: number): FileEntry | undefined {
    const entry = getFiles(sessionID).get(filepath)
    if (!entry) return undefined
    if (currentMtime > entry.mtime) {
      // File changed externally - invalidate
      getFiles(sessionID).delete(filepath)
      return undefined
    }
    return entry
  }

  /** Record that a file was read. */
  export function recordFile(sessionID: string, filepath: string, mtime: number, size: number, lineCount: number) {
    const step = getStep(sessionID)
    getFiles(sessionID).set(filepath, { mtime, size, lineCount, step })
    log.info("cached file", { sessionID, filepath, lineCount, step })
  }

  /** Update cache after writing a file (the LLM knows the content since it just wrote it). */
  export function updateFile(sessionID: string, filepath: string, mtime: number, size: number, lineCount: number) {
    const existing = getFiles(sessionID).get(filepath)
    if (existing) {
      existing.mtime = mtime
      existing.size = size
      existing.lineCount = lineCount
    }
  }

  /** Invalidate a file entry (e.g., after external modification). */
  export function invalidateFile(sessionID: string, filepath: string) {
    getFiles(sessionID).delete(filepath)
  }

  /** Check if a directory listing is unchanged. Returns cached entry if unchanged, undefined otherwise. */
  export function checkDir(sessionID: string, dirpath: string, currentHash: string): DirEntry | undefined {
    const entry = getDirs(sessionID).get(dirpath)
    if (!entry) return undefined
    if (currentHash !== entry.hash) {
      getDirs(sessionID).delete(dirpath)
      return undefined
    }
    return entry
  }

  /** Record a directory listing. */
  export function recordDir(sessionID: string, dirpath: string, mtime: number, hash: string) {
    const step = getStep(sessionID)
    getDirs(sessionID).set(dirpath, { mtime, hash, step })
  }

  /** Clear all cache for a session. */
  export function clearSession(sessionID: string) {
    const s = state()
    delete s.files[sessionID]
    delete s.dirs[sessionID]
    delete s.stepCounter[sessionID]
  }
}

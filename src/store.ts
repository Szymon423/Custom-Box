import type { BoxParams } from './model.ts'

const HISTORY_LIMIT = 200
/** Edits sharing a merge key within this many milliseconds become one undo step. */
const MERGE_WINDOW = 800

/** Holds the box parameters and their undo history. Parameters are immutable, so history is a stack of them. */
export class Store {
  private current: BoxParams
  private undoStack: BoxParams[] = []
  private redoStack: BoxParams[] = []
  private listeners = new Set<() => void>()
  private lastMerge = { key: '', time: 0 }

  constructor(params: BoxParams) {
    this.current = params
  }

  get params(): BoxParams {
    return this.current
  }

  subscribe(listener: () => void): void {
    this.listeners.add(listener)
  }

  /** A merge key folds rapid repeats of the same edit (a slider drag) into one undo step. */
  commit(params: BoxParams, mergeKey = ''): void {
    const now = Date.now()
    const merges = mergeKey !== '' && mergeKey === this.lastMerge.key && now - this.lastMerge.time < MERGE_WINDOW
    if (!merges) {
      this.undoStack.push(this.current)
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift()
    }
    this.lastMerge = { key: mergeKey, time: now }
    this.redoStack = []
    this.set(params)
  }

  undo(): void {
    this.step(this.undoStack, this.redoStack)
  }

  redo(): void {
    this.step(this.redoStack, this.undoStack)
  }

  private step(from: BoxParams[], to: BoxParams[]): void {
    const params = from.pop()
    if (!params) return
    to.push(this.current)
    this.lastMerge.key = ''
    this.set(params)
  }

  private set(params: BoxParams): void {
    this.current = params
    for (const listener of this.listeners) listener()
  }
}

import initManifold from 'manifold-3d'
import manifoldWasm from 'manifold-3d/manifold.wasm?url'
import './style.css'
import { JSON_FILE, openJson, saveFile, STL, type FileType } from './files.ts'
import { buildBox, type BoxMesh } from './geometry.ts'
import { DEFAULT_PARAMS, findErrors, findWarnings, fromJson, innerSize, restoreParams, toJson, type BoxParams, type Size } from './model.ts'
import { createPanel } from './panel.ts'
import { Preview } from './preview.ts'
import { toStl } from './stl.ts'
import { Store } from './store.ts'

const SESSION_KEY = 'custom-box.params'
/** PLA, in g/cm³. */
const DENSITY = 1.24

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const exportButton = element<HTMLButtonElement>('export-stl')
const messages = element('messages')
const status = element('status')

/** The last box, so the app opens where it was left. */
function loadParams(): BoxParams {
  try {
    return restoreParams(JSON.parse(localStorage.getItem(SESSION_KEY) ?? '{}'))
  } catch {
    // An unreadable session is not worth more than starting from the defaults.
    return DEFAULT_PARAMS
  }
}

const formatSize = (size: Size) => `${size.map((n) => +n.toFixed(2)).join(' × ')} mm`

async function start(): Promise<void> {
  const store = new Store(loadParams())
  createPanel(element('panel'), store)
  const preview = new Preview(element('preview'))
  const wasm = await initManifold({ locateFile: () => manifoldWasm })
  wasm.setup()
  let mesh: BoxMesh | null = null

  const rebuild = () => {
    const params = store.params
    localStorage.setItem(SESSION_KEY, JSON.stringify(params))
    let errors = findErrors(params)
    mesh = null
    if (errors.length === 0) {
      try {
        const started = performance.now()
        mesh = buildBox(wasm, params)
        preview.show(mesh)
        element('build-time').textContent = `${(performance.now() - started).toFixed(0)} ms`
        element('outer-size').textContent = formatSize([params.width, params.length, params.height])
        element('inner-size').textContent = formatSize(innerSize(params))
        const cm3 = mesh.volume / 1000
        element('material').textContent = `${cm3.toFixed(1)} cm³, about ${(cm3 * DENSITY).toFixed(0)} g of solid PLA`
      } catch (error) {
        errors = [`Could not build the box: ${error instanceof Error ? error.message : error}`]
      }
    }
    // With an error the last good box stays on screen, but it must not be exported.
    exportButton.disabled = mesh === null
    element('preview').classList.toggle('stale', mesh === null)
    messages.replaceChildren(
      ...[...errors.map((text) => ['error', text]), ...(mesh ? findWarnings(params) : []).map((text) => ['warning', text])].map(
        ([kind, text]) => {
          const line = document.createElement('div')
          line.className = kind
          line.textContent = text
          return line
        },
      ),
    )
  }

  const report = (problem: string, error: unknown) => {
    status.textContent = `${problem}: ${error instanceof Error ? error.message : error}`
  }

  const save = async (type: FileType, bytes: Uint8Array) => {
    const { width, length, height } = store.params
    try {
      const path = await saveFile(`box-${width}x${length}x${height}`, type, bytes)
      if (path) status.textContent = `Saved ${path}`
    } catch (error) {
      report('Could not save', error)
    }
  }
  const exportStl = () => mesh && save(STL, toStl(mesh))
  const saveParams = () => save(JSON_FILE, new TextEncoder().encode(toJson(store.params)))
  const openParams = async () => {
    try {
      const file = await openJson()
      if (!file) return
      store.commit(fromJson(file.text))
      preview.resetView()
      status.textContent = `Opened ${file.name}`
    } catch (error) {
      report('Could not open', error)
    }
  }

  // Several changes within one frame need only one rebuild.
  let queued = false
  store.subscribe(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      rebuild()
    })
  })
  rebuild()
  preview.resetView()

  exportButton.addEventListener('click', exportStl)
  element('save-params').addEventListener('click', saveParams)
  element('open-params').addEventListener('click', openParams)
  element('reset-view').addEventListener('click', () => preview.resetView())
  element('defaults').addEventListener('click', () => store.commit(DEFAULT_PARAMS))
  window.addEventListener('keydown', (event) => {
    if (!event.ctrlKey && !event.metaKey) return
    const key = event.key.toLowerCase()
    if (key === 'z' && !event.shiftKey) store.undo()
    else if (key === 'y' || key === 'z') store.redo()
    else if (key === 'e') void exportStl()
    else if (key === 's') void saveParams()
    else if (key === 'o') void openParams()
    else if (key === '0') preview.resetView()
    else return
    event.preventDefault()
  })
}

start().catch((error) => {
  exportButton.disabled = true
  const line = document.createElement('div')
  line.className = 'error'
  line.textContent = `The app could not start: ${error instanceof Error ? error.message : error}`
  messages.replaceChildren(line)
})

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'yayi-design'

const workbenchDir = join(dirname(fileURLToPath(import.meta.url)), 'workbench')
const serverScript = join(workbenchDir, 'server.mjs')
const workbenchUrl = 'http://127.0.0.1:4780/'
// The Yayi workbench data lives in this fixed workspace. DSH's sandboxPolicy
// workspaceRoot can resolve to the profile directory after a restart, so do
// not derive the data root from it.
const WORKSPACE_ROOT = '/Users/w/Desktop/PM works'

async function serverReady() {
  try {
    const response = await fetch(`${workbenchUrl}api/systems`, {
      signal: AbortSignal.timeout(800),
      cache: 'no-store',
    })
    if (!response.ok) return false
    const body = await response.json()
    const first = body?.systems?.[0]
    return typeof first?.path === 'string' && first.path.startsWith(`${WORKSPACE_ROOT}/`)
  } catch {
    return false
  }
}

/** Start the local workbench once when the DSH profile activates this bundle. */
export function apply(ctx) {
  let child
  let disposed = false

  ctx.effect(() => {
    void (async () => {
      if (await serverReady() || disposed) return
      const subprocess = ctx.get('subprocess')
      if (!subprocess) {
        console.error('yayi-design: subprocess service is unavailable')
        return
      }
      const workspaceRoot = WORKSPACE_ROOT
      child = subprocess.spawn({
        argv: [process.execPath, serverScript],
        cwd: workbenchDir,
        env: {
          ELECTRON_RUN_AS_NODE: '1',
          YAYI_WORKBENCH_PORT: '4780',
          YAYI_WORKSPACE_ROOT: workspaceRoot,
          YAYI_DSH_WORKSPACE_PATH: workspaceRoot,
        },
        stdio: { stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' },
        graceMs: 1000,
      })
    })().catch(error => {
      console.error('yayi-design: could not start the local workbench', error)
    })

    return () => {
      disposed = true
      try { child?.kill?.() } catch {}
    }
  })
}

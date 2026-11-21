import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'yayi-design'

const bundleRoot = dirname(fileURLToPath(import.meta.url))
const workbenchDir = join(bundleRoot, 'workbench')
const serverScript = join(workbenchDir, 'server.mjs')
const workbenchUrl = 'http://127.0.0.1:4780/'

// Workspace root is configurable: bundle config first, then environment,
// then the parent of the installed bundle. No machine-specific absolute path.
function resolveWorkspace(config) {
  const fromConfig = config && typeof config.workspaceRoot === 'string' ? config.workspaceRoot : ''
  const fromEnv = process.env.YAYI_WORKSPACE_ROOT || ''
  return fromConfig || fromEnv || join(bundleRoot, '..')
}

async function serverReady(workspaceRoot) {
  try {
    const response = await fetch(`${workbenchUrl}api/systems`, {
      signal: AbortSignal.timeout(800),
      cache: 'no-store',
    })
    if (!response.ok) return false
    return true
  } catch {
    return false
  }
}

/** Start the local workbench once when the DSH profile activates this bundle. */
export function apply(ctx, config) {
  let child
  let disposed = false
  const workspaceRoot = resolveWorkspace(config)

  ctx.effect(() => {
    void (async () => {
      if (await serverReady(workspaceRoot) || disposed) return
      const subprocess = ctx.get('subprocess')
      if (!subprocess) {
        console.error('yayi-design: subprocess service is unavailable')
        return
      }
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

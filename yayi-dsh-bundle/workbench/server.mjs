import { createServer } from 'node:http'
import { readFile, writeFile, mkdir, readdir, stat, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
// Self-contained editor runtime: shipped with this bundle, no global skill required.
const bundleRoot = resolve(here, '..')
const editorRoot = join(bundleRoot, 'editor')
const editorScript = join(editorRoot, 'artifact.mjs')
// The workbench stores canvas projects under <workspace>/designs. The plugin host
// passes the user's workspace through YAYI_WORKSPACE_ROOT; fall back to the
// directory above the bundle so a manual `node server.mjs` still works.
const configuredRoot = process.env.YAYI_WORKSPACE_ROOT || resolve(bundleRoot, '..')
const workspace = resolve(configuredRoot)
const workspaceDesigns = join(workspace, 'designs')
const librariesRoot = join(workspaceDesigns, '.libraries')
const workbenchConfigDir = join(workspaceDesigns, '.workbench')
const shortcutsPath = join(workbenchConfigDir, 'shortcuts.json')
const workBuddy = join(homedir(), 'WorkBuddy')
const port = Number(process.env.YAYI_WORKBENCH_PORT || 4780)
const host = '127.0.0.1'

const defaultSystem = {
  id: 'yayi-default',
  title: 'Yayi Design · B 端设计规范（靛紫科技）',
  tokens: {
    source: { skill: 'claude-design-yayi', path: 'yayi/DESIGN-SPEC.md', version: 2 },
    colors: {
      primary: '#6366F1', primaryHover: '#4F46E5', primaryActive: '#4338CA',
      primaryLight: '#EEF2FF', primaryBorder: '#E0E7FF', primaryDisabled: '#A5B4FC',
      success: '#22C55E', successLight: '#F0FDF4', successText: '#16A34A',
      warning: '#F59E0B', warningLight: '#FFFBEB', warningText: '#B45309',
      danger: '#F43F5E', dangerLight: '#FFF1F2', dangerText: '#BE123C',
      info: '#0EA5E9', infoLight: '#E0F2FE', infoText: '#0369A1',
      textPrimary: '#18181B', textSecondary: '#71717A', textPlaceholder: '#A1A1AA',
      border: '#E4E4E7', divider: '#F4F4F5', blockBg: '#F4F4F5', pageBg: '#FAFAFA', cardBg: '#FFFFFF',
    },
    typography: {
      family: "Inter, -apple-system, 'PingFang SC', system-ui, sans-serif",
      numericVariant: 'tabular-nums',
      pageTitle: { size: 20, weight: 600 }, cardTitle: { size: 14, weight: 500 },
      body: { size: 13, weight: 400 }, secondary: { size: 12, weight: 400 },
      label: { size: 11, weight: 400 }, metric: { size: 24, weight: 600 }, tableHeader: { size: 12, weight: 400 },
    },
    fontSizes: { page: 20, card: 14, body: 13, secondary: 12, label: 11, metric: 24 },
    radius: { control: 8, card: 12, pill: 999 },
    spacing: { pagePadding: 24, cardPaddingMin: 16, cardPaddingMax: 18, cardGap: 16, topbarHeight: 64 },
    componentRules: {
      button: { heights: { sm: 32, md: 36 }, radius: 8, variants: ['主要', '次要', '危险', '文字', '禁用'] },
      input: { heightMin: 32, heightMax: 36, radius: 8 },
      tag: { radius: 999, paddingY: 2, paddingX: 8, fontSize: 11 },
      table: { rowHeight: 48, headerBg: '#FAFAFA', selectedBg: '#EEF2FF' },
      switch: { width: 38, height: 20, radius: 999 },
      icon: { style: 'Lucide 线性图标', sizes: [16, 20], strokeMin: 1.5, strokeMax: 2 },
    },
    components: ['Badge', 'Button', 'Checkbox', 'DatePicker', 'Input', 'MultiSelect', 'Radio', 'Select', 'Table', 'Tabs', 'Toggle'],
    prohibitions: ['禁止渐变和发光效果', '禁止使用旧蓝色 #3c5bdb / #2d4ccb', '链接不使用下划线', '中文字号不小于 11px'],
  },
}

async function readJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return null }
}

async function directories(path) {
  try {
    return (await readdir(path, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name)
  } catch { return [] }
}

function isWithin(parent, candidate) {
  const relative = candidate.slice(parent.length)
  return candidate === parent || (candidate.startsWith(parent + sep) && !relative.includes(`..${sep}`))
}

async function canvasFromDir(dir, source) {
  const canvas = await readJson(join(dir, 'project', 'canvas.json'))
  if (!canvas) return null
  const server = await readJson(join(dir, '.artifact-server.json'))
  const workbench = await readJson(join(dir, '.yayi-workbench.json'))
  const systems = Array.isArray(canvas.designSystems) ? canvas.designSystems : []
  return {
    id: `${source}:${basename(dir)}`,
    slug: basename(dir),
    dir,
    source,
    title: typeof canvas.title === 'string' && canvas.title ? canvas.title : basename(dir),
    icon: typeof workbench?.icon === 'string' && workbench.icon ? workbench.icon : '',
    boards: Object.keys(canvas.boards || {}).length,
    systemId: systems[0]?.namespace || '',
    system: systems[0]?.title || systems[0]?.namespace || '',
    editorUrl: typeof workbench?.editorUrl === 'string' ? workbench.editorUrl : (typeof server?.url === 'string' ? server.url : null),
    sessionTitle: typeof workbench?.sessionTitle === 'string' ? workbench.sessionTitle : null,
    serverPort: Number.isInteger(server?.port) ? server.port : null,
  }
}

async function listProjects() {
  const roots = [{ path: workspaceDesigns, source: 'workspace' }]
  for (const session of await directories(workBuddy)) {
    roots.push({ path: join(workBuddy, session, 'designs'), source: session })
  }
  const projects = []
  const seen = new Set()
  const bySlug = new Map()
  for (const root of roots) {
    for (const slug of await directories(root.path)) {
      if (slug === '.systems' || slug === '.libraries') continue
      const dir = join(root.path, slug)
      if (seen.has(dir)) continue
      seen.add(dir)
      const project = await canvasFromDir(dir, root.source)
      if (!project) continue
      const existing = bySlug.get(slug)
      // A workspace copy wins over the same-named project in a session folder.
      if (existing === undefined || (existing.source !== 'workspace' && project.source === 'workspace')) {
        bySlug.set(slug, project)
      }
    }
  }
  projects.push(...bySlug.values())
  projects.sort((a, b) => b.boards - a.boards || a.title.localeCompare(b.title, 'zh-CN'))
  return projects
}

async function listShortcuts() {
  const data = await readJson(shortcutsPath)
  if (Array.isArray(data?.shortcuts)) return data.shortcuts.map(item => item?.action === 'open-editor' ? { ...item, projectDir: '' } : item)
  return [
    { id: 'review-comments', label: '根据评论修改', icon: '📝', action: 'prompt', prompt: '根据待解决评论修改，有不明确的向我提问后再修改；复杂改动先说思路', enabled: true },
    { id: 'open-editor', label: '打开编辑器', icon: '🖥', action: 'open-editor', enabled: true },
    { id: 'git', label: '推Git', icon: '⚡', action: 'fill-prompt', prompt: '把现在的更新推到Git，只推功能，不包含个人业务数据', enabled: true },
    { id: 'shortcut-1795511063506', label: '继续', icon: '🏃‍♀️', action: 'prompt', prompt: '继续', enabled: true },
    { id: 'confirm-plan', label: 'OK', icon: '👌', action: 'prompt', prompt: 'OK', enabled: true },
  ]
}

async function saveShortcuts(body) {
  if (!Array.isArray(body.shortcuts)) throw new Error('shortcuts 必须是数组')
  if (body.shortcuts.length > 12) throw new Error('快捷入口最多 12 个')
  const ids = new Set()
  const shortcuts = await Promise.all(body.shortcuts.map(async (item, index) => {
    const id = String(item.id || '').trim()
    const label = String(item.label || '').trim()
    const icon = String(item.icon || '').trim()
    const action = String(item.action || '')
    if (!/^[a-z0-9-]{1,48}$/u.test(id)) throw new Error(`第 ${index + 1} 项 id 无效`)
    if (ids.has(id)) throw new Error(`快捷入口 id 重复：${id}`)
    ids.add(id)
    if (!label || label.length > 40) throw new Error(`第 ${index + 1} 项名称需为 1–40 字`)
    if ([...icon].length > 8) throw new Error(`第 ${index + 1} 项图标过长`)
    if (!['prompt', 'fill-prompt', 'open-editor'].includes(action)) throw new Error(`第 ${index + 1} 项动作无效`)
    const prompt = String(item.prompt || '')
    if (['prompt', 'fill-prompt'].includes(action) && !prompt.trim()) throw new Error(`「${label}」的提示词不能为空`)
    if (prompt.length > 8000) throw new Error(`「${label}」的提示词过长`)
    const projectDir = action === 'open-editor' ? String(item.projectDir || '').trim() : ''
    if (action === 'open-editor' && projectDir) await findProject(projectDir)
    return { id, label, icon, action, ...(['prompt', 'fill-prompt'].includes(action) ? { prompt } : {}), enabled: item.enabled !== false }
  }))
  await mkdir(workbenchConfigDir, { recursive: true })
  await writeFile(shortcutsPath, JSON.stringify({ version: 1, shortcuts }, null, 2) + '\n')
  return { shortcuts }
}

async function ensureDefaults() {
  const systemPath = join(workspaceDesigns, '.systems', defaultSystem.id, 'tokens.json')
  const existingSystem = await readJson(systemPath)
  if (!existingSystem || Number(existingSystem.source?.version || 0) < defaultSystem.tokens.source.version) {
    await mkdir(dirname(systemPath), { recursive: true })
    await writeFile(systemPath, JSON.stringify({ title: defaultSystem.title, ...defaultSystem.tokens }, null, 2) + '\n')
  }
  const libraryPath = join(librariesRoot, defaultLibrary.id, 'library.json')
  if (!await readJson(libraryPath)) {
    await mkdir(dirname(libraryPath), { recursive: true })
    const { id, ...library } = defaultLibrary
    await writeFile(libraryPath, JSON.stringify(library, null, 2) + '\n')
  }
}

async function listSystems() {
  const root = join(workspaceDesigns, '.systems')
  const systems = []
  for (const id of await directories(root)) {
    const tokens = await readJson(join(root, id, 'tokens.json'))
    if (tokens) systems.push({ id, title: tokens.title || id, path: join(root, id, 'tokens.json'), tokens })
  }
  return systems.length ? systems : [defaultSystem]
}

const defaultLibrary = {
  id: 'yayi-web',
  title: 'Yayi Web 组件库',
  designSystemId: 'yayi-default',
  version: '1.0.0',
  description: '基于 Yayi Design 靛紫规范的 Web 组件库',
  components: [
    { name: 'Button', category: '操作', variants: ['主要', '次要', '文字', '危险'], status: '稳定' },
    { name: 'Input', category: '表单', variants: ['默认', '错误', '禁用'], status: '稳定' },
    { name: 'Select', category: '表单', variants: ['单选', '多选'], status: '稳定' },
    { name: 'Checkbox', category: '表单', variants: ['默认', '半选', '禁用'], status: '稳定' },
    { name: 'Radio', category: '表单', variants: ['默认', '禁用'], status: '稳定' },
    { name: 'Toggle', category: '表单', variants: ['开启', '关闭', '禁用'], status: '稳定' },
    { name: 'Tabs', category: '导航', variants: ['线型', '胶囊'], status: '稳定' },
    { name: 'Table', category: '数据展示', variants: ['基础', '选择', '展开'], status: '稳定' },
    { name: 'Badge', category: '数据展示', variants: ['默认', '成功', '警告', '危险'], status: '稳定' },
    { name: 'DatePicker', category: '表单', variants: ['日期', '范围'], status: '测试' },
    { name: 'MultiSelect', category: '表单', variants: ['标签', '折叠'], status: '测试' },
  ],
}

// The component library has one source of truth: the "component" page inside
// each canvas. The in-editor component panel reads exactly the same boards, so
// what the workbench lists is what can be dragged/copied on the artboard.
async function listLibraries() {
  const libraries = []
  const projects = await listProjects()
  for (const project of projects) {
    const canvas = await readJson(join(project.dir, 'project', 'canvas.json'))
    if (!canvas) continue
    const kitPage = (canvas.pages || []).find(page => /组件|component|kit/i.test(`${page.name || ''} ${page.id || ''}`))
    if (!kitPage) continue
    const components = []
    for (const [file, meta] of Object.entries(canvas.boards || {})) {
      if ((meta?.page || (canvas.pages?.[0]?.id)) !== kitPage.id || !file.endsWith('.dc.html')) continue
      let props = {}
      const html = await readFile(join(project.dir, 'project', file), 'utf8').catch(() => '')
      const m = /data-props='([\s\S]*?)'/.exec(html)
      if (m) { try { props = JSON.parse(m[1].replace(/&quot;/g, '"')) } catch {} }
      const name = typeof props.title === 'string' ? props.title : basename(file, '.dc.html')
      components.push({
        name,
        file,
        category: /nav|side|menu|nav/i.test(file) ? '导航' : '通用',
        variants: [],
        status: '画板组件',
        w: Number(props.$preview?.width) || Number(meta.w) || null,
        h: Number(props.$preview?.height) || Number(meta.h) || null,
      })
    }
    if (!components.length) continue
    const system = (canvas.designSystems || [])[0]
    libraries.push({
      id: `${project.slug}:${kitPage.id}`,
      title: `${project.title} · ${kitPage.name || '组件库'}`,
      sourceProject: project.title,
      sourceDir: project.dir,
      designSystemId: system?.namespace || system?.title || '',
      version: '画布实时',
      description: `来自画板「${kitPage.name || kitPage.id}」，与编辑器组件面板同源。`,
      components,
    })
  }
  return libraries
}

async function createLibrary(body) {
  const id = String(body.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '-')
  if (!id) throw new Error('组件库 id 不能为空')
  const systems = await listSystems()
  const designSystemId = String(body.designSystemId || systems[0]?.id || '')
  if (!systems.some(system => system.id === designSystemId)) throw new Error('引用的设计规范不存在')
  const dir = join(librariesRoot, id)
  try { await stat(join(dir, 'library.json')); throw new Error(`组件库 ${id} 已存在`) } catch (error) {
    if (error.message?.includes('已存在')) throw error
  }
  await mkdir(dir, { recursive: true })
  const library = {
    title: String(body.title || id),
    designSystemId,
    version: String(body.version || '1.0.0'),
    description: String(body.description || ''),
    components: [],
  }
  await writeFile(join(dir, 'library.json'), JSON.stringify(library, null, 2) + '\n')
  return { id, ...library }
}

async function saveSystem(body) {
  const id = String(body.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '-')
  if (!id) throw new Error('设计规范 id 不能为空')
  const dir = join(workspaceDesigns, '.systems', id)
  await mkdir(dir, { recursive: true })
  const tokens = { title: String(body.title || id), ...(body.tokens && typeof body.tokens === 'object' ? body.tokens : {}) }
  await writeFile(join(dir, 'tokens.json'), JSON.stringify(tokens, null, 2) + '\n')
  return { id }
}

async function setProjectSystem(body) {
  const dir = await findProject(body.dir)
  const canvasPath = join(dir, 'project', 'canvas.json')
  const canvas = await readJson(canvasPath)
  if (!canvas) throw new Error('项目画布配置不存在')
  const systemId = String(body.systemId || '')
  const records = Array.isArray(canvas.designSystems) ? canvas.designSystems : []

  if (!systemId) {
    // Uninstall: drop the record only; copied files stay harmless on disk.
    canvas.designSystems = []
    await writeFile(canvasPath, JSON.stringify(canvas, null, 2) + '\n')
    return { systemId: '', system: '' }
  }

  const systems = await listSystems()
  const system = systems.find(item => item.id === systemId)
  if (!system) throw new Error('选择的设计规范不存在')

  // Skill install rules: copy tokens.json to project/ds/<folder>/ and add a
  // record { title, namespace, artifact, version, copiedAt } to canvas.json.
  const folder = systemId.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+/, '').slice(0, 64)
  if (!folder) throw new Error('设计规范命名空间无效')
  const dsDir = join(dir, 'project', 'ds', folder)
  await mkdir(dsDir, { recursive: true })
  const tokensPath = join(workspaceDesigns, '.systems', systemId, 'tokens.json')
  const tokens = await readFile(tokensPath, 'utf8')
  await writeFile(join(dsDir, 'tokens.json'), tokens)

  const record = {
    title: system.title,
    namespace: folder,
    artifact: join(workspaceDesigns, '.systems', systemId),
    version: null,
    copiedAt: new Date().toISOString(),
  }
  canvas.designSystems = [...records.filter(item => item?.namespace !== folder), record]
  await writeFile(canvasPath, JSON.stringify(canvas, null, 2) + '\n')
  return { systemId: folder, system: record.title }
}

async function createProject(body) {
  const slug = String(body.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '-')
  if (!slug) throw new Error('项目文件夹 id 不能为空')
  const root = join(workspaceDesigns, slug)
  const projectDir = join(root, 'project')
  try { await stat(projectDir); throw new Error(`项目 ${slug} 已存在`) } catch (error) {
    if (error.message?.includes('已存在')) throw error
  }
  await mkdir(projectDir, { recursive: true })
  const canvas = {
    v: 3,
    createdOnFiles: { v: 1, at: new Date().toISOString() },
    title: String(body.title || slug),
    launch: { view: 'canvas' },
    pages: [], boards: {}, order: [], notes: {}, designSystems: [],
  }
  await writeFile(join(projectDir, 'canvas.json'), JSON.stringify(canvas, null, 2) + '\n')
  return { id: `workspace:${slug}`, slug, dir: root, source: 'workspace', title: canvas.title, boards: 0, system: '', editorUrl: null, serverPort: null }
}

async function findProject(dir) {
  const resolved = resolve(String(dir || ''))
  const allowedRoots = [workspaceDesigns, workBuddy]
  if (!allowedRoots.some(root => isWithin(root, resolved))) throw new Error('项目路径不在允许目录中')
  if (!await readJson(join(resolved, 'project', 'canvas.json'))) throw new Error('不是有效的画布项目')
  return resolved
}

async function portAlive(value) {
  if (!Number.isInteger(value)) return false
  try {
    const response = await fetch(`http://127.0.0.1:${value}/`, { signal: AbortSignal.timeout(800), redirect: 'manual' })
    return response.status < 500
  } catch { return false }
}

async function openEditor(body) {
  const dir = await findProject(body.dir)
  const existing = await readJson(join(dir, '.artifact-server.json'))
  const workbench = await readJson(join(dir, '.yayi-workbench.json'))
  if (typeof existing?.url === 'string' && await portAlive(existing.port)) {
    return { url: typeof workbench?.editorUrl === 'string' ? workbench.editorUrl : existing.url }
  }

  const child = spawn(process.execPath, [editorScript, 'open', dir], {
    cwd: dir,
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  child.unref()

  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 250))
    const state = await readJson(join(dir, '.artifact-server.json'))
    if (typeof state?.url === 'string' && await portAlive(state.port)) return { url: state.url }
  }
  throw new Error('编辑器服务启动超时')
}

async function deleteProject(body) {
  const dir = await findProject(body.dir)
  await rm(dir, { recursive: true, force: false })
  return { deleted: true }
}

async function renameProject(body) {
  const dir = await findProject(body.dir)
  const title = String(body.title || '').trim()
  if (!title) throw new Error('项目名称不能为空')
  if (title.length > 120) throw new Error('项目名称不能超过 120 个字符')
  const canvasPath = join(dir, 'project', 'canvas.json')
  const canvas = await readJson(canvasPath)
  if (!canvas) throw new Error('项目画布配置不存在')
  canvas.title = title
  await writeFile(canvasPath, JSON.stringify(canvas, null, 2) + '\n')
  return { title }
}

async function setProjectIcon(body) {
  const dir = await findProject(body.dir)
  const icon = String(body.icon || '').trim()
  // Accept an empty value to reset to the initial letter, or a short emoji/grapheme.
  if ([...icon].length > 8) throw new Error('图标太长，请用一个 emoji')
  const metaPath = join(dir, '.yayi-workbench.json')
  const meta = (await readJson(metaPath)) || {}
  meta.icon = icon
  await writeFile(metaPath, JSON.stringify(meta, null, 2) + '\n')
  return { icon }
}

async function jsonBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  if (!chunks.length) return {}
  const raw = Buffer.concat(chunks).toString('utf8')
  if (Buffer.byteLength(raw) > 1024 * 1024) throw new Error('请求过大')
  return JSON.parse(raw)
}

function corsHeaders(req) {
  const origin = req.headers?.origin
  // The DSH Web GUI calls these APIs from a different localhost port.
  if (typeof origin === 'string' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/u.test(origin)) {
    return {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      vary: 'Origin',
    }
  }
  return {}
}

function sendJson(res, status, value, req) {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...corsHeaders(req) })
  res.end(body)
}

const api = {
  '/api/projects': async () => ({ projects: await listProjects() }),
  '/api/systems': async () => ({ systems: await listSystems() }),
  '/api/libraries': async () => ({ libraries: await listLibraries() }),
  '/api/shortcuts': async () => ({ shortcuts: await listShortcuts() }),
  '/api/shortcuts/save': async req => saveShortcuts(await jsonBody(req)),
  '/api/library/create': async req => createLibrary(await jsonBody(req)),
  '/api/system/save': async req => saveSystem(await jsonBody(req)),
  '/api/project/create': async req => createProject(await jsonBody(req)),
  '/api/project/system': async req => setProjectSystem(await jsonBody(req)),
  '/api/project/open': async req => openEditor(await jsonBody(req)),
  '/api/project/delete': async req => deleteProject(await jsonBody(req)),
  '/api/project/rename': async req => renameProject(await jsonBody(req)),
  '/api/project/icon': async req => setProjectIcon(await jsonBody(req)),
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${host}:${port}`)
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req))
      res.end()
      return
    }
    if (url.pathname in api) {
      const result = await api[url.pathname](req)
      sendJson(res, 200, result, req)
      return
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const html = await readFile(join(here, 'index.html'))
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(html)
      return
    }
    if (url.pathname === '/proxy.html') {
      const proxy = `<!doctype html><meta charset="utf-8"><script>
window.addEventListener('message', async (event) => {
  const d = event.data;
  if (!d || d.source !== 'yayi-design-plugin' || d.type !== 'api') return;
  const id = d.id;
  try {
    const init = d.method === 'POST'
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d.body || {}) }
      : { method: 'GET' };
    const res = await fetch(d.path, init);
    const body = await res.json();
    parent.postMessage({ source: 'yayi-workbench-proxy', id, ok: res.ok, body }, '*');
  } catch (e) {
    parent.postMessage({ source: 'yayi-workbench-proxy', id, ok: false, body: { error: String(e) } }, '*');
  }
});
<\/script>ok`
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(proxy)
      return
    }
    res.writeHead(404).end('Not found')
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) }, req)
  }
})

await ensureDefaults()
server.listen(port, host, () => {
  console.log(JSON.stringify({ url: `http://${host}:${port}/`, pid: process.pid }))
})

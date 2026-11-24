window.__ModuleLoader__.load({
  id: '@local/yayi-design',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PANEL_ID = 'yayi-design'
    const WORKBENCH_URL = 'http://127.0.0.1:4780/'
    const WORKBENCH_ORIGIN = 'http://127.0.0.1:4780'
    const SESSION_LINKS_KEY = 'yayi-design.project-sessions.v1'

    function Icon({ size = 18, active = false }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: active ? '#6366F1' : 'currentColor', strokeWidth: 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('path', { d: 'M12 3 21 8l-9 5-9-5 9-5Z' }),
      h('path', { d: 'm3 12 9 5 9-5M3 16l9 5 9-5' }))
    }

    function WorkbenchPanel() {
      return h(React.Fragment, null,
        h('style', null, '.yd-workbench-frame{display:block;width:100%;height:100%;min-height:0;border:0;background:#fafafa}'),
        h('iframe', {
          className: 'yd-workbench-frame',
          src: WORKBENCH_URL,
          title: 'Yayi Design 工作台',
          allow: 'clipboard-read; clipboard-write',
        }),
      )
    }

    function sessionLinks() {
      try {
        const value = JSON.parse(localStorage.getItem(SESSION_LINKS_KEY) || '{}')
        return value && typeof value === 'object' ? value : {}
      } catch { return {} }
    }

    function linkedSession(project, workspace, sessions) {
      const savedId = sessionLinks()[project.dir]
      if (typeof savedId === 'string' && (workspace.sessionIds || []).includes(savedId) && sessions.byId?.[savedId]) return savedId
      const expectedTitle = project.sessionTitle || `${project.title} 项目开发`
      let selected
      let latest = Number.NEGATIVE_INFINITY
      for (const sessionId of workspace.sessionIds || []) {
        const summary = sessions.byId?.[sessionId]
        if (!summary) continue
        const title = String(summary.displayTitle || summary.title || '').trim()
        if (title !== expectedTitle) continue
        const updatedAt = Number(summary.updatedAt) || Date.parse(summary.updatedAt) || 0
        if (!selected || updatedAt > latest) { selected = sessionId; latest = updatedAt }
      }
      if (selected) rememberSession(project.dir, selected)
      return selected
    }

    function rememberSession(projectPath, sessionId) {
      const links = sessionLinks()
      links[projectPath] = sessionId
      localStorage.setItem(SESSION_LINKS_KEY, JSON.stringify(links))
    }

    const SESSION_EDITOR_KEY = '{{SECRET_vv8n3k2p}}'
    function sessionEditorMap() {
      try {
        const value = JSON.parse(localStorage.getItem(SESSION_EDITOR_KEY) || '{}')
        return value && typeof value === 'object' ? value : {}
      } catch { return {} }
    }
    function rememberSessionEditor(sessionId, dir, url) {
      if (!sessionId || typeof dir !== 'string') return
      const map = sessionEditorMap()
      map[sessionId] = { dir, url, at: Date.now() }
      localStorage.setItem(SESSION_EDITOR_KEY, JSON.stringify(map))
    }
    function lastSessionEditor(sessionId) {
      const entry = sessionEditorMap()[sessionId]
      return entry && typeof entry.dir === 'string' ? entry : null
    }

    async function ensureWorkspace(ctx, project) {
      // Use the project's own directory as the DSH workspace so this works for
      // any user, without a hardcoded machine path.
      const path = project.dir
      const snapshot = ctx.workspaces.list.getSnapshot()
      const existing = snapshot.items?.find(item => item.path === path)
      if (existing) return existing
      return ctx.workspaces.create({ path, title: project.title || 'Yayi Design' })
    }

    function waitForNewSession(ctx, workspaceId, beforeIds, timeoutMs = 5000) {
      return new Promise(resolve => {
        const started = Date.now()
        let timer
        const check = () => {
          const workspaces = ctx.workspaces.list.getSnapshot()
          const workspace = workspaces.items?.find(item => item.workspaceId === workspaceId)
          const sessions = ctx.sessions.list.getSnapshot()
          const created = workspace?.sessionIds?.find(id => !beforeIds.has(id) && sessions.byId?.[id])
          if (created || Date.now() - started >= timeoutMs) {
            cleanup()
            resolve(created)
          }
        }
        const offWorkspace = ctx.workspaces.list.subscribe(check)
        const offSessions = ctx.sessions.list.subscribe(check)
        const cleanup = () => {
          offWorkspace()
          offSessions()
          if (timer) window.clearInterval(timer)
        }
        timer = window.setInterval(check, 100)
        check()
      })
    }

    async function renameSession(ctx, sessionId, title) {
      if (!sessionId) return
      try {
        await ctx.sessions.using(sessionId, { source: 'yayiDesign' }, reference => reference.binding.session.rename(title))
      } catch (error) {
        console.warn('yayi-design: could not rename project session', error)
      }
    }

    async function openProject(ctx, project) {
      if (!project || typeof project.dir !== 'string' || typeof project.title !== 'string') throw new Error('项目数据无效')
      const workspace = await ensureWorkspace(ctx, project)
      const sessions = ctx.sessions.list.getSnapshot()
      let sessionId = linkedSession(project, workspace, sessions)
      if (sessionId) {
        ctx.uiWorkspace.openSession(sessionId)
      } else {
        const beforeIds = new Set(workspace.sessionIds || [])
        ctx.uiWorkspace.startSession(workspace.workspaceId, {
          prompt: `请继续编辑 Yayi Design 项目「${project.title}」。项目目录是 ${project.dir}。先读取 project/canvas.json 和现有画板，再根据我的后续要求修改。`,
          whenDraftExists: 'replace',
        })
        sessionId = await waitForNewSession(ctx, workspace.workspaceId, beforeIds)
        if (sessionId) {
          rememberSession(project.dir, sessionId)
          await renameSession(ctx, sessionId, project.sessionTitle || `${project.title} 项目开发`)
        }
      }

      if (typeof project.editorUrl === 'string' && project.editorUrl.startsWith('http://127.0.0.1:')) {
        ctx.sidebarRight.openTab('browser', {
          params: { url: project.editorUrl },
          revealIfOpened: true,
        })
      }
      return sessionId
    }

    function notifyInSession(ctx, sessionId, text, level = 'info') {
      try {
        const actx = ctx.sessions?.scope?.(sessionId)
        const conversation = actx?.get?.('conversation')
        conversation?.input?.for?.(actx)?.notify?.(level, text)
      } catch (error) {
        console.warn('yayi-design: notify failed', error)
      }
    }

    function sendPromptToSession(ctx, sessionId, text) {
      const actx = ctx.sessions?.scope?.(sessionId)
      const conversation = actx?.get?.('conversation')
      if (!conversation || typeof conversation.send !== 'function') throw new Error('当前会话不支持发送消息')
      return conversation.send(text)
    }

    function requestWorkbenchOpenEditor(workspacePath) {
      const frame = document.querySelector('.yd-workbench-frame')
      if (!frame?.contentWindow) throw new Error('工作台面板未打开')
      frame.contentWindow.postMessage(
        { source: 'yayi-design-plugin', type: 'open-session-editor', workspacePath },
        WORKBENCH_ORIGIN,
      )
    }

    // A same-origin hidden iframe proxies API calls, because the DSH page's
    // CSP / service worker blocks direct cross-origin fetch to 4780.
    let proxyFrame = null
    const proxyPending = new Map()
    let proxySeq = 0
    function ensureProxyFrame() {
      if (proxyFrame?.contentWindow) return proxyFrame
      proxyFrame = document.createElement('iframe')
      proxyFrame.src = `${WORKBENCH_ORIGIN}/proxy.html`
      proxyFrame.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;border:0;opacity:0'
      document.body.appendChild(proxyFrame)
      return proxyFrame
    }
    function apiViaProxy(path, method = 'GET', body = undefined) {
      const frame = ensureProxyFrame()
      const id = `api-${++proxySeq}`
      return new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => { proxyPending.delete(id); reject(new Error('工作台请求超时')) }, 8000)
        proxyPending.set(id, { resolve, reject, timer })
        frame.contentWindow.postMessage({ source: 'yayi-design-plugin', type: 'api', id, path, method, body }, WORKBENCH_ORIGIN)
      })
    }
    function handleProxyMessage(event) {
      if (event.origin !== WORKBENCH_ORIGIN) return
      const d = event.data
      if (!d || d.source !== 'yayi-workbench-proxy') return
      const pending = proxyPending.get(d.id)
      if (!pending) return
      window.clearTimeout(pending.timer)
      proxyPending.delete(d.id)
      if (d.ok) pending.resolve(d.body)
      else pending.reject(new Error(d.body?.error || '工作台请求失败'))
    }

    const DEFAULT_SHORTCUTS = [
      { id: 'review-comments', label: '根据评论修改', icon: '📝', action: 'prompt', prompt: '根据待解决评论修改，有不明确的向我提问后再修改；复杂改动先说思路', enabled: true },
      { id: 'open-editor', label: '打开编辑器', icon: '🖥', action: 'open-editor', enabled: true },
      { id: 'git', label: '推Git', icon: '⚡', action: 'fill-prompt', prompt: '把现在的更新推到Git，只推功能，不包含个人业务数据', enabled: true },
      { id: 'shortcut-1795511063506', label: '继续', icon: '🏃‍♀️', action: 'prompt', prompt: '继续', enabled: true },
      { id: 'confirm-plan', label: 'OK', icon: '👌', action: 'prompt', prompt: 'OK', enabled: true },
    ]

    function currentWorkbenchProject() {
      try {
        const value = JSON.parse(localStorage.getItem('yayi-workbench-current-project') || '{}')
        return typeof value?.dir === 'string' ? value : null
      } catch { return null }
    }

    async function openEditorForWorkspace(ctx, sessionId, workspacePath) {
      const body = await apiViaProxy('/api/projects')
      if (body?.error) throw new Error(body.error)
      const projects = body.projects || []
      const root = String(workspacePath || '').replace(/\/+$/, '')
      const lastEditor = lastSessionEditor(sessionId)
      const lastKnown = lastEditor && projects.find(p => p.dir === lastEditor.dir)
      const sessionInfo = ctx.sessions.list.getSnapshot().byId?.[sessionId]
      const sessionTitle = String(sessionInfo?.displayTitle || sessionInfo?.title || '').trim()

      // Resolve workspace-scoped candidates first. Some sessions use the shared
      // parent workspace, so disambiguate with the session title saved by the
      // workbench instead of failing or opening another project's canvas.
      let scopedProjects = root
        ? projects.filter(p => typeof p.dir === 'string' && (p.dir === root || p.dir.startsWith(root + '/')))
        : []
      const sessionMatch = sessionTitle
        ? projects.filter(p => p.sessionTitle === sessionTitle || p.title === sessionTitle || `${p.title} 项目开发` === sessionTitle)
        : []
      if (sessionMatch.length === 1) scopedProjects = sessionMatch
      else if (lastKnown && scopedProjects.some(p => p.dir === lastKnown.dir)) scopedProjects = [lastKnown]
      else if (sessionTitle) {
        const t = sessionTitle.toLowerCase()
        const matches = p => {
          const hay = `${p.title} ${p.slug} ${p.sessionTitle || ''}`.toLowerCase()
          return (t.includes('profile') && hay.includes('profile'))
            || (t.includes('yayi') && hay.includes('yayi'))
            || (t.includes('b端') && p.slug === 'admin-shell')
        }
        const matching = scopedProjects.filter(matches)
        if (matching.length === 1) scopedProjects = matching
      }
      if (scopedProjects.length === 0 && sessionTitle && sessionMatch.length > 1) scopedProjects = sessionMatch
      if (scopedProjects.length === 0) throw new Error(`当前会话「${sessionTitle || sessionId}」没有匹配到画布项目；请先在工作台从该项目进入对话`)

      let tabProject = null
      try {
        const tabs = ctx.sidebarRight.tabsIn(sessionId) || []
        for (const tab of tabs) {
          const url = tab?.navigation?.params?.url
          if (typeof url !== 'string' || !/\/design\/[^/]+\//u.test(url)) continue
          const pathname = new URL(url).pathname
          tabProject = scopedProjects.find(p => {
            if (!p.editorUrl) return false
            try { return new URL(p.editorUrl).pathname === pathname } catch { return false }
          }) || null
          if (tabProject) break
        }
      } catch (error) { console.warn('yayi-design: could not read session browser tabs', error) }

      const project = tabProject
        || (lastKnown && scopedProjects.find(p => p.dir === lastKnown.dir))
        || (scopedProjects.length === 1 ? scopedProjects[0] : null)
      if (!project) throw new Error(`当前会话「${sessionTitle || sessionId}」匹配到 ${scopedProjects.length} 个项目；请先从工作台进入目标项目，再点“打开编辑器”`)

      const editorUrl = lastKnown?.dir === project.dir && lastKnown.url
        ? lastKnown.url
        : await (async () => {
            const opened = await apiViaProxy('/api/project/open', 'POST', { dir: project.dir })
            if (opened?.error) throw new Error(opened.error)
            if (typeof opened.url !== 'string') throw new Error('编辑器地址无效')
            return opened.url
          })()
      let openedTab = false
      try {
        if (sessionId && typeof ctx.sidebarRight.openTabIn === 'function') {
          ctx.sidebarRight.openTabIn(sessionId, 'browser', { params: { url: editorUrl }, revealIfOpened: true })
          openedTab = true
        }
      } catch (error) { console.warn('yayi-design: openTabIn failed', error) }
      if (!openedTab) {
        try {
          ctx.sidebarRight.openTab('browser', { params: { url: editorUrl }, revealIfOpened: true })
          openedTab = true
        } catch (error) { console.warn('yayi-design: openTab failed', error) }
      }
      if (!openedTab) window.open(editorUrl, '_blank', 'noopener,noreferrer')
      rememberSessionEditor(sessionId, project.dir, editorUrl)
      return project.title
    }

    const shortcutRefreshers = new Set()
    async function refreshShortcutLists() {
      const data = await apiViaProxy('/api/shortcuts')
      if (!Array.isArray(data.shortcuts)) throw new Error('快捷入口配置格式无效')
      for (const refresh of [...shortcutRefreshers]) refresh(data.shortcuts)
      return data.shortcuts
    }

    // conversation.input.dock injects the session id (a string), not a session object.
    function ShortcutDock({ sessionId }) {
      const [shortcuts, setShortcuts] = React.useState(DEFAULT_SHORTCUTS)
      React.useEffect(() => {
        let active = true
        const refresh = items => { if (active) setShortcuts(items) }
        shortcutRefreshers.add(refresh)
        refreshShortcutLists().catch(error => console.warn('yayi-design: shortcut config load failed', error))
        return () => { active = false; shortcutRefreshers.delete(refresh) }
      }, [])
      const runShortcut = React.useCallback(async shortcut => {
        const ctx = ctxRef.current
        if (!sessionId) { notifyInSession(ctx, sessionId, '未找到当前会话', 'error'); return }
        try {
          if (shortcut.action === 'open-editor') {
            const workspaces = ctx.workspaces.list.getSnapshot().items || []
            const ws = workspaces.find(w => (w.sessionIds || []).includes(sessionId))
            await openEditorForWorkspace(ctx, sessionId, ws?.path || '')
          } else if (shortcut.action === 'prompt') {
            if (!String(shortcut.prompt || '').trim()) throw new Error('快捷入口提示词为空')
            await sendPromptToSession(ctx, sessionId, shortcut.prompt)
          } else if (shortcut.action === 'fill-prompt') {
            if (!String(shortcut.prompt || '').trim()) throw new Error('快捷入口提示词为空')
            const sessionScope = ctx.sessions.scope(sessionId)
            const conversation = sessionScope?.get?.('conversation') || sessionScope?.conversation
            const input = conversation?.input?.for(sessionScope)
            if (!input || typeof input.setDraft !== 'function') throw new Error('当前会话输入框不支持填入提示词')
            input.setDraft(shortcut.prompt)
            input.focus()
          } else throw new Error(`不支持的快捷入口动作：${shortcut.action}`)
        } catch (error) {
          notifyInSession(ctx, sessionId, `${shortcut.label}失败：${error instanceof Error ? error.message : String(error)}`, 'error')
        }
      }, [sessionId])
      return h('div', { className: 'yd-shortcuts', 'data-yayi-shortcuts': '' },
        h('style', null, [
          '.yd-shortcuts{box-sizing:border-box;flex:0 0 auto;width:calc(100% - var(--dsh-composer-side-clearance) - var(--dsh-composer-side-clearance) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset));max-width:calc(var(--dsh-composer-card-max-width) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset) - var(--dsh-composer-dock-inset));margin:0 auto;display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:0 0 4px;background:transparent}',
          '.yd-shortcuts button{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px;border:none;border-radius:999px;background:var(--dsw-specific-selector,var(--dsw-alias-interactive-bg-hover,#2A2A2C));color:var(--dsw-alias-label-primary,#E8E8E8);font:inherit;font-size:12px;font-weight:500;line-height:20px;cursor:pointer}',
          '.yd-shortcuts button:hover{background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-interactive-bg-hover,#3A3A3C));color:var(--dsw-alias-label-primary,#E8E8E8)}',
          '.yd-shortcuts button:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#6366F1));outline-offset:1px}',
          '.yd-shortcuts .yd-shortcut-icon{flex:0 0 auto;color:inherit}',
        ].join('\n')),
        shortcuts.filter(item => item.enabled !== false).map(item =>
          h('button', { key: item.id, type: 'button', onClick: () => runShortcut(item), title: item.label },
            h('span', { className: 'yd-shortcut-icon', 'aria-hidden': true }, item.icon || '⚡'), item.label,
          ),
        ),
      )
    }

    let ctxRef = { current: null }

    function apply(ctx) {
      ctxRef.current = ctx
      ctx.effect(() => () => { ctxRef.current = null })
      ctx.effect(() => {
        ensureProxyFrame()
        const onMessage = event => {
          if (event.origin !== WORKBENCH_ORIGIN) return
          const data = event.data
          if (data?.source === 'yayi-workbench-proxy') { handleProxyMessage(event); return }
          if (!data || data.source !== 'yayi-workbench') return
          if (data.type === 'shortcuts-updated') {
            refreshShortcutLists().catch(error => console.warn('yayi-design: shortcut refresh failed', error))
            return
          }
          if (data.type === 'shortcuts-updated') {
            refreshShortcutLists().catch(error => console.warn('yayi-design: shortcut refresh failed', error))
            return
          }
          if (data.type === 'set-current-project' && data.project && typeof data.project.dir === 'string') {
            try { localStorage.setItem('yayi-workbench-current-project', JSON.stringify(data.project)) } catch (error) { console.warn('yayi-design: remember project failed', error) }
            return
          }
          if (data.type === 'session-editor-opened' && typeof data.url === 'string') {
            ctx.sidebarRight.openTab('browser', { params: { url: data.url }, revealIfOpened: true })
            return
          }
          if (data.type === 'session-editor-open-failed') {
            console.warn('yayi-design: open editor failed', data.message)
            return
          }
          if (data.type !== 'open-project') return
          openProject(ctx, data.project).then(sessionId => {
            if (sessionId && data.project?.dir) rememberSessionEditor(sessionId, data.project.dir, data.project.editorUrl)
            event.source?.postMessage({ source: 'yayi-design-plugin', type: 'project-opened', sessionId }, WORKBENCH_ORIGIN)
          }).catch(error => {
            console.error('yayi-design: project navigation failed', error)
            event.source?.postMessage({ source: 'yayi-design-plugin', type: 'project-open-failed', message: error instanceof Error ? error.message : String(error) }, WORKBENCH_ORIGIN)
          })
        }
        window.addEventListener('message', onMessage)
        return () => window.removeEventListener('message', onMessage)
      }, 'yayi-design: workbench message bridge')

      ctx.slots.inject('main', () => ctx.slots.register(
        { name: 'main', key: PANEL_ID, order: -10 },
        WorkbenchPanel,
      ))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
        { name: 'sidebar.panellist', id: PANEL_ID, label: 'Yayi Design', order: -10 },
        Icon,
      ))
      ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
        { name: 'conversation.input.dock', id: 'yayi-shortcuts', order: -10, inject: sessionId => ({ sessionId }) },
        ShortcutDock,
      ))
    }

    return {
      inject: ['slots', 'workspaces', 'sessions', 'uiWorkspace', 'sidebarRight'],
      apply,
    }
  },
})

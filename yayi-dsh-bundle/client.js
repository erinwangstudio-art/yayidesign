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

    function apply(ctx) {
      ctx.effect(() => {
        const onMessage = event => {
          if (event.origin !== WORKBENCH_ORIGIN) return
          const data = event.data
          if (!data || data.source !== 'yayi-workbench' || data.type !== 'open-project') return
          openProject(ctx, data.project).then(sessionId => {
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
    }

    return {
      inject: ['slots', 'workspaces', 'sessions', 'uiWorkspace', 'sidebarRight'],
      apply,
    }
  },
})

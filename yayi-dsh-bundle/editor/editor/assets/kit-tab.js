/* 组件面板 —— 在 Pages 菜单旁注入一个「组件」入口
 * 缩略图是真实渲染（迷你 dc runtime 跑在 blob iframe 里），不是截图、不是示意图。
 * 数据来源：project/canvas.json 里「组件」页的板 → project/*.dc.html
 * 取用语义：拖拽/点击落地的是「默认值展开后的独立副本」（样式速取），
 * 内容与组件定义解耦，文字、枚举值等都可在画布上直接改。
 */
(function () {
  'use strict';
  if (window.__DC_KIT_PANEL__) return;
  window.__DC_KIT_PANEL__ = true;

  // ------------------------------------------------- 编辑器双语切换（EN / 中文，默认 EN 与原生一致）
  const LANG_KEY = 'yayi-editor-lang-v1';
  let curLang = 'en';
  try {
    const savedL = localStorage.getItem(LANG_KEY);
    if (savedL === 'zh' || savedL === 'en') curLang = savedL;
  } catch (e) {}

  const I18N = {
    en: {
      pin: 'Pin', pinning: 'Pinning', changes: 'Changes', pins: 'Pins', list: 'List',
      versions: 'Versions', switchVer: 'Switch version', newBtn: '+ New',
      create: 'Create', save: 'Save', cancel: 'Cancel', del: 'Delete', rename: 'Rename',
      changesOnly: 'Changes only', freeze: 'Freeze snapshot', refreeze: 'Re-freeze',
      snapshot: 'Snapshot', viewSnap: 'View snapshot', backToCanvas: 'Back to canvas',
      hidePins: 'Hide pins', showPins: 'Show pins', close: 'Close',
      aiFill: 'AI fill descriptions', copyPrd: 'Copy PRD outline',
      globalDiv: 'Global / Components', htmlVerOnly: 'HTML · Version only',
      snapDesc: 'frozen snapshot', markedDesc: 'marked boards only', noMarkedDesc: 'No marked boards in this version',
      pinBanner: 'Click any element on an artboard to drop a change pin (Esc to exit)', done: 'Done',
      noPinsEdit: 'No change pins in this version yet.<br/>Click "Pin" in the top bar and pick elements on artboards.',
      noPinsRead: 'No change pins in this version.',
      pendingAi: 'Pending AI description…',
      notePh: 'Optional note — leave blank to let AI fill later…',
      saveHint: '⌘/Ctrl + Enter to save',
      verHintSnap: 'trunk edits stay isolated',
      verHintEdit: 'Flag artboards to mark changes; freeze snapshot on handoff',
      verHintRead: 'Read-only: switch versions or filter changes',
      changedShort: 'changed', changedStrong: 'Changed',
      moveUp: 'Move up', moveDown: 'Move down', more: 'More actions',
      verPh: 'Version name, e.g. v3.5',
    },
    zh: {
      pin: '落钉', pinning: '落钉中', changes: '改动点', pins: '改动钉', list: '清单',
      versions: '版本管理', switchVer: '切换版本', newBtn: '+ 新版本',
      create: '创建', save: '保存', cancel: '取消', del: '删除', rename: '重命名',
      changesOnly: '仅看当前版本改动', freeze: '冻结快照', refreeze: '重新冻结',
      snapshot: '查看快照', viewSnap: '查看快照', backToCanvas: '返回画布',
      hidePins: '隐藏钉子', showPins: '显示钉子', close: '关闭',
      aiFill: 'AI 补全空白描述', copyPrd: '复制 PRD 改动提纲',
      globalDiv: '全局 / 公共组件', htmlVerOnly: 'HTML · 仅本次改动',
      snapDesc: '冻结快照', markedDesc: '仅含本次标记画板', noMarkedDesc: '当前版本暂无标记画板',
      pinBanner: '点击画板内任意元素即可在右上角落钉（按 Esc 退出）', done: '完成',
      noPinsEdit: '当前版本还没有改动钉。<br/>点左上角「落钉」后点选画板元素即可标记。',
      noPinsRead: '当前版本暂无画板内改动点。',
      pendingAi: '待定稿后由 AI 补全描述…',
      notePh: '选填说明，留空可定稿时让 AI 统一补全…',
      saveHint: '⌘/Ctrl + Enter 保存',
      verHintSnap: '主干继续迭代不影响旧快照',
      verHintEdit: '点击画板旗帜标记改动，定稿后可冻结只读快照',
      verHintRead: '只读模式：可切换版本并筛选改动',
      changedShort: '改动', changedStrong: '有改动',
      moveUp: '上移', moveDown: '下移', more: '更多操作',
      verPh: '新版本号，如 v3.5',
    },
  };
  const tr = (k) => (I18N[curLang] && I18N[curLang][k]) || I18N.en[k] || k;
  const langListeners = [];
  function setEditorLang(next) {
    curLang = next === 'zh' ? 'zh' : 'en';
    try { localStorage.setItem(LANG_KEY, curLang); } catch (e) {}
    langListeners.forEach((fn) => { try { fn(); } catch (e) {} });
    // 刷新以同步 share-ui.js（Here now / History / Share / Export 等）的语言
    setTimeout(() => { try { location.reload(); } catch (e) {} }, 30);
  }

  // ---------------------------------------------------------------- 基础
  const M = /^\/design\/([^/]+)\//.exec(location.pathname);
  if (!M) return;
  const BASE = `/design/${M[1]}/`;

  // Release diff deep-link: open a specific artboard and focus the changed text inside it.
  // This is intentionally read-only and only activates when the workbench adds query params.
  function focusReleaseTarget() {
    const params = new URLSearchParams(location.search);
    const file = params.get('yayiFile');
    const needle = (params.get('yayiFocus') || '').replace(/\s+/g, ' ').trim();
    if (!file || !needle) return;
    const norm = value => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const wanted = norm(needle);
    const started = Date.now();
    let done = false;
    const tick = () => {
      if (done || Date.now() - started > 20000) return;
      const frames = [...document.querySelectorAll('iframe')];
      for (const frame of frames) {
        let doc;
        try { doc = frame.contentDocument; } catch (e) { continue; }
        if (!doc || doc.readyState !== 'complete') continue;
        const host = frame.closest('[data-testid^="mega-artboard-frame-"]');
        const frameKey = host?.getAttribute('data-testid') || '';
        if (frameKey && !frameKey.endsWith(file)) continue;
        const root = doc.body || doc.documentElement;
        let nodes = [];
        try { nodes = [...root.querySelectorAll('[data-dc-tpl],button,a,label,li,span,p,h1,h2,h3,div')]; } catch (e) {}
        const matches = nodes
          .filter(el => !el.closest('script,style,head,noscript'))
          .map(el => ({ el, text: norm(el.innerText || el.textContent) }))
          .filter(item => item.text && (item.text === wanted || item.text.includes(wanted)))
          .sort((a, b) => a.text.length - b.text.length);
        const match = matches.find(item => item.text.length <= Math.max(wanted.length * 5, wanted.length + 80)) || matches[0];
        if (!match) continue;
        const target = match.el.closest('[data-dc-tpl]') || match.el;
        try {
          let style = doc.getElementById('yayi-release-focus-style');
          if (!style) {
            style = doc.createElement('style');
            style.id = 'yayi-release-focus-style';
            style.textContent = '.yayi-release-focus-target{outline:3px solid #6366f1!important;outline-offset:3px!important;background-color:rgba(99,102,241,.12)!important;scroll-margin:30vh!important;transition:outline-color .2s ease}';
            doc.head.appendChild(style);
          }
          doc.querySelectorAll('.yayi-release-focus-target').forEach(el => el.classList.remove('yayi-release-focus-target'));
          target.classList.add('yayi-release-focus-target');
          target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
          setTimeout(() => target.classList.remove('yayi-release-focus-target'), 8000);
          done = true;
          return;
        } catch (e) {}
      }
      setTimeout(tick, 250);
    };
    setTimeout(tick, 500);
  }
  focusReleaseTarget();

  // 网页名称统一为 Yayi Design，并防止编辑器运行时把它改回默认值
  const SITE_TITLE = 'Yayi Design';
  const enforceTitle = () => {
    if (document.title !== SITE_TITLE) document.title = SITE_TITLE;
  };
  enforceTitle();
  const titleTimer = setInterval(enforceTitle, 800);
  const titleMO = new MutationObserver(enforceTitle);
  titleMO.observe(document.head, { childList: true, subtree: true, characterData: true });
  setTimeout(() => {
    clearInterval(titleTimer);
    try { titleMO.disconnect(); } catch (e) {}
  }, 30000);

  // 统一线性 SVG 图标（与编辑器工具栏风格一致），避免 emoji
  const ICON = {
    menu: '<svg viewBox="0 0 16 16" fill="none"><path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 16 16" fill="none"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    search: '<svg viewBox="0 0 16 16" fill="none"><circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
    rename: '<svg viewBox="0 0 16 16" fill="none"><path d="M11 2.5l2.5 2.5L6 12.5H3.5V10L11 2.5z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M9.5 4l2.5 2.5" stroke="currentColor" stroke-width="1.2"/></svg>',
    trash: '<svg viewBox="0 0 16 16" fill="none"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M6.8 7v4M9.2 7v4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    caret: '<svg viewBox="0 0 16 16" fill="none"><path d="M5 3l6 5-6 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    page: '<svg viewBox="0 0 16 16" fill="none"><rect x="3.5" y="2.5" width="9" height="11" rx="1.5" stroke="currentColor" stroke-width="1.2"/><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 16 16" fill="none"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    drag: '<svg viewBox="0 0 16 16" fill="none"><circle cx="5.5" cy="4" r="1.1" fill="currentColor"/><circle cx="10.5" cy="4" r="1.1" fill="currentColor"/><circle cx="5.5" cy="8" r="1.1" fill="currentColor"/><circle cx="10.5" cy="8" r="1.1" fill="currentColor"/><circle cx="5.5" cy="12" r="1.1" fill="currentColor"/><circle cx="10.5" cy="12" r="1.1" fill="currentColor"/></svg>'
  };

  const cache = new Map();
  async function getText(p) {
    if (cache.has(p)) return cache.get(p);
    let t = null;
    try {
      const r = await fetch(BASE + p, { cache: 'no-store' });
      if (r.ok) t = await r.text();
    } catch (e) {
      t = null;
    }
    cache.set(p, t);
    return t;
  }

  // ------------------------------------------------- dc 组件文件解析
  function parseComponent(src) {
    const doc = new DOMParser().parseFromString(src, 'text/html');
    const xdc = doc.querySelector('x-dc') || doc.body;
    const style = Array.from(doc.querySelectorAll('helmet style, style'))
      .map((s) => s.textContent || '')
      .join('\n');
    const scriptEl = doc.querySelector('script[data-dc-script]');
    let meta = {};
    let code = '';
    if (scriptEl) {
      try {
        meta = JSON.parse(scriptEl.getAttribute('data-props') || '{}');
      } catch (e) {
        meta = {};
      }
      code = scriptEl.textContent || '';
    }
    const clone = xdc.cloneNode(true);
    clone.querySelectorAll('helmet, script').forEach((n) => n.remove());
    const tpl = clone.innerHTML;
    const pv = meta.$preview || {};
    const defaults = {};
    for (const k of Object.keys(meta)) {
      if (k === '$preview') continue;
      const d = meta[k] && meta[k].default;
      if (d !== undefined) defaults[k] = d;
    }
    return {
      style,
      tpl,
      code,
      defaults,
      meta,
      w: Number(pv.width) || 320,
      h: Number(pv.height) || 240,
      title: doc.title || ''
    };
  }

  // --------------------------------------------- iframe 内的迷你运行时
  function KIT_RUNTIME(SOURCES, ENTRY, ENTRY_PROPS) {
    var binds = [];
    var seq = 0;
    var scheduled = false;
    var instances = {};
    var VOID = { br: 1, img: 1, input: 1, hr: 1, meta: 1, link: 1, source: 1, area: 1, col: 1 };

    function esc(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function escAttr(s) {
      return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    }
    function evalExpr(expr, scope) {
      try {
        return new Function('__s', 'with(__s){return (' + expr + ')}')(scope);
      } catch (e) {
        return undefined;
      }
    }
    function interp(str, scope) {
      return String(str).replace(/\{\{([\s\S]*?)\}\}/g, function (_, e) {
        var v = evalExpr(e, scope);
        return v == null ? '' : String(v);
      });
    }
    function pureExpr(str) {
      if (str == null) return null;
      var m = /^\s*\{\{([\s\S]*?)\}\}\s*$/.exec(str);
      return m ? m[1] : null;
    }
    function camel(s) {
      return s.replace(/-([a-z])/g, function (_, c) {
        return c.toUpperCase();
      });
    }

    function DCLogic() {
      this.state = {};
    }
    DCLogic.prototype.setState = function (patch) {
      this.state = Object.assign({}, this.state, patch);
      schedule();
    };

    function instanceOf(name) {
      if (instances[name]) return instances[name];
      var src = SOURCES[name];
      var inst = null;
      if (src && src.code) {
        try {
          var C = new Function('DCLogic', src.code + '\n;return (typeof Component!=="undefined")?Component:null;')(DCLogic);
          if (C) inst = new C();
        } catch (e) {
          console.warn('[kit] ' + name + ':', e && e.message);
        }
      }
      if (!inst) inst = new DCLogic();
      instances[name] = inst;
      return inst;
    }

    function scopeOf(name, props) {
      var inst = instanceOf(name);
      inst.props = props || {};
      var vals = {};
      if (typeof inst.renderVals === 'function') {
        try {
          vals = inst.renderVals() || {};
        } catch (e) {
          console.warn('[kit] renderVals ' + name + ':', e && e.message);
        }
      }
      return Object.assign({}, props || {}, inst.state || {}, vals);
    }

    function renderNodes(nodes, scope) {
      var out = '';
      for (var i = 0; i < nodes.length; i++) out += renderNode(nodes[i], scope);
      return out;
    }

    function renderNode(node, scope) {
      if (node.nodeType === 3) {
        var txt = node.nodeValue;
        return txt.indexOf('{{') >= 0 ? esc(interp(txt, scope)) : txt;
      }
      if (node.nodeType !== 1) return '';
      var tag = node.tagName.toLowerCase();
      if (tag === 'helmet' || tag === 'script' || tag === 'x-dc') return renderNodes(node.childNodes, scope);

      if (tag === 'sc-if') {
        var e1 = pureExpr(node.getAttribute('value'));
        var val = e1 !== null ? evalExpr(e1, scope) : interp(node.getAttribute('value') || '', scope);
        return val ? renderNodes(node.childNodes, scope) : '';
      }
      if (tag === 'sc-for') {
        var e2 = pureExpr(node.getAttribute('list'));
        var list = e2 !== null ? evalExpr(e2, scope) : [];
        if (!Array.isArray(list)) list = list == null ? [] : [list];
        var as = node.getAttribute('as') || 'item';
        var buf = '';
        for (var i = 0; i < list.length; i++) {
          var s2 = Object.create(scope);
          s2[as] = list[i];
          buf += renderNodes(node.childNodes, s2);
        }
        return buf;
      }
      if (tag === 'dc-import') {
        var nm = node.getAttribute('name');
        var props = {};
        for (var a = 0; a < node.attributes.length; a++) {
          var at = node.attributes[a];
          if (/^hint-/.test(at.name)) continue;
          var pe = pureExpr(at.value);
          props[camel(at.name)] = pe !== null ? evalExpr(pe, scope) : interp(at.value, scope);
        }
        return renderComponent(nm, props);
      }

      var attrs = '';
      for (var k = 0; k < node.attributes.length; k++) {
        var at2 = node.attributes[k];
        var an = at2.name;
        var av = at2.value;
        if (/^hint-/.test(an)) continue;
        var pe2 = pureExpr(av);
        if (/^on/.test(an) && pe2 !== null) {
          var fn = evalExpr(pe2, scope);
          if (typeof fn === 'function') {
            var id = 'kb' + ++seq;
            var ev = an.slice(2).toLowerCase();
            if (ev === 'change' && (tag === 'input' || tag === 'textarea')) {
              var itype = (node.getAttribute('type') || 'text').toLowerCase();
              if (itype !== 'checkbox' && itype !== 'radio' && itype !== 'date' && itype !== 'file') ev = 'input';
            }
            binds.push([id, ev, fn]);
            attrs += ' data-' + id + '="1"';
          }
          continue;
        }
        if (pe2 !== null) {
          var vv = evalExpr(pe2, scope);
          if (vv === true) {
            attrs += ' ' + an;
            continue;
          }
          if (vv === false || vv == null) continue;
          attrs += ' ' + an + '="' + escAttr(String(vv)) + '"';
          continue;
        }
        if (av.indexOf('{{') >= 0) av = interp(av, scope);
        attrs += ' ' + an + '="' + escAttr(av) + '"';
      }
      if (VOID[tag]) return '<' + tag + attrs + '>';
      return '<' + tag + attrs + '>' + renderNodes(node.childNodes, scope) + '</' + tag + '>';
    }

    var parsed = {};
    function templateOf(name) {
      if (parsed[name]) return parsed[name];
      var src = SOURCES[name];
      if (!src) return null;
      var doc = new DOMParser().parseFromString('<div id="__hold">' + src.tpl + '</div>', 'text/html');
      var holder = doc.getElementById('__hold');
      parsed[name] = holder;
      return holder;
    }

    function renderComponent(name, props) {
      var src = SOURCES[name];
      if (!src) return '<span style="color:#c62828">缺少组件 ' + esc(name) + '</span>';
      var holder = templateOf(name);
      if (!holder) return '';
      var merged = Object.assign({}, src.defaults || {}, props || {});
      return renderNodes(holder.childNodes, scopeOf(name, merged));
    }

    function bindAll(root) {
      for (var i = 0; i < binds.length; i++) {
        var b = binds[i];
        var el = root.querySelector('[data-' + b[0] + ']');
        if (el) el.addEventListener(b[1], b[2]);
      }
      binds = [];
    }

    function render() {
      binds = [];
      var root = document.getElementById('__k');
      if (!root) return;
      var html = '';
      try {
        html = renderComponent(ENTRY, ENTRY_PROPS);
      } catch (err) {
        root.innerHTML = '<pre style="margin:0;padding:8px;font:11px/1.45 ui-monospace,monospace;color:#c62828;white-space:pre-wrap">' +
          'kit: ' + String((err && err.stack) || err).slice(0, 400) + '</pre>';
        return;
      }
      if (!html.trim()) {
        root.innerHTML = '<div style="padding:10px;font:11px/1.5 ui-monospace,monospace;color:#8C939E">(该组件在当前默认值下没有可视内容)</div>';
        return;
      }
      root.innerHTML = html;
      bindAll(root);
      try {
        parent.postMessage({ __kit: 'size', name: ENTRY, w: document.body.scrollWidth, h: document.body.scrollHeight }, '*');
      } catch (e) {}
    }

    function schedule() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(function () {
        scheduled = false;
        render();
      }, 0);
    }

    window.addEventListener('error', function (e) {
      console.warn('[kit] runtime error', e && e.message);
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
    else render();
  }

  // ------------------------------------------------------------ 预览文档
  function buildDoc(sources, entry, props, transparentBg) {
    const style = Object.keys(sources)
      .map((k) => sources[k].style || '')
      .join('\n');
    const runtime = `(${KIT_RUNTIME.toString()})(${JSON.stringify(sources)},${JSON.stringify(entry)},${JSON.stringify(props || {})});`;
    return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;background:${transparentBg ? 'transparent' : '#fff'}}
body{overflow:hidden}
${style}
</style></head><body><div id="__k"></div><script>${runtime}<\/script></body></html>`;
  }

  function mountFrame(srcDoc, w, h, onSized) {
    const f = document.createElement('iframe');
    f.setAttribute('scrolling', 'no');
    // 关键：缩略图/详情预览是纯展示，iframe 内部会吞掉鼠标事件，
    // 导致拖拽不跟手、难触发。设 pointer-events:none 让拖拽落到卡片本身。
    f.style.cssText = `width:${w}px;height:${h}px;border:0;display:block;background:transparent;pointer-events:none`;
    const url = URL.createObjectURL(new Blob([srcDoc], { type: 'text/html' }));
    f.src = url;
    f.addEventListener('load', () => {
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setTimeout(() => {
        if (!onSized) return;
        try {
          const d = f.contentDocument;
          if (!d || !d.body || !d.getElementById('__k')) return;
          const rw = Math.max(16, Math.min(Math.round(d.body.scrollWidth) || w, w));
          const rh = Math.max(16, Math.min(Math.round(d.body.scrollHeight) || h, h));
          onSized(rw, rh, f);
        } catch (e) {}
      }, 220);
    });
    return f;
  }

  // --------------------------------------------------------------- 数据
  let DATA = { items: [], kitName: '', error: '' };

  async function loadData() {
    const canvas = JSON.parse((await getText('project/canvas.json')) || 'null');
    if (!canvas) return { items: [], error: '读不到 project/canvas.json' };
    const pages = canvas.pages || [];
    const kit = pages.find((p) => /组件|component|kit/i.test(`${p.name || ''} ${p.id || ''}`));
    const boards = canvas.boards || {};
    const names = Object.keys(boards).filter((f) => !kit || boards[f].page === kit.id);

    const items = [];
    const sources = {};
    for (const f of names) {
      const src = await getText('project/' + f);
      if (!src) continue;
      const key = f.replace(/\.dc\.html$/i, '');
      const c = parseComponent(src);
      sources[key] = { tpl: c.tpl, style: c.style, code: c.code, defaults: c.defaults };
      items.push({
        key,
        file: f,
        label: boards[f].title || key,
        title: c.title,
        w: c.w,
        h: c.h,
        meta: c.meta,
        defaults: c.defaults,
        // 模板（如「全局侧边菜单」）：以 dc-import 引用落地，改模板全局生效；
        // 其余组件按「样式速取」落地为独立副本。
        tpl: /全局|模板|template/i.test(boards[f].title || '')
      });
    }
    return { items, sources, kitName: kit ? kit.name : '组件', error: '' };
  }

  // --------------------------------------------------------------- 样式
  const CSS = `
.__kit-btn{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;margin-left:6px;border:1px solid #DDE1E8;border-radius:6px;background:#fff;color:#3A4048;font:500 12px/1 -apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.__kit-btn:hover{background:#F4F6F9;border-color:#C9D0DA}
.__kit-btn b{color:#2a78d6;font-weight:600}
/* ---------- 顶部左上角弹出面板 ---------- */
.__kit-panel{position:fixed;left:12px;top:52px;z-index:2147483000;width:300px;height:min(560px,72vh);display:flex;flex-direction:column;background:#fff;border:1px solid #E4E8EE;border-radius:10px;box-shadow:0 12px 40px rgba(16,18,22,.16),0 2px 8px rgba(16,18,22,.08);opacity:0;transform:translateY(-6px) scale(.985);transform-origin:12px 0;pointer-events:none;transition:opacity .16s ease,transform .16s ease;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
/* 全局统一靛紫主题色（覆盖原生编辑器 --cds-blue-* 蓝色，消除鼠标/抓手/选框蓝紫混用） */
:root,.cds-root,html[data-theme="light"],html[data-theme="dark"]{
  --cds-blue-10:#fafaff!important;--cds-blue-20:#f5f6ff!important;--cds-blue-30:#f0f2ff!important;
  --cds-blue-40:#eef2ff!important;--cds-blue-50:#e8edff!important;--cds-blue-60:#e0e7ff!important;
  --cds-blue-70:#d8e0ff!important;--cds-blue-80:#cfd9fe!important;--cds-blue-90:#c7d2fe!important;
  --cds-blue-100:#c7d2fe!important;--cds-blue-150:#b4c3fd!important;--cds-blue-200:#a5b4fc!important;
  --cds-blue-250:#93a3fb!important;--cds-blue-300:#818cf8!important;--cds-blue-350:#727bf6!important;
  --cds-blue-400:#6366f1!important;--cds-blue-450:#4f46e5!important;--cds-blue-500:#4f46e5!important;
  --cds-blue-550:#4338ca!important;--cds-blue-600:#3730a3!important;--cds-blue-650:#312e81!important;
  --cds-blue-700:#2b2770!important;--cds-blue-750:#24205e!important;--cds-blue-800:#1e1b4b!important;
}
.__kit-panel.on{opacity:1;transform:translateY(0) scale(1);pointer-events:auto}
.__kit-tabs{display:flex;align-items:center;gap:22px;height:54px;padding:0 16px;flex:0 0 auto;border-bottom:1px solid #EDEFF3}
.__kit-tab{border:0;background:none;padding:0;height:54px;font:400 14px/1 inherit;color:#8C939E;cursor:pointer;position:relative;white-space:nowrap}
.__kit-tab:hover{color:#3A4048}
.__kit-tab.on{color:#4F46E5;font-weight:600}
.__kit-tab.on::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:2px;background:#4F46E5;border-radius:2px 2px 0 0}
.__kit-x{margin-left:auto;width:26px;height:26px;flex:0 0 auto;border:0;border-radius:6px;background:none;color:#8C939E;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
.__kit-x svg{width:12px;height:12px;display:block}
.__kit-x:hover{background:#F4F6F9;color:#3A4048}
.__kit-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.__kit-view{flex:1;min-height:0;overflow-y:auto;padding:12px 12px 16px}
.__kit-view[hidden]{display:none}
.__kit-page-search{margin:0 0 8px;display:flex;align-items:center;height:30px;border:1px solid #E3E7ED;border-radius:6px;background:#FBFCFD;transition:border-color .12s,background .12s}
.__kit-page-search:focus-within{border-color:#2a78d6;background:#fff}
.__kit-page-search .ico{flex:0 0 auto;width:26px;display:flex;align-items:center;justify-content:center;color:#B1B7C1}
.__kit-page-search .ico svg{width:12px;height:12px;display:block}
.__kit-page-search input{flex:1;min-width:0;height:28px;padding:0 8px 0 0;border:0;background:none;font:400 12px/1 inherit;color:#3A4048;outline:none;box-sizing:border-box}
.__kit-page-search input::placeholder{color:#B1B7C1}
.__kit-page-help{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px;color:#9AA1AC;font-size:11px;line-height:1.4}
.__kit-page-help button{flex:0 0 auto;border:0;background:none;color:#7C8490;font-size:11px;cursor:pointer;padding:2px 0}
.__kit-page-help button:hover{color:#2a78d6}
.__kit-pages{display:flex;flex-direction:column;gap:2px}
.__kit-page-op{flex:0 0 auto;display:flex;align-items:center;gap:2px;opacity:0;transition:opacity .12s}
.__kit-page:hover .__kit-page-op{opacity:1}
.__kit-page-op button{width:20px;height:20px;border:0;background:none;border-radius:4px;color:#8C939E;font-size:12px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
.__kit-page-op button:hover{background:#E9EDF3;color:#2a78d6}
.__kit-page-op button.del:hover{background:#fbeeec;color:#c62828}
.__kit-page-op button svg{width:12px;height:12px;display:block}
.__kit-drag{width:14px;height:24px;display:flex;align-items:center;justify-content:center;color:#B1B7C1;cursor:grab;flex:0 0 auto;opacity:0;transition:opacity .12s}
.__kit-drag svg{width:10px;height:10px;display:block}
.__kit-page:hover .__kit-drag{opacity:1}
.__kit-drag:active{cursor:grabbing}
.__kit-caret{width:16px;height:20px;flex:0 0 auto;border:0;background:none;color:#9AA1AC;cursor:pointer;display:flex;align-items:center;justify-content:center;border-radius:4px;padding:0;transition:transform .14s,color .12s;transform:rotate(90deg)}
.__kit-caret svg{width:10px;height:10px;display:block}
.__kit-page.collapsed>.row .__kit-caret{transform:rotate(0deg)}
.__kit-caret:hover{color:#2a78d6;background:#EEF2F8}
.__kit-caret.leaf{visibility:hidden;pointer-events:none}
.__kit-page{display:block}
.__kit-page>.row{display:flex;align-items:center;gap:6px;min-height:32px;padding:0 8px 0 4px;border-radius:6px;cursor:pointer;position:relative}
.__kit-page>.row:hover{background:#F5F7FA}
.__kit-page.on>.row{background:#EEF2FF}
.__kit-page.on>.row .__kit-name{color:#4F46E5;font-weight:600}
.__kit-page .__kit-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto;font:400 13px/1 inherit;color:#3A4048}
.__kit-page .__kit-name mark{background:#FCE49A;color:#7A4A00;padding:0 1px;border-radius:2px}
.__kit-page .__kit-rename-input{min-width:0;flex:1 1 auto;height:24px;padding:0 6px;border:1px solid #2a78d6;border-radius:4px;font:400 13px/1 inherit;color:#3A4048;outline:none;box-sizing:border-box}
.__kit-page.dragging>.row{opacity:.42}
.__kit-page .__kit-count{flex:0 0 auto;font-size:10px;color:#A8AEB8;font-weight:400}
.__kit-dot{display:none}
.__kit-page.drop-before>.row::before,.__kit-page.drop-after>.row::after{content:'';position:absolute;left:6px;right:6px;height:2px;background:#2a78d6;border-radius:2px;pointer-events:none;z-index:2}
.__kit-page.drop-before>.row::before{top:-1px}
.__kit-page.drop-after>.row::after{bottom:-1px}
.__kit-page.drop-child>.row{background:#eaf2fb;box-shadow:inset 0 0 0 1px #cadcf5}
.__kit-new{width:100%;height:32px;margin-top:12px;border:1px dashed #D9DEE6;border-radius:7px;background:none;color:#8C939E;font:400 12px/1 inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px}
.__kit-new svg{width:11px;height:11px;display:block}
.__kit-new:hover{border-color:#2a78d6;color:#2a78d6;background:#f4f8fd}
.__kit-grip{display:none}
.__kit-handle{position:fixed;left:12px;top:12px;z-index:2147482999;width:32px;height:32px;border:1px solid #E1E5EB;border-radius:8px;background:#fff;box-shadow:0 1px 3px rgba(16,18,22,.06);color:#5C636D;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;transition:background .12s,border-color .12s,color .12s}
.__kit-handle:hover{background:#F4F6F9;color:#4F46E5;border-color:#C7D2FE}
.__kit-handle.on{background:#EEF2FF;color:#4F46E5;border-color:#C7D2FE}
.__kit-handle svg{width:16px;height:16px;display:block}
/* 嵌入编辑器工具栏时：随图标排列，不再浮在图标上 */
.__kit-handle.in-toolbar{position:static;left:auto;top:auto;width:24px;height:24px;border:0;border-radius:5px;background:transparent;box-shadow:none;color:#141413;flex:0 0 auto;margin:0 4px 0 0;padding:0}
.__kit-handle.in-toolbar svg{width:15px;height:15px}
.__kit-handle.in-toolbar:hover{background:#ededeb;color:#141413}
.__kit-handle.in-toolbar.on{background:#EEF2FF;color:#4F46E5}
/* 暗色主题：工具栏变深色，把手图标改用浅色，避免黑底黑图标看不见（!important 确保覆盖编辑器工具栏样式） */
html[data-theme="dark"] .__kit-handle,html[data-mode="dark"] .__kit-handle{background:#23252C;border-color:rgba(255,255,255,.16);color:#E5E7EB}
html[data-theme="dark"] .__kit-handle:hover,html[data-mode="dark"] .__kit-handle:hover{background:#2E313B;border-color:rgba(255,255,255,.26);color:#fff}
html[data-theme="dark"] .__kit-handle.in-toolbar,html[data-mode="dark"] .__kit-handle.in-toolbar{background:transparent !important;border-color:transparent !important;color:#e5e5e5 !important}
html[data-theme="dark"] .__kit-handle.in-toolbar:hover,html[data-mode="dark"] .__kit-handle.in-toolbar:hover{background:#333 !important;color:#fff !important}
html[data-theme="dark"] .__kit-handle.in-toolbar.on,html[data-mode="dark"] .__kit-handle.in-toolbar.on{background:#2a3a5c !important;color:#a5b4fc !important}
.__kit-grid{flex:1;overflow-y:auto;overflow-x:hidden;padding:12px;display:flex;flex-direction:column;gap:8px}
.__kit-card{border:1px solid #E6E9EE;border-radius:8px;overflow:hidden;background:#fff;cursor:pointer;transition:border-color .14s,box-shadow .14s;display:flex;align-items:center;gap:12px;padding:8px 10px}
.__kit-card:hover{border-color:#2a78d6;box-shadow:0 4px 14px rgba(42,120,214,.12)}
.__kit-thumb{flex:0 0 auto;height:38px;width:76px;display:flex;align-items:center;justify-content:center;background:#F7F8FA;border:1px solid #EEF0F4;overflow:hidden;position:relative;border-radius:5px;box-sizing:border-box}
.__kit-thumb .clip{transform-origin:center center;display:flex;align-items:center;justify-content:center}
.__kit-meta{flex:1;min-width:0}
.__kit-meta b{display:block;font-size:13px;font-weight:600;color:#1B2028;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.__kit-meta i{display:block;font-style:normal;font-size:11px;color:#8C939E;margin-top:3px}
.__kit-detail{display:none;flex-direction:column;background:#FBFCFD;flex:1;min-height:0;min-width:0}
.__kit-body.detail .__kit-grid{display:none}
.__kit-detail.on{display:flex}
.__kit-dstage{flex:1;overflow:auto;padding:22px;display:flex;align-items:center;justify-content:center;background:
  linear-gradient(45deg,#F1F3F6 25%,transparent 25%,transparent 75%,#F1F3F6 75%),
  linear-gradient(45deg,#F1F3F6 25%,transparent 25%,transparent 75%,#F1F3F6 75%);
  background-size:16px 16px;background-position:0 0,8px 8px}
.__kit-dfoot{padding:12px;border-top:1px solid #EDEFF3;background:#fff}
.__kit-dfoot textarea{width:100%;box-sizing:border-box;height:64px;border:1px solid #E1E5EB;border-radius:8px;padding:8px 9px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:#2A3038;resize:none;background:#F9FAFB}
.__kit-dfoot .row{display:flex;gap:8px;margin-top:8px;align-items:center}
.__kit-dfoot .row button{height:28px;padding:0 12px;border-radius:7px;border:1px solid #DDE1E8;background:#fff;font-size:12px;color:#3A4048;cursor:pointer}
.__kit-dfoot .row button.pri{background:#2a78d6;border-color:#2a78d6;color:#fff;font-weight:500}
.__kit-dfoot .row button:hover{filter:brightness(.97)}
.__kit-empty{padding:44px 20px;text-align:center;color:#8C939E;font-size:13px;line-height:1.7}
.__kit-card{position:relative}
.__kit-add{flex:0 0 auto;width:26px;height:26px;padding:0;border:1px solid #2a78d6;border-radius:6px;background:#2a78d6;color:#fff;font:600 14px/1 -apple-system,system-ui,sans-serif;cursor:pointer;opacity:0;transition:opacity .12s;z-index:3;white-space:nowrap}
.__kit-card:hover .__kit-add{opacity:1}
.__kit-add:hover{filter:brightness(1.06)}
.__kit-toast{position:fixed;left:50%;bottom:42px;transform:translateX(-50%);background:#1B2028;color:#fff;font:12.5px/1 -apple-system,system-ui,sans-serif;padding:10px 16px;border-radius:8px;z-index:2147483600;box-shadow:0 8px 24px rgba(0,0,0,.24);display:none}
.__kit-toast.on{display:block}
.__kit-dragging{outline:2px dashed #2a78d6;outline-offset:-2px;opacity:.55}
.__kit-view.__kit-comp{padding:0;display:flex;flex-direction:column}
.__kit-view.__kit-comp[hidden]{display:none}
/* 编辑器自己的全局 button 样式会染到面板里，这里统一压掉 */
#__kit_mask button{background-color:transparent;box-shadow:none;font-family:inherit;letter-spacing:normal;text-transform:none;appearance:none;-webkit-appearance:none;margin:0;outline:none}
#__kit_mask .__kit-page{background-color:transparent;border:0;color:#3A4048;font-weight:400}
#__kit_mask .__kit-page:hover{background-color:#F5F7FA}
#__kit_mask .__kit-page.on{background-color:#e6f0fa;color:#2a78d6;font-weight:600}
#__kit_mask .__kit-tab{background-color:transparent;border:0;color:#8C939E;font-weight:400}
#__kit_mask .__kit-tab.on{color:#2a78d6;font-weight:600}
#__kit_mask .__kit-new{background-color:transparent;border:1px dashed #D9DEE6;color:#8C939E;margin-top:22px}
#__kit_mask .__kit-new:hover{background-color:#f4f8fd;border-color:#2a78d6;color:#2a78d6}
#__kit_mask .__kit-fbtn{background-color:#fff;border:1px solid #E1E5EB;color:#5C636D}
#__kit_mask .__kit-fbtn:hover{background-color:#F4F6F9}
#__kit_mask .__kit-fbtn.on{background-color:#e6f0fa;border-color:#2a78d6;color:#2a78d6}
#__kit_mask .__kit-x{background-color:transparent;border:0;color:#8C939E;margin-left:auto}
#__kit_mask .__kit-x:hover{background-color:#F4F6F9;color:#3A4048}
#__kit_mask .__kit-add{background-color:#2a78d6;border:1px solid #2a78d6;color:#fff}
#__kit_mask .__kit-dfoot .row button{background-color:#fff;color:#3A4048;border:1px solid #DDE1E8}
#__kit_mask .__kit-dfoot .row button.pri{background-color:#2a78d6;color:#fff;border-color:#2a78d6}
#__kit_mask .__kit-go{background-color:#2a78d6;border:0;color:#fff;box-shadow:none}
#__kit_mask input,#__kit_mask textarea,#__kit_mask select{font-family:inherit;box-shadow:none}
.__kit-prop{display:flex;gap:8px;padding:6px 12px;font-size:11.5px;color:#5C636D;border-top:1px dashed #E8EBF0}
/* ---------- 迁移表单 ---------- */
.__kit-field{margin-bottom:14px}
.__kit-fh{display:flex;align-items:baseline;gap:8px;font-size:12px;color:#5C636D;margin-bottom:6px}
.__kit-fh label{flex:0 0 auto;white-space:nowrap;font-size:12px;color:#5C636D}
.__kit-fh span{flex:1 1 auto;min-width:0;font-size:10.5px;color:#A8AEB8;font-weight:400;line-height:1.4}
.__kit-field textarea{width:100%;box-sizing:border-box;height:132px;border:1px solid #E1E5EB;border-radius:8px;padding:9px 10px;font:11.5px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:#2A3038;background:#FAFBFC;resize:vertical;outline:none;display:block}
.__kit-field textarea:focus{border-color:#2a78d6;background:#fff}
.__kit-field input,.__kit-field select{width:100%;box-sizing:border-box;height:34px;border:1px solid #E1E5EB;border-radius:8px;padding:0 10px;font:13px/1 inherit;color:#2A3038;background:#fff;outline:none;display:block}
.__kit-field input:focus,.__kit-field select:focus{border-color:#2a78d6}
.__kit-frow{display:flex;gap:10px}
.__kit-frow .__kit-field{flex:1;min-width:0}
.__kit-go{width:100%;height:38px;border:0;border-radius:8px;background:#2a78d6;color:#fff;font:500 13px/1 inherit;cursor:pointer}
.__kit-go:hover{filter:brightness(1.04)}
.__kit-go:disabled{opacity:.6;cursor:default}
.__kit-log{margin-top:12px;font-size:11.5px;line-height:1.85;color:#6B7482;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-all}
.__kit-log:empty{display:none}
.__kit-hint{margin-top:16px;padding-top:12px;border-top:1px dashed #E8EBF0;font-size:11px;line-height:1.75;color:#A8AEB8}
.__kit-prop b{font-weight:600;color:#2A3038;min-width:74px}
.__yayi-page-divider{display:flex;align-items:center;gap:6px;margin:6px 6px 3px;padding-top:6px;border-top:1px solid rgba(128,128,128,.18);font-size:10.5px;line-height:1;color:#8C939E;user-select:none;pointer-events:none}
.__yayi-page-tag{display:inline-flex;align-items:center;padding:1px 5px;border-radius:999px;font-size:10px;font-weight:600;line-height:1.3;margin-left:5px;flex:0 0 auto}
.__yayi-page-tag.new{background:#ECFDF5;color:#059669;border:1px solid #A7F3D0}
.__yayi-page-tag.cnt{background:#EEF2FF;color:#4F46E5;border:1px solid #C7D2FE}
[data-testid="dc-pages-count"]{display:none!important}
.__yayi-ver-btn{position:fixed;left:12px;top:12px;z-index:2147483110;display:none;align-items:center;gap:6px;height:34px;padding:0 10px;border-radius:9px;border:1px solid rgba(16,18,22,.11);background:rgba(255,255,255,.94);box-shadow:0 1px 2px rgba(16,18,22,.05);color:#141413;font:500 12.5px/1 -apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s,color .12s;backdrop-filter:blur(10px)}
.__yayi-ver-btn.on{display:inline-flex}
.__yayi-ver-btn:hover{background:#fff;border-color:rgba(16,18,22,.2)}
.__yayi-ver-btn.filtering{background:#EEF2FF;border-color:#818CF8;color:#4F46E5}
.__yayi-ver-cnt{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:rgba(16,18,22,.06);color:#52525B;font-size:11px;font-weight:600;line-height:1}
.__yayi-ver-btn.filtering .__yayi-ver-cnt{background:#4F46E5;color:#fff}
.__yayi-ver-pop{position:fixed;left:12px;top:48px;z-index:2147483120;width:280px;max-height:min(460px,74vh);display:none;flex-direction:column;border-radius:12px;border:1px solid rgba(16,18,22,.12);background:rgba(255,255,255,.98);backdrop-filter:blur(12px);box-shadow:0 14px 40px rgba(16,18,22,.18);font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;color:#1B2028;overflow:hidden}
.__yayi-ver-pop.on{display:flex}
.__yayi-ver-hd{padding:10px 12px;border-bottom:1px solid rgba(16,18,22,.08);background:rgba(248,249,251,.9);display:flex;flex-direction:column;gap:8px}
.__yayi-ver-title{font-size:12px;font-weight:600;color:#52525B;flex:1}
.__yayi-ver-row{display:flex;align-items:center;gap:6px}
.__yayi-ver-vlist{max-height:220px;overflow-y:auto;padding:6px;display:flex;flex-direction:column;gap:2px}
.__yayi-ver-vrow{display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:8px;cursor:pointer;font-size:12.5px;color:#27272A;transition:background .12s}
.__yayi-ver-vrow:hover{background:rgba(16,18,22,.045)}
.__yayi-ver-vrow.on{background:#EEF2FF;color:#4338CA;font-weight:600}
.__yayi-ver-vchk{width:14px;height:14px;display:inline-flex;align-items:center;justify-content:center;flex:0 0 14px;color:#4F46E5}
.__yayi-ver-vname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.__yayi-ver-vcnt{font-size:11px;font-weight:500;padding:1px 6px;border-radius:999px;background:#F4F4F5;color:#71717A;flex:0 0 auto}
.__yayi-ver-vrow.on .__yayi-ver-vcnt{background:#E0E7FF;color:#4F46E5}
.__yayi-ver-vacts{display:inline-flex;align-items:center;gap:2px;opacity:0;transition:opacity .12s;flex:0 0 auto}
.__yayi-ver-vrow:hover .__yayi-ver-vacts,.__yayi-ver-vrow.on .__yayi-ver-vacts{opacity:1}
.__yayi-ver-ibtn{width:22px;height:22px;border:0;border-radius:5px;background:transparent;color:#71717A;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}
.__yayi-ver-ibtn:hover{background:rgba(16,18,22,.08);color:#18181B}
.__yayi-ver-ibtn.del:hover{background:#FFF1F2;color:#E11D48}
.__yayi-ver-ft{padding:8px 10px 10px;border-top:1px solid rgba(16,18,22,.08);display:flex;flex-direction:column;gap:6px;background:rgba(248,249,251,.6)}
.__yayi-pg-ver-badge{display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:999px;font-size:10.5px;font-weight:500;line-height:1.35;margin-left:6px;background:#EEF2FF;color:#4F46E5;border:1px solid #C7D2FE;white-space:nowrap;flex:0 0 auto}
.__yayi-pg-ver-badge.strong{background:#6366F1;color:#FFFFFF;border-color:#6366F1}
.__yayi-pg-ver-dim{opacity:.42!important}
.__yayi-ver-sel{flex:1;min-width:0;height:28px;border:1px solid #DDE1E8;border-radius:7px;background:#fff;color:inherit;padding:0 8px;font:500 12px/1 inherit;outline:none}
.__yayi-ver-sbtn{height:28px;padding:0 9px;border:1px solid #DDE1E8;border-radius:7px;background:#fff;color:#2A3038;font:500 11.5px/1 inherit;cursor:pointer;white-space:nowrap;flex:0 0 auto}
.__yayi-ver-sbtn:hover{border-color:#6366F1;color:#4F46E5}
.__yayi-ver-sbtn.pri{background:#6366F1;border-color:#6366F1;color:#fff}
.__yayi-ver-sbtn.pri:hover{background:#4F46E5;color:#fff}
.__yayi-ver-inp{flex:1;min-width:0;height:28px;border:1px solid #6366F1;border-radius:7px;background:#fff;color:inherit;padding:0 8px;font:12px/1 inherit;outline:none}
.__yayi-ver-switch{display:flex;align-items:center;justify-content:space-between;padding:6px 9px;border-radius:8px;border:1px solid #E4E8EE;background:#fff;cursor:pointer;font-size:12px;font-weight:500}
.__yayi-ver-switch input{accent-color:#6366F1;width:14px;height:14px;cursor:pointer;margin:0}
.__yayi-ver-list{flex:1;min-height:0;overflow-y:auto;padding:8px 10px 10px;display:flex;flex-direction:column;gap:10px}
.__yayi-ver-pg{display:flex;flex-direction:column;gap:2px}
.__yayi-ver-pghd{display:flex;align-items:center;gap:6px;padding:3px 4px;font-size:11.5px;font-weight:600;color:#5C636D}
.__yayi-ver-pgname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.__yayi-ver-chip{border:1px solid #E4E8EE;background:#fff;color:#71717A;border-radius:999px;padding:2px 7px;font:500 10.5px/1.2 inherit;cursor:pointer;white-space:nowrap}
.__yayi-ver-chip:hover{border-color:#6366F1;color:#4F46E5}
.__yayi-ver-chip.on{background:#ECFDF5;border-color:#6EE7B7;color:#059669}
.__yayi-ver-item{display:flex;align-items:center;gap:7px;padding:5px 6px;border-radius:6px;cursor:pointer;font-size:12px;color:#2A3038}
.__yayi-ver-item:hover{background:rgba(16,18,22,.04)}
.__yayi-ver-item input{accent-color:#6366F1;width:13.5px;height:13.5px;cursor:pointer;margin:0;flex:0 0 auto}
.__yayi-ver-item span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.__yayi-ver-dim{opacity:.14!important;filter:grayscale(.55)!important;transition:opacity .16s ease,filter .16s ease}
[data-yayi-ver]{outline:2px solid #6366F1!important;outline-offset:2px}
[data-mega-chrome="title"]{padding-left:24px!important}
.__yayi-ver-overlay{position:fixed;inset:0;pointer-events:none;z-index:5;overflow:hidden}
.__yayi-ver-strip{position:fixed;left:12px;top:12px;z-index:2147483060;display:none;align-items:center;gap:2px;padding:3px 4px;box-sizing:border-box;border-radius:12px;border:1px solid rgba(16,18,22,.10);background:rgba(255,255,255,.94);box-shadow:0 1px 3px rgba(16,18,22,.06);backdrop-filter:blur(12px);font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif}
.__yayi-ver-strip.on{display:inline-flex}
.__yayi-ver-strip .__yayi-ver-btn{position:static!important;left:auto!important;top:auto!important;display:inline-flex!important;height:100%!important;padding:0 8px;border:1px solid transparent;border-radius:8px;background:transparent;box-shadow:none;backdrop-filter:none}
.__yayi-ver-strip .__yayi-ver-btn:hover{background:rgba(16,18,22,.05);border-color:transparent}
.__yayi-ver-strip .__yayi-ver-btn.filtering{background:#EEF2FF;border-color:transparent;color:#4F46E5}
.__yayi-pin-tbtn{height:100%;padding:0 8px;border-radius:8px;border:1px solid transparent;background:transparent;color:#141413;font:500 12.5px/1 -apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;display:inline-flex;align-items:center;gap:5px;cursor:pointer;box-shadow:none;transition:background .12s,color .12s;white-space:nowrap}
.__yayi-pin-tbtn:hover{background:rgba(16,18,22,.05)}
.__yayi-pin-tbtn.on{background:#EEF2FF;border-color:transparent;color:#4F46E5}
.__yayi-pin-tbtn .__yayi-pin-tcnt{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:rgba(16,18,22,.06);color:#52525B;font-size:11px;font-weight:600;line-height:1}
.__yayi-pin-tbtn.on .__yayi-pin-tcnt{background:#4F46E5;color:#fff}
.__yayi-pin-shield{position:fixed;left:0;right:0;top:56px;bottom:0;z-index:6;cursor:crosshair;background:transparent;display:none}
.__yayi-pin-shield.on{display:block}
.__yayi-pin-banner{position:fixed;left:50%;top:62px;transform:translateX(-50%);z-index:2147483075;display:none;align-items:center;gap:10px;padding:6px 12px;border-radius:999px;background:rgba(24,24,27,.92);color:#FAFAFA;font:500 12px/1.3 -apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.22);backdrop-filter:blur(8px);white-space:nowrap}
.__yayi-pin-banner.on{display:inline-flex}
.__yayi-pin-banner button{border:0;border-radius:999px;padding:3px 9px;background:rgba(255,255,255,.16);color:#fff;font:500 11px/1.2 inherit;cursor:pointer}
.__yayi-pin-banner button:hover{background:rgba(255,255,255,.26)}
.__yayi-pin-hbox{position:fixed;left:0;top:0;pointer-events:none;z-index:7;border:1.5px solid #4F46E5;background:rgba(79,70,229,.10);border-radius:5px;display:none;box-sizing:border-box}
.__yayi-pin-hbox.on{display:block}
.__yayi-pin-ghost{position:absolute;top:0;right:0;transform:translate(50%,-50%);width:20px;height:20px;border-radius:999px;background:#4F46E5;color:#fff;font:700 11px/1 -apple-system,BlinkMacSystemFont,sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(79,70,229,.45)}
.__yayi-cpin{position:fixed;left:0;top:0;pointer-events:auto;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:999px;border:2px solid #fff;background:#4F46E5;color:#fff;font:700 11px/1 -apple-system,BlinkMacSystemFont,sans-serif;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px 8px rgba(16,18,22,.28);will-change:transform;transition:box-shadow .12s,background .12s,color .12s,border-color .12s;user-select:none;padding:0}
.__yayi-cpin.draft{background:#fff;color:#4F46E5;border:2px dashed #4F46E5}
.__yayi-cpin:hover,.__yayi-cpin.active{box-shadow:0 0 0 4px rgba(79,70,229,.28),0 3px 10px rgba(16,18,22,.32);z-index:8}
.__yayi-cpin-pop{position:fixed;z-index:2147483085;width:276px;border-radius:11px;border:1px solid rgba(16,18,22,.12);background:rgba(255,255,255,.98);backdrop-filter:blur(12px);box-shadow:0 14px 36px rgba(16,18,22,.2);padding:10px 12px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;color:#1B2028;display:none}
.__yayi-cpin-pop.on{display:block}
.__yayi-cpin-pop textarea{width:100%;box-sizing:border-box;border:1px solid #E4E8EE;border-radius:7px;padding:7px 8px;font:400 12px/1.5 inherit;color:#1B2028;background:#F8FAFC;outline:none;resize:vertical;min-height:64px}
.__yayi-cpin-pop textarea:focus{border-color:#4F46E5;background:#fff}
.__yayi-cpin-drawer{position:fixed;right:12px;top:60px;bottom:14px;width:308px;max-width:calc(100vw - 24px);z-index:2147483070;border-radius:12px;border:1px solid rgba(16,18,22,.12);background:rgba(255,255,255,.97);backdrop-filter:blur(14px);box-shadow:0 14px 40px rgba(16,18,22,.16);display:none;flex-direction:column;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;color:#1B2028}
.__yayi-cpin-drawer.on{display:flex}
.__yayi-cpin-dhd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(16,18,22,.08);background:rgba(248,250,252,.85)}
.__yayi-cpin-dlist{flex:1;overflow-y:auto;padding:8px;display:flex;flex-direction:column;gap:6px}
.__yayi-cpin-dgrp{font-size:11px;font-weight:600;color:#64748B;padding:4px 4px 2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.__yayi-cpin-drow{display:flex;align-items:flex-start;gap:8px;padding:8px 9px;border-radius:8px;border:1px solid rgba(16,18,22,.08);background:#fff;cursor:pointer;transition:border-color .12s,background .12s}
.__yayi-cpin-drow:hover{border-color:#A5B4FC;background:#F8FAFF}
.__yayi-cpin-drow.on{border-color:#4F46E5;background:#EEF2FF}
.__yayi-cpin-dnum{flex:0 0 20px;width:20px;height:20px;border-radius:999px;background:#4F46E5;color:#fff;font:700 11px/1 inherit;display:inline-flex;align-items:center;justify-content:center;margin-top:1px}
.__yayi-cpin-dnum.draft{background:#fff;color:#4F46E5;border:1.5px dashed #4F46E5}
.__yayi-cpin-dft{padding:10px 12px;border-top:1px solid rgba(16,18,22,.08);background:rgba(248,250,252,.9);display:flex;flex-direction:column;gap:6px}
.__yayi-cpin-actbtn{width:100%;height:32px;border-radius:8px;border:1px solid rgba(16,18,22,.12);background:#fff;color:#1B2028;font:500 12px/1 inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:opacity .12s,background .12s}
.__yayi-cpin-actbtn:hover{background:#F1F5F9}
.__yayi-cpin-actbtn.pri{background:#4F46E5;border-color:#4F46E5;color:#fff}
.__yayi-cpin-actbtn.pri:hover{opacity:.92}
html[data-theme="dark"] .__yayi-ver-strip,html[data-mode="dark"] .__yayi-ver-strip{background:#23252C;border-color:rgba(255,255,255,.12);box-shadow:0 2px 8px rgba(0,0,0,.35)}
html[data-theme="dark"] .__yayi-ver-strip .__yayi-ver-btn,html[data-mode="dark"] .__yayi-ver-strip .__yayi-ver-btn{background:transparent;border-color:transparent;color:#F4F4F5}
html[data-theme="dark"] .__yayi-ver-strip .__yayi-ver-btn:hover,html[data-mode="dark"] .__yayi-ver-strip .__yayi-ver-btn:hover{background:rgba(255,255,255,.08);border-color:transparent}
html[data-theme="dark"] .__yayi-ver-strip .__yayi-ver-btn.filtering,html[data-mode="dark"] .__yayi-ver-strip .__yayi-ver-btn.filtering{background:rgba(99,102,241,.26);border-color:transparent;color:#C7D2FE}
html[data-theme="dark"] .__yayi-pin-tbtn,html[data-mode="dark"] .__yayi-pin-tbtn{background:transparent;border-color:transparent;color:#F4F4F5}
html[data-theme="dark"] .__yayi-pin-tbtn:hover,html[data-mode="dark"] .__yayi-pin-tbtn:hover{background:rgba(255,255,255,.08);color:#FFFFFF}
html[data-theme="dark"] .__yayi-pin-tbtn.on,html[data-mode="dark"] .__yayi-pin-tbtn.on{background:rgba(99,102,241,.28);border-color:transparent;color:#C7D2FE}
html[data-theme="dark"] .__yayi-pin-tbtn .__yayi-pin-tcnt,html[data-mode="dark"] .__yayi-pin-tbtn .__yayi-pin-tcnt{background:rgba(255,255,255,.14);color:#E4E4E7}
html[data-theme="dark"] .__yayi-pin-tbtn.on .__yayi-pin-tcnt,html[data-mode="dark"] .__yayi-pin-tbtn.on .__yayi-pin-tcnt{background:#6366F1;color:#FFFFFF}
html[data-theme="dark"] .__yayi-cpin.draft{background:#1E2028;color:#A5B4FC;border-color:#818CF8}
html[data-theme="dark"] .__yayi-cpin-pop,html[data-theme="dark"] .__yayi-cpin-drawer{background:rgba(28,30,38,.97);border-color:rgba(255,255,255,.12);color:#EAECEF;box-shadow:0 14px 40px rgba(0,0,0,.5)}
html[data-theme="dark"] .__yayi-cpin-pop textarea{background:#181A20;border-color:rgba(255,255,255,.14);color:#EAECEF}
html[data-theme="dark"] .__yayi-cpin-dhd,html[data-theme="dark"] .__yayi-cpin-dft{background:rgba(18,20,26,.9);border-color:rgba(255,255,255,.08)}
html[data-theme="dark"] .__yayi-cpin-drow{background:rgba(32,35,44,.9);border-color:rgba(255,255,255,.08);color:#EAECEF}
html[data-theme="dark"] .__yayi-cpin-drow:hover{border-color:#818CF8;background:rgba(99,102,241,.16)}
html[data-theme="dark"] .__yayi-cpin-drow.on{border-color:#818CF8;background:rgba(99,102,241,.24)}
html[data-theme="dark"] .__yayi-cpin-actbtn{background:#23262F;border-color:rgba(255,255,255,.14);color:#EAECEF}
html[data-theme="dark"] .__yayi-cpin-actbtn.pri{background:#6366F1;border-color:#6366F1;color:#fff}
.__yayi-ver-lock{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border:0;border-radius:5px;background:transparent;font-size:11.5px;opacity:.85;flex:0 0 18px;line-height:1;cursor:pointer;padding:0;transition:background .12s,transform .12s}
.__yayi-ver-lock:hover{opacity:1;background:rgba(99,102,241,.16);transform:scale(1.06)}
.__yayi-ver-lock-ph{display:inline-block;width:18px;height:18px;flex:0 0 18px}
.__yayi-ver-more-wrap{position:relative;display:inline-flex;align-items:center}
.__yayi-ver-more-menu{position:absolute;right:0;top:calc(100% + 4px);z-index:20;min-width:104px;padding:4px;border-radius:8px;border:1px solid rgba(16,18,22,.12);background:#fff;box-shadow:0 8px 24px rgba(16,18,22,.16);display:flex;flex-direction:column;gap:2px}
.__yayi-ver-more-item{display:flex;align-items:center;gap:6px;width:100%;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:#1B2028;font:500 12px/1 inherit;cursor:pointer;text-align:left;white-space:nowrap}
.__yayi-ver-more-item:hover{background:rgba(16,18,22,.06)}
.__yayi-ver-more-item.del{color:#E11D48}
.__yayi-ver-more-item.del:hover{background:#FFF1F2}
.__yayi-ver-more-item:disabled{opacity:.35;cursor:not-allowed;background:transparent}
html[data-theme="dark"] .__yayi-ver-more-menu,html[data-mode="dark"] .__yayi-ver-more-menu{background:#23262F;border-color:rgba(255,255,255,.14);box-shadow:0 10px 28px rgba(0,0,0,.45)}
html[data-theme="dark"] .__yayi-ver-more-item,html[data-mode="dark"] .__yayi-ver-more-item{color:#EAECEF}
html[data-theme="dark"] .__yayi-ver-more-item:hover,html[data-mode="dark"] .__yayi-ver-more-item:hover{background:rgba(255,255,255,.08)}
html[data-theme="dark"] .__yayi-ver-more-item.del,html[data-mode="dark"] .__yayi-ver-more-item.del{color:#FB7185}
html[data-theme="dark"] .__yayi-ver-more-item.del:hover,html[data-mode="dark"] .__yayi-ver-more-item.del:hover{background:rgba(244,63,94,.16)}
.__yayi-snap-bar{display:flex;align-items:center;gap:6px}
.__yayi-snap-bar button{flex:1;height:30px;padding:0 9px;border-radius:8px;border:1px solid #DDE1E8;background:#fff;color:#1B2028;font:500 12px/1 inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}
.__yayi-snap-bar button:hover{border-color:#6366F1;color:#4F46E5}
.__yayi-snap-bar button.pri{background:#4F46E5;border-color:#4F46E5;color:#fff}
.__yayi-snap-bar button.pri:hover{background:#4338CA;color:#fff}
.__yayi-snap-bar button.sub{flex:0 0 auto}
.__yayi-snap-bar button:disabled{opacity:.55;cursor:wait}
html[data-theme="dark"] .__yayi-snap-bar button{background:#23262F;border-color:rgba(255,255,255,.16);color:#EAECEF}
html[data-theme="dark"] .__yayi-snap-bar button:hover{border-color:#818CF8;color:#fff}
html[data-theme="dark"] .__yayi-snap-bar button.pri{background:#6366F1;border-color:#6366F1;color:#fff}
.__yayi-snap-modal{position:fixed;inset:0;z-index:2147483500;display:none;flex-direction:column;background:#F4F6FA;color:#1B2028;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif}
.__yayi-snap-modal.on{display:flex}
.__yayi-snap-hd{height:48px;flex:0 0 48px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 14px;background:#fff;border-bottom:1px solid rgba(16,18,22,.1);box-shadow:0 1px 4px rgba(16,18,22,.05)}
.__yayi-snap-hd-l,.__yayi-snap-hd-r{display:flex;align-items:center;gap:8px;min-width:0}
.__yayi-snap-tag{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:#EEF2FF;color:#4338CA;font-size:11.5px;font-weight:600;white-space:nowrap}
.__yayi-snap-sel{height:30px;max-width:300px;border:1px solid #DDE1E8;border-radius:7px;background:#fff;color:inherit;padding:0 8px;font:500 12px/1 inherit;outline:none}
.__yayi-snap-btn{height:30px;padding:0 10px;border:1px solid #DDE1E8;border-radius:7px;background:#fff;color:inherit;font:500 12px/1 inherit;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.__yayi-snap-btn:hover{border-color:#6366F1;color:#4F46E5}
.__yayi-snap-btn.on{background:#EEF2FF;border-color:#818CF8;color:#4F46E5}
.__yayi-snap-btn.cls{background:#111216;border-color:#111216;color:#fff}
.__yayi-snap-btn.cls:hover{opacity:.9;color:#fff}
.__yayi-snap-stage{position:relative;flex:1;min-height:0;overflow:hidden;background:#F4F6FA}
.__yayi-snap-stage iframe{width:100%;height:100%;border:0;background:#fff;display:block}
.__yayi-snap-pins{position:absolute;inset:0;pointer-events:none;z-index:10;overflow:hidden}
.__yayi-snap-pop{position:absolute;z-index:20;width:264px;border-radius:10px;border:1px solid rgba(16,18,22,.12);background:rgba(255,255,255,.98);box-shadow:0 12px 32px rgba(16,18,22,.2);padding:10px 12px;display:none}
.__yayi-snap-pop.on{display:block}
html[data-theme="dark"] .__yayi-snap-modal,html[data-mode="dark"] .__yayi-snap-modal{background:#121318;color:#EAECEF}
html[data-theme="dark"] .__yayi-snap-hd,html[data-mode="dark"] .__yayi-snap-hd{background:#1C1E26;border-color:rgba(255,255,255,.1)}
html[data-theme="dark"] .__yayi-snap-tag,html[data-mode="dark"] .__yayi-snap-tag{background:rgba(99,102,241,.26);color:#C7D2FE}
html[data-theme="dark"] .__yayi-snap-sel,html[data-theme="dark"] .__yayi-snap-btn,html[data-mode="dark"] .__yayi-snap-sel,html[data-mode="dark"] .__yayi-snap-btn{background:#23262F;border-color:rgba(255,255,255,.16);color:#EAECEF}
html[data-theme="dark"] .__yayi-snap-btn.on,html[data-mode="dark"] .__yayi-snap-btn.on{background:rgba(99,102,241,.28);border-color:#818CF8;color:#E0E7FF}
html[data-theme="dark"] .__yayi-snap-btn.cls,html[data-mode="dark"] .__yayi-snap-btn.cls{background:#F4F4F5;border-color:#F4F4F5;color:#111216}
html[data-theme="dark"] .__yayi-snap-pop,html[data-mode="dark"] .__yayi-snap-pop{background:rgba(24,26,32,.97);border-color:rgba(255,255,255,.14);color:#EAECEF}
.__yayi-ver-pin{position:fixed;left:0;top:0;pointer-events:auto;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border-radius:5px;border:1px solid transparent;background:transparent;color:#8C939E;cursor:pointer;will-change:transform;transition:background .12s,color .12s,border-color .12s,opacity .12s;opacity:.75}
.__yayi-ver-pin:hover{opacity:1;border-color:#C7D2FE;color:#4F46E5;background:#EEF2FF}
.__yayi-ver-pin.on{opacity:1;background:#EEF2FF;border-color:#818CF8;color:#4F46E5}
.__yayi-ver-pin.on:hover{background:#E0E7FF;border-color:#6366F1;color:#4338CA}
.__yayi-ver-pin svg{width:12px;height:12px;display:block}
html[data-theme="dark"] .__yayi-ver-pin,html[data-mode="dark"] .__yayi-ver-pin{color:#D4D4D8}
html[data-theme="dark"] .__yayi-ver-pin:hover,html[data-mode="dark"] .__yayi-ver-pin:hover{background:rgba(99,102,241,.28);border-color:#818CF8;color:#E0E7FF}
html[data-theme="dark"] .__yayi-ver-pin.on,html[data-mode="dark"] .__yayi-ver-pin.on{background:rgba(99,102,241,.34);border-color:#818CF8;color:#E0E7FF}
.__yayi-play-filter{height:22px;padding:0 7px;margin-left:2px;border-radius:5px;border:1px solid rgba(16,18,22,.12);background:transparent;color:inherit;font:500 11px/1 inherit;cursor:pointer;white-space:nowrap;flex:0 0 auto}
.__yayi-play-filter:hover{background:rgba(16,18,22,.06)}
.__yayi-play-filter.on{background:#EEF2FF;border-color:#818CF8;color:#4F46E5}
.__yayi-exp-item{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;border:0;border-radius:7px;background:transparent;color:inherit;padding:7px 10px;cursor:pointer;text-align:left;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif}
.__yayi-exp-item:hover{background:rgba(79,110,247,.10)}
.__yayi-exp-item b{font-size:12.5px;font-weight:600;color:#4F46E5;display:flex;align-items:center;gap:6px}
.__yayi-exp-item small{font-size:11px;opacity:.68}
html[data-theme="dark"] .__yayi-ver-btn,html[data-mode="dark"] .__yayi-ver-btn{background:#23252C;color:#F4F4F5;border-color:rgba(255,255,255,.16)}
html[data-theme="dark"] .__yayi-ver-btn:hover,html[data-mode="dark"] .__yayi-ver-btn:hover{background:#2E313B;border-color:rgba(255,255,255,.26);color:#FFFFFF}
html[data-theme="dark"] .__yayi-ver-btn.filtering,html[data-mode="dark"] .__yayi-ver-btn.filtering{background:rgba(99,102,241,.28);border-color:#818CF8;color:#E0E7FF}
html[data-theme="dark"] .__yayi-ver-cnt,html[data-mode="dark"] .__yayi-ver-cnt{background:rgba(255,255,255,.14);color:#E4E4E7}
html[data-theme="dark"] .__yayi-ver-btn.filtering .__yayi-ver-cnt,html[data-mode="dark"] .__yayi-ver-btn.filtering .__yayi-ver-cnt{background:#6366F1;color:#FFFFFF}
html[data-theme="dark"] .__yayi-ver-pop{background:rgba(28,30,36,.97);border-color:rgba(255,255,255,.12);color:#EAECEF;box-shadow:0 14px 40px rgba(0,0,0,.5)}
html[data-theme="dark"] .__yayi-ver-hd,html[data-theme="dark"] .__yayi-ver-ft{background:rgba(22,24,30,.9);border-color:rgba(255,255,255,.08)}
html[data-theme="dark"] .__yayi-ver-title{color:#A1A1AA}
html[data-theme="dark"] .__yayi-ver-vrow{color:#E4E4E7}
html[data-theme="dark"] .__yayi-ver-vrow:hover{background:rgba(255,255,255,.06)}
html[data-theme="dark"] .__yayi-ver-vrow.on{background:rgba(99,102,241,.24);color:#C7D2FE}
html[data-theme="dark"] .__yayi-ver-vcnt{background:rgba(255,255,255,.1);color:#A1A1AA}
html[data-theme="dark"] .__yayi-ver-vrow.on .__yayi-ver-vcnt{background:rgba(99,102,241,.35);color:#E0E7FF}
html[data-theme="dark"] .__yayi-ver-ibtn{color:#A1A1AA}
html[data-theme="dark"] .__yayi-ver-ibtn:hover{background:rgba(255,255,255,.12);color:#FFFFFF}
html[data-theme="dark"] .__yayi-pg-ver-badge{background:rgba(99,102,241,.25);color:#C7D2FE;border-color:rgba(129,140,248,.45)}
html[data-theme="dark"] .__yayi-pg-ver-badge.strong{background:#6366F1;color:#FFFFFF;border-color:#6366F1}
html[data-theme="dark"] .__yayi-ver-sel,html[data-theme="dark"] .__yayi-ver-sbtn,html[data-theme="dark"] .__yayi-ver-inp,html[data-theme="dark"] .__yayi-ver-switch,html[data-theme="dark"] .__yayi-ver-chip{background:#23262F;border-color:rgba(255,255,255,.16);color:#EAECEF}
html[data-theme="dark"] .__yayi-ver-sbtn:hover{background:#2E323E;border-color:#818CF8;color:#FFFFFF}
html[data-theme="dark"] .__yayi-ver-sbtn.pri{background:#6366F1;border-color:#6366F1;color:#FFFFFF}
html[data-theme="dark"] .__yayi-ver-sbtn.pri:hover{background:#4F46E5;border-color:#4F46E5;color:#FFFFFF}
html[data-theme="dark"] .__yayi-ver-item{color:#D8DDE6}
html[data-theme="dark"] .__yayi-ver-item:hover{background:rgba(255,255,255,.06)}
html[data-theme="dark"] .__yayi-play-filter{border-color:rgba(255,255,255,.16)}
html[data-theme="dark"] .__yayi-play-filter.on{background:rgba(99,102,241,.25);border-color:#818CF8;color:#C7D2FE}
html[data-theme="dark"] .__yayi-exp-item b{color:#A5B4FC}
.__yayi-native-sort{display:inline-flex;align-items:center;gap:2px;margin-left:auto;padding-left:6px;opacity:0;transition:opacity .12s;flex:0 0 auto}
[data-dc-pages-list] button:hover .__yayi-native-sort,[data-dc-pages-list] button[aria-pressed="true"] .__yayi-native-sort,[data-dc-pages-list] button[aria-current="true"] .__yayi-native-sort,.__yayi-native-sort:focus-within{opacity:1}
.__yayi-sort-btn{width:22px;height:22px;border:0;border-radius:5px;background:transparent;color:#71717A;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-size:12px;line-height:1;padding:0;transition:background .12s,color .12s}
.__yayi-sort-btn:hover{background:rgba(16,18,22,.08);color:#18181B}
.__yayi-sort-btn[aria-disabled="true"],.__yayi-sort-btn:disabled{opacity:.25!important;cursor:default;background:transparent!important}
/* 页面管理下拉与版本管理下拉保持完全一致的视觉与选中态（去掉选中前打勾） */
[data-dc-pages-list]{padding:6px!important;border-radius:12px!important}
[data-dc-pages-list] button{border-radius:8px!important;min-height:32px!important;font-size:12.5px!important;transition:background .12s,color .12s!important}
[data-dc-pages-list] button:hover{background:rgba(16,18,22,.045)!important}
[data-dc-pages-list] button[aria-pressed="true"],[data-dc-pages-list] button[aria-current="true"],[data-dc-pages-list] [data-active="true"]{background:#EEF2FF!important;color:#4338CA!important;font-weight:600!important}
[data-dc-pages-list] span[style*="cds-fill-accent"]{display:none!important}
html[data-theme="dark"] .__yayi-sort-btn,html[data-mode="dark"] .__yayi-sort-btn{color:#A1A1AA}
html[data-theme="dark"] .__yayi-sort-btn:hover,html[data-mode="dark"] .__yayi-sort-btn:hover{background:rgba(255,255,255,.12);color:#FFFFFF}
html[data-theme="dark"] [data-dc-pages-list] button:hover,html[data-mode="dark"] [data-dc-pages-list] button:hover{background:rgba(255,255,255,.06)!important}
html[data-theme="dark"] [data-dc-pages-list] button[aria-pressed="true"],html[data-theme="dark"] [data-dc-pages-list] button[aria-current="true"],html[data-theme="dark"] [data-dc-pages-list] [data-active="true"],html[data-mode="dark"] [data-dc-pages-list] button[aria-pressed="true"],html[data-mode="dark"] [data-dc-pages-list] button[aria-current="true"],html[data-mode="dark"] [data-dc-pages-list] [data-active="true"]{background:rgba(99,102,241,.24)!important;color:#C7D2FE!important}
.__yayi-play-nav{display:none;align-items:center;gap:2px;height:26px;padding:0 4px;margin:0 4px;border-radius:7px;border:1px solid rgba(16,18,22,.12);background:rgba(255,255,255,.72);font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;color:#1B2028;flex:0 1 auto;min-width:0;max-width:min(680px,68vw);overflow:hidden}
.__yayi-play-nav.floating{position:fixed;left:12px;top:12px;z-index:2147483100;margin:0;backdrop-filter:blur(10px);box-shadow:0 4px 18px rgba(16,18,22,.12)}
.__yayi-play-nav.on{display:inline-flex}
.__yayi-play-btn{height:22px;border:0;border-radius:5px;background:transparent;color:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:4px;padding:0 6px;font:500 12px/1 inherit;white-space:nowrap;min-width:0;flex:0 1 auto;overflow:hidden}
.__yayi-play-btn:hover{background:rgba(16,18,22,.06)}
.__yayi-play-btn.icon{width:20px;flex:0 0 20px;padding:0;justify-content:center;font-size:14px}
.__yayi-play-btn.icon:disabled{opacity:.3;cursor:default;background:transparent}
.__yayi-play-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:160px}
#__yayi_play_board{max-width:280px}
.__yayi-play-sep{opacity:.3;font-size:11px;padding:0 1px;flex:0 0 auto;user-select:none}
.__yayi-play-sub{opacity:.55;font-weight:400}
.__yayi-play-pop{position:fixed;left:12px;top:44px;z-index:2147483101;width:min(360px,86vw);max-height:min(520px,74vh);overflow-y:auto;padding:8px;border-radius:11px;border:1px solid rgba(16,18,22,.12);background:rgba(255,255,255,.97);backdrop-filter:blur(12px);box-shadow:0 14px 40px rgba(16,18,22,.18);display:none;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif;color:#1B2028}
.__yayi-play-pop.on{display:block}
.__yayi-play-grp{margin-bottom:6px}
.__yayi-play-grp:last-child{margin-bottom:0}
.__yayi-play-phead{display:flex;align-items:center;justify-content:space-between;width:100%;border:0;border-radius:7px;background:transparent;color:#5C636D;font:600 11.5px/1.2 inherit;padding:6px 8px;cursor:pointer;text-align:left}
.__yayi-play-phead:hover{background:rgba(16,18,22,.05);color:#1B2028}
.__yayi-play-phead.on{color:#4F46E5}
.__yayi-play-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;border:0;border-radius:7px;background:transparent;color:#2A3038;font:400 12.5px/1.3 inherit;padding:6px 10px 6px 18px;cursor:pointer;text-align:left}
.__yayi-play-item:hover{background:rgba(16,18,22,.05)}
.__yayi-play-item.on{background:#EEF2FF;color:#4338CA;font-weight:500}
.__yayi-play-item span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html[data-theme="dark"] .__yayi-play-nav{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.14);color:#EAECEF}
html[data-theme="dark"] .__yayi-play-nav.floating,html[data-theme="dark"] .__yayi-play-pop{background:rgba(28,30,36,.96);border-color:rgba(255,255,255,.12);color:#EAECEF;box-shadow:0 12px 34px rgba(0,0,0,.45)}
html[data-theme="dark"] .__yayi-play-btn:hover,html[data-theme="dark"] .__yayi-play-phead:hover,html[data-theme="dark"] .__yayi-play-item:hover{background:rgba(255,255,255,.08)}
html[data-theme="dark"] .__yayi-play-phead{color:#9AA3B2}
html[data-theme="dark"] .__yayi-play-phead:hover{color:#fff}
html[data-theme="dark"] .__yayi-play-phead.on{color:#93B8FF}
html[data-theme="dark"] .__yayi-play-item{color:#D8DDE6}
html[data-theme="dark"] .__yayi-play-item.on{background:rgba(79,110,247,.24);color:#B8CEFF}
`;

  // --------------------------------------------------------------- 界面
  let mask, gridEl, detailEl, dstageEl, dtaEl, sourcesCache = null;
  let dragItem = null;

  // 把屏幕坐标换算成画布坐标。画布的 board 都放在一个带 transform 的容器里，
  // transform 是 matrix(scale,0,0,scale,tx,ty)，即 screen = canvas*scale + t。
  function screenToCanvas(sx, sy) {
    let el = document.querySelector('[data-testid^="mega-artboard-frame-"]');
    let scale = 1, tx = 0, ty = 0;
    while (el) {
      const t = getComputedStyle(el).transform;
      if (t && t !== 'none') {
        const m = t.match(/matrix\(([^)]+)\)/);
        if (m) {
          const p = m[1].split(',').map((x) => parseFloat(x));
          if (p.length === 6 && p[0] !== 0) {
            scale = p[0];
            tx = p[4];
            ty = p[5];
            break;
          }
        }
      }
      el = el.parentElement;
    }
    return { x: (sx - tx) / scale, y: (sy - ty) / scale, scale };
  }

  // 拖到画布任意位置松手 → 落到鼠标所在位置
  document.addEventListener(
    'dragover',
    (e) => {
      if (!dragItem) return;
      e.preventDefault();
      try {
        e.dataTransfer.dropEffect = 'copy';
      } catch (err) {}
    },
    true
  );
  document.addEventListener(
    'drop',
    async (e) => {
      if (!dragItem) return;
      e.preventDefault();
      e.stopPropagation();
      const it = dragItem;
      dragItem = null;
      if (mask && mask.contains(e.target)) return;
      close();
      try {
        await navigator.clipboard.writeText(buildSnippet(it, it.defaults || {}));
      } catch (e0) {}
      // 换算鼠标位置为画布坐标，组件以鼠标为中心落位
      const pt = screenToCanvas(e.clientX, e.clientY);
      addToCanvas(it, pt);
    },
    true
  );

  function fitScale(cw, ch, W, H) {
    // 按宽度适配，缩放限制在 0.4~1；比容器高的组件只显示顶部一截
    return Math.min(1, Math.max(0.5, W / cw));
  }

  // ------------------------------------------------------- 写入画布
  function b64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  // 写盘：直接依赖服务端 publish 接口的 200 响应判定成功。
  // 服务端已改为「直接覆盖写」而非 tmp+rename，覆盖 canvas.json 也稳定成功，
  // 不再需要回读校验（回读会因内容格式差异导致长时间无效重试）。
  // opts.quiet：带上编辑器自己的 client id（见 index.html 的捕获脚本），
  // 服务端就不把这次写入广播回编辑器 —— 页面排序/重命名这类纯结构修改
  // 不再触发编辑器「等空闲 + 整页刷新」。
  async function pubOne(p, text, opts) {
    const makeEntry = (ifMatch) =>
      text === null
        ? (ifMatch !== undefined ? { delete: true, ifMatch } : { delete: true })
        : {
            base64: b64(text),
            contentType: p.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8',
            ...(ifMatch !== undefined ? { ifMatch } : {})
          };
    const headers = { 'content-type': 'application/json' };
    if (opts && opts.quiet && window.__deckClientId) headers['X-Deck-Client'] = window.__deckClientId;
    const send = (ifMatch, merged) => fetch(BASE + '__deck/publish', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({
        files: { [p]: makeEntry(ifMatch) },
        ...(merged ? { merged } : {})
      })
    });
    let r = await send(undefined, undefined);
    if (r.status === 409) {
      let actualSha = undefined;
      try {
        const j = await r.json();
        const hit = Array.isArray(j?.paths) ? j.paths.find((x) => x && x.path === p) : null;
        if (hit && 'actual' in hit) actualSha = hit.actual;
      } catch (_) {}
      if (actualSha !== undefined) {
        const merged = typeof actualSha === 'string' ? [{ path: p, sha: actualSha }] : undefined;
        r = await send(actualSha, merged);
      }
    }
    if (!r.ok) {
      let detail = '';
      try {
        const j = await r.json();
        detail = j && (j.message || j.code) ? String(j.message || j.code) : '';
      } catch (_) {}
      const err = new Error('写盘失败 ' + p + ' → ' + r.status + (detail ? ' (' + detail + ')' : ''));
      err.status = r.status;
      throw err;
    }
  }

  async function pubVerify(p, text, opts) {
    let lastErr = null;
    for (let i = 0; i < 3; i++) {
      try {
        await pubOne(p, text, opts);
        return true;
      } catch (e) {
        lastErr = e;
        if (e && (e.status === 400 || e.status === 401 || e.status === 403 || e.status === 404)) break;
        await new Promise((r) => setTimeout(r, 300 + i * 200));
      }
    }
    const err = new Error('写盘失败: ' + p + (lastErr ? ' (' + lastErr.message + ')' : ''));
    if (lastErr && lastErr.status) err.status = lastErr.status;
    throw err;
  }

  async function publishFiles(files, opts) {
    for (const [p, text] of Object.entries(files)) {
      await pubVerify(p, text, opts);
    }
    return true;
  }

  // ------------------------------------------------------------ 迁移导入
  // 把一段已有的页面源码变成画板：样式表抓回来内联、图片转 data URI、脚本全部丢掉，
  // 剩下纯 HTML 交给编辑器当普通画板用（文字可以直接点着改）。
  const MIG_BUDGET = 10 * 1024 * 1024;
  const MIG_IMG_CAP = 420 * 1024;
  const MIG_CSS_IMG_CAP = 200 * 1024;
  const MIG_BLANK =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const mig = { doc: null, base: '', name: '', spent: 0, imgs: 0, skipped: 0, busy: false };

  function migLog(msg) {
    const box = document.getElementById('__kit_mig_log');
    if (!box) return;
    const d = document.createElement('div');
    d.textContent = msg;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }

  function migClearLog() {
    const box = document.getElementById('__kit_mig_log');
    if (box) box.innerHTML = '';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])
    );
  }

  function absUrl(base, u) {
    try {
      return new URL(u, base).href;
    } catch (e) {
      return u;
    }
  }

  function isHttp(u) {
    return /^https?:/i.test(u);
  }

  function proxyFetch(url) {
    return fetch(BASE + '__deck/grab?url=' + encodeURIComponent(url), { cache: 'force-cache' });
  }

  async function inlineImage(abs, cap) {
    if (mig.spent > MIG_BUDGET) return null;
    try {
      const r = await proxyFetch(abs);
      if (!r.ok) return null;
      const blob = await r.blob();
      if (!blob || !blob.size || blob.size > cap) return null;
      const dataUrl = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.onerror = rej;
        fr.readAsDataURL(blob);
      });
      if (mig.spent + dataUrl.length > MIG_BUDGET) return null;
      mig.spent += dataUrl.length;
      mig.imgs++;
      return dataUrl;
    } catch (e) {
      return null;
    }
  }

  // 样式表里的图片也内联：编辑器容器的 img-src 只放行 self 和 data:，
  // 留着外链等于不显示。
  async function rewriteCss(css, base) {
    let out = String(css || '');
    out = out.replace(/@import[^;]+;/gi, '');
    out = out.replace(/@font-face\s*\{[^{}]*\}/gi, '');
    const seen = new Set();
    const hits = Array.from(out.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi));
    for (const m of hits) {
      const raw = (m[2] || '').trim();
      if (!raw || seen.has(raw)) continue;
      seen.add(raw);
      if (/^(data:|blob:|about:|#)/i.test(raw)) continue;
      if (/\.(woff2?|ttf|otf|eot)(\?|#|$)/i.test(raw)) continue;
      const abs = absUrl(base, raw);
      if (!isHttp(abs)) continue;
      const dataUrl = await inlineImage(abs, MIG_CSS_IMG_CAP);
      if (dataUrl) out = out.split(m[0]).join('url("' + dataUrl + '")');
    }
    return out;
  }

  async function collectCss(doc, base) {
    const sheets = [];
    const links = Array.from(doc.querySelectorAll('link[rel~="stylesheet" i]'));
    for (const link of links) {
      const href = link.getAttribute('href');
      const abs = href ? absUrl(base, href) : '';
      link.remove();
      if (!isHttp(abs)) continue;
      try {
        const r = await proxyFetch(abs);
        if (r.ok) sheets.push(await rewriteCss(await r.text(), abs));
      } catch (e) {}
    }
    for (const st of Array.from(doc.querySelectorAll('style'))) {
      sheets.push(await rewriteCss(st.textContent || '', base));
      st.remove();
    }
    return sheets.filter((s) => s && s.trim()).join('\n');
  }

  async function convertDoc(doc, base, width, title) {
    mig.spent = 0;
    mig.imgs = 0;
    mig.skipped = 0;

    migLog('收集样式表…');
    const css = await collectCss(doc, base);

    doc
      .querySelectorAll('script,noscript,iframe,object,embed,template,base,link,meta')
      .forEach((n) => n.remove());

    let stripped = 0;
    for (const el of Array.from(doc.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        if (/^on/i.test(attr.name)) {
          el.removeAttribute(attr.name);
          stripped++;
        }
      }
      const tag = el.tagName;
      if (tag === 'A') {
        const href = el.getAttribute('href') || '';
        if (href && !/^(#|javascript:|mailto:|tel:)/i.test(href)) {
          el.setAttribute('href', absUrl(base, href));
        } else if (/^javascript:/i.test(href)) {
          el.removeAttribute('href');
        }
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') {
        el.removeAttribute('disabled');
      }
    }

    const imgs = Array.from(doc.querySelectorAll('img'));
    if (imgs.length) migLog('内联图片 0/' + imgs.length + '…');
    let done = 0;
    for (const img of imgs) {
      const src =
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        img.getAttribute('data-lazy-src') ||
        '';
      img.removeAttribute('srcset');
      img.removeAttribute('data-src');
      img.removeAttribute('loading');
      done++;
      if (done % 8 === 0) migLog('内联图片 ' + done + '/' + imgs.length + '…');
      if (!src || /^data:/i.test(src)) continue;
      const abs = absUrl(base, src);
      const dataUrl = isHttp(abs) ? await inlineImage(abs, MIG_IMG_CAP) : null;
      if (dataUrl) img.setAttribute('src', dataUrl);
      else {
        img.setAttribute('src', MIG_BLANK);
        img.setAttribute('alt', img.getAttribute('alt') || '图片未能内联');
        mig.skipped++;
      }
    }

    const body = doc.body || doc.documentElement;
    const bodyStyle = (body.getAttribute('style') || '').trim();
    const inner = body.innerHTML;
    const size = width;
    const head =
      '<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n' +
      '<title>' + esc(title) + '</title>\n<script src="./support.js"></script>\n</head>\n<body>\n<x-dc>\n<helmet>\n<style>\n' +
      'html,body{margin:0;padding:0}\n' +
      (bodyStyle ? 'body{' + bodyStyle + '}\n' : '') +
      css +
      '\n</style>\n</helmet>\n';
    const tail = '\n</x-dc>\n</body>\n</html>\n';
    // {{ }} 会被 dc 运行时当插值，转义掉第一个花括号（零宽空格不可见）
    const markup = (head + inner + tail).replace(/\{\{/g, '{\u200b{');

    return { markup, css, stripped, size };
  }

  async function loadMigPages() {
    const sel = document.getElementById('__kit_mig_page');
    if (!sel) return;
    let canvas = null;
    try {
      cache.delete('project/canvas.json');
      canvas = JSON.parse((await getText('project/canvas.json')) || 'null');
    } catch (e) {
      canvas = null;
    }
    const pages = (canvas && canvas.pages) || [];
    sel.innerHTML = '';
    for (const p of pages) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.name || p.id;
      sel.appendChild(o);
    }
    const o = document.createElement('option');
    o.value = '__new';
    o.textContent = '＋ 新建页「迁移导入」';
    sel.appendChild(o);
    sel.value = '__new';
  }

  // 服务端只放行 /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/ 的文件名，中文名会被拒。
  // 文件名用英文序号，中文标题写进 canvas.json 的 title。
  function uniqueBoardName(canvas) {
    let i = 1;
    let name = 'Migrated-' + i + '.dc.html';
    while (canvas.boards[name]) {
      i++;
      name = 'Migrated-' + i + '.dc.html';
    }
    return name;
  }

  async function writeBoard(markup, title, width, pageId) {
    cache.delete('project/canvas.json');
    const raw = await getText('project/canvas.json');
    let canvas;
    try {
      canvas = JSON.parse(raw || 'null');
    } catch (e) {
      throw new Error('canvas.json 解析失败');
    }
    if (!canvas) throw new Error('读不到 project/canvas.json');
    canvas.boards = canvas.boards || {};
    canvas.pages = canvas.pages || [];

    let page = pageId;
    if (page === '__new' || !page) {
      page = 'migrated';
      if (!canvas.pages.some((p) => p.id === page)) {
        canvas.pages.push({ id: page, name: '03 迁移导入' });
      }
    }

    const name = uniqueBoardName(canvas);
    let x = 0;
    let y = 0;
    let any = false;
    for (const key of Object.keys(canvas.boards)) {
      const b = canvas.boards[key];
      if (!b || b.page !== page) continue;
      x = Math.max(x, (b.x || 0) + (b.w || 0) + 120);
      y = any ? Math.min(y, b.y || 0) : b.y || 0;
      any = true;
    }
    if (!any) {
      x = 0;
      y = 0;
    }

    canvas.boards[name] = {
      expand: 'fill',
      h: 900,
      is_interactive: false,
      page,
      title: title || name.replace(/\.dc\.html$/i, ''),
      w: width,
      x,
      y
    };

    await pubVerify('project/' + name, markup);
    await pubVerify('project/canvas.json', JSON.stringify(canvas, null, 2) + '\n');
    cache.delete('project/canvas.json');
    const pageObj = canvas.pages.find((p) => p.id === page);
    return { file: name, pageName: (pageObj && pageObj.name) || '' };
  }

  async function doImport() {
    if (mig.busy) return;
    const ta = document.getElementById('__kit_mig_src');
    const urlEl = document.getElementById('__kit_mig_url');
    const widthEl = document.getElementById('__kit_mig_width');
    const nameEl = document.getElementById('__kit_mig_name');
    const pageEl = document.getElementById('__kit_mig_page');
    const btn = document.getElementById('__kit_mig_go');
    if (!ta) return;

    let html = (ta.value || '').trim();
    const url = ((urlEl && urlEl.value) || '').trim();
    if (!html && url) {
      migClearLog();
      migLog('从地址抓取…');
      try {
        const r = await fetch(BASE + '__deck/grab', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url })
        });
        const d = await r.json().catch(() => null);
        if (!d || !d.ok) throw new Error((d && d.message) || '抓取失败 ' + r.status);
        html = d.html;
        mig.base = d.url || url;
        migLog('拿到 ' + Math.round(html.length / 1024) + ' KB');
      } catch (e) {
        migLog('抓取失败：' + (e.message || e));
        return;
      }
    } else if (html && url) {
      mig.base = url;
    } else if (!mig.base) {
      mig.base = location.href;
    }
    if (!html) {
      migLog('先把页面源码粘进来，或填一个地址');
      return;
    }

    mig.busy = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '正在导入…';
    }
    try {
      migClearLog();
      migLog('解析源码…');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const baseEl = doc.querySelector('base[href]');
      if (baseEl) mig.base = absUrl(mig.base, baseEl.getAttribute('href'));
      const docTitle =
        ((nameEl && nameEl.value) || '').trim() ||
        (doc.title || '').trim() ||
        (doc.querySelector('h1') && doc.querySelector('h1').textContent.trim().slice(0, 30)) ||
        '导入页面';
      const width = Math.max(320, Math.min(2560, Number((widthEl && widthEl.value) || 1440) || 1440));

      const built = await convertDoc(doc, mig.base, width, docTitle);
      migLog('写入画板…');
      const res = await writeBoard(built.markup, docTitle, width, pageEl ? pageEl.value : '__new');
      migLog('完成：' + res.file);
      migLog(
        '内联图片 ' + mig.imgs + ' 张' + (mig.skipped ? '，未能内联 ' + mig.skipped + ' 张' : '') +
          '，去掉事件属性 ' + built.stripped + ' 个'
      );
      toast('已导入：' + res.file);
      try {
        if (res.pageName) localStorage.setItem('dc-kit-pending-page', res.pageName);
      } catch (e) {}
      setTimeout(() => location.reload(), 1100);
    } catch (e) {
      migLog('失败：' + (e && e.message ? e.message : e));
    } finally {
      mig.busy = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '导入画板';
      }
    }
  }

  async function openMigrate() {
    await loadMigPages();
  }

  // 生成组件引用片段（用于剪贴板兜底）
  function buildSnippet(item, defaults) {
    const attrs = Object.keys(defaults || {})
      .filter((k) => typeof defaults[k] !== 'object')
      .map((k) => `${k}="${String(defaults[k]).replace(/"/g, '&quot;')}"`)
      .join(' ');
    return `<dc-import name="${item.key}"${attrs ? ' ' + attrs : ''}></dc-import>`;
  }

  function wrapperDoc(item) {
    const attrs = Object.keys(item.defaults || {})
      .filter((k) => typeof item.defaults[k] !== 'object')
      .map((k) => `${k}="${String(item.defaults[k]).replace(/"/g, '&quot;')}"`)
      .join(' ');
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${item.key} 实例</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<dc-import name="${item.key}" hint-size="${item.w}px,${item.h}px"${attrs ? ' ' + attrs : ''}></dc-import>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${item.w},"height":${item.h}}}'>
class Component extends DCLogic {
  renderVals() {
    return {};
  }
}
</script>
</body>
</html>`;
  }

  // 「样式速取」：用迷你运行时把组件按默认值渲染成最终 HTML，
  // 落地时就是一份独立副本（不再引用组件定义），文字、枚举值等都可以直接改。
  function renderExpandedHtml(item) {
    if (!sourcesCache || !sourcesCache[item.key]) return '';
    const holder = document.createElement('div');
    holder.id = '__k';
    holder.style.cssText =
      'position:fixed;left:-99999px;top:0;width:' + item.w + 'px;visibility:hidden;pointer-events:none';
    document.body.appendChild(holder);
    let html = '';
    try {
      KIT_RUNTIME(sourcesCache, item.key, {});
      html = holder.innerHTML || '';
    } catch (e) {
      html = '';
    }
    holder.remove();
    // 去掉运行时的事件绑定标记，保持落地内容干净
    return html.replace(/\sdata-kb\d+="1"/g, '');
  }

  function expandedBoardDoc(item) {
    const src = sourcesCache && sourcesCache[item.key];
    const html = renderExpandedHtml(item);
    if (!html || !html.trim()) return null; // 渲染不出内容 → 调用方回退 dc-import 引用
    const style = (src && src.style) || '';
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${item.label || item.key} 副本</title>
<script src="./support.js"><\/script>
</head>
<body>
<x-dc>
<helmet>
<style>
html,body{margin:0;padding:0}
${style}
</style>
</helmet>
${html}
</x-dc>
</body>
</html>
`;
  }

  function currentPage(canvas) {
    const pages = canvas.pages || [];
    // 优先读编辑器内部记录的当前页（避免依赖已被隐藏的顶部下拉按钮）
    let txt = '';
    const el = document.querySelector('[data-testid="dc-pages"]');
    if (el) txt = el.textContent || '';
    // 兜底：读当前聚焦/高亮的画板所在页
    if (!txt) {
      const focus = document.querySelector('[data-testid="dc-outline"] [aria-current], [data-testid="dc-outline"] [data-selected="true"]');
      if (focus) txt = focus.textContent || '';
    }
    for (const p of pages) if (p.name && txt && txt.indexOf(p.name) >= 0) return p;
    return pages[0] || { id: 'home', name: '主页' };
  }

  function toast(msg, ms) {
    let t = document.getElementById('__kit_toast');
    if (!t) {
      t = document.createElement('div');
      t.id = '__kit_toast';
      t.className = '__kit-toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t.__h);
    t.__h = setTimeout(() => t.classList.remove('on'), ms || 2200);
  }

  // -------------------------------------------------------- 放置态（指哪放哪）
  let placement = null; // { item, ghost, move, click, key }

  function startPlacement(item) {
    endPlacement();
    // 半透明预览：复用缩略图渲染，跟手移动
    const ghost = document.createElement('div');
    ghost.className = '__kit-ghost';
    ghost.style.cssText =
      'position:fixed;left:0;top:0;z-index:2147483001;pointer-events:none;' +
      'width:' + item.w + 'px;height:' + item.h + 'px;transform:translate(-50%,-50%);' +
      'opacity:.62;box-shadow:0 0 0 1px #2a78d6;border-radius:6px;background:#fff;overflow:hidden';
    const frame = mountFrame(buildDoc(sourcesCache, item.key, {}, true), item.w, item.h, (rw, rh, f) => {
      const sc = Math.min(1, item.w / rw, item.h / rh);
      f.style.width = rw + 'px';
      f.style.height = rh + 'px';
      f.style.transformOrigin = 'top left';
      f.style.transform = 'scale(' + sc + ')';
      f.style.display = 'block';
    });
    ghost.appendChild(frame);
    document.body.appendChild(ghost);

    const move = (e) => {
      ghost.style.left = e.clientX + 'px';
      ghost.style.top = e.clientY + 'px';
    };

    const click = (e) => {
      // 点击落地：换算为画布坐标，以组件中心落位
      const pt = screenToCanvas(e.clientX, e.clientY);
      endPlacement();
      addToCanvas(item, { x: pt.x, y: pt.y });
    };

    const key = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        endPlacement();
      }
    };

    // 延迟绑定 click，避免「＋」这次点击立即触发落地
    const onMove = (e) => move(e);
    const onDown = (e) => {
      if (e.button !== 0) return;
      click(e);
    };

    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', key, true);

    placement = { item, ghost, onMove, onDown, key };
    document.body.style.cursor = 'crosshair';
    toast('移动鼠标到目标位置，点击落地 · Esc 取消', 5000);
  }

  function endPlacement() {
    if (!placement) return;
    const p = placement;
    placement = null;
    document.removeEventListener('mousemove', p.onMove, true);
    document.removeEventListener('mousedown', p.onDown, true);
    document.removeEventListener('keydown', p.key, true);
    if (p.ghost && p.ghost.parentNode) p.ghost.parentNode.removeChild(p.ghost);
    document.body.style.cursor = '';
  }

  let busy = false;
  async function addToCanvas(item, at) {
    if (busy) return;
    busy = true;
    toast('正在写入画布…', 6000);
    try {
      const raw = await getText('project/canvas.json');
      if (!raw) throw new Error('读不到 canvas.json');
      const canvas = JSON.parse(raw);
      canvas.boards = canvas.boards || {};
      canvas.order = canvas.order || Object.keys(canvas.boards);
      const page = currentPage(canvas);

      const isTpl = !!item.tpl;
      let n = 1;
      let file = `${item.key}-${isTpl ? 'ref' : 'copy'}-${n}.dc.html`;
      while (canvas.boards[file]) {
        n += 1;
        file = `${item.key}-${isTpl ? 'ref' : 'copy'}-${n}.dc.html`;
      }

      let x, y;
      if (at && typeof at.x === 'number' && typeof at.y === 'number') {
        // 拖拽：以鼠标为中心落位
        x = Math.round(at.x - item.w / 2);
        y = Math.round(at.y - item.h / 2);
      } else {
        // 点击「＋画布」：自动排到当前页最右
        let maxRight = null;
        let minY = null;
        for (const f of Object.keys(canvas.boards)) {
          const b = canvas.boards[f];
          if ((b.page || page.id) !== page.id) continue;
          maxRight = maxRight === null ? (b.x || 0) + (b.w || 0) : Math.max(maxRight, (b.x || 0) + (b.w || 0));
          minY = minY === null ? b.y || 0 : Math.min(minY, b.y || 0);
        }
        x = maxRight === null ? 0 : maxRight + 60;
        y = minY === null ? 0 : minY;
      }

      canvas.boards[file] = {
        x,
        y,
        w: item.w,
        h: item.h,
        title: (item.label || item.key) + (isTpl ? ' 引用' : ' 副本'),
        page: page.id,
        is_interactive: true
      };
      if (!canvas.order.includes(file)) canvas.order.push(file);

      // 模板 → dc-import 引用（改模板全局生效）；
      // 组件 → 「默认值展开后的独立副本」（文字、枚举值可直接改），展开失败回退引用。
      const doc = isTpl
        ? wrapperDoc(item)
        : (expandedBoardDoc(item) || wrapperDoc(item));
      await publishFiles({
        ['project/' + file]: doc,
        'project/canvas.json': JSON.stringify(canvas, null, 2) + '\n'
      }, { quiet: true });
      cache.clear();
      toast(
        `已放到「${page.name}」${at ? '· 指定位置' : ''}${isTpl ? ' · 引用模板，改模板全局生效' : ' · 独立副本，可直接修改'}`,
        3000
      );
      // 修复：quiet 写入不会广播 external-change，编辑器因此不会自动刷新出新画板。
      // 磁盘已是最终状态，这里主动整页刷新一次即可干净地显示新画板；
      // 由于画布里已登记同名画板，刷新后的保存不会重复创建，彻底避开
      // 「external-change → location.reload → 旧内存状态覆盖新文件」的死循环。
      setTimeout(() => location.reload(), 350);
    } catch (err) {
      busy = false;
      // 系统文件策略拦截时的兜底：复制引用，用户可贴到目标画板，或让 AI 代放
      let snippet = '';
      try {
        snippet = buildSnippet(item, item.defaults || {});
        await navigator.clipboard.writeText(snippet);
      } catch (e0) {}
      toast(
        '画布写入被系统拦截' + (snippet ? '，引用已复制到剪贴板' : '') + '；也可以直接告诉我「把 ' +
          item.label + ' 放到 XX 页」，我来放',
        6500
      );
    }
  }

  function card(item, fromTemplateTab) {
    const el = document.createElement('div');
    el.className = '__kit-card';
    const thumb = document.createElement('div');
    thumb.className = '__kit-thumb';

    const BOX_W = 72, BOX_H = 36;
    const clip = document.createElement('div');
    clip.className = 'clip';
    clip.style.overflow = 'hidden';
    clip.style.background = '#fff';
    const inner = document.createElement('div');
    inner.style.transformOrigin = 'top left';
    const frame = mountFrame(buildDoc(sourcesCache, item.key, {}, true), item.w, item.h, (rw, rh, f) => {
      // 整体可见：宽和高都适配，能 1:1 就 1:1；下限 0.2 保证高组件仍可读顶部
      const sc = Math.max(0.2, Math.min(1, BOX_W / rw, BOX_H / rh));
      const ch = rh * sc;
      clip.style.width = Math.min(rw * sc, BOX_W) + 'px';
      clip.style.height = Math.min(ch, BOX_H) + 'px';
      clip.style.boxShadow = '0 0 0 1px rgba(20,22,26,.09)';
      clip.style.borderRadius = '4px';
      inner.style.width = rw + 'px';
      inner.style.height = rh + 'px';
      inner.style.transform = `scale(${sc})`;
      f.style.width = rw + 'px';
      f.style.height = rh + 'px';
      // 关键：clip 内左顶对齐 + transform-origin top left，
      // 否则 flex 居中会把变换后的内容推出裁剪区（高组件显示为白块）
      clip.style.alignItems = 'flex-start';
      clip.style.justifyContent = 'flex-start';
    });
    inner.appendChild(frame);
    clip.appendChild(inner);
    thumb.appendChild(clip);

    const addBtn = document.createElement('button');
    addBtn.className = '__kit-add';
    addBtn.type = 'button';
    addBtn.textContent = '＋';
    addBtn.title = item.tpl
      ? '以引用放入：修改模板会全局生效'
      : '放入画布：生成可独立修改的副本';
    addBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      close();
      startPlacement(item);
    });
    if (fromTemplateTab) addBtn.style.display = 'none';

    el.draggable = true;
    let downX = 0, downY = 0, dragged = false;
    el.addEventListener('mousedown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
      dragged = false;
    });
    el.addEventListener('dragstart', (e) => {
      dragItem = item;
      dragged = true;
      try {
        e.dataTransfer.setData('text/plain', item.key);
        e.dataTransfer.effectAllowed = 'copy';
      } catch (err) {}
      setTimeout(() => el.classList.add('__kit-dragging'), 0);
    });
    el.addEventListener('dragend', () => {
      el.classList.remove('__kit-dragging');
      setTimeout(() => (dragItem = null), 200);
    });

    const meta = document.createElement('div');
    meta.className = '__kit-meta';
    const b = document.createElement('b');
    b.textContent = item.label;
    const i = document.createElement('i');
    i.textContent = `${item.key} · ${item.w}×${item.h}${item.tpl ? ' · 模板' : ''}`;
    meta.append(b, i);

    el.append(thumb, meta, addBtn);
    // 模板 tab：点卡片切到本体所在页并全屏打开画布编辑（改本体即全站同步）；
    // 组件 tab：打开详情可复制/取用。
    el.addEventListener('click', (e) => {
      const moved = Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY);
      if (dragged || moved > 6) return;
      if (fromTemplateTab) {
        close();
        openTemplateBoard(item);
        return;
      }
      openDetail(item);
    });
    return el;
  }

  // 打开模板本体画布：先切到本体所在页面，再点画板的「full window」按钮。
  // 直接 postMessage __om_open 要求真实手势+画板iframe来源，从面板发不生效，
  // 所以走编辑器原生按钮最可靠。
  async function openTemplateBoard(item) {
    const label = item.label || item.key;
    let canvas = null;
    try { canvas = JSON.parse((await getText('project/canvas.json')) || 'null'); } catch (e) {}
    const board = canvas && canvas.boards && canvas.boards[item.file];
    const page = board && (canvas.pages || []).find((p) => p.id === board.page);
    if (page) await switchPage(page.name);
    // 等画板渲染出来再找 full-window 按钮
    const tryClick = (n) => {
      if (n <= 0) { toast('没找到「' + label + '」的画布按钮，请在画布里手动打开'); return; }
      const btns = [...document.querySelectorAll('button[aria-label]')];
      // 精确按画板标题匹配，避免误开别的画板
      const b = btns.find((x) => {
        const al = x.getAttribute('aria-label') || '';
        return /full window/i.test(al) && al.indexOf(label) >= 0;
      });
      if (b) { b.click(); return; }
      setTimeout(() => tryClick(n - 1), 350);
    };
    setTimeout(() => tryClick(12), page ? 900 : 200);
  }

  async function openDetail(item) {
    if (!detailEl) return;
    detailEl.classList.add('on');
    mask.querySelector('.__kit-body').classList.add('detail');
    dstageEl.innerHTML = '';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const availW = Math.max(240, (dstageEl.clientWidth || 780) - 56);
    const availH = Math.max(200, (dstageEl.clientHeight || 420) - 40);
    const s = Math.min(1, Math.max(0.6, Math.min(availW / item.w, availH / item.h)));
    const wrap = document.createElement('div');
    wrap.style.cssText = `width:${item.w * s}px;height:${item.h * s}px;overflow:hidden;box-shadow:0 2px 14px rgba(20,22,26,.10);border-radius:6px;background:#fff`;
    const inner = document.createElement('div');
    inner.style.cssText = `transform:scale(${s});transform-origin:top left;width:${item.w}px;height:${item.h}px`;
    inner.appendChild(mountFrame(buildDoc(sourcesCache, item.key, {}, true), item.w, item.h));
    wrap.appendChild(inner);
    dstageEl.appendChild(wrap);

    const attrs = Object.keys(item.defaults)
      .filter((k) => typeof item.defaults[k] !== 'object')
      .map((k) => `${k}="${String(item.defaults[k]).replace(/"/g, '&quot;')}"`)
      .join(' ');
    dtaEl.value = `<dc-import name="${item.key}"${attrs ? ' ' + attrs : ''}></dc-import>`;
  }

  // ------------------------------------------------------- 页面结构数据
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function currentPageName() {
    const el = document.querySelector('[data-dc-page-name]');
    return el ? (el.textContent || '').trim() : '';
  }

  async function loadPages() {
    let canvas = null;
    try {
      canvas = JSON.parse((await getText('project/canvas.json')) || 'null');
    } catch (e) {
      canvas = null;
    }
    if (!canvas) return [];
    const pages = canvas.pages || [];
    const boards = canvas.boards || {};
    // 组件页/模板页只在「组件」「模板」tab 里用，不出现在「页面」列表。
    const kitPageId = (pages.find((p) => /组件|component|kit/i.test(`${p.name || ''} ${p.id || ''}`)) || {}).id;
    const visiblePages = pages.filter((p) => p.id !== kitPageId);
    const counts = {};
    for (const f of Object.keys(boards)) {
      const pid = boards[f].page || (visiblePages[0] && visiblePages[0].id);
      counts[pid] = (counts[pid] || 0) + 1;
    }
    const list = visiblePages.map((p) => ({
      id: p.id,
      name: p.name || '未命名页面',
      count: counts[p.id] || 0,
      parentId: p.parentId || ''
    }));
    // 递归算真实层级（多级），带环保护
    const byId = new Map(list.map((p) => [p.id, p]));
    const depthOf = (p) => {
      let d = 0;
      let cur = p;
      const seen = new Set([p.id]);
      while (cur && cur.parentId && byId.has(cur.parentId)) {
        if (seen.has(cur.parentId)) break;
        seen.add(cur.parentId);
        cur = byId.get(cur.parentId);
        d++;
        if (d > 50) break;
      }
      return d;
    };
    list.forEach((p) => { p.level = depthOf(p); });
    return list;
  }

  let pagesCache = [];
  let pageFilter = '';
  // 折叠状态记忆（按页面 id）
  const COLLAPSE_KEY = 'dc-kit-page-collapse-v1';
  let collapsedSet = new Set();
  try {
    collapsedSet = new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '[]'));
  } catch (e) { collapsedSet = new Set(); }
  function saveCollapse() {
    try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(Array.from(collapsedSet))); } catch (e) {}
  }

  // 重命名映射：quiet 写盘后编辑器自带的页面下拉仍是旧名字（下次刷新才更新），
  // switchPage 找不到新名字时用旧名字再试一次。
  const ALIAS_KEY = 'dc-kit-page-alias-v1';
  let pageAlias = {};
  try {
    pageAlias = JSON.parse(localStorage.getItem(ALIAS_KEY) || '{}') || {};
  } catch (e) {
    pageAlias = {};
  }
  function saveAlias() {
    try {
      const keys = Object.keys(pageAlias);
      if (keys.length > 200) {
        keys.slice(0, keys.length - 200).forEach((k) => delete pageAlias[k]);
      }
      localStorage.setItem(ALIAS_KEY, JSON.stringify(pageAlias));
    } catch (e) {}
  }

  async function savePageStructure(nextPages) {
    cache.delete('project/canvas.json');
    const src = await getText('project/canvas.json');
    if (!src) throw new Error('读取 canvas.json 失败');
    const canvas = JSON.parse(src);
    const byId = new Map(nextPages.map((p) => [p.id, p]));
    canvas.pages = nextPages.map((p) => {
      const old = (canvas.pages || []).find((x) => x.id === p.id) || { id: p.id, name: p.name };
      const out = Object.assign({}, old, { id: p.id, name: p.name });
      if (p.parentId && byId.has(p.parentId) && p.parentId !== p.id) out.parentId = p.parentId;
      else delete out.parentId;
      return out;
    });
    // 记录重命名映射（旧名 → 新名）
    nextPages.forEach((np) => {
      const prev = pagesCache.find((x) => x.id === np.id);
      if (prev && prev.name && prev.name !== np.name) pageAlias[prev.name] = np.name;
    });
    saveAlias();
    // quiet：带上编辑器自己的 client id，服务端不广播回编辑器 → 不触发整页刷新。
    // 安全网：编辑器自己后续保存布局时带 ifMatch 版本校验，发现 canvas.json 已被
    // 改过会走「别人保存过，未保存的布局改动已丢弃」的冲突流程，不会静默覆盖。
    await pubVerify('project/canvas.json', JSON.stringify(canvas, null, 2) + '\n', { quiet: true });
    cache.delete('project/canvas.json');
    pagesCache = await loadPages();
    renderPages();
  }

  function clearDropState() {
    document.querySelectorAll('#__kit_pagelist .__kit-page').forEach((el) => {
      el.classList.remove('drop-before', 'drop-after', 'drop-child');
      delete el.dataset.dropMode;
    });
  }

  // 页面拖拽状态。监听必须挂在 document 上：编辑器会在 documentElement 上
  // setPointerCapture，行内 pointermove/up 因此收不到，看起来就像拖完没变化。
  let pageDrag = null; // { sourceId, startX, startY, moved, el, pointerId }
  let suppressPageClick = false;

  function pageItems() {
    return Array.from(document.querySelectorAll('#__kit_pagelist .__kit-page'));
  }

  function hitPageItem(clientX, clientY, sourceEl) {
    const items = pageItems();
    if (!items.length) return null;
    // 先看指针落在哪一行；落到空隙或列表外时，落到最近的一行以便排到头/尾
    let hit = null;
    for (const it of items) {
      if (it === sourceEl) continue;
      const r = it.getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) {
        hit = it;
        break;
      }
    }
    if (!hit) {
      const first = items[0];
      const last = items[items.length - 1];
      const f = first.getBoundingClientRect();
      const l = last.getBoundingClientRect();
      if (clientY < f.top && first !== sourceEl) hit = first;
      else if (clientY > l.bottom && last !== sourceEl) hit = last;
      else {
        // 指针还在源行附近：选源行上方或下方最近的一行
        let best = null;
        let bestDist = Infinity;
        for (const it of items) {
          if (it === sourceEl) continue;
          const r = it.getBoundingClientRect();
          const mid = (r.top + r.bottom) / 2;
          const d = Math.abs(clientY - mid);
          if (d < bestDist) {
            best = it;
            bestDist = d;
          }
        }
        hit = best;
      }
    }
    if (!hit) return null;
    const r = hit.getBoundingClientRect();
    const y = (clientY - r.top) / Math.max(1, r.height);
    const x = (clientX - r.left) / Math.max(1, r.width);
    const mode = x > 0.52 && y > 0.25 && y < 0.75 ? 'child' : y < 0.5 ? 'before' : 'after';
    return { el: hit, mode };
  }

  function paintDropTarget(clientX, clientY, sourceEl) {
    const items = pageItems();
    for (const it of items) {
      it.classList.remove('drop-before', 'drop-after', 'drop-child');
      delete it.dataset.dropMode;
    }
    const src = sourceEl || (pageDrag && pageDrag.el);
    if (!src) return null;
    const hit = hitPageItem(clientX, clientY, src);
    if (!hit) return null;
    hit.el.dataset.dropMode = hit.mode;
    hit.el.classList.add(
      hit.mode === 'child' ? 'drop-child' : hit.mode === 'before' ? 'drop-before' : 'drop-after'
    );
    return hit;
  }

  const PAGE_DRAG_EVENTS = [
    ['pointermove', pageDragMove],
    ['pointerup', pageDragEnd],
    ['pointercancel', pageDragOnCancel],
    ['mousemove', pageDragMove],
    ['mouseup', pageDragEnd],
    ['lostpointercapture', pageDragOnLostCapture]
  ];

  function unbindPageDragListeners() {
    for (const [type, fn] of PAGE_DRAG_EVENTS) {
      window.removeEventListener(type, fn, true);
      document.removeEventListener(type, fn, true);
    }
  }

  function bindPageDragListeners() {
    for (const [type, fn] of PAGE_DRAG_EVENTS) {
      window.addEventListener(type, fn, true);
      document.addEventListener(type, fn, true);
    }
  }

  function releaseForeignCapture(pointerId) {
    if (pointerId == null) return;
    const nodes = [document.documentElement, document.body];
    for (const n of nodes) {
      if (!n || !n.hasPointerCapture) continue;
      try {
        if (n.hasPointerCapture(pointerId)) n.releasePointerCapture(pointerId);
      } catch (_) {}
    }
  }

  function samePagePointer(e) {
    if (!e || pageDrag.pointerId === undefined) return true;
    if (e.pointerId === undefined || e.pointerId === -1) return true;
    return e.pointerId === pageDrag.pointerId;
  }

  function pageRowFromEvent(e) {
    const t = e && e.target;
    if (!t || !t.closest) return null;
    if (t.closest('.__kit-page-op') || t.closest('.__kit-caret') || t.closest('input, textarea, select')) return null;
    return t.closest('#__kit_pagelist .__kit-page');
  }

  function pageFromRow(row) {
    if (!row) return null;
    const id = row.dataset.pageId;
    return pagesCache.find((x) => x.id === id) || null;
  }

  function onPageListPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    const row = pageRowFromEvent(e);
    const p = pageFromRow(row);
    if (!p) return;
    pageDragStart(e, p, row);
  }

  function pageDragStart(e, p, b) {
    if (e.button !== undefined && e.button !== 0) return;
    if (pageDrag) {
      unbindPageDragListeners();
      pageDrag.el.classList.remove('dragging');
      pageDrag = null;
      clearDropState();
    }
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    pageDrag = {
      sourceId: p.id,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      el: b,
      pointerId: e.pointerId
    };
    // 不要在行上 setPointerCapture：编辑器会把 capture 抢到 html 上并触发
    // pointercancel，拖拽会被立刻取消，看起来就像完全没反应。
    bindPageDragListeners();
  }

  function pageDragMove(e) {
    if (!pageDrag || !samePagePointer(e)) return;
    const clientX = typeof e.clientX === 'number' ? e.clientX : pageDrag.lastX;
    const clientY = typeof e.clientY === 'number' ? e.clientY : pageDrag.lastY;
    pageDrag.lastX = clientX;
    pageDrag.lastY = clientY;
    const dx = clientX - pageDrag.startX;
    const dy = clientY - pageDrag.startY;
    if (!pageDrag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    if (!pageDrag.moved) {
      pageDrag.moved = true;
      pageDrag.el.classList.add('dragging');
    }
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    releaseForeignCapture(pageDrag.pointerId);
    paintDropTarget(clientX, clientY);
  }

  function pageDragOnCancel(e) {
    if (!pageDrag || !samePagePointer(e)) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    releaseForeignCapture(pageDrag.pointerId);
    // 编辑器抢 capture 时经常会发 pointercancel。不要中止，等 pointerup / mouseup 收尾。
  }

  function pageDragOnLostCapture(e) {
    if (!pageDrag || !samePagePointer(e)) return;
    releaseForeignCapture(pageDrag.pointerId);
  }

  async function pageDragEnd(e) {
    if (!pageDrag || !samePagePointer(e)) return;
    const pg = pageDrag;
    const clientX = e && typeof e.clientX === 'number' ? e.clientX : pg.lastX;
    const clientY = e && typeof e.clientY === 'number' ? e.clientY : pg.lastY;
    // 必须先算落点，再清空 pageDrag：paintDropTarget 依赖源行，且一开始会清掉 dropMode。
    const hit = pg.moved ? paintDropTarget(clientX, clientY, pg.el) : null;
    const target = hit ? hit.el : null;
    const mode = hit ? hit.mode : null;
    const targetId = target ? target.dataset.pageId : null;
    pageDrag = null;
    unbindPageDragListeners();
    try { pg.el.releasePointerCapture(pg.pointerId); } catch (_) {}
    pg.el.classList.remove('dragging');
    clearDropState();
    if (!pg.moved) return;
    suppressPageClick = true;
    setTimeout(() => { suppressPageClick = false; }, 80);
    if (!targetId || !mode) return;
    try {
      await applyPageDrop(pg.sourceId, targetId, mode);
    } catch (err) {
      toast('页面结构保存失败：' + (err && err.message ? err.message : '未知错误'));
    }
  }

  // 判断 ancestorId 是否是 id 的祖先（含自身），用于防止把父节点拖进自己的子树
  function isDescendant(id, ancestorId, byId) {
    let cur = byId.get(id);
    const seen = new Set();
    while (cur) {
      if (cur.id === ancestorId) return true;
      if (seen.has(cur.id)) break;
      seen.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
    return false;
  }

  async function applyPageDrop(sourceId, targetId, mode) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const list = pagesCache.map((p) => Object.assign({}, p));
    const byId = new Map(list.map((p) => [p.id, p]));
    const srcIndex = list.findIndex((p) => p.id === sourceId);
    const target = byId.get(targetId);
    if (srcIndex < 0 || !target) return;
    // 防止拖进自己的子树
    if (isDescendant(targetId, sourceId, byId)) {
      toast('不能把页面移动到它自己的子页面里');
      return;
    }

    // 取出源节点（不含其子树，子树靠 parentId 自动跟随）
    const source = list.splice(srcIndex, 1)[0];

    // 计算目标父级
    let newParent;
    if (mode === 'child') {
      newParent = target.id; // 成为 target 的子节点
    } else {
      newParent = target.parentId || ''; // 与 target 同级
    }
    source.parentId = newParent;

    // 重新计算插入下标（在移除源之后的列表里）
    let insertAt;
    if (mode === 'before') {
      insertAt = list.findIndex((p) => p.id === target.id);
    } else if (mode === 'after') {
      // 插到 target 之后：跳过 target 的整棵子树
      insertAt = list.findIndex((p) => p.id === target.id) + 1;
      while (insertAt < list.length && isDescendant(list[insertAt].id, target.id, byId)) insertAt++;
    } else {
      // child：插到 target 子节点的最前面（紧跟 target）
      insertAt = list.findIndex((p) => p.id === target.id) + 1;
    }
    if (insertAt < 0) insertAt = list.length;
    list.splice(insertAt, 0, source);

    await savePageStructure(list);
    // 设为子页面后，自动展开目标父级，便于看到结果
    if (mode === 'child') {
      collapsedSet.delete(target.id);
      saveCollapse();
    }
    toast(mode === 'child' ? '页面层级已更新' : '页面顺序已更新');
  }

  function renderPages() {
    const box = document.getElementById('__kit_pagelist');
    if (!box) return;
    const cur = currentPageName();
    const q = pageFilter.trim().toLowerCase();
    box.innerHTML = '';
    if (!pagesCache.length) {
      const d = document.createElement('div');
      d.className = '__kit-empty';
      d.style.padding = '20px 4px';
      d.textContent = '这个画布还没有页面';
      box.appendChild(d);
      return;
    }

    // 建立 id -> 页面、父 -> 子的映射，保留 pagesCache 的相对顺序
    const byId = new Map(pagesCache.map((p) => [p.id, p]));
    const childrenOf = new Map();
    pagesCache.forEach((p) => {
      const pid = p.parentId && byId.has(p.parentId) ? p.parentId : '';
      if (!childrenOf.has(pid)) childrenOf.set(pid, []);
      childrenOf.get(pid).push(p);
    });

    // 搜索：匹配的页面 + 其所有祖先都要显示（祖先用于保留路径），并强制展开路径
    const matchSet = new Set();
    if (q) {
      pagesCache.forEach((p) => {
        if (p.name.toLowerCase().indexOf(q) >= 0) {
          matchSet.add(p.id);
          let cur2 = p;
          const seen = new Set([p.id]);
          while (cur2 && cur2.parentId && byId.has(cur2.parentId)) {
            if (seen.has(cur2.parentId)) break;
            seen.add(cur2.parentId);
            matchSet.add(cur2.parentId);
            cur2 = byId.get(cur2.parentId);
          }
        }
      });
      if (!matchSet.size) {
        const d = document.createElement('div');
        d.className = '__kit-empty';
        d.style.padding = '20px 4px';
        d.textContent = '没有匹配的页面';
        box.appendChild(d);
        return;
      }
    }

    // 搜索时，只渲染匹配路径上的节点（matchSet 已含匹配项及其祖先）
    const visible = (p) => !q || matchSet.has(p.id);

    // 递归渲染一个节点及其子树（仅渲染可见节点）
    const renderNode = (p, depth) => {
      if (!visible(p)) return;
      const allKids = childrenOf.get(p.id) || [];
      const kids = allKids.filter(visible);
      const hasKids = allKids.length > 0;
      const searching = !!q;
      // 折叠：搜索时强制展开；否则看 collapsedSet
      const isCollapsed = !searching && collapsedSet.has(p.id);

      const node = document.createElement('div');
      node.className = '__kit-page' + (p.name === cur ? ' on' : '') + (isCollapsed ? ' collapsed' : '');
      node.dataset.pageId = p.id;
      node.style.touchAction = 'none';
      node.style.userSelect = 'none';

      const row = document.createElement('div');
      row.className = 'row';
      row.style.paddingLeft = (4 + depth * 16) + 'px';
      row.title = p.name + ' · ' + p.count + ' 个画板；拖动可调整顺序和层级';

      // 折叠箭头
      const caret = document.createElement('button');
      caret.type = 'button';
      caret.className = '__kit-caret' + (hasKids ? '' : ' leaf');
      caret.innerHTML = ICON.caret;
      caret.setAttribute('aria-label', hasKids ? '折叠/展开' : '');
      if (hasKids) {
        caret.addEventListener('click', (e) => {
          e.stopPropagation();
          if (collapsedSet.has(p.id)) collapsedSet.delete(p.id);
          else collapsedSet.add(p.id);
          saveCollapse();
          renderPages();
        });
      }

      // 拖拽把手
      const drag = document.createElement('i');
      drag.className = '__kit-drag';
      drag.innerHTML = ICON.drag;
      drag.setAttribute('aria-hidden', 'true');

      // 名称（搜索高亮）
      const t = document.createElement('span');
      t.className = '__kit-name';
      if (q) {
        const i = p.name.toLowerCase().indexOf(q);
        if (i >= 0) {
          t.appendChild(document.createTextNode(p.name.slice(0, i)));
          const mk = document.createElement('mark');
          mk.textContent = p.name.slice(i, i + q.length);
          t.appendChild(mk);
          t.appendChild(document.createTextNode(p.name.slice(i + q.length)));
        } else {
          t.textContent = p.name;
        }
      } else {
        t.textContent = p.name;
      }

      // 画板数
      const cnt = document.createElement('span');
      cnt.className = '__kit-count';
      cnt.textContent = p.count ? String(p.count) : '';

      // 操作按钮（统一 SVG 图标）
      const op = document.createElement('span');
      op.className = '__kit-page-op';
      const rnBtn = document.createElement('button');
      rnBtn.type = 'button';
      rnBtn.className = 'ren';
      rnBtn.title = '重命名';
      rnBtn.innerHTML = ICON.rename;
      rnBtn.addEventListener('click', (e) => { e.stopPropagation(); renamePage(p); });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'del';
      delBtn.title = '删除页面';
      delBtn.innerHTML = ICON.trash;
      delBtn.addEventListener('click', (e) => { e.stopPropagation(); deletePage(p); });
      op.append(rnBtn, delBtn);

      row.append(caret, drag, t, cnt, op);
      node.appendChild(row);

      row.addEventListener('click', (e) => {
        const t = e.target;
        if (t && t.closest && t.closest('input, textarea, select, .__kit-caret, .__kit-page-op')) return;
        if (suppressPageClick || (pageDrag && pageDrag.moved)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        switchPage(p.name);
      });
      row.addEventListener('selectstart', (e) => e.preventDefault());

      box.appendChild(node);

      // 子节点（kids 已按搜索过滤）
      if (kids.length && !isCollapsed) {
        kids.forEach((k) => renderNode(k, depth + 1));
      }
    };

    const roots = childrenOf.get('') || [];
    roots.forEach((p) => renderNode(p, 0));
  }

  // 重命名页面：替换原文字为输入框，回车/失焦提交
  function renamePage(p) {
    const box = document.getElementById('__kit_pagelist');
    const row = box.querySelector('[data-page-id="' + p.id + '"]');
    if (!row) return;
    const span = row.querySelector('span.__kit-name');
    if (!span) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = '__kit-rename-input';
    input.value = p.name;
    input.spellcheck = false;
    span.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const commit = async () => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (!name || name === p.name) { renderPages(); return; }
      try {
        const list = pagesCache.map((x) => (x.id === p.id ? Object.assign({}, x, { name }) : Object.assign({}, x)));
        await savePageStructure(list);
        toast('已重命名为「' + name + '」');
      } catch (err) {
        toast('重命名失败：' + (err && err.message ? err.message : '未知错误'));
        renderPages();
      }
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      else if (e.key === 'Escape') { done = true; renderPages(); }
    });
    input.addEventListener('blur', commit);
  }

  // 删除页面：二次确认后从 canvas.pages 移除，其子页面一并提升为顶级
  async function deletePage(p) {
    if (!confirm('确定删除页面「' + p.name + '」吗？\n其下的画板不会删除，子页面会提升到上一级。')) return;
    const list = pagesCache
      .filter((x) => x.id !== p.id)
      // 子页面提升到被删页的父级（保持层级连续）
      .map((x) => (x.parentId === p.id ? Object.assign({}, x, { parentId: p.parentId || '' }) : Object.assign({}, x)));
    try {
      await savePageStructure(list);
      toast('已删除「' + p.name + '」');
    } catch (err) {
      toast('删除失败：' + (err && err.message ? err.message : '未知错误'));
    }
  }

  async function withPagesMenu(fn) {
    const btn = document.querySelector('[data-testid="dc-pages"]');
    if (!btn) return false;
    // 可能已经开着（上一次没关干净），先关掉再开，否则 click 只是把它收起
    if (document.querySelector('[data-dc-pages-list]')) {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await sleep(140);
    }
    btn.click();
    for (let i = 0; i < 25; i++) {
      await sleep(60);
      const pop = document.querySelector('[data-dc-pages-list]');
      if (!pop) continue;
      const done = fn(pop);
      if (!done) {
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      }
      return !!done;
    }
    return false;
  }

  // 编辑器下拉项的文案形如「首页, artboards: 3」，并可能带私有区图标字符；
  // 剥掉数量后缀与不可见/私有区字符后再比对名称。
  function pageItemName(el) {
    let raw = '';
    if (el && el.childNodes && el.childNodes.length) {
      el.childNodes.forEach((n) => {
        if (n.nodeType === 1 && n.classList && (n.classList.contains('__yayi-pg-ver-badge') || n.classList.contains('__yayi-native-sort'))) return;
        raw += n.textContent || '';
      });
    } else {
      raw = (el && el.textContent) || '';
    }
    return raw
      .replace(/[\uE000-\uF8FF\u200B-\u200F\uFEFF]/g, '')
      .replace(/\s*,\s*artboards?\s*:\s*\d+\s*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function switchPage(name, retry) {
    const ok = await withPagesMenu((pop) => {
      const cands = Array.from(pop.querySelectorAll('button')).filter((b) => pageItemName(b));
      const t = cands.find((b) => pageItemName(b) === name)
        || cands.find((b) => pageItemName(b).indexOf(name) === 0)
        || cands.find((b) => (b.textContent || '').indexOf(name) === 0);
      if (!t) return false;
      t.click();
      return true;
    });
    if (!ok && !retry) {
      // 编辑器下拉里可能还是重命名前的旧名字，用映射再试一次
      const oldName = Object.keys(pageAlias).find((o) => pageAlias[o] === name);
      if (oldName) return switchPage(oldName, true);
      await sleep(160);
      return switchPage(name, true);
    }
    if (!ok) toast('没找到这个页面，可能已被重命名');
    setTimeout(async () => {
      pagesCache = await loadPages();
      renderPages();
    }, 420);
  }

  async function newPage() {
    const ok = await withPagesMenu((pop) => {
      const t = Array.from(pop.querySelectorAll('button')).find((b) =>
        /new page|新建页面|添加页面/i.test(b.textContent || '')
      );
      if (!t) return false;
      t.click();
      return true;
    });
    if (!ok) {
      toast('找不到「新建页面」，编辑器可能只读');
      return;
    }
    setTimeout(async () => {
      pagesCache = await loadPages();
      renderPages();
    }, 700);
  }

  async function refreshPages() {
    pagesCache = await loadPages();
    renderPages();
  }

  // ------------------------------------------------------------ 面板开关
  const WIDTH_KEY = 'dc-kit-panel-width-v1';
  const OPEN_KEY = 'dc-kit-panel-open-v1';

  function applyWidth(w) {
    const v = Math.max(260, Math.min(460, Math.round(w)));
    if (mask) mask.style.width = v + 'px';
    try {
      localStorage.setItem(WIDTH_KEY, String(v));
    } catch (e) {}
  }

  // 编辑器的根容器带 transform，fixed 会相对它定位，左边可能多出一条缝。
  // 这个偏移只在启动时量一次：画布平移会改变量出来的值，反复测量会把面板推歪。
  let DX = 0;
  function measureDx() {
    const p = document.createElement('div');
    p.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.appendChild(p);
    const v = p.getBoundingClientRect().left || 0;
    p.remove();
    return Math.abs(v) <= 24 ? v : 0;
  }

  function alignLeft() {
    if (mask) mask.style.left = -DX + 'px';
    const h = document.getElementById('__kit_handle');
    if (h) h.style.left = -DX + 'px';
  }

  // 面板贴住入口按钮下方弹出（左边对齐按钮，空间不够时向右收）
  function positionPanel() {
    if (!mask) return;
    const h = document.getElementById('__kit_handle');
    if (!h) return;
    const r = h.getBoundingClientRect();
    const w = mask.offsetWidth || 300;
    let left = r.left;
    if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;
    mask.style.left = Math.max(8, Math.round(left)) + 'px';
    mask.style.top = Math.round(r.bottom + 8) + 'px';
  }

  function open() {
    if (!mask) return;
    positionPanel();
    mask.classList.add('on');
    const h = document.getElementById('__kit_handle');
    if (h) h.classList.add('on');
    try {
      localStorage.setItem(OPEN_KEY, '1');
    } catch (e) {}
    if (!gridEl.childNodes.length) refresh();
    refreshPages();
    jumpToPendingPage();
  }

  // 刚导入完会存下目标页名，重载后自动切过去，省得再去页面列表里找。
  // 编辑器挂载有延迟，第一次切可能扑空，所以重试几次，成功才清标记。
  function jumpToPendingPage() {
    let pending = '';
    try {
      pending = localStorage.getItem('dc-kit-pending-page') || '';
    } catch (e) {}
    if (!pending) return;
    let tick = 0;
    const clear = () => {
      try {
        localStorage.removeItem('dc-kit-pending-page');
      } catch (e) {}
    };
    const step = () => {
      tick++;
      if (currentPageName() === pending) return clear();
      if (tick > 4) return clear();
      switchPage(pending);
      setTimeout(() => {
        if (currentPageName() === pending) clear();
        else step();
      }, 2200);
    };
    setTimeout(step, 1600);
  }

  function close() {
    if (!mask) return;
    mask.classList.remove('on');
    const h = document.getElementById('__kit_handle');
    if (h) h.classList.remove('on');
    try {
      localStorage.setItem(OPEN_KEY, '0');
    } catch (e) {}
  }

  function toggle() {
    if (mask && mask.classList.contains('on')) close();
    else open();
  }

  function switchTab(name) {
    document.querySelectorAll('.__kit-tab').forEach((b) => {
      b.classList.toggle('on', b.getAttribute('data-tab') === name);
    });
    ['pages', 'comp', 'tpl', 'mig'].forEach((k) => {
      const v = document.getElementById('__kit_view_' + k);
      if (v) v.hidden = k !== name;
    });
    if (name === 'pages') refreshPages();
    if (name === 'mig') openMigrate();
    if (name === 'tpl' || name === 'comp') refresh();
  }

  async function refresh() {
    const tplView = document.getElementById('__kit_view_tpl');
    const isTplTab = !!tplView && !tplView.hidden;
    const target = isTplTab ? document.getElementById('__kit_tpl_grid') : gridEl;
    if (!target) return;
    target.innerHTML = '<div class="__kit-empty">正在读取…</div>';
    const data = await loadData();
    if (data.error) {
      target.innerHTML = `<div class="__kit-empty">${data.error}</div>`;
      return;
    }
    sourcesCache = data.sources;
    target.innerHTML = '';
    // 全局模板（标题含「全局/模板」）只在「模板」tab，组件 tab 只列普通组件。
    const items = data.items.filter((it) => !!it.tpl === isTplTab);
    if (!items.length) {
      target.innerHTML = isTplTab
        ? '<div class="__kit-empty">还没有全局模板。<br>把「改一处、全站同步」的画板标题带上「全局」，会出现在这里。</div>'
        : '<div class="__kit-empty">这个画布还没有组件页。<br>新建一个名为「组件」的页面，把组件板放进去，这里会自动出现。</div>';
      return;
    }
    for (const it of items) target.appendChild(card(it, isTplTab));
  }

  // 面板入口按钮已按需移除（保留函数空实现避免旧调用报错）
  function ensureHandle() {
    const old = document.getElementById('__kit_handle');
    if (old) old.remove();
    return null;
  }

  function buildUI() {
    if (document.getElementById('__kit_mask')) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);

    mask = document.createElement('div');
    mask.className = '__kit-panel';
    mask.id = '__kit_mask';
    mask.innerHTML = `
        <div class="__kit-tabs">
          <button class="__kit-tab on" type="button" data-tab="tpl">模板</button>
          <button class="__kit-tab" type="button" data-tab="comp">组件</button>
          <button class="__kit-tab" type="button" data-tab="mig">迁移</button>
          <button class="__kit-x" type="button" data-x="close" aria-label="收起面板">${ICON.close}</button>
        </div>
        <div class="__kit-body">
          <div class="__kit-view __kit-comp" id="__kit_view_comp" hidden>
            <div class="__kit-grid" id="__kit_grid"></div>
            <div class="__kit-detail" id="__kit_detail">
              <div class="__kit-dstage" id="__kit_stage"></div>
              <div class="__kit-dfoot">
                <textarea id="__kit_code" spellcheck="false"></textarea>
                <div class="row">
                  <button data-x="back">← 组件列表</button>
                  <button class="pri" data-x="copy">复制引用</button>
                  <span id="__kit_tip" style="font-size:11px;color:#8C939E"></span>
                </div>
              </div>
            </div>
          </div>
          <div class="__kit-view" id="__kit_view_tpl">
            <div class="__kit-page-help"><span>全局模板：改这个本体，所有引用页面一起变</span></div>
            <div class="__kit-grid" id="__kit_tpl_grid"></div>
          </div>
          <div class="__kit-view" id="__kit_view_mig" hidden>
            <p class="__kit-label">把已有页面变成可编辑画板</p>

            <div class="__kit-field">
              <div class="__kit-fh"><label>页面源码</label><span>在浏览器里 Cmd+A 全选复制，或 DevTools → Copy outerHTML</span></div>
              <textarea id="__kit_mig_src" spellcheck="false" placeholder="粘贴整页 HTML 源码…"></textarea>
            </div>

            <div class="__kit-field">
              <div class="__kit-fh"><label>原页面地址</label><span>用来补全图片和样式表的相对路径，可留空</span></div>
              <input id="__kit_mig_url" type="text" placeholder="https://your-admin.example.com/list" spellcheck="false" autocomplete="off">
            </div>

            <div class="__kit-frow">
              <div class="__kit-field">
                <div class="__kit-fh"><label>画板宽度</label></div>
                <input id="__kit_mig_width" type="number" value="1440" min="320" max="2560" step="1">
              </div>
              <div class="__kit-field">
                <div class="__kit-fh"><label>名称</label></div>
                <input id="__kit_mig_name" type="text" placeholder="留空取页面标题" spellcheck="false" autocomplete="off">
              </div>
            </div>

            <div class="__kit-field">
              <div class="__kit-fh"><label>放到哪个页面</label></div>
              <select id="__kit_mig_page"></select>
            </div>

            <button class="__kit-go" type="button" id="__kit_mig_go">导入画板</button>
            <div class="__kit-log" id="__kit_mig_log"></div>

            <div class="__kit-hint">
              脚本不会执行，只搬结构、文字、样式和图片。<br>
              图片按 420KB 上限内联，太大的留空位；网络字体不搬。
            </div>
          </div>
        </div>
        <div class="__kit-grip" id="__kit_grip" title="拖动调整宽度"></div>`;
    document.body.appendChild(mask);

    ensureHandle();

    gridEl = mask.querySelector('#__kit_grid');
    detailEl = mask.querySelector('#__kit_detail');
    dstageEl = mask.querySelector('#__kit_stage');
    dtaEl = mask.querySelector('#__kit_code');

    DX = measureDx();
    try {
      const w = Number(localStorage.getItem(WIDTH_KEY));
      if (w) applyWidth(w);
      if (localStorage.getItem(OPEN_KEY) === '1') open();
    } catch (e) {}

    // 点面板外部关闭（弹出式）
    document.addEventListener('pointerdown', (e) => {
      if (!mask.classList.contains('on')) return;
      if (mask.contains(e.target) || (handle && handle.contains(e.target))) return;
      close();
    }, true);
    // ESC 关闭
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !mask.classList.contains('on')) return;
      close();
    });

    // 关闭按钮直接监听：点到内部 svg/path 时也能可靠收起面板
    const closeBtn = mask.querySelector('.__kit-x');
    if (closeBtn) closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      close();
    });
    // 标签切换
    mask.querySelectorAll('.__kit-tab').forEach((b) => {
      b.addEventListener('click', () => switchTab(b.getAttribute('data-tab')));
    });

    // 页面结构刷新
    const migGo = mask.querySelector('#__kit_mig_go');
    if (migGo) migGo.addEventListener('click', () => doImport());
    // 页面名称搜索
    const searchEl = mask.querySelector('#__kit_page_search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        pageFilter = searchEl.value || '';
        renderPages();
      });
    }
    const fbtn = mask.querySelector('#__kit_fbtn');
    if (fbtn) {
      fbtn.addEventListener('click', async () => {
        cache.clear();
        fbtn.disabled = true;
        fbtn.textContent = '刷新中';
        await refreshPages();
        fbtn.textContent = '刷新';
        fbtn.disabled = false;
      });
    }

    // 拖动改宽
    const grip = mask.querySelector('#__kit_grip');
    if (grip) {
      grip.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startW = mask.getBoundingClientRect().width;
        const move = (ev) => applyWidth(startW + (ev.clientX - startX));
        const up = () => {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          document.body.style.userSelect = '';
        };
        document.body.style.userSelect = 'none';
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
    }

    mask.addEventListener('click', (e) => {
      const t = e.target;
      const hit = t.closest && t.closest('[data-x]');
      const x = hit && hit.getAttribute('data-x');
      if (!x) return;
      if (x === 'close') return close();
      if (x === 'newpage') return newPage();
      if (x === 'back') {
        detailEl.classList.remove('on');
        mask.querySelector('.__kit-body').classList.remove('detail');
        return;
      }
      if (x === 'copy') {
        const tip = mask.querySelector('#__kit_tip');
        navigator.clipboard.writeText(dtaEl.value).then(
          () => {
            tip.textContent = '已复制';
            setTimeout(() => (tip.textContent = ''), 1400);
          },
          () => {
            dtaEl.select();
            tip.textContent = '请手动 Cmd+C';
          }
        );
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mask.classList.contains('on') && !mask.querySelector('.__kit-detail.on')) close();
    });

    // 编辑器里换页（顶部下拉）时，让列表高亮跟上
    let lastCur = '';
    setInterval(() => {
      if (!mask.classList.contains('on')) return;
      const v = document.getElementById('__kit_view_pages');
      if (!v || v.hidden) return;
      const cur = currentPageName();
      if (cur && cur !== lastCur) {
        lastCur = cur;
        renderPages();
      }
    }, 1200);
  }

  // ------------------------------------------------ 隐藏顶部冗余「组件 N」入口
  // 保留编辑器原生页面下拉（并在下拉内注入 ↑/↓ 排序按钮），仅隐藏顶部重复的「组件 N」按钮。
  function hideTopEntries() {
    let done = 0;
    document.querySelectorAll('button').forEach((b) => {
      const t = (b.textContent || '').trim();
      if (/^组件\s*\d+$/.test(t)) {
        if (b.style.display !== 'none') { b.style.display = 'none'; done++; }
      }
    });
    return done;
  }

  // 把面板入口嵌进编辑器工具栏，放到工具区容器「|」分隔线左侧（工具条首位）
  function mountHandleIntoToolbar() {
    // 全屏预览退出后编辑器会移除入口按钮，这里自动重建，页面列表入口不会丢。
    const h = ensureHandle();
    if (!h) return false;
    const toolsEl = document.getElementById('dc-toolbar-tools');
    const sel = document.querySelector('button[aria-label="Select"]')
      || document.querySelector('button[aria-label="Hand"]');
    if (!toolsEl && !sel) return false;
    const tools = toolsEl || (sel && sel.parentElement);
    if (!tools) return false;
    const slot = tools.parentElement || tools;                   // 工具组槽位
    const bar = slot.parentElement || slot;                      // 滚动容器
    // 插到槽位之前：☰ | Select ...
    if (h.parentElement !== bar || h.nextElementSibling !== slot) {
      bar.insertBefore(h, slot);
    }
    if (!h.classList.contains('in-toolbar')) h.classList.add('in-toolbar');
    h.title = '模板 / 组件面板';
    if (mask && mask.classList.contains('on')) positionPanel();
    return true;
  }


  // ------------------------------------------------- Fill 偏好保持
  // 编辑器在跨画板跳转（__om_open）时会用目标画板尺寸重算 fit，丢掉用户选的 Fill。
  // 这里记住用户的 Fill/Fit 选择，跳转后若被重置为 Fit 就自动切回 Fill，避免割裂感。
  const FILL_KEY = 'yayi-artboard-size-pref';
  // 默认偏好为 fill：预览时默认满窗口显示
  function fillPrefGet() { try { return sessionStorage.getItem(FILL_KEY) || 'fill'; } catch (e) { return 'fill'; } }
  function fillPrefSet(v) { try { sessionStorage.setItem(FILL_KEY, v); } catch (e) {} }
  function sizeControl() { return document.querySelector('[aria-label="Artboard size"]'); }
  function currentSize() {
    const c = sizeControl(); if (!c) return '';
    const on = [...c.querySelectorAll('[role="radio"]')].find(r => r.getAttribute('aria-checked') === 'true');
    if (!on) return '';
    return /fill/i.test(on.textContent || '') ? 'fill' : (/fit/i.test(on.textContent || '') ? 'fit' : '');
  }
  function clickSize(mode) {
    const c = sizeControl(); if (!c) return false;
    const t = [...c.querySelectorAll('[role="radio"]')].find(r => new RegExp(mode, 'i').test(r.textContent || ''));
    if (!t) return false;
    // 用真实指针事件触发 Base UI SegmentedControl
    t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
    t.click();
    return true;
  }
  function installFillPersistence() {
    // 1) 记住用户点击
    document.addEventListener('click', (e) => {
      const c = sizeControl(); if (!c || !e.target) return;
      const radio = e.target.closest && e.target.closest('[role="radio"]');
      if (radio && c.contains(radio)) {
        fillPrefSet(/fill/i.test(radio.textContent || '') ? 'fill' : 'fit');
      }
    }, true);

    // 2) 纠正：只要处于播放视图、偏好为 fill，一旦控件落到 fit 就立刻改回 fill。
    //    用 MutationObserver 监听 aria-checked 的变化，在下一微任务即纠正，
    //    发生在浏览器绘制之前，避免"先 Fit 再跳 Fill"的闪烁。
    let selfClicking = false;
    const enforceFill = () => {
      if (!/^#play-/.test(location.hash)) return;       // 只在播放视图
      if (fillPrefGet() !== 'fill') return;             // 偏好是 fit 就不管
      if (selfClicking) return;
      if (currentSize() === 'fit') {
        selfClicking = true;
        try { clickSize('fill'); } finally { setTimeout(() => { selfClicking = false; }, 0); }
      }
    };
    // 监听尺寸控件里任意 radio 的 aria-checked 变化（编辑器重算 fit 会触发）
    const sizeObserver = new MutationObserver(() => enforceFill());
    const watchSizeControl = () => {
      const c = sizeControl();
      if (c && !c.__yayiFillWatched) {
        c.__yayiFillWatched = true;
        sizeObserver.observe(c, { attributes: true, subtree: true, attributeFilter: ['aria-checked'] });
      }
    };
    watchSizeControl();
    // 控件可能被 React 重建，面板/画板变化时重新绑定
    new MutationObserver(watchSizeControl).observe(document.body, { childList: true, subtree: true });

    // 跳转后立即纠正（hashchange）
    let lastHash = location.hash;
    window.addEventListener('hashchange', () => {
      if (location.hash === lastHash) return;
      lastHash = location.hash;
      enforceFill();
    });
    // rAF 兜底：某些切换改的是 iframe 内文档而非顶层 hash，逐帧盯紧
    let lastPlayKey = '';
    const rafTick = () => {
      const h = location.hash;
      if (/^#play-/.test(h)) {
        const fr = document.querySelector('[data-testid^="mega-artboard-frame-"]');
        const key = h + '|' + (fr ? fr.getAttribute('data-testid') : '');
        if (key !== lastPlayKey) { lastPlayKey = key; }
        enforceFill();
      } else {
        lastPlayKey = '';
      }
      requestAnimationFrame(rafTick);
    };
    requestAnimationFrame(rafTick);

    // 3) 控件首次出现时，如果用户偏好 Fill，立即应用一次
    let applied = false;
    const obs = new MutationObserver(() => {
      const c = sizeControl();
      if (!c) return;
      if (!applied) {
        applied = true;
        if (fillPrefGet() === 'fill' && currentSize() === 'fit') clickSize('fill');
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { try { obs.disconnect(); } catch (e) {} }, 15000);
  }

  // ------------------------------------------------- 编辑器兼容哈希算法
  function stableAnchorHash(str) {
    let h1 = -559038737, h2 = 1103547991;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0').slice(-12);
  }

  // ------------------------------------------------- 原生页面下拉内嵌 ↑/↓ 排序
  function installNativePageSort() {
    let busy = false;
    async function movePageByName(name, delta) {
      if (busy) return;
      busy = true;
      try {
        cache.delete('project/canvas.json');
        const list = await loadPages();
        const idx = list.findIndex((p) => p.name === name);
        if (idx < 0) return;
        const nextIdx = idx + delta;
        if (nextIdx < 0 || nextIdx >= list.length) return;
        const copy = list.slice();
        const [item] = copy.splice(idx, 1);
        copy.splice(nextIdx, 0, item);
        await savePageStructure(copy);
        toast('页面顺序已更新');
        decorateList();
      } catch (err) {
        toast('调整页面顺序失败：' + (err?.message || err));
      } finally {
        busy = false;
      }
    }

    function alignPagesPopLeft(pop) {
      const anchor = document.querySelector('.tb-card-start') || document.querySelector('[data-testid="dc-pages"]');
      if (!anchor || !pop) return;
      const ar = anchor.getBoundingClientRect();
      const pr = pop.getBoundingClientRect();
      if (ar.width <= 0 || pr.width <= 0) return;
      const curMl = parseFloat(pop.style.marginLeft || '0') || 0;
      const dx = pr.left - ar.left;
      if (Math.abs(dx) > 0.5) {
        const nextMl = Math.round(curMl - dx);
        if (Math.abs(nextMl) < 600) pop.style.marginLeft = nextMl + 'px';
      }
    }

    function decorateList() {
      const pop = document.querySelector('[data-dc-pages-list]');
      if (!pop) return;
      alignPagesPopLeft(pop);
      requestAnimationFrame(() => alignPagesPopLeft(pop));
      const isGlobalKit = (name) => /全局组件|全局配置|组件库|component|kit/i.test(name);
      const allBtns = Array.from(pop.querySelectorAll('button')).filter((b) => !b.closest('.__yayi-native-sort'));
      const newPageBtn = allBtns.find((b) => /new page|新建页面|添加页面/i.test(pageItemName(b)));
      const btns = allBtns.filter((b) => {
        if (b === newPageBtn) return false;
        const t = pageItemName(b);
        return !!t;
      });
      if (!btns.length) return;

      // 找到所有页面项行节点的共同父容器（兼容中间任意层包装 div）
      const ancestors = (el) => {
        const arr = [];
        let c = el;
        while (c && c !== pop.parentElement) { arr.push(c); c = c.parentElement; }
        return arr;
      };
      let listContainer = pop;
      if (btns.length >= 2) {
        const a0 = ancestors(btns[0]);
        const a1 = new Set(ancestors(btns[1]));
        listContainer = a0.find((el) => a1.has(el)) || pop;
      }
      const rowOf = (el) => {
        let c = el;
        while (c && c.parentElement && c.parentElement !== listContainer) c = c.parentElement;
        return (c && c.parentElement === listContainer) ? c : null;
      };

      const bizBtns = btns.filter((b) => !isGlobalKit(pageItemName(b)));
      const kitBtns = btns.filter((b) => isGlobalKit(pageItemName(b)));

      // 用 CSS flex + order 实现视觉分区与沉底，不破坏 React 节点顺序
      if (kitBtns.length && bizBtns.length) {
        listContainer.style.display = 'flex';
        listContainer.style.flexDirection = 'column';
        bizBtns.forEach((b, i) => {
          const r = rowOf(b);
          if (r) r.style.order = String(i + 1);
        });
        // 把「新建页面」放在业务页面最下方、全局组件分隔线之上
        if (newPageBtn) {
          const nr = rowOf(newPageBtn);
          if (nr) nr.style.order = '8999';
        }
        // 其他非页面元素（如编辑器自带的分隔线）留在业务区下方
        Array.from(listContainer.children).forEach((ch) => {
          if (ch.classList && ch.classList.contains('__yayi-page-divider')) return;
          if (!ch.style.order) ch.style.order = '8998';
        });
        let div = listContainer.querySelector(':scope > .__yayi-page-divider');
        if (!div) {
          div = document.createElement('div');
          div.className = '__yayi-page-divider';
          listContainer.appendChild(div);
        }
        if (div.textContent !== tr('globalDiv')) div.textContent = tr('globalDiv');
        div.style.order = '9000';
        kitBtns.forEach((kb, j) => {
          const kr = rowOf(kb);
          if (kr) kr.style.order = String(9001 + j);
        });
      }

      // 仅对业务页面注入 ↑/↓ 排序按钮，避免和底部全局组件区混排
      bizBtns.forEach((btn, idx) => {
        const name = pageItemName(btn);
        let box = btn.querySelector(':scope > .__yayi-native-sort');
        if (!box) {
          box = document.createElement('span');
          box.className = '__yayi-native-sort';
          const up = document.createElement('span');
          up.className = '__yayi-sort-btn';
          up.setAttribute('role', 'button');
          up.title = '上移页面';
          up.textContent = '↑';
          const dn = document.createElement('span');
          dn.className = '__yayi-sort-btn';
          dn.setAttribute('role', 'button');
          dn.title = '下移页面';
          dn.textContent = '↓';
          const bind = (el, delta) => {
            el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
            el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
            el.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              if (el.getAttribute('aria-disabled') === 'true') return;
              movePageByName(name, delta);
            }, true);
          };
          bind(up, -1);
          bind(dn, 1);
          box.append(up, dn);
          btn.appendChild(box);
        }
        const [upBtn, dnBtn] = box.querySelectorAll('.__yayi-sort-btn');
        if (upBtn) {
          const dis = idx === 0;
          upBtn.setAttribute('aria-disabled', dis ? 'true' : 'false');
          upBtn.style.opacity = dis ? '0.2' : '';
        }
        if (dnBtn) {
          const dis = idx === bizBtns.length - 1;
          dnBtn.setAttribute('aria-disabled', dis ? 'true' : 'false');
          dnBtn.style.opacity = dis ? '0.2' : '';
        }
      });

      // 全局组件页移除排序按钮
      kitBtns.forEach((btn) => {
        const box = btn.querySelector(':scope > .__yayi-native-sort');
        if (box) box.remove();
      });
    }

    const mo = new MutationObserver(() => decorateList());
    mo.observe(document.body, { childList: true, subtree: true });
    decorateList();
  }

  // ------------------------------------------------- 全屏预览（#play-）页面 / 画板切换条
  function installPlayPageSwitcher() {
    let nav = document.getElementById('__yayi_play_nav');
    let pop = document.getElementById('__yayi_play_pop');
    if (!nav) {
      nav = document.createElement('div');
      nav.id = '__yayi_play_nav';
      nav.className = '__yayi-play-nav tb-yields';
      nav.innerHTML = `
        <button type="button" class="__yayi-play-btn" data-act="toggle-ver-pop" id="__yayi_play_ver_btn" title="Switch version or filter changes">
          <span class="__yayi-play-label" id="__yayi_play_ver_lbl" style="max-width:90px">v1.0</span>
          <span class="__yayi-ver-cnt" id="__yayi_play_ver_cnt">0</span>
          <span style="opacity:.55;font-size:10px">▾</span>
        </button>
        <span class="__yayi-play-sep">/</span>
        <button type="button" class="__yayi-play-btn" data-act="pick-page" title="选择 Page">
          <span class="__yayi-play-label" id="__yayi_play_page">Page</span>
          <span style="opacity:.55;font-size:10px">▾</span>
        </button>
        <span class="__yayi-play-sep">/</span>
        <button type="button" class="__yayi-play-btn icon" data-act="prev" title="当前 Page 上一张画板">‹</button>
        <button type="button" class="__yayi-play-btn" data-act="pick-board" title="选择画板">
          <span class="__yayi-play-label" id="__yayi_play_board">画板</span>
          <span style="opacity:.55;font-size:10px">▾</span>
        </button>
        <button type="button" class="__yayi-play-btn icon" data-act="next" title="当前 Page 下一张画板">›</button>
        <span class="__yayi-play-sep" id="__yayi_play_pin_sep" style="display:none">|</span>
        <button type="button" class="__yayi-play-btn" data-act="toggle-play-pins" id="__yayi_play_pins_btn" title="Show / hide change pins" style="display:none">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto"><path d="M9.5 2.5l4 4-3.5 3.5-1.5 3.5-2-2-3.5 3.5M6 6.5L2.5 8l3.5 1.5"></path></svg>
          <span id="__yayi_play_pins_lbl">Pins</span>
        </button>
        <button type="button" class="__yayi-play-btn" data-act="toggle-play-drawer" id="__yayi_play_drawer_btn" title="Toggle change list" style="display:none">List</button>
      `;
      document.body.appendChild(nav);
    }
    if (!pop) {
      pop = document.createElement('div');
      pop.id = '__yayi_play_pop';
      pop.className = '__yayi-play-pop';
      document.body.appendChild(pop);
    }

    let playData = null; // { groups: [{ id, name, boards: [{ file, title, hash }] }], flat: [...] }

    async function loadPlayData(force) {
      if (force) cache.delete('project/canvas.json');
      const src = await getText('project/canvas.json');
      if (!src) return null;
      const canvas = JSON.parse(src);
      const pages = Array.isArray(canvas.pages) && canvas.pages.length
        ? canvas.pages
        : [{ id: '', name: '默认页面' }];
      const firstPageId = pages[0].id || '';
      const boardsMap = canvas.boards || {};
      const order = Array.isArray(canvas.order) && canvas.order.length
        ? canvas.order.filter((f) => boardsMap[f])
        : Object.keys(boardsMap);
      Object.keys(boardsMap).forEach((f) => { if (!order.includes(f)) order.push(f); });

      const byPage = new Map(pages.map((p) => [p.id || '', { id: p.id || '', name: p.name || '未命名页面', boards: [] }]));
      order.forEach((file) => {
        const b = boardsMap[file] || {};
        const pid = (b.page && byPage.has(b.page)) ? b.page : firstPageId;
        const grp = byPage.get(pid) || byPage.get(firstPageId);
        if (!grp) return;
        grp.boards.push({
          file,
          title: b.title || file.replace(/\.dc\.html$/i, ''),
          hash: stableAnchorHash(file),
          pageId: grp.id,
          pageName: grp.name,
        });
      });

      const allGroups = Array.from(byPage.values()).filter((g) => g.boards.length > 0);
      const api = window.__yayiVerApi;
      let groups = allGroups;
      if (api && api.isOnlyMarked()) {
        const markedSet = api.getMarkedBoardSet();
        groups = allGroups
          .map((g) => ({ id: g.id, name: g.name, boards: g.boards.filter((b) => markedSet.has(b.file)) }))
          .filter((g) => g.boards.length > 0);
      }
      const flat = groups.flatMap((g) => g.boards);
      playData = { groups, flat, allGroups };
      return playData;
    }

    function currentPlayHash() {
      const m = /^#play-([0-9a-f]{12})/.exec(location.hash || '');
      return m ? m[1] : '';
    }

    let popMode = ''; // 'page' | 'board' | ''

    function closePop() {
      popMode = '';
      pop.classList.remove('on');
    }

    function currentContext() {
      const activeHash = currentPlayHash();
      const groups = playData ? playData.groups : [];
      const flat = playData ? playData.flat : [];
      const curBoard = flat.find((b) => b.hash === activeHash) || null;
      const curPage = (curBoard && groups.find((g) => g.id === curBoard.pageId)) || groups[0] || null;
      return { activeHash, groups, curPage, curBoard };
    }

    function goToBoard(board) {
      if (!board) return;
      closePop();
      const nextHash = '#play-' + board.hash;
      if (location.hash !== nextHash) {
        location.hash = nextHash;
      }
      setTimeout(() => syncPlayUI(false), 60);
    }

    function renderPop(mode) {
      const { activeHash, groups, curPage } = currentContext();
      const api = window.__yayiVerApi;
      const markedSet = api ? api.getMarkedBoardSet() : new Set();
      const isOnly = !!(api && api.isOnlyMarked());
      if (!groups.length) {
        pop.innerHTML = `<div style="padding:12px;font-size:12px;opacity:.68;text-align:center">${isOnly ? '当前版本暂无标记改动' : '暂无可切换内容'}</div>`;
        return;
      }
      pop.innerHTML = '';
      if (mode === 'page') {
        const isGlobalKit = (g) => /全局组件|全局配置|组件库|component|kit/i.test(`${g.name || ''} ${g.id || ''}`);
        const bizGroups = groups.filter((g) => !isGlobalKit(g));
        const kitGroups = groups.filter((g) => isGlobalKit(g));
        const appendPageItem = (g) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = '__yayi-play-item' + (curPage && g.id === curPage.id ? ' on' : '');
          item.style.paddingLeft = '10px';
          const mCnt = g.boards.filter((b) => markedSet.has(b.file)).length;
          const badgeHtml = mCnt > 0
            ? `<span class="__yayi-pg-ver-badge ${isOnly ? 'strong' : ''}" style="margin-left:auto">${isOnly ? `有改动 · ${mCnt}` : `改动 ${mCnt}`}</span>`
            : `<span style="opacity:.55;font-size:11px;margin-left:auto">${g.boards.length}</span>`;
          item.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(g.name)}</span>${badgeHtml}`;
          item.addEventListener('click', () => goToBoard(g.boards[0]));
          pop.appendChild(item);
        };
        bizGroups.forEach(appendPageItem);
        if (kitGroups.length && bizGroups.length) {
          const div = document.createElement('div');
          div.className = '__yayi-page-divider';
          div.textContent = '全局 / 公共组件';
          pop.appendChild(div);
        }
        kitGroups.forEach(appendPageItem);
        return;
      }
      const boards = curPage ? curPage.boards : [];
      if (!boards.length) {
        pop.innerHTML = '<div style="padding:12px;font-size:12px;opacity:.6;text-align:center">当前 Page 没有画板</div>';
        return;
      }
      boards.forEach((b) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = '__yayi-play-item' + (b.hash === activeHash ? ' on' : '');
        item.style.paddingLeft = '10px';
        const isM = markedSet.has(b.file);
        const bBadge = isM ? `<span class="__yayi-pg-ver-badge ${isOnly ? 'strong' : ''}" style="margin-left:auto">改动</span>` : '';
        item.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(b.title)}</span>${bBadge}`;
        item.addEventListener('click', () => goToBoard(b));
        pop.appendChild(item);
      });
    }

    function escHtml(s) {
      return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function mountPlayNavIntoBar() {
      const collapseBtn = document.querySelector('[data-testid="mega-collapse"]');
      const expandedName = document.querySelector('[data-testid="mega-expanded-name"]');
      if (collapseBtn && collapseBtn.parentElement) {
        const bar = collapseBtn.parentElement;
        nav.classList.remove('floating');
        // 复用左侧原有画板标题的位置，隐藏重复的静态标题，不挤压右侧操作按钮
        if (expandedName && expandedName.style.display !== 'none') {
          expandedName.style.display = 'none';
        }
        if (nav.parentElement !== bar || nav.previousElementSibling !== collapseBtn) {
          collapseBtn.insertAdjacentElement('afterend', nav);
        }
        return;
      }
      const anchor = document.querySelector('[data-testid="mega-export"]')
        || document.querySelector('[data-testid="baocut-preview-width"]')
        || document.querySelector('[data-testid="mega-fit"]');
      const bar = anchor && anchor.parentElement;
      if (bar) {
        nav.classList.remove('floating');
        if (nav.parentElement !== bar || nav.nextElementSibling !== anchor) {
          bar.insertBefore(nav, anchor);
        }
      } else {
        nav.classList.add('floating');
        if (nav.parentElement !== document.body) document.body.appendChild(nav);
      }
    }

    function positionPlayPop(anchorBtn) {
      const r = (anchorBtn || nav).getBoundingClientRect();
      const popW = pop.offsetWidth || 240;
      let left = r.left;
      if (left + popW > window.innerWidth - 10) left = r.right - popW;
      left = Math.max(10, Math.min(left, window.innerWidth - popW - 10));
      pop.style.left = Math.round(left) + 'px';
      pop.style.top = Math.round(r.bottom + 6) + 'px';
    }

    function isFullscreenPreviewMode() {
      if (!/^#play-/.test(location.hash || '')) return false;
      // 只要编辑工具栏 / 原生页面下拉在 DOM 里，说明当前处于编辑态，绝不展示全屏切页浮条
      if (document.getElementById('dc-toolbar-tools')) return false;
      if (document.querySelector('button[aria-label="Select"]')) return false;
      if (document.querySelector('[data-testid="dc-pages"]')) return false;
      return true;
    }

    async function syncPlayUI(forceReload) {
      const isPlay = isFullscreenPreviewMode();
      const handle = document.getElementById('__kit_handle');
      if (handle) handle.style.display = isPlay ? 'none' : '';
      if (!isPlay) {
        nav.classList.remove('on');
        closePop();
        return;
      }
      mountPlayNavIntoBar();
      if (!playData || forceReload) {
        try { await loadPlayData(forceReload); } catch (e) {}
      }
      // 异步读取后再次校验，防止读取期间已经退出全屏预览
      if (!isFullscreenPreviewMode()) {
        nav.classList.remove('on');
        closePop();
        return;
      }
      mountPlayNavIntoBar();
      const { curPage, curBoard } = currentContext();
      const pageEl = document.getElementById('__yayi_play_page');
      const boardEl = document.getElementById('__yayi_play_board');
      if (pageEl) pageEl.textContent = curPage ? curPage.name : 'Page';
      if (boardEl) boardEl.textContent = curBoard ? curBoard.title : '画板';
      const pageBoards = curPage ? curPage.boards : [];
      const prevBtn = nav.querySelector('[data-act="prev"]');
      const nextBtn = nav.querySelector('[data-act="next"]');
      if (prevBtn) prevBtn.disabled = pageBoards.length < 2;
      if (nextBtn) nextBtn.disabled = pageBoards.length < 2;
      const verBtn = document.getElementById('__yayi_play_ver_btn');
      const verLbl = document.getElementById('__yayi_play_ver_lbl');
      const verCnt = document.getElementById('__yayi_play_ver_cnt');
      const verApi = window.__yayiVerApi;
      if (verBtn && verApi) {
        const info = verApi.getSummary();
        if (verLbl) verLbl.textContent = info ? info.version : 'v1.0';
        if (verCnt) verCnt.textContent = String(info ? info.markedCount : 0);
        const active = !!verApi.isOnlyMarked();
        verBtn.style.background = active ? '#EEF2FF' : '';
        verBtn.style.color = active ? '#4F46E5' : '';
        if (verCnt) {
          verCnt.style.background = active ? '#4F46E5' : '';
          verCnt.style.color = active ? '#fff' : '';
        }
        const pinSep = document.getElementById('__yayi_play_pin_sep');
        const pinBtn = document.getElementById('__yayi_play_pins_btn');
        const pinLbl = document.getElementById('__yayi_play_pins_lbl');
        const drawerBtn = document.getElementById('__yayi_play_drawer_btn');
        const totalPins = typeof verApi.getTotalPinCount === 'function' ? verApi.getTotalPinCount() : 0;
        if (pinSep) pinSep.style.display = '';
        if (pinBtn) {
          pinBtn.style.display = '';
          const pinsOn = typeof verApi.isShowPins === 'function' ? verApi.isShowPins() : true;
          pinBtn.style.background = (pinsOn && totalPins > 0) ? '#EEF2FF' : '';
          pinBtn.style.color = (pinsOn && totalPins > 0) ? '#4F46E5' : '';
          if (pinLbl) pinLbl.textContent = tr('pins');
        }
        if (drawerBtn) {
          drawerBtn.style.display = '';
          const dOpen = typeof verApi.isPinDrawerOpen === 'function' ? verApi.isPinDrawerOpen() : false;
          drawerBtn.style.background = dOpen ? '#EEF2FF' : '';
          drawerBtn.style.color = dOpen ? '#4F46E5' : '';
          drawerBtn.textContent = tr('list');
        }
      }
      nav.classList.add('on');
      if (pop.classList.contains('on') && popMode) {
        renderPop(popMode);
        positionPlayPop(nav.querySelector(`[data-act="pick-${popMode}"]`));
      }
    }

    nav.addEventListener('click', async (e) => {
      const btn = e.target.closest && e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      if (act === 'toggle-ver-pop') {
        closePop();
        const api = window.__yayiVerApi;
        if (api && api.togglePopoverAt) {
          api.togglePopoverAt(btn, async () => {
            if (!isFullscreenPreviewMode()) return;
            await loadPlayData(true);
            if (!isFullscreenPreviewMode()) return;
            const flat = playData ? playData.flat : [];
            if (api.isOnlyMarked() && flat.length && !flat.some((b) => b.hash === currentPlayHash())) {
              goToBoard(flat[0]);
            } else {
              syncPlayUI(true);
            }
          });
        }
        return;
      }
      if (act === 'toggle-play-pins') {
        const api = window.__yayiVerApi;
        if (api && api.toggleShowPins) {
          api.toggleShowPins();
          syncPlayUI(false);
        }
        return;
      }
      if (act === 'toggle-play-drawer') {
        const api = window.__yayiVerApi;
        if (api && api.togglePinDrawer) {
          await api.togglePinDrawer();
          syncPlayUI(false);
        }
        return;
      }
      if (act === 'pick-page' || act === 'pick-board') {
        const mode = act === 'pick-page' ? 'page' : 'board';
        if (pop.classList.contains('on') && popMode === mode) {
          closePop();
        } else {
          await loadPlayData(true);
          popMode = mode;
          renderPop(mode);
          pop.classList.add('on');
          positionPlayPop(btn);
        }
        return;
      }
      if (!playData) await loadPlayData(true);
      const { activeHash, curPage } = currentContext();
      const boards = curPage ? curPage.boards : [];
      if (boards.length < 2) return;
      const curIdx = boards.findIndex((b) => b.hash === activeHash);
      const base = curIdx >= 0 ? curIdx : 0;
      const target = act === 'prev'
        ? boards[(base - 1 + boards.length) % boards.length]
        : boards[(base + 1) % boards.length];
      goToBoard(target);
    });

    document.addEventListener('mousedown', (e) => {
      if (!pop.classList.contains('on')) return;
      if (pop.contains(e.target) || nav.contains(e.target)) return;
      closePop();
    }, true);

    let lastKey = '';
    const checkPlayState = () => {
      const isPlay = isFullscreenPreviewMode();
      if (isPlay && (!nav.isConnected || nav.classList.contains('floating'))) {
        mountPlayNavIntoBar();
      }
      const key = (isPlay ? '1' : '0') + '|' + (location.hash || '');
      if (key === lastKey) return;
      lastKey = key;
      syncPlayUI(false);
    };

    // 编辑器可能用 history.replaceState / pushState 改 hash（不会触发 hashchange），这里一并拦截
    try {
      const origPush = history.pushState;
      const origReplace = history.replaceState;
      history.pushState = function () {
        const r = origPush.apply(this, arguments);
        setTimeout(checkPlayState, 0);
        return r;
      };
      history.replaceState = function () {
        const r = origReplace.apply(this, arguments);
        setTimeout(checkPlayState, 0);
        return r;
      };
    } catch (e) {}

    window.__yayiRefreshPlayUI = () => {
      if (isFullscreenPreviewMode()) syncPlayUI(false);
    };
    window.addEventListener('hashchange', checkPlayState);
    window.addEventListener('popstate', checkPlayState);
    new MutationObserver(checkPlayState).observe(document.body, { childList: true, subtree: true });
    setInterval(checkPlayState, 300);
    syncPlayUI(true);
  }

  // ------------------------------------------------- 版本改动标记、筛选与原生导出 HTML 融合
  function installVersionManager() {
    const ONLY_KEY = 'yayi-ver-only-marked-v1';
    const VIEW_KEY = 'yayi-ver-view-' + M[1];
    const initParams = new URLSearchParams(location.search || '');
    let pendingUrlVer = (initParams.get('yayiVer') || '').trim();
    let onlyMarked = false;
    try { onlyMarked = sessionStorage.getItem(ONLY_KEY) === '1'; } catch (e) {}
    const urlOnlyParam = initParams.get('yayiOnly');
    if (urlOnlyParam === '1' || urlOnlyParam === 'true') {
      onlyMarked = true;
      try { sessionStorage.setItem(ONLY_KEY, '1'); } catch (e) {}
    } else if (urlOnlyParam === '0' || urlOnlyParam === 'false') {
      onlyMarked = false;
      try { sessionStorage.setItem(ONLY_KEY, '0'); } catch (e) {}
    }

    function canEditVersions() {
      if (window.__baoyuHistory && window.__baoyuHistory.preview) return false;
      if (/\/v\/\d+\//.test(location.pathname)) return false;
      const s = window.__baoyuShare;
      if (!s || !s.role) return true;
      return s.role === 'editor' || s.role === 'owner' || s.role === 'admin';
    }

    let canvasData = null;
    let verState = null;
    let showNewVerForm = false;
    let editingVerId = '';
    let confirmDelVerId = '';
    let openVerMenuId = '';
    let saving = false;
    let pendingSave = false;
    let pinMode = false;
    let showPins = true;
    let activePinId = '';
    let pinDrawerOpen = false;
    let draggingPin = null;
    try { showPins = sessionStorage.getItem('yayi-ver-show-pins-v1') !== '0'; } catch (e) {}

    function escH(s) {
      return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function normalizeVersions(canvas) {
      const pages = Array.isArray(canvas.pages) ? canvas.pages : [];
      const pageIds = pages.map((p) => p.id).filter(Boolean);
      const raw = canvas.yayiVersions && typeof canvas.yayiVersions === 'object' ? canvas.yayiVersions : null;
      let list = raw && Array.isArray(raw.list) ? raw.list.map((v) => ({
        id: String(v.id || v.name || 'v1.0'),
        name: String(v.name || v.id || 'v1.0'),
        createdAt: v.createdAt || new Date().toISOString(),
        boards: Array.isArray(v.boards) ? Array.from(new Set(v.boards.filter(Boolean))) : [],
        newPages: Array.isArray(v.newPages) ? Array.from(new Set(v.newPages.filter(Boolean))) : [],
        removedNewPages: Array.isArray(v.removedNewPages) ? Array.from(new Set(v.removedNewPages.filter(Boolean))) : [],
        baselinePageIds: Array.isArray(v.baselinePageIds) ? v.baselinePageIds.slice() : pageIds.slice(),
        pins: Array.isArray(v.pins) ? v.pins
          .filter((p) => p && p.file && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
          .map((p) => ({
            id: String(p.id || ('pin_' + Math.random().toString(36).slice(2, 8))),
            file: String(p.file),
            x: Math.max(1, Math.min(99, Number(p.x))),
            y: Math.max(1, Math.min(99, Number(p.y))),
            elTag: String(p.elTag || ''),
            elText: String(p.elText || ''),
            selector: String(p.selector || ''),
            note: String(p.note || ''),
            ...(p.customPos ? { customPos: true } : {}),
          })) : [],
        snapshot: (v.snapshot && typeof v.snapshot === 'object' && Array.isArray(v.snapshot.boards)) ? {
          frozenAt: String(v.snapshot.frozenAt || ''),
          boards: v.snapshot.boards.filter((b) => b && b.file && b.path).map((b) => ({
            file: String(b.file),
            title: String(b.title || b.file.replace(/\.dc\.html$/i, '')),
            path: String(b.path),
            w: Number(b.w) || 1440,
            h: Number(b.h) || 960,
          })),
          pins: Array.isArray(v.snapshot.pins) ? v.snapshot.pins.map((p) => ({
            id: String(p.id || ''),
            file: String(p.file || ''),
            x: Number(p.x) || 50,
            y: Number(p.y) || 50,
            elTag: String(p.elTag || ''),
            elText: String(p.elText || ''),
            selector: String(p.selector || ''),
            note: String(p.note || ''),
            ...(p.customPos ? { customPos: true } : {}),
          })) : [],
        } : null,
      })) : [];
      if (!list.length) {
        list = [{
          id: 'v1.0',
          name: 'v1.0',
          createdAt: new Date().toISOString(),
          boards: [],
          newPages: [],
          removedNewPages: [],
          baselinePageIds: pageIds.slice(),
          pins: [],
        }];
      }
      let savedViewId = '';
      if (pendingUrlVer) {
        const hit = list.find((v) => v.id === pendingUrlVer || v.name === pendingUrlVer);
        if (hit) {
          savedViewId = hit.id;
          try { sessionStorage.setItem(VIEW_KEY, hit.id); } catch (e) {}
        }
        pendingUrlVer = '';
      } else if (!canEditVersions()) {
        try { savedViewId = sessionStorage.getItem(VIEW_KEY) || ''; } catch (e) {}
      }
      const curId = (savedViewId && list.some((v) => v.id === savedViewId))
        ? savedViewId
        : ((raw && raw.current && list.some((v) => v.id === raw.current)) ? raw.current : list[0].id);
      return { current: curId, list };
    }

    function activeVer() {
      if (!verState || !verState.list.length) return null;
      return verState.list.find((v) => v.id === verState.current) || verState.list[0];
    }

    function getEffectiveNewPageIds(ver, canvas) {
      if (!ver || !canvas) return new Set();
      const pages = Array.isArray(canvas.pages) ? canvas.pages : [];
      const base = new Set(ver.baselinePageIds || []);
      const removed = new Set(ver.removedNewPages || []);
      const out = new Set(ver.newPages || []);
      pages.forEach((p) => {
        if (p && p.id && !base.has(p.id) && !removed.has(p.id)) out.add(p.id);
      });
      return out;
    }

    function getMarkedBoardSet() {
      const ver = activeVer();
      if (!ver || !canvasData) return new Set();
      const set = new Set(ver.boards || []);
      const newPageIds = getEffectiveNewPageIds(ver, canvasData);
      if (newPageIds.size) {
        const boards = canvasData.boards || {};
        const firstId = (canvasData.pages && canvasData.pages[0] && canvasData.pages[0].id) || '';
        Object.keys(boards).forEach((file) => {
          const pid = boards[file]?.page || firstId;
          if (newPageIds.has(pid)) set.add(file);
        });
      }
      return set;
    }

    async function reloadCanvas(force) {
      if (force) cache.delete('project/canvas.json');
      const src = await getText('project/canvas.json');
      if (!src) return false;
      try {
        canvasData = JSON.parse(src);
        verState = normalizeVersions(canvasData);
        return true;
      } catch (e) {
        return false;
      }
    }

    async function persistVersions() {
      if (!verState || !canEditVersions()) return;
      if (saving) {
        pendingSave = true;
        return;
      }
      saving = true;
      try {
        do {
          pendingSave = false;
          cache.delete('project/canvas.json');
          const src = await getText('project/canvas.json');
          if (!src) break;
          const fresh = JSON.parse(src);
          fresh.yayiVersions = {
            current: verState.current,
            list: verState.list.map((v) => ({
              id: v.id,
              name: v.name,
              createdAt: v.createdAt,
              boards: v.boards,
              newPages: v.newPages,
              removedNewPages: v.removedNewPages || [],
              baselinePageIds: v.baselinePageIds,
              pins: Array.isArray(v.pins) ? v.pins.map((p) => ({
                id: p.id,
                file: p.file,
                x: p.x,
                y: p.y,
                elTag: p.elTag || '',
                elText: p.elText || '',
                selector: p.selector || '',
                note: p.note || '',
                ...(p.customPos ? { customPos: true } : {}),
              })) : [],
              ...(v.snapshot ? { snapshot: v.snapshot } : {}),
            })),
          };
          await pubVerify('project/canvas.json', JSON.stringify(fresh, null, 2) + '\n', { quiet: true });
          cache.delete('project/canvas.json');
          canvasData = fresh;
        } while (pendingSave);
      } catch (e) {
        if (e && e.status === 403) {
          toast('当前为只读/评论或历史预览状态，无法保存修改');
        } else {
          toast('保存版本标记失败：' + (e?.message || e));
        }
      } finally {
        saving = false;
      }
    }

    let verStrip = document.getElementById('__yayi_ver_strip');
    if (!verStrip) {
      verStrip = document.createElement('div');
      verStrip.id = '__yayi_ver_strip';
      verStrip.className = '__yayi-ver-strip';
      verStrip.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      verStrip.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      document.body.appendChild(verStrip);
    }

    let verBtn = document.getElementById('__yayi_ver_btn');
    if (!verBtn) {
      verBtn = document.createElement('button');
      verBtn.type = 'button';
      verBtn.id = '__yayi_ver_btn';
      verBtn.className = '__yayi-ver-btn';
      verBtn.title = 'Switch version or filter changes';
      verBtn.innerHTML = `<span id="__yayi_ver_lbl">v1.0</span><span class="__yayi-ver-cnt" id="__yayi_ver_cnt">0</span><svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" style="opacity:.55;flex:0 0 auto"><path d="M4.5 6.5L8 10l3.5-3.5"></path></svg>`;
      verBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      verBtn.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      verStrip.appendChild(verBtn);
    } else if (verBtn.parentElement !== verStrip) {
      verStrip.appendChild(verBtn);
    }

    let pinModeBtn = document.getElementById('__yayi_pin_mode_btn');
    if (!pinModeBtn) {
      pinModeBtn = document.createElement('button');
      pinModeBtn.type = 'button';
      pinModeBtn.id = '__yayi_pin_mode_btn';
      pinModeBtn.className = '__yayi-pin-tbtn';
      pinModeBtn.title = 'Click elements on artboards to drop change pins';
      pinModeBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5l4 4-3.5 3.5-1.5 3.5-2-2-3.5 3.5M6 6.5L2.5 8l3.5 1.5"></path></svg><span id="__yayi_pin_mode_lbl">Pin</span>`;
      pinModeBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      pinModeBtn.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      verStrip.appendChild(pinModeBtn);
    }

    let pinListBtn = document.getElementById('__yayi_pin_list_btn');
    if (!pinListBtn) {
      pinListBtn = document.createElement('button');
      pinListBtn.type = 'button';
      pinListBtn.id = '__yayi_pin_list_btn';
      pinListBtn.className = '__yayi-pin-tbtn';
      pinListBtn.title = 'View change pins & export PRD outline';
      pinListBtn.innerHTML = `<span id="__yayi_pin_list_lbl">${tr('changes')}</span><span class="__yayi-pin-tcnt" id="__yayi_pin_list_cnt">0</span>`;
      pinListBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      pinListBtn.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      verStrip.appendChild(pinListBtn);
    }

    let verPop = document.getElementById('__yayi_ver_pop');
    if (!verPop) {
      verPop = document.createElement('div');
      verPop.id = '__yayi_ver_pop';
      verPop.className = '__yayi-ver-pop';
      verPop.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      verPop.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      document.body.appendChild(verPop);
    }

    let onExternalChange = null;

    function mountVerBtn() {
      const pagesBtn = document.querySelector('[data-testid="dc-pages"]');
      const startCard = document.querySelector('.tb-card-start');
      const isPlay = /^#play-/.test(location.hash || '') && !pagesBtn;
      if (isPlay || !pagesBtn || !startCard) {
        verStrip.classList.remove('on');
        verBtn.classList.remove('on');
        if (pinMode) setPinMode(false);
        if (startCard && startCard.dataset.yayiShifted) {
          startCard.style.marginLeft = '';
          delete startCard.dataset.yayiShifted;
        }
        return;
      }
      // 编辑态：把版本+改动钉胶囊放到页面下拉最左侧（通过给 .tb-card-start 留出左侧间距，不侵入 React DOM）
      const editable = canEditVersions();
      const ver = activeVer();
      const pinCnt = (ver && Array.isArray(ver.pins)) ? ver.pins.length : 0;
      pinModeBtn.style.display = editable ? 'inline-flex' : 'none';
      pinListBtn.style.display = 'inline-flex';
      verStrip.classList.add('on');
      verBtn.classList.add('on');
      const r = startCard.getBoundingClientRect();
      if (r.height > 0) {
        const cs = getComputedStyle(startCard);
        verStrip.style.height = Math.round(r.height) + 'px';
        verStrip.style.left = '12px';
        verStrip.style.top = Math.round(r.top) + 'px';
        if (cs.borderRadius && cs.borderRadius !== '0px') verStrip.style.borderRadius = cs.borderRadius;
        if (cs.boxShadow && cs.boxShadow !== 'none') verStrip.style.boxShadow = cs.boxShadow;
        if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') verStrip.style.backgroundColor = cs.backgroundColor;
      }
      const stripW = verStrip.offsetWidth || verBtn.offsetWidth || 86;
      const desiredMargin = (12 + stripW + 8) + 'px';
      if (startCard.style.marginLeft !== desiredMargin) {
        startCard.style.marginLeft = desiredMargin;
        startCard.dataset.yayiShifted = '1';
      }
    }

    function updateVerBtnLabel() {
      const ver = activeVer();
      const cnt = getMarkedBoardSet().size;
      const pinCnt = (ver && Array.isArray(ver.pins)) ? ver.pins.length : 0;
      const lbl = document.getElementById('__yayi_ver_lbl');
      const cntEl = document.getElementById('__yayi_ver_cnt');
      const pinCntEl = document.getElementById('__yayi_pin_list_cnt');
      const pinModeLbl = document.getElementById('__yayi_pin_mode_lbl');
      const pinListLbl = document.getElementById('__yayi_pin_list_lbl');
      if (lbl) lbl.textContent = ver ? ver.name : 'v1.0';
      if (cntEl) cntEl.textContent = String(cnt);
      if (pinCntEl) pinCntEl.textContent = String(pinCnt);
      if (pinModeLbl) pinModeLbl.textContent = tr('pin');
      if (pinListLbl) pinListLbl.textContent = tr('changes');
      const bannerSpan = pinBanner && pinBanner.querySelector('span');
      const bannerBtn = pinBanner && pinBanner.querySelector('#__yayi_pin_exit');
      if (bannerSpan) bannerSpan.textContent = tr('pinBanner');
      if (bannerBtn) bannerBtn.textContent = tr('done');
      verBtn.classList.toggle('filtering', !!onlyMarked);
      pinModeBtn.classList.toggle('on', !!pinMode);
      pinListBtn.classList.toggle('on', !!pinDrawerOpen);
    }

    function positionVerPop(anchorEl) {
      const r = (anchorEl || verBtn).getBoundingClientRect();
      const w = verPop.offsetWidth || 304;
      let left = r.left;
      if (left + w > window.innerWidth - 10) left = window.innerWidth - w - 10;
      verPop.style.left = Math.max(10, Math.round(left)) + 'px';
      verPop.style.top = Math.round(r.bottom + 6) + 'px';
    }

    let verOverlay = document.getElementById('__yayi_ver_overlay');
    if (!verOverlay) {
      verOverlay = document.createElement('div');
      verOverlay.id = '__yayi_ver_overlay';
      verOverlay.className = '__yayi-ver-overlay';
      document.body.appendChild(verOverlay);
    }
    const pinMap = new Map(); // file -> flag button
    const cpinMap = new Map(); // pin.id -> change pin button

    // ----------------------------------------- 版本级画板内改动钉（元素角落吸附 + 清单 + AI 联动）
    let pinShield = document.getElementById('__yayi_pin_shield');
    if (!pinShield) {
      pinShield = document.createElement('div');
      pinShield.id = '__yayi_pin_shield';
      pinShield.className = '__yayi-pin-shield';
      document.body.appendChild(pinShield);
    }

    let pinBanner = document.getElementById('__yayi_pin_banner');
    if (!pinBanner) {
      pinBanner = document.createElement('div');
      pinBanner.id = '__yayi_pin_banner';
      pinBanner.className = '__yayi-pin-banner';
      pinBanner.innerHTML = `<span>🎯 Pin mode: click any element on an artboard to drop a change pin (Esc to exit)</span><button type="button" id="__yayi_pin_exit">Done</button>`;
      pinBanner.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      pinBanner.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      document.body.appendChild(pinBanner);
    }

    let pinHoverBox = document.getElementById('__yayi_pin_hbox');
    if (!pinHoverBox) {
      pinHoverBox = document.createElement('div');
      pinHoverBox.id = '__yayi_pin_hbox';
      pinHoverBox.className = '__yayi-pin-hbox';
      pinHoverBox.innerHTML = `<div class="__yayi-pin-ghost" id="__yayi_pin_ghost">+</div>`;
      document.body.appendChild(pinHoverBox);
    }

    let cpinPop = document.getElementById('__yayi_cpin_pop');
    if (!cpinPop) {
      cpinPop = document.createElement('div');
      cpinPop.id = '__yayi_cpin_pop';
      cpinPop.className = '__yayi-cpin-pop';
      cpinPop.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      cpinPop.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      document.body.appendChild(cpinPop);
    }

    let cpinDrawer = document.getElementById('__yayi_cpin_drawer');
    if (!cpinDrawer) {
      cpinDrawer = document.createElement('div');
      cpinDrawer.id = '__yayi_cpin_drawer';
      cpinDrawer.className = '__yayi-cpin-drawer';
      cpinDrawer.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      cpinDrawer.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      document.body.appendChild(cpinDrawer);
    }

    function copyTextSafe(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).catch(() => {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch (e) {}
          ta.remove();
        });
      }
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      ta.remove();
      return Promise.resolve();
    }

    function boardDisplayTitle(file) {
      const b = canvasData && canvasData.boards && canvasData.boards[file];
      return (b && b.title) || String(file || '').replace(/\.dc\.html$/i, '');
    }

    function buildShortSelector(el) {
      if (!el || el.nodeType !== 1) return '';
      const parts = [];
      let cur = el;
      let depth = 0;
      while (cur && cur.nodeType === 1 && depth < 3) {
        const tag = (cur.tagName || '').toLowerCase();
        if (!tag || tag === 'html' || tag === 'body') break;
        if (cur.id && /^[A-Za-z_][\w-]{0,30}$/.test(cur.id)) {
          parts.unshift('#' + cur.id);
          break;
        }
        let seg = tag;
        const cls = typeof cur.className === 'string'
          ? cur.className.trim().split(/\s+/).filter((c) => c && c.length <= 28 && !/^(hover|active|focus)/.test(c)).slice(0, 2)
          : [];
        if (cls.length) seg += '.' + cls.join('.');
        const parent = cur.parentElement;
        if (parent) {
          const same = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
          if (same.length > 1) seg += `:nth-of-type(${same.indexOf(cur) + 1})`;
        }
        parts.unshift(seg);
        cur = parent;
        depth++;
      }
      return parts.join(' > ');
    }

    function extractElLabel(el) {
      if (!el || el.nodeType !== 1) return '';
      const raw = (el.getAttribute('aria-label')
        || el.getAttribute('placeholder')
        || el.getAttribute('title')
        || el.getAttribute('alt')
        || el.innerText
        || el.textContent
        || '').replace(/\s+/g, ' ').trim();
      if (!raw) return (el.tagName || '').toLowerCase();
      return raw.length > 36 ? raw.slice(0, 36) + '…' : raw;
    }

    function pickElementAt(clientX, clientY) {
      const frames = Array.from(document.querySelectorAll('[data-testid^="mega-artboard-frame-"]'));
      let hitFrame = null;
      let hitFile = '';
      let hitRect = null;
      for (let i = frames.length - 1; i >= 0; i--) {
        const f = frames[i];
        const r = f.getBoundingClientRect();
        if (r.width < 20 || r.height < 12) continue;
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          hitFrame = f;
          hitFile = (f.getAttribute('data-testid') || '').replace(/^mega-artboard-frame-/, '');
          hitRect = r;
          break;
        }
      }
      if (!hitFrame || !hitFile || !hitRect) return null;

      // 默认兜底：直接落在鼠标点
      let res = {
        file: hitFile,
        frame: hitFrame,
        x: Math.max(1, Math.min(99, Number((((clientX - hitRect.left) / hitRect.width) * 100).toFixed(2)))),
        y: Math.max(1, Math.min(99, Number((((clientY - hitRect.top) / hitRect.height) * 100).toFixed(2)))),
        box: null,
        elTag: '',
        elText: '',
        selector: '',
      };

      const ifr = hitFrame.querySelector('iframe');
      if (ifr) {
        try {
          const doc = ifr.contentDocument;
          const ir = ifr.getBoundingClientRect();
          if (doc && ir.width > 10 && ir.height > 10) {
            const ow = ifr.offsetWidth || ir.width;
            const oh = ifr.offsetHeight || ir.height;
            const sx = ir.width / ow;
            const sy = ir.height / oh;
            const lx = (clientX - ir.left) / sx;
            const ly = (clientY - ir.top) / sy;
            let el = doc.elementFromPoint(lx, ly);
            if (el && el.nodeType === 1) {
              const tag = (el.tagName || '').toLowerCase();
              const er = el.getBoundingClientRect();
              const tooBig = tag === 'html' || tag === 'body' || el.id === '__k'
                || (er.width >= ow * 0.86 && er.height >= oh * 0.86);
              if (!tooBig && er.width >= 6 && er.height >= 6) {
                const screenLeft = ir.left + er.left * sx;
                const screenTop = ir.top + er.top * sy;
                const screenW = er.width * sx;
                const screenH = er.height * sy;
                const cornerX = screenLeft + screenW;
                const cornerY = screenTop;
                res.x = Math.max(1, Math.min(99, Number((((cornerX - hitRect.left) / hitRect.width) * 100).toFixed(2))));
                res.y = Math.max(1, Math.min(99, Number((((cornerY - hitRect.top) / hitRect.height) * 100).toFixed(2))));
                res.box = { left: screenLeft, top: screenTop, width: screenW, height: screenH };
                res.elTag = tag;
                res.elText = extractElLabel(el);
                res.selector = buildShortSelector(el);
              }
            }
          }
        } catch (e) {}
      }
      return res;
    }

    function setPinMode(next) {
      const editable = canEditVersions();
      pinMode = editable ? !!next : false;
      pinShield.classList.toggle('on', pinMode);
      pinBanner.classList.toggle('on', pinMode);
      if (!pinMode) {
        pinHoverBox.classList.remove('on');
      } else {
        showPins = true;
        try { sessionStorage.setItem('yayi-ver-show-pins-v1', '1'); } catch (e) {}
        closePinPop();
        verPop.classList.remove('on');
      }
      updateVerBtnLabel();
      applyCanvasVisuals();
    }

    function closePinPop() {
      activePinId = '';
      cpinPop.classList.remove('on');
      if (pinDrawerOpen) renderPinDrawer();
    }

    function openPinPop(pinId, anchorX, anchorY) {
      const ver = activeVer();
      if (!ver || !Array.isArray(ver.pins)) return;
      const idx = ver.pins.findIndex((p) => p.id === pinId);
      if (idx < 0) return;
      const pin = ver.pins[idx];
      activePinId = pin.id;
      const editable = canEditVersions();
      const label = pin.elText || pin.elTag || boardDisplayTitle(pin.file);

      cpinPop.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <div style="display:flex;align-items:center;gap:6px;min-width:0">
            <span class="__yayi-cpin-dnum ${pin.note.trim() ? '' : 'draft'}" style="margin-top:0">${idx + 1}</span>
            <span style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escH(label)}">${escH(label)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex:0 0 auto">
            ${editable ? `<button type="button" id="__yayi_cpin_del" class="__yayi-ver-ibtn del" title="Delete pin"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5l.6 8.5h4.8l.6-8.5"></path></svg></button>` : ''}
            <button type="button" id="__yayi_cpin_cls" class="__yayi-ver-ibtn" title="Close"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"></path></svg></button>
          </div>
        </div>
        ${editable
          ? `<textarea id="__yayi_cpin_ta" placeholder="${escH(tr('notePh'))}">${escH(pin.note || '')}</textarea>
             <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px">
               <span style="font-size:11px;opacity:.58">${escH(tr('saveHint'))}</span>
               <button type="button" id="__yayi_cpin_save" class="__yayi-ver-sbtn pri">${escH(tr('save'))}</button>
             </div>`
          : `<div style="font-size:12.5px;line-height:1.55;white-space:pre-wrap">${pin.note.trim() ? escH(pin.note) : `<span style="opacity:.55">${escH(tr('pendingAi'))}</span>`}</div>`
        }
      `;

      cpinPop.classList.add('on');
      const popW = cpinPop.offsetWidth || 276;
      const popH = cpinPop.offsetHeight || 150;
      let left = (anchorX != null ? anchorX + 16 : window.innerWidth / 2 - popW / 2);
      let top = (anchorY != null ? anchorY - 12 : 96);
      if (left + popW > window.innerWidth - 12) left = Math.max(12, (anchorX != null ? anchorX - popW - 16 : window.innerWidth - popW - 12));
      if (top + popH > window.innerHeight - 12) top = Math.max(60, window.innerHeight - popH - 12);
      if (top < 60) top = 60;
      cpinPop.style.left = Math.round(left) + 'px';
      cpinPop.style.top = Math.round(top) + 'px';

      const clsBtn = cpinPop.querySelector('#__yayi_cpin_cls');
      if (clsBtn) clsBtn.addEventListener('click', () => closePinPop());

      const delBtn = cpinPop.querySelector('#__yayi_cpin_del');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          ver.pins = (ver.pins || []).filter((p) => p.id !== pin.id);
          closePinPop();
          syncAll();
          toast('已删除改动钉');
          await persistVersions();
        });
      }

      const ta = cpinPop.querySelector('#__yayi_cpin_ta');
      const saveBtn = cpinPop.querySelector('#__yayi_cpin_save');
      if (ta && saveBtn) {
        const doSave = async () => {
          pin.note = String(ta.value || '').trim();
          closePinPop();
          syncAll();
          await persistVersions();
        };
        saveBtn.addEventListener('click', doSave);
        ta.addEventListener('keydown', (ev) => {
          if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
            ev.preventDefault();
            doSave();
          } else if (ev.key === 'Escape') {
            ev.preventDefault();
            closePinPop();
          }
        });
        setTimeout(() => { try { ta.focus(); } catch (e) {} }, 10);
      }

      if (pinDrawerOpen) renderPinDrawer();
    }

    function buildAiFillPrompt() {
      const ver = activeVer();
      if (!ver) return '';
      const pins = Array.isArray(ver.pins) ? ver.pins : [];
      const empties = pins.map((p, i) => ({ p, num: i + 1 })).filter(({ p }) => !p.note.trim());
      const lines = [
        `请帮我为当前设计版本「${ver.name}」（version id: ${ver.id}）中未填写描述的改动钉补全简短说明（每条 15~35 字，直接写改了什么，并直接写回 project/canvas.json 对应 pin.note）：`,
        '',
      ];
      empties.forEach(({ p, num }) => {
        const bTitle = boardDisplayTitle(p.file);
        const anchor = [p.elText ? `元素文案「${p.elText}」` : '', p.selector ? `选择器 \`${p.selector}\`` : '', `坐标 (${p.x}%, ${p.y}%)`].filter(Boolean).join('，');
        lines.push(`- 钉 #${num}（id: ${p.id}）｜画板：${bTitle}（${p.file}）｜${anchor}`);
      });
      return lines.join('\n');
    }

    function buildPrdOutlineMarkdown() {
      const ver = activeVer();
      if (!ver) return '';
      const pins = Array.isArray(ver.pins) ? ver.pins : [];
      const boardsMap = (canvasData && canvasData.boards) || {};
      const pages = (canvasData && Array.isArray(canvasData.pages)) ? canvasData.pages : [];
      const pageNameById = new Map(pages.map((pg) => [pg.id, pg.name || pg.id]));
      const firstPageId = (pages[0] && pages[0].id) || '';

      const byBoard = new Map();
      pins.forEach((p, i) => {
        if (!byBoard.has(p.file)) byBoard.set(p.file, []);
        byBoard.get(p.file).push({ p, num: i + 1 });
      });

      const lines = [`## ${ver.name} 迭代改动清单（共 ${pins.length} 处）`, ''];
      byBoard.forEach((items, file) => {
        const pid = (boardsMap[file] && boardsMap[file].page) || firstPageId;
        const pName = pageNameById.get(pid) || '';
        const bTitle = boardDisplayTitle(file);
        lines.push(`### ${pName ? `${pName} / ` : ''}${bTitle}`);
        items.forEach(({ p, num }) => {
          const anchor = p.elText ? `**${p.elText}**：` : '';
          const desc = p.note.trim() || '（待补充说明）';
          lines.push(`${num}. ${anchor}${desc}`);
        });
        lines.push('');
      });
      return lines.join('\n').trim();
    }

    function renderPinDrawer() {
      if (!pinDrawerOpen) {
        cpinDrawer.classList.remove('on');
        return;
      }
      const ver = activeVer();
      const pins = (ver && Array.isArray(ver.pins)) ? ver.pins : [];
      const editable = canEditVersions();
      const emptyCount = pins.filter((p) => !p.note.trim()).length;

      const byBoard = new Map();
      pins.forEach((p, idx) => {
        if (!byBoard.has(p.file)) byBoard.set(p.file, []);
        byBoard.get(p.file).push({ p, idx });
      });

      let listHtml = '';
      if (!pins.length) {
        listHtml = `<div style="padding:28px 12px;text-align:center;font-size:12px;opacity:.6;line-height:1.6">${editable ? tr('noPinsEdit') : tr('noPinsRead')}</div>`;
      } else {
        byBoard.forEach((items, file) => {
          listHtml += `<div class="__yayi-cpin-dgrp" title="${escH(file)}">${escH(boardDisplayTitle(file))}</div>`;
          items.forEach(({ p, idx }) => {
            const isDraft = !p.note.trim();
            const isOn = activePinId === p.id;
            const label = p.elText || p.elTag || 'Artboard pin';
            listHtml += `
              <div class="__yayi-cpin-drow ${isOn ? 'on' : ''}" data-cpin-row="${escH(p.id)}">
                <span class="__yayi-cpin-dnum ${isDraft ? 'draft' : ''}">${idx + 1}</span>
                <div style="flex:1;min-width:0">
                  <div style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escH(label)}</div>
                  <div style="font-size:11.5px;margin-top:2px;line-height:1.45;opacity:${isDraft ? '.55' : '.82'};${isDraft ? 'font-style:italic' : ''}">${isDraft ? escH(tr('pendingAi')) : escH(p.note)}</div>
                </div>
              </div>
            `;
          });
        });
      }

      const eyeSvg = showPins
        ? '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z"></path><circle cx="8" cy="8" r="1.8"></circle></svg>'
        : '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l12 12M6.7 6.7a1.8 1.8 0 0 0 2.6 2.6M4.3 4.8C2.6 5.9 1.5 8 1.5 8s2.4 4 6.5 4c1.3 0 2.5-.3 3.5-.9M11.7 11.2c1.7-1.1 2.8-3.2 2.8-3.2s-2.4-4-6.5-4c-.6 0-1.2.1-1.7.2"></path></svg>';
      const sparkSvg = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.8l1.3 3.7L13 6.8l-3.7 1.3L8 11.8 6.7 8.1 3 6.8l3.7-1.3L8 1.8zM12.5 11.2l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5.5-1.3z"></path></svg>';
      const clipSvg = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="8" height="11" rx="1.5"></rect><path d="M6 3V2h4v1M6.5 7h3M6.5 10h3"></path></svg>';

      cpinDrawer.innerHTML = `
        <div class="__yayi-cpin-dhd">
          <div style="display:flex;align-items:center;gap:6px;min-width:0">
            <span style="font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escH(ver ? ver.name : 'v1.0')} ${escH(tr('changes'))}</span>
            <span class="__yayi-ver-cnt">${pins.length}</span>
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex:0 0 auto">
            <button type="button" id="__yayi_cpin_eye" class="__yayi-ver-ibtn" title="${escH(showPins ? tr('hidePins') : tr('showPins'))}">${eyeSvg}</button>
            <button type="button" id="__yayi_cpin_dcls" class="__yayi-ver-ibtn" title="${escH(tr('close'))}"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"></path></svg></button>
          </div>
        </div>
        <div class="__yayi-cpin-dlist">${listHtml}</div>
        <div class="__yayi-cpin-dft">
          ${editable && emptyCount > 0 ? `<button type="button" id="__yayi_cpin_ai" class="__yayi-cpin-actbtn pri">${sparkSvg}<span>${escH(tr('aiFill'))} (${emptyCount})</span></button>` : ''}
          ${pins.length > 0 ? `<button type="button" id="__yayi_cpin_prd" class="__yayi-cpin-actbtn">${clipSvg}<span>${escH(tr('copyPrd'))}</span></button>` : ''}
        </div>
      `;
      cpinDrawer.classList.add('on');

      const eyeBtn = cpinDrawer.querySelector('#__yayi_cpin_eye');
      if (eyeBtn) eyeBtn.addEventListener('click', () => {
        showPins = !showPins;
        try { sessionStorage.setItem('yayi-ver-show-pins-v1', showPins ? '1' : '0'); } catch (e) {}
        if (!showPins) closePinPop();
        applyCanvasVisuals();
        renderPinDrawer();
      });

      const dcls = cpinDrawer.querySelector('#__yayi_cpin_dcls');
      if (dcls) dcls.addEventListener('click', () => {
        pinDrawerOpen = false;
        cpinDrawer.classList.remove('on');
        updateVerBtnLabel();
      });

      const aiBtn = cpinDrawer.querySelector('#__yayi_cpin_ai');
      if (aiBtn) aiBtn.addEventListener('click', () => {
        const promptText = buildAiFillPrompt();
        copyTextSafe(promptText).then(() => toast('已复制 AI 补全指令，直接发给 AI 即可自动写回描述'));
      });

      const prdBtn = cpinDrawer.querySelector('#__yayi_cpin_prd');
      if (prdBtn) prdBtn.addEventListener('click', () => {
        const md = buildPrdOutlineMarkdown();
        copyTextSafe(md).then(() => toast('已复制 PRD 改动提纲（Markdown）'));
      });

      cpinDrawer.querySelectorAll('[data-cpin-row]').forEach((row) => {
        row.addEventListener('click', async () => {
          const pid = row.getAttribute('data-cpin-row');
          if (!pid) return;
          showPins = true;
          try { sessionStorage.setItem('yayi-ver-show-pins-v1', '1'); } catch (e) {}
          const curV = activeVer();
          const targetPin = curV && Array.isArray(curV.pins) ? curV.pins.find((x) => x.id === pid) : null;
          if (!targetPin) return;

          const openAtPin = () => {
            applyCanvasVisuals();
            const btn = cpinMap.get(pid);
            if (btn && btn.style.display !== 'none') {
              const br = btn.getBoundingClientRect();
              openPinPop(pid, br.left + br.width / 2, br.top + br.height / 2);
            } else {
              openPinPop(pid, window.innerWidth - 340, 120);
            }
          };

          const isPlayNow = /^#play-/.test(location.hash || '') && !document.querySelector('[data-testid="dc-pages"]');
          if (isPlayNow && targetPin.file) {
            const wantHash = '#play-' + stableAnchorHash(targetPin.file);
            if (location.hash !== wantHash) {
              location.hash = wantHash;
              try { window.dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) {}
              setTimeout(() => {
                if (typeof window.__yayiRefreshPlayUI === 'function') window.__yayiRefreshPlayUI();
              }, 60);
              setTimeout(openAtPin, 260);
              return;
            }
            openAtPin();
            return;
          }

          // 画布态：若该改动点在别的页面，自动切过去再弹出气泡
          if (targetPin.file && canvasData && canvasData.boards) {
            const pages = Array.isArray(canvasData.pages) ? canvasData.pages : [];
            const firstId = (pages[0] && pages[0].id) || '';
            const pidOfBoard = (canvasData.boards[targetPin.file] && canvasData.boards[targetPin.file].page) || firstId;
            const pg = pages.find((p) => p && p.id === pidOfBoard);
            const curPageName = (document.querySelector('[data-dc-page-name]')?.textContent || '').trim();
            if (pg && pg.name && curPageName !== pg.name) {
              try { await switchPage(pg.name); } catch (e) {}
              setTimeout(openAtPin, 220);
              return;
            }
          }
          openAtPin();
        });
      });
    }

    pinBanner.querySelector('#__yayi_pin_exit')?.addEventListener('click', () => setPinMode(false));
    pinModeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setPinMode(!pinMode);
    });
    pinListBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      pinDrawerOpen = !pinDrawerOpen;
      if (pinDrawerOpen) await reloadCanvas(true);
      updateVerBtnLabel();
      renderPinDrawer();
    });

    pinShield.addEventListener('mousemove', (e) => {
      if (!pinMode) return;
      const hit = pickElementAt(e.clientX, e.clientY);
      const ver = activeVer();
      const nextNum = ((ver && Array.isArray(ver.pins)) ? ver.pins.length : 0) + 1;
      const ghost = document.getElementById('__yayi_pin_ghost');
      if (ghost) ghost.textContent = String(nextNum);
      if (hit && hit.box) {
        pinHoverBox.style.left = Math.round(hit.box.left - 2) + 'px';
        pinHoverBox.style.top = Math.round(hit.box.top - 2) + 'px';
        pinHoverBox.style.width = Math.round(hit.box.width + 4) + 'px';
        pinHoverBox.style.height = Math.round(hit.box.height + 4) + 'px';
        pinHoverBox.classList.add('on');
      } else {
        pinHoverBox.classList.remove('on');
      }
    });

    pinShield.addEventListener('mouseleave', () => {
      pinHoverBox.classList.remove('on');
    });

    pinShield.addEventListener('click', async (e) => {
      if (!pinMode || !canEditVersions()) return;
      e.preventDefault();
      e.stopPropagation();
      const hit = pickElementAt(e.clientX, e.clientY);
      if (!hit) {
        toast('请点击画板内的元素或位置');
        return;
      }
      if (!canvasData) await reloadCanvas(true);
      const ver = activeVer();
      if (!ver) return;
      if (!Array.isArray(ver.pins)) ver.pins = [];
      const newPin = {
        id: 'pin_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        file: hit.file,
        x: hit.x,
        y: hit.y,
        elTag: hit.elTag || '',
        elText: hit.elText || '',
        selector: hit.selector || '',
        note: '',
      };
      ver.pins.push(newPin);
      // 自动将该画板标记为当前版本改动，保持旗帜、筛选、导出一致
      if (!Array.isArray(ver.boards)) ver.boards = [];
      if (!ver.boards.includes(hit.file)) ver.boards.push(hit.file);
      syncAll();
      toast(`已落钉 #${ver.pins.length}${hit.elText ? `（${hit.elText}）` : ''}，可继续点选或按 Esc 退出`);
      await persistVersions();
    });

    function exitFullscreenPlay() {
      if (!/^#play-/.test(location.hash || '') || document.querySelector('[data-testid="dc-pages"]')) return false;
      const backBtn = document.querySelector('[data-testid="mega-collapse"]');
      if (backBtn) {
        backBtn.click();
        return true;
      }
      location.hash = '';
      return true;
    }

    const escBoundDocs = new WeakSet();
    function bindPlayIframeEsc(ifr) {
      if (!ifr) return;
      try {
        const doc = ifr.contentDocument;
        if (!doc || escBoundDocs.has(doc)) return;
        escBoundDocs.add(doc);
        doc.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Escape') return;
          if (snapModal && snapModal.classList.contains('on')) { closeSnapshotViewer(); return; }
          if (cpinPop && cpinPop.classList.contains('on')) { closePinPop(); return; }
          if (verPop && verPop.classList.contains('on')) { verPop.classList.remove('on'); return; }
          const pp = document.getElementById('__yayi_play_pop');
          if (pp && pp.classList.contains('on')) { pp.classList.remove('on'); return; }
          exitFullscreenPlay();
        });
      } catch (e) {}
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (snapModal.classList.contains('on')) closeSnapshotViewer();
        else if (pinMode) setPinMode(false);
        else if (cpinPop.classList.contains('on')) closePinPop();
        else if (verPop.classList.contains('on')) { verPop.classList.remove('on'); editingVerId = ''; confirmDelVerId = ''; }
        else {
          const pp = document.getElementById('__yayi_play_pop');
          if (pp && pp.classList.contains('on')) pp.classList.remove('on');
          else exitFullscreenPlay();
        }
      }
    });

    document.addEventListener('mousedown', (e) => {
      if (!cpinPop.classList.contains('on')) return;
      if (cpinPop.contains(e.target)) return;
      if (e.target.closest && (e.target.closest('.__yayi-cpin') || e.target.closest('.__yayi-cpin-drawer'))) return;
      closePinPop();
    }, true);

    window.addEventListener('mousemove', (e) => {
      if (!draggingPin) return;
      const dx = e.clientX - draggingPin.startX;
      const dy = e.clientY - draggingPin.startY;
      if (!draggingPin.moved && Math.hypot(dx, dy) > 4) draggingPin.moved = true;
      if (!draggingPin.moved) return;
      const escFile = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(draggingPin.pin.file) : draggingPin.pin.file.replace(/"/g, '\\"');
      const frame = document.querySelector(`[data-testid="mega-artboard-frame-${escFile}"]`);
      if (!frame) return;
      const r = frame.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      draggingPin.pin.x = Math.max(1, Math.min(99, Number((((e.clientX - r.left) / r.width) * 100).toFixed(2))));
      draggingPin.pin.y = Math.max(1, Math.min(99, Number((((e.clientY - r.top) / r.height) * 100).toFixed(2))));
      applyCanvasVisuals();
    });

    window.addEventListener('mouseup', async () => {
      if (!draggingPin) return;
      const cur = draggingPin;
      draggingPin = null;
      if (cur.moved) {
        cur.pin.customPos = true;
        delete cur.pin._playElCache;
        await persistVersions();
      } else {
        const br = cur.btn.getBoundingClientRect();
        openPinPop(cur.pin.id, br.left + br.width / 2, br.top + br.height / 2);
      }
    });

    async function toggleBoardMarked(file) {
      if (!canEditVersions()) return;
      if (!canvasData) await reloadCanvas(true);
      const ver = activeVer();
      if (!ver || !file) return;
      const marked = getMarkedBoardSet();
      const set = new Set(ver.boards || []);
      if (marked.has(file)) {
        set.delete(file);
        // 如果该画板因为所属 Page 是「新增页」而被纳入，取消单个画板时不再强制整页新增，改为保留该页其余画板
        const b = (canvasData.boards || {})[file];
        const firstId = (canvasData.pages && canvasData.pages[0] && canvasData.pages[0].id) || '';
        const pid = (b && b.page) || firstId;
        const newPgs = getEffectiveNewPageIds(ver, canvasData);
        if (pid && newPgs.has(pid)) {
          ver.newPages = (ver.newPages || []).filter((x) => x !== pid);
          if (!ver.removedNewPages) ver.removedNewPages = [];
          if (!ver.removedNewPages.includes(pid)) ver.removedNewPages.push(pid);
          Object.keys(canvasData.boards || {}).forEach((f) => {
            if (f !== file && (((canvasData.boards[f] && canvasData.boards[f].page) || firstId) === pid)) {
              set.add(f);
            }
          });
        }
      } else {
        set.add(file);
      }
      ver.boards = Array.from(set);
      syncAll();
      await persistVersions();
    }

    function syncInlineSnapshots(ver, isPlay) {
      const hasSnap = !!(onlyMarked && ver && ver.snapshot && Array.isArray(ver.snapshot.boards) && ver.snapshot.boards.length > 0);
      const snapByFile = new Map();
      if (hasSnap) {
        ver.snapshot.boards.forEach((b) => {
          if (b && b.file && b.path) snapByFile.set(b.file, b);
        });
      }
      const verKey = hasSnap ? `${ver.id}@${ver.snapshot.frozenAt || ''}` : '';

      // 1) 画布态：原地覆盖在 mega-artboard-frame-* 上
      document.querySelectorAll('[data-testid^="mega-artboard-frame-"]').forEach((frame) => {
        const file = (frame.getAttribute('data-testid') || '').replace(/^mega-artboard-frame-/, '');
        const existing = frame.querySelector(':scope > iframe.__yayi-snap-inline-ifr');
        const sb = (!isPlay && file) ? snapByFile.get(file) : null;
        if (!sb) {
          if (existing) existing.remove();
          return;
        }
        const key = verKey + '|' + sb.path;
        if (existing && existing.dataset.snapKey === key) return;
        const ifr = existing || document.createElement('iframe');
        ifr.className = '__yayi-snap-inline-ifr';
        ifr.dataset.snapKey = key;
        ifr.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;z-index:4;background:#fff;pointer-events:none';
        if (!existing) frame.appendChild(ifr);
        cache.delete(sb.path);
        getText(sb.path).then((html) => {
          if (ifr.isConnected && ifr.dataset.snapKey === key && html) {
            ifr.srcdoc = html;
          }
        });
      });

      // 2) 全屏预览态（#play-）：按是否勾选「仅看当前版本改动」原地覆盖在前景 Play iframe 上（保留交互）
      const existingPlay = document.getElementById('__yayi_snap_play_ifr');
      if (!isPlay || !hasSnap) {
        if (existingPlay) existingPlay.remove();
        return;
      }
      const hm = /^#play-([0-9a-f]{12})/.exec(location.hash || '');
      const activeHash = hm ? hm[1] : '';
      const playFile = (activeHash && canvasData && canvasData.boards)
        ? (Object.keys(canvasData.boards).find((f) => stableAnchorHash(f) === activeHash) || '')
        : '';
      const sbPlay = playFile ? snapByFile.get(playFile) : null;
      if (!sbPlay) {
        if (existingPlay) existingPlay.remove();
        return;
      }
      let baseIfr = null;
      let bestArea = 0;
      const pickLargestIfr = (skipFrames) => {
        let found = null;
        let maxA = 0;
        document.querySelectorAll('iframe').forEach((ifr) => {
          if (ifr.id === '__yayi_snap_play_ifr' || ifr.classList.contains('__yayi-snap-inline-ifr')) return;
          if (ifr.closest && ifr.closest('#__kit_mask')) return;
          if (skipFrames && ifr.closest && ifr.closest('[data-testid^="mega-artboard-frame-"]')) return;
          const r = ifr.getBoundingClientRect();
          if (r.width < 120 || r.height < 80) return;
          if (r.right < 0 || r.left > window.innerWidth || r.bottom < 48 || r.top > window.innerHeight) return;
          const area = r.width * r.height;
          if (area > maxA) {
            maxA = area;
            found = ifr;
          }
        });
        return found;
      };
      baseIfr = pickLargestIfr(true) || pickLargestIfr(false);
      const key = verKey + '|' + sbPlay.path;
      let pIfr = existingPlay;
      const mountHost = baseIfr && baseIfr.parentElement;
      if (mountHost) {
        if (getComputedStyle(mountHost).position === 'static') mountHost.style.position = 'relative';
        if (!pIfr || pIfr.parentElement !== mountHost) {
          if (pIfr) pIfr.remove();
          pIfr = document.createElement('iframe');
          pIfr.id = '__yayi_snap_play_ifr';
          pIfr.className = '__yayi-snap-play-ifr';
          pIfr.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff;z-index:2;display:block';
          mountHost.appendChild(pIfr);
        }
      } else {
        const hdr = document.querySelector('header.tb-root') || document.querySelector('header');
        const hdrBottom = hdr ? Math.max(44, Math.ceil(hdr.getBoundingClientRect().bottom)) : 48;
        if (!pIfr || pIfr.parentElement !== document.body) {
          if (pIfr) pIfr.remove();
          pIfr = document.createElement('iframe');
          pIfr.id = '__yayi_snap_play_ifr';
          pIfr.className = '__yayi-snap-play-ifr';
          pIfr.style.cssText = 'position:fixed;border:0;background:#fff;z-index:2;display:block';
          document.body.appendChild(pIfr);
        }
        pIfr.style.left = '0px';
        pIfr.style.top = hdrBottom + 'px';
        pIfr.style.width = window.innerWidth + 'px';
        pIfr.style.height = Math.max(200, window.innerHeight - hdrBottom) + 'px';
      }
      if (pIfr.dataset.snapKey !== key) {
        pIfr.dataset.snapKey = key;
        cache.delete(sbPlay.path);
        getText(sbPlay.path).then((html) => {
          if (pIfr.isConnected && pIfr.dataset.snapKey === key && html) {
            pIfr.srcdoc = withSnapNavScript(html);
          }
        });
      }
    }

    function applyCanvasVisuals() {
      if (!canvasData) return;
      const ver = activeVer();
      const marked = getMarkedBoardSet();
      const isPlay = /^#play-/.test(location.hash || '') && !document.querySelector('[data-testid="dc-pages"]');
      const seenFiles = new Set();
      syncInlineSnapshots(ver, isPlay);
      if (isPlay) {
        document.querySelectorAll('iframe').forEach((f) => {
          if (!f.closest || !f.closest('#__kit_mask')) bindPlayIframeEsc(f);
        });
      }

      document.querySelectorAll('[data-testid^="mega-artboard-frame-"]').forEach((frame) => {
        const tid = frame.getAttribute('data-testid') || '';
        const file = tid.replace(/^mega-artboard-frame-/, '');
        if (!file) return;
        const isMarked = marked.has(file);
        const shouldDim = !isPlay && onlyMarked && !isMarked;
        frame.classList.toggle('__yayi-ver-dim', shouldDim);
        if (!isPlay && isMarked && ver) {
          if (frame.getAttribute('data-yayi-ver') !== '1') frame.setAttribute('data-yayi-ver', '1');
        } else if (frame.hasAttribute('data-yayi-ver')) {
          frame.removeAttribute('data-yayi-ver');
        }

        if (isPlay || !ver) return;
        const editable = canEditVersions();
        if (!editable && !isMarked) return;
        const r = frame.getBoundingClientRect();
        // 视口外或缩得太小的画板不显示标记按钮（扁条组件如顶部导航 h=86 缩放后高度较矮，放宽高度阈值）
        if (r.width < 40 || r.height < 12 || r.right < 0 || r.left > window.innerWidth || r.bottom < 48 || r.top > window.innerHeight) {
          return;
        }
        seenFiles.add(file);
        let pin = pinMap.get(file);
        if (!pin) {
          pin = document.createElement('button');
          pin.type = 'button';
          pin.className = '__yayi-ver-pin';
          pin.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
          pin.addEventListener('mousedown', (e) => { e.stopPropagation(); });
          pin.addEventListener('dblclick', (e) => { e.preventDefault(); e.stopPropagation(); });
          pin.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!canEditVersions()) return;
            toggleBoardMarked(file);
          });
          verOverlay.appendChild(pin);
          pinMap.set(file, pin);
        }
        pin.classList.toggle('on', isMarked);
        pin.style.pointerEvents = editable ? 'auto' : 'none';
        pin.style.cursor = editable ? 'pointer' : 'default';
        const flagSvg = isMarked
          ? '<svg viewBox="0 0 16 16" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 14V2.5h8.2l-1.6 3.2 1.6 3.2H3.5"></path></svg>'
          : '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 14V2.5h8.2l-1.6 3.2 1.6 3.2H3.5"></path></svg>';
        if (pin.dataset.marked !== (isMarked ? '1' : '0')) {
          pin.dataset.marked = isMarked ? '1' : '0';
          pin.innerHTML = flagSvg;
        }
        pin.title = editable
          ? (isMarked ? `已标记为 ${ver.name} 改动（点击取消）` : `点击标记为 ${ver.name} 本次改动`)
          : `${ver.name} 本次改动`;
        const escFile = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(file) : file.replace(/"/g, '\\"');
        const titleEl = document.querySelector(`[data-testid="mega-artboard-title-${escFile}"]`);
        const tr = titleEl ? titleEl.getBoundingClientRect() : null;
        if (!tr || tr.width <= 0 || tr.height <= 0 || tr.top < 56 || tr.top > window.innerHeight || tr.right < 0 || tr.left > window.innerWidth) {
          pin.style.display = 'none';
          return;
        }
        const left = tr.left + 1;
        const top = tr.top + (tr.height - 20) / 2;
        pin.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
        pin.style.display = '';
      });

      pinMap.forEach((pin, file) => {
        if (!seenFiles.has(file)) {
          pin.style.display = 'none';
        }
      });

      // 渲染当前版本的画板内改动钉（同时支持画布态与全屏预览 #play- 态，纯 GPU translate3d 零漂移）
      verOverlay.style.zIndex = isPlay ? '2147483050' : '5';
      const seenPinIds = new Set();
      const verPins = (showPins && ver && Array.isArray(ver.pins)) ? ver.pins : [];
      if (verPins.length) {
        const frameRectMap = new Map();
        let playIfr = null;
        let playFile = '';
        if (isPlay) {
          const hm = /^#play-([0-9a-f]{12})/.exec(location.hash || '');
          const activeHash = hm ? hm[1] : '';
          if (activeHash && canvasData && canvasData.boards) {
            playFile = Object.keys(canvasData.boards).find((f) => stableAnchorHash(f) === activeHash) || '';
          }
          if (playFile) {
            let playRect = null;
            let best = null;
            let bestIfr = null;
            let bestArea = 0;
            // 全屏预览态优先找前景快照 iframe，其次前景 Play iframe（排除背景画布与组件库面板）
            const snapPlayIfr = document.getElementById('__yayi_snap_play_ifr');
            if (snapPlayIfr && snapPlayIfr.isConnected) {
              const sr = snapPlayIfr.getBoundingClientRect();
              if (sr.width >= 120 && sr.height >= 80) {
                best = sr;
                bestIfr = snapPlayIfr;
              }
            }
            if (!bestIfr) {
              document.querySelectorAll('iframe').forEach((ifr) => {
                if (ifr.classList.contains('__yayi-snap-inline-ifr')) return;
                if (ifr.closest && (ifr.closest('#__kit_mask') || ifr.closest('[data-testid^="mega-artboard-frame-"]'))) return;
                const r = ifr.getBoundingClientRect();
                if (r.width < 120 || r.height < 80) return;
                if (r.right < 0 || r.left > window.innerWidth || r.bottom < 48 || r.top > window.innerHeight) return;
                const area = r.width * r.height;
                if (area > bestArea) {
                  bestArea = area;
                  best = r;
                  bestIfr = ifr;
                }
              });
            }
            if (best && bestIfr) {
              playRect = best;
              playIfr = bestIfr;
            } else {
              const escFile = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(playFile) : playFile.replace(/"/g, '\\"');
              const direct = document.querySelector(`[data-testid="mega-artboard-frame-${escFile}"]`);
              if (direct) {
                const dr = direct.getBoundingClientRect();
                if (dr.width >= 120 && dr.height >= 80) {
                  playRect = dr;
                  playIfr = direct.querySelector('iframe');
                }
              }
            }
            if (playRect) frameRectMap.set(playFile, playRect);
            if (playIfr) bindPlayIframeEsc(playIfr);
          }
        } else {
          document.querySelectorAll('[data-testid^="mega-artboard-frame-"]').forEach((fr) => {
            const f = (fr.getAttribute('data-testid') || '').replace(/^mega-artboard-frame-/, '');
            if (!f) return;
            if (onlyMarked && !marked.has(f)) return;
            const r = fr.getBoundingClientRect();
            if (r.width >= 40 && r.height >= 12 && r.right >= 0 && r.left <= window.innerWidth && r.bottom >= 56 && r.top <= window.innerHeight) {
              frameRectMap.set(f, r);
            }
          });
        }

        const resolvePinInPlayIframe = (ifr, p) => {
          if (!ifr) return null;
          let doc = null;
          try { doc = ifr.contentDocument; } catch (e) { return null; }
          if (!doc || !doc.body) return null;
          const ir = ifr.getBoundingClientRect();
          if (ir.width <= 0 || ir.height <= 0) return null;
          const ow = ifr.offsetWidth || ir.width;
          const oh = ifr.offsetHeight || ir.height;
          const sx = ir.width / ow;
          const sy = ir.height / oh;

          // 1) 优先用实时 DOM 元素定位（带轻量缓存），滚动/缩放/响应式宽度变化时死死贴住元素右上角
          let el = p._playElCache && p._playElCache.doc === doc && p._playElCache.el && p._playElCache.el.isConnected
            ? p._playElCache.el
            : null;
          if (!el && !p.customPos) {
            const wantText = String(p.elText || '').replace(/…$/, '').trim();
            if (p.selector) {
              try {
                const cands = Array.from(doc.querySelectorAll(p.selector));
                if (cands.length === 1) {
                  el = cands[0];
                } else if (cands.length > 1 && wantText) {
                  el = cands.find((c) => extractElLabel(c).includes(wantText)) || cands[0];
                } else if (cands.length > 1) {
                  el = cands[0];
                }
              } catch (e) {}
            }
            if (!el && wantText) {
              const tagSel = p.elTag && /^[a-z0-9-]+$/i.test(p.elTag) ? p.elTag : '*';
              let bestEl = null;
              let bestArea = Infinity;
              try {
                doc.querySelectorAll(tagSel).forEach((c) => {
                  if (c.tagName === 'HTML' || c.tagName === 'BODY' || c.id === '__k') return;
                  const lbl = extractElLabel(c);
                  if (!lbl) return;
                  if (lbl === wantText || lbl.startsWith(wantText) || wantText.startsWith(lbl)) {
                    const cr = c.getBoundingClientRect();
                    if (cr.width >= 4 && cr.height >= 4) {
                      const a = cr.width * cr.height;
                      if (a < bestArea) {
                        bestArea = a;
                        bestEl = c;
                      }
                    }
                  }
                });
              } catch (e) {}
              el = bestEl;
            }
            if (el) p._playElCache = { doc, el };
          }

          if (el) {
            const er = el.getBoundingClientRect();
            if (er.width <= 0 && er.height <= 0) return { hidden: true };
            return {
              px: ir.left + er.right * sx,
              py: ir.top + er.top * sy,
              ir,
            };
          }

          // 2) 兜底（无元素锚点或手动拖拽过）：按画板原始设计宽高 + iframe 内部滚动偏移换算
          const b = canvasData && canvasData.boards && canvasData.boards[p.file];
          const scrollX = (doc.documentElement && doc.documentElement.scrollLeft) || (doc.body && doc.body.scrollLeft) || 0;
          const scrollY = (doc.documentElement && doc.documentElement.scrollTop) || (doc.body && doc.body.scrollTop) || 0;
          const designW = (b && Number(b.w)) || ow;
          const designH = (b && Number(b.h)) || oh;
          const contentX = (designW * p.x) / 100 - scrollX;
          const contentY = (designH * p.y) / 100 - scrollY;
          return {
            px: ir.left + contentX * sx,
            py: ir.top + contentY * sy,
            ir,
          };
        };

        verPins.forEach((p, idx) => {
          const fr = frameRectMap.get(p.file);
          if (!fr) return;
          let px = fr.left + (fr.width * p.x) / 100;
          let py = fr.top + (fr.height * p.y) / 100;
          let clipTop = 58;
          let clipBottom = window.innerHeight - 6;
          let clipLeft = 6;
          let clipRight = window.innerWidth - 6;
          if (isPlay && playIfr) {
            const resolved = resolvePinInPlayIframe(playIfr, p);
            if (resolved && resolved.hidden) return;
            if (resolved) {
              px = resolved.px;
              py = resolved.py;
              clipTop = Math.max(46, resolved.ir.top + 4);
              clipBottom = Math.min(window.innerHeight - 6, resolved.ir.bottom - 4);
              clipLeft = Math.max(6, resolved.ir.left + 4);
              clipRight = Math.min(window.innerWidth - 6, resolved.ir.right - 4);
            }
          }
          if (py < clipTop || py > clipBottom || px < clipLeft || px > clipRight) return;
          seenPinIds.add(p.id);
          let btn = cpinMap.get(p.id);
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = '__yayi-cpin';
            btn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
            btn.addEventListener('mousedown', (e) => {
              e.preventDefault();
              e.stopPropagation();
              const curV = activeVer();
              const targetPin = curV && Array.isArray(curV.pins) ? curV.pins.find((x) => x.id === p.id) : null;
              if (!targetPin) return;
              const playNow = /^#play-/.test(location.hash || '') && !document.querySelector('[data-testid="dc-pages"]');
              if (canEditVersions() && !playNow) {
                draggingPin = { pin: targetPin, btn, startX: e.clientX, startY: e.clientY, moved: false };
              } else {
                const br = btn.getBoundingClientRect();
                openPinPop(targetPin.id, br.left + br.width / 2, br.top + br.height / 2);
              }
            });
            btn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
            });
            verOverlay.appendChild(btn);
            cpinMap.set(p.id, btn);
          }
          const numStr = String(idx + 1);
          if (btn.textContent !== numStr) btn.textContent = numStr;
          btn.classList.toggle('draft', !String(p.note || '').trim());
          btn.classList.toggle('active', activePinId === p.id);
          btn.title = p.note && p.note.trim()
            ? `#${idx + 1} ${p.note.trim()}`
            : `#${idx + 1} ${p.elText || '待补充描述'}（点击查看/编辑）`;
          btn.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
          btn.style.display = '';
        });
      }

      cpinMap.forEach((btn, pid) => {
        if (!seenPinIds.has(pid)) {
          btn.style.display = 'none';
        }
      });
    }

    function getPageMarkedCounts() {
      const map = new Map(); // pageName -> count
      if (!canvasData || !verState) return map;
      const marked = getMarkedBoardSet();
      const pages = Array.isArray(canvasData.pages) && canvasData.pages.length
        ? canvasData.pages
        : [{ id: '', name: '默认页面' }];
      const firstId = pages[0].id || '';
      const boardsMap = canvasData.boards || {};
      const byId = new Map();
      Object.keys(boardsMap).forEach((f) => {
        if (!marked.has(f)) return;
        const pid = boardsMap[f]?.page || firstId;
        byId.set(pid, (byId.get(pid) || 0) + 1);
      });
      pages.forEach((p) => {
        const pid = p.id || '';
        const cnt = byId.get(pid) || 0;
        if (p.name) map.set(p.name, cnt);
      });
      return map;
    }

    function decoratePagesDropdownWithVer() {
      const pop = document.querySelector('[data-dc-pages-list]');
      if (!pop || !canvasData || !verState) return;
      const marked = getMarkedBoardSet();
      const pageCounts = getPageMarkedCounts();
      const hasAnyMarked = marked.size > 0;
      const allBtns = Array.from(pop.querySelectorAll('button')).filter((b) => !b.closest('.__yayi-native-sort'));
      allBtns.forEach((btn) => {
        const name = pageItemName(btn);
        if (!name || /new page|新建页面|添加页面/i.test(name)) return;
        const cnt = pageCounts.get(name) || 0;
        const hasChange = cnt > 0;
        let badge = btn.querySelector(':scope > .__yayi-pg-ver-badge');
        if (hasChange) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = '__yayi-pg-ver-badge';
            const sortBox = btn.querySelector(':scope > .__yayi-native-sort');
            if (sortBox) btn.insertBefore(badge, sortBox);
            else btn.appendChild(badge);
          }
          const nextText = onlyMarked ? `${tr('changedStrong')} · ${cnt}` : (curLang === 'zh' ? `${tr('changedShort')} ${cnt}` : `${cnt} ${tr('changedShort')}`);
          if (badge.textContent !== nextText) badge.textContent = nextText;
          badge.classList.toggle('strong', !!onlyMarked);
        } else if (badge) {
          badge.remove();
        }
        btn.classList.toggle('__yayi-pg-ver-dim', !!(onlyMarked && !hasChange));
      });
    }

    function getVerMarkedCount(v) {
      if (!v || !canvasData) return 0;
      const set = new Set(v.boards || []);
      const newPageIds = getEffectiveNewPageIds(v, canvasData);
      if (newPageIds.size) {
        const boards = canvasData.boards || {};
        const firstId = (canvasData.pages && canvasData.pages[0] && canvasData.pages[0].id) || '';
        Object.keys(boards).forEach((file) => {
          const pid = boards[file]?.page || firstId;
          if (newPageIds.has(pid)) set.add(file);
        });
      }
      return set.size;
    }

    async function jumpToFirstChangedTarget() {
      if (!canvasData) return;
      const marked = getMarkedBoardSet();
      if (!marked.size) return;
      const pages = Array.isArray(canvasData.pages) && canvasData.pages.length
        ? canvasData.pages
        : [{ id: '', name: '默认页面' }];
      const firstPageId = pages[0].id || '';
      const boardsMap = canvasData.boards || {};
      const order = Array.isArray(canvasData.order) && canvasData.order.length
        ? canvasData.order.filter((f) => boardsMap[f])
        : Object.keys(boardsMap);
      Object.keys(boardsMap).forEach((f) => { if (!order.includes(f)) order.push(f); });

      let targetPage = null;
      let targetBoard = '';
      for (const pg of pages) {
        const pid = pg.id || '';
        const hit = order.find((f) => marked.has(f) && ((boardsMap[f]?.page || firstPageId) === pid));
        if (hit) {
          targetPage = pg;
          targetBoard = hit;
          break;
        }
      }
      if (!targetPage || !targetBoard) return;

      const isPlayNow = /^#play-/.test(location.hash || '') && !document.querySelector('[data-testid="dc-pages"]');
      if (isPlayNow) {
        const wantHash = '#play-' + stableAnchorHash(targetBoard);
        if (location.hash !== wantHash) location.hash = wantHash;
        return;
      }
      const curPageName = (document.querySelector('[data-dc-page-name]')?.textContent || '').trim();
      if (targetPage.name && curPageName !== targetPage.name) {
        verPop.classList.remove('on');
        try { await switchPage(targetPage.name); } catch (e) {}
      }
    }

    function renderVerPop() {
      if (!canvasData || !verState) return;
      const ver = activeVer();
      const editable = canEditVersions();
      const canDel = editable && verState.list.length > 1;

      const nextMinorName = () => {
        let best = null;
        (verState.list || []).forEach((v) => {
          const m = /^(v?)(\d+)\.(\d+)/i.exec(String(v?.name || '').trim());
          if (!m) return;
          const maj = Number(m[2]);
          const min = Number(m[3]);
          if (!best || maj > best.maj || (maj === best.maj && min > best.min)) {
            best = { prefix: m[1] || 'v', maj, min };
          }
        });
        return best ? `${best.prefix}${best.maj}.${best.min + 1}` : '';
      };

      const rowsHtml = verState.list.map((v, idx) => {
        const isOn = v.id === ver.id;
        const cnt = getVerMarkedCount(v);
        const canUp = idx > 0;
        const canDown = idx < verState.list.length - 1;
        if (editable && editingVerId === v.id) {
          return `
            <div class="__yayi-ver-row" style="padding:4px 4px">
              <input type="text" class="__yayi-ver-inp" id="__yayi_ver_editinp" value="${escH(v.name)}" placeholder="Version name" />
              <button type="button" class="__yayi-ver-sbtn pri" id="__yayi_ver_editok">Save</button>
              <button type="button" class="__yayi-ver-sbtn" id="__yayi_ver_editcancel">Cancel</button>
            </div>
          `;
        }
        if (editable && confirmDelVerId === v.id) {
          return `
            <div class="__yayi-ver-row" style="padding:5px 8px;border-radius:8px;background:#FFF1F2;border:1px solid #FECDD3">
              <span style="flex:1;min-width:0;font-size:12px;color:#BE123C;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Delete "${escH(v.name)}"?</span>
              <button type="button" class="__yayi-ver-sbtn" id="__yayi_ver_delok" data-vid-del="${escH(v.id)}" style="background:#E11D48;border-color:#E11D48;color:#fff">Delete</button>
              <button type="button" class="__yayi-ver-sbtn" id="__yayi_ver_delcancel">Cancel</button>
            </div>
          `;
        }
        const hasRowSnap = !!(v.snapshot && v.snapshot.boards && v.snapshot.boards.length);
        const menuOpen = editable && openVerMenuId === v.id;
        const lockSvg = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5"></rect><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"></path></svg>';
        const upSvg = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12V4M4.5 7.5L8 4l3.5 3.5"></path></svg>';
        const dnSvg = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v8M4.5 8.5L8 12l3.5-3.5"></path></svg>';
        const moreSvg = '<svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><circle cx="3.5" cy="8" r="1.2"></circle><circle cx="8" cy="8" r="1.2"></circle><circle cx="12.5" cy="8" r="1.2"></circle></svg>';
        return `
          <div class="__yayi-ver-vrow ${isOn ? 'on' : ''}" data-vid="${escH(v.id)}" style="${menuOpen ? 'position:relative;z-index:10' : ''}">
            ${hasRowSnap
              ? `<button type="button" class="__yayi-ver-lock" data-vsnap="${escH(v.id)}" title="View frozen snapshot (${v.snapshot.boards.length} boards · ${escH(formatSnapTime(v.snapshot.frozenAt))})">${lockSvg}</button>`
              : `<span class="__yayi-ver-lock-ph" aria-hidden="true"></span>`}
            <span class="__yayi-ver-vname" title="${escH(v.name)}">${escH(v.name)}</span>
            ${cnt > 0 ? `<span class="__yayi-ver-vcnt">${cnt}</span>` : ''}
            ${editable ? `<span class="__yayi-ver-vacts" style="${menuOpen ? 'opacity:1' : ''}">
              ${verState.list.length > 1 ? `<button type="button" class="__yayi-ver-ibtn" data-vmove="up" data-vid-move="${escH(v.id)}" ${canUp ? 'title="Move up"' : 'disabled style="opacity:.25;cursor:default"'}>${upSvg}</button>
              <button type="button" class="__yayi-ver-ibtn" data-vmove="down" data-vid-move="${escH(v.id)}" ${canDown ? 'title="Move down"' : 'disabled style="opacity:.25;cursor:default"'}>${dnSvg}</button>` : ''}
              <span class="__yayi-ver-more-wrap">
                <button type="button" class="__yayi-ver-ibtn" data-vmore="${escH(v.id)}" title="More actions">${moreSvg}</button>
                ${menuOpen ? `<div class="__yayi-ver-more-menu" style="${idx === verState.list.length - 1 && verState.list.length > 1 ? 'top:auto;bottom:calc(100% + 4px)' : ''}">
                  <button type="button" class="__yayi-ver-more-item" data-vrename="${escH(v.id)}">Rename</button>
                  <button type="button" class="__yayi-ver-more-item del" data-vdel="${escH(v.id)}" ${canDel ? '' : 'disabled title="Keep at least 1 version"'}>Delete</button>
                </div>` : ''}
              </span>
            </span>` : ''}
          </div>
        `;
      }).join('');

      const hasSnap = !!(ver && ver.snapshot && Array.isArray(ver.snapshot.boards) && ver.snapshot.boards.length);
      const eyeBtnSvg = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z"></path><circle cx="8" cy="8" r="1.8"></circle></svg>';
      const lockBtnSvg = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5"></rect><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"></path></svg>';
      verPop.innerHTML = `
        <div class="__yayi-ver-hd">
          <div class="__yayi-ver-row">
            <span class="__yayi-ver-title">${escH(editable ? tr('versions') : tr('switchVer'))}</span>
            <button type="button" class="__yayi-ver-sbtn" id="__yayi_lang_btn" title="Switch language (EN / 中文)" style="padding:0 7px;min-width:34px">${curLang === 'en' ? '中' : 'EN'}</button>
            ${editable ? `<button type="button" class="__yayi-ver-sbtn" id="__yayi_ver_newbtn">${escH(tr('newBtn'))}</button>` : ''}
          </div>
          ${editable && showNewVerForm ? `
            <div class="__yayi-ver-row">
              <input type="text" class="__yayi-ver-inp" id="__yayi_ver_newinp" value="${escH(nextMinorName())}" placeholder="${escH(tr('verPh'))}" />
              <button type="button" class="__yayi-ver-sbtn pri" id="__yayi_ver_newok">${escH(tr('create'))}</button>
            </div>
          ` : ''}
        </div>
        <div class="__yayi-ver-vlist" id="__yayi_ver_vlist">${rowsHtml}</div>
        <div class="__yayi-ver-ft">
          <label class="__yayi-ver-switch">
            <span>${escH(tr('changesOnly'))}</span>
            <input type="checkbox" id="__yayi_ver_only" ${onlyMarked ? 'checked' : ''} />
          </label>
          ${(hasSnap || editable) ? `
            <div class="__yayi-snap-bar">
              ${hasSnap ? `<button type="button" class="pri" id="__yayi_ver_viewsnap" title="${escH(tr('viewSnap'))} (${escH(formatSnapTime(ver.snapshot.frozenAt))})">${eyeBtnSvg}<span>${escH(tr('snapshot'))} (${ver.snapshot.boards.length})</span></button>` : ''}
              ${editable ? `<button type="button" class="${hasSnap ? 'sub' : ''}" id="__yayi_ver_freeze" title="${escH(hasSnap ? tr('refreeze') : tr('freeze'))}">${hasSnap ? escH(tr('refreeze')) : `${lockBtnSvg}<span>${escH(tr('freeze'))}</span>`}</button>` : ''}
            </div>
          ` : ''}
          <div style="font-size:11px;color:#8C939E;padding:0 2px;line-height:1.45">${hasSnap ? `${escH(formatSnapTime(ver.snapshot.frozenAt))} · ${escH(tr('verHintSnap'))}` : escH(editable ? tr('verHintEdit') : tr('verHintRead'))}</div>
        </div>
      `;

      const langBtn = verPop.querySelector('#__yayi_lang_btn');
      if (langBtn) langBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setEditorLang(curLang === 'en' ? 'zh' : 'en');
      });

      const newVerBtn = verPop.querySelector('#__yayi_ver_newbtn');
      if (newVerBtn) newVerBtn.addEventListener('click', () => {
        showNewVerForm = !showNewVerForm;
        editingVerId = '';
        confirmDelVerId = '';
        renderVerPop();
        const inp = verPop.querySelector('#__yayi_ver_newinp');
        if (inp) { inp.focus(); inp.select(); }
      });

      const newOk = verPop.querySelector('#__yayi_ver_newok');
      if (newOk) {
        const createNewVer = async () => {
          const inp = verPop.querySelector('#__yayi_ver_newinp');
          const name = String(inp?.value || '').trim();
          if (!name) return;
          const pageIds = (canvasData.pages || []).map((p) => p.id).filter(Boolean);
          const existing = verState.list.find((v) => v.name === name || v.id === name);
          if (existing) {
            verState.current = existing.id;
          } else {
            const newId = 'v_' + Date.now().toString(36);
            verState.list.unshift({
              id: newId,
              name,
              createdAt: new Date().toISOString(),
              boards: [],
              newPages: [],
              removedNewPages: [],
              baselinePageIds: pageIds,
              pins: [],
            });
            verState.current = newId;
          }
          showNewVerForm = false;
          confirmDelVerId = '';
          onlyMarked = false;
          try { sessionStorage.setItem(ONLY_KEY, '0'); } catch (e) {}
          syncAll();
          toast(`已开启新版本 ${name}`);
          await persistVersions();
        };
        newOk.addEventListener('click', createNewVer);
        const inp = verPop.querySelector('#__yayi_ver_newinp');
        if (inp) inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') createNewVer();
          else if (e.key === 'Escape') { showNewVerForm = false; renderVerPop(); }
        });
      }

      const editOk = verPop.querySelector('#__yayi_ver_editok');
      const editCancel = verPop.querySelector('#__yayi_ver_editcancel');
      if (editOk) {
        const saveRename = async () => {
          const inp = verPop.querySelector('#__yayi_ver_editinp');
          const nextName = String(inp?.value || '').trim();
          if (!nextName) return;
          const target = verState.list.find((v) => v.id === editingVerId);
          if (target) target.name = nextName;
          editingVerId = '';
          syncAll();
          toast(`已重命名为 ${nextName}`);
          await persistVersions();
        };
        editOk.addEventListener('click', saveRename);
        if (editCancel) editCancel.addEventListener('click', () => { editingVerId = ''; renderVerPop(); });
        const einp = verPop.querySelector('#__yayi_ver_editinp');
        if (einp) {
          einp.focus();
          einp.select();
          einp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') saveRename();
            else if (e.key === 'Escape') { editingVerId = ''; renderVerPop(); }
          });
        }
      }

      const delOk = verPop.querySelector('#__yayi_ver_delok');
      const delCancel = verPop.querySelector('#__yayi_ver_delcancel');
      if (delOk) {
        delOk.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (verState.list.length <= 1) return;
          const vid = delOk.getAttribute('data-vid-del') || '';
          const target = verState.list.find((v) => v.id === vid);
          const oldSnapBoards = (target && target.snapshot && Array.isArray(target.snapshot.boards)) ? target.snapshot.boards.slice() : [];
          verState.list = verState.list.filter((v) => v.id !== vid);
          if (verState.current === vid) verState.current = verState.list[0].id;
          confirmDelVerId = '';
          editingVerId = '';
          syncAll();
          toast(`已删除版本 ${target ? target.name : ''}`);
          await persistVersions();
          // 联动清理该版本的旧快照文件，不留残留
          for (const sb of oldSnapBoards) {
            if (sb && sb.path) {
              try { await pubOne(sb.path, null, { quiet: true }); } catch (err) {}
            }
          }
        });
      }
      if (delCancel) {
        delCancel.addEventListener('click', (e) => {
          e.stopPropagation();
          confirmDelVerId = '';
          renderVerPop();
        });
      }

      verPop.querySelectorAll('[data-vid]').forEach((row) => {
        row.addEventListener('click', async (e) => {
          if (e.target.closest && (e.target.closest('.__yayi-ver-vacts') || e.target.closest('[data-vsnap]'))) return;
          const vid = row.getAttribute('data-vid');
          if (!vid || vid === verState.current) return;
          verState.current = vid;
          try { sessionStorage.setItem(VIEW_KEY, vid); } catch (err) {}
          editingVerId = '';
          confirmDelVerId = '';
          const target = verState.list.find((v) => v.id === vid);
          const cnt = getVerMarkedCount(target);
          syncAll();
          toast(`已切换到 ${target ? target.name : vid}（${cnt > 0 ? cnt + ' 张改动' : '暂无标记改动'}）`);
          if (canEditVersions()) await persistVersions();
          if (cnt > 0) await jumpToFirstChangedTarget();
        });
      });

      verPop.querySelectorAll('[data-vsnap]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const vid = btn.getAttribute('data-vsnap') || '';
          const target = verState.list.find((v) => v.id === vid);
          if (!target) return;
          verPop.classList.remove('on');
          openSnapshotViewer(target);
        });
      });

      verPop.querySelectorAll('[data-vmove]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const vid = btn.getAttribute('data-vid-move') || '';
          const dir = btn.getAttribute('data-vmove');
          const idx = verState.list.findIndex((v) => v.id === vid);
          if (idx < 0) return;
          const nextIdx = dir === 'up' ? idx - 1 : idx + 1;
          if (nextIdx < 0 || nextIdx >= verState.list.length) return;
          const tmp = verState.list[idx];
          verState.list[idx] = verState.list[nextIdx];
          verState.list[nextIdx] = tmp;
          syncAll();
          await persistVersions();
        });
      });

      verPop.querySelectorAll('[data-vmore]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const vid = btn.getAttribute('data-vmore') || '';
          openVerMenuId = openVerMenuId === vid ? '' : vid;
          renderVerPop();
        });
      });

      verPop.querySelectorAll('[data-vrename]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          editingVerId = btn.getAttribute('data-vrename') || '';
          confirmDelVerId = '';
          openVerMenuId = '';
          showNewVerForm = false;
          renderVerPop();
        });
      });

      verPop.querySelectorAll('[data-vdel]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (verState.list.length <= 1) return;
          confirmDelVerId = btn.getAttribute('data-vdel') || '';
          editingVerId = '';
          openVerMenuId = '';
          showNewVerForm = false;
          renderVerPop();
        });
      });

      verPop.querySelector('#__yayi_ver_only').addEventListener('change', (e) => {
        onlyMarked = !!e.target.checked;
        try { sessionStorage.setItem(ONLY_KEY, onlyMarked ? '1' : '0'); } catch (err) {}
        syncAll();
      });

      const viewSnapBtn = verPop.querySelector('#__yayi_ver_viewsnap');
      if (viewSnapBtn) {
        viewSnapBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          verPop.classList.remove('on');
          openSnapshotViewer(ver);
        });
      }

      const freezeBtn = verPop.querySelector('#__yayi_ver_freeze');
      if (freezeBtn) {
        freezeBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (freezeBtn.disabled) return;
          freezeBtn.disabled = true;
          const origTxt = freezeBtn.textContent;
          freezeBtn.textContent = '冻结中…';
          try {
            await freezeCurrentVersionSnapshot();
          } finally {
            freezeBtn.disabled = false;
            freezeBtn.textContent = origTxt;
          }
        });
      }
    }

    function syncAll() {
      updateVerBtnLabel();
      mountVerBtn();
      applyCanvasVisuals();
      decoratePagesDropdownWithVer();
      if (verPop.classList.contains('on')) renderVerPop();
      if (pinDrawerOpen) renderPinDrawer();
      if (typeof window.__yayiRefreshPlayUI === 'function') window.__yayiRefreshPlayUI();
      if (typeof onExternalChange === 'function') onExternalChange();
    }

    verBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        if (verPop.classList.contains('on')) {
          verPop.classList.remove('on');
          editingVerId = '';
          confirmDelVerId = '';
          return;
        }
        editingVerId = '';
        confirmDelVerId = '';
        onExternalChange = null;
        await reloadCanvas(true);
        renderVerPop();
        verPop.classList.add('on');
        positionVerPop();
      } catch (err) {
        console.error('yayi-ver-btn click error:', err);
        toast('打开版本面板失败：' + (err?.message || err));
      }
    });

    document.addEventListener('mousedown', (e) => {
      if (!verPop.classList.contains('on')) return;
      if (verPop.contains(e.target) || verBtn.contains(e.target) || (e.target.closest && e.target.closest('#__yayi_play_ver_btn'))) return;
      verPop.classList.remove('on');
      editingVerId = '';
      confirmDelVerId = '';
    }, true);

    async function blobToDataUri(url) {
      try {
        const resp = await fetch(url);
        if (!resp.ok) return url;
        const blob = await resp.blob();
        return await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || url));
          r.onerror = () => resolve(url);
          r.readAsDataURL(blob);
        });
      } catch (e) {
        return url;
      }
    }

    async function buildStaticBoardDoc(file, componentMap) {
      const entryName = file.replace(/\.dc\.html$/i, '');
      const sources = {};
      const visited = new Set();

      async function collect(name, explicitFile) {
        if (!name || visited.has(name)) return;
        visited.add(name);
        const f = explicitFile || componentMap.get(name) || (name.endsWith('.dc.html') ? name : name + '.dc.html');
        let src = await getText('project/' + f);
        if (!src) return;
        const blobUrls = Array.from(new Set((src.match(/\/_blob\/[A-Za-z0-9_-]+/g) || [])));
        for (const bu of blobUrls) {
          const dataUri = await blobToDataUri(bu);
          src = src.split(bu).join(dataUri);
        }
        const parsed = parseComponent(src);
        sources[name] = {
          style: parsed.style || '',
          tpl: parsed.tpl || '',
          code: parsed.code || '',
          defaults: parsed.defaults || {},
        };
        const impRe = /<dc-import\b[^>]*name=["']([^"']+)["']/gi;
        const matches = Array.from((parsed.tpl || '').matchAll(impRe));
        for (const m of matches) {
          await collect(m[1], null);
        }
      }

      await collect(entryName, file);
      if (!sources[entryName]) {
        return '<!doctype html><meta charset="utf-8"><body style="padding:24px;font-family:sans-serif">无法读取画板</body>';
      }

      const allStyles = Object.keys(sources).map((k) => sources[k].style || '').join('\n');
      const runtimeCall = `(${KIT_RUNTIME.toString()})(${JSON.stringify(sources).replace(/<\/script>/gi, '<\\/script>')},${JSON.stringify(entryName)},{});`;
      return withSnapNavScript(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;background:#fff}body{overflow:auto}\n${allStyles}</style></head><body><div id="__k"></div><script>${runtimeCall}<\/script></body></html>`);
    }

    function formatSnapTime(iso) {
      if (!iso) return '';
      try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso);
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      } catch (e) {
        return '';
      }
    }

    const SNAP_NAV_MARKER = '/*__yayi_snap_nav__*/';
    const SNAP_NAV_SCRIPT = `<script>${SNAP_NAV_MARKER}(function(){document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.getAttribute('href')||'';if(!h||h==='#'||/^javascript:/i.test(h))return;if(/\\.dc\\.html([?#]|$)/i.test(h)||!/^(https?:|mailto:|tel:|data:|blob:)/i.test(h)){e.preventDefault();try{window.parent.postMessage({type:'__yayi_snap_nav',href:h},'*');}catch(err){}}},true);document.addEventListener('keydown',function(e){if(e.key==='Escape'){try{window.parent.postMessage({type:'__yayi_exit_play'},'*');}catch(err){}}});})();<\/script>`;

    function withSnapNavScript(html) {
      const s = String(html || '');
      if (!s || s.includes(SNAP_NAV_MARKER)) return s;
      if (/<\/body>/i.test(s)) return s.replace(/<\/body>/i, SNAP_NAV_SCRIPT + '</body>');
      return s + SNAP_NAV_SCRIPT;
    }

    // 拦截快照 iframe 内的跨画板 <a href="*.dc.html"> 跳转，避免 srcdoc 导航成白屏
    let snapModalGoToFile = null;
    window.addEventListener('message', (e) => {
      const msg = e && e.data;
      if (!msg) return;
      if (msg.type === '__yayi_exit_play') {
        if (snapModal && snapModal.classList.contains('on')) closeSnapshotViewer();
        else exitFullscreenPlay();
        return;
      }
      if (msg.type !== '__yayi_snap_nav' || !msg.href) return;
      const raw = String(msg.href).trim().split('#')[0].split('?')[0].replace(/^\.\//, '');
      const targetFile = raw.split('/').pop() || '';
      if (!targetFile) return;
      if (snapModal && snapModal.classList.contains('on') && typeof snapModalGoToFile === 'function') {
        snapModalGoToFile(targetFile);
        return;
      }
      const isPlayNow = /^#play-/.test(location.hash || '') && !document.querySelector('[data-testid="dc-pages"]');
      if (isPlayNow && canvasData && canvasData.boards) {
        const match = Object.keys(canvasData.boards).find((f) => f === targetFile || f.toLowerCase() === targetFile.toLowerCase());
        if (match) {
          location.hash = '#play-' + stableAnchorHash(match);
        } else {
          toast('目标画板不在当前项目中：' + targetFile);
        }
      }
    });

    // 冻结快照专用：内联展开 <dc-import> 与样式，但保留 /_blob/ 原路径（图片零重复存储）
    async function buildSnapshotBoardDoc(file, componentMap) {
      const entryName = file.replace(/\.dc\.html$/i, '');
      const sources = {};
      const visited = new Set();

      async function collect(name, explicitFile) {
        if (!name || visited.has(name)) return;
        visited.add(name);
        const f = explicitFile || componentMap.get(name) || (name.endsWith('.dc.html') ? name : name + '.dc.html');
        cache.delete('project/' + f);
        const src = await getText('project/' + f);
        if (!src) return;
        const parsed = parseComponent(src);
        sources[name] = {
          style: parsed.style || '',
          tpl: parsed.tpl || '',
          code: parsed.code || '',
          defaults: parsed.defaults || {},
        };
        const impRe = /<dc-import\b[^>]*name=["']([^"']+)["']/gi;
        const matches = Array.from((parsed.tpl || '').matchAll(impRe));
        for (const m of matches) {
          await collect(m[1], null);
        }
      }

      await collect(entryName, file);
      if (!sources[entryName]) {
        return '<!doctype html><meta charset="utf-8"><body style="padding:24px;font-family:sans-serif">无法读取画板</body>';
      }
      const allStyles = Object.keys(sources).map((k) => sources[k].style || '').join('\n');
      const runtimeCall = `(${KIT_RUNTIME.toString()})(${JSON.stringify(sources).replace(/<\/script>/gi, '<\\/script>')},${JSON.stringify(entryName)},{});`;
      return withSnapNavScript(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;background:#fff}body{overflow:auto}\n${allStyles}</style></head><body><div id="__k"></div><script>${runtimeCall}<\/script></body></html>`);
    }

    async function freezeCurrentVersionSnapshot() {
      if (!canEditVersions()) return;
      await reloadCanvas(true);
      const ver = activeVer();
      if (!ver || !canvasData) return;
      const marked = getMarkedBoardSet();
      const files = Array.from(marked);
      if (!files.length) {
        toast('请先用画板旗帜标记本次改动的画板，再冻结快照');
        return;
      }
      const boardsMap = canvasData.boards || {};
      const order = Array.isArray(canvasData.order) && canvasData.order.length ? canvasData.order : Object.keys(boardsMap);
      files.sort((a, b) => {
        const ia = order.indexOf(a);
        const ib = order.indexOf(b);
        return (ia < 0 ? 9999 : ia) - (ib < 0 ? 9999 : ib);
      });

      const compMap = new Map();
      Object.keys(boardsMap).forEach((f) => {
        compMap.set(f.replace(/\.dc\.html$/i, ''), f);
      });

      const safeVerId = String(ver.id || 'v1').replace(/[^A-Za-z0-9._-]/g, '_');
      const oldPaths = new Set(((ver.snapshot && ver.snapshot.boards) || []).map((b) => b.path).filter(Boolean));
      const nextBoards = [];

      toast(`正在冻结「${ver.name}」快照（${files.length} 张画板）…`);
      for (const file of files) {
        const docHtml = await buildSnapshotBoardDoc(file, compMap);
        const snapName = String(file).replace(/\.dc\.html$/i, '') + '.snap.html';
        const snapPath = `project/snapshots/${safeVerId}/${snapName}`;
        await pubVerify(snapPath, docHtml, { quiet: true });
        oldPaths.delete(snapPath);
        const b = boardsMap[file] || {};
        nextBoards.push({
          file,
          title: b.title || file.replace(/\.dc\.html$/i, ''),
          path: snapPath,
          w: Number(b.w) || 1440,
          h: Number(b.h) || 960,
        });
      }
      // 清理本次不再包含的旧快照文件
      for (const stalePath of oldPaths) {
        try { await pubOne(stalePath, null, { quiet: true }); } catch (e) {}
      }

      ver.snapshot = {
        frozenAt: new Date().toISOString(),
        boards: nextBoards,
        pins: Array.isArray(ver.pins) ? ver.pins.map((p) => ({
          id: p.id,
          file: p.file,
          x: p.x,
          y: p.y,
          elTag: p.elTag || '',
          elText: p.elText || '',
          selector: p.selector || '',
          note: p.note || '',
          ...(p.customPos ? { customPos: true } : {}),
        })) : [],
      };
      syncAll();
      await persistVersions();
      toast(`已冻结「${ver.name}」只读快照（${nextBoards.length} 张画板）`);
    }

    let snapModal = document.getElementById('__yayi_snap_modal');
    if (!snapModal) {
      snapModal = document.createElement('div');
      snapModal.id = '__yayi_snap_modal';
      snapModal.className = '__yayi-snap-modal';
      snapModal.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      snapModal.addEventListener('mousedown', (e) => { e.stopPropagation(); });
      document.body.appendChild(snapModal);
    }
    let snapRaf = 0;

    function closeSnapshotViewer() {
      if (snapRaf) { cancelAnimationFrame(snapRaf); snapRaf = 0; }
      snapModal.classList.remove('on');
      snapModal.innerHTML = '';
    }

    function openSnapshotViewer(ver) {
      const snap = ver && ver.snapshot;
      if (!snap || !Array.isArray(snap.boards) || !snap.boards.length) {
        toast('该版本尚未冻结快照');
        return;
      }
      let curIdx = 0;
      let snapShowPins = true;
      let snapActivePinId = '';
      const snapPins = Array.isArray(snap.pins) ? snap.pins : [];

      snapModal.innerHTML = `
        <div class="__yayi-snap-hd">
          <div class="__yayi-snap-hd-l">
            <span class="__yayi-snap-tag">🔒 ${escH(ver.name)} Snapshot (Read-only)</span>
            <span style="font-size:11.5px;opacity:.6;white-space:nowrap">Frozen ${escH(formatSnapTime(snap.frozenAt))}</span>
            <button type="button" class="__yayi-snap-btn" id="__yayi_snap_prev" ${snap.boards.length < 2 ? 'disabled' : ''}>‹</button>
            <select class="__yayi-snap-sel" id="__yayi_snap_sel">
              ${snap.boards.map((b, i) => `<option value="${i}">${escH(b.title)}</option>`).join('')}
            </select>
            <button type="button" class="__yayi-snap-btn" id="__yayi_snap_next" ${snap.boards.length < 2 ? 'disabled' : ''}>›</button>
          </div>
          <div class="__yayi-snap-hd-r">
            ${snapPins.length ? `<button type="button" class="__yayi-snap-btn on" id="__yayi_snap_pins_btn">Pins (${snapPins.length})</button>` : ''}
            <button type="button" class="__yayi-snap-btn cls" id="__yayi_snap_close">Back to canvas</button>
          </div>
        </div>
        <div class="__yayi-snap-stage" id="__yayi_snap_stage">
          <iframe id="__yayi_snap_ifr"></iframe>
          <div class="__yayi-snap-pins" id="__yayi_snap_pins"></div>
          <div class="__yayi-snap-pop" id="__yayi_snap_pop"></div>
        </div>
      `;
      snapModal.classList.add('on');

      const sel = snapModal.querySelector('#__yayi_snap_sel');
      const prevBtn = snapModal.querySelector('#__yayi_snap_prev');
      const nextBtn = snapModal.querySelector('#__yayi_snap_next');
      const pinsBtn = snapModal.querySelector('#__yayi_snap_pins_btn');
      const clsBtn = snapModal.querySelector('#__yayi_snap_close');
      const ifr = snapModal.querySelector('#__yayi_snap_ifr');
      const stage = snapModal.querySelector('#__yayi_snap_stage');
      const pinsLayer = snapModal.querySelector('#__yayi_snap_pins');
      const popEl = snapModal.querySelector('#__yayi_snap_pop');
      const pinEls = new Map();

      const hideSnapPop = () => {
        snapActivePinId = '';
        popEl.classList.remove('on');
      };

      const openSnapPop = (pin, num, px, py) => {
        snapActivePinId = pin.id;
        const label = pin.elText || pin.elTag || '改动说明';
        popEl.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <div style="display:flex;align-items:center;gap:6px;min-width:0">
              <span class="__yayi-cpin-dnum" style="margin-top:0">${num}</span>
              <span style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escH(label)}</span>
            </div>
            <button type="button" id="__yayi_snappop_cls" style="border:0;background:transparent;color:inherit;opacity:.6;cursor:pointer;padding:0">✕</button>
          </div>
          <div style="font-size:12px;line-height:1.55;white-space:pre-wrap">${pin.note && pin.note.trim() ? escH(pin.note) : '<span style="opacity:.55">（无补充说明）</span>'}</div>
        `;
        popEl.classList.add('on');
        const sr = stage.getBoundingClientRect();
        const pw = popEl.offsetWidth || 264;
        const ph = popEl.offsetHeight || 110;
        let left = px + 16;
        let top = py - 12;
        if (left + pw > sr.width - 12) left = Math.max(12, px - pw - 16);
        if (top + ph > sr.height - 12) top = Math.max(12, sr.height - ph - 12);
        if (top < 12) top = 12;
        popEl.style.left = Math.round(left) + 'px';
        popEl.style.top = Math.round(top) + 'px';
        popEl.querySelector('#__yayi_snappop_cls')?.addEventListener('click', hideSnapPop);
      };

      const loadBoard = async (idx) => {
        curIdx = (idx + snap.boards.length) % snap.boards.length;
        if (sel) sel.value = String(curIdx);
        hideSnapPop();
        pinEls.forEach((el) => el.remove());
        pinEls.clear();
        const b = snap.boards[curIdx];
        if (b && ifr) {
          cache.delete(b.path);
          const html = await getText(b.path);
          if (html) {
            ifr.removeAttribute('src');
            ifr.srcdoc = withSnapNavScript(html);
          } else {
            ifr.srcdoc = '<!doctype html><meta charset="utf-8"><body style="padding:24px;font-family:sans-serif;color:#666">未能读取该快照画板，请重新冻结后再试</body>';
          }
        }
      };

      snapModalGoToFile = (file) => {
        const idx = snap.boards.findIndex((b) => b.file === file || b.file.toLowerCase() === file.toLowerCase());
        if (idx >= 0) loadBoard(idx);
        else toast('该画板未包含在此版本的冻结快照中');
      };

      const syncSnapPins = () => {
        if (!snapModal.classList.contains('on')) return;
        const b = snap.boards[curIdx];
        const sr = stage.getBoundingClientRect();
        let doc = null;
        try { doc = ifr.contentDocument; } catch (e) {}
        const ir = ifr.getBoundingClientRect();
        const seen = new Set();

        if (b && snapShowPins && doc && doc.body && ir.width > 0 && ir.height > 0) {
          const ow = ifr.offsetWidth || ir.width;
          const oh = ifr.offsetHeight || ir.height;
          const sx = ir.width / ow;
          const sy = ir.height / oh;
          snapPins.forEach((p, idx) => {
            if (p.file !== b.file) return;
            let el = p._snapEl && p._snapEl.doc === doc && p._snapEl.el && p._snapEl.el.isConnected ? p._snapEl.el : null;
            if (!el && !p.customPos && p.selector) {
              try {
                const wantText = String(p.elText || '').replace(/…$/, '').trim();
                const cands = Array.from(doc.querySelectorAll(p.selector));
                el = (cands.length > 1 && wantText)
                  ? (cands.find((c) => extractElLabel(c).includes(wantText)) || cands[0])
                  : (cands[0] || null);
                if (el) p._snapEl = { doc, el };
              } catch (e) {}
            }
            let px, py;
            if (el) {
              const er = el.getBoundingClientRect();
              if (er.width <= 0 && er.height <= 0) return;
              px = (ir.left - sr.left) + er.right * sx;
              py = (ir.top - sr.top) + er.top * sy;
            } else {
              const scX = (doc.documentElement && doc.documentElement.scrollLeft) || doc.body.scrollLeft || 0;
              const scY = (doc.documentElement && doc.documentElement.scrollTop) || doc.body.scrollTop || 0;
              px = (ir.left - sr.left) + ((b.w * p.x) / 100 - scX) * sx;
              py = (ir.top - sr.top) + ((b.h * p.y) / 100 - scY) * sy;
            }
            if (py < 6 || py > sr.height - 6 || px < 6 || px > sr.width - 6) return;
            seen.add(p.id);
            let btn = pinEls.get(p.id);
            if (!btn) {
              btn = document.createElement('button');
              btn.type = 'button';
              btn.className = '__yayi-cpin';
              btn.style.position = 'absolute';
              btn.textContent = String(idx + 1);
              btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (snapActivePinId === p.id) hideSnapPop();
                else openSnapPop(p, idx + 1, px, py);
              });
              pinsLayer.appendChild(btn);
              pinEls.set(p.id, btn);
            }
            btn.classList.toggle('draft', !String(p.note || '').trim());
            btn.classList.toggle('active', snapActivePinId === p.id);
            btn.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
            btn.style.display = '';
          });
        }
        pinEls.forEach((btn, id) => {
          if (!seen.has(id)) btn.style.display = 'none';
        });
        snapRaf = requestAnimationFrame(syncSnapPins);
      };

      sel?.addEventListener('change', () => loadBoard(Number(sel.value) || 0));
      prevBtn?.addEventListener('click', () => loadBoard(curIdx - 1));
      nextBtn?.addEventListener('click', () => loadBoard(curIdx + 1));
      pinsBtn?.addEventListener('click', () => {
        snapShowPins = !snapShowPins;
        pinsBtn.classList.toggle('on', snapShowPins);
        if (!snapShowPins) hideSnapPop();
      });
      clsBtn?.addEventListener('click', closeSnapshotViewer);
      stage?.addEventListener('click', hideSnapPop);

      loadBoard(0);
      snapRaf = requestAnimationFrame(syncSnapPins);
    }

    async function inlineBlobsInHtml(html) {
      let out = String(html || '');
      const blobUrls = Array.from(new Set((out.match(/\/_blob\/[A-Za-z0-9_-]+/g) || [])));
      for (const bu of blobUrls) {
        const dataUri = await blobToDataUri(bu);
        out = out.split(bu).join(dataUri);
      }
      return out;
    }

    function triggerHtmlDownload(filename, htmlText) {
      const blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 1000);
    }

    async function exportFrozenSnapshotHtml(ver) {
      const snap = ver && ver.snapshot;
      if (!snap || !Array.isArray(snap.boards) || !snap.boards.length) return false;
      toast(`正在打包「${ver.name}」冻结快照（${snap.boards.length} 张画板）…`);
      const docs = [];
      for (const b of snap.boards) {
        cache.delete(b.path);
        const raw = await getText(b.path);
        if (!raw) continue;
        const inlined = withSnapNavScript(await inlineBlobsInHtml(raw));
        docs.push({
          file: b.file,
          title: b.title || b.file.replace(/\.dc\.html$/i, ''),
          w: Number(b.w) || 1440,
          h: Number(b.h) || 960,
          html: inlined,
        });
      }
      if (!docs.length) {
        toast('未读取到冻结快照文件，请重新冻结后再试');
        return true;
      }
      const projTitle = (canvasData && canvasData.title) || 'Yayi-Design';
      const safeName = `${projTitle}-${ver.name}`.replace(/[\\/:*?"<>|]/g, '_') + '.html';
      if (docs.length === 1) {
        triggerHtmlDownload(safeName, docs[0].html);
        toast(`已导出「${ver.name}」冻结快照 HTML`);
        return true;
      }
      // 多张快照画板按原 Standalone 风格垂直平铺往下排列，无顶部导航条，点击画板间链接自动滚动定位
      const payload = JSON.stringify(docs).replace(/<\/script>/gi, '<\\/script>');
      const bundleHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escH(projTitle)} · ${escH(ver.name)}</title><style>*{box-sizing:border-box}html,body{margin:0;padding:0;background:#F4F5F7;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',system-ui,sans-serif}.stack{display:flex;flex-direction:column;align-items:center;gap:32px;padding:32px 24px}.board{width:100%;max-width:1440px;background:#fff;border-radius:10px;box-shadow:0 4px 20px rgba(15,23,42,.08);overflow:hidden}.board iframe{display:block;width:100%;border:0;background:#fff}</style></head><body><div class="stack" id="stack"></div><script>const D=${payload};const stack=document.getElementById('stack');const nodes=[];D.forEach((d,k)=>{const wrap=document.createElement('section');wrap.className='board';wrap.id='b-'+k;wrap.dataset.file=d.file;const fr=document.createElement('iframe');fr.style.height=(d.h||960)+'px';fr.srcdoc=d.html;fr.onload=function(){try{const doc=fr.contentDocument;const h=Math.max(d.h||960,(doc&&doc.body&&doc.body.scrollHeight)||0,(doc&&doc.documentElement&&doc.documentElement.scrollHeight)||0);if(h>0)fr.style.height=h+'px';}catch(e){}};wrap.appendChild(fr);stack.appendChild(wrap);nodes.push({file:d.file,el:wrap});});window.addEventListener('message',function(e){var m=e&&e.data;if(!m||m.type!=='__yayi_snap_nav'||!m.href)return;var f=String(m.href).trim().split('#')[0].split('?')[0].replace(/^\\.\\//,'').split('/').pop()||'';var hit=nodes.find(function(n){return n.file===f||n.file.toLowerCase()===f.toLowerCase()});if(hit)hit.el.scrollIntoView({behavior:'smooth',block:'start'});});<\/script></body></html>`;
      triggerHtmlDownload(safeName, bundleHtml);
      toast(`已导出「${ver.name}」冻结快照 HTML（${docs.length} 张画板）`);
      return true;
    }

    async function exportMarkedHtml() {
      await reloadCanvas(true);
      const ver = activeVer();
      if (ver && ver.snapshot && Array.isArray(ver.snapshot.boards) && ver.snapshot.boards.length > 0) {
        await exportFrozenSnapshotHtml(ver);
        return;
      }
      const marked = getMarkedBoardSet();
      if (!ver || marked.size === 0) {
        toast('当前版本还没有标记改动的画板');
        return;
      }
      const exps = typeof window.__baoyuExports === 'function' ? window.__baoyuExports() : [];
      const htmlExp = exps.find((x) => x && x.label === 'HTML' && typeof x.run === 'function');
      if (htmlExp && !htmlExp.disabled) {
        toast(`正在打包 ${ver.name}（${marked.size} 张改动画板）…`);
        window.__yayiExportMarkedSet = marked;
        try {
          htmlExp.run();
        } finally {
          setTimeout(() => {
            if (window.__yayiExportMarkedSet === marked) window.__yayiExportMarkedSet = null;
          }, 3000);
        }
        return;
      }
      toast('当前页面暂不支持导出 HTML，请切回画布视图后再试');
    }

    window.__yayiGetVerExportItem = () => {
      const ver = activeVer();
      if (!ver) return null;
      const hasSnap = !!(ver.snapshot && Array.isArray(ver.snapshot.boards) && ver.snapshot.boards.length);
      const cnt = hasSnap ? ver.snapshot.boards.length : getMarkedBoardSet().size;
      return {
        label: tr('htmlVerOnly'),
        description: hasSnap
          ? `${ver.name} · ${tr('snapDesc')}`
          : (cnt > 0 ? `${ver.name} · ${tr('markedDesc')}` : tr('noMarkedDesc')),
        run: () => void exportMarkedHtml(),
      };
    };

    function injectIntoNativeExportMenu() {
      const items = Array.from(document.querySelectorAll('[role="menuitem"], button')).filter((el) =>
        /Standalone web page/i.test(el.textContent || '')
      );
      items.forEach((htmlItem) => {
        const menu = htmlItem.parentElement;
        if (!menu || menu.querySelector('.__yayi-exp-item')) return;
        const ver = activeVer();
        const hasSnap = !!(ver && ver.snapshot && Array.isArray(ver.snapshot.boards) && ver.snapshot.boards.length);
        const cnt = hasSnap ? ver.snapshot.boards.length : getMarkedBoardSet().size;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = '__yayi-exp-item';
        btn.innerHTML = `<b>${escH(tr('htmlVerOnly'))}</b><small>${hasSnap ? `${escH(ver.name)} · ${escH(tr('snapDesc'))}` : (cnt > 0 ? `${escH(ver ? ver.name : 'v1.0')} · ${escH(tr('markedDesc'))}` : escH(tr('noMarkedDesc')))}</small>`;
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          exportMarkedHtml();
        });
        htmlItem.insertAdjacentElement('afterend', btn);
      });
    }

    window.__yayiVerApi = {
      isOnlyMarked: () => onlyMarked,
      setOnlyMarked: (v) => {
        onlyMarked = !!v;
        try { sessionStorage.setItem(ONLY_KEY, onlyMarked ? '1' : '0'); } catch (e) {}
        syncAll();
      },
      togglePopoverAt: async (anchorEl, onChangeCb) => {
        onExternalChange = onChangeCb || null;
        if (verPop.classList.contains('on')) {
          verPop.classList.remove('on');
          editingVerId = '';
          confirmDelVerId = '';
          return;
        }
        editingVerId = '';
        confirmDelVerId = '';
        await reloadCanvas(true);
        renderVerPop();
        verPop.classList.add('on');
        positionVerPop(anchorEl);
      },
      getMarkedBoardSet,
      isShowPins: () => showPins,
      toggleShowPins: () => {
        showPins = !showPins;
        try { sessionStorage.setItem('yayi-ver-show-pins-v1', showPins ? '1' : '0'); } catch (e) {}
        if (!showPins) closePinPop();
        applyCanvasVisuals();
        if (pinDrawerOpen) renderPinDrawer();
      },
      isPinDrawerOpen: () => pinDrawerOpen,
      togglePinDrawer: async () => {
        pinDrawerOpen = !pinDrawerOpen;
        if (pinDrawerOpen) await reloadCanvas(true);
        updateVerBtnLabel();
        renderPinDrawer();
      },
      getTotalPinCount: () => {
        const v = activeVer();
        return (v && Array.isArray(v.pins)) ? v.pins.length : 0;
      },
      getBoardPinCount: (file) => {
        const v = activeVer();
        if (!v || !Array.isArray(v.pins) || !file) return 0;
        return v.pins.filter((p) => p.file === file).length;
      },
      getSummary: () => {
        const ver = activeVer();
        return {
          version: ver ? ver.name : 'v1.0',
          markedCount: getMarkedBoardSet().size,
        };
      },
    };

    window.__yayiDecorateShareUrl = (rawUrl) => {
      try {
        const u = new URL(String(rawUrl || ''), location.href);
        const ver = activeVer();
        if (ver && ver.id) u.searchParams.set('yayiVer', ver.id);
        if (onlyMarked) u.searchParams.set('yayiOnly', '1');
        else u.searchParams.delete('yayiOnly');
        return u.toString();
      } catch (e) {
        return rawUrl;
      }
    };

    langListeners.push(() => syncAll());
    reloadCanvas(true).then(() => {
      mountVerBtn();
      syncAll();
    });

    let rafId = 0;
    const scheduleSync = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        mountVerBtn();
        applyCanvasVisuals();
        decoratePagesDropdownWithVer();
        injectIntoNativeExportMenu();
      });
    };

    // 逐帧跟踪画板标题位置（纯 GPU transform），缩放和平移画布时零漂移
    const trackLoop = () => {
      if (canvasData) applyCanvasVisuals();
      requestAnimationFrame(trackLoop);
    };
    requestAnimationFrame(trackLoop);

    const mo = new MutationObserver((records) => {
      for (const r of records) {
        if (verPop.contains(r.target) || verStrip.contains(r.target) || verOverlay.contains(r.target)
          || cpinPop.contains(r.target) || cpinDrawer.contains(r.target) || snapModal.contains(r.target)
          || (r.target && r.target.id === '__yayi_snap_play_ifr')
          || pinShield.contains(r.target) || pinBanner.contains(r.target) || pinHoverBox.contains(r.target)) continue;
        scheduleSync();
        break;
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', scheduleSync);
  }

  function boot() {
    buildUI();
    installFillPersistence();
    installNativePageSort();
    installVersionManager();
    installPlayPageSwitcher();
    window.addEventListener('pointerdown', onPageListPointerDown, true);
    window.addEventListener('mousedown', onPageListPointerDown, true);
    // 编辑器异步挂载 + React 可能重渲染，用 MutationObserver 持续兜底
    hideTopEntries();
    mountHandleIntoToolbar();
    // 不再设次数上限：用户在全屏预览里停留多久都可能，退出后要能自愈。
    // 这个定时器很轻（hideTopEntries/mountHandle 都是幂等 DOM 检查），保持低频常驻。
    const timer = setInterval(() => {
      hideTopEntries();
      mountHandleIntoToolbar();
    }, 600);
    const mo = new MutationObserver(() => {
      hideTopEntries();
      mountHandleIntoToolbar();
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    // 不主动断开：全屏预览退出后 React 会重建工具栏，需要持续兜底把入口按钮加回来。

    // 退出全屏预览（#play-… → 画布）时立即恢复入口按钮与面板选中态，
    // 不用等 600ms 定时器，避免用户感觉「页面列表不见了」。
    let wasPlay = /^#play-/.test(location.hash);
    window.addEventListener('hashchange', () => {
      const isPlay = /^#play-/.test(location.hash);
      if (wasPlay && !isPlay) {
        ensureHandle();
        mountHandleIntoToolbar();
        if (document.getElementById('__kit_mask')?.classList.contains('on')) positionPanel();
      }
      wasPlay = isPlay;
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

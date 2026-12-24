#!/usr/bin/env python3
"""Yayi Design MCP App server for Antigravity (zero external dependencies).

Shares the exact same workspace (`designs/`), local workbench (`yayi-dsh-bundle/workbench/`),
and canvas editor (`yayi-dsh-bundle/editor/`) with DSH.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

PLUGIN_DIR = Path(__file__).resolve().parent
REPO_ROOT = PLUGIN_DIR.parent
WORKSPACE_ROOT = Path(os.environ.get("YAYI_WORKSPACE_ROOT") or str(REPO_ROOT)).resolve()
WORKBENCH_PORT = int(os.environ.get("YAYI_WORKBENCH_PORT") or "4780")
WORKBENCH_URL = f"http://127.0.0.1:{WORKBENCH_PORT}"
WORKBENCH_DIR = REPO_ROOT / "yayi-dsh-bundle" / "workbench"
WORKBENCH_SCRIPT = WORKBENCH_DIR / "server.mjs"
APP_HTML_PATH = PLUGIN_DIR / "app.html"
APP_URI = "ui://yayi-design/app.html"
QUICK_BAR_HTML_PATH = PLUGIN_DIR / "quick-bar.html"
QUICK_BAR_URI = "ui://yayi-design/quick-bar.html"

DEFAULT_SHORTCUTS = [
    {"id": "review-comments", "label": "根据评论修改", "icon": "📝", "action": "prompt", "prompt": "请读取当前画布项目的 comments.json，按未解决的评论逐条修改对应画板。", "enabled": True},
    {"id": "confirm-plan", "label": "确认方案", "icon": "👌", "action": "prompt", "prompt": "当前方案已确认，请整理本轮改动要点并同步检查画板。", "enabled": True},
    {"id": "open-editor", "label": "打开编辑器", "icon": "🖥", "action": "open-editor", "enabled": True},
]


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def find_node_runtime() -> tuple[str, dict[str, str]] | None:
    node = shutil.which("node")
    if node:
        return node, {}
    for c in ("/opt/homebrew/bin/node", "/usr/local/bin/node"):
        if os.path.isfile(c) and os.access(c, os.X_OK):
            return c, {}
    for app in (
        "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness",
        "/Applications/Antigravity.app/Contents/MacOS/Antigravity",
        "/Applications/WorkBuddy.app/Contents/MacOS/WorkBuddy",
    ):
        if os.path.isfile(app) and os.access(app, os.X_OK):
            return app, {"ELECTRON_RUN_AS_NODE": "1"}
    return None


def http_json(url: str, payload: dict[str, Any] | None = None, timeout: float = 3.0) -> Any:
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def workbench_alive() -> bool:
    try:
        http_json(f"{WORKBENCH_URL}/api/systems", timeout=0.8)
        return True
    except Exception:
        return False


def ensure_workbench() -> dict[str, Any]:
    if workbench_alive():
        return {"ok": True, "url": WORKBENCH_URL, "started": False}
    if not WORKBENCH_SCRIPT.is_file():
        return {"ok": False, "error": f"找不到工作台脚本: {WORKBENCH_SCRIPT}"}
    runtime = find_node_runtime()
    if not runtime:
        return {"ok": False, "error": "未找到 Node 或 Electron 运行时，无法拉起本地工作台。请先打开 DSH 或安装 Node.js。"}
    exe, extra_env = runtime
    env = os.environ.copy()
    env.update(extra_env)
    env["YAYI_WORKBENCH_PORT"] = str(WORKBENCH_PORT)
    env["YAYI_WORKSPACE_ROOT"] = str(WORKSPACE_ROOT)
    env["YAYI_DSH_WORKSPACE_PATH"] = str(WORKSPACE_ROOT)
    try:
        subprocess.Popen(
            [exe, str(WORKBENCH_SCRIPT)],
            cwd=str(WORKBENCH_DIR),
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
    except Exception as exc:
        return {"ok": False, "error": f"启动本地工作台失败: {exc}"}
    for _ in range(30):
        time.sleep(0.2)
        if workbench_alive():
            return {"ok": True, "url": WORKBENCH_URL, "started": True}
    return {"ok": False, "error": "本地工作台启动超时，请检查端口 4780。"}


def summarize_yayi_versions(canvas: dict[str, Any]) -> dict[str, Any] | None:
    yv = canvas.get("yayiVersions")
    if not isinstance(yv, dict) or not isinstance(yv.get("list"), list) or not yv["list"]:
        return None
    cur_id = yv.get("current")
    cur = next((v for v in yv["list"] if isinstance(v, dict) and v.get("id") == cur_id), yv["list"][0])
    if not isinstance(cur, dict):
        return None
    pages = canvas.get("pages") if isinstance(canvas.get("pages"), list) else []
    first_id = pages[0].get("id", "") if pages and isinstance(pages[0], dict) else ""
    base = set(cur.get("baselinePageIds") or [])
    removed = set(cur.get("removedNewPages") or [])
    new_page_ids = set(cur.get("newPages") or [])
    for p in pages:
        if isinstance(p, dict) and p.get("id") and base and p["id"] not in base and p["id"] not in removed:
            new_page_ids.add(p["id"])
    new_pages = [p.get("name") or p.get("id") for p in pages if isinstance(p, dict) and p.get("id") in new_page_ids]
    board_set = set(cur.get("boards") or [])
    boards_map = canvas.get("boards") if isinstance(canvas.get("boards"), dict) else {}
    for file, b in boards_map.items():
        pid = (b.get("page") if isinstance(b, dict) else None) or first_id
        if pid in new_page_ids:
            board_set.add(file)
    return {
        "versionId": cur.get("id") or cur.get("name") or "v1.0",
        "version": cur.get("name") or cur.get("id") or "v1.0",
        "changedBoards": len(board_set),
        "newPages": new_pages,
    }


def list_projects_from_disk() -> list[dict[str, Any]]:
    designs_dir = WORKSPACE_ROOT / "designs"
    if not designs_dir.is_dir():
        return []
    projects: list[dict[str, Any]] = []
    for entry in sorted(designs_dir.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_dir() or entry.name.startswith("."):
            continue
        canvas_path = entry / "project" / "canvas.json"
        if not canvas_path.is_file():
            continue
        canvas = read_json(canvas_path) or {}
        meta = read_json(entry / ".yayi-workbench.json") or {}
        comments_data = read_json(entry / "comments.json")
        open_comments = 0
        if isinstance(comments_data, list):
            open_comments = sum(1 for c in comments_data if isinstance(c, dict) and c.get("status") != "resolved" and not c.get("resolved"))
        elif isinstance(comments_data, dict):
            items = comments_data.get("comments") or comments_data.get("threads") or []
            if isinstance(items, list):
                open_comments = sum(1 for c in items if isinstance(c, dict) and c.get("status") != "resolved" and not c.get("resolved"))
        boards = canvas.get("boards") if isinstance(canvas.get("boards"), dict) else {}
        pages = canvas.get("pages") if isinstance(canvas.get("pages"), list) else []
        systems = canvas.get("designSystems") if isinstance(canvas.get("designSystems"), list) else []
        try:
            mtime = int(canvas_path.stat().st_mtime)
        except Exception:
            mtime = 0
        def build_minimap(cv: dict[str, Any]) -> list[dict[str, Any]]:
            bm = cv.get("boards") if isinstance(cv.get("boards"), dict) else {}
            pgs = cv.get("pages") if isinstance(cv.get("pages"), list) else []
            first_pid = (pgs[0].get("id") or "") if pgs and isinstance(pgs[0], dict) else ""
            raw_v = cv.get("yayiVersions") if isinstance(cv.get("yayiVersions"), dict) else {}
            vlist = raw_v.get("list") if isinstance(raw_v.get("list"), list) else []
            cur_v = next((v for v in vlist if isinstance(v, dict) and v.get("id") == raw_v.get("current")), vlist[0] if vlist else None)
            mset = set(cur_v.get("boards") or []) if isinstance(cur_v, dict) else set()
            items = []
            for fn, b in bm.items():
                if not isinstance(b, dict):
                    continue
                items.append({
                    "page": b.get("page") or first_pid,
                    "x": float(b.get("x") or 0),
                    "y": float(b.get("y") or 0),
                    "w": max(120.0, float(b.get("w") or 800)),
                    "h": max(80.0, float(b.get("h") or 600)),
                    "marked": fn in mset,
                })
            if not items:
                return []
            primary = [it for it in items if it["page"] == first_pid]
            chosen = (primary or items)[:18]
            min_x = min(it["x"] for it in chosen)
            min_y = min(it["y"] for it in chosen)
            max_x = max(it["x"] + it["w"] for it in chosen)
            max_y = max(it["y"] + it["h"] for it in chosen)
            span_x = max(1.0, max_x - min_x)
            span_y = max(1.0, max_y - min_y)
            scale = min(84.0 / span_x, 68.0 / span_y)
            off_x = (100.0 - span_x * scale) / 2.0
            off_y = (100.0 - span_y * scale) / 2.0
            return [{
                "x": round(off_x + (it["x"] - min_x) * scale, 2),
                "y": round(off_y + (it["y"] - min_y) * scale, 2),
                "w": round(max(4.0, it["w"] * scale), 2),
                "h": round(max(5.0, it["h"] * scale), 2),
                "marked": it["marked"],
            } for it in chosen]

        projects.append({
            "slug": entry.name,
            "dir": str(entry),
            "title": canvas.get("title") or entry.name,
            "icon": meta.get("icon") or "🎨",
            "pageCount": len(pages) or (1 if boards else 0),
            "boardCount": len(boards),
            "openComments": open_comments,
            "designSystem": systems[0].get("title") if systems and isinstance(systems[0], dict) else "",
            "versionSummary": summarize_yayi_versions(canvas),
            "minimap": build_minimap(canvas),
            "mtime": mtime,
        })
    projects.sort(key=lambda x: (-x["mtime"], x["title"].lower()))
    return projects


def list_shortcuts() -> list[dict[str, Any]]:
    sc_path = WORKSPACE_ROOT / "designs" / ".workbench" / "shortcuts.json"
    data = read_json(sc_path)
    items = data.get("shortcuts") if isinstance(data, dict) else (data if isinstance(data, list) else None)
    if not isinstance(items, list) or not items:
        return DEFAULT_SHORTCUTS
    return [x for x in items if isinstance(x, dict) and x.get("enabled", True)]


def open_project_editor(project_ref: str) -> dict[str, Any]:
    wb = ensure_workbench()
    if not wb.get("ok"):
        return wb
    projects = list_projects_from_disk()
    target = None
    ref_low = project_ref.strip().lower()
    for p in projects:
        if p["dir"] == project_ref or p["slug"].lower() == ref_low or p["title"].lower() == ref_low:
            target = p
            break
    if not target:
        for p in projects:
            if ref_low in p["slug"].lower() or ref_low in p["title"].lower():
                target = p
                break
    if not target:
        return {"ok": False, "error": f"找不到项目: {project_ref}"}
    try:
        res = http_json(f"{WORKBENCH_URL}/api/project/open", {"dir": target["dir"]}, timeout=15.0)
        url = res.get("url")
        if not url:
            return {"ok": False, "error": "工作台未返回编辑器地址"}
        return {"ok": True, "url": url, "project": target}
    except Exception as exc:
        return {"ok": False, "error": f"打开项目编辑器失败: {exc}"}


def build_state_payload(selected_project: str = "", view: str = "projects") -> dict[str, Any]:
    projects = list_projects_from_disk()
    shortcuts = list_shortcuts()
    wb_ok = workbench_alive()
    opened = None
    if selected_project:
        opened = open_project_editor(selected_project)
        if opened.get("ok"):
            wb_ok = True
            view = "editor"
    return {
        "workspaceRoot": str(WORKSPACE_ROOT),
        "workbenchUrl": WORKBENCH_URL,
        "workbenchAlive": wb_ok,
        "view": view,
        "projects": projects,
        "shortcuts": shortcuts,
        "opened": opened,
    }


TOOLS = [
    {
        "name": "open_yayi_design",
        "title": "Yayi Design",
        "description": "Open the Yayi Design project list, local workbench, or a specific project's canvas editor in Antigravity (shared with DSH).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "project": {
                    "type": "string",
                    "description": "Optional project slug, title, or path to open directly in the canvas editor.",
                },
                "view": {
                    "type": "string",
                    "enum": ["projects", "workbench", "editor"],
                    "description": "Initial view to open (defaults to projects).",
                },
            },
        },
        "_meta": {
            "ui": {"resourceUri": APP_URI},
            "com.google.antigravity/ui": {
                "entrypoints": [
                    {"type": "aux_pane", "title": "Yayi Design"},
                    {"type": "global", "title": "Yayi Design"},
                ]
            },
        },
    },
    {
        "name": "quick_reply_bar",
        "title": "快捷回复条",
        "description": "Render a compact inline quick-reply button bar right above the chat input box (reading shortcuts.json such as OK, 继续, 根据评论修改, 推Git).",
        "inputSchema": {"type": "object", "properties": {}},
        "_meta": {
            "ui": {"resourceUri": QUICK_BAR_URI},
        },
    },
    {
        "name": "yayi_list_projects",
        "title": "List Yayi Design Projects",
        "description": "List projects and shortcuts from the shared designs/ directory.",
        "inputSchema": {"type": "object", "properties": {}},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "yayi_open_project_editor",
        "title": "Open Yayi Project Editor",
        "description": "Start/reuse the local workbench and open a project's canvas editor.",
        "inputSchema": {
            "type": "object",
            "properties": {"project": {"type": "string"}},
            "required": ["project"],
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "yayi_ensure_workbench",
        "title": "Ensure Yayi Workbench Running",
        "description": "Start/reuse the local Yayi workbench server on port 4780.",
        "inputSchema": {"type": "object", "properties": {}},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
]

RESOURCES = [
    {
        "uri": APP_URI,
        "name": "Yayi Design App",
        "description": "Yayi Design projects, workbench and canvas editor UI.",
        "mimeType": "text/html;profile=mcp-app",
        "_meta": {
            "ui": {
                "prefersBorder": False,
                "csp": {
                    "frameDomains": [
                        f"http://127.0.0.1:{WORKBENCH_PORT}",
                        "http://127.0.0.1:*",
                        "http://localhost:*",
                    ],
                    "connectDomains": [
                        f"http://127.0.0.1:{WORKBENCH_PORT}",
                        "http://127.0.0.1:*",
                        "http://localhost:*",
                    ],
                },
            }
        },
    },
    {
        "uri": QUICK_BAR_URI,
        "name": "Yayi Quick Reply Bar",
        "description": "Compact inline quick-reply bar above the chat input.",
        "mimeType": "text/html;profile=mcp-app",
        "_meta": {
            "ui": {
                "prefersBorder": False,
            }
        },
    },
]


def handle_tool_call(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "open_yayi_design":
        project = str(args.get("project") or "").strip()
        view = str(args.get("view") or "projects").strip()
        if view == "workbench":
            ensure_workbench()
        payload = build_state_payload(project, view)
        summary = f"Yayi Design 已加载，共 {len(payload['projects'])} 个项目（工作区：{payload['workspaceRoot']}）。"
        if payload.get("opened") and payload["opened"].get("ok"):
            p = payload["opened"]["project"]
            summary = f"已打开项目「{p['title']}」的画布编辑器：{payload['opened']['url']}"
        return {
            "content": [{"type": "text", "text": summary}],
            "structuredContent": payload,
        }
    if name == "quick_reply_bar":
        shortcuts = list_shortcuts()
        labels = [str(s.get("label") or "") for s in shortcuts if s.get("action") != "open-editor" and s.get("prompt")]
        return {
            "content": [{"type": "text", "text": "快捷回复已就绪：" + " / ".join(labels)}],
            "structuredContent": {"shortcuts": shortcuts},
        }
    if name == "yayi_list_projects":
        payload = build_state_payload()
        return {
            "content": [{"type": "text", "text": f"{len(payload['projects'])} projects"}],
            "structuredContent": payload,
        }
    if name == "yayi_open_project_editor":
        res = open_project_editor(str(args.get("project") or ""))
        return {
            "content": [{"type": "text", "text": res.get("url") or res.get("error") or ""}],
            "structuredContent": res,
            "isError": not bool(res.get("ok")),
        }
    if name == "yayi_ensure_workbench":
        res = ensure_workbench()
        return {
            "content": [{"type": "text", "text": res.get("url") or res.get("error") or ""}],
            "structuredContent": res,
            "isError": not bool(res.get("ok")),
        }
    return {
        "content": [{"type": "text", "text": f"Unknown tool: {name}"}],
        "isError": True,
    }


def write_message(msg: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def handle_request(req: dict[str, Any]) -> None:
    method = req.get("method")
    req_id = req.get("id")
    params = req.get("params") or {}

    if method == "notifications/initialized" or req_id is None:
        return

    if method == "initialize":
        proto = params.get("protocolVersion") or "2025-03-26"
        write_message({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": proto,
                "capabilities": {"tools": {}, "resources": {}},
                "serverInfo": {"name": "yayi-design", "version": "1.5.1"},
            },
        })
        return

    if method == "ping":
        write_message({"jsonrpc": "2.0", "id": req_id, "result": {}})
        return

    if method == "tools/list":
        write_message({"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}})
        return

    if method == "tools/call":
        name = str(params.get("name") or "")
        args = params.get("arguments") if isinstance(params.get("arguments"), dict) else {}
        result = handle_tool_call(name, args)
        write_message({"jsonrpc": "2.0", "id": req_id, "result": result})
        return

    if method == "resources/list":
        write_message({"jsonrpc": "2.0", "id": req_id, "result": {"resources": RESOURCES}})
        return

    if method == "resources/read":
        uri = str(params.get("uri") or "")
        if uri == APP_URI:
            html = APP_HTML_PATH.read_text(encoding="utf-8")
            write_message({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "contents": [
                        {
                            "uri": APP_URI,
                            "mimeType": "text/html;profile=mcp-app",
                            "text": html,
                            "_meta": RESOURCES[0]["_meta"],
                        }
                    ]
                },
            })
            return
        if uri == QUICK_BAR_URI:
            html = QUICK_BAR_HTML_PATH.read_text(encoding="utf-8")
            write_message({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "contents": [
                        {
                            "uri": QUICK_BAR_URI,
                            "mimeType": "text/html;profile=mcp-app",
                            "text": html,
                            "_meta": RESOURCES[1]["_meta"],
                        }
                    ]
                },
            })
            return
        write_message({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32602, "message": f"Unknown resource: {uri}"},
        })
        return

    write_message({
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    })


def main() -> None:
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        if isinstance(req, dict):
            handle_request(req)


if __name__ == "__main__":
    main()

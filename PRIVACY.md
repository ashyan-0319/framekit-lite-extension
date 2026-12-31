# Framekit Lite 2.1 · 数据和权限 / Privacy

扩展没有自建服务器、登录、分析或自动上传功能。编辑普通网页是在浏览器里预览，不会直接改写线上源码。页面自身的脚本可能观察到 DOM 改动，也可能正常发起网络请求。请仅在你获准使用的页面上操作。

| 权限 | 触发时机与用途 |
| --- | --- |
| activeTab | 点击工具栏图标或使用扩展快捷键后临时访问当前网页。手动生成截图时读取当前标签页的可见区域。 |
| scripting | 在获准的页面点选、读样式、测距、试改文字和样式。 |
| sidePanel | 显示 Chrome 侧栏。 |
| 可选 HTTP / HTTPS 站点访问 | 仅选择「记住此站」并确认后，才会授予对应协议和主机的访问权限，涵盖其路径和端口。通过「…」→「取消记住此站」或 Chrome 扩展详情撤销。 |
| 文件网址 | 由用户在 Chrome 扩展详情开启或关闭。按需使用本地 HTML，另存时手动选取原始文件。 |

## 保留和删除

- 草稿以完整网址的 SHA-256 摘要区分。摘要只用于索引，草稿未经加密。选择器、原值、改动值、色板条目名称、改过的文字、视口尺寸和批注等可能保留在扩展本地存储中。打开对应地址后点「修改」→「清空草稿」。关闭侧栏只还原预览。
- 面板模式、色板和首次教程标记也保存在本机。点任意色块 →「色板」→「移除色板」，不会删除草稿里先前选用的颜色名称。卸载扩展会移除其本地存储。下载、剪贴板及已转交的副本需要另行处理。
- 选区颜色默认只读取选中图层的实色。开启「包含子图层」后，会额外读取选区内子图层的样式和选择器，最多合计 60 层。参考线仅用于预览。导出选区图片会截取当前可见选区，包含页面背景及遮挡，文件由浏览器下载。
- 编号截图会在内存中处理当前可见画面，裁出的区域可能含周边信息。预览可点「移除」。导出的 HTML 副本保留原有内容及脚本，可能仍含链接或敏感内容。
- 清单可能包含站点主机名或文件名、选择器、视口、前后值、批注和使用过的颜色名称。复制会写入系统剪贴板。确认打开 Codex 时，会通过本机应用链接转交清单文字。请核对操作系统、剪贴板同步和接收应用的隐私设置。无需 AI 账号即可使用基础编辑功能。

## English

Framekit uses no hosted backend, analytics or automatic uploads. Chrome grants temporary tab access on activation. Scripting powers selection and previews. The side panel displays controls. Optional site access covers the selected protocol and host across paths and ports until revoked. Local files require Chrome's separate file access switch. Sites can observe page edits and make their own requests.

Drafts are stored unencrypted in extension local storage under a hash of the full URL. They may include selectors, edited text, original and new values, viewport dimensions, chosen color names and notes. Clear the current draft via 修改 → 清空草稿. The palette, inspector preference and tour flag are stored separately on this device. Remove the palette via 色板 → 移除色板. Previously used names can remain in drafts. Uninstalling clears extension storage.

Selection colors can optionally include descendants, up to 60 layers. Layout guides are temporary. Exporting a selection crops a screenshot of its visible bounds, including the background and any overlapping content. Numbered captures process a visible-tab screenshot in memory and may include nearby content. Remove previews with 移除. HTML copies retain source content and scripts. Copy writes to the system clipboard. Confirming a Codex handoff passes text through a local app URL. Review filenames, hostnames, selectors, notes, palette names and images before sharing. Downloads, clipboard history and data sent to other apps must be managed separately.

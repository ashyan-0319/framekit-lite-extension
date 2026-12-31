# Framekit Lite 2.1.5 安装指引

适用于希望安装本包的用户。使用用户当前的桌面版 Google Chrome 116 或更高版本。只在用户授权的 Chrome 配置中操作，多个配置无法区分时先核对。全套运行文件已经编译，安装不需要 Node.js、npm或服务器。

## 1. 核对文件

安全解压到新目录，定位和本文同级的 `Framekit-Lite/manifest.json`。应有 12 个运行及许可文件，清单版本 3，名称 Framekit Lite，版本 2.1.5。用同级的 `SHA256SUMS.txt` 核对扩展及附带文档、示例的内容，文件缺失、多出或不匹配时停止。校验可发现文件损坏，不能证明来源可信。

macOS 可在本文所在目录执行 `shasum -a 256 -c SHA256SUMS.txt`，Linux 使用 `sha256sum -c SHA256SUMS.txt`。Windows 可使用 PowerShell 的 `Get-FileHash -Algorithm SHA256` 逐项核对。

## 2. 保存到固定位置

先在 `chrome://extensions/` 检查有无已安装的 Framekit Lite。已有同版本且可用时直接验证。升级已解压版本时确认原路径和用户意愿，先备份旧文件，保留原加载路径并点扩展自身的「重新加载」。不要卸载原扩展、覆盖未知文件或降级，避免丢失草稿。

顶层 examples 是练习文件，不需要向页面注入任何代码，安装时不要自动导入色板。首次安装时只复制内层 `Framekit-Lite` 目录。建议长期保存到以下位置，不从临时目录直接加载。

- macOS 使用 `~/Library/Application Support/Framekit/Framekit-Lite`
- Windows 使用 `%LOCALAPPDATA%\Framekit\Framekit-Lite`
- Linux 使用 `~/.local/share/framekit/Framekit-Lite`

## 3. 在 Chrome 中加载

本包是从源码构建的本地扩展，未通过 Chrome 商店审核。说明来源和权限，按用户及设备要求完成安装确认。扩展使用 activeTab、scripting、sidePanel，在用户启用时读取并预览当前页面，可按用户操作生成可见区域截图。HTTP 和 HTTPS 主机权限只供可选的「记住此站」。不要主动授予长期站点权限或所有网站权限。

1. 通过 Chrome 正常界面访问 `chrome://extensions/`，必要时打开开发者模式，选择「加载已解压的扩展程序」。
2. 在系统文件选择器中选择直接包含 `manifest.json` 的固定目录。macOS 可用 ⇧⌘G 输入绝对路径。不要选择 ZIP 或说明文件所在的外层文件夹。
3. 检查扩展已启用且版本为 2.1.5。按用户要求从拼图菜单固定图标。只有用户需要编辑本地 HTML 时才在扩展详情中开启「允许访问文件网址」。
4. 如果组织策略禁止加载，说明原因并联系 IT。不要改写 Chrome 配置文件或绕过设备策略。如果 Codex 不能控制 Chrome 或系统文件选择器，提供已准备好的绝对路径及剩余点击步骤。

## 4. 验证

在用户同意的普通测试页（例如 `https://example.com/`）点击工具栏的 Framekit 图标，确认侧栏打开。记录首次连接时是否出现「快速上手」。直接点网页上的一段文字即可进入属性面板，检查宽高、字号和文字颜色是否有值，再确认属性末尾有批注框。如果本次验证收起了首次教程，请通过侧栏右上角「…」→「快速上手」重新打开，留给用户查看。无需改动页面、发送内容或保存截图。避免用 Chrome 内部页、扩展商店或新标签页验证。向用户报告版本、目录、验证结果及尚未完成的操作。

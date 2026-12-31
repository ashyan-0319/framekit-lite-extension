<img src="src/lite/icons/128.png" alt="" width="52" align="left">

# Framekit Lite user guide

**Try a design change in Chrome. Hand the exact edits to a developer or AI assistant.**

[Overview](README.md) · [简体中文](README.zh-CN.md) · [Download](https://github.com/ashyan-0319/framekit-lite-extension/releases/latest) · [Install with Codex (Chinese)](INSTALL-CODEX.md) · [Privacy](PRIVACY.md) · [Contributing](CONTRIBUTING.md)

Select an element on a website or a local HTML page. Measure spacing, edit styles and text, then copy a list of selectors, before-and-after values and notes. The extension UI and generated handoff are in Simplified Chinese.

![Measure a 14 px gap between tabs](docs/gap.png)

## Install

Download **Framekit-Lite-2.1.5-Codex.zip** from Releases. The automatic source archives require a [local build](CONTRIBUTING.md). Use desktop Chrome 116 or later. This unpacked extension has not been reviewed by the Chrome Web Store.

- **Codex** — Attach the ZIP to a local Codex session with computer access and ask it to extract the archive, follow INSTALL-CODEX.md, pin Framekit Lite in Chrome and verify selection on example.com.
- **Manual** — Keep the inner Framekit-Lite directory in a permanent location. In chrome://extensions/ enable Developer mode, choose **Load unpacked** and select the directory containing manifest.json. Enable **Allow access to file URLs** only for local HTML.
- **Upgrade** — Copy important notes, export your palette and back up the previous folder. Close the panel, update the files in the same location and reload the extension. Uninstalling can remove local data. There is no auto-update.

## Try it in one minute

1. Enable **Allow access to file URLs** for Framekit Lite and open `examples/playground.html` from the unzipped folder in Chrome. Click the extension icon. The last step highlights the mode switch. Choose 简洁 or 专业 to switch immediately. 完成 dismisses the guide. Replay the tour from **… → 快速上手**.
2. Pick **Join workshop**. Hold Option or Alt and hover over **Details** to see a 20 px gap when the buttons are on the same row. Click while holding the key to pin the measurement. Esc releases it.
3. Change H from 36 to 44 and 圆角 from 8 to 22. Drag a numeric label to fine-tune it. Double-click plain text to edit. Hold Space to compare with the original.
4. Add a note at the bottom of the inspector. Open **修改** to review changes and optionally capture a numbered screenshot. **复制改动点** copies the text. **交给 Codex** opens a prefilled conversation after confirmation.
5. **操作网页** restores ordinary page interaction. Closing the panel removes previews. Drafts are stored locally per URL. For a local file, **另存 HTML** creates a copy from the original source. Keep external assets alongside it.

## Wrap a flex layout

Use the dropdown on the left of the toolbar to switch between 简洁 (simple, the default) and 专业 (Pro). Chrome remembers the choice locally. Both views share the selection, edits, notes and undo history. Returning to simple clears temporary guides and the aspect ratio lock.

Switch to 专业 and select the parent flex container. Under 自动布局, choose 横向 (row) or 纵向 (column). Toggle 换行 for wrapping rows or 换列 for wrapping columns. Constrain the container width or height to see wrapping. 列间距 and 行间距 control the column and row gaps independently.

![Flex wrapping in the live inspector](docs/wrap.png)

[View the simple inspector](docs/parameters.png). Use 位置 for coordinates, positioning, pinning, rotation, flips and alignment. Moving a selection uses CSS translate and retains its original space. Align relative to the parent or Shift-select multiple layers and align to the group. Distribution requires at least three layers.

自动布局 switches between normal document flow, vertical or horizontal flex, and grid. The nine-point control sets alignment. Change row and column gaps, grid tracks, paired or independent padding, clipping and min/max sizes. Size modes use CSS fixed sizes, fit-content, 100% or auto. Parent constraints and transforms can affect the outcome.

外观 and 描边 control blending, visibility, corners, solid fills and borders. Under 效果, use 添加效果 to add drop shadows, inner shadows, layer blur or background blur. Change a shadow color with its swatch, open its settings with the sliders button or remove an individual effect with the minus button. 选区颜色 can include descendants up to 60 layers. Guides are temporary. 导出 saves the fully visible selection as a PNG, JPEG or WebP screenshot including the background and any overlap. Scaling resamples the screenshot.

## Bring your own colors

Click a color swatch, choose **色板**, then try **试用示例色板** or import a [JSON palette](examples/palette.json). Search by name or hex. Click a swatch or press Enter to apply the first search result and close the picker. Use Undo to revert. In **自定义**, preview a custom color and use **应用** to commit or Esc to cancel.

One palette per browser profile, up to 64 KiB and 256 colors. Provide a name and a colors object mapping unique names to #RRGGBB or #RRGGBBAA strings. Names allow 1–64 letters, marks, numbers, spaces, dots, slashes, underscores or hyphens with no surrounding whitespace. Export before replacing. Palette management takes effect immediately and is independent of preview cancellation.

Hand-offs include the chosen color name and literal value. Editing it manually clears the name. HTML exports use literal colors. There is no live binding to Figma or CSS variables.

## Limits and licensing

Chrome internal pages, the extension store, cross-origin frame contents and objects inside canvas elements are unsupported. Dynamic sites may replace previews. Page scripts can observe DOM edits. Read the [privacy notes](PRIVACY.md) before sharing a screenshot or handoff.

Original Framekit Lite code is available under the [MIT License](LICENSE). Adapted [DevStyle](vendor/LICENSE.devstyle) code and other dependencies retain their [respective licenses](docs/THIRD-PARTY.md). See [security reporting](SECURITY.md) and [changes](CHANGELOG.md).

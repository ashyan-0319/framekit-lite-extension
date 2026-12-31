# Framekit Lite UI conventions

Framekit uses a white inspector with dark text. A raised white segment identifies the current choice. A blue tint shows an independent option is on. A black button performs the primary action.

## Choose the control

| User intent | Examples | State and appearance |
| --- | --- | --- |
| Choose one view or direction | 点选元素 / 操作网页, 当前 / 同类 / 选中态, horizontal / vertical / grid, 自定义 / 色板 | Use `.modes` or `.segments`. The selected button has an `ink` label and icon on a raised `paper` surface. Others use `muted` on the `field` track. Keep the selected surface on hover. |
| Turn an option on or off | 换行 / 换列, 反转排列顺序 | Use `button.toggle`. On uses `accent` on `selected`. Hover while on uses `selectedHover`. Off returns to the neutral control. A direction and either toggle can be active simultaneously. |
| Choose a specific target | Alignment cell, palette row, selected menu item | Use a blue mark on a light blue background. Preserve the check, alignment bars or radio indicator. Hovering another choice must leave the current mark visible. |
| Edit a value | Width, gap, fill | Keep the value in dark ink. Tint the edited field and label. Scope the tint to `.field.edited` and `.entry.edited`. An edited button group only exposes its reset action. |
| Commit a primary action | 复制改动点, 完成, 应用 | Use `.primary` with white content on `primary`. Keep hover and press dark. Disabled actions use neutral colors. |
| Navigate with a keyboard | Buttons, checkboxes, text inputs and selects | Use a blue focus outline or inset ring. Focus and hover must not erase the selected mark. |
| Inspect or measure a page | Hover, selection, text editing, spacing | Use a blue outline with a light outer edge. Use blue dimension badges, red measurement guides and darker red measurement badges. Keep the inspected page and imported palette colors intact. |

## Implementation

- Edit [theme.js](../src/lite/theme.js) for colors. The build exposes each key as a CSS custom property, and the page overlay and capture code import the same object. Keep component styles in [panel.css](../src/lite/panel.css). Edit sources and rebuild before testing.
- Use the same state for the visual class and `aria-pressed`. Use native radios, checkboxes and selects where applicable. Toggle labels and SVG strokes inherit the button color. Changes to a parent group must not recolor nested labels.
- Use the system font stack with SF Pro first. Keep control labels at 12–13 px, section headings at 13 px semibold and hints at 11–12 px. Use tabular figures for measurements. Keep panel gutters at 16 px, compact gutters at 12 px and control gaps at 6–8 px.
- Preserve the 28 px toolbar controls and 30–32 px fields. Keep reset actions separate from the active control. In narrow panels, hide optional direction captions before hiding the wrap label or its reset action.

## Verification

1. Run `npm run check` to check color references, contrast, offline behavior and the package. Text pairs require at least 4.5∶1. Focus and selection outlines require at least 3∶1 against the tested surfaces.
2. Follow the [browser test setup](../CONTRIBUTING.md#test-the-browser) and run `npm run test:browser`. The suite checks computed foregrounds, backgrounds, icons and nested labels after transitions settle. New controls should have a selected and a reset case.
3. Inspect normal and 270 px panels. Combine a selected direction with wrapping and reverse, hover each, undo and reset them. Check focus, light and dark pages, and a 16 px target. Check both inspector modes and the color picker.

<img src="src/lite/icons/128.png" alt="" width="48" align="left">

# Framekit Lite

Framekit Lite is a Chrome extension that lets you **edit a webpage visually**. Click an element to measure spacing, resize a button, or change text and colors. Copy the before-and-after values for a developer or AI assistant.

It works on websites and local HTML files. Previewing changes leaves the live site untouched.

**[Download for Chrome (ZIP)](https://github.com/ashyan-0319/framekit-lite-extension/releases/download/v2.1.5/Framekit-Lite-2.1.5-Codex.zip)** · [简体中文](README.zh-CN.md)

<a name="安装"></a>

## Install in Chrome

Requires Chrome 116 or later on desktop. The interface and copied notes are in Simplified Chinese. This ZIP hasn’t been reviewed by the Chrome Web Store.

1. Unzip the download and keep the folder somewhere permanent.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and select the inner `Framekit-Lite` folder containing `manifest.json`.
4. Open Chrome’s **Extensions** menu (the puzzle piece) and pin **Framekit Lite**.

**For local HTML files**, open **Framekit Lite → Details** in `chrome://extensions/` and enable **Allow access to file URLs**.

**Using Codex?** You can also attach the ZIP to a local Codex session with computer access and ask it to install Framekit Lite using `INSTALL-CODEX.md`.

## How to use it

Open `examples/playground.html` from the unzipped folder in Chrome, then click the **Framekit Lite** toolbar icon. If the tour appears, click **跳过** (Skip) to start editing.

1. **Select a button.** Click **Join workshop** to see its size and styles in the side panel.
2. **Measure the gap.** Hold **Option** on Mac or **Alt** on Windows or Linux and hover over **Details**. The red label shows a **20 px** gap when the buttons are side by side.

   <img src="docs/playground.png" width="390" alt="Framekit Lite showing 20 pixels between Join workshop and Details">

3. **Try an edit.** Release the key and change **H** (height) from **36** to **44**. Press Enter, then hold **Space** on the page to compare with the original.
4. **Share the changes.** Click **复制改动点** (Copy changes) and paste the before-and-after values into a message or AI chat. For a local file, use **另存 HTML** (Save HTML as) to save a copy.

On a website, click the same toolbar icon and select any button, heading, or image to get started.

[Full guide](README.en.md) · [Privacy](PRIVACY.md) · [MIT License](LICENSE)

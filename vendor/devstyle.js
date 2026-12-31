// Adapted from DevStyle v2.7.2, src/content/copy-css.js and scrub.js. MIT, see LICENSE.devstyle.
export function getUniqueSelector(element) {
    if (element === document.documentElement) {
        return "html";
    }

    if (element === document.body) {
        return "body";
    }

    const parts = [];
    let node = element;

    while (node && node.nodeType === Node.ELEMENT_NODE && node !== document.documentElement) {
        if (node.id) {
            const idSelector = `#${CSS.escape(node.id)}`;

            if (matchesOnly(idSelector, node)) {
                parts.unshift(idSelector);

                const selector = parts.join(" > ");

                if (matchesOnly(selector, element)) {
                    return selector;
                }

                break;
            }
        }

        if (node === document.body) {
            parts.unshift("body");
            break;
        }

        let part = node.tagName.toLowerCase();

        const classes = [...node.classList].filter(isStableClass).slice(0, 2);

        if (classes.length) {
            part += classes.map((name) => `.${CSS.escape(name)}`).join("");
        }

        const parent = node.parentElement;

        if (parent) {
            const siblingsMatching = [...parent.children].filter((child) =>
                safeMatches(child, part),
            );

            if (siblingsMatching.length > 1) {
                const sameTag = [...parent.children].filter(
                    (child) => child.tagName === node.tagName,
                );

                part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
            }
        }

        parts.unshift(part);

        const selector = parts.join(" > ");

        if (matchesOnly(selector, element)) {
            return selector;
        }

        node = parent;
    }

    return parts.join(" > ");
}

// Skip classes that look generated (CSS modules, styled-components
// hashes) or state classes that may not be there next time.
export function isStableClass(name) {
    if (/^(active|selected|open|hidden|disabled|checked|current|hover|focus|ready|loading)$/.test(name) || name.startsWith("devstyle")) return false;
    if (/^(is|has)-/.test(name)) return false;
    if (/^(css|sc|jsx|svelte|emotion)-[a-z0-9]+$/i.test(name)) return false;
    if (/[a-z0-9]{6,}_[a-z0-9]{5,}$/i.test(name)) return false;
    return true;
}

function safeMatches(element, selector) {
    try {
        return element.matches(selector);
    } catch {
        return false;
    }
}

function matchesOnly(selector, element) {
    try {
        const matches = document.querySelectorAll(selector);
        return matches.length === 1 && matches[0] === element;
    } catch {
        return false;
    }
}

export function setupNumberScrubbing(panel) {
    panel
        .querySelectorAll('.devstyle-field input[type="number"][data-property]')
        .forEach((input) => {
            const field = input.closest(".devstyle-field");
            const label = field?.querySelector(":scope > label");

            if (!label) {
                return;
            }

            field.classList.add("is-scrubbable");
            label.title = "左右拖动调整 · Shift ×10 · ⌥ ×0.1";

            label.addEventListener("pointerdown", (event) => {
                if (event.button !== 0) return;

                event.preventDefault();

                const startX = event.clientX;
                const startValue = parseFloat(input.value) || 0;
                const decimals = (input.step || "1").includes(".") || startValue % 1 ? 2 : 0;

                label.setPointerCapture(event.pointerId);
                panel.classList.add("is-scrubbing");

                const move = (moveEvent) => {
                    const step = moveEvent.shiftKey ? 10 : moveEvent.altKey ? 0.1 : 1;
                    // 2px of mouse movement per step feels controlled.
                    const delta = Math.round((moveEvent.clientX - startX) / 2) * step;
                    const next = +(startValue + delta).toFixed(moveEvent.altKey ? 1 : decimals);

                    if (String(next) !== input.value) {
                        input.value = next;
                        input.dispatchEvent(new Event("input", { bubbles: true }));
                    }
                };

                // Chrome batches pointermove to the next frame, so a quick
                // drag can end before any move arrives: apply the final
                // position on release too.
                const end = (endEvent) => {
                    if (endEvent?.type === "pointerup") move(endEvent);

                    label.removeEventListener("pointermove", move);
                    label.removeEventListener("pointerup", end);
                    label.removeEventListener("pointercancel", end);
                    panel?.classList.remove("is-scrubbing");
                    input.dispatchEvent(new Event("change", { bubbles: true }));
                };

                label.addEventListener("pointermove", move);
                label.addEventListener("pointerup", end);
                label.addEventListener("pointercancel", end);
            });

            // Shift + arrow = ±10 (plain arrows already step by 1).
            input.addEventListener("keydown", (event) => {
                if (!event.shiftKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) {
                    return;
                }

                event.preventDefault();

                const value = (parseFloat(input.value) || 0) + (event.key === "ArrowUp" ? 10 : -10);

                input.value = value;
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
        });
}

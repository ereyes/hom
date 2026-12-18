# Text Wave

Select a few words to draw two moving waves behind the letters. Extend the selection to deepen the water. After three seconds, small bubbles rise from the bottom.

## Downloads

- [Complete experiment (ZIP)](https://raw.githubusercontent.com/ereyes/hom/main/experiments/textWave/text-wave-complete.zip) — the editable page, light and dark themes, fonts, library, and example. Extract the folder and open `index.html`.
- [JavaScript library (ZIP)](https://raw.githubusercontent.com/ereyes/hom/main/experiments/textWave/text-waves.zip) — the standalone script, a guide, and a minimal example. Extract the files and open `example.html`.

## Try the experiment

Click or tap the text to edit it. Select words with a mouse, touch handles, or Shift and the arrow keys. Press Escape to clear your selection. Changing the selection restarts the bubble timer.

The page saves your text and theme in your browser when local storage is available. Use **Restore example** to bring back the original poem. Both demos run offline.

## Add it to a page

Copy `text-waves.js` beside your HTML file. Load the script after the passage. No build step, dependencies or stylesheet required.

```html
<div style="position: relative">
  <p id="passage">I wrote a letter to the sea.</p>
</div>
<script src="text-waves.js"></script>
<script>
  const waves = TextWaves.attach('#passage');
</script>
```

Use horizontal text in a block with a transparent background. A positioned wrapper with normal block layout works best. To allow direct editing, add `contenteditable="plaintext-only"` and `style="white-space: pre-wrap"` to the passage. Text inside `input` and `textarea` controls is unsupported.

## Customize

You can pass an element instead of a selector. This example starts bubbles after three seconds of selection.

```js
const passage = document.querySelector('#passage');
const waves = TextWaves.attach(passage, { bubbles: true, bubbleDelay: 3000 });
```

Set `bubbles: false` for waves alone. The effect respects the browser’s reduced motion preference.

To change the colors, set these optional CSS properties on the passage.

```css
#passage {
  --wave-back: #b6e4fa;
  --wave-front: #84d1f6;
  --wave-deep: #388fda;
}
```

Call `waves.refresh()` after changing the theme or layout. Call `waves.destroy()` to remove the effect and its event listeners.

## How it works

The browser’s Selection API tracks the highlighted range. `Range.getClientRects()` measures the selected text on each line. The script clips a canvas to those rectangles and animates the waves and bubbles with `requestAnimationFrame()`. The original text remains selectable and copyable.

The page uses [Newsreader](https://github.com/productiontype/Newsreader) under the [SIL Open Font License](fonts/OFL.txt).

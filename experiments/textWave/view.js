(() => {
  function read(key) {
    try {
      return localStorage.getItem('tidal-type:' + key);
    } catch {
      return null;
    }
  }

  function remember(key, value) {
    try {
      if (value === null) localStorage.removeItem('tidal-type:' + key);
      else localStorage.setItem('tidal-type:' + key, value);
    } catch {
      // The current page still works if browser storage is unavailable or full.
    }
  }

  const root = document.documentElement;
  root.classList.toggle('dark', read('theme') === 'dark');

  document.addEventListener('DOMContentLoaded', () => {
    const theme = document.querySelector('#theme');
    const page = document.querySelector('.page');
    const poem = document.querySelector('#poem');
    const restore = document.querySelector('#restore');
    const header = document.querySelector('header');
    const footer = document.querySelector('footer');
    const about = document.querySelector('#about');
    const sample = poem.cloneNode(true);
    const original = sample.textContent;
    let waves, frame = 0, beforeReset = null;

    function syncTheme() {
      const dark = root.classList.contains('dark');
      theme.setAttribute('aria-pressed', String(dark));
      theme.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
      document.querySelector('meta[name="theme-color"]').content =
        getComputedStyle(root).getPropertyValue('--paper').trim();
      waves?.refresh();
    }
    syncTheme();
    theme.addEventListener('click', () => {
      const dark = root.classList.toggle('dark');
      syncTheme();
      remember('theme', dark ? 'dark' : 'light');
    });

    document.querySelector('#info').addEventListener('click', () => about.showModal());
    document.querySelector('#close').addEventListener('click', () => about.close());
    about.addEventListener('click', event => {
      if (event.target === about) about.close();
    });

    // Search for the largest comfortable size that fits the available height.
    // The browser handles scrolling after the text reaches 1.25rem.
    function fit() {
      frame = 0;
      const room = Math.max(50, innerHeight - header.offsetHeight - footer.offsetHeight - 2);
      page.style.removeProperty('font-size');
      if (poem.getBoundingClientRect().height > room) {
        let high = parseFloat(getComputedStyle(page).fontSize);
        let low = Math.min(high, parseFloat(getComputedStyle(root).fontSize) * 1.25);
        page.style.fontSize = low + 'px';
        if (poem.getBoundingClientRect().height <= room) {
          while (high - low > .25) {
            const mid = (low + high) / 2;
            page.style.fontSize = mid + 'px';
            if (poem.getBoundingClientRect().height <= room) low = mid;
            else high = mid;
          }
          page.style.fontSize = low + 'px';
        }
      }
      waves?.refresh();
    }
    function requestFit() {
      if (!frame) frame = requestAnimationFrame(fit);
    }

    function value() {
      // Browsers may represent editable line breaks as text, BRs or blocks.
      if (poem.querySelector('br,div,p')) {
        if (poem.childNodes.length === 1 && poem.firstChild.nodeName === 'BR') return '';
        return poem.innerText.replace(/\r\n?/g, '\n');
      }
      return poem.textContent;
    }

    function update(text) {
      const example = text === original;
      poem.classList.toggle('example', example);
      poem.classList.toggle('empty', !text.length);
      restore.hidden = example && beforeReset === null;
      restore.textContent = beforeReset === null ? 'Restore example' : 'Undo reset';
      remember('text', example ? null : text);
      requestFit();
    }

    // Only replace nodes on load or an explicit reset. Normal edits preserve
    // the browser's caret, native undo history and composition input.
    function load(text) {
      waves?.destroy();
      if (text === original) poem.replaceChildren(...sample.cloneNode(true).childNodes);
      else poem.textContent = text;
      update(text);
      waves = TextWaves.attach(poem, { preview: poem.querySelector('em') });
    }

    if (poem.contentEditable !== 'plaintext-only') {
      poem.contentEditable = 'true';
      poem.addEventListener('paste', event => {
        event.preventDefault();
        document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
      });
    }
    poem.addEventListener('input', () => {
      beforeReset = null;
      update(value());
    });
    poem.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.isComposing) {
        const selection = getSelection();
        if (selection.rangeCount && !selection.isCollapsed) selection.collapseToEnd();
        else poem.blur();
      }
    });
    restore.addEventListener('click', () => {
      const next = beforeReset ?? original;
      beforeReset = beforeReset === null ? value() : null;
      getSelection().removeAllRanges();
      load(next);
      window.scrollTo(0, 0);
    });

    load(read('text') ?? original);
    window.addEventListener('resize', requestFit);
    document.fonts.ready.then(requestFit);
  });
})();

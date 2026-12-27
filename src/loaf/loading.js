// Small rules for loading the loaf politely and keeping it sharp.

// Runs one download at a time, so the page's own pictures never wait for a free connection.
// Before each piece, ready() can hold the loaf back while the page needs the connection.
// After one failure nothing more is downloaded, since the loaf needs every file.
export function oneAtATime(fetchFile, ready = async () => {}) {
  let line = Promise.resolve();
  return path => {
    line = line.then(async () => {
      await ready();
      const response = await fetchFile(path);
      if (!response.ok) throw new Error('missing ' + path);
      const pieces = [], reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return new Blob(pieces);
        pieces.push(value);
        await ready();
      }
    });
    return line;
  };
}

// Watches real pixels where the browser can (not Safari), so a sharper screen counts as a new size.
export function observePixels(observer, canvas) {
  try {
    observer.observe(canvas, { box: 'device-pixel-content-box' });
  } catch {
    observer.observe(canvas);
  }
}

// Calls back whenever zooming or changing screens changes the sharpness. Returns a function that stops it.
export function watchSharpness(callback) {
  let query;
  const changed = () => {
    watch();
    callback();
  };
  const watch = () => {
    query?.removeEventListener('change', changed);
    query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    query.addEventListener('change', changed);
  };
  watch();
  return () => query.removeEventListener('change', changed);
}

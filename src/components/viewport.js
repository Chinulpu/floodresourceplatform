/**
 * One scroll listener for the whole page.
 *
 * IntersectionObserver is the tidier API, but its callbacks are delivered on
 * the browser's own schedule and can arrive late (or not at all) while the tab
 * is busy, which leaves revealed content invisible. Reading three rectangles
 * once per frame is cheap and deterministic, and every watcher shares the same
 * listener so a page with thirty reveals still has exactly one scroll handler.
 *
 * `onChange` is called with the current in-view state on every measured frame;
 * React bails out when the state has not changed, so only real transitions
 * cause a render.
 */

const watchers = new Set();
let frame = 0;
let timer = 0;
let listening = false;

function flush() {
  frame = 0;
  if (timer) {
    clearTimeout(timer);
    timer = 0;
  }
  const height = window.innerHeight || document.documentElement.clientHeight || 0;
  watchers.forEach((watcher) => {
    const rect = watcher.node.getBoundingClientRect();
    // A block counts as in view once its body is properly inside the viewport,
    // not merely peeking over the edge — that keeps the settle from firing on
    // a single visible pixel.
    const visible = rect.height > 0 && rect.bottom > 60 && rect.top < height - 40;
    watcher.onChange(visible);
  });
}

function schedule() {
  if (frame || timer) return;
  // Animation frames stop while the tab is hidden (background tab, restored
  // session, embedded preview), which would leave revealed content stuck in
  // its hidden state until the next scroll. A zero-delay timer keeps the
  // measurement running in that case.
  const canFrame =
    typeof window.requestAnimationFrame === 'function' && document.visibilityState !== 'hidden';
  if (canFrame) frame = window.requestAnimationFrame(flush);
  else timer = window.setTimeout(flush, 0);
}

function onScroll() {
  schedule();
}

function onVisibility() {
  // Coming back to the tab: settle whatever is on screen right now.
  if (document.visibilityState !== 'hidden') schedule();
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  document.addEventListener('visibilitychange', onVisibility);
}

function unlisten() {
  if (!listening) return;
  listening = false;
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', onScroll);
  document.removeEventListener('visibilitychange', onVisibility);
  if (frame) {
    window.cancelAnimationFrame(frame);
    frame = 0;
  }
  if (timer) {
    clearTimeout(timer);
    timer = 0;
  }
}

export function watchInView(node, onChange) {
  const watcher = { node, onChange };
  watchers.add(watcher);
  listen();
  schedule();
  return () => {
    watchers.delete(watcher);
    if (!watchers.size) unlisten();
  };
}

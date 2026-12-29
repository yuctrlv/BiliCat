export function waitForVueAppContext(timeout = 3000, signal) {
  return new Promise((resolve, reject) => {
    const getContext = () => window.app?.__vue_app__?._context;
    if (signal?.aborted) return resolve();
    if (getContext()) return resolve(getContext());

    function cleanup() {
      clearInterval(interval);
      clearTimeout(deadline);
      signal?.removeEventListener("abort", cancel);
    }
    function cancel() {
      cleanup();
      resolve();
    }
    const interval = setInterval(() => {
      const ctx = getContext();
      if (ctx) {
        cleanup();
        resolve(ctx);
      }
    }, 50);
    const deadline = setTimeout(() => {
      cleanup();
      reject(new Error("Vue app context not available"));
    }, timeout);
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

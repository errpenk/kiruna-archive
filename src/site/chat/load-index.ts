// The static site and the server both generate this file from the user's archive.
// A successful AI response needs no local search data.
let loading: Promise<void> | undefined;
export function loadArchiveIndex(): Promise<void> {
  if (window.KirunaArchiveIndex) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('js/generated/archive-index.js', document.baseURI).href;
    script.onload = () => {
      script.remove();
      if (Array.isArray(window.KirunaArchiveIndex)) resolve();
      else reject(new Error('Invalid archive index'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Archive index unavailable'));
    };
    document.head.appendChild(script);
  }).finally(() => { loading = undefined; });
  return loading;
}

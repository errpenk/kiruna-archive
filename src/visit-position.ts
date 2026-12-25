// Per-tab navigation only. Do not copy document contents, chat or uploads here.
type Camera = [latitude: number, longitude: number, zoom: number];
type Position = { path: string; top: number; camera?: Camera };
type Site = 'archive' | 'workplace';

export function savePosition(site: Site, path: string, top: number, camera?: Camera) {
  try {
    sessionStorage.setItem('kiruna.position.' + site, JSON.stringify({path, top, camera}));
  } catch { /* Links still work when browser storage is disabled. */ }
}

export function readPosition(site: Site): Position | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem('kiruna.position.' + site) || 'null');
    if (!value || typeof value.path !== 'string' || !Number.isFinite(value.top)) return;
    const valid = site === 'archive'
      ? /^\/(?:$|(?:map|time|gallery|discourse|chat)(?:[/?]|$))/.test(value.path)
      : ['catalogue', 'analysis'].includes(value.path);
    if (!valid) return;
    const position: Position = {path: value.path, top: Math.max(0, value.top)};
    const camera = value.camera;
    if (Array.isArray(camera) && camera.length === 3 && camera.every(Number.isFinite)
      && Math.abs(camera[0]) <= 90 && camera[2] >= 0 && camera[2] <= 24) {
      position.camera = [camera[0], camera[1], camera[2]];
    }
    return position;
  } catch { /* Missing or invalid session data. */ }
}

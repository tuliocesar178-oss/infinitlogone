type Listener = { fix: (value: GeolocationPosition) => void; error: (problem: GeolocationPositionError | Error) => void };
const listeners = new Set<Listener>();
let watch: number | null = null;
let latest: GeolocationPosition | null = null;
/** Browser-only entry points. One sensor watcher is shared across mounted trips/navigation. */
export function subscribeGps(fix: Listener['fix'], error: Listener['error']): () => void {
  const listener = { fix, error }; listeners.add(listener);
  if (!navigator.geolocation) error(new Error('Localização indisponível neste dispositivo.'));
  else if (watch === null) watch = navigator.geolocation.watchPosition(value => {
    latest = value; for (const subscriber of listeners) subscriber.fix(value);
  }, problem => { for (const subscriber of listeners) subscriber.error(problem); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  if (latest && Date.now() - latest.timestamp <= 30000) fix(latest);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && watch !== null) { navigator.geolocation.clearWatch(watch); watch = null; latest = null; }
  };
}
export function requestGpsFix(): void {
  if (!listeners.size || !navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(value => { latest = value; for (const listener of listeners) listener.fix(value); }, problem => { for (const listener of listeners) listener.error(problem); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
}
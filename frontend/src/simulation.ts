/** Display elapsed simulation time without wrapping or truncating after an hour. */
export function formatSimulationClock(seconds: number): string {
  const elapsed = Number.isFinite(seconds)
    ? Math.max(0, Math.floor(seconds))
    : 0;
  const minutes = Math.floor(elapsed / 60) % 60;
  const remainder = elapsed % 60;
  const hours = Math.floor(elapsed / 3600);
  const short = `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  return hours ? `${String(hours).padStart(2, "0")}:${short}` : short;
}

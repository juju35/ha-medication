// ── Time zone ────────────────────────────────────────────────────────────────
// Home Assistant shows times in the server's time zone unless the profile asks for the browser's: days, midnights and
// clock times are read in that zone, not the browser's.
export const rcZone = (hass) => (hass?.locale?.time_zone === "local" ? undefined : hass?.config?.time_zone) || undefined;

/** Only same-site paths are followed after sign-in. */
export const safeNext = (s: string, fallback = "/app") => (/^\/(?![/\\])[^\\\s]*$/.test(s) ? s : fallback);

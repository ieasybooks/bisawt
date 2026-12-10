/** Our storage, where the audio and the catalog are served. */
export const BUCKET = "https://bisawt-audio.ieasybooks.com";
/** Where the apps take them from. EXPO_PUBLIC_AUDIO_BASE points it at `bun run dev:audio` while developing. */
export const AUDIO_BASE = process.env.EXPO_PUBLIC_AUDIO_BASE ?? BUCKET;

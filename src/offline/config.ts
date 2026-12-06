// True inside the bundled Android build (VITE_BUNDLED_APP=1): all recordings
// ship in the APK and there is no server to talk to.
export const IS_BUNDLED_APP = import.meta.env.VITE_BUNDLED_APP === '1';

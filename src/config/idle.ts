// =============================================================================
// IDLE SAVER (core/idleSaver.ts): the game goes easy on the computer when nobody is playing it.
// Only while the game is NOT running (title, pause and results screens). A live run is never touched.
//   focused -> unfocused   unfocusSeconds of inactivity in a focused window, or blurGraceSeconds after the
//                          window loses focus (a hidden tab switches at once)
//   unfocused -> focused   any key, click, mouse move over the focused window, controller input, or focus
//   unfocused              pauses the loop and (muteWhenUnfocused) suspends the audio; unfocusSeconds = 0 turns it off.
// The settings menu writes `unfocusSeconds` and `muteWhenUnfocused` (config/settings.ts); the rest are plain numbers here.
// =============================================================================

export interface IdleConfig {
  unfocusSeconds: number;
  blurGraceSeconds: number;
  muteWhenUnfocused: boolean;
  pollSeconds: number;
  padThreshold: number;
}

export const idle: IdleConfig = {
  unfocusSeconds: 120, // seconds of inactivity while focused before unfocusing; 0 disables the saver
  blurGraceSeconds: 5, // seconds after the window loses focus before unfocusing (a hidden tab unfocuses at once)
  muteWhenUnfocused: true, // suspend the audio while unfocused
  pollSeconds: 0.25, // how often the saver looks at the clock and the controller (a controller makes no browser events)
  padThreshold: 0.5, // a stick pushed this far counts as controller input
};

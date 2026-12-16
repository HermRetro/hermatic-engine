# Native display

Call `hermatic_display::run(title, width, height, frame)` on the main thread once per desktop application. The closure receives elapsed seconds, an input mask and a persistent tightly packed RGBA8 buffer. Fill the buffer with the final opaque scene. Its size stays fixed when the player resizes or enters fullscreen.

The loop targets 60 presentations per second and waits between frames. Use the supplied elapsed time for a fixed-step accumulator in the game. It starts at zero, caps at 100 ms and resets after focus and visibility changes. The compositor scales the scene with nearest-neighbor sampling and centers it with black letterboxing. Returning an error from the callback exits the loop and reports the error to the caller.

The initial size accounts for monitor DPI and reserves space for desktop controls. `HERMATIC_SCALE=integer` is the default. It scales each logical pixel to a whole number of physical pixels. Smaller windows use a fractional downscale to keep the whole scene visible. Set `HERMATIC_SCALE=fit` to fill as much of a resized window as possible while keeping the original aspect ratio.

## Input

A button stays set while held. Short taps persist for one sample. Compute rising edges for one-shot actions and keep them until the next simulation tick. The game receives a single focus-loss pulse to pause. F11 toggles borderless fullscreen at the window level.

| Bit  | Keyboard            | Active gamepad                   |
| ---- | ------------------- | -------------------------------- |
| 0, 1 | Left, Right or A, D | D-pad or left stick horizontally |
| 2    | Space               | Bottom face                      |
| 3, 4 | Up, Down or W, S    | D-pad or left stick vertically   |
| 5    | E                   | Left face                        |
| 6    | R                   | Left bumper                      |
| 7    | M                   | Select                           |
| 8    | Escape              | Start                            |
| 9    | N                   | Top face                         |
| 10   | Enter               | Right face                       |
| 11   | Focus lost          | —                                |

Press a mapped button or move the left stick beyond the 30% dead zone to select a controller. A different controller takes over on its next deliberate input.

The default `gamepad` feature requires libudev development headers and pkg-config on Linux. Keyboard input remains available if the controller service cannot initialize. Use `default-features = false` on the display dependency for keyboard-only builds.

## Testing

Run `cargo test -p hermatic-display` for the window-independent tests. The following test presents three actual frames without mapping or focusing the window. It needs a running X11 server on Linux, such as XWayland or Xvfb.

```sh
env -u WAYLAND_DISPLAY -u WAYLAND_SOCKET \
  HERMATIC_HIDDEN=1 HERMATIC_MAX_FRAMES=3 HERMATIC_DISPLAY=gpu \
  cargo run -p hermatic-display --example pattern
```

Repeat with `HERMATIC_DISPLAY=software` to exercise CPU scaling. The default `auto` selects wgpu and falls back to a software surface when GPU initialization or presentation fails. Forced GPU mode returns the error for diagnosis. Hidden mode requires a frame limit and disables gamepad polling. It refuses Wayland because that backend cannot guarantee an invisible window.

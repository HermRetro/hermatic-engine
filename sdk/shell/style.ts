// A game restyles the shell by setting these custom properties on its root element.
export const css = `
.hermatic {
  --hm-ink: #101f2b;
  --hm-panel: #112631ed;
  --hm-text: #fff2ce;
  --hm-accent: #ffde98;
  --hm-shade: #162129;
  --hm-press: #396354;
  --hm-scale: 1;
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  background: var(--hm-ink);
  color: var(--hm-text);
  font: bold max(12px, calc(var(--hm-scale) * 6.5px)) / 1.3 ui-monospace, Menlo, Consolas, monospace;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}
.hermatic *,
.hermatic *::before {
  box-sizing: border-box;
}
.hermatic [hidden] {
  display: none !important;
}
.hm-stage {
  position: relative;
}
.hm-stage canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  outline: none;
}
.hm-plaque,
.hm-message,
.hm-climb,
.hermatic button {
  margin: 0;
  background: var(--hm-panel);
  color: inherit;
  font: inherit;
  border: 2px solid var(--hm-accent);
  padding: 0.45em 0.8em;
  box-shadow: 0 3px var(--hm-shade);
}
.hermatic button {
  min-width: 44px;
  min-height: 44px;
  cursor: pointer;
}
.hermatic button:active {
  background: var(--hm-press);
}
.hermatic button:focus-visible {
  outline: 2px solid var(--hm-text);
  outline-offset: 2px;
}
.hermatic svg {
  display: block;
  width: 1.5em;
  height: 1.5em;
  margin: auto;
  fill: currentColor;
  shape-rendering: crispEdges;
}
.hm-top {
  position: absolute;
  inset: 3% 3% auto;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.6em;
}
.hm-plaque {
  display: grid;
}
.hm-plaque span {
  font-weight: normal;
}
.hm-plaque span:empty {
  display: none;
}
.hm-tools {
  display: flex;
  gap: 0.4em;
}
.hm-tools button {
  padding: 0.3em;
}
.hm-sound[aria-pressed='false'] path:last-child {
  display: none;
}
.hm-talk {
  position: absolute;
  inset: auto 3% 6%;
  display: grid;
  justify-items: center;
  gap: 0.5em;
  pointer-events: none;
}
.hm-talk > * {
  pointer-events: auto;
}
.hm-story,
.hm-action {
  position: relative;
}
.hm-pointing .hm-story::before,
.hm-pointing .hm-action::before {
  content: '';
  position: absolute;
  bottom: 100%;
  left: clamp(1em, calc(50% + var(--hm-at) * var(--hm-scale) * 1px), calc(100% - 1em));
  width: 1.2em;
  height: 0.8em;
  margin-left: -0.6em;
  background: var(--hm-accent);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}
.hm-talk.hm-above {
  inset: calc(3% + 44px + 0.6em) 3% auto;
}
.hm-talk.hm-below {
  inset: calc(100% + 1em) 3% auto;
}
.hm-above.hm-pointing .hm-story::before {
  inset-block: 100% auto;
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}
.hm-message {
  max-width: 34em;
  font-weight: normal;
  text-align: center;
}
.hm-story {
  width: min(100%, 30em);
  padding: 0.6em 0.9em 0.8em;
  background: var(--hm-ink);
  border: 2px solid var(--hm-accent);
  box-shadow: 0 3px var(--hm-shade);
  text-align: left;
}
.hm-speaker {
  display: block;
  margin-bottom: 0.2em;
  color: var(--hm-accent);
  letter-spacing: 0.06em;
}
.hm-speaker:empty {
  display: none;
}
.hm-line {
  margin: 0 0 0.6em;
  font-weight: normal;
}
.hm-replies {
  display: grid;
  gap: 0.4em;
}
.hm-replies button {
  min-height: 0;
  text-align: left;
}
.hm-touch .hm-replies button {
  min-height: 44px;
}
.hm-replies button:disabled {
  border-style: dashed;
  opacity: 0.6;
  cursor: default;
}
.hm-action {
  display: flex;
  align-items: center;
  gap: 0.6em;
  white-space: nowrap;
}
.hm-action.hm-locked {
  border-style: dashed;
}
.hm-climb,
.hm-climb span {
  display: flex;
  align-items: center;
  gap: 0.6em;
  white-space: nowrap;
}
.hermatic kbd {
  font: inherit;
  padding: 0 0.4em;
  background: var(--hm-accent);
  color: var(--hm-ink);
}
.hm-pad {
  display: none;
}
.hm-pad .hm-right svg {
  transform: scaleX(-1);
}
.hm-pad .hm-up svg,
.hm-pad .hm-jump svg {
  transform: rotate(90deg);
}
.hm-pad .hm-down svg {
  transform: rotate(-90deg);
}
.hm-menu {
  max-width: min(28em, 90vw);
  padding: 1.2em 1.6em;
  background: var(--hm-ink);
  color: inherit;
  font: inherit;
  text-align: center;
  border: 2px solid var(--hm-accent);
}
.hm-menu::backdrop {
  background: #0009;
}
.hm-menu h2,
.hm-start h1 {
  margin: 0 0 0.4em;
  letter-spacing: 0.06em;
}
.hm-menu p {
  margin: 0.6em 0;
  font-weight: normal;
}
.hm-menu p:empty {
  display: none;
}
.hm-choices {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6em;
  margin-top: 1em;
}
.hm-start {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  background: color-mix(in srgb, var(--hm-ink) 78%, transparent);
}
.hm-start h1 {
  font-size: 2.2em;
  text-shadow: 0 0.12em var(--hm-shade);
}
.hm-touch .hm-pad {
  display: flex;
  gap: 0.6em;
  position: absolute;
  inset: auto max(3%, env(safe-area-inset-right)) max(4%, env(safe-area-inset-bottom))
    max(3%, env(safe-area-inset-left));
}
.hermatic:has(.hm-below) .hm-pad {
  display: none;
}
.hm-touch .hm-pad button {
  min-width: 56px;
  min-height: 56px;
}
.hm-touch .hm-pad .hm-right {
  margin-right: auto;
}
.hm-touch .hm-pad svg {
  width: 28px;
  height: 28px;
}
.hm-touch kbd,
.hm-touch .hm-keys {
  display: none;
}
`

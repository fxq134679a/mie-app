# Blue Tears sidebar background

Derived from **xin-chao-Blue-Tears** by Kuroha (栖夕):

- https://github.com/kamukurakuroha/xin-chao-Blue-Tears
- License: PolyForm Noncommercial 1.0.0 (see `LICENSE`)

Only the night-tide WebGL sea (`sea.js` + the `NIGHT` shader in `glsl.js`) and the glowing surf particles (from `shore.js`) are used here. The 16 gauges, labels, timeline, drifting bottles, stars, shells, sand drawing UI and demo data from the original page are not included.

Local changes: fixed synthetic coastline instead of 16 gauge-driven lines; added `u_glow` / `setLook()` controls for hue and glow; bundled as `window.BlueTearsLib` for the Claude-mode sidebar theme.
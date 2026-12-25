# Hermatic raster

This crate draws solid rectangles and nearest-neighbor images on a CPU. It has no platform, graphics driver or game dependencies. Run `cargo test -p hermatic-raster` from the workspace root.

## Surface ownership

Each host canvas owns one numeric ID. Call `resize` when creating the canvas or changing either dimension. This clears the canvas even if the dimensions stay the same. Use `remove` when the canvas is released. IDs do not need to be consecutive.

The pool accepts at most 65,536 live surfaces, 16,384 pixels on either axis, 16,777,216 pixels on a single surface, and 384 MiB of resident pixel buffers in total. `bytes()` reports those buffers. Resizing, self-copy snapshots, and readback can temporarily require another surface of memory. A failed resize keeps the previous contents.

## Drawing

Colors passed to `fill` are straight RGBA packed as `0xRRGGBBAA`. Global alpha on a `blit` ranges from 0 to 255. All coordinates are integer pixels after host transforms. The caller clips solid fills. The blitter takes its own destination clip of `[x, y, width, height]`. Negative destination dimensions mirror from the given edge. A negative source dimension extends the crop backwards without mirroring.

| Mode     | Operation                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------- |
| 0        | Source over destination                                                                                  |
| 1        | Replace covered pixels, including clearing with transparent black                                        |
| 2        | Saturating addition                                                                                      |
| 3        | Source atop destination                                                                                  |
| 4        | Destination out                                                                                          |
| 5        | Source in                                                                                                |
| 6        | Multiply                                                                                                 |
| 7        | Source out                                                                                               |
| 8        | Destination in                                                                                           |
| 9        | Destination atop                                                                                         |
| 10       | Destination over                                                                                         |
| 11       | Exclusive or                                                                                             |
| 12 to 21 | Screen, overlay, darken, lighten, color dodge, color burn, hard light, soft light, difference, exclusion |
| 22 to 25 | Hue, saturation, color and luminosity of the source                                                      |

The formulas are those of the Compositing and Blending standard for Canvas. Operations affect only the pixels covered by the clipped primitive. The backing store uses premultiplied eight-bit channels. Reading a translucent pixel can quantize its original RGB components. On x64 the loops use AVX2 where the computer has it, with the same results.

## Output

Use `output` with a reusable buffer of exactly `width * height * 4` bytes for presentation. Use `rgba` to allocate a new buffer for a capture. `read_pixels` and `write_pixels` transfer tightly packed straight RGBA8 rectangles without blending. Coordinates outside a surface yield transparent black on reads and receive no writes.

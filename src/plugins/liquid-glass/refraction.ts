/**
 * How far each point of a rounded pane shows what is behind it from elsewhere,
 * as RGBA pixels for an SVG displacement map: red is x, green is y, and 128 is
 * no shift. A pane bends light at its rim and is flat inside.
 */
export const displacement = (
  width: number,
  height: number,
  radius: number,
  rim: number,
) => {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const round = Math.min(radius, width / 2, height / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // From the nearest corner's circle, or straight from the nearest side
      const px = x + 0.5 - width / 2;
      const py = y + 0.5 - height / 2;
      const qx = Math.abs(px) - (width / 2 - round);
      const qy = Math.abs(py) - (height / 2 - round);
      const corner = qx > 0 && qy > 0;
      const away = corner ? Math.hypot(qx, qy) : Math.max(qx, qy);
      const inside = round - away;
      const strength = Math.min(Math.max(1 - inside / rim, 0), 1) ** 2;
      const nx = corner ? qx / (away || 1) : qx > qy ? 1 : 0;
      const ny = corner ? qy / (away || 1) : qx > qy ? 0 : 1;
      const at = (y * width + x) * 4;
      pixels[at] = 128 - Math.sign(px) * nx * strength * 127;
      pixels[at + 1] = 128 - Math.sign(py) * ny * strength * 127;
      pixels[at + 2] = 128;
      pixels[at + 3] = 255;
    }
  }
  return pixels;
};

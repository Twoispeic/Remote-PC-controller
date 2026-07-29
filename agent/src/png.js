const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = c ^ buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function createRGBABuffer(width, height, fillR = 30, fillG = 41, fillB = 59) {
  const buf = Buffer.alloc(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = fillR;
    buf[i + 1] = fillG;
    buf[i + 2] = fillB;
    buf[i + 3] = 255;
  }
  return buf;
}

function fillRect(buf, imgWidth, imgHeight, x, y, w, h, r, g, b, a = 255) {
  const x1 = Math.max(0, Math.min(imgWidth, Math.floor(x)));
  const y1 = Math.max(0, Math.min(imgHeight, Math.floor(y)));
  const x2 = Math.max(0, Math.min(imgWidth, Math.floor(x + w)));
  const y2 = Math.max(0, Math.min(imgHeight, Math.floor(y + h)));

  for (let cy = y1; cy < y2; cy++) {
    for (let cx = x1; cx < x2; cx++) {
      const idx = (cy * imgWidth + cx) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
}

// Simple 5x7 bitmap font for ASCII chars 32..126
const FONT_5X7 = {
  'A': [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  'B': [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  'C': [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  'D': [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  'E': [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  'F': [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  'G': [0x0e, 0x11, 0x10, 0x13, 0x11, 0x11, 0x0f],
  'H': [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  'I': [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  'J': [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  'K': [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  'L': [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  'M': [0x11, 0x1b, 0x15, 0x11, 0x11, 0x11, 0x11],
  'N': [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
  'O': [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  'P': [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  'Q': [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  'R': [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  'S': [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  'T': [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  'U': [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  'V': [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  'W': [0x11, 0x11, 0x11, 0x11, 0x15, 0x1b, 0x11],
  'X': [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  'Y': [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  'Z': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  '3': [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ':': [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  '/': [0x01, 0x02, 0x04, 0x08, 0x10, 0x00, 0x00],
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  '[': [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e],
  ']': [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  '#': [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  '%': [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
};

function drawChar(buf, imgWidth, imgHeight, char, x, y, scale = 2, r = 255, g = 255, b = 255) {
  const upper = char.toUpperCase();
  const glyph = FONT_5X7[upper] || FONT_5X7[' '];
  for (let row = 0; row < 7; row++) {
    const bits = glyph[row];
    for (let col = 0; col < 5; col++) {
      if ((bits >> (4 - col)) & 1) {
        fillRect(buf, imgWidth, imgHeight, x + col * scale, y + row * scale, scale, scale, r, g, b, 255);
      }
    }
  }
}

function drawText(buf, imgWidth, imgHeight, text, x, y, scale = 2, r = 255, g = 255, b = 255) {
  let currX = x;
  for (let i = 0; i < text.length; i++) {
    drawChar(buf, imgWidth, imgHeight, text[i], currX, y, scale, r, g, b);
    currX += 6 * scale;
  }
}

function generatePNG(width, height, pixels) {
  const header = Buffer.from([139, 80, 78, 71, 13, 10, 26, 10]);
  
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const ihdrChunk = makeChunk('IHDR', ihdr);

  const scanlines = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    scanlines[y * (width * 4 + 1)] = 0;
    const srcStart = y * width * 4;
    const destStart = y * (width * 4 + 1) + 1;
    pixels.copy(scanlines, destStart, srcStart, srcStart + width * 4);
  }

  const compressed = zlib.deflateSync(scanlines);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([header, ihdrChunk, idatChunk, iendChunk]);
}

function createScreenSnapshotPNG(details = {}) {
  const width = 640;
  const height = 400;
  const buf = createRGBABuffer(width, height, 15, 23, 42); // slate 900

  // Top header bar
  fillRect(buf, width, height, 0, 0, width, 40, 30, 41, 59);
  drawText(buf, width, height, "REMOTE PC SCREEN DASHBOARD", 15, 12, 2, 56, 189, 248);

  // Status box 1: Host info
  fillRect(buf, width, height, 20, 60, 290, 150, 30, 41, 59);
  drawText(buf, width, height, "HOST DETAILS", 35, 75, 2, 248, 250, 252);
  drawText(buf, width, height, `HOST: ${details.hostname || 'LOCAL-PC'}`, 35, 105, 1.5, 148, 163, 184);
  drawText(buf, width, height, `OS: ${details.os || 'LINUX CONTAINER'}`, 35, 130, 1.5, 148, 163, 184);
  drawText(buf, width, height, `STATUS: ONLINE`, 35, 155, 1.5, 74, 222, 128);

  // Status box 2: Performance metrics
  fillRect(buf, width, height, 330, 60, 290, 150, 30, 41, 59);
  drawText(buf, width, height, "SYSTEM METRICS", 345, 75, 2, 248, 250, 252);
  drawText(buf, width, height, `CPU USAGE: ${details.cpu || '12%'}`, 345, 105, 1.5, 148, 163, 184);
  drawText(buf, width, height, `RAM: ${details.ram || '1.2 / 4.0 GB'}`, 345, 130, 1.5, 148, 163, 184);
  drawText(buf, width, height, `UPTIME: ${details.uptime || '00:42:15'}`, 345, 155, 1.5, 148, 163, 184);

  // Bottom console terminal box
  fillRect(buf, width, height, 20, 230, 600, 150, 2, 6, 23);
  drawText(buf, width, height, "TERMINAL ACTIVITY LOG", 35, 245, 1.5, 34, 197, 94);
  drawText(buf, width, height, `[${new Date().toISOString().substring(11, 19)}] AGENT CONNECTED TO GATEWAY`, 35, 275, 1.5, 226, 232, 240);
  drawText(buf, width, height, `[${new Date().toISOString().substring(11, 19)}] SCREEN CAPTURE REQUEST PROCESSED`, 35, 300, 1.5, 226, 232, 240);
  drawText(buf, width, height, `[${new Date().toISOString().substring(11, 19)}] SYSTEM HEALTH CHECK PASSED`, 35, 325, 1.5, 226, 232, 240);

  return generatePNG(width, height, buf);
}

function createWebcamSnapshotPNG(details = {}) {
  const width = 640;
  const height = 400;
  const buf = createRGBABuffer(width, height, 10, 10, 15);

  // Viewfinder border
  fillRect(buf, width, height, 20, 20, 600, 4, 239, 68, 68);
  fillRect(buf, width, height, 20, 376, 600, 4, 239, 68, 68);
  fillRect(buf, width, height, 20, 20, 4, 360, 239, 68, 68);
  fillRect(buf, width, height, 616, 20, 4, 360, 239, 68, 68);

  // User silhouette
  // Head circle box
  fillRect(buf, width, height, 270, 100, 100, 100, 71, 85, 105);
  // Body shoulders
  fillRect(buf, width, height, 210, 220, 220, 120, 71, 85, 105);

  // REC dot & Text overlay
  fillRect(buf, width, height, 40, 40, 16, 16, 239, 68, 68);
  drawText(buf, width, height, "LIVE WEBCAM STREAM", 65, 40, 2, 255, 255, 255);
  drawText(buf, width, height, `${new Date().toLocaleTimeString()}`, 450, 40, 2, 255, 255, 255);

  return generatePNG(width, height, buf);
}

module.exports = {
  generatePNG,
  createScreenSnapshotPNG,
  createWebcamSnapshotPNG,
};

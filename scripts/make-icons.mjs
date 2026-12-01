import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from '@playwright/test';

const teal = '#0F766E';
const markWidthIn512 = 272;
const root = new URL('../', import.meta.url);
const out = new URL('public/icons/', root);
const markMatch = (await readFile(new URL('scripts/icons/mark.svg', root), 'utf8')).match(
  /^\s*<svg[^>]*viewBox="0 0 512 512"[^>]*>([\s\S]*)<\/svg>\s*$/,
);
if (!markMatch) {
  throw new Error(
    'scripts/icons/mark.svg must be a single <svg viewBox="0 0 512 512"> element; its contents are drawn into every icon.',
  );
}
const mark = markMatch[1];
const splash = JSON.parse(await readFile(new URL('scripts/icons/splash.json', root), 'utf8'));

function svg(width, height, { background, radius = 0, box, scale = 1 }) {
  const markBox = box ?? Math.min(width, height);
  const x = (width - markBox) / 2;
  const y = (height - markBox) / 2;
  const s = (markBox / 512) * scale;
  const offset = (markBox - markBox * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="${width}" height="${height}" rx="${radius}" fill="${background}"/>
<g transform="translate(${x + offset} ${y + offset}) scale(${s})">${mark}</g></svg>`;
}

const jobs = [
  { file: 'icon-192.png', size: [192, 192], svg: svg(192, 192, { background: teal, radius: 36 }) },
  { file: 'icon-512.png', size: [512, 512], svg: svg(512, 512, { background: teal, radius: 96 }) },
  {
    file: 'icon-maskable-512.png',
    size: [512, 512],
    svg: svg(512, 512, { background: teal, scale: 0.9 }),
  },
  { file: 'apple-touch-icon-180.png', size: [180, 180], svg: svg(180, 180, { background: teal }) },
  ...splash.map(({ width, height }) => ({
    file: `splash/iphone-${width}x${height}.png`,
    size: [width, height],
    svg: svg(width, height, { background: teal, box: (width * 0.25 * 512) / markWidthIn512 }),
  })),
];

// Encoded here rather than by the browser so the same input always gives the same bytes.
function png([width, height], rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? rgba[y * stride + x - 4] : 0;
      raw[row + 1 + x] = (rgba[y * stride + x] - left) & 0xff;
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('sRGB', Buffer.from([0])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

await mkdir(new URL('splash/', out), { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
  args: ['--force-color-profile=srgb', '--disable-gpu'],
});
try {
  const page = await browser.newPage();
  for (const job of jobs) {
    const base64 = await page.evaluate(async ({ svg, size: [width, height] }) => {
      const image = new Image();
      image.src = `data:image/svg+xml;base64,${btoa(svg)}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height).data;
      let binary = '';
      for (let i = 0; i < pixels.length; i += 0x8000) {
        binary += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
      }
      return btoa(binary);
    }, job);
    await writeFile(new URL(job.file, out), png(job.size, Buffer.from(base64, 'base64')));
    console.log(job.file);
  }
} finally {
  await browser.close();
}

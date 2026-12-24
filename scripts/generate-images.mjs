// Draws the app icons and the link preview image into public/.
// Run: pnpm generate-images
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const target = (file) => new URL(`../public/${file}`, import.meta.url);
const render = (svg, file, width) => {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  writeFileSync(target(file), png);
  console.log(`${file}: ${Math.round(png.length / 1024)} KB`);
};

const mark = `<path d="M20 66 L40 50 L56 58 L80 32" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 78 H80" stroke="#c7d2fe" stroke-width="5" stroke-linecap="round"/>`;

const icon = ({ radius, scale }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${radius}" fill="#4338ca"/><g transform="translate(50 50) scale(${scale}) translate(-50 -55)">${mark}</g></svg>`;

const rounded = icon({ radius: 20, scale: 0.95 });
const square = icon({ radius: 0, scale: 0.75 }); // fits any mask shape
writeFileSync(target('icon.svg'), `${rounded}\n`);
render(rounded, 'icon-192.png', 192);
render(rounded, 'icon-512.png', 512);
render(square, 'icon-maskable-512.png', 512);
render(square, 'apple-touch-icon.png', 180);

const text = (y, size, weight, fill, content, x = 80) =>
  `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${content}</text>`;
render(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#f8fafc"/>
    <g transform="translate(80 70) scale(0.9)">${rounded.replace(/<\/?svg[^>]*>/g, '')}</g>
    ${text(128, 34, 700, '#334155', 'Financial Life Tracker', 195)}
    ${text(300, 76, 700, '#0f172a', 'Will your money')}
    ${text(390, 76, 700, '#0f172a', 'cover your life?')}
    ${text(480, 34, 400, '#334155', 'Five questions. No account. Your plan stays in your browser.')}
  </svg>`,
  'og-image.png',
  1200,
);

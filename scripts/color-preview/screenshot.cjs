// Screenshots a rendered page with Playwright: node scripts/color-preview/screenshot.cjs <page.html> <out.png>
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
  await p.goto('file://' + require('node:path').resolve(process.argv[2]));
  await p.screenshot({ path: process.argv[3], fullPage: true });
  await b.close();
})();

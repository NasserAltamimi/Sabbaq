// لقطات الديمو الحالي للعرض. التشغيل: npm run build && npx vite preview --port 4173 ثم node pitch/screenshots.cjs pitch/assets
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2];
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const wait = (ms) => pg.waitForTimeout(ms);
  await pg.goto('http://localhost:4173/'); await wait(600);

  // ١) الأسئلة: مقيم يتصل بأهله أسبوعيًا، ميزانية ٥٠–٨٩
  await pg.click('.cta'); await wait(200);
  for (const id of ['self', 'intl_cost', 'h1_2', 'c1_3']) { await pg.click(`[data-action=answer][data-value="${id}"]`); await wait(150); }
  await pg.locator('.handset').screenshot({ path: out + '/s1-question.png' });
  for (const id of ['weekly', 'b50_89']) { await pg.click(`[data-action=answer][data-value="${id}"]`); await wait(150); }
  await wait(400);
  await pg.locator('.handset').screenshot({ path: out + '/s2-list.png' });
  await pg.locator('#status').screenshot({ path: out + '/d-status.png' });
  await pg.locator('#board').screenshot({ path: out + '/d-board.png' });

  // ٢) التصفّح: يفتح باقة ويقرأها، فيتحدّث الترتيب
  const open = await pg.$$('#plans [data-action=open]'); await open[3].click(); await wait(3000);
  await pg.click('[data-action=why]').catch(() => {}); await wait(400);
  await pg.locator('.handset').screenshot({ path: out + '/s3-detail.png' });
  await pg.click('[data-action=back]'); await wait(500);
  await pg.locator('#impact').screenshot({ path: out + '/d-impact.png' });

  // ٣) المقارنة
  const c = await pg.$$('[data-action=card-compare]'); await c[0].click(); await c[1].click(); await c[2].click();
  await pg.click('[data-action=compare]'); await wait(400);
  await pg.locator('.handset').screenshot({ path: out + '/s4-compare.png' });

  // ٤) بطاقة المفاضلة: جلسة تصفّح بدون أسئلة
  await pg.click('header [data-action=reset]'); await wait(500);
  for (const i of [4, 9]) { const o = await pg.$$('#plans [data-action=open]'); await o[i].click(); await wait(2500); await pg.click('[data-action=back]'); await wait(400); }
  await pg.evaluate(() => { const ph = document.getElementById('phone'); ph.scrollTop = 0; });
  await pg.$eval('#tradeoff', (e) => e.scrollIntoView({ block: 'start' })).catch(() => {}); await wait(300);
  await pg.locator('.handset').screenshot({ path: out + '/s5-tradeoff.png' });

  // ٥) صفحة الشرح: مسار الخطوات الأربع
  await pg.click('[data-action=tab][data-value=explain]'); await wait(600);
  await pg.locator('ol.flow').screenshot({ path: out + '/d-flow.png' });
  await pg.click('[data-action=tab][data-value=live]'); await wait(300);
  await pg.evaluate(() => scrollTo(0, 0));
  await pg.screenshot({ path: out + '/full.png' });
  await b.close();
})();

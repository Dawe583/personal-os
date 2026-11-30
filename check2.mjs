import { chromium } from '@playwright/test';
const b = await chromium.launch();
const page = await b.newPage();
page.on('pageerror', e => console.log('PAGE_ERR:', (e.stack ?? String(e)).slice(0,1200)));
await page.goto('http://127.0.0.1:3200/finance', {waitUntil:'domcontentloaded'});
await page.waitForTimeout(8000);
console.log('TEXT:', (await page.locator('body').innerText()).slice(0,400));
await b.close();

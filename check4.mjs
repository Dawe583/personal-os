import { chromium } from '@playwright/test';
const b = await chromium.launch();
const page = await b.newPage();
page.on('pageerror', e => console.log('PAGE_ERR:', (e.stack ?? String(e)).slice(0,1200)));
await page.route('**/api/market/quotes?*', r => {
  const url = new URL(r.request().url());
  const syms = url.searchParams.get('symbols')?.split(',') ?? [];
  const spark = url.searchParams.get('spark') !== '0';
  r.fulfill({json:{quotes: syms.map((id,i)=>({id,name:id,assetClass:'stock',price:100+i,change:1,changePct:i%3===0?-0.5:1.2,changeBasis:'previousClose',previousClose:99+i,open:99+i,high:101+i,low:98+i,volume:null,currency:'USD',unit:'share',marketState:'regular',asOf:new Date().toISOString(),spark:spark?Array.from({length:20},(_,j)=>90+j+i):undefined})),errors:[]}});
});
await page.route('**/api/market/history?*', r => {
  const url = new URL(r.request().url());
  const symbol = url.searchParams.get('symbol') ?? '';
  const range = url.searchParams.get('range') ?? '3M';
  const now = Math.floor(Date.now()/86400000)*86400;
  const candles = Array.from({length:260},(_,i)=>({time:now-(259-i)*86400,open:90+i,high:92+i,low:89+i,close:91+i,volume:1000}));
  r.fulfill({json:{id:symbol,range,interval:'1d',candles,visibleFrom:candles[0].time,hasVolume:true}});
});
await page.route('**/api/market/macro*', r => r.fulfill({json:{series:[]}}));
await page.goto('http://localhost:3200/finance', {waitUntil:'domcontentloaded'});
await page.getByRole('button',{name:'Start empty'}).click();
await page.waitForTimeout(2500);
console.log('RADIOS:', JSON.stringify(await page.getByRole('radio').allInnerTexts()));
await page.getByRole('radio',{name:'Markets'}).click();
await page.waitForTimeout(3000);
console.log('HAS OVERVIEW:', (await page.locator('body').innerText()).includes('Market overview'));
await b.close();

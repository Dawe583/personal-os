import { chromium } from '@playwright/test';
const b = await chromium.launch();
const page = await b.newPage();
page.on('pageerror', e => console.log('PAGE_ERR:', (e.stack ?? String(e)).slice(0,900)));
await page.route('**/api/market/quotes?*', r => {
  const url = new URL(r.request().url());
  const syms = url.searchParams.get('symbols')?.split(',') ?? [];
  const spark = url.searchParams.get('spark') !== '0';
  const now = Math.floor(Date.now()/86400000)*86400;
  r.fulfill({json:{quotes: syms.map((id,i)=>({id,name:id,assetClass:'stock',price:100+i,change:1,changePct:i%3===0?-0.5:1.2,changeBasis:'previousClose',previousClose:99+i,open:99+i,high:101+i,low:98+i,volume:null,currency:'USD',unit:'share',marketState:'regular',asOf:new Date().toISOString(),spark:spark?Array.from({length:20},(_,j)=>({time:now-(19-j)*86400,close:90+j+i})):undefined})),errors:[]}});
});
await page.route('**/api/market/history?*', r => {
  const now = Math.floor(Date.now()/86400000)*86400;
  const candles = Array.from({length:260},(_,i)=>({time:now-(259-i)*86400,open:90+i,high:92+i,low:89+i,close:91+i,volume:1000}));
  r.fulfill({json:{symbol:'X',range:'1Y',interval:'1d',candles}});
});
await page.route('**/api/market/macro*', r => r.fulfill({json:{series:[]}}));
await page.goto('http://localhost:3200/finance', {waitUntil:'domcontentloaded'});
await page.getByRole('button',{name:'Start empty'}).click();
await page.waitForTimeout(1500);
const radios = await page.getByRole('radio').allInnerTexts();
console.log('RADIOS:', JSON.stringify(radios));
await b.close();

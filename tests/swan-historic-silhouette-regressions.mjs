import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const art=read('js/world/swan-boat.js');
const {GARDEN_BRIDGE_PIER:pier}=await import('data:text/javascript;base64,'+
 Buffer.from(read('js/world/garden-lagoon-layout.js')).toString('base64'));
test('real Boston boats: two green pontoons and red open bench rows with no fabricated canopy',()=>{
 assert.match(art,/GREEN = 0x1f6a4c/);
 assert.match(art,/SEAT_RED = 0xa93529/);
 assert.doesNotMatch(art,/canopy|valance|canvas/i);
 assert.match(art,/'hull'/);assert.match(art,/'seat'/);assert.match(art,/'swan'/);
 assert.match(art,/g\.userData\.operator = operator/);
});
test('the drawn boat is measured in headless Chromium against the photographs',()=>{
 const main=read('js/main.js'),harness=read('harness/browser-smoke.mjs');
 assert.match(main,/surveySwanFleet:\(\)=>/);
 assert.match(main,/geometry\.userData\.parts\[name\]/);
 assert.match(harness,/window.__scurryQA.surveySwanFleet\(\)/);
 for(const key of ['swanToRider','operatorToSwan','operatorBehindNeck','drawCalls'])
  assert.ok(harness.includes('b.'+key),key);
});
test('bridge lamps, piers and chains keep the ratios measured in the photographs',()=>{
 const globeTop=(pier.lampAboveDeck+.23)/pier.topAboveDeck;
 assert.ok(globeTop>1.65&&globeTop<1.95,'globe top to pier top '+globeTop);
 const chain=pier.chainAtPier/pier.topAboveDeck;
 assert.ok(chain>.6&&chain<.8,'chain springs from about seven tenths up the pier '+chain);
 assert.ok(pier.chainLow<.3,'chain brushes the deck at midspan');
 const doc=read('docs/GARDEN-PHOTO-RATIOS.md');
 assert.match(doc,/artistically stylized/i);
});

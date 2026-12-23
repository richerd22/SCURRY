import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
const PAGES = ['index.html', 'about/index.html', 'press/index.html', '404.html'];
const read = file => readFileSync(file, 'utf8');

test('every local link and picture on the public pages exists', () => {
  for (const page of PAGES) {
    const urls = [...read(page).matchAll(/(?:href|src)="([^"#]+)"/g)].map(m => m[1])
      .concat([...read(page).matchAll(/srcset="([^"]+)"/g)].flatMap(m => m[1].split(',').map(s => s.trim().split(' ')[0])))
      .filter(u => !/^(https?:|data:|mailto:|\/\/)/.test(u));
    for (const url of urls) {
      const path = url.startsWith('/') ? '.' + url : join(dirname(page), url);
      assert.ok(existsSync(path), page + ' -> ' + url);
      if (statSync(path).isDirectory()) assert.ok(existsSync(join(path, 'index.html')), page + ' -> ' + url);
    }
  }
});
test('share cards, structured data and the sitemap point at real pages', () => {
  const version = read('index.html').match(/scurry-version" content="([^"]+)/)[1];
  for (const page of PAGES.slice(0, 3)) {
    const html = read(page);
    const image = html.match(/og:image" content="https:\/\/scurry\.cold\.fyi\/([^"]+)/)[1];
    assert.ok(existsSync(image), image);
    for (const [, json] of html.matchAll(/ld\+json">(.*?)<\/script>/gs)) {
      const data = JSON.parse(json);
      if (data['@type'] === 'VideoGame') assert.equal(data.softwareVersion, version);
    }
  }
  for (const [, path] of read('sitemap.xml').matchAll(/<loc>https:\/\/scurry\.cold\.fyi\/([^<]*)/g))
    assert.ok(existsSync(join('.', path, 'index.html')), path);
});
test('the jokes stay honest: no invented reviews, scores or awards', () => {
  for (const page of PAGES) assert.doesNotMatch(read(page), /aggregateRating|reviewRating|"award"|10\/10/i);
});
test('players are told about the Meta pixel wherever its comment says they are', () => {
  const html = read('index.html');
  const note = /<p class="px-note">A Meta pixel counts visits from our ads - <a href="https:\/\/thirdpolararch\.com\/privacy"[^>]*>what we collect<\/a>\.<\/p>/;
  assert.match(html.match(/<div class="title-corner">.*?<\/div>/s)[0], note);
  assert.match(html.match(/<details id="settings">.*?<\/details>/s)[0], note);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../modules/reports/countries.js';

const format = {
  escapeHtml: value => value.replaceAll('&', '&amp;'),
  escapeAttr: value => value.replaceAll('"', '&quot;'),
  formatNumberSh6: String,
  formatBandLabel: String,
  continentClass: () => 'continent',
  mapAllFooter: count => String(count)
};

test('Countries renders projected data without page initialization or row mutation', () => {
  const country = 'A & "B"';
  const bandCounts = new Map([['15M', 2]]);
  const row = Object.freeze({country, continent:'SA', bandCounts, cw:2, qsos:2, uniques:1});
  const input = Object.freeze({
    bands: ['15M','20M'], countries: [{country}, {country:'Other'}], summaries:[row],
    total:2, slot:'B', revision:42, filters:{band:'15M',radio:'',years:[],months:[]}
  });
  const original = structuredClone(input);
  const model = SH6Countries.render(input, format);
  assert.match(model.rows[0], /data-country="A & &quot;B&quot;" data-band="15M" data-mode="">2/);
  assert.doesNotMatch(model.rows[0], /data-band="20M"/);
  assert.match(model.rows[0], /log-country-unique[^>]+>1</);
  assert.doesNotMatch(model.rows[1], /<a /);
  assert.throws(() => SH6Countries.render(input, {...format, formatNumberSh6() { throw Error('format'); }}), /format/);
  const fractional = SH6Countries.render({...input, total:80, summaries:[{...row, qsos:23}]}, format);
  assert.match(fractional.rows[0], /<i>28\.7<\/i>/);
  assert.deepEqual(input, original);
  assert.deepEqual(SH6Countries.render(input, format), model);
});

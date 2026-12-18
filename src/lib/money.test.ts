/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatTL, parseTL, tl } from './money';

describe('parseTL: kullanıcının yazdığı tutar', () => {
  it('düz sayılar', () => {
    assert.equal(parseTL('1500'), 150000);
    assert.equal(parseTL('  250 '), 25000);
    assert.equal(parseTL('0,50'), 50);
  });

  it('Türkçe yazım: nokta binlik, virgül ondalık', () => {
    assert.equal(parseTL('1.500'), 150000);
    assert.equal(parseTL('1.234,50'), 123450);
    assert.equal(parseTL('1234,5'), 123450);
    assert.equal(parseTL('220.000'), 22000000);
    assert.equal(parseTL('1.234.567,89'), 123456789);
  });

  it('noktalı ondalık ve TL eki', () => {
    assert.equal(parseTL('12.5'), 1250);
    assert.equal(parseTL('1.500 TL'), 150000);
    assert.equal(parseTL('99,99tl'), 9999);
  });

  it('geçersiz girişler null döner', () => {
    for (const bad of ['', '   ', 'abc', '12,345', '1,2,3', '-5', '12.345,678', '1e3']) {
      assert.equal(parseTL(bad), null, `"${bad}" geçersiz olmalıydı`);
    }
  });

  it('yazılan tutar ekranda aynı biçimde gösterilir', () => {
    assert.equal(formatTL(parseTL('1.234,50')), '1.234,50 TL');
    assert.equal(formatTL(tl(22000)), '22.000 TL');
  });
});

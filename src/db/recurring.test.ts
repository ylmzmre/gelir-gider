/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from '../../scripts/sqlite-adapter';
import { tl } from '../lib/money';
import { backupToJson, exportBackup, parseBackup, restoreBackup } from './backup';
import { migrateDb } from './migrate';
import { addRule, deleteRule, listRules, syncRecurring, updateRule, type RuleInput } from './recurring';
import { deleteEntry, loadLedger } from './repo';

async function setup() {
  const { db, raw } = openTestDb();
  await migrateDb(db);
  raw.exec('PRAGMA foreign_keys = ON');
  const id = async (sql: string) => (await db.getFirstAsync<{ id: number }>(sql))!.id;
  const nakit = await id("SELECT id FROM source WHERE ad = 'Nakit'");
  const bonus = await id("SELECT id FROM source WHERE ad = 'Bonus'");
  const kira = await id("SELECT id FROM category WHERE ad = 'Kira'");
  const maas = await id("SELECT id FROM category WHERE ad = 'Maaş'");
  const rule = (p: Partial<RuleInput> = {}): RuleInput => ({
    ad: 'Kira', tutar: tl(15000), yon: 'gider', category_id: kira, source_id: nakit,
    ayin_gunu: 28, baslangic: '2026-10-01', bitis: null, ...p,
  });
  const mine = async () => (await loadLedger(db)).entries.filter((e) => e.aciklama !== null && e.id > 1).sort((a, b) => a.tarih.localeCompare(b.tarih));
  return { db, nakit, bonus, kira, maas, rule, mine };
}

describe('tekrarlayan kalemler', () => {
  it('başlangıçtan bu ayın sonuna kadar eksik ayları üretir, tekrar çağırınca çoğaltmaz', async () => {
    const { db, rule, mine } = await setup();
    await addRule(db, rule());
    assert.equal(await syncRecurring(db, '2026-12-21'), 3); // Eki, Kas, Ara (28'i henüz gelmedi ama ay içinde)
    assert.equal(await syncRecurring(db, '2026-12-21'), 0);
    const e = (await mine()).filter((x) => x.aciklama === 'Kira');
    assert.deepEqual(e.map((x) => x.tarih), ['2026-10-28', '2026-11-28', '2026-12-28']);
    assert.ok(e.every((x) => x.tutar === tl(15000) && x.yon === 'gider'));
    // Ay değişince yeni ay eklenir.
    assert.equal(await syncRecurring(db, '2027-01-02'), 1);
  });

  it('başlangıçtan önceki gün ve bitişten sonrası üretilmez; ay sonu günü kısalır', async () => {
    const { db, rule, mine } = await setup();
    await addRule(db, rule({ ad: 'Aidat', ayin_gunu: 31, baslangic: '2026-12-15', bitis: '2027-02-28' }));
    await addRule(db, rule({ ad: 'Geç başla', ayin_gunu: 5, baslangic: '2026-12-10' })); // 5 Aralık < başlangıç
    await syncRecurring(db, '2027-04-10');
    const aidat = (await mine()).filter((x) => x.aciklama === 'Aidat').map((x) => x.tarih);
    assert.deepEqual(aidat, ['2026-12-31', '2027-01-31', '2027-02-28']);
    const gec = (await mine()).filter((x) => x.aciklama === 'Geç başla').map((x) => x.tarih);
    assert.deepEqual(gec, ['2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05']);
  });

  it('kullanıcının sildiği ay yeniden üretilmez', async () => {
    const { db, rule, mine } = await setup();
    await addRule(db, rule());
    await syncRecurring(db, '2026-12-21');
    const kasim = (await mine()).find((x) => x.tarih === '2026-11-28')!;
    await deleteEntry(db, kasim.id);
    assert.equal(await syncRecurring(db, '2026-12-21'), 0);
    assert.ok(!(await mine()).some((x) => x.tarih === '2026-11-28'));
  });

  it('kural silinince üretilmiş kalemler kalır ve yeniden üretim durur', async () => {
    const { db, rule, mine } = await setup();
    const id = await addRule(db, rule());
    await syncRecurring(db, '2026-12-21');
    await deleteRule(db, id);
    assert.equal((await mine()).length, 3);
    assert.equal(await syncRecurring(db, '2027-03-01'), 0);
    assert.equal((await listRules(db)).length, 0);
  });

  it('kural güncellenince yalnızca tarihi gelmemiş kalemler değişir', async () => {
    const { db, rule, mine } = await setup();
    const id = await addRule(db, rule());
    await syncRecurring(db, '2026-12-21');
    await updateRule(db, id, rule({ tutar: tl(18000), ayin_gunu: 30 }), '2026-12-21');
    const e = await mine();
    assert.deepEqual(e.map((x) => [x.tarih, x.tutar]), [
      ['2026-10-28', tl(15000)],
      ['2026-11-28', tl(15000)],
      ['2026-12-30', tl(18000)],
    ]);
  });

  it('gelir kuralı nakit kaynakla çalışır; geçersiz kuralları reddeder', async () => {
    const { db, rule, maas, bonus, kira, mine } = await setup();
    await addRule(db, rule({ ad: 'Maaş', yon: 'gelir', category_id: maas, ayin_gunu: 1 }));
    await syncRecurring(db, '2026-11-15');
    assert.deepEqual((await mine()).map((x) => [x.tarih, x.yon]), [['2026-10-01', 'gelir'], ['2026-11-01', 'gelir']]);
    await assert.rejects(() => addRule(db, rule({ category_id: maas })), /uyuşmuyor/); // gider + gelir kategorisi
    await assert.rejects(() => addRule(db, rule({ ayin_gunu: 0 })), /1 ile 31/);
    await assert.rejects(() => addRule(db, rule({ bitis: '2026-09-01' })), /önce/);
    await assert.rejects(() => addRule(db, rule({ tutar: 0 })), /Tutar/);
    await addRule(db, rule({ ad: 'Netflix', source_id: bonus, category_id: kira })); // kart kaynağı olabilir
  });

  it('yedekten geri yükleyince üretilmiş kalemler ve atlanan aylar korunur; eski yedek de açılır', async () => {
    const { db, rule, mine } = await setup();
    await addRule(db, rule());
    await syncRecurring(db, '2026-12-21');
    const kasim = (await mine()).find((x) => x.tarih === '2026-11-28')!;
    await deleteEntry(db, kasim.id);
    const json = backupToJson(await exportBackup(db));

    const b = await setup();
    await restoreBackup(b.db, parseBackup(json));
    assert.equal(await syncRecurring(b.db, '2026-12-21'), 0); // atlanan ay hâlâ atlanıyor
    assert.equal((await b.mine()).length, 2);

    // Şema 1'den kalma bir yedek (recurring_skip tablosu ve recurring_ay alanı yok).
    const eski = JSON.parse(json);
    eski.semaSurumu = 1;
    delete eski.tablolar.recurring_skip;
    for (const r of eski.tablolar.entry) delete r.recurring_ay;
    eski.tablolar.recurring_rule = [];
    eski.tablolar.entry = eski.tablolar.entry.filter((r: { recurring_rule_id: number | null }) => r.recurring_rule_id === null);
    await restoreBackup(b.db, parseBackup(JSON.stringify(eski)));
    assert.equal((await b.mine()).length, 0);
  });
});

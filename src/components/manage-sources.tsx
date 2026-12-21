import { useSQLiteContext } from 'expo-sqlite';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Card, Divider, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Button, Field, Segmented } from '@/components/ui';
import {
  addSource,
  deleteSource,
  renameSource,
  setSourceActive,
  sourceRulesOf,
  updateSourceRules,
  type SourceRules,
} from '@/db/manage';
import type { SourceRow } from '@/db/queries';
import { loadLedger, type Ledger } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { sourceColor, sourceIcon } from '@/lib/palette';

type Tur = 'kart' | 'taksit' | 'nakit';
type Form = { kesimTipi: 'gun' | 'son'; gun: string; gecikme: string; vade: string };

const TUR_ADI: Record<Tur, string> = { kart: 'Kredi kartı', taksit: 'Taksit planı', nakit: 'Nakit' };

function formOf(rules: SourceRules): Form {
  if (rules.tur === 'kart') {
    const son = 'ayinSonGunu' in rules.kesim;
    return {
      kesimTipi: son ? 'son' : 'gun',
      gun: son ? '24' : String((rules.kesim as { gun: number }).gun),
      gecikme: String(rules.odemeGecikmeGun),
      vade: '5',
    };
  }
  return { kesimTipi: 'gun', gun: '24', gecikme: '10', vade: rules.tur === 'taksit' ? String(rules.vadeGunu) : '5' };
}

function num(text: string, ad: string): number {
  if (!/^\d+$/.test(text.trim())) throw new Error(`${ad} için bir sayı yaz.`);
  return parseInt(text.trim(), 10);
}

function rulesFromForm(tur: Tur, f: Form): SourceRules {
  if (tur === 'kart') {
    return {
      tur,
      kesim: f.kesimTipi === 'son' ? { ayinSonGunu: true } : { gun: num(f.gun, 'Kesim günü') },
      odemeGecikmeGun: num(f.gecikme, 'Son ödeme farkı'),
    };
  }
  if (tur === 'taksit') return { tur, vadeGunu: num(f.vade, 'Vade günü') };
  return { tur };
}

function describe(s: SourceRow): string {
  const r = sourceRulesOf(s);
  if (r.tur === 'kart') {
    const kesim = 'ayinSonGunu' in r.kesim ? 'ayın son günü kesim' : `ayın ${(r.kesim as { gun: number }).gun}'i kesim`;
    return `Kredi kartı · ${kesim}, ${r.odemeGecikmeGun} gün sonra ödeme`;
  }
  if (r.tur === 'taksit') return `Taksit planı · vade günü ayın ${r.vadeGunu}'i`;
  return 'Nakit';
}

function RuleFields({ tur, form, onChange }: { tur: Tur; form: Form; onChange: (f: Form) => void }) {
  if (tur === 'nakit') return null;
  if (tur === 'taksit') {
    return (
      <Field
        label="Vade günü (ayın kaçı)"
        value={form.vade}
        onChangeText={(t) => onChange({ ...form, vade: t })}
        keyboardType="number-pad"
      />
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <Segmented<'gun' | 'son'>
        options={[
          { value: 'gun', label: 'Ayın belirli günü' },
          { value: 'son', label: 'Ayın son günü' },
        ]}
        value={form.kesimTipi}
        onChange={(v) => onChange({ ...form, kesimTipi: v })}
      />
      {form.kesimTipi === 'gun' && (
        <Field
          label="Varsayılan kesim günü"
          value={form.gun}
          onChangeText={(t) => onChange({ ...form, gun: t })}
          keyboardType="number-pad"
        />
      )}
      <Field
        label="Son ödeme, kesimden kaç gün sonra"
        value={form.gecikme}
        onChangeText={(t) => onChange({ ...form, gecikme: t })}
        keyboardType="number-pad"
      />
      <ThemedText type="small" themeColor="textSecondary">
        Gerçek ekstre tarihlerini Kartlar sekmesinden girersin; bu kural yalnızca tahmin içindir.
      </ThemedText>
    </View>
  );
}

export function SourceManager({ onBack }: { onBack: () => void }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [adding, setAdding] = useState(false);
  const [newTur, setNewTur] = useState<Tur>('kart');
  const [newName, setNewName] = useState('');
  const [newForm, setNewForm] = useState<Form>(formOf({ tur: 'kart', kesim: { gun: 24 }, odemeGecikmeGun: 10 }));
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editForm, setEditForm] = useState<Form>(newForm);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => loadLedger(db).then(setLedger), [db]);
  useEffect(() => {
    reload();
  }, [reload]);

  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of ledger?.entries ?? []) m.set(e.source_id, (m.get(e.source_id) ?? 0) + 1);
    return m;
  }, [ledger]);

  async function attempt(task: () => Promise<void>) {
    try {
      await task();
      setError(null);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşlem başarısız oldu.');
    }
  }

  function openEdit(s: SourceRow) {
    setError(null);
    if (editId === s.id) return setEditId(null);
    setEditId(s.id);
    setEditName(s.ad);
    setEditForm(formOf(sourceRulesOf(s)));
  }

  const onAdd = () =>
    attempt(async () => {
      await addSource(db, newName, rulesFromForm(newTur, newForm));
      setNewName('');
      setAdding(false);
    });

  const onSave = (s: SourceRow) =>
    attempt(async () => {
      const rules = rulesFromForm(s.tur, editForm);
      await db.withTransactionAsync(async () => {
        await renameSource(db, s.id, editName);
        await updateSourceRules(db, s.id, rules);
      });
      setEditId(null);
    });

  const onToggle = (s: SourceRow) =>
    attempt(async () => {
      await setSourceActive(db, s.id, s.aktif !== 1);
    });

  function onDelete(s: SourceRow) {
    Alert.alert('Kaynak silinsin mi?', `"${s.ad}" kalıcı olarak silinecek.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () =>
          attempt(async () => {
            await deleteSource(db, s.id);
            setEditId(null);
          }),
      },
    ]);
  }

  return (
    <Screen title="Kaynaklar">
      <Button title="‹ Ayarlar" variant="secondary" onPress={onBack} />

      {error && <ThemedText type="smallBold" style={{ color: theme.negative }}>{error}</ThemedText>}

      <Card flush>
        {(ledger?.sourceRows ?? []).map((s, i) => (
          <Fragment key={s.id}>
            {i > 0 && <Divider />}
            <Pressable onPress={() => openEdit(s)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, opacity: s.aktif === 1 ? 1 : 0.55 }}>
                <Avatar symbol={sourceIcon(s.tur)} color={sourceColor(s.ad, s.id)} size={36} />
                <View style={{ flex: 1 }}>
                  <ThemedText type="smallBold">
                    {s.ad}
                    {s.aktif === 1 ? '' : ' (pasif)'}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {describe(s)} · {counts.get(s.id) ?? 0} kalem
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {editId === s.id ? 'Kapat' : 'Düzenle'}
                </ThemedText>
              </View>
            </Pressable>
            {editId === s.id && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
                <Field label="Ad" value={editName} onChangeText={setEditName} />
                <RuleFields tur={s.tur} form={editForm} onChange={setEditForm} />
                <Button title="Kaydet" onPress={() => onSave(s)} />
                <Button title={s.aktif === 1 ? 'Pasif yap (formlarda gizle)' : 'Tekrar aktif yap'} variant="secondary" onPress={() => onToggle(s)} />
                <Button title="Sil" variant="danger" onPress={() => onDelete(s)} />
              </View>
            )}
          </Fragment>
        ))}
      </Card>

      {adding ? (
        <Card>
          <ThemedText type="smallBold">Yeni kaynak</ThemedText>
          <Segmented<Tur>
            options={(['kart', 'taksit', 'nakit'] as Tur[]).map((t) => ({ value: t, label: TUR_ADI[t] }))}
            value={newTur}
            onChange={setNewTur}
          />
          <Field label="Ad" value={newName} onChangeText={setNewName} placeholder={newTur === 'kart' ? 'Örneğin: Garanti' : 'Ad'} />
          <RuleFields tur={newTur} form={newForm} onChange={setNewForm} />
          <Button title="Ekle" onPress={onAdd} disabled={newName.trim() === ''} />
          <Button title="Vazgeç" variant="secondary" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button title="Yeni kaynak ekle" onPress={() => setAdding(true)} />
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Kalemi olan kaynak silinemez; onun yerine pasif yap. Pasif kaynak giriş formlarında ve Kartlar sekmesinde görünmez, geçmiş kalemler durur.
      </ThemedText>
    </Screen>
  );
}

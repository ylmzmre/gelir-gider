import { useSQLiteContext } from 'expo-sqlite';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { EntryRow } from '@/components/rows';
import { Card, Divider, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, Segmented } from '@/components/ui';
import type { CategoryRow } from '@/db/repo';
import { listFormOptions } from '@/db/repo';
import type { SourceRow } from '@/db/queries';
import { addRule, deleteRule, listRules, syncRecurring, updateRule, type RuleRow } from '@/db/recurring';
import { todayISO } from '@/domain/dates';
import { useTheme } from '@/hooks/use-theme';
import { formatDate } from '@/lib/format';
import { formatTL, kurusToInput, parseTL } from '@/lib/money';
import { categoryIcon, colorById, sourceColor, sourceIcon } from '@/lib/palette';

type Yon = 'gider' | 'gelir';
type Form = {
  ad: string;
  tutar: string;
  yon: Yon;
  sourceId: number | null;
  categoryId: number | null;
  gun: string;
  baslangic: string;
  bitis: string;
};

function emptyForm(): Form {
  const bugun = todayISO();
  return { ad: '', tutar: '', yon: 'gider', sourceId: null, categoryId: null, gun: String(Number(bugun.slice(8))), baslangic: bugun, bitis: '' };
}

function formOf(r: RuleRow): Form {
  return {
    ad: r.ad,
    tutar: kurusToInput(r.tutar),
    yon: r.yon,
    sourceId: r.source_id,
    categoryId: r.category_id,
    gun: String(r.ayin_gunu),
    baslangic: r.baslangic,
    bitis: r.bitis ?? '',
  };
}

function RuleFormFields({
  form,
  setForm,
  sources,
  categories,
}: {
  form: Form;
  setForm: (f: Form) => void;
  sources: SourceRow[];
  categories: CategoryRow[];
}) {
  const theme = useTheme();
  const visibleSources = sources.filter((s) => (form.yon === 'gelir' ? s.tur === 'nakit' : true));
  const visibleCategories = categories.filter((c) => c.yon === form.yon);
  return (
    <View style={{ gap: 12 }}>
      <Segmented<Yon>
        options={[
          { value: 'gider', label: 'Gider', color: theme.negative },
          { value: 'gelir', label: 'Gelir', color: theme.positive },
        ]}
        value={form.yon}
        onChange={(yon) => setForm({ ...form, yon, categoryId: null, sourceId: yon === 'gelir' ? null : form.sourceId })}
      />
      <Field label="Ad" value={form.ad} onChangeText={(ad) => setForm({ ...form, ad })} placeholder="Örneğin: Kira" />
      <Field
        label="Tutar (TL)"
        value={form.tutar}
        onChangeText={(tutar) => setForm({ ...form, tutar })}
        keyboardType="decimal-pad"
      />
      <ThemedText type="smallBold" themeColor="textSecondary">
        Kaynak
      </ThemedText>
      <ChipRow>
        {visibleSources.map((s) => (
          <Chip
            key={s.id}
            label={s.ad}
            symbol={sourceIcon(s.tur)}
            color={sourceColor(s.ad, s.id)}
            selected={form.sourceId === s.id}
            onPress={() => setForm({ ...form, sourceId: s.id })}
          />
        ))}
      </ChipRow>
      <ThemedText type="smallBold" themeColor="textSecondary">
        Kategori
      </ThemedText>
      <ChipRow>
        {visibleCategories.map((c) => (
          <Chip
            key={c.id}
            label={c.ad}
            symbol={categoryIcon(c.ad)}
            color={colorById(c.id)}
            selected={form.categoryId === c.id}
            onPress={() => setForm({ ...form, categoryId: c.id })}
          />
        ))}
      </ChipRow>
      <Field
        label="Ayın kaçında (31 seçersen kısa aylarda ayın son günü)"
        value={form.gun}
        onChangeText={(gun) => setForm({ ...form, gun })}
        keyboardType="number-pad"
      />
      <Field
        label="Başlangıç tarihi (YYYY-AA-GG)"
        value={form.baslangic}
        onChangeText={(baslangic) => setForm({ ...form, baslangic })}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Field
        label="Bitiş tarihi (isteğe bağlı, boş = süresiz)"
        value={form.bitis}
        onChangeText={(bitis) => setForm({ ...form, bitis })}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </View>
  );
}

export function RecurringManager({ onBack }: { onBack: () => void }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [rules, setRules] = useState<RuleRow[]>([]);
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<Form>(emptyForm());
  const [gecmisDe, setGecmisDe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [r, o] = await Promise.all([listRules(db), listFormOptions(db)]);
    setRules(r);
    setSources(o.sources);
    setCategories(o.categories);
  }, [db]);
  useEffect(() => {
    reload();
  }, [reload]);

  function toInput() {
    const tutar = parseTL(form.tutar);
    if (tutar === null) throw new Error('Tutarı sayı olarak yaz (örneğin 15.000).');
    if (form.sourceId === null) throw new Error('Kaynak seç.');
    if (form.categoryId === null) throw new Error('Kategori seç.');
    if (!/^\d+$/.test(form.gun.trim())) throw new Error('Ayın günü için bir sayı yaz.');
    return {
      ad: form.ad,
      tutar,
      yon: form.yon,
      category_id: form.categoryId,
      source_id: form.sourceId,
      ayin_gunu: parseInt(form.gun.trim(), 10),
      baslangic: form.baslangic.trim(),
      bitis: form.bitis.trim() === '' ? null : form.bitis.trim(),
    };
  }

  async function attempt(task: () => Promise<string | null>) {
    try {
      const msg = await task();
      setError(null);
      setInfo(msg);
      await reload();
    } catch (e) {
      setInfo(null);
      setError(e instanceof Error ? e.message : 'İşlem başarısız oldu.');
    }
  }

  const afterChange = async () => {
    const n = await syncRecurring(db, todayISO());
    return n > 0 ? `${n} kalem oluşturuldu.` : null;
  };

  const onAdd = () =>
    attempt(async () => {
      await addRule(db, toInput());
      setAdding(false);
      return afterChange();
    });

  const onSave = (id: number) =>
    attempt(async () => {
      await updateRule(db, id, toInput(), todayISO(), gecmisDe);
      setEditId(null);
      return afterChange();
    });

  function onDelete(r: RuleRow) {
    Alert.alert('Kural silinsin mi?', `"${r.ad}" kuralı silinecek. Bu ayın ve sonraki ayların kalemleri de silinir; geçmiş aylar kalır.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () =>
          attempt(async () => {
            await deleteRule(db, r.id, todayISO());
            setEditId(null);
            return null;
          }),
      },
    ]);
  }

  function openEdit(r: RuleRow) {
    setError(null);
    setInfo(null);
    if (editId === r.id) return setEditId(null);
    setAdding(false);
    setEditId(r.id);
    setGecmisDe(false);
    setForm(formOf(r));
  }

  return (
    <Screen title="Tekrarlayan kalemler">
      <Button title="‹ Ayarlar" variant="secondary" onPress={onBack} />

      {error && <ThemedText type="smallBold" style={{ color: theme.negative }}>{error}</ThemedText>}
      {info && <ThemedText type="smallBold" style={{ color: theme.positive }}>{info}</ThemedText>}

      {adding ? (
        <Card>
          <ThemedText type="smallBold">Yeni tekrarlayan kalem</ThemedText>
          <RuleFormFields form={form} setForm={setForm} sources={sources} categories={categories} />
          <Button title="Ekle" onPress={onAdd} />
          <Button title="Vazgeç" variant="secondary" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button
          title="Yeni tekrarlayan kalem"
          onPress={() => {
            setEditId(null);
            setForm(emptyForm());
            setError(null);
            setInfo(null);
            setAdding(true);
          }}
        />
      )}

      {rules.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Henüz kural yok. Kira, fatura ya da abonelik gibi her ay tekrarlayan kalemleri bir kez tanımla; her ay kendiliğinden eklenir.
        </ThemedText>
      ) : (
        <Card flush>
          {rules.map((r, i) => (
            <Fragment key={r.id}>
              {i > 0 && <Divider />}
              <EntryRow
                symbol={categoryIcon(r.kategori)}
                color={colorById(r.category_id)}
                title={r.ad}
                sub={`Her ayın ${r.ayin_gunu}'i · ${r.kaynak} · ${formatDate(r.baslangic)} → ${r.bitis ? formatDate(r.bitis) : 'süresiz'}`}
                amount={formatTL(r.tutar)}
                income={r.yon === 'gelir'}
                onPress={() => openEdit(r)}
              />
              {editId === r.id && (
                <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
                  <RuleFormFields form={form} setForm={setForm} sources={sources} categories={categories} />
                  <ThemedText type="small" themeColor="textSecondary">
                    Kaydedince bu ayın ve sonraki ayların kalemleri yeni değerleri alır. Elle düzenlediğin kalemlere dokunulmaz.
                  </ThemedText>
                  <ChipRow>
                    <Chip
                      label="Geçmiş aylara da uygula"
                      symbol={gecmisDe ? 'checkmark.circle.fill' : 'circle'}
                      selected={gecmisDe}
                      onPress={() => setGecmisDe((v) => !v)}
                    />
                  </ChipRow>
                  <Button title="Kaydet" onPress={() => onSave(r.id)} />
                  <Button title="Sil" variant="danger" onPress={() => onDelete(r)} />
                </View>
              )}
            </Fragment>
          ))}
        </Card>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        Kalemler uygulama açıldığında, başlangıçtan 12 ay ilerisine kadar (bitiş tarihi varsa ona kadar) oluşturulur; gelecek aylar da Kalemler ve Ana'da görünür. Oluşan bir kalemi Kalemler sekmesinden düzenleyebilir ya da silebilirsin; silinen ay yeniden eklenmez.
      </ThemedText>
    </Screen>
  );
}

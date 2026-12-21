import { useSQLiteContext } from 'expo-sqlite';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Card, Divider, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Button, Chip, ChipRow, Field, Segmented } from '@/components/ui';
import { addCategory, categoryUsage, deleteCategory, renameCategory, type CategoryUsage } from '@/db/manage';
import { loadLedger, type Ledger } from '@/db/repo';
import { useTheme } from '@/hooks/use-theme';
import { categoryIcon, colorById } from '@/lib/palette';

type Yon = 'gider' | 'gelir';

export function CategoryManager({ onBack }: { onBack: () => void }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [yon, setYon] = useState<Yon>('gider');
  const [newName, setNewName] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [usage, setUsage] = useState<CategoryUsage | null>(null);
  const [askMove, setAskMove] = useState(false);
  const [moveTo, setMoveTo] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => loadLedger(db).then(setLedger), [db]);
  useEffect(() => {
    reload();
  }, [reload]);

  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of ledger?.entries ?? []) m.set(e.category_id, (m.get(e.category_id) ?? 0) + 1);
    return m;
  }, [ledger]);

  const list = (ledger?.categories ?? []).filter((c) => c.yon === yon);

  function closeEdit() {
    setEditId(null);
    setUsage(null);
    setAskMove(false);
    setMoveTo(null);
    setError(null);
  }

  async function openEdit(id: number, ad: string) {
    if (editId === id) return closeEdit();
    closeEdit();
    setEditId(id);
    setEditName(ad);
    setUsage(await categoryUsage(db, id));
  }

  async function attempt(task: () => Promise<void>) {
    try {
      await task();
      setError(null);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşlem başarısız oldu.');
    }
  }

  const onAdd = () =>
    attempt(async () => {
      await addCategory(db, newName, yon);
      setNewName('');
    });

  const onRename = () =>
    attempt(async () => {
      if (editId === null) return;
      await renameCategory(db, editId, editName);
      closeEdit();
    });

  function onDelete() {
    if (editId === null || usage === null) return;
    const id = editId;
    if (usage.kalem + usage.tekrarlayan > 0) {
      setAskMove(true);
      return;
    }
    Alert.alert('Kategori silinsin mi?', 'Bu kategoriyi kullanan kalem yok.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () =>
          attempt(async () => {
            await deleteCategory(db, id);
            closeEdit();
          }),
      },
    ]);
  }

  const onMoveAndDelete = () =>
    attempt(async () => {
      if (editId === null || moveTo === null) throw new Error('Kayıtların taşınacağı kategoriyi seç.');
      await deleteCategory(db, editId, moveTo);
      closeEdit();
    });

  return (
    <Screen title="Kategoriler">
      <Button title="‹ Ayarlar" variant="secondary" onPress={onBack} />
      <Segmented<Yon>
        options={[
          { value: 'gider', label: 'Gider', color: theme.negative },
          { value: 'gelir', label: 'Gelir', color: theme.positive },
        ]}
        value={yon}
        onChange={(v) => {
          closeEdit();
          setYon(v);
        }}
      />

      <Card>
        <Field label={`Yeni ${yon} kategorisi`} value={newName} onChangeText={setNewName} placeholder="Örneğin: Evcil hayvan" />
        <Button title="Ekle" onPress={onAdd} disabled={newName.trim() === ''} />
      </Card>

      {error && <ThemedText type="smallBold" style={{ color: theme.negative }}>{error}</ThemedText>}

      <Card flush>
        {list.map((c, i) => (
          <Fragment key={c.id}>
            {i > 0 && <Divider />}
            <Pressable onPress={() => openEdit(c.id, c.ad)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
                <Avatar symbol={categoryIcon(c.ad)} color={colorById(c.id)} size={36} />
                <View style={{ flex: 1 }}>
                  <ThemedText type="smallBold">{c.ad}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {counts.get(c.id) ?? 0} kalem
                  </ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {editId === c.id ? 'Kapat' : 'Düzenle'}
                </ThemedText>
              </View>
            </Pressable>
            {editId === c.id && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
                <Field label="Ad" value={editName} onChangeText={setEditName} />
                <Button title="Adı kaydet" onPress={onRename} />
                {askMove ? (
                  <View style={{ gap: 10 }}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {usage?.kalem} kalem{usage && usage.tekrarlayan > 0 ? `, ${usage.tekrarlayan} tekrarlayan kural` : ''} bu
                      kategoriyi kullanıyor. Hangi kategoriye taşınsın?
                    </ThemedText>
                    <ChipRow>
                      {list
                        .filter((x) => x.id !== c.id)
                        .map((x) => (
                          <Chip
                            key={x.id}
                            label={x.ad}
                            symbol={categoryIcon(x.ad)}
                            color={colorById(x.id)}
                            selected={moveTo === x.id}
                            onPress={() => setMoveTo(x.id)}
                          />
                        ))}
                    </ChipRow>
                    <Button title="Taşı ve sil" variant="danger" onPress={onMoveAndDelete} />
                  </View>
                ) : (
                  <Button title="Sil" variant="danger" onPress={onDelete} />
                )}
              </View>
            )}
          </Fragment>
        ))}
      </Card>
      <ThemedText type="small" themeColor="textSecondary">
        Kategori adını değiştirince eski kalemler yeni adı gösterir. Silerken kalemleri başka bir kategoriye taşıyabilirsin.
      </ThemedText>
    </Screen>
  );
}

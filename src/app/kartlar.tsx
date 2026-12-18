import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { Card, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { listSources, listStatements, type SourceRow, type StatementRow } from '@/db/queries';
import { formatTL } from '@/lib/money';

function kesimKurali(s: SourceRow): string {
  const gecikme = `kesimden ${s.odeme_gecikme_gun ?? '-'} gün sonra son ödeme`;
  return s.kesim_ayin_son_gunu
    ? `Kesim: ayın son günü, ${gecikme}`
    : `Kesim: varsayılan ayın ${s.varsayilan_kesim}'i (tahmini), ${gecikme}`;
}

export default function CardsScreen() {
  const db = useSQLiteContext();
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [statements, setStatements] = useState<StatementRow[]>([]);

  useFocusEffect(
    useCallback(() => {
      listSources(db).then(setSources);
      listStatements(db).then(setStatements);
    }, [db]),
  );

  return (
    <Screen title="Kartlar">
      {sources
        .filter((s) => s.tur === 'kart')
        .map((s) => (
          <Card key={s.id}>
            <ThemedText type="smallBold">{s.ad}</ThemedText>
            <ThemedText type="small">Gerçek limit: {formatTL(s.gercek_limit)}</ThemedText>
            <ThemedText type="small">
              Kişisel aylık limit: {formatTL(s.kisisel_aylik_limit)}
            </ThemedText>
            <ThemedText type="small">
              Kişisel borç limiti: {formatTL(s.kisisel_borc_limit)}
            </ThemedText>
            <ThemedText type="small">
              Güncel kullanılan limit: {formatTL(s.guncel_kullanilan_limit)}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {kesimKurali(s)}
            </ThemedText>
            {statements
              .filter((e) => e.source_id === s.id)
              .map((e) => (
                <ThemedText key={e.id} type="small" themeColor="textSecondary">
                  Ekstre {e.ay}: kesim {e.kesim_tarihi}, son ödeme {e.son_odeme_tarihi}
                </ThemedText>
              ))}
          </Card>
        ))}

      {sources
        .filter((s) => s.tur === 'taksit')
        .map((s) => (
          <Card key={s.id}>
            <ThemedText type="smallBold">{s.ad}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Taksit planı, vade günü ayın {s.vade_gunu}'i
            </ThemedText>
          </Card>
        ))}
    </Screen>
  );
}

import { Alert as RNAlert } from 'react-native';

import type { Alert } from '@/domain/alerts';

/** Yeni ulaşılan uyarıları tek bir iOS uyarı penceresinde gösterir. */
export function showNewAlerts(yeni: readonly Alert[]): void {
  if (yeni.length === 0) return;
  RNAlert.alert(
    yeni.length === 1 ? 'Uyarı' : 'Uyarılar',
    yeni.map((a) => `${a.mesaj}\n${a.detay}`).join('\n\n'),
  );
}

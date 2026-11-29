import type { AtelierDocument } from './types';
const KEY = 'cxh003-glass-atelier';

const emptyCalibration = { photoDataUrl: null, photoWidth: 0, photoHeight: 0, markers: [], targetStockId: null, fit: 'stretch' as const };

export function readDocument(fallback: AtelierDocument): AtelierDocument {
  try {
    const value = localStorage.getItem(KEY);
    if (!value) return fallback;
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed === 'object' && parsed !== null && 'glass' in parsed && 'shards' in parsed) {
      const document = parsed as AtelierDocument;
      // 旧版本地存档没有标定草稿，补齐后再使用，保证老作品不被破坏。
      return { ...document, calibration: document.calibration ?? { ...emptyCalibration } };
    }
  } catch { /* Invalid local data is ignored and replaced by the starter work. */ }
  return fallback;
}
export function writeDocument(document: AtelierDocument) {
  try { localStorage.setItem(KEY, JSON.stringify(document)); } catch { /* Browser storage may be unavailable. */ }
}

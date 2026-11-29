import type { AtelierDocument, CalibrationMarker, CalibrationMarkerType, FitMode, TextureRegistration } from '@/shared/types';
import { analyzeMapping, cropWindow } from '../lib/mappingMath';

const emptyDraft = { photoDataUrl: null, photoWidth: 0, photoHeight: 0, markers: [], targetStockId: null, fit: 'stretch' as FitMode };

export function loadPhoto(document: AtelierDocument, dataUrl: string, width: number, height: number): AtelierDocument {
  return { ...document, calibration: { ...emptyDraft, fit: document.calibration?.fit ?? 'stretch', photoDataUrl: dataUrl, photoWidth: width, photoHeight: height } };
}

export function addMarker(document: AtelierDocument, type: CalibrationMarkerType, x: number, y: number): AtelierDocument {
  const calibration = document.calibration;
  if (!calibration.photoDataUrl) return document;
  const clampedX = Math.max(0, Math.min(1, x));
  const clampedY = Math.max(0, Math.min(1, y));
  const marker: CalibrationMarker = { id: `m${Date.now()}${Math.floor(Math.random() * 1e4)}`, type, x: clampedX, y: clampedY };
  if (type === 'direction') {
    const previous = [...calibration.markers].reverse().find((item) => item.type === 'direction' && item.pairId === undefined);
    if (previous) {
      marker.pairId = previous.id;
    }
  }
  return { ...document, calibration: { ...calibration, markers: [...calibration.markers, marker] } };
}

export function removeMarker(document: AtelierDocument, markerId: string): AtelierDocument {
  const calibration = document.calibration;
  const target = calibration.markers.find((marker) => marker.id === markerId);
  if (!target) return document;
  const removedIds = new Set<string>([markerId]);
  if (target.type === 'direction') {
    const partnerId = target.pairId ?? calibration.markers.find((marker) => marker.pairId === markerId)?.id;
    if (partnerId) removedIds.add(partnerId);
  }
  return { ...document, calibration: { ...calibration, markers: calibration.markers.filter((marker) => !removedIds.has(marker.id)) } };
}

export function clearMarkers(document: AtelierDocument, type?: CalibrationMarkerType): AtelierDocument {
  const calibration = document.calibration;
  const markers = type ? calibration.markers.filter((marker) => marker.type !== type) : [];
  return { ...document, calibration: { ...calibration, markers } };
}

export function setTarget(document: AtelierDocument, stockId: string | null): AtelierDocument {
  return { ...document, calibration: { ...document.calibration, targetStockId: stockId } };
}

export function setFit(document: AtelierDocument, fit: FitMode): AtelierDocument {
  return { ...document, calibration: { ...document.calibration, fit } };
}

export function clearRegistration(document: AtelierDocument, stockId: string): AtelierDocument {
  return {
    ...document,
    glass: document.glass.map((stock) => stock.id === stockId ? { ...stock, registration: undefined } : stock),
    calibration: document.calibration.targetStockId === stockId
      ? { ...document.calibration, targetStockId: null }
      : document.calibration,
  };
}

/**
 * 写入材料：仅当不存在阻断性矛盾且已选定玻璃片时生效。
 * 照片无法匹配时本函数原样返回，调用方依据报告展示矛盾点。
 */
export function writeRegistration(document: AtelierDocument): AtelierDocument {
  const calibration = document.calibration;
  const target = calibration.targetStockId ? document.glass.find((stock) => stock.id === calibration.targetStockId) : undefined;
  if (!calibration.photoDataUrl || !target) return document;
  const report = analyzeMapping(calibration.markers, calibration.fit, true);
  if (report.status !== 'ready' || !report.boundary || !report.mapPhotoToPane) return document;

  const sourceRect = calibration.fit === 'crop' ? cropWindow(report.boundary.rect) : report.boundary.rect;
  const registration: TextureRegistration = {
    stockId: target.id,
    photoDataUrl: calibration.photoDataUrl,
    photoWidth: calibration.photoWidth,
    photoHeight: calibration.photoHeight,
    fit: calibration.fit,
    sourceRect,
    directionAngle: report.directionAngle,
    bubbles: report.mappedBubbles.map((bubble) => {
      const origin = calibration.markers.find((marker) => marker.id === bubble.id);
      return { id: bubble.id, u: bubble.u, v: bubble.v, pairId: origin?.pairId };
    }),
    croppedMarkerIds: report.cropped.map((item) => item.markerId),
    errorSnapshot: {
      boundaryRms: report.boundaryRmsPct ?? 0,
      boundaryMax: report.boundaryMaxPct ?? 0,
      bubbleDistortion: report.bubbleDistortionPct,
    },
    createdAt: new Date().toISOString(),
  };

  return {
    ...document,
    glass: document.glass.map((stock) => stock.id === target.id ? { ...stock, registration } : stock),
    calibration: { ...calibration, targetStockId: null },
  };
}

import type { CalibrationMarker, FitMode, MappingConflict } from '@/shared/types';

export type PhotoPoint = { x: number; y: number };
export type SourceRect = { x: number; y: number; width: number; height: number };
export type PanePoint = { u: number; v: number };

export type FittedBoundary = {
  rect: SourceRect;
  /** 拟合矩形的中心与主轴（单位向量），用于残差计算。 */
  center: PhotoPoint;
  axisX: PhotoPoint;
  axisY: PhotoPoint;
  halfWidth: number;
  halfHeight: number;
  residualRms: number | null;
  residualMax: number | null;
};

export type CroppedMarker = { markerId: string; markerType: CalibrationMarker['type']; reason: string };

export type MappingReport = {
  status: 'empty' | 'blocked' | 'ready';
  hasPhoto: boolean;
  boundary: FittedBoundary | null;
  /** 数字窗格 UV 下的边界拟合残差（占窗格边长的百分比）。 */
  boundaryRmsPct: number | null;
  boundaryMaxPct: number | null;
  /** 拉伸方案下气泡承受的各向异性形变（百分比），等比裁切恒为 0。 */
  bubbleDistortionPct: number;
  directionAngle: number | null;
  directionDeviation: number | null;
  cropped: CroppedMarker[];
  conflicts: MappingConflict[];
  mappedBubbles: { id: string; u: number; v: number }[];
  mapPhotoToPane: ((point: PhotoPoint) => PanePoint | null) | null;
};

const MIN_SEGMENT = 0.02;
const AXIS_TOLERANCE_DEG = 20;

export function markerLabel(marker: CalibrationMarker, index: number) {
  const prefix = marker.type === 'boundary' ? '边界' : marker.type === 'bubble' ? '气泡' : '方向';
  return `${prefix} ${index + 1}`;
}

function markersOf(markers: CalibrationMarker[], type: CalibrationMarker['type']) {
  return markers.filter((marker) => marker.type === type);
}

function boundsOf(points: PhotoPoint[]): SourceRect | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** PCA 拟合边界矩形；点不足 4 个时退化为包围盒且无法评估残差。 */
export function fitBoundary(boundaryMarkers: CalibrationMarker[]): FittedBoundary | null {
  if (boundaryMarkers.length < 2) return null;
  const points = boundaryMarkers.map(({ x, y }) => ({ x, y }));
  if (points.length < 4) {
    const rect = boundsOf(points)!;
    return {
      rect,
      center: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      axisX: { x: 1, y: 0 },
      axisY: { x: 0, y: 1 },
      halfWidth: rect.width / 2,
      halfHeight: rect.height / 2,
      residualRms: null,
      residualMax: null,
    };
  }
  const center = points.reduce((acc, p) => ({ x: acc.x + p.x / points.length, y: acc.y + p.y / points.length }), { x: 0, y: 0 });
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const axisX = { x: Math.cos(theta), y: Math.sin(theta) };
  const axisY = { x: -Math.sin(theta), y: Math.cos(theta) };
  const tx = points.map((p) => (p.x - center.x) * axisX.x + (p.y - center.y) * axisX.y);
  const ty = points.map((p) => (p.x - center.x) * axisY.x + (p.y - center.y) * axisY.y);
  const halfWidth = (Math.max(...tx) - Math.min(...tx)) / 2;
  const halfHeight = (Math.max(...ty) - Math.min(...ty)) / 2;
  const cornerAABB = boundsOf([
    { x: center.x + axisX.x * halfWidth + axisY.x * halfHeight, y: center.y + axisX.y * halfWidth + axisY.y * halfHeight },
    { x: center.x - axisX.x * halfWidth + axisY.x * halfHeight, y: center.y - axisX.y * halfWidth + axisY.y * halfHeight },
    { x: center.x + axisX.x * halfWidth - axisY.x * halfHeight, y: center.y + axisX.y * halfWidth - axisY.y * halfHeight },
    { x: center.x - axisX.x * halfWidth - axisY.x * halfHeight, y: center.y - axisX.y * halfWidth - axisY.y * halfHeight },
  ])!;
  const residuals = points.map((p) => {
    const qx = (p.x - center.x) * axisX.x + (p.y - center.y) * axisX.y;
    const qy = (p.x - center.x) * axisY.x + (p.y - center.y) * axisY.y;
    const cx = Math.max(-halfWidth, Math.min(halfWidth, qx));
    const cy = Math.max(-halfHeight, Math.min(halfHeight, qy));
    return Math.hypot(qx - cx, qy - cy);
  });
  const residualRms = Math.sqrt(residuals.reduce((sum, value) => sum + value * value, 0) / residuals.length);
  return {
    rect: cornerAABB,
    center,
    axisX,
    axisY,
    halfWidth,
    halfHeight,
    residualRms,
    residualMax: Math.max(...residuals),
  };
}

function insideRect(point: PhotoPoint, rect: SourceRect, epsilon = 1e-9) {
  return point.x >= rect.x - epsilon && point.x <= rect.x + rect.width + epsilon
    && point.y >= rect.y - epsilon && point.y <= rect.y + rect.height + epsilon;
}

/** 等比裁切窗口（照片坐标）：以边界中心为窗心，保持窗格正方形比例。 */
export function cropWindow(rect: SourceRect): SourceRect {
  const scale = Math.max(1 / rect.width, 1 / rect.height);
  const side = 1 / scale;
  return { x: rect.x + rect.width / 2 - side / 2, y: rect.y + rect.height / 2 - side / 2, width: side, height: side };
}

export function buildMapper(boundary: FittedBoundary, fit: FitMode) {
  const { rect } = boundary;
  if (fit === 'stretch') {
    return (point: PhotoPoint): PanePoint => ({
      u: (point.x - rect.x) / rect.width,
      v: (point.y - rect.y) / rect.height,
    });
  }
  const scale = Math.max(1 / rect.width, 1 / rect.height);
  return (point: PhotoPoint): PanePoint => ({
    u: 0.5 + (point.x - (rect.x + rect.width / 2)) * scale,
    v: 0.5 + (point.y - (rect.y + rect.height / 2)) * scale,
  });
}

function directionPairs(directionMarkers: CalibrationMarker[]): [CalibrationMarker, CalibrationMarker | undefined][] {
  const pairs: [CalibrationMarker, CalibrationMarker | undefined][] = [];
  for (let i = 0; i < directionMarkers.length; i += 2) {
    pairs.push([directionMarkers[i], directionMarkers[i + 1]]);
  }
  return pairs;
}

function angleDeviationFromAxis(deg: number) {
  // 数字窗格的基准轴为水平与竖直两条，取与最近一条轴的偏差。
  const normalized = ((deg % 90) + 90) % 90;
  return Math.min(normalized, 90 - normalized);
}

/**
 * 依据当前草稿计算完整映射报告：矛盾点、误差、被裁掉的标记与可预览的 UV。
 * 该函数不产生副作用，UI 预览与写入材料共用同一份结论。
 */
export function analyzeMapping(markers: CalibrationMarker[], fit: FitMode, hasPhoto: boolean): MappingReport {
  const conflicts: MappingConflict[] = [];
  const boundaryMarkers = markersOf(markers, 'boundary');
  const bubbleMarkers = markersOf(markers, 'bubble');
  const directionMarkers = markersOf(markers, 'direction');
  const boundary = fitBoundary(boundaryMarkers);

  if (!hasPhoto) {
    return {
      status: 'empty', hasPhoto: false, boundary: null,
      boundaryRmsPct: null, boundaryMaxPct: null, bubbleDistortionPct: 0,
      directionAngle: null, directionDeviation: null, cropped: [], conflicts,
      mappedBubbles: [], mapPhotoToPane: null,
    };
  }

  if (!boundary || boundary.rect.width < MIN_SEGMENT || boundary.rect.height < MIN_SEGMENT) {
    conflicts.push({
      markerIds: boundaryMarkers.map((m) => m.id),
      reason: boundaryMarkers.length < 2 ? '边界标记不足：至少需要 2 个边界点才能确定照片与数字窗格的对应关系' : '边界标记过于集中：框出的区域退化为一条线，无法建立映射',
      blocking: true,
    });
  }

  if (boundary) {
    const strayBubbles = bubbleMarkers.filter((marker) => !insideRect(marker, boundary.rect));
    if (strayBubbles.length) {
      conflicts.push({ markerIds: strayBubbles.map((m) => m.id), reason: '气泡标记落在边界框之外，两种保留方式都无法把它映射进数字窗格', blocking: true });
    }
    const strayDirection = directionMarkers.filter((marker) => !insideRect(marker, boundary.rect));
    if (strayDirection.length) {
      conflicts.push({ markerIds: strayDirection.map((m) => m.id), reason: '方向基准点落在边界框之外，无法确定它在窗格中的朝向', blocking: true });
    }
  }

  let directionAngle: number | null = null;
  let directionDeviation: number | null = null;
  for (const [from, to] of directionPairs(directionMarkers)) {
    if (!to) {
      conflicts.push({ markerIds: [from.id], reason: '方向基准必须成对出现，最后一个方向点缺少配对终点', blocking: true });
      continue;
    }
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < MIN_SEGMENT) {
      conflicts.push({ markerIds: [from.id, to.id], reason: '方向基准的两个点距离过近，朝向无法可靠识别', blocking: true });
      continue;
    }
    const deg = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
    if (directionAngle === null) {
      directionAngle = deg;
      directionDeviation = angleDeviationFromAxis(deg);
    }
    const deviation = angleDeviationFromAxis(deg);
    if (deviation > AXIS_TOLERANCE_DEG) {
      conflicts.push({ markerIds: [from.id, to.id], reason: `方向基准偏离窗格横竖轴 ${deviation.toFixed(0)}°（容差 ${AXIS_TOLERANCE_DEG}°），与边界框的朝向互相矛盾`, blocking: false });
    }
  }

  if (!boundary || conflicts.some((conflict) => conflict.blocking)) {
    return {
      status: 'blocked', hasPhoto, boundary,
      boundaryRmsPct: null, boundaryMaxPct: null,
      bubbleDistortionPct: 0, directionAngle, directionDeviation,
      cropped: [], conflicts, mappedBubbles: [], mapPhotoToPane: null,
    };
  }

  const mapper = buildMapper(boundary, fit);
  const meanSpan = (boundary.rect.width + boundary.rect.height) / 2;
  const boundaryRmsPct = boundary.residualRms === null ? null : boundary.residualRms / meanSpan * 100;
  const boundaryMaxPct = boundary.residualMax === null ? null : boundary.residualMax / meanSpan * 100;
  const anisotropy = Math.abs(boundary.rect.width - boundary.rect.height) / Math.max(boundary.rect.width, boundary.rect.height);
  const bubbleDistortionPct = fit === 'stretch' ? anisotropy * 100 : 0;

  const cropped: CroppedMarker[] = [];
  if (fit === 'crop') {
    const windowRect = cropWindow(boundary.rect);
    for (const marker of markers) {
      if (marker.type === 'boundary') continue;
      if (!insideRect(marker, windowRect)) {
        cropped.push({
          markerId: marker.id,
          markerType: marker.type,
          reason: marker.type === 'bubble' ? '气泡位于等比裁切窗口之外，写入后该缺陷不会出现在窗格纹理中' : '方向基准点位于等比裁切窗口之外，朝向参考会丢失',
        });
      }
    }
  }

  const croppedIds = new Set(cropped.map((item) => item.markerId));
  const mappedBubbles = bubbleMarkers
    .filter((marker) => insideRect(marker, boundary.rect) && !croppedIds.has(marker.id))
    .map((marker) => ({ id: marker.id, ...mapper(marker) }));

  return {
    status: 'ready', hasPhoto, boundary,
    boundaryRmsPct, boundaryMaxPct, bubbleDistortionPct,
    directionAngle, directionDeviation, cropped, conflicts,
    mappedBubbles, mapPhotoToPane: mapper,
  };
}

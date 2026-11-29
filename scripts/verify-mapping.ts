import assert from 'node:assert/strict';
import { analyzeMapping, buildMapper, cropWindow, fitBoundary } from '../src/features/calibration/lib/mappingMath.ts';
import type { CalibrationMarker } from '../src/shared/types.ts';

let markerSeq = 0;
function marker(type: CalibrationMarker['type'], x: number, y: number, pairId?: string): CalibrationMarker {
  return { id: `m${markerSeq++}`, type, x, y, pairId };
}
function rectMarkers(x: number, y: number, w: number, h: number): CalibrationMarker[] {
  return [
    marker('boundary', x, y),
    marker('boundary', x + w, y),
    marker('boundary', x + w, y + h),
    marker('boundary', x, y + h),
  ];
}

// 1. 没有照片时为空状态
{
  const report = analyzeMapping([], 'stretch', false);
  assert.equal(report.status, 'empty');
}

// 2. 边界标记不足 → 阻断矛盾
{
  const report = analyzeMapping([marker('boundary', .2, .2)], 'stretch', true);
  assert.equal(report.status, 'blocked');
  assert.ok(report.conflicts[0].blocking);
  assert.match(report.conflicts[0].reason, /边界标记不足/);
}

// 3. 边界退化为线 → 阻断矛盾
{
  const report = analyzeMapping([marker('boundary', .3, .5), marker('boundary', .7, .5)], 'stretch', true);
  assert.equal(report.status, 'blocked');
  assert.match(report.conflicts[0].reason, /退化为一条线/);
}

// 4. 正常矩形边界 + 内部气泡：拉伸模式下可写入，并给出各向异性扭曲
{
  const markers = [...rectMarkers(.2, .15, .6, .7), marker('bubble', .35, .4)];
  const report = analyzeMapping(markers, 'stretch', true);
  assert.equal(report.status, 'ready');
  assert.equal(report.cropped.length, 0);
  assert.ok(report.bubbleDistortionPct > 0);
  assert.ok(Math.abs(report.mappedBubbles[0].u - .25) < 1e-9);
  assert.ok(Math.abs(report.mappedBubbles[0].v - .35714285714285715) < 1e-9);
  assert.ok(report.boundaryRmsPct !== null && report.boundaryRmsPct < 0.01);
}

// 5. 气泡在边界外 → 阻断矛盾，保持现状不允许写入
{
  const markers = [...rectMarkers(.2, .2, .6, .6), marker('bubble', .05, .5)];
  const report = analyzeMapping(markers, 'stretch', true);
  assert.equal(report.status, 'blocked');
  assert.match(report.conflicts.find((c) => c.blocking)!.reason, /边界框之外/);
}

// 6. 等比裁切：纵向矩形上下被裁，落在窗口外的气泡要被列出来
{
  const markers = [...rectMarkers(.3, .1, .4, .8), marker('bubble', .5, .15), marker('bubble', .5, .5)];
  const report = analyzeMapping(markers, 'crop', true);
  assert.equal(report.status, 'ready');
  assert.equal(report.bubbleDistortionPct, 0);
  assert.deepEqual(report.cropped.map((c) => c.markerId), [markers[4].id]);
  const window = cropWindow(report.boundary!.rect);
  assert.ok(Math.abs(window.width - window.height) < 1e-9);
  assert.ok(window.y > .15, '顶部气泡在裁切窗口之外');
  // 内部气泡仍映射到 UV 中心
  const inner = report.mappedBubbles.find((b) => b.id === markers[5].id)!;
  assert.ok(Math.abs(inner.u - .5) < 1e-9 && Math.abs(inner.v - .5) < 1e-9);
}

// 7. 方向基准：成对、接近竖直轴时无警告；角度偏差大时给出非阻断矛盾
{
  const vertical = [...rectMarkers(.2, .2, .6, .6), marker('direction', .5, .7), marker('direction', .5, .3)];
  const okReport = analyzeMapping(vertical, 'stretch', true);
  assert.equal(okReport.status, 'ready');
  assert.equal(okReport.conflicts.filter((conflict) => !conflict.blocking).length, 0);
  assert.ok(okReport.directionDeviation !== null && okReport.directionDeviation <= 20);

  const diagonal = [...rectMarkers(.2, .2, .6, .6), marker('direction', .3, .3), marker('direction', .7, .7)];
  const badReport = analyzeMapping(diagonal, 'stretch', true);
  assert.equal(badReport.status, 'ready', '方向矛盾不阻断写入');
  assert.equal(badReport.conflicts.find((conflict) => !conflict.blocking)?.blocking, false);
  assert.match(badReport.conflicts.find((conflict) => !conflict.blocking)!.reason, /互相矛盾/);
}

// 8. 落单的方向点 → 阻断矛盾
{
  const markers = [...rectMarkers(.2, .2, .6, .6), marker('direction', .5, .5)];
  const report = analyzeMapping(markers, 'stretch', true);
  assert.equal(report.status, 'blocked');
  assert.match(report.conflicts.at(-1)!.reason, /缺少配对终点/);
}

// 9. 方向点过近 → 阻断矛盾
{
  const markers = [...rectMarkers(.2, .2, .6, .6), marker('direction', .5, .5), marker('direction', .501, .501)];
  const report = analyzeMapping(markers, 'stretch', true);
  assert.equal(report.status, 'blocked');
  assert.match(report.conflicts.at(-1)!.reason, /距离过近/);
}

// 10. 旋转后的边界矩形：PCA 拟合恢复主轴，角点残差接近 0
{
  const center = { x: .5, y: .5 };
  const angle = 35 * Math.PI / 180;
  const local = [[-.2, -.3], [.2, -.3], [.2, .3], [-.2, .3]];
  const rotated = local.map(([x, y]) => marker('boundary',
    center.x + x * Math.cos(angle) - y * Math.sin(angle),
    center.y + x * Math.sin(angle) + y * Math.cos(angle)));
  const boundary = fitBoundary(rotated)!;
  assert.ok(boundary.residualRms! < 1e-9);
  const halves = [boundary.halfWidth, boundary.halfHeight].sort((a, b) => a - b);
  assert.ok(Math.abs(halves[0] - .2) < 1e-9);
  assert.ok(Math.abs(halves[1] - .3) < 1e-9);
}

// 11. 映射器：拉伸把源矩形映射到 0..1；裁切保持等比并居中
{
  const boundary = fitBoundary(rectMarkers(.2, .1, .6, .8))!;
  const stretch = buildMapper(boundary, 'stretch');
  const origin = stretch({ x: .2, y: .1 });
  assert.ok(Math.abs(origin.u) < 1e-9 && Math.abs(origin.v) < 1e-9);
  const farCorner = stretch({ x: .8, y: .9 });
  assert.ok(Math.abs(farCorner.u - 1) < 1e-9 && Math.abs(farCorner.v - 1) < 1e-9);
  const crop = buildMapper(boundary, 'crop');
  const cropCenter = crop({ x: .5, y: .5 });
  assert.ok(Math.abs(cropCenter.u - .5) < 1e-9 && Math.abs(cropCenter.v - .5) < 1e-9);
  const offset = crop({ x: .6, y: .6 });
  assert.ok(Math.abs(offset.u - offset.v) < 1e-9, '等比裁切在两个轴上的尺度一致');
}

console.log('mappingMath: 11 个场景全部通过');

import assert from 'node:assert/strict';
import { initialDocument } from '../src/shared/initialDocument.ts';
import type { AtelierDocument, CalibrationMarker } from '../src/shared/types.ts';
import {
  addMarker, clearMarkers, clearRegistration, loadPhoto, removeMarker,
  setFit, setTarget, writeRegistration,
} from '../src/features/calibration/model/calibrationRules.ts';
import { analyzeMapping } from '../src/features/calibration/lib/mappingMath.ts';
import { localToWindow, windowPatternTransform } from '../src/features/calibration/lib/textureRender.ts';

let seq = 0;
function marker(type: CalibrationMarker['type'], x: number, y: number, pairId?: string): CalibrationMarker {
  return { id: `m${seq++}`, type, x, y, pairId };
}
const photo = (document: AtelierDocument) => loadPhoto(document, 'data:image/jpeg;base64,TEST', 600, 600);
const boundary = (): CalibrationMarker[] => [
  marker('boundary', .2, .2), marker('boundary', .8, .2),
  marker('boundary', .8, .8), marker('boundary', .2, .8),
];
const stockOf = (document: AtelierDocument, id: string) => document.glass.find((stock) => stock.id === id)!;

// 1. 阻断状态下写入材料：原纹理与当前作品保持不变
{
  let document = photo(initialDocument);
  document = setTarget(document, 'g1');
  document = addMarker(document, 'boundary', .3, .3); // 仅 1 个边界点，无法映射
  const before = JSON.stringify(document.glass);
  const next = writeRegistration(document);
  assert.equal(next, document, 'writeRegistration 在阻断时原样返回文档引用');
  assert.equal(JSON.stringify(next.glass), before);
  assert.equal(stockOf(next, 'g1').registration, undefined);
}

// 2. 完整流程：标定 → 选片 → 拉伸写入，登记内容与误差快照落进材料
{
  let document = photo(initialDocument);
  for (const point of boundary()) document = addMarker(document, point.type, point.x, point.y);
  document = addMarker(document, 'bubble', .4, .4);
  document = addMarker(document, 'direction', .5, .7);
  document = addMarker(document, 'direction', .5, .3);
  document = setTarget(document, 'g1');
  const report = analyzeMapping(document.calibration.markers, document.calibration.fit, true);
  assert.equal(report.status, 'ready');
  assert.equal(report.cropped.length, 0);

  document = writeRegistration(document);
  const registration = stockOf(document, 'g1').registration!;
  assert.ok(registration);
  assert.equal(registration.stockId, 'g1');
  assert.equal(registration.fit, 'stretch');
  assert.equal(registration.bubbles.length, 1);
  const bubble = registration.bubbles[0];
  assert.ok(Math.abs(bubble.u - 1 / 3) < 1e-9 && Math.abs(bubble.v - 1 / 3) < 1e-9);
  assert.ok(Math.abs(registration.sourceRect.width - .6) < 1e-9);
  assert.equal(registration.errorSnapshot.bubbleDistortion, 0, '正方形边界无各向异性');
  assert.equal(document.calibration.targetStockId, null, '写入后草稿解除目标选择');
  // 其余玻璃片不受影响
  assert.equal(stockOf(document, 'g2').registration, undefined);
}

// 3. 等比裁切：被切掉的标记被记录在登记中，保留的气泡仍可映射
{
  let document = photo(initialDocument);
  for (const point of [
    marker('boundary', .3, .1), marker('boundary', .7, .1),
    marker('boundary', .7, .9), marker('boundary', .3, .9),
  ]) document = addMarker(document, point.type, point.x, point.y);
  document = addMarker(document, 'bubble', .5, .15); // 顶部，纵向矩形裁切时落在窗口外
  document = addMarker(document, 'bubble', .5, .5);
  document = setFit(document, 'crop');
  document = setTarget(document, 'g2');
  document = writeRegistration(document);
  const registration = stockOf(document, 'g2').registration!;
  assert.equal(registration.fit, 'crop');
  assert.equal(registration.croppedMarkerIds.length, 1);
  assert.equal(registration.bubbles.length, 1, '被裁气泡不写入材料，保留气泡仍在');
  assert.ok(Math.abs(registration.bubbles[0].v - .5) < 1e-9);
  assert.ok(Math.abs(registration.sourceRect.width - registration.sourceRect.height) < 1e-9, '裁切源窗口为正方形');
}

// 4. 标记维护：删除方向点会同时删除配对点；清空只影响指定类型
{
  let document = photo(initialDocument);
  document = addMarker(document, 'boundary', .2, .2);
  document = addMarker(document, 'direction', .4, .4);
  document = addMarker(document, 'direction', .6, .6);
  const pairHead = document.calibration.markers.find((marker) => marker.pairId)!;
  document = removeMarker(document, pairHead.id);
  assert.equal(document.calibration.markers.filter((marker) => marker.type === 'direction').length, 0);
  document = clearMarkers(document, 'boundary');
  assert.equal(document.calibration.markers.length, 0);
  document = clearRegistration(
    writeRegistration(setTarget(
      (() => { let draft = document; for (const point of boundary()) draft = addMarker(draft, point.type, point.x, point.y); return draft; })(),
      'g3',
    )),
    'g3',
  );
  assert.equal(stockOf(document, 'g3').registration, undefined);
}

// 5. 旋转一致性：气泡在碎片局部坐标内随碎片旋转，同纹理的不同碎片各自独立
{
  let document = photo(initialDocument);
  for (const point of boundary()) document = addMarker(document, point.type, point.x, point.y);
  document = addMarker(document, 'bubble', .3, .3);
  document = setTarget(document, 'g1');
  document = writeRegistration(document);

  const shard = document.shards.find((piece) => piece.id === 's1')!; // s1 使用 g1
  const other = document.shards.find((piece) => piece.id === 's6' && piece.id !== 's1')!; // s6 同样使用 g1
  assert.equal(shard.stockId, 'g1');
  assert.equal(other.stockId, 'g1');

  const before = localToWindow({ ...shard, rotation: 0 }, 30, 30);
  const rotated = localToWindow({ ...shard, rotation: 90 }, 30, 30);
  // 旋转 90° 后气泡世界位置改变（纹理跟随碎片转动），但局部 UV 仍是 (0.3, 0.3)
  assert.ok(Math.hypot(rotated.x - before.x, rotated.y - before.y) > 1e-6);

  // 两块碎片的 pattern 用各自 id 命名，transform 只含自身位置与角度，互不串图
  const registration = stockOf(document, 'g1').registration!;
  const transformA = windowPatternTransform(shard, registration);
  const transformB = windowPatternTransform(other, registration);
  assert.ok(transformA !== transformB);
  assert.match(transformA, /rotate\(0\)/);
  assert.match(transformB, /rotate\(180\)/);
}

console.log('calibrationRules/textureRender: 5 个集成场景全部通过');

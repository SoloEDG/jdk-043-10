import type { GlassStock, Shard, TextureRegistration } from '@/shared/types';

/** 图案以碎片 id 命名：旋转的是碎片自身，纹理绑定在碎片局部坐标，不会跳到邻片。 */
export function texturePatternId(shardId: string) {
  return `tex-${shardId}`;
}

export function findRegistration(document: { glass: GlassStock[] }, stockId: string): TextureRegistration | undefined {
  return document.glass.find((stock) => stock.id === stockId)?.registration;
}

export function findStockForShard(document: { glass: GlassStock[] }, shard: Shard) {
  return document.glass.find((stock) => stock.id === shard.stockId);
}

/** 数字窗格 UV(0..1) 转碎片 SVG 局部坐标（viewBox 0 0 100 100）。 */
export function uvToSvg(u: number, v: number) {
  return { x: u * 100, y: v * 100 };
}

/** 投影场景中窗格局部坐标(0..100) → 窗格 SVG 世界坐标（与 projectionGeometry 的映射一致）。 */
export function localToWindow(shard: Shard, lx: number, ly: number) {
  const local = { x: lx / 100 - 0.5, y: ly / 100 - 0.5 };
  const angle = shard.rotation * Math.PI / 180;
  const world = {
    x: local.x * Math.cos(angle) - local.y * Math.sin(angle),
    y: local.x * Math.sin(angle) + local.y * Math.cos(angle),
  };
  return { x: 125 + (shard.x + 0.5 + world.x) * 22, y: 28 + (shard.y + 0.5 + world.y) * 26 };
}

/** 投影场景的 patternTransform：把照片源矩形映射到窗格上该碎片的正方形区域，并随碎片旋转。 */
export function windowPatternTransform(shard: Shard, registration: TextureRegistration) {
  const rect = registration.sourceRect;
  const scaleX = 22 / rect.width;
  const scaleY = 26 / rect.height;
  const cx = shard.x + 0.5;
  const cy = shard.y + 0.5;
  const angle = shard.rotation;
  return `translate(${125 + cx * 22} ${28 + cy * 26}) rotate(${angle}) translate(${-11} ${-13}) scale(${scaleX} ${scaleY}) translate(${-rect.x - rect.width / 2} ${-rect.y - rect.height / 2})`;
}

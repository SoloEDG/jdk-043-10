export type ModuleKey = 'glass' | 'calibration' | 'layout' | 'leads' | 'light' | 'showcase';
export type Texture = 'cathedral' | 'ripple' | 'granite';
export type GlassStock = { id: string; name: string; color: string; texture: Texture; transmission: number; remaining: number; size: 'small' | 'medium' | 'large'; registration?: TextureRegistration };
export type Shard = { id: string; stockId: string; x: number; y: number; rotation: number; shape: 'triangle' | 'diamond' | 'square'; };
export type LeadJoint = { id: string; a: string; b: string; style: 'H came' | 'foil'; };
export type LightState = { azimuth: number; elevation: number; intensity: number; room: 'chapel' | 'studio' | 'atrium' };
export type Observation = {
  id: string;
  name: string;
  createdAt: string;
  light: LightState;
  shardIds: string[];
  glass?: GlassStock[];
  shards?: Shard[];
  leads?: LeadJoint[];
};

/** 标定点种类：玻璃边界、气泡缺陷、方向基准（成对出现）。 */
export type CalibrationMarkerType = 'boundary' | 'bubble' | 'direction';
export type CalibrationMarker = { id: string; type: CalibrationMarkerType; x: number; y: number; pairId?: string };

/** 纹理保留策略：整张拉伸（各向异性可能扭曲气泡）或等比裁切（可能切掉标记）。 */
export type FitMode = 'stretch' | 'crop';

/** 写入材料的纹理登记：坐标全部为照片归一化坐标 0..1。 */
export type TextureRegistration = {
  stockId: string;
  photoDataUrl: string;
  photoWidth: number;
  photoHeight: number;
  fit: FitMode;
  /** 照片中对应数字窗格的源矩形（边界标记拟合结果）。 */
  sourceRect: { x: number; y: number; width: number; height: number };
  /** 方向基准在数字窗格 UV 中的角度（度，0 = 竖直向上）。 */
  directionAngle: number | null;
  /** 气泡在数字窗格 UV(0..1) 中的位置，随碎片一起旋转。 */
  bubbles: { id: string; u: number; v: number; pairId?: string }[];
  /** 裁切方案下落在裁切窗口外、未能写进材料的标记。 */
  croppedMarkerIds: string[];
  /** 写入时的映射误差快照（百分比与最大各向异性）。 */
  errorSnapshot: { boundaryRms: number; boundaryMax: number; bubbleDistortion: number };
  createdAt: string;
};

/** 标定点之间无法自洽时的矛盾说明，blocking 为真则禁止写入材料。 */
export type MappingConflict = { markerIds: string[]; reason: string; blocking: boolean };

export type CalibrationDraft = {
  photoDataUrl: string | null;
  photoWidth: number;
  photoHeight: number;
  markers: CalibrationMarker[];
  targetStockId: string | null;
  fit: FitMode;
};

export type AtelierDocument = { title: string; glass: GlassStock[]; shards: Shard[]; leads: LeadJoint[]; light: LightState; observations: Observation[]; activeModule: ModuleKey; selectedShard: string | null; calibration: CalibrationDraft };
export type AtelierAction =
  | { type: 'select-module'; module: ModuleKey }
  | { type: 'place-shard'; stockId: string }
  | { type: 'move-shard'; shardId: string; x: number; y: number }
  | { type: 'rotate-shard'; shardId: string }
  | { type: 'select-shard'; shardId: string | null }
  | { type: 'connect-nearest' }
  | { type: 'toggle-lead-style'; leadId: string }
  | { type: 'set-light'; patch: Partial<LightState> }
  | { type: 'save-observation'; name: string }
  | { type: 'restore-observation'; observationId: string }
  | { type: 'rename-work'; title: string }
  | { type: 'calibration-load-photo'; dataUrl: string; width: number; height: number }
  | { type: 'calibration-add-marker'; markerType: CalibrationMarkerType; x: number; y: number }
  | { type: 'calibration-remove-marker'; markerId: string }
  | { type: 'calibration-clear-markers'; markerType?: CalibrationMarkerType }
  | { type: 'calibration-set-target'; stockId: string | null }
  | { type: 'calibration-set-fit'; fit: FitMode }
  | { type: 'calibration-write-registration' }
  | { type: 'calibration-clear-registration'; stockId: string };

import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, CircleDot, Crop, Eraser, ImagePlus, Maximize2, RotateCcw, ScanLine, TriangleRight, X } from 'lucide-react';
import type { AtelierAction, AtelierDocument, CalibrationMarkerType, FitMode } from '@/shared/types';
import { analyzeMapping, cropWindow, markerLabel } from '../lib/mappingMath';
import { loadPhotoFile } from '../lib/photoProcess';

const markerTools: { type: CalibrationMarkerType; label: string; hint: string; color: string }[] = [
  { type: 'boundary', label: '边界', hint: '沿玻璃轮廓至少标 2 点，建议 4 点以上', color: '#345e4f' },
  { type: 'bubble', label: '气泡', hint: '点在每处气泡、流纹缺陷的中心', color: '#b94b4c' },
  { type: 'direction', label: '方向基准', hint: '成对点击：先起点后终点，记录玻璃朝向', color: '#d59e50' },
];

const fitOptions: { mode: FitMode; label: string; icon: typeof Maximize2; desc: string }[] = [
  { mode: 'stretch', label: '整张拉伸', icon: Maximize2, desc: '铺满碎片，不裁切任何标记；纵横比不同会扭曲气泡' },
  { mode: 'crop', label: '等比裁切', icon: Crop, desc: '保持气泡形状不变；超出裁切窗口的标记会被切掉' },
];

function pct(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

export function CalibrationPanel({ document, send }: { document: AtelierDocument; send: (action: AtelierAction) => void }) {
  const calibration = document.calibration;
  const [tool, setTool] = useState<CalibrationMarkerType>('boundary');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const report = useMemo(
    () => analyzeMapping(calibration.markers, calibration.fit, Boolean(calibration.photoDataUrl)),
    [calibration.markers, calibration.fit, calibration.photoDataUrl],
  );
  const target = calibration.targetStockId ? document.glass.find((stock) => stock.id === calibration.targetStockId) ?? null : null;
  const markerIndex = (markerId: string) => calibration.markers.filter((marker) => marker.type === calibration.markers.find((item) => item.id === markerId)?.type).findIndex((marker) => marker.id === markerId);

  const onPickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const photo = await loadPhotoFile(file);
      setPhotoError(null);
      send({ type: 'calibration-load-photo', ...photo });
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : '照片读取失败');
    }
  };

  const placeMarker = (event: React.MouseEvent<SVGSVGElement>) => {
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    send({ type: 'calibration-add-marker', markerType: tool, x, y });
  };

  const cropRect = report.boundary && calibration.fit === 'crop' ? cropWindow(report.boundary.rect) : null;
  const canWrite = report.status === 'ready' && Boolean(target);
  const counts = {
    boundary: calibration.markers.filter((marker) => marker.type === 'boundary').length,
    bubble: calibration.markers.filter((marker) => marker.type === 'bubble').length,
    direction: calibration.markers.filter((marker) => marker.type === 'direction').length,
  };

  return <section className="panel-body calibration-panel">
    <div className="panel-heading"><div><span className="eyebrow">TEXTURE CALIBRATION BENCH</span><h2>纹理标定台</h2></div><span className="count-badge">{document.glass.filter((stock) => stock.registration).length}/{document.glass.length} 片已登记</span></div>
    <p className="panel-intro">在实物照片上标出玻璃边界、气泡与方向基准，再把同一处纹路准确登记到指定玻璃片；旋转碎片时纹理跟随碎片，不会跳到邻片。</p>

    <div className="calibration-grid">
      <div className="calibration-stage-card">
        <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={(event) => { onPickFile(event.target.files?.[0]); event.target.value = ''; }} />
        {!calibration.photoDataUrl ? <div className="photo-empty">
          <ImagePlus size={30} />
          <strong>上传实物照片</strong>
          <p>建议正对玻璃拍摄，照片仅保存在本机浏览器中。</p>
          <button className="primary-button" onClick={() => fileInputRef.current?.click()}><ImagePlus size={15} /> 选择照片</button>
          {photoError && <span className="inline-error"><AlertTriangle size={13} /> {photoError}</span>}
        </div> : <div className="photo-stage">
          <div className="photo-stage-bar">
            <span>{calibration.photoWidth} × {calibration.photoHeight} px</span>
            <div className="photo-stage-actions">
              <button onClick={() => fileInputRef.current?.click()}><RotateCcw size={13} /> 换照片</button>
              <button onClick={() => send({ type: 'calibration-clear-markers' })}><Eraser size={13} /> 清空标记</button>
            </div>
          </div>
          <svg viewBox="0 0 1 1" className="photo-canvas" role="img" aria-label="标定照片画布，点击可添加标记" onClick={placeMarker} preserveAspectRatio="xMidYMid meet">
            <image href={calibration.photoDataUrl} x="0" y="0" width="1" height="1" />
            {report.boundary && <rect x={report.boundary.rect.x} y={report.boundary.rect.y} width={report.boundary.rect.width} height={report.boundary.rect.height} className="boundary-frame" />}
            {cropRect && <rect x={cropRect.x} y={cropRect.y} width={cropRect.width} height={cropRect.height} className="crop-frame" />}
            {calibration.markers.map((marker) => {
              const isDirectionHead = marker.type === 'direction' && Boolean(marker.pairId);
              const partner = marker.pairId ? calibration.markers.find((item) => item.id === marker.pairId) : null;
              return <g key={marker.id} className={`marker marker-${marker.type}`}>
                {partner && <line x1={partner.x} y1={partner.y} x2={marker.x} y2={marker.y} className="direction-link" />}
                <circle cx={marker.x} cy={marker.y} r={isDirectionHead ? 0.016 : 0.012} className="marker-dot" />
                <text x={marker.x + 0.014} y={marker.y - 0.012} className="marker-text">{markerLabel(marker, markerIndex(marker.id))}</text>
                <circle cx={marker.x} cy={marker.y} r={0.022} className="marker-hit" onClick={(event) => { event.stopPropagation(); send({ type: 'calibration-remove-marker', markerId: marker.id }); }}>
                  <title>点击删除 {markerLabel(marker, markerIndex(marker.id))}</title>
                </circle>
              </g>;
            })}
          </svg>
          <div className="marker-toolbar">
            {markerTools.map(({ type, label, hint, color }) => <button key={type} className={`marker-tool ${tool === type ? 'active' : ''}`} onClick={() => setTool(type)} style={{ '--marker-color': color } as React.CSSProperties}>
              <span className="marker-tool-dot" />
              <span className="marker-tool-copy"><strong>{label}</strong><small>{hint}</small></span>
              <em>{counts[type]}</em>
            </button>)}
          </div>
        </div>}
      </div>

      <div className="calibration-side">
        <div className="cal-card">
          <div className="cal-card-title"><ScanLine size={14} /><strong>登记到哪块玻璃</strong></div>
          <div className="target-list">{document.glass.map((stock) => <button key={stock.id} className={`target-row ${calibration.targetStockId === stock.id ? 'active' : ''}`} onClick={() => send({ type: 'calibration-set-target', stockId: calibration.targetStockId === stock.id ? null : stock.id })}>
            <span className={`glass-swatch texture-${stock.texture}`} style={{ '--glass-color': stock.color } as React.CSSProperties} />
            <span className="target-copy"><strong>{stock.name}</strong><small>{stock.registration ? `已登记 · ${stock.registration.fit === 'crop' ? '等比裁切' : '整张拉伸'}` : '尚未登记实物纹理'}</small></span>
            {stock.registration && <Check size={14} className="target-check" />}
          </button>)}</div>
        </div>

        {calibration.photoDataUrl && <>
          <div className="cal-card">
            <div className="cal-card-title"><Maximize2 size={14} /><strong>如何保留特征</strong></div>
            <div className="fit-options">{fitOptions.map(({ mode, label, icon: Icon, desc }) => <button key={mode} className={`fit-card ${calibration.fit === mode ? 'active' : ''}`} onClick={() => send({ type: 'calibration-set-fit', fit: mode })}>
              <span className="fit-head"><Icon size={15} /><strong>{label}</strong>{calibration.fit === mode && <Check size={13} />}</span>
              <small>{desc}</small>
            </button>)}</div>
          </div>

          <div className={`cal-card report-card ${report.status === 'blocked' ? 'blocked' : ''}`}>
            <div className="cal-card-title"><AlertTriangle size={14} /><strong>映射预检</strong><span className={`report-status status-${report.status}`}>{report.status === 'ready' ? '可写入' : report.status === 'blocked' ? '无法匹配' : '待标定'}</span></div>
            <div className="metric-grid">
              <div><small>边界拟合误差</small><strong>{pct(report.boundaryRmsPct)}</strong><em>均方根 · 最大 {pct(report.boundaryMaxPct)}</em></div>
              <div><small>气泡形状扭曲</small><strong className={report.bubbleDistortionPct > 8 ? 'warn' : ''}>{pct(report.bubbleDistortionPct)}</strong><em>各向异性 {calibration.fit === 'crop' ? '等比保留' : '拉伸所致'}</em></div>
              <div><small>方向基准偏差</small><strong>{report.directionDeviation === null ? '—' : `${report.directionDeviation.toFixed(0)}°`}</strong><em>{report.directionAngle === null ? '尚未成对标注' : `基准角 ${report.directionAngle.toFixed(0)}°`}</em></div>
              <div><small>被裁掉的标记</small><strong className={report.cropped.length ? 'warn' : ''}>{report.cropped.length}<small> 个</small></strong><em>{calibration.fit === 'stretch' ? '拉伸方案不裁切' : '等比裁切窗口外'}</em></div>
            </div>

            {report.conflicts.length > 0 && <ul className="conflict-list">{report.conflicts.map((conflict, index) => <li key={index} className={conflict.blocking ? 'blocking' : 'warning'}>
              <AlertTriangle size={13} />
              <div><strong>{conflict.blocking ? '矛盾点（阻断写入）' : '警告'}</strong>
                <p>{conflict.markerIds.map((id) => {
                  const marker = calibration.markers.find((item) => item.id === id);
                  return marker ? markerLabel(marker, markerIndex(id)) : id;
                }).join('、')}：{conflict.reason}</p>
              </div>
            </li>)}</ul>}

            {report.cropped.length > 0 && <ul className="cropped-list">{report.cropped.map((item) => {
              const marker = calibration.markers.find((m) => m.id === item.markerId);
              return <li key={item.markerId}><X size={12} /><span><strong>{marker ? markerLabel(marker, markerIndex(marker.id)) : item.markerId}</strong>{item.reason}</span></li>;
            })}</ul>}

            {report.status === 'blocked' && <p className="blocked-note">照片无法匹配：现有纹理与当前作品保持不变，请先处理上方矛盾点。</p>}
          </div>

          <button className="primary-button write-button" disabled={!canWrite} onClick={() => send({ type: 'calibration-write-registration' })}>
            {target ? <>写入材料 · {target.name}</> : '先选择目标玻璃片'} <ArrowRight size={15} />
          </button>
          {report.status === 'ready' && target && <p className="write-hint">写入后，使用「{target.name}」的每块碎片都会贴上这张纹理；旋转碎片时气泡在碎片局部坐标内同步转动。</p>}
        </>}

        <div className="cal-card registered-card">
          <div className="cal-card-title"><CircleDot size={14} /><strong>已登记纹理</strong></div>
          {document.glass.some((stock) => stock.registration) ? <div className="registered-list">{document.glass.filter((stock) => stock.registration).map((stock) => {
            const registration = stock.registration!;
            return <div className="registered-row" key={stock.id}>
              <span className="registered-thumb" style={{
                backgroundImage: `url(${registration.photoDataUrl})`,
                backgroundSize: `${100 / registration.sourceRect.width}% ${100 / registration.sourceRect.height}%`,
                backgroundPosition: `${(-registration.sourceRect.x / registration.sourceRect.width) * 100}% ${(-registration.sourceRect.y / registration.sourceRect.height) * 100}%`,
              }} />
              <span className="target-copy"><strong>{stock.name}</strong><small>{registration.bubbles.length} 处气泡 · 误差 {registration.errorSnapshot.boundaryRms.toFixed(1)}% · {registration.croppedMarkerIds.length} 个标记被裁切</small></span>
              <button className="icon-button" aria-label={`清除${stock.name}的纹理登记`} onClick={() => send({ type: 'calibration-clear-registration', stockId: stock.id })}><X size={13} /></button>
            </div>;
          })}</div> : <p className="empty-registered"><TriangleRight size={13} /> 还没有玻璃片登记实物纹理。</p>}
        </div>
      </div>
    </div>
  </section>;
}

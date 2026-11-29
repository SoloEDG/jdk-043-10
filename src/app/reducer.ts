import type { AtelierAction, AtelierDocument } from '@/shared/types';
import { addShard, moveShard, rotateShard } from '@/features/layout';
import { connectAdjacent, toggleLeadStyle } from '@/features/leads';
import { restoreObservation, saveObservation } from '@/features/showcase';
import {
  addMarker, clearMarkers, clearRegistration, loadPhoto, removeMarker,
  setFit, setTarget, writeRegistration,
} from '@/features/calibration';

export function atelierReducer(document: AtelierDocument, action: AtelierAction): AtelierDocument {
  switch (action.type) {
    case 'select-module': return { ...document, activeModule: action.module };
    case 'place-shard': return addShard(document, action.stockId);
    case 'move-shard': return moveShard(document, action.shardId, action.x, action.y);
    case 'rotate-shard': return rotateShard(document, action.shardId);
    case 'select-shard': return { ...document, selectedShard: action.shardId };
    case 'connect-nearest': return connectAdjacent(document);
    case 'toggle-lead-style': return toggleLead(document, action.leadId);
    case 'set-light': return { ...document, light: { ...document.light, ...action.patch } };
    case 'save-observation': return saveObservation(document, action.name);
    case 'restore-observation': return restoreObservation(document, action.observationId);
    case 'rename-work': return { ...document, title: action.title };
    case 'calibration-load-photo': return loadPhoto(document, action.dataUrl, action.width, action.height);
    case 'calibration-add-marker': return addMarker(document, action.markerType, action.x, action.y);
    case 'calibration-remove-marker': return removeMarker(document, action.markerId);
    case 'calibration-clear-markers': return clearMarkers(document, action.markerType);
    case 'calibration-set-target': return setTarget(document, action.stockId);
    case 'calibration-set-fit': return setFit(document, action.fit);
    case 'calibration-write-registration': return writeRegistration(document);
    case 'calibration-clear-registration': return clearRegistration(document, action.stockId);
    default: return document;
  }
}

export function toggleLead(document: AtelierDocument, id: string) { return toggleLeadStyle(document, id); }

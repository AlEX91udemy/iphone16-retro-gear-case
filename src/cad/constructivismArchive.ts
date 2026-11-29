import type * as THREE from 'three';

export type ArchiveCollectionKind = 'constructivism' | 'lighthouse';
export type ConstructivismBuildingId = string;

export interface ArchiveModuleMeta {
  id: string;
  codeName: string;
  titleRu: string;
  fileName: string;
  explodeOffsetMm: [number, number, number];
  materialType: 'shell' | 'accent' | 'transparent_led';
  printOrientationRu: string;
  engineeringNotesRu: string;
  recommendedLayerHeightMm: number;
  supportsRequired: boolean;
}

export interface ArchiveJointSpec {
  id: string;
  code: string;
  titleRu: string;
  partLowerId: string;
  partUpperId: string;
  partsConnectedRu: string;
  jointKind: 'pin_socket' | 'lip_groove' | 'dovetail_tenon' | 'glazing_slot' | 'ring_flange';
  jointTypeRu: string;
  nominalSizeMm: string;
  fixationMethodRu: string;
  recommendedExploded: number;
  recommendedCrossSection: boolean;
  stepsRu: string[];
}

export interface ArchiveModuleStats {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  estimatedGrams: number;
  estimatedHours: number;
  triangleCount: number;
}

export interface ConstructivismBuildingSpec {
  id: ConstructivismBuildingId;
  collection?: ArchiveCollectionKind;
  titleRu: string;
  shortTitleRu: string;
  architectRu: string;
  year: string;
  city: string;
  categoryRu: string;
  structuralFormulaRu: string;
  realDimensionsRu: string;
  baseUnitMm: number;
  ledAnchorLocal: [number, number, number];
  modules: ArchiveModuleMeta[];
  joints: ArchiveJointSpec[];
}

export interface GeneratedArchiveModel {
  spec: ConstructivismBuildingSpec;
  rootGroup: THREE.Group;
  moduleGroups: Record<string, THREE.Group>;
  moduleOffsets: Record<string, [number, number, number]>;
  moduleStats: Record<string, ArchiveModuleStats>;
  hardwareMetrics: {
    socketHoleDiaMm: number;
    collarOuterDiaMm: number;
    collarHeightMm: number;
    cableChannelMm: number;
    mastHeightMm: number;
    rearPortZMm: number;
    cutoutApplied: boolean;
  };
  modelHeightMm: number;
  scaleFactor: number;
}

export type SocketStandard = 'E14' | 'E27' | 'GU10' | 'G9';

export type FilamentFinish =
  | 'architectural_color'
  | 'white_pla'
  | 'ivory_petg'
  | 'concrete_matte'
  | 'translucent_lithophane';

export interface LampParameters {
  clearanceToleranceMm: number;
  printSpeedMmPerSec: number;
  wallThicknessMm?: number;
  layerHeightMm?: number;
  socketType?: SocketStandard;
  totalHeightMm?: number;
}

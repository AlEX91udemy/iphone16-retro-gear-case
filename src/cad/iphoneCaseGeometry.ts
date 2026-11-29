import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LampParameters } from './lampSpecs';
import type {
  ConstructivismBuildingSpec,
  GeneratedArchiveModel,
  ArchiveModuleStats,
} from './constructivismArchive';
import { analyzeObject3DForPrint } from './printDiagnostics';
import { FILAMENT_PLASTIC_CATALOG, FilamentPlasticId } from './filamentPalette';

// Exact 1:1 Apple iPhone 16 (Accessory Design Guidelines 2024-09-19, iphone-16.pdf)
// Coordinate system (SCAD local before Three.js Y-180 orientation):
// Z = 0 -> flat outer back face; Z+ -> toward screen front lip
// +X -> Power / Camera Control side (back-left when viewed from back)
// -X -> Action / Vol+ / Vol- side (back-right when viewed from back)
const PHONE_W = 71.6; // Apple nominal 71.63 mm
const PHONE_H = 147.6; // Apple nominal 147.64 mm
const PHONE_T = 7.8; // Apple nominal 7.81 mm
const CORNER_R = 12.5; // Matches Apple DETAIL A compound G3 corner profile

const WALL = 2.2;
const BACK_THICK = 5.6; // 1.35mm back skin + 3.10mm 2-stage gear pocket + 1.15mm inner plate (>=0.72mm lens clearance)
const CASE_W = PHONE_W + WALL * 2; // 76.0 mm
const CASE_H = PHONE_H + WALL * 2; // 152.0 mm
const CASE_T = PHONE_T + BACK_THICK + 1.2; // 14.6 mm

// --- Apple ADG Exact Rear Camera Plateau, Lenses, Flash & Rear Mic (DETAIL D) ---
// Measured inward from top edge (+73.80) and camera-side edge (+35.80)
const PILL_CENTER_X = PHONE_W / 2 - 13.62; // +22.18 mm
const CAM1_Y = PHONE_H / 2 - 13.62; // +60.18 mm
const CAM2_Y = PHONE_H / 2 - 31.34; // +42.46 mm (vertical pitch 17.72 mm)
const PILL_CENTER_Y = (CAM1_Y + CAM2_Y) / 2; // +51.32 mm
const PILL_CUTOUT_W = 20.4; // Apple plateau 19.66 mm + 0.37 mm/side clearance
const PILL_CUTOUT_H = 37.8; // Apple plateau 37.03 mm + 0.38 mm/side clearance

const FLASH_X = PHONE_W / 2 - 30.01; // +5.79 mm
const FLASH_Y = PHONE_H / 2 - 22.48; // +51.32 mm
const FLASH_CUTOUT_D = 7.2; // Clears Apple ADG Ø6.28 mm keepout + 157° cone margin

// Rounded squircle window & bezel center encompassing both camera plateau and flash
const CAM_X = 15.9;
const CAM_Y = PILL_CENTER_Y; // +51.32 mm

// 2-Stage Compound Kinematic Train (Module 0.8mm, Ratio = Z_WHEEL / Z_PIN = 26 / 10 = 2.60:1)
// Stage 1 (z = 1.50..2.75): Slider (Y) -> Z_DOWN(14) -> Compound Pinion Z_PIN(10)
// Stage 2 (z = 2.95..4.25): Compound Wheel Z_WHEEL(26) -> Z_UP(12) -> Shutter 18T Rack (X)
const GEAR_MOD = 0.8;
const CLEARANCE = 0.15;
const STAGE1_Z0 = 1.5;
const STAGE1_THICK = 1.25; // z = 1.50..2.75
const STAGE2_Z0 = 2.95;
const STAGE2_THICK = 1.3; // z = 2.95..4.25

const Z_DOWN = 14; // Input pinion meshing slider rack
const Z_PIN = 10; // Stage 1 coaxial compound pinion
const Z_WHEEL = 26; // Stage 2 coaxial compound wheel
const Z_UP = 12; // Output idler meshing captive shutter rack

const R_DOWN = (GEAR_MOD * Z_DOWN) / 2; // 5.6 mm
const R_PIN = (GEAR_MOD * Z_PIN) / 2; // 4.0 mm
const R_WHEEL = (GEAR_MOD * Z_WHEEL) / 2; // 10.4 mm
const R_UP = (GEAR_MOD * Z_UP) / 2; // 4.8 mm

const DIST_DOWN_PIN = R_DOWN + R_PIN + CLEARANCE; // 9.75 mm
const DIST_WHEEL_UP = R_WHEEL + R_UP + CLEARANCE; // 15.35 mm
const SLIDER_STROKE_MM = 15.0;
const COMPOUND_RATIO = Z_WHEEL / Z_PIN; // 2.60:1

export const IPHONE_CASE_KINEMATICS = {
  sliderStrokeMm: SLIDER_STROKE_MM, // 15.0 mm thumb slider travel inside [-12.2..+8.0] bay
  shutterStrokeMm: Number((SLIDER_STROKE_MM * COMPOUND_RATIO).toFixed(2)), // 39.0 mm (2.60x real compound ratio)
  rSmallMm: R_UP,
  rLargeMm: R_WHEEL,
  rDownMm: R_DOWN,
  rPinMm: R_PIN,
  gearRatioSmallToLarge: Z_UP / Z_WHEEL,
  gearRatioLargeToDown: Z_PIN / Z_DOWN,
  compoundRatio: COMPOUND_RATIO,
} as const;

const DEG = Math.PI / 180;
const POS_GEAR_LARGE: readonly [number, number] = [12.5, 13.8];
const POS_GEAR_DOWN: readonly [number, number] = [
  POS_GEAR_LARGE[0] + DIST_DOWN_PIN * Math.cos(30 * DEG),
  POS_GEAR_LARGE[1] - DIST_DOWN_PIN * Math.sin(30 * DEG),
]; // [20.944, 8.925]
const POS_GEAR_UP: readonly [number, number] = [
  POS_GEAR_LARGE[0] + DIST_WHEEL_UP * Math.cos(45 * DEG),
  POS_GEAR_LARGE[1] + DIST_WHEEL_UP * Math.sin(45 * DEG),
]; // [23.354, 24.654]

// Parametric rack pitch-line coordinates locked directly to gear pitch circles + backlash
const SHUTTER_RACK_PITCH_Y = POS_GEAR_UP[1] + R_UP + CLEARANCE; // 29.604 mm
const SHUTTER_RACK_ROOT_Y = SHUTTER_RACK_PITCH_Y + GEAR_MOD * 1.02; // 30.420 mm
const SLIDER_RACK_PITCH_X = POS_GEAR_DOWN[0] + R_DOWN + CLEARANCE; // 26.694 mm
const SLIDER_RACK_ROOT_X = SLIDER_RACK_PITCH_X + GEAR_MOD * 1.02; // 27.510 mm

// 3x M2 countersunk screw locations (supported by Ø5.2 mm internal standoffs)
const SCREWS: ReadonlyArray<readonly [number, number]> = [
  [-28.0, 63.0],
  [-28.0, -64.0],
  [28.0, -64.0],
];

export const IPHONE_16_CASE_SPEC_ID = 'iphone-16-case';

export const IPHONE_16_CASE_SPEC: ConstructivismBuildingSpec = {
  id: IPHONE_16_CASE_SPEC_ID as unknown as ConstructivismBuildingSpec['id'],
  titleRu: 'Чехол iPhone 16 V3 — Apple ADG 1:1 + Соосный редуктор 2.6:1 (7 деталей)',
  shortTitleRu: 'Чехол iPhone 16',
  architectRu: 'Механика V3 · Apple ADG 1:1 (Z=14 → Z=10/26 → Z=12 · m=0.8)',
  year: 'iPhone 16',
  city: '76×152×14.6 мм',
  categoryRu: 'Механический чехол',
  structuralFormulaRu:
    'Корпус TPU 95A Desert Tan + Соосный редуктор 2.6:1 + Т-образный захват шторки + Бобышки M2 + Фланец камер',
  realDimensionsRu: 'iPhone 16 (71.6×147.6×7.8 мм, R12.5) · Чехол 76.0×152.0×14.6 мм · TPU 95A + PLA',
  baseUnitMm: 1,
  ledAnchorLocal: [0, 0, 0],
  modules: [
    {
      id: 'part_1_main_case',
      codeName: 'ДЕТ. 01',
      titleRu: 'Основной корпус с 45° фасками и стойками M2 (TPU 95A Desert Tan)',
      fileName: '01_iphone16_v3_main_case_tpu95a.stl',
      explodeOffsetMm: [0, 0, 0],
      materialType: 'shell',
      printOrientationRu: 'Печатать из TPU 95A (или PETG) спинкой вниз на PEI-стол без поддержек (зазор +0.72 мм до линз)',
      engineeringNotesRu:
        'Координаты вырезов 1:1 Apple ADG: Action (34.08), Vol+/− (48.23/62.43), Power (55.33), Camera Control (96.23), USB-C + Mic + Speaker; 3 стойки M2, Т-пазы шторки, направляющая ползунка и карман фланца камер.',
      recommendedLayerHeightMm: 0.2,
      supportsRequired: false,
    },
    {
      id: 'part_2_shutter',
      codeName: 'ДЕТ. 02',
      titleRu: 'S-образная шторка с Т-захватом и 18T рейкой (PLA Charcoal)',
      fileName: '02_iphone16_v3_camera_shutter_charcoal.stl',
      explodeOffsetMm: [0, 0, 26],
      materialType: 'accent',
      printOrientationRu: 'Ребристой поверхностью вверх (слой 0.16 мм, 4+ периметра)',
      engineeringNotesRu:
        'S-шторка с верхним и нижним Т-захватами, не выпадает при полном ходе 39.0 мм; 18-зубая рейка (m=0.8) с мощной перемычкой (2.2×2.0 мм) в зоне Stage 2.',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_3_inner_plate',
      codeName: 'ДЕТ. 03',
      titleRu: 'Прижимная Г-пластина с утолщёнными бобышками M2 (PLA Charcoal)',
      fileName: '03_iphone16_v3_inner_plate_charcoal.stl',
      explodeOffsetMm: [0, 0, -28],
      materialType: 'accent',
      printOrientationRu: 'Плашмя верхней (плоской к телефону) гранью вниз на PEI-стол',
      engineeringNotesRu:
        'Г-пластина 67×97.2×1.15 мм + планка [−33..−23], резьбовые приливы 1.65 мм под 3 винта M2 и прижимные упоры оси подставки.',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_4_camera_bezel',
      codeName: 'ДЕТ. 04',
      titleRu: 'Вставка блока камер с удерживающим фланцем (PLA Orange)',
      fileName: '04_iphone16_v3_camera_bezel_orange.stl',
      explodeOffsetMm: [0, 0, -44],
      materialType: 'accent',
      printOrientationRu: 'Плоским буртиком вниз на стол (слой 0.16 мм)',
      engineeringNotesRu:
        'Внешний контур 35.4×40.0 мм (R11.25) + внутренний удерживающий фланец 37.4×42.0 мм (R12.2), зажимаемый телефоном; вырез пилюли 20.4×37.8 и вспышки Ø7.2 мм.',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_5_slider_button',
      codeName: 'ДЕТ. 05',
      titleRu: 'Кнопка-ползунок с рифлением и 10T рейкой (PLA Orange)',
      fileName: '05_iphone16_v3_slider_button_orange.stl',
      explodeOffsetMm: [-28, 0, 12],
      materialType: 'accent',
      printOrientationRu: 'Плашмя на стол (100% заполнение для жёсткости рейки)',
      engineeringNotesRu:
        'Клавиша-ползунок с ходом 15.0 мм в пазу [−12.2..+8.0], опирается на внутреннюю направляющую стенку корпуса; 10-зубая рейка m=0.8 (Stage 1).',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_6_gears',
      codeName: 'ДЕТ. 06',
      titleRu: 'Соосный редуктор 2.6:1: Z=14 + (Z=10/Z=26) + Z=12 (PLA Orange)',
      fileName: '06_iphone16_v3_compound_gears_orange.stl',
      explodeOffsetMm: [0, 0, 18],
      materialType: 'accent',
      printOrientationRu: 'Плашмя на стол, слой 0.12 мм, скорость 60 мм/с для чистых зубьев',
      engineeringNotesRu:
        'Двухступенчатый редуктор m=0.8: входная Z=14 (Stage 1) → соосный блок Z=10/Z=26 → выходная Z=12 (Stage 2). Реальное передаточное число 2.60:1.',
      recommendedLayerHeightMm: 0.12,
      supportsRequired: false,
    },
    {
      id: 'part_7_kickstand',
      codeName: 'ДЕТ. 07',
      titleRu: 'Откидная подставка с заглублённой осью и выемкой под палец (PLA Desert Tan)',
      fileName: '07_iphone16_v3_kickstand_desert_tan.stl',
      explodeOffsetMm: [0, -18, 22],
      materialType: 'shell',
      printOrientationRu: 'Внешней гладкой поверхностью (Z=0) плашмя на PEI-стол без поддержек',
      engineeringNotesRu:
        'Планка 43.2×13.2 мм, ось Ø2.2 мм заглублена внутрь на Z=0.25..2.45 (ровное дно на столе Z=0) и прижимается упорами Г-пластины.',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
  ],
  joints: [
    {
      id: 'ip16_j1',
      code: 'МЕХАНИЗМ 1',
      titleRu: 'Соосный 2-ступенчатый редуктор 2.6:1 (ДЕТ.05 15 мм → ДЕТ.02 39 мм)',
      partLowerId: 'part_1_main_case',
      partUpperId: 'part_6_gears',
      partsConnectedRu: 'ДЕТ.05 (10T, 15 мм) ↔ ДЕТ.06 (Z=14 → Z=10/26 → Z=12) ↔ ДЕТ.02 (18T, 39 мм)',
      jointKind: 'pin_socket',
      jointTypeRu: 'Двухъярусное зацепление m=0.8 · Stage 1 (z=1.5..2.75) + Stage 2 (z=2.95..4.25)',
      nominalSizeMm: 'Зазор зубьев ≥0.30 мм · оси Ø3.8 / отв. Ø4.1',
      fixationMethodRu: 'Сухая посадка на 3 оси корпуса, удержание Т-пазами и Г-пластиной ДЕТ.03',
      recommendedExploded: 0.6,
      recommendedCrossSection: false,
      stepsRu: [
        'Вставьте сдвижную шторку ДЕТ.02 слева в Т-направляющие корпуса.',
        'Установите ползунок ДЕТ.05 в направляющий канал и наденьте 3 шестерни ДЕТ.06 на оси.',
        'Зафиксируйте механизм прижимной Г-пластиной ДЕТ.03 — шторка блокируется от выпадения.',
      ],
    },
    {
      id: 'ip16_j2',
      code: 'МЕХАНИЗМ 2',
      titleRu: 'Опорные бобышки M2, фланец камер ДЕТ.04 и прижим подставки ДЕТ.07',
      partLowerId: 'part_1_main_case',
      partUpperId: 'part_3_inner_plate',
      partsConnectedRu: 'ДЕТ.01 (3 стойки M2 + карман ДЕТ.04) ↔ ДЕТ.03 + ДЕТ.04 + ДЕТ.07',
      jointKind: 'lip_groove',
      jointTypeRu: '3× винта M2×4 мм через опорные стойки Ø5.2 (z=1.25..3.95) + фланец ДЕТ.04 (z=4.65..5.60)',
      nominalSizeMm: '3× M2×4 потай · резьбовой прилив 1.65 мм в ДЕТ.03 · шарнир Ø2.2 мм',
      fixationMethodRu: 'Винты упираются в бобышки без пережима шестерён; телефон прижимает фланец ДЕТ.04',
      recommendedExploded: 0.75,
      recommendedCrossSection: false,
      stepsRu: [
        'Вложите оранжевую рамку камер ДЕТ.04 изнутри до упора фланцем на уступ Z=4.65 мм.',
        'Уложите подставку ДЕТ.07 осью в нишу спинки и накройте Г-пластиной ДЕТ.03.',
        'Затяните 3 винта M2×4 мм с обратной стороны, затем вставьте iPhone 16 в эластичный бортик TPU 95A.',
      ],
    },
  ],
};

function createPlasticMaterial(plasticId: FilamentPlasticId): THREE.MeshStandardMaterial {
  const spec = FILAMENT_PLASTIC_CATALOG[plasticId];
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.hex),
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0.05,
  });
  mat.userData.plasticId = plasticId;
  return mat;
}

function makeRoundedRectPts(w: number, h: number, r: number, cx = 0, cy = 0, segs = 6): Array<[number, number]> {
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw - 0.1, hh - 0.1);
  const pts: Array<[number, number]> = [];
  const corners: Array<{ x: number; y: number; a0: number }> = [
    { x: cx + hw - rad, y: cy - hh + rad, a0: -Math.PI / 2 },
    { x: cx + hw - rad, y: cy + hh - rad, a0: 0 },
    { x: cx - hw + rad, y: cy + hh - rad, a0: Math.PI / 2 },
    { x: cx - hw + rad, y: cy - hh + rad, a0: Math.PI },
  ];
  for (const c of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = c.a0 + (i / segs) * (Math.PI / 2);
      pts.push([c.x + Math.cos(a) * rad, c.y + Math.sin(a) * rad]);
    }
  }
  return pts;
}

function makeHorizontalPillPts(
  cx: number,
  cy: number,
  w: number,
  h: number,
  segs = 10
): Array<[number, number]> {
  const rad = h / 2;
  const dx = Math.max(0, w / 2 - rad);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 + (i / segs) * Math.PI;
    pts.push([cx + dx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI / 2 + (i / segs) * Math.PI;
    pts.push([cx - dx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  return pts;
}

function makeVerticalPillPts(
  cx: number,
  cy: number,
  w: number,
  h: number,
  segs = 12
): Array<[number, number]> {
  const rad = w / 2;
  const dy = Math.max(0, h / 2 - rad);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    pts.push([cx + Math.cos(a) * rad, cy + dy + Math.sin(a) * rad]);
  }
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI + (i / segs) * Math.PI;
    pts.push([cx + Math.cos(a) * rad, cy - dy + Math.sin(a) * rad]);
  }
  return pts;
}

function makeRoundedPolygonPts(
  verts: ReadonlyArray<readonly [number, number]>,
  r: number,
  cx = 0,
  cy = 0,
  segs = 5
): Array<[number, number]> {
  let area = 0;
  for (let i = 0; i < verts.length; i++) {
    const [x1, y1] = verts[i];
    const [x2, y2] = verts[(i + 1) % verts.length];
    area += x1 * y2 - x2 * y1;
  }
  const ccw = area >= 0 ? verts : [...verts].reverse();
  const n = ccw.length;
  const pts: Array<[number, number]> = [];

  for (let i = 0; i < n; i++) {
    const prev = ccw[(i - 1 + n) % n];
    const curr = ccw[i];
    const next = ccw[(i + 1) % n];

    const dx1 = curr[0] - prev[0];
    const dy1 = curr[1] - prev[1];
    const l1 = Math.hypot(dx1, dy1) || 1;
    const n1x = dy1 / l1;
    const n1y = -dx1 / l1;

    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const l2 = Math.hypot(dx2, dy2) || 1;
    const n2x = dy2 / l2;
    const n2y = -dx2 / l2;

    const a1 = Math.atan2(n1y, n1x);
    let a2 = Math.atan2(n2y, n2x);
    while (a2 < a1) a2 += Math.PI * 2;

    for (let s = 0; s <= segs; s++) {
      const a = a1 + (s / segs) * (a2 - a1);
      pts.push([cx + curr[0] + Math.cos(a) * r, cy + curr[1] + Math.sin(a) * r]);
    }
  }
  return pts;
}

function ptsToShape(pts: Array<[number, number]>): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}

function ptsToHole(pts: Array<[number, number]>): THREE.Path {
  const p = new THREE.Path();
  const rev = [...pts].reverse();
  p.moveTo(rev[0][0], rev[0][1]);
  for (let i = 1; i < rev.length; i++) p.lineTo(rev[i][0], rev[i][1]);
  p.closePath();
  return p;
}

function makeCirclePts(cx: number, cy: number, radius: number, segs = 20): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
  }
  return pts;
}

function makeRectPts(cx: number, cy: number, w: number, h: number): Array<[number, number]> {
  const hw = w / 2;
  const hh = h / 2;
  return [
    [cx - hw, cy - hh],
    [cx + hw, cy - hh],
    [cx + hw, cy + hh],
    [cx - hw, cy + hh],
  ];
}

function makeCircleHole(cx: number, cy: number, radius: number, segs = 20): THREE.Path {
  return ptsToHole(makeCirclePts(cx, cy, radius, segs));
}

function makeRectHole(cx: number, cy: number, w: number, h: number): THREE.Path {
  return ptsToHole(makeRectPts(cx, cy, w, h));
}

function signedPolyArea(pts: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

function ensureWinding(pts: Array<[number, number]>, ccw: boolean): Array<[number, number]> {
  const isCCW = signedPolyArea(pts) >= 0;
  return isCCW === ccw ? pts : [...pts].reverse();
}

/**
 * Watertight lofted slab between two equal-count CCW outer borders at z0 and z1,
 * sharing vertical CW hole loops (45° chamfered perimeter bevels with zero open edges).
 */
function buildChamferedSlabGeom(
  outer0In: Array<[number, number]>,
  outer1In: Array<[number, number]>,
  holesCCW: Array<Array<[number, number]>>,
  z0: number,
  z1: number
): THREE.BufferGeometry {
  if (outer0In.length !== outer1In.length) {
    throw new Error(`Chamfer outer vertex count mismatch: ${outer0In.length} vs ${outer1In.length}`);
  }
  const outer0 = ensureWinding(outer0In, true);
  const outer1 = ensureWinding(outer1In, true);
  const holesCW = holesCCW.map((h) => ensureWinding(h, false));

  const toV2 = (pts: Array<[number, number]>) => pts.map(([x, y]) => new THREE.Vector2(x, y));
  const holesV2 = holesCW.map(toV2);
  const tris0 = THREE.ShapeUtils.triangulateShape(toV2(outer0), holesV2);
  const tris1 = THREE.ShapeUtils.triangulateShape(toV2(outer1), holesV2);

  const flat0: Array<[number, number]> = [...outer0];
  const flat1: Array<[number, number]> = [...outer1];
  for (const h of holesCW) {
    for (const p of h) {
      flat0.push(p);
      flat1.push(p);
    }
  }

  const pos: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };
  const pushQuad = (
    p0: [number, number], zA: number,
    p1: [number, number], zB: number,
    p2: [number, number], zC: number,
    p3: [number, number], zD: number
  ) => {
    pushTri(p0[0], p0[1], zA, p1[0], p1[1], zB, p2[0], p2[1], zC);
    pushTri(p0[0], p0[1], zA, p2[0], p2[1], zC, p3[0], p3[1], zD);
  };

  for (const [a, b, c] of tris0) {
    pushTri(flat0[a][0], flat0[a][1], z0, flat0[c][0], flat0[c][1], z0, flat0[b][0], flat0[b][1], z0);
  }
  for (const [a, b, c] of tris1) {
    pushTri(flat1[a][0], flat1[a][1], z1, flat1[b][0], flat1[b][1], z1, flat1[c][0], flat1[c][1], z1);
  }

  const n = outer0.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pushQuad(outer0[i], z0, outer0[j], z0, outer1[j], z1, outer1[i], z1);
  }
  for (const h of holesCW) {
    const m = h.length;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      pushQuad(h[i], z0, h[j], z0, h[j], z1, h[i], z1);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const norm = buildNormalizedGeom(geom);
  geom.dispose();
  return norm;
}

// Shared S-curve inner contour for shutter & matching Layer 1 case pocket
function evalShutterSCurvePoint(
  t: number,
  yBot: number,
  yTop: number,
  dxOffset = 0
): [number, number] {
  const x0 = -5.4 + dxOffset;
  const x1 = -2.2 + dxOffset;
  const x2 = -2.2 + dxOffset;
  const x3 = -5.4 + dxOffset;
  const y0 = yTop;
  const y1 = yBot + (yTop - yBot) * 0.72;
  const y2 = yBot + (yTop - yBot) * 0.24;
  const y3 = yBot;
  const u = 1 - t;
  const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
  const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
  return [x, y];
}

function evalShutterSCurveXAtY(y: number, yBot: number, yTop: number, dxOffset = 0): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    const [, my] = evalShutterSCurvePoint(mid, yBot, yTop, dxOffset);
    if (my > y) lo = mid;
    else hi = mid;
  }
  return evalShutterSCurvePoint((lo + hi) * 0.5, yBot, yTop, dxOffset)[0];
}

function extrudeFlat(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  });
}

function buildNormalizedGeom(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  if (!g.getAttribute('uv') && pos) {
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) * 0.02 + pos.getZ(i) * 0.02;
      uvs[i * 2 + 1] = pos.getY(i) * 0.02;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr);
    }
  }
  return g;
}

function buildGearGeometry(teeth: number, mod: number, thick: number, holeD: number): THREE.BufferGeometry {
  const rP = (teeth * mod) / 2;
  const rOut = rP + mod * 0.82;
  const rIn = rP - mod * 1.02;

  const shape = new THREE.Shape();
  const stepAngle = (Math.PI * 2) / teeth;
  // Standard ~50% pitch tooth thickness (~1.38mm root, ~0.77mm tip at m=0.8) for sturdy FDM printing
  const halfAngRoot = Math.atan2(mod * 0.86, rIn);
  const halfAngTip = Math.atan2(mod * 0.48, rOut);

  for (let i = 0; i < teeth; i++) {
    const a = i * stepAngle + Math.PI / 2;
    const p1x = Math.cos(a - halfAngRoot) * rIn;
    const p1y = Math.sin(a - halfAngRoot) * rIn;
    const p2x = Math.cos(a - halfAngTip) * rOut;
    const p2y = Math.sin(a - halfAngTip) * rOut;
    const p3x = Math.cos(a + halfAngTip) * rOut;
    const p3y = Math.sin(a + halfAngTip) * rOut;
    const p4x = Math.cos(a + halfAngRoot) * rIn;
    const p4y = Math.sin(a + halfAngRoot) * rIn;

    if (i === 0) shape.moveTo(p1x, p1y);
    else shape.lineTo(p1x, p1y);
    shape.lineTo(p2x, p2y);
    shape.lineTo(p3x, p3y);
    shape.lineTo(p4x, p4y);
  }
  shape.closePath();
  shape.holes.push(makeCircleHole(0, 0, holeD / 2, 24));
  return extrudeFlat(shape, thick);
}

function buildGearRackGeometry(teeth: number, mod: number, thick: number, baseW: number): THREE.BufferGeometry {
  const pitch = Math.PI * mod;
  const len = teeth * pitch;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(len, 0);
  shape.lineTo(len, baseW);

  // Pitch line at baseW + 1.02*mod; tooth tip at baseW + 1.84*mod -> +0.31mm symmetric tip/root clearance
  for (let i = teeth - 1; i >= 0; i--) {
    const cx = i * pitch + pitch / 2;
    const xRRoot = cx + mod * 0.84;
    const xRTip = cx + mod * 0.46;
    const xLTip = cx - mod * 0.46;
    const xLRoot = cx - mod * 0.84;
    const yTip = baseW + mod * 1.84;
    shape.lineTo(Math.min(len, xRRoot), baseW);
    shape.lineTo(xRTip, yTip);
    shape.lineTo(xLTip, yTip);
    shape.lineTo(Math.max(0, xLRoot), baseW);
  }
  shape.lineTo(0, baseW);
  shape.closePath();
  return extrudeFlat(shape, thick);
}

function buildNotchedWallRing(
  outerW: number,
  outerH: number,
  outerR: number,
  innerW: number,
  innerH: number,
  innerR: number,
  z0: number,
  z1: number,
  gaps: Array<{ side: '+x' | '-x' | '-y'; min: number; max: number }>
): THREE.BufferGeometry[] {
  const depth = Math.max(0.05, z1 - z0);
  const hw = outerW / 2;
  const hh = outerH / 2;
  const ihw = innerW / 2;
  const ihh = innerH / 2;

  if (gaps.length === 0) {
    const shape = ptsToShape(makeRoundedRectPts(outerW, outerH, outerR));
    shape.holes.push(ptsToHole(makeRoundedRectPts(innerW, innerH, innerR)));
    const g = extrudeFlat(shape, depth);
    g.translate(0, 0, z0);
    const norm = buildNormalizedGeom(g);
    g.dispose();
    return [norm];
  }

  const outerCorners = [
    { x: hw - outerR, y: -hh + outerR, a0: -Math.PI / 2 },
    { x: hw - outerR, y: hh - outerR, a0: 0 },
    { x: -hw + outerR, y: hh - outerR, a0: Math.PI / 2 },
    { x: -hw + outerR, y: -hh + outerR, a0: Math.PI },
  ];
  const innerCorners = [
    { x: ihw - innerR, y: -ihh + innerR, a0: -Math.PI / 2 },
    { x: ihw - innerR, y: ihh - innerR, a0: 0 },
    { x: -ihw + innerR, y: ihh - innerR, a0: Math.PI / 2 },
    { x: -ihw + innerR, y: -ihh + innerR, a0: Math.PI },
  ];

  interface PairPt {
    ox: number;
    oy: number;
    ix: number;
    iy: number;
  }

  const pushArc = (list: PairPt[], idx: number, segs = 6) => {
    const oc = outerCorners[idx];
    const ic = innerCorners[idx];
    for (let i = 0; i <= segs; i++) {
      const a = oc.a0 + (i / segs) * (Math.PI / 2);
      list.push({
        ox: oc.x + Math.cos(a) * outerR,
        oy: oc.y + Math.sin(a) * outerR,
        ix: ic.x + Math.cos(a) * innerR,
        iy: ic.y + Math.sin(a) * innerR,
      });
    }
  };

  const chunks: PairPt[][] = [];
  let cur: PairPt[] = [];

  const flushChunk = () => {
    if (cur.length >= 2) chunks.push(cur);
    cur = [];
  };

  pushArc(cur, 1);
  pushArc(cur, 2);

  const leftGaps = gaps
    .filter((g) => g.side === '-x')
    .sort((a, b) => b.max - a.max);
  let curY = hh - outerR;
  for (const gap of leftGaps) {
    const gTop = Math.min(hh - outerR - 0.2, gap.max);
    const gBot = Math.max(-hh + outerR + 0.2, gap.min);
    if (gTop < curY - 0.1) {
      cur.push({ ox: -hw, oy: gTop, ix: -ihw, iy: gTop });
    }
    flushChunk();
    curY = gBot;
    cur.push({ ox: -hw, oy: curY, ix: -ihw, iy: curY });
  }
  pushArc(cur, 3);

  const botGaps = gaps
    .filter((g) => g.side === '-y')
    .sort((a, b) => a.min - b.min);
  let curX = -hw + outerR;
  for (const gap of botGaps) {
    const gL = Math.max(-hw + outerR + 0.2, gap.min);
    const gR = Math.min(hw - outerR - 0.2, gap.max);
    if (gL > curX + 0.1) {
      cur.push({ ox: gL, oy: -hh, ix: gL, iy: -ihh });
    }
    flushChunk();
    curX = gR;
    cur.push({ ox: curX, oy: -hh, ix: curX, iy: -ihh });
  }
  pushArc(cur, 0);

  const rightGaps = gaps
    .filter((g) => g.side === '+x')
    .sort((a, b) => a.min - b.min);
  curY = -hh + outerR;
  for (const gap of rightGaps) {
    const gBot = Math.max(-hh + outerR + 0.2, gap.min);
    const gTop = Math.min(hh - outerR - 0.2, gap.max);
    if (gBot > curY + 0.1) {
      cur.push({ ox: hw, oy: gBot, ix: ihw, iy: gBot });
    }
    flushChunk();
    curY = gTop;
    cur.push({ ox: hw, oy: curY, ix: ihw, iy: curY });
  }

  if (chunks.length > 0 && cur.length > 0) {
    chunks[0] = [...cur, ...chunks[0]];
  } else if (cur.length >= 2) {
    chunks.push(cur);
  }

  return chunks.map((strip) => {
    const shape = new THREE.Shape();
    shape.moveTo(strip[0].ox, strip[0].oy);
    for (let i = 1; i < strip.length; i++) {
      shape.lineTo(strip[i].ox, strip[i].oy);
    }
    for (let i = strip.length - 1; i >= 0; i--) {
      shape.lineTo(strip[i].ix, strip[i].iy);
    }
    shape.closePath();
    const g = extrudeFlat(shape, depth);
    g.translate(0, 0, z0);
    const norm = buildNormalizedGeom(g);
    g.dispose();
    return norm;
  });
}

function buildCountersunkCollarGeom(
  cx: number,
  cy: number,
  rOuter: number,
  rBottomIn: number,
  rTopIn: number,
  height: number,
  segs = 20
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(rOuter, 0),
    new THREE.Vector2(rOuter, height),
    new THREE.Vector2(rTopIn, height),
    new THREE.Vector2(rBottomIn, 0),
    new THREE.Vector2(rOuter, 0),
  ];
  const g = new THREE.LatheGeometry(profile, segs);
  g.rotateX(Math.PI / 2);
  g.translate(cx, cy, 0);
  const norm = buildNormalizedGeom(g);
  g.dispose();
  return norm;
}

// ============================================================================
// PART 1: V2 MAIN CASE (Flat back, 1:1 Apple ADG cutouts, 3 screws, 3 shafts)
// ============================================================================
function buildMainCaseMesh(mat: THREE.Material, tol: number): THREE.Mesh {
  const geoms: THREE.BufferGeometry[] = [];
  const hw = CASE_W / 2; // 38.0
  const hh = CASE_H / 2; // 76.0
  const rOut = CORNER_R + WALL; // 14.7
  const outerPts = makeRoundedRectPts(CASE_W, CASE_H, rOut);

  // Hourglass double-triangle inspection windows positioned right over the 2-stage gear mesh
  const upperTriHolePts = makeRoundedPolygonPts(
    [
      [-5.2, 4.4],
      [5.8, 4.4],
      [-2.8, -4.0],
    ],
    1.15,
    15.0,
    18.2,
    5
  );
  const lowerTriHolePts = makeRoundedPolygonPts(
    [
      [-5.8, -4.4],
      [5.2, -4.4],
      [2.8, 4.0],
    ],
    1.15,
    16.6,
    11.6,
    5
  );

  // Rounded squircle camera/shutter opening (35.6 x 40.6 mm R11.4 centered at [CAM_X=15.9, CAM_Y=51.32])
  // Stepped retention flange pocket (37.8 x 42.4 R12.4) sits at z = 4.65 .. 5.60 to trap part_4 behind phone
  const camW = 35.6;
  const camH = 40.6;
  const camR = 11.4;
  const flangeW = 37.8;
  const flangeH = 42.4;
  const flangeR = 12.4;
  const camXMin = CAM_X - camW / 2; // -1.9
  const camXMax = CAM_X + camW / 2; // +33.7
  const camYMin = CAM_Y - camH / 2; // 31.02
  const camYMax = CAM_Y + camH / 2; // 71.62

  // Shutter outer guide recess S-curve (encloses rounded + S-curved shutter and exits +X edge = 38)
  const shutOutYMin = 30.2;
  const shutOutYMax = 72.2;
  const shutCurveSegs = 22;

  const buildLayer1Perimeter = (inset: number): Array<[number, number]> => {
    const hwB = hw - inset;
    const hhB = hh - inset;
    const rB = rOut - inset;
    const arcCx = hw - rOut; // 23.3 (concentric center)
    const arcCy = hh - rOut; // 61.3
    const dyArc = shutOutYMax - arcCy; // 10.9
    const xAtYMax = arcCx + Math.sqrt(Math.max(0, rB * rB - dyArc * dyArc));
    const aExit = Math.atan2(dyArc, xAtYMax - arcCx);
    const cornerSegs = 10;

    const pts: Array<[number, number]> = [];
    const pushArc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
      for (let i = 0; i <= cornerSegs; i++) {
        const a = a0 + (i / cornerSegs) * (a1 - a0);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    };

    pts.push([-hwB + rB, -hhB]);
    pushArc(arcCx, -arcCy, rB, -Math.PI / 2, 0);
    pts.push([hwB, shutOutYMin]);
    for (let k = 0; k <= shutCurveSegs; k++) {
      const t = 1 - k / shutCurveSegs;
      pts.push(evalShutterSCurvePoint(t, shutOutYMin, shutOutYMax, -0.45));
    }
    pushArc(arcCx, arcCy, rB, aExit, Math.PI / 2);
    pushArc(-arcCx, arcCy, rB, Math.PI / 2, Math.PI);
    pushArc(-arcCx, -arcCy, rB, Math.PI, Math.PI * 1.5);
    return pts;
  };

  // --- Layer 1: 45° Chamfered Back Plate (z = 0 .. 1.35) ---
  {
    const backOuter0 = buildLayer1Perimeter(1.3);
    const backOuter1 = buildLayer1Perimeter(0.0);
    const backHolesCCW: Array<Array<[number, number]>> = [
      upperTriHolePts,
      lowerTriHolePts,
      makeRectPts(0, -48, 44, 14),
      ...SCREWS.map(([sx, sy]) => makeCirclePts(sx, sy, 2.1, 20)),
    ];
    geoms.push(buildChamferedSlabGeom(backOuter0, backOuter1, backHolesCCW, 0.0, 1.35));

    for (const [sx, sy] of SCREWS) {
      geoms.push(buildCountersunkCollarGeom(sx, sy, 2.12, 2.02, 1.1, 1.25, 20));
    }
  }

  // GearBay + TopLeftChannel + CameraWindow shared boundary constants
  const bxMin = -(PHONE_W - 4) / 2; // -33.8
  const bxMax = -bxMin; // +33.8
  const byMin = -67.8;
  const byMax = 30.1;
  const br = 6.0;

  // TopLeftChannel for inner L-plate strap: x in [-33.5, -22.5], y in [25.0, 69.0]
  const chXMin = -33.5;
  const chXMax = -22.5;
  const chYMax = 69.0;
  const dyTopLeft = Math.sqrt(Math.max(0, br * br - (chXMin - (bxMin + br)) ** 2));
  const joinAngTopLeft = Math.atan2(dyTopLeft, chXMin - (bxMin + br));

  // Slider slot on +X covering full 15.0 mm travel in [-12.6 .. +8.2] clear bay
  const sliderSlotMin = -12.6;
  const sliderSlotMax = 8.2;

  const buildClosedGearChannelPts = (): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    const pushArc = (cx: number, cy: number, a0: number, a1: number, segs = 6) => {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (i / segs) * (a1 - a0);
        pts.push([cx + Math.cos(a) * br, cy + Math.sin(a) * br]);
      }
    };

    pushArc(bxMin + br, byMin + br, Math.PI, Math.PI * 1.5);
    pushArc(bxMax - br, byMin + br, -Math.PI / 2, 0);
    pushArc(bxMax - br, byMax - br, 0, Math.PI / 2);
    pts.push([chXMax, byMax]);
    pts.push([chXMax, chYMax]);
    pts.push([chXMin, chYMax]);
    pts.push([chXMin, byMax - br + dyTopLeft]);
    pushArc(bxMin + br, byMax - br, joinAngTopLeft, Math.PI, 4);
    return pts;
  };

  // --- Layer 2a (z = 1.25 .. 1.52): Outer S-curved shutter plate recess open, slider wall intact ---
  {
    const arcCy = hh - rOut;
    const arcCx = hw - rOut;
    const dyArc = Math.max(0, shutOutYMax - arcCy);
    const xAtYMax = arcCx + Math.sqrt(Math.max(0, rOut * rOut - dyArc * dyArc));
    const aExit = Math.atan2(dyArc, xAtYMax - arcCx);

    const s = new THREE.Shape();
    s.moveTo(hw, shutOutYMin);
    s.lineTo(bxMax, shutOutYMin);
    const pushGearArc = (cx: number, cy: number, a0: number, a1: number, segs = 6) => {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (i / segs) * (a1 - a0);
        s.lineTo(cx + Math.cos(a) * br, cy + Math.sin(a) * br);
      }
    };
    pushGearArc(bxMax - br, byMin + br, 0, -Math.PI / 2);
    pushGearArc(bxMin + br, byMin + br, -Math.PI / 2, -Math.PI);
    pushGearArc(bxMin + br, byMax - br, Math.PI, joinAngTopLeft, 4);
    s.lineTo(chXMin, chYMax);
    s.lineTo(chXMax, chYMax);
    s.lineTo(chXMax, byMax);
    s.lineTo(-19.5, byMax);
    s.lineTo(-19.5, 32.8);
    s.lineTo(-7.0, 32.8);
    for (let k = 0; k <= shutCurveSegs; k++) {
      const t = 1 - k / shutCurveSegs;
      const [sx, sy] = evalShutterSCurvePoint(t, shutOutYMin, shutOutYMax, -0.45);
      s.lineTo(sx, sy);
    }
    s.lineTo(xAtYMax, shutOutYMax);
    s.absarc(arcCx, arcCy, rOut, aExit, Math.PI / 2, false);
    s.lineTo(-hw + rOut, hh);
    s.absarc(-arcCx, arcCy, rOut, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -arcCy);
    s.absarc(-arcCx, -arcCy, rOut, Math.PI, Math.PI * 1.5, false);
    s.lineTo(hw - rOut, -hh);
    s.absarc(arcCx, -arcCy, rOut, -Math.PI / 2, 0, false);
    s.closePath();

    const g = extrudeFlat(s, 1.52 - 1.25);
    g.translate(0, 0, 1.25);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // --- Layer 2b (z = 1.46 .. 2.85): Stage 1 pocket + top T-slot + bottom captive rail pocket + slider slot ---
  {
    const arcCy = hh - rOut;
    const arcCx = hw - rOut;
    const tSlotYMax = 72.8;
    const dyArc = Math.max(0, tSlotYMax - arcCy);
    const xAtTSlotMax = arcCx + Math.sqrt(Math.max(0, rOut * rOut - dyArc * dyArc));
    const aExit = Math.atan2(dyArc, xAtTSlotMax - arcCx);

    const s = new THREE.Shape();
    s.moveTo(hw, sliderSlotMin);
    s.lineTo(bxMax, sliderSlotMin);
    const pushGearArc = (cx: number, cy: number, a0: number, a1: number, segs = 6) => {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (i / segs) * (a1 - a0);
        s.lineTo(cx + Math.cos(a) * br, cy + Math.sin(a) * br);
      }
    };
    pushGearArc(bxMax - br, byMin + br, 0, -Math.PI / 2);
    pushGearArc(bxMin + br, byMin + br, -Math.PI / 2, -Math.PI);
    pushGearArc(bxMin + br, byMax - br, Math.PI, joinAngTopLeft, 4);
    s.lineTo(chXMin, chYMax);
    s.lineTo(chXMax, chYMax);
    s.lineTo(chXMax, byMax);
    s.lineTo(-19.5, byMax);
    s.lineTo(-19.5, 32.8);
    s.lineTo(camXMin, 32.8);
    s.lineTo(camXMin, camYMax - camR);
    const pushCamArc = (cx: number, cy: number, a0: number, a1: number, segs = 8) => {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (i / segs) * (a1 - a0);
        s.lineTo(cx + Math.cos(a) * camR, cy + Math.sin(a) * camR);
      }
    };
    pushCamArc(camXMin + camR, camYMax - camR, Math.PI, Math.PI / 2);
    s.lineTo(-15.0, camYMax);
    s.lineTo(-15.0, tSlotYMax);
    s.lineTo(xAtTSlotMax, tSlotYMax);
    s.absarc(arcCx, arcCy, rOut, aExit, Math.PI / 2, false);
    s.lineTo(-hw + rOut, hh);
    s.absarc(-arcCx, arcCy, rOut, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -arcCy);
    s.absarc(-arcCx, -arcCy, rOut, Math.PI, Math.PI * 1.5, false);
    s.lineTo(hw - rOut, -hh);
    s.absarc(arcCx, -arcCy, rOut, -Math.PI / 2, 0, false);
    s.closePath();

    const g = extrudeFlat(s, 2.85 - 1.46);
    g.translate(0, 0, 1.46);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // Side wall bridge pillars & slider anti-flex support wall along +X:
  // p1 (z=1.26..1.56): closes +X wall between slider top (+8.2) and shutter bottom (+30.2)
  // p2 (z=1.47..4.47): closes +X wall between slider top (+8.2) and Stage 2 rack slit (+28.6)
  // sliderGuide: anti-flex inner backing rib supporting part_5 rack spine (x = 30.55..34.0, y = 8.6..29.6)
  {
    const pillW = hw - bxMax; // 4.2 mm
    const p1 = new THREE.BoxGeometry(pillW, shutOutYMin - sliderSlotMax, 1.56 - 1.26);
    p1.translate(bxMax + pillW / 2, sliderSlotMax + (shutOutYMin - sliderSlotMax) / 2, (1.26 + 1.56) / 2);
    geoms.push(buildNormalizedGeom(p1));
    p1.dispose();

    const rackSlotBot = 28.6;
    const p2 = new THREE.BoxGeometry(pillW, rackSlotBot - sliderSlotMax, 4.47 - 1.47);
    p2.translate(bxMax + pillW / 2, sliderSlotMax + (rackSlotBot - sliderSlotMax) / 2, (1.47 + 4.47) / 2);
    geoms.push(buildNormalizedGeom(p2));
    p2.dispose();

    // Anti-flex guide rail behind Stage 1 upper slider rack + internal shutter hard stop above y=32.8
    const guideW = 34.0 - 30.55;
    const guideH = 29.6 - 8.6;
    const sliderGuide = new THREE.BoxGeometry(guideW, guideH, 2.84 - 1.44);
    sliderGuide.translate(30.55 + guideW / 2, 8.6 + guideH / 2, (1.44 + 2.84) / 2);
    geoms.push(buildNormalizedGeom(sliderGuide));
    sliderGuide.dispose();
  }

  // --- Layer 2c (z = 2.80 .. 4.48): Stage 2 pocket + captive rack channel + CameraWindow (slider closed on +X) ---
  {
    const rackSlotTop = 31.4;
    const arcCy = hh - rOut;
    const arcCx = hw - rOut;
    const dyWin = camYMin + camR - rackSlotTop;
    const xArcJoin = camXMax - camR + Math.sqrt(Math.max(0, camR * camR - dyWin * dyWin));
    const aWinStart = -Math.atan2(dyWin, xArcJoin - (camXMax - camR));

    const s = new THREE.Shape();
    s.moveTo(hw, rackSlotTop);
    s.lineTo(hw, arcCy);
    s.absarc(arcCx, arcCy, rOut, 0, Math.PI / 2, false);
    s.lineTo(-hw + rOut, hh);
    s.absarc(-arcCx, arcCy, rOut, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -arcCy);
    s.absarc(-arcCx, -arcCy, rOut, Math.PI, Math.PI * 1.5, false);
    s.lineTo(hw - rOut, -hh);
    s.absarc(arcCx, -arcCy, rOut, -Math.PI / 2, 0, false);
    s.lineTo(hw, sliderSlotMin);
    s.lineTo(bxMax, sliderSlotMin);
    const pushGearArc = (cx: number, cy: number, a0: number, a1: number, segs = 6) => {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (i / segs) * (a1 - a0);
        s.lineTo(cx + Math.cos(a) * br, cy + Math.sin(a) * br);
      }
    };
    pushGearArc(bxMax - br, byMin + br, 0, -Math.PI / 2);
    pushGearArc(bxMin + br, byMin + br, -Math.PI / 2, -Math.PI);
    pushGearArc(bxMin + br, byMax - br, Math.PI, joinAngTopLeft, 4);
    s.lineTo(chXMin, chYMax);
    s.lineTo(chXMax, chYMax);
    s.lineTo(chXMax, byMax);
    s.lineTo(-19.5, byMax);
    s.lineTo(-19.5, 32.8);
    s.lineTo(camXMin, 32.8);
    const pushCamArc = (cx: number, cy: number, a0: number, a1: number, segs = 8) => {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (i / segs) * (a1 - a0);
        s.lineTo(cx + Math.cos(a) * camR, cy + Math.sin(a) * camR);
      }
    };
    pushCamArc(camXMin + camR, camYMax - camR, Math.PI, Math.PI / 2);
    pushCamArc(camXMax - camR, camYMax - camR, Math.PI / 2, 0);
    pushCamArc(camXMax - camR, camYMin + camR, 0, aWinStart, 4);
    s.lineTo(hw, rackSlotTop);
    s.closePath();

    const g = extrudeFlat(s, 4.48 - 2.8);
    g.translate(0, 0, 2.8);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // --- Layer 2d (z = 4.42 .. 4.70): Flush interior floor at GearBay<=30.1 + CameraWindow ---
  {
    const s = ptsToShape(outerPts);
    s.holes.push(ptsToHole(buildClosedGearChannelPts()));
    s.holes.push(ptsToHole(makeRoundedRectPts(camW, camH, camR, CAM_X, CAM_Y, 10)));
    const g = extrudeFlat(s, 4.7 - 4.42);
    g.translate(0, 0, 4.42);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // --- Layer 2e (z = 4.65 .. 5.64): Stepped retention flange pocket for part_4_camera_bezel ---
  {
    const s = ptsToShape(outerPts);
    s.holes.push(ptsToHole(buildClosedGearChannelPts()));
    s.holes.push(ptsToHole(makeRoundedRectPts(flangeW, flangeH, flangeR, CAM_X, CAM_Y, 10)));
    const g = extrudeFlat(s, 5.64 - 4.65);
    g.translate(0, 0, 4.65);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // --- 3x M2 Screw Support Bosses (Ø5.2 mm / bore Ø2.24 mm, z = 1.22 .. 3.98) supporting inner plate ---
  for (const [sx, sy] of SCREWS) {
    const bossShape = ptsToShape(makeCirclePts(sx, sy, 2.6, 20));
    bossShape.holes.push(makeCircleHole(sx, sy, 1.12, 20));
    const g = extrudeFlat(bossShape, 3.98 - 1.22);
    g.translate(0, 0, 1.22);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // --- Layer 3: Phone Perimeter Walls (z = BACK_THICK .. BACK_THICK + PHONE_T) with 1:1 Apple ADG Oval Cutouts ---
  // Midline of iPhone 16 (7.81mm thick) sits at Z = BACK_THICK + PHONE_T / 2
  const phoneClear = Math.max(0.15, Math.min(0.6, tol * 0.8)) * 2;
  const iW = PHONE_W + phoneClear;
  const iH = PHONE_H + phoneClear;
  const sideWallThick = (CASE_W - iW) / 2;
  const botWallThick = (CASE_H - iH) / 2;
  const zBand0 = BACK_THICK;
  const zBand1 = BACK_THICK + PHONE_T + 0.05;
  const phoneMidZ = BACK_THICK + PHONE_T / 2;

  const leftBayMin = 2.0;
  const leftBayMax = 47.0;
  const rightBayMin = -36.0;
  const rightBayMax = 31.0;
  const botBayMin = -20.0;
  const botBayMax = 22.8;

  for (const ringGeom of buildNotchedWallRing(
    CASE_W,
    CASE_H,
    rOut,
    iW,
    iH,
    CORNER_R,
    zBand0,
    zBand1,
    [
      { side: '-x', min: leftBayMin, max: leftBayMax },
      { side: '+x', min: rightBayMin, max: rightBayMax },
      { side: '-y', min: botBayMin, max: botBayMax },
    ]
  )) {
    geoms.push(ringGeom);
  }

  const overlapEnd = 0.04;

  // Left flank (-X SCAD): Action 34.08 (8.3x4.4 R2.2), Vol+ 48.23 (12.6x4.4 R2.2), Vol- 62.43 (12.6x4.4 R2.2)
  {
    const u0 = leftBayMin - overlapEnd;
    const u1 = leftBayMax + overlapEnd;
    const s = ptsToShape([
      [u0, zBand0],
      [u1, zBand0],
      [u1, zBand1],
      [u0, zBand1],
    ]);
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 34.08, phoneMidZ, 8.3, 4.4, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 48.23, phoneMidZ, 12.6, 4.4, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 62.43, phoneMidZ, 12.6, 4.4, 10)));
    const g = extrudeFlat(s, sideWallThick);
    const mYZtoXY = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(1, 0, 0)
    );
    g.applyMatrix4(mYZtoXY);
    g.translate(-hw, 0, 0);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // Right flank (+X SCAD): Power 55.33 (19.3x4.4 R2.2), Camera Control 96.23 (22.6x5.8 R2.9)
  {
    const u0 = rightBayMin - overlapEnd;
    const u1 = rightBayMax + overlapEnd;
    const s = ptsToShape([
      [u0, zBand0],
      [u1, zBand0],
      [u1, zBand1],
      [u0, zBand1],
    ]);
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 55.33, phoneMidZ, 19.3, 4.4, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 96.23, phoneMidZ, 22.6, 5.8, 12)));
    const g = extrudeFlat(s, sideWallThick);
    const mYZtoXY = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(1, 0, 0)
    );
    g.applyMatrix4(mYZtoXY);
    g.translate(hw - sideWallThick, 0, 0);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // Bottom flank (-Y SCAD): Mic1 x=-13.81 (6.8x3.0 R1.5), USB-C x=0 (13.2x6.8 R3.4), Speaker x=+16.06 (11.4x3.0 R1.5)
  {
    const u0 = botBayMin - overlapEnd;
    const u1 = botBayMax + overlapEnd;
    const s = ptsToShape([
      [u0, zBand0],
      [u1, zBand0],
      [u1, zBand1],
      [u0, zBand1],
    ]);
    s.holes.push(ptsToHole(makeHorizontalPillPts(-13.81, phoneMidZ, 6.8, 3.0, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(0.0, phoneMidZ, 13.2, 6.8, 12)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(16.06, phoneMidZ, 11.4, 3.0, 10)));
    const g = extrudeFlat(s, botWallThick);
    const mXZtoXY = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, -1, 0)
    );
    g.applyMatrix4(mXZtoXY);
    g.translate(0, -hh + botWallThick, 0);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // --- Layer 4: 45° Chamfered Front Screen Retaining Lip (z = CASE_T - 1.2 .. CASE_T) ---
  {
    const frontOuter0 = makeRoundedRectPts(CASE_W, CASE_H, rOut, 0, 0, 12);
    const frontOuter1 = makeRoundedRectPts(CASE_W - 2.2, CASE_H - 2.2, rOut - 1.1, 0, 0, 12);
    const screenHoleCCW = makeRoundedRectPts(PHONE_W - 3.0, PHONE_H - 3.0, CORNER_R - 1.5, 0, 0, 12);
    geoms.push(buildChamferedSlabGeom(frontOuter0, frontOuter1, [screenHoleCCW], CASE_T - 1.2, CASE_T));
  }

  // --- 3 Internal Gear Shafts (Ø3.8 mm, h = 3.11 at z = 1.24 .. 4.35) ---
  for (const [px, py] of [POS_GEAR_DOWN, POS_GEAR_LARGE, POS_GEAR_UP] as const) {
    const pin = new THREE.CylinderGeometry(1.9, 1.9, 3.11, 20);
    pin.rotateX(Math.PI / 2);
    pin.translate(px, py, 1.24 + 1.555);
    geoms.push(buildNormalizedGeom(pin));
    pin.dispose();
  }

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

// ============================================================================
// PART 2: V2 S-CURVE CAMERA SHUTTER (46.9 x 40.6 mm, 3D beveled ribs, 11T rack)
// ============================================================================
function buildShutterMesh(mat: THREE.Material): THREE.Mesh {
  const hw = 21.3; // local +X outer edge = +21.3 (world +37.7)
  const hh = 20.3; // local Y = -20.3..+20.3 (world 31.02..71.62)
  const geoms: THREE.BufferGeometry[] = [];
  const scadOffX = 16.4;
  const scadOffY = CAM_Y;

  const makeShutterContour = (outerInset = 0, sOffset = 0): Array<[number, number]> => {
    const xRight = hw - outerInset;
    const yTop = hh - outerInset;
    const yBot = -hh + outerInset;
    const rTopOuter = 13.5 - outerInset;
    const rBotOuter = 7.5 - outerInset;
    const arcSegs = 10;
    const sSegs = 24;

    const pts: Array<[number, number]> = [];
    const pushArc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
      for (let i = 0; i <= arcSegs; i++) {
        const a = a0 + (i / arcSegs) * (a1 - a0);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    };

    // Start at bottom beak inner point -> BR arc -> +X straight -> TR arc -> top inner -> S-curve down to beak
    pushArc(xRight - rBotOuter, yBot + rBotOuter, rBotOuter, -Math.PI / 2, 0);
    pushArc(xRight - rTopOuter, yTop - rTopOuter, rTopOuter, 0, Math.PI / 2);
    for (let k = 0; k <= sSegs; k++) {
      const t = k / sSegs;
      const [wx, wy] = evalShutterSCurvePoint(t, scadOffY + yBot, scadOffY + yTop, sOffset);
      pts.push([wx - scadOffX, wy - scadOffY]);
    }
    return pts;
  };

  // Backing carrier slab (z = 0.45 .. 1.50) with chamfered outer rim down to z = 0.08 around +X edge
  {
    const baseOuter = makeShutterContour(0, 0);
    const backingShape = ptsToShape(baseOuter);
    const backingPlate = extrudeFlat(backingShape, 1.05);
    backingPlate.translate(0, 0, 0.45);
    geoms.push(buildNormalizedGeom(backingPlate));
    backingPlate.dispose();

    // Chamfered perimeter bevel band (z = 0.08 .. 0.48) matching case outer 45° chamfer
    const bevelTop = makeShutterContour(1.15, 1.05);
    const bevelBot = makeShutterContour(0.0, 0.0);
    geoms.push(buildChamferedSlabGeom(bevelTop, bevelBot, [], 0.08, 0.48));
  }

  // Bold 3D trapezoidal horizontal grip ribs across curved face (z = 0.0 .. 0.52 overlapping z=0.45 floor)
  const ribPitch = 2.35;
  for (let yc = -17.6; yc <= 17.6; yc += ribPitch) {
    const ribBot = yc - 0.58;
    const ribTop = yc + 0.58;
    const yWorst = Math.abs(ribBot) > Math.abs(ribTop) ? ribBot : ribTop;

    // Exact safe inset inside right outer contour (R13.5 top, R7.5 bottom)
    let xMaxRight = hw - 1.35;
    if (yWorst > hh - 13.5) {
      const dy = yWorst - (hh - 13.5);
      xMaxRight = hw - 13.5 + Math.sqrt(Math.max(0, 12.15 * 12.15 - dy * dy));
    } else if (yWorst < -hh + 7.5) {
      const dy = -hh + 7.5 - yWorst;
      xMaxRight = hw - 7.5 + Math.sqrt(Math.max(0, 6.15 * 6.15 - dy * dy));
    }

    const xMinA = evalShutterSCurveXAtY(scadOffY + ribBot, scadOffY - hh, scadOffY + hh) - scadOffX;
    const xMinB = evalShutterSCurveXAtY(scadOffY + ribTop, scadOffY - hh, scadOffY + hh) - scadOffX;
    const xMinLeft = Math.max(xMinA, xMinB) + 1.35;
    const ribLen = xMaxRight - xMinLeft;
    if (ribLen < 5.0) continue;

    // 4-point trapezoidal prism in (Y, Z) extruded along X for crisp 45° light-catching ridges
    const ribProfile = new THREE.Shape();
    ribProfile.moveTo(0.0, -0.42);
    ribProfile.lineTo(0.52, -0.66);
    ribProfile.lineTo(0.52, 0.66);
    ribProfile.lineTo(0.0, 0.42);
    ribProfile.closePath();
    const rg = extrudeFlat(ribProfile, ribLen);
    rg.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
    rg.translate(xMaxRight, yc, 0.0);
    geoms.push(buildNormalizedGeom(rg));
    rg.dispose();
  }

  // Bottom captive 18T drive rack (Stage 2 z=2.95..4.25, teeth clear POS_GEAR_UP by +0.31mm)
  // Joined to shutter carrier via thick full-span shear neck web (2.2mm tall x 2.3mm deep)
  const pitch = Math.PI * GEAR_MOD;
  const rackTeeth = 18;
  const rackBaseW = 1.0;
  // Align rack valley precisely at POS_GEAR_UP[0] so gear_up's +Y tooth (phase=0) enters centered valley
  const rackStartWorldX = POS_GEAR_UP[0] - 16 * pitch; // -16.858 mm -> span [-16.86..+28.38]
  const rackSpanX = rackTeeth * pitch; // 45.24 mm
  const rackTopWorldY = SHUTTER_RACK_ROOT_Y + rackBaseW; // 31.420 mm

  const rackGeom = buildGearRackGeometry(rackTeeth, GEAR_MOD, STAGE2_THICK, rackBaseW);
  rackGeom.scale(1, -1, 1);
  const normRack = buildNormalizedGeom(rackGeom);
  rackGeom.dispose();
  const posAttr = normRack.getAttribute('position');
  const normAttr = normRack.getAttribute('normal');
  for (let i = 0; i < posAttr.count; i += 3) {
    const x1 = posAttr.getX(i + 1), y1 = posAttr.getY(i + 1), z1 = posAttr.getZ(i + 1);
    const x2 = posAttr.getX(i + 2), y2 = posAttr.getY(i + 2), z2 = posAttr.getZ(i + 2);
    posAttr.setXYZ(i + 1, x2, y2, z2);
    posAttr.setXYZ(i + 2, x1, y1, z1);
    if (normAttr) {
      const nx1 = normAttr.getX(i + 1), ny1 = normAttr.getY(i + 1), nz1 = normAttr.getZ(i + 1);
      const nx2 = normAttr.getX(i + 2), ny2 = normAttr.getY(i + 2), nz2 = normAttr.getZ(i + 2);
      normAttr.setXYZ(i + 1, nx2, ny2, nz2);
      normAttr.setXYZ(i + 2, nx1, ny1, nz1);
    }
  }
  normRack.computeVertexNormals();
  normRack.translate(rackStartWorldX - scadOffX, rackTopWorldY - scadOffY, STAGE2_Z0);
  geoms.push(normRack);

  // Structural shear neck web welding shutter carrier (z=0.45..1.45) cleanly to rack spine (z=2.95..4.25)
  // Stays in z = 0.90..3.20 (below part_4 bezel nose z = 3.45!)
  const neckW = Math.min(rackSpanX, 42.5);
  const neck = new THREE.BoxGeometry(neckW, 2.2, 2.3);
  neck.translate(rackStartWorldX + neckW / 2 - scadOffX, 31.6 - scadOffY, (0.9 + 3.2) / 2);
  geoms.push(buildNormalizedGeom(neck));
  neck.dispose();

  // Upper captive T-rail tongue sliding inside case upper T-groove (keeps top edge from peeling out)
  const topTongue = new THREE.BoxGeometry(36.0, 1.15, 1.15);
  topTongue.translate(-14.5 + 18.0 - scadOffX, 71.95 - scadOffY, (0.9 + 2.05) / 2);
  geoms.push(buildNormalizedGeom(topTongue));
  topTongue.dispose();

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

// ============================================================================
// PART 3: V3 L-SHAPED INNER PRESSURE PLATE (M2 bosses + kickstand hinge clamps)
// ============================================================================
function buildInnerPlateMesh(mat: THREE.Material): THREE.Mesh {
  const geoms: THREE.BufferGeometry[] = [];
  const pw = 67.0;
  const ph = 97.2;
  const cy = -18.8; // yMin = -67.4, yMax = +29.8
  const pr = 5.5;
  const xMin = -pw / 2; // -33.5
  const xMax = pw / 2; // +33.5
  const yMin = cy - ph / 2; // -67.4
  const yMax = cy + ph / 2; // +29.8

  const stXMin = -33.0;
  const stXMax = -23.0;
  const stYMax = 68.0;
  const dyJoin = Math.sqrt(Math.max(0, pr * pr - (stXMin - (xMin + pr)) ** 2));
  const angJoin = Math.atan2(dyJoin, stXMin - (xMin + pr));

  const s = new THREE.Shape();
  s.moveTo(xMin + pr, yMin);
  s.lineTo(xMax - pr, yMin);
  s.absarc(xMax - pr, yMin + pr, pr, -Math.PI / 2, 0, false);
  s.lineTo(xMax, yMax - pr);
  s.absarc(xMax - pr, yMax - pr, pr, 0, Math.PI / 2, false);
  s.lineTo(stXMax, yMax);
  s.lineTo(stXMax, stYMax);
  s.lineTo(stXMin, stYMax);
  s.lineTo(stXMin, yMax - pr + dyJoin);
  s.absarc(xMin + pr, yMax - pr, pr, angJoin, Math.PI, false);
  s.lineTo(xMin, yMin + pr);
  s.absarc(xMin + pr, yMin + pr, pr, Math.PI, Math.PI * 1.5, false);
  s.closePath();

  for (const [sx, sy] of SCREWS) {
    s.holes.push(makeCircleHole(sx, sy, 0.92, 18));
  }
  s.holes.push(makeRectHole(0, -48, 44, 14));

  const plateGeom = extrudeFlat(s, 1.15); // local z = 0..1.15 -> world z = 4.45..5.60
  geoms.push(buildNormalizedGeom(plateGeom));
  plateGeom.dispose();

  // Downward M2 threaded thread bosses (local z = -0.48 .. +0.05 -> seats on standoffs at world z=3.97)
  for (const [sx, sy] of SCREWS) {
    const boss = ptsToShape(makeCirclePts(sx, sy, 2.5, 20));
    boss.holes.push(makeCircleHole(sx, sy, 0.92, 18));
    const bg = extrudeFlat(boss, 0.53);
    bg.translate(0, 0, -0.48);
    geoms.push(buildNormalizedGeom(bg));
    bg.dispose();
  }

  // Twin kickstand hinge clamp lugs (world z = 2.52 .. 4.50 -> holds Ø2.2 hinge pin down cleanly)
  for (const ky of [-54.0, -42.0]) {
    const lug = new THREE.BoxGeometry(2.4, 2.8, 1.98);
    lug.translate(-21.6, ky, -1.93 + 0.99);
    geoms.push(buildNormalizedGeom(lug));
    lug.dispose();
  }

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

// ============================================================================
// PART 4: V3 APPLE ADG CAMERA BEZEL WITH RETENTION FLANGE (trapped behind phone)
// ============================================================================
function buildCameraBezelMesh(mat: THREE.Material): THREE.Mesh {
  const geoms: THREE.BufferGeometry[] = [];
  const pillHole = makeVerticalPillPts(PILL_CENTER_X - CAM_X, 0, PILL_CUTOUT_W, PILL_CUTOUT_H, 14);
  const flashHole = makeCirclePts(FLASH_X - CAM_X, FLASH_Y - CAM_Y, FLASH_CUTOUT_D / 2, 20);

  // Outer nose fits inside 35.6x40.6 CameraWindow (z = 0..1.25 -> world z = 3.45..4.70)
  const noseShape = ptsToShape(makeRoundedRectPts(35.4, 40.0, 11.25, 0, 0, 10));
  noseShape.holes.push(ptsToHole(pillHole));
  noseShape.holes.push(ptsToHole(flashHole));
  const noseGeom = extrudeFlat(noseShape, 1.25);
  geoms.push(buildNormalizedGeom(noseGeom));
  noseGeom.dispose();

  // Wide rear retention flange (37.4x42.0 R12.2, z = 1.18..2.15 -> world z = 4.63..5.60)
  const flangeShape = ptsToShape(makeRoundedRectPts(37.4, 42.0, 12.2, 0, 0, 10));
  flangeShape.holes.push(ptsToHole(pillHole));
  flangeShape.holes.push(ptsToHole(flashHole));
  const flangeGeom = extrudeFlat(flangeShape, 0.97);
  flangeGeom.translate(0, 0, 1.18);
  geoms.push(buildNormalizedGeom(flangeGeom));
  flangeGeom.dispose();

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

// ============================================================================
// PART 5: V3 SIDE SLIDER BUTTON (15.0 mm travel, Stage 1 parametric rack)
// ============================================================================
function buildSliderButtonMesh(mat: THREE.Material): THREE.Mesh {
  // Placed in global SCAD XY at scadPos = [0, 0, STAGE1_Z0]:
  // Key [33.8..41.2, +2.6..+8.0] (slides -15.0mm down to [-12.4..-7.0] inside [-12.6..+8.2] slot),
  // Parametric 10-tooth rack (y = +2.5..+27.63) clears POS_GEAR_DOWN [20.944, 8.925] by +0.31mm
  const pitch = Math.PI * GEAR_MOD;
  const rackTeeth = 10;
  // Align rack tooth center cleanly at POS_GEAR_DOWN[1] to engage gear_down +X valley (downRot)
  const y0 = POS_GEAR_DOWN[1] - 2.5 * pitch; // +2.642 mm -> top = +27.775 mm
  const rackTop = y0 + rackTeeth * pitch; // 27.775
  const xRoot = SLIDER_RACK_ROOT_X; // 27.510
  const xTip = SLIDER_RACK_PITCH_X - GEAR_MOD * 0.82; // 26.038 (+0.31mm clear of gear root)
  const xSpineOut = 30.2; // Guided by case anti-flex wall at X=30.55
  const kr = 1.4;
  const geoms: THREE.BufferGeometry[] = [];

  const shape = new THREE.Shape();
  shape.moveTo(xSpineOut, 2.8);
  shape.lineTo(35.0, 2.8);
  shape.lineTo(35.0, 2.6);
  shape.lineTo(41.2 - kr, 2.6);
  shape.absarc(41.2 - kr, 2.6 + kr, kr, -Math.PI / 2, 0, false);
  shape.lineTo(41.2, 8.0 - kr);
  shape.absarc(41.2 - kr, 8.0 - kr, kr, 0, Math.PI / 2, false);
  shape.lineTo(35.0, 8.0);
  shape.lineTo(35.0, 7.8);
  shape.lineTo(xSpineOut, 7.8);
  shape.lineTo(xSpineOut, rackTop);
  shape.lineTo(xRoot, rackTop);

  for (let i = rackTeeth - 1; i >= 0; i--) {
    const cy = y0 + i * pitch + pitch / 2;
    shape.lineTo(xRoot, Math.min(rackTop, cy + GEAR_MOD * 0.84));
    shape.lineTo(xTip, cy + GEAR_MOD * 0.46);
    shape.lineTo(xTip, cy - GEAR_MOD * 0.46);
    shape.lineTo(xRoot, Math.max(y0, cy - GEAR_MOD * 0.84));
  }

  shape.lineTo(xRoot, y0);
  shape.lineTo(xSpineOut, y0);
  shape.closePath();

  const bodyGeom = extrudeFlat(shape, STAGE1_THICK);
  geoms.push(buildNormalizedGeom(bodyGeom));
  bodyGeom.dispose();

  for (const gy of [4.2, 6.4]) {
    const ridge = new THREE.BoxGeometry(0.42, 0.75, STAGE1_THICK * 0.8);
    ridge.translate(41.28, gy, STAGE1_THICK / 2);
    geoms.push(buildNormalizedGeom(ridge));
    ridge.dispose();
  }

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

// ============================================================================
// PART 6: V3 2-STAGE COMPOUND GEAR SET (Ratio 2.60:1: Z=14 + [Z=10/Z=26] + Z=12)
// ============================================================================
function buildGearsMeshes(mat: THREE.Material): THREE.Mesh[] {
  const orientRot = new THREE.Matrix4().makeRotationY(Math.PI);

  const finalizeGear = (
    rawGeoms: THREE.BufferGeometry[],
    scadXY: readonly [number, number],
    zStart: number,
    role: 'large' | 'up' | 'down',
    teeth: number
  ) => {
    const normGeoms = rawGeoms.map((rg) => {
      rg.translate(0, 0, zStart - STAGE1_Z0);
      const ng = buildNormalizedGeom(rg);
      rg.dispose();
      return ng;
    });
    const merged = mergeGeometries(normGeoms, false) || new THREE.BoxGeometry(1, 1, 1);
    normGeoms.forEach((g) => g.dispose());
    merged.applyMatrix4(orientRot);
    merged.computeVertexNormals();
    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = `gear_${role}`;
    mesh.position.set(-scadXY[0], scadXY[1] + CASE_H / 2, CASE_T / 2 - STAGE1_Z0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.partId = 'part_6_gears';
    mesh.userData.gearRole = role;
    mesh.userData.gearTeeth = teeth;
    return mesh;
  };

  // Synchronize exact involute phase angles across all 4 gear/rack pairs at rest (0% open):
  const posMod1 = (v: number) => ((v % 1) + 1) % 1;
  // 1) gear_down: +X (0 rad) is a valley engaging slider tooth centered at POS_GEAR_DOWN[1]
  const downRot = -Math.PI / 2 + Math.PI / Z_DOWN;
  const stepDown = (Math.PI * 2) / Z_DOWN;
  const fracDownAtPin = posMod1((5 * Math.PI / 6 - (Math.PI / 2 + downRot)) / stepDown);
  // 2) pin (Z=10) at -30 deg sits half a tooth opposite downGeom at 150 deg
  const stepPin = (Math.PI * 2) / Z_PIN;
  const pinRot = (-Math.PI / 6 - Math.PI / 2) - posMod1(0.5 - fracDownAtPin) * stepPin;
  // 3) gear_up (Z=12): +Y (PI/2) is a tooth centered inside shutter rack valley at POS_GEAR_UP[0]
  const upRot = 0;
  const stepUp = (Math.PI * 2) / Z_UP;
  const fracUpAtWheel = posMod1(((-3 * Math.PI) / 4 - (Math.PI / 2 + upRot)) / stepUp);
  // 4) wheel (Z=26) at +45 deg sits half a tooth opposite upGeom at -135 deg
  const stepWheel = (Math.PI * 2) / Z_WHEEL;
  const wheelRot = (Math.PI / 4 - Math.PI / 2) - posMod1(0.5 - fracUpAtWheel) * stepWheel;

  // Monolithic compound center gear: Z_PIN=10 (Stage 1) + solid middle collar + Z_WHEEL=26 (Stage 2)
  const pinGeom = buildGearGeometry(Z_PIN, GEAR_MOD, STAGE1_THICK, 4.1);
  pinGeom.rotateZ(pinRot);
  const wheelGeom = buildGearGeometry(Z_WHEEL, GEAR_MOD, STAGE2_THICK, 4.1);
  wheelGeom.rotateZ(wheelRot);
  wheelGeom.translate(0, 0, STAGE2_Z0 - STAGE1_Z0);
  const hubShape = ptsToShape(makeCirclePts(0, 0, 3.45, 24));
  hubShape.holes.push(makeCircleHole(0, 0, 2.08, 24));
  const hubGeom = extrudeFlat(hubShape, STAGE2_Z0 - STAGE1_Z0 - STAGE1_THICK + 0.16);
  hubGeom.translate(0, 0, STAGE1_THICK - 0.08);

  const downGeom = buildGearGeometry(Z_DOWN, GEAR_MOD, STAGE1_THICK, 4.1);
  downGeom.rotateZ(downRot);
  const upGeom = buildGearGeometry(Z_UP, GEAR_MOD, STAGE2_THICK, 4.1);
  upGeom.rotateZ(upRot);

  return [
    finalizeGear([pinGeom, hubGeom, wheelGeom], POS_GEAR_LARGE, STAGE1_Z0, 'large', Z_WHEEL),
    finalizeGear([upGeom], POS_GEAR_UP, STAGE2_Z0, 'up', Z_UP),
    finalizeGear([downGeom], POS_GEAR_DOWN, STAGE1_Z0, 'down', Z_DOWN),
  ];
}

// ============================================================================
// PART 7: V3 FLUSH-BACK KICKSTAND WITH RECESSED HINGE PIN (flat at Z=0!)
// ============================================================================
function buildKickstandMesh(mat: THREE.Material): THREE.Mesh {
  const geoms: THREE.BufferGeometry[] = [];
  const barW = 43.2; // Hairline 0.4mm seam inside 44x14mm back recess
  const barH = 13.2;
  const hw = barW / 2; // 21.6
  const hh = barH / 2; // 6.6
  const kr = 1.4;

  // Inner backing carrier (local z = -0.35 .. +0.70 -> world z = 0.55 .. 1.60)
  {
    const baseFace = ptsToShape(makeRoundedRectPts(barW, barH, kr, 0, 0, 4));
    const baseGeom = extrudeFlat(baseFace, 1.05);
    baseGeom.translate(0, 0, -0.35);
    geoms.push(buildNormalizedGeom(baseGeom));
    baseGeom.dispose();
  }

  // Outer flush face (local z = -0.90 .. -0.32 -> world z = 0.00 .. 0.58) with fingernail pull notch
  {
    const notchXMin = hw - 2.3;
    const notchY = 4.2;
    const s = new THREE.Shape();
    s.moveTo(-hw + kr, -hh);
    s.lineTo(hw - kr, -hh);
    s.absarc(hw - kr, -hh + kr, kr, -Math.PI / 2, 0, false);
    s.lineTo(hw, -notchY);
    s.lineTo(notchXMin, -notchY);
    s.lineTo(notchXMin, notchY);
    s.lineTo(hw, notchY);
    s.lineTo(hw, hh - kr);
    s.absarc(hw - kr, hh - kr, kr, 0, Math.PI / 2, false);
    s.lineTo(-hw + kr, hh);
    s.absarc(-hw + kr, hh - kr, kr, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -hh + kr);
    s.absarc(-hw + kr, -hh + kr, kr, Math.PI, Math.PI * 1.5, false);
    s.closePath();

    const outerGeom = extrudeFlat(s, 0.58);
    outerGeom.translate(0, 0, -0.9);
    geoms.push(buildNormalizedGeom(outerGeom));
    outerGeom.dispose();
  }

  // Inner grip ribs on pocket-facing side (local z = +0.65 .. +1.25 -> world z = 1.55 .. 2.15)
  for (let xx = -16.8; xx <= 16.9; xx += 2.4) {
    const rib = new THREE.BoxGeometry(1.25, 11.4, 0.6);
    rib.translate(xx, 0, 0.95);
    geoms.push(buildNormalizedGeom(rib));
    rib.dispose();
  }

  // Hinge pin recessed inward (r=1.1, length 13.4mm, local z=+0.45 -> world z = 0.25..2.45, NEVER below Z=0!)
  const pin = new THREE.CylinderGeometry(1.1, 1.1, 13.4, 16);
  pin.translate(-21.6, 0, 0.45);
  geoms.push(buildNormalizedGeom(pin));
  pin.dispose();

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

export function buildIphone16CaseModel(params: LampParameters): GeneratedArchiveModel {
  const tanMat = createPlasticMaterial('pla_desert_tan');
  const charcoalMat = createPlasticMaterial('pla_charcoal');
  const orangeMat = createPlasticMaterial('pla_safety_orange');

  const tol = params.clearanceToleranceMm ?? 0.25;
  const speed = params.printSpeedMmPerSec || 120;

  const rootGroup = new THREE.Group();
  rootGroup.name = 'iPhone16RetroGearCaseV3';

  const moduleGroups: Record<string, THREE.Group> = {};
  const moduleOffsets: Record<string, [number, number, number]> = {};
  const moduleStats: Record<string, ArchiveModuleStats> = {};

  const partsSpec: Array<{
    id: string;
    meshes: THREE.Mesh[];
    scadPos: readonly [number, number, number];
    explode: [number, number, number];
    preTransformed?: boolean;
  }> = [
    {
      id: 'part_1_main_case',
      meshes: [buildMainCaseMesh(tanMat, tol)],
      scadPos: [0, 0, 0] as const,
      explode: [0, 0, 0] as [number, number, number],
    },
    {
      id: 'part_2_shutter',
      meshes: [buildShutterMesh(charcoalMat)],
      scadPos: [16.4, CAM_Y, 0.0] as const,
      explode: [0, 0, 26] as [number, number, number],
    },
    {
      id: 'part_3_inner_plate',
      meshes: [buildInnerPlateMesh(charcoalMat)],
      scadPos: [0, 0, 4.45] as const,
      explode: [0, 0, -28] as [number, number, number],
    },
    {
      id: 'part_4_camera_bezel',
      meshes: [buildCameraBezelMesh(orangeMat)],
      scadPos: [CAM_X, CAM_Y, 3.45] as const,
      explode: [0, 0, -44] as [number, number, number],
    },
    {
      id: 'part_5_slider_button',
      meshes: [buildSliderButtonMesh(orangeMat)],
      scadPos: [0, 0, STAGE1_Z0] as const,
      explode: [-28, 0, 12] as [number, number, number],
    },
    {
      id: 'part_6_gears',
      meshes: buildGearsMeshes(orangeMat),
      scadPos: [0, 0, STAGE1_Z0] as const,
      explode: [0, 0, 18] as [number, number, number],
      preTransformed: true,
    },
    {
      id: 'part_7_kickstand',
      meshes: [buildKickstandMesh(tanMat)],
      scadPos: [0, -48.0, 0.9] as const,
      explode: [0, -18, 22] as [number, number, number],
    },
  ];

  // Rotate Y 180° so back face (SCAD Z=0) faces +Z camera, and center X/Z above Y=0 floor
  const orientMat4 = new THREE.Matrix4()
    .makeRotationY(Math.PI)
    .premultiply(new THREE.Matrix4().makeTranslation(0, CASE_H / 2, CASE_T / 2));

  for (const p of partsSpec) {
    const grp = new THREE.Group();
    grp.name = p.id;
    grp.userData.partId = p.id;

    for (const mesh of p.meshes) {
      if (!p.preTransformed) {
        mesh.geometry.translate(p.scadPos[0], p.scadPos[1], p.scadPos[2]);
        mesh.geometry.applyMatrix4(orientMat4);
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.partId = p.id;
      grp.add(mesh);
    }
    rootGroup.add(grp);

    moduleGroups[p.id] = grp;
    moduleOffsets[p.id] = p.explode;

    const diag = analyzeObject3DForPrint(grp, { checkManifold: false });
    const size = new THREE.Box3().setFromObject(grp).getSize(new THREE.Vector3());
    const speedMult = 0.3 + 0.7 * (120 / Math.max(40, speed));
    moduleStats[p.id] = {
      widthMm: Number(size.x.toFixed(1)),
      depthMm: Number(size.z.toFixed(1)),
      heightMm: Number(size.y.toFixed(1)),
      estimatedGrams: diag.estimatedFdmGrams,
      estimatedHours: Number(Math.max(0.15, (diag.estimatedFdmGrams / 16) * speedMult).toFixed(2)),
      triangleCount: diag.triangleCount,
    };
  }

  return {
    spec: IPHONE_16_CASE_SPEC,
    rootGroup,
    moduleGroups,
    moduleOffsets,
    moduleStats,
    hardwareMetrics: {
      socketHoleDiaMm: 0,
      collarOuterDiaMm: 0,
      collarHeightMm: 0,
      cableChannelMm: 0,
      mastHeightMm: 0,
      rearPortZMm: 0,
      cutoutApplied: false,
    },
    modelHeightMm: CASE_H,
    scaleFactor: 1.0,
  };
}

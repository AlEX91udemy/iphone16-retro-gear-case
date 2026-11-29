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
const BACK_THICK = 4.6; // 1.2mm back skin + 2.2mm gear pocket + 1.2mm inner pressure plate
const CASE_W = PHONE_W + WALL * 2; // 76.0 mm
const CASE_H = PHONE_H + WALL * 2; // 152.0 mm
const CASE_T = PHONE_T + BACK_THICK + 1.2; // 13.6 mm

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

// 3-Gear Kinematic Train (Module 0.8mm)
const GEAR_MOD = 0.8;
const GEAR_THICK = 2.0;
const CLEARANCE = 0.15;
const Z_SMALL = 12; // Upper & lower pinions
const Z_LARGE = 22; // Central idler gear

const R_SMALL = (GEAR_MOD * Z_SMALL) / 2; // 4.8 mm
const R_LARGE = (GEAR_MOD * Z_LARGE) / 2; // 8.8 mm
const DIST_SL = R_SMALL + R_LARGE + CLEARANCE; // 13.75 mm center distance

export const IPHONE_CASE_KINEMATICS = {
  sliderStrokeMm: 8.5, // Vertical thumb slider stroke (Y- down to open inside [-10.5..+7.5] slot)
  shutterStrokeMm: 43.2, // Full horizontal shutter travel (-X Three.js / +X SCAD) so beak & window open 100%
  rSmallMm: R_SMALL,
  rLargeMm: R_LARGE,
  gearRatioSmallToLarge: Z_SMALL / Z_LARGE,
} as const;

const DEG = Math.PI / 180;
const POS_GEAR_DOWN: readonly [number, number] = [22.0, 5.5];
const POS_GEAR_LARGE: readonly [number, number] = [
  POS_GEAR_DOWN[0] - DIST_SL * Math.cos(35 * DEG),
  POS_GEAR_DOWN[1] + DIST_SL * Math.sin(35 * DEG),
];
const POS_GEAR_UP: readonly [number, number] = [
  POS_GEAR_LARGE[0] + DIST_SL * Math.cos(55 * DEG),
  POS_GEAR_LARGE[1] + DIST_SL * Math.sin(55 * DEG),
];

// 3x M2 countersunk screw locations (1 top-left inside view, 2 bottom)
const SCREWS: ReadonlyArray<readonly [number, number]> = [
  [-28.0, 63.0],
  [-28.0, -64.0],
  [28.0, -64.0],
];

export const IPHONE_16_CASE_SPEC_ID = 'iphone-16-case';

export const IPHONE_16_CASE_SPEC: ConstructivismBuildingSpec = {
  id: IPHONE_16_CASE_SPEC_ID as unknown as ConstructivismBuildingSpec['id'],
  titleRu: 'Чехол iPhone 16 V2 — 1:1 Apple ADG + Механика (7 деталей)',
  shortTitleRu: 'Чехол iPhone 16',
  architectRu: 'Механика V2 + Apple ADG 1:1 (Z=22 + 2×Z=12 · m=0.8)',
  year: 'iPhone 16',
  city: '76×152×13.6 мм',
  categoryRu: 'Механический чехол',
  structuralFormulaRu:
    'Корпус Desert Tan 1:1 ADG + Шторка + Рамка пилюли 20.4×37.8 и вспышки Ø6.4 + 3 шестерни (Z=22 / 2×Z=12)',
  realDimensionsRu: 'iPhone 16 (71.6×147.6×7.8 мм, R12.5) · Чехол 76.0×152.0×13.6 мм · Apple ADG 1:1',
  baseUnitMm: 1,
  ledAnchorLocal: [0, 0, 0],
  modules: [
    {
      id: 'part_1_main_case',
      codeName: 'ДЕТ. 01',
      titleRu: 'Основной корпус с плоской крышкой 1:1 ADG (Desert Tan)',
      fileName: '01_iphone16_v2_main_case_desert_tan.stl',
      explodeOffsetMm: [0, 0, 0],
      materialType: 'shell',
      printOrientationRu: 'Плоской задней спинкой вниз на PEI-стол (слой 0.16–0.20 мм, 3+ периметра)',
      engineeringNotesRu:
        'Координаты вырезов строго 1:1 по Apple ADG: Action (34.08 мм), Vol+/− (48.23/62.43 мм), Power (55.33 мм), Camera Control (96.23 мм), USB-C + 3×Mic1 + 5×Speaker.',
      recommendedLayerHeightMm: 0.2,
      supportsRequired: false,
    },
    {
      id: 'part_2_shutter',
      codeName: 'ДЕТ. 02',
      titleRu: 'Выдвижная шторка с горизонтальной рейкой (Charcoal)',
      fileName: '02_iphone16_v2_camera_shutter_charcoal.stl',
      explodeOffsetMm: [0, 0, 26],
      materialType: 'accent',
      printOrientationRu: 'Ребристой поверхностью вверх (или на бок для чистоты зубьев рейки)',
      engineeringNotesRu:
        'Сдвижная шторка 42.5×41.2 мм с контуром под корпус, рифлением под палец и нижней рейкой 12 зубьев (m=0.8).',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_3_inner_plate',
      codeName: 'ДЕТ. 03',
      titleRu: 'Внутренняя прижимная Г-пластина (Charcoal)',
      fileName: '03_iphone16_v2_inner_plate_charcoal.stl',
      explodeOffsetMm: [0, 0, -28],
      materialType: 'accent',
      printOrientationRu: 'Плашмя на гладкий PEI-стол без поддержек (толщина 1.1 мм)',
      engineeringNotesRu:
        'Г-образная прижимная пластина (67×108 мм + верхняя планка под 3-й винт M2 [-28, 63]), 3 резьбовых отверстия Ø1.8 и окно подставки.',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_4_camera_bezel',
      codeName: 'ДЕТ. 04',
      titleRu: 'Вставка камер iPhone 16 под пилюлю и вспышку (Orange)',
      fileName: '04_iphone16_v2_camera_bezel_orange.stl',
      explodeOffsetMm: [0, 0, -44],
      materialType: 'accent',
      printOrientationRu: 'Плоским буртиком вниз на стол (слой 0.16 мм)',
      engineeringNotesRu:
        'Вставка 34.4×39.4 R7.5: точный овальный вырез 20.4×37.8 мм под подиум 2 камер + тыльный микрофон (13.62 мм от края) и окно вспышки Ø6.4 мм (30.01 мм от края).',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_5_slider_button',
      codeName: 'ДЕТ. 05',
      titleRu: 'Боковая кнопка-ползунок с рейкой (Orange)',
      fileName: '05_iphone16_v2_slider_button_orange.stl',
      explodeOffsetMm: [-28, 0, 12],
      materialType: 'accent',
      printOrientationRu: 'Плашмя на стол (100% заполнение для прочности перемычки)',
      engineeringNotesRu:
        'Клавиша-ползунок в зоне 22 мм между Power и Camera Control + вертикальная рейка 10 зубьев (m=0.8) к малой шестерне Z=12.',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
    {
      id: 'part_6_gears',
      codeName: 'ДЕТ. 06',
      titleRu: 'Комплект 3 шестерён: Z=22 + 2×Z=12 (Orange)',
      fileName: '06_iphone16_v2_gears_3x_orange.stl',
      explodeOffsetMm: [0, 0, 18],
      materialType: 'accent',
      printOrientationRu: 'Плашмя на стол, сопло 0.4 мм, скорость 60–80 мм/с для чётких зубьев',
      engineeringNotesRu:
        'Трёхшестерёнчатый редуктор V2: центральная Z=22 (Ø17.6 мм) и 2 малые Z=12 (Ø9.6 мм), m=0.8, толщина 2.0 мм, отверстие Ø4.1 мм.',
      recommendedLayerHeightMm: 0.12,
      supportsRequired: false,
    },
    {
      id: 'part_7_kickstand',
      codeName: 'ДЕТ. 07',
      titleRu: 'Откидная подставка с рифлением (Desert Tan)',
      fileName: '07_iphone16_v2_kickstand_desert_tan.stl',
      explodeOffsetMm: [0, -18, 22],
      materialType: 'shell',
      printOrientationRu: 'Плашмя на стол планкой вниз (100% заполнение шарнира)',
      engineeringNotesRu:
        'Откидная планка 42×12.5×1.8 мм с внешним рифлением и встроенной осью-шарниром Ø2.4×15 мм в нижней нише спинки.',
      recommendedLayerHeightMm: 0.16,
      supportsRequired: false,
    },
  ],
  joints: [
    {
      id: 'ip16_j1',
      code: 'МЕХАНИЗМ 1',
      titleRu: '3-шестерёнчатый редуктор шторки (ДЕТ.05 → 2×Z=12 + Z=22 → ДЕТ.02)',
      partLowerId: 'part_1_main_case',
      partUpperId: 'part_6_gears',
      partsConnectedRu: 'ДЕТ.05 (10T) ↔ ДЕТ.06 (Z=12 нижн. → Z=22 центр. → Z=12 верхн.) ↔ ДЕТ.02 (12T)',
      jointKind: 'pin_socket',
      jointTypeRu: 'Прямозубое зацепление m=0.8 · межосевое 13.75 мм · 3 штифта Ø3.8 (отв. Ø4.1)',
      nominalSizeMm: 'Зазор зубьев 0.15 мм · m=0.8 · толщина 2.0 мм',
      fixationMethodRu: 'Сухая посадка на 3 оси корпуса + прижим Г-пластиной ДЕТ.03',
      recommendedExploded: 0.6,
      recommendedCrossSection: false,
      stepsRu: [
        'Установите 3 шестерни ДЕТ.06 (большую Z=22 и две малые Z=12) на 3 оси Ø3.8 мм в плоской нише корпуса.',
        'Вставьте боковую кнопку-ползунок ДЕТ.05 в паз между Power и Camera Control до зацепления с Z=12.',
        'Заведите сдвижную шторку ДЕТ.02 в направляющий паз камер поверх верхней малой шестерни Z=12.',
      ],
    },
    {
      id: 'ip16_j2',
      code: 'МЕХАНИЗМ 2',
      titleRu: 'Крепление Г-пластины (ДЕТ.03) и подставки (ДЕТ.07) на 3 винта M2',
      partLowerId: 'part_1_main_case',
      partUpperId: 'part_3_inner_plate',
      partsConnectedRu: 'ДЕТ.01 (3 потая M2) ↔ ДЕТ.03 (Г-пластина 1.1 мм) + ДЕТ.07 (Подставка)',
      jointKind: 'lip_groove',
      jointTypeRu: '3 потайных отверстия Ø4.2→Ø2.2 мм в спинке + резьбовые отв. Ø1.8 мм в Г-пластине',
      nominalSizeMm: '3× винта M2×4 мм (потай) + шарнир Ø2.4 мм',
      fixationMethodRu: 'Вкручивание 3 винтов M2 заподлицо со спинкой; подставка зажимается пластиной',
      recommendedExploded: 0.75,
      recommendedCrossSection: false,
      stepsRu: [
        'Уложите рифлёную подставку ДЕТ.07 шарниром в нижний вырез плоской спинки.',
        'Вставьте оранжевую рамку камер ДЕТ.04 с вырезом под пилюлю и вспышку изнутри корпуса.',
        'Уложите Г-пластину ДЕТ.03 и притяните 3 потайными винтами M2 с обратной стороны корпуса.',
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
  const x0 = -6.2 + dxOffset;
  const x1 = -1.7 + dxOffset;
  const x2 = -1.7 + dxOffset;
  const x3 = -9.2 + dxOffset;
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

  for (let i = teeth - 1; i >= 0; i--) {
    const cx = i * pitch + pitch / 2;
    const xRRoot = cx + mod * 0.84;
    const xRTip = cx + mod * 0.46;
    const xLTip = cx - mod * 0.46;
    const xLRoot = cx - mod * 0.84;
    const yTip = baseW + mod * 1.55;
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

  // Hourglass double-triangle inspection windows over gear mesh (crisp diagonal bridge per photo reference)
  const upperTriHolePts = makeRoundedPolygonPts(
    [
      [-5.2, 4.4],
      [5.8, 4.4],
      [-2.8, -4.0],
    ],
    1.15,
    14.6,
    17.8,
    5
  );
  const lowerTriHolePts = makeRoundedPolygonPts(
    [
      [-5.8, -4.4],
      [5.2, -4.4],
      [2.8, 4.0],
    ],
    1.15,
    16.4,
    11.4,
    5
  );

  // Rounded squircle camera/shutter opening (35.6 x 40.6 mm R11.4 centered at [CAM_X=15.9, CAM_Y=51.32])
  // -> x=[-1.9..33.7], y=[31.02..71.62]
  const camW = 35.6;
  const camH = 40.6;
  const camR = 11.4;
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
  // byMax = 30.1 seals the interior floor beside the camera window solid Desert Tan at z=4.65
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

  // Slider slot on +X (in the 20.7mm clear zone between Camera Control -11.9 and Power +8.8)
  const sliderSlotMin = -10.5;
  const sliderSlotMax = 7.5;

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

  // --- Layer 2: Gear Bay + Top Channel + Shutter Guide Recesses + Right Slider Slot (z = 1.25 .. 4.65) ---
  // 2a (z = 1.25 .. 1.38): Outer S-curved shutter recess open, slider closed
  // 2b (z = 1.33 .. 1.72): Outer S-curved shutter recess open + slider slot [-10.5..7.5] open
  const buildShutterGuideBand = (z0: number, z1: number, entryY: number) => {
    const arcCy = hh - rOut;
    const arcCx = hw - rOut;
    const dyArc = Math.max(0, shutOutYMax - arcCy);
    const xAtYMax = arcCx + Math.sqrt(Math.max(0, rOut * rOut - dyArc * dyArc));
    const aExit = Math.atan2(dyArc, xAtYMax - arcCx);

    const s = new THREE.Shape();
    s.moveTo(hw, entryY);
    s.lineTo(bxMax, entryY);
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
    s.lineTo(-9.65, byMax);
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

    const g = extrudeFlat(s, z1 - z0);
    g.translate(0, 0, z0);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  };

  buildShutterGuideBand(1.25, 1.38, shutOutYMin);
  buildShutterGuideBand(1.33, 1.72, sliderSlotMin);

  // Side wall bridge pillars along +X:
  // p1 (z=1.28..1.76): separates slider top (+7.5) from shutter slot (+30.2)
  // p2 (z=1.68..3.56): separates slider top (+7.5) from rack pass-through (+28.4)
  {
    const pillW = hw - bxMax; // 4.2 mm
    const p1 = new THREE.BoxGeometry(pillW, shutOutYMin - sliderSlotMax, 1.76 - 1.28);
    p1.translate(bxMax + pillW / 2, sliderSlotMax + (shutOutYMin - sliderSlotMax) / 2, (1.28 + 1.76) / 2);
    geoms.push(buildNormalizedGeom(p1));
    p1.dispose();

    const rackSlotBot = 28.4;
    const p2 = new THREE.BoxGeometry(pillW, rackSlotBot - sliderSlotMax, 3.56 - 1.68);
    p2.translate(bxMax + pillW / 2, sliderSlotMax + (rackSlotBot - sliderSlotMax) / 2, (1.68 + 3.56) / 2);
    geoms.push(buildNormalizedGeom(p2));
    p2.dispose();
  }

  // 2c+2d (z = 1.68 .. 3.55): Inner rack pass-through slit (y=28.4..31.3) + CameraWindow + slider slot open,
  // while +X outer case wall above y=31.3 stays closed & solid (matches clean 1.7mm side slot silhouette!)
  {
    const rackSlotTop = 31.3;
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
    s.lineTo(camXMin + camR, byMax);
    const pushCamArc = (cx: number, cy: number, a0: number, a1: number, segs = 8) => {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (i / segs) * (a1 - a0);
        s.lineTo(cx + Math.cos(a) * camR, cy + Math.sin(a) * camR);
      }
    };
    s.lineTo(camXMin + camR, camYMin);
    pushCamArc(camXMin + camR, camYMin + camR, -Math.PI / 2, -Math.PI);
    pushCamArc(camXMin + camR, camYMax - camR, Math.PI, Math.PI / 2);
    pushCamArc(camXMax - camR, camYMax - camR, Math.PI / 2, 0);
    pushCamArc(camXMax - camR, camYMin + camR, 0, aWinStart, 4);
    s.lineTo(hw, rackSlotTop);
    s.closePath();

    const g = extrudeFlat(s, 3.55 - 1.68);
    g.translate(0, 0, 1.68);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // 2e: z = 3.50 .. 4.65 -> Closed perimeter with two disjoint clean holes:
  // (1) GearBay (y <= 30.1) + TopLeftChannel, (2) CameraWindow (y = 31.02..71.62)
  // -> Entire interior floor left of camera window is 100% solid Desert Tan!
  {
    const s = ptsToShape(outerPts);
    s.holes.push(ptsToHole(buildClosedGearChannelPts()));
    s.holes.push(ptsToHole(makeRoundedRectPts(camW, camH, camR, CAM_X, CAM_Y, 10)));
    const g = extrudeFlat(s, 4.65 - 3.5);
    g.translate(0, 0, 3.5);
    geoms.push(buildNormalizedGeom(g));
    g.dispose();
  }

  // --- Layer 3: Phone Perimeter Walls (z = 4.60 .. 12.45) with EXACT Apple ADG 1:1 OVAL Cutouts ---
  // Midline of iPhone 16 (7.81mm thick) sits at Z = BACK_THICK + PHONE_T / 2 = 8.50 mm
  const phoneClear = Math.max(0.15, Math.min(0.6, tol * 0.8)) * 2;
  const iW = PHONE_W + phoneClear;
  const iH = PHONE_H + phoneClear;
  const sideWallThick = (CASE_W - iW) / 2;
  const botWallThick = (CASE_H - iH) / 2;
  const zBand0 = 4.6;
  const zBand1 = 12.45;
  const zBandH = zBand1 - zBand0;

  // Main continuous frame with open bays along the 3 straight wall panels holding oval cutouts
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

  // Helper: extrude a wall panel with true rounded oval/stadium cutouts in its 2D plane (U, Z)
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
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 34.08, 8.5, 8.3, 4.4, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 48.23, 8.5, 12.6, 4.4, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 62.43, 8.5, 12.6, 4.4, 10)));
    const g = extrudeFlat(s, sideWallThick);
    // Shape (Y, Z) extruded along +Z_local -> rotateY(+PI/2) puts local Z -> +X, local X -> -Z? Check axis:
    // Better: rotateX(-PI/2)? No: map (u, v, extrudeDepth) -> (x = -hw + w_depth, y = u, z = v):
    // Matrix columns: basisX=(0, 1, 0), basisY=(0, 0, 1), basisZ=(1, 0, 0) -> det = +1 (keeps CCW outward!)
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
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 55.33, 8.5, 19.3, 4.4, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(73.82 - 96.23, 8.5, 22.6, 5.8, 12)));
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

  // Bottom flank (-Y SCAD): Mic1 x=-13.81 (6.8x3.0 R1.5), USB-C x=0 (12.6x6.6 R3.25), Speaker x=+16.06 (11.4x3.0 R1.5)
  {
    const u0 = botBayMin - overlapEnd;
    const u1 = botBayMax + overlapEnd;
    const s = ptsToShape([
      [u0, zBand0],
      [u1, zBand0],
      [u1, zBand1],
      [u0, zBand1],
    ]);
    s.holes.push(ptsToHole(makeHorizontalPillPts(-13.81, 8.5, 6.8, 3.0, 10)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(0.0, 8.5, 13.2, 6.8, 12)));
    s.holes.push(ptsToHole(makeHorizontalPillPts(16.06, 8.5, 11.4, 3.0, 10)));
    const g = extrudeFlat(s, botWallThick);
    // Map Shape (X, Z) extruded along +Y (rotateX(-PI/2)): basisX=(1,0,0), basisY=(0,0,1), basisZ=(0,-1,0) -> det = +1!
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
  void zBandH;

  // --- Layer 4: 45° Chamfered Front Screen Retaining Lip (z = 12.40 .. 13.60) ---
  // Active OLED is 65.08 x 141.09 mm; 68.6 x 144.6 opening clears active area + cover glass bevel cleanly
  {
    const frontOuter0 = makeRoundedRectPts(CASE_W, CASE_H, rOut, 0, 0, 12);
    const frontOuter1 = makeRoundedRectPts(CASE_W - 2.2, CASE_H - 2.2, rOut - 1.1, 0, 0, 12);
    const screenHoleCCW = makeRoundedRectPts(PHONE_W - 3.0, PHONE_H - 3.0, CORNER_R - 1.5, 0, 0, 12);
    geoms.push(buildChamferedSlabGeom(frontOuter0, frontOuter1, [screenHoleCCW], 12.4, 13.6));
  }

  // --- 3 Internal Gear Shafts (Ø3.8 mm, h=2.1 at z=1.22..3.32) ---
  for (const [px, py] of [POS_GEAR_DOWN, POS_GEAR_LARGE, POS_GEAR_UP] as const) {
    const pin = new THREE.CylinderGeometry(1.9, 1.9, 2.1, 20);
    pin.rotateX(Math.PI / 2);
    pin.translate(px, py, 1.22 + 1.05);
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

  // Horizontal 11-tooth drive rack strictly within world X in [-8.4..+19.25] so teeth never stick out under curved +X corner when open
  const rackGeom = buildGearRackGeometry(11, GEAR_MOD, GEAR_THICK, 1.65);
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
  normRack.translate(-24.8, -hh + 0.22, 1.3);
  geoms.push(normRack);

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

// ============================================================================
// PART 3: V2 L-SHAPED INNER PRESSURE PLATE (stops at y=+29.8 inside GearBay + [-33,20] strap)
// ============================================================================
function buildInnerPlateMesh(mat: THREE.Material): THREE.Mesh {
  const pw = 67.0;
  const ph = 97.2;
  const cy = -18.8; // yMin = -67.4, yMax = +29.8 (fits strictly inside GearBay [-67.8..+30.1])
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
    s.holes.push(makeCircleHole(sx, sy, 0.9, 18));
  }
  s.holes.push(makeRectHole(0, -48, 44, 14));

  const geom = extrudeFlat(s, 1.1);
  const mesh = new THREE.Mesh(buildNormalizedGeom(geom), mat);
  geom.dispose();
  return mesh;
}

// ============================================================================
// PART 4: V2 1:1 APPLE ADG ROUNDED CAMERA BEZEL (35.4 x 40.0 R11.25, 2.2mm thick, Pill + Flash)
// ============================================================================
function buildCameraBezelMesh(mat: THREE.Material): THREE.Mesh {
  const shape = ptsToShape(makeRoundedRectPts(35.4, 40.0, 11.25, 0, 0, 10));
  // Pill cutout matches Apple DETAIL D raised plateau (19.66x37.03) + 0.37mm clearance + rear mic (20.54, 22.48)
  shape.holes.push(
    ptsToHole(makeVerticalPillPts(PILL_CENTER_X - CAM_X, 0, PILL_CUTOUT_W, PILL_CUTOUT_H, 14))
  );
  // Flash keepout cutout at exact Apple coordinate (30.01mm from edge, 22.48mm from top)
  shape.holes.push(makeCircleHole(FLASH_X - CAM_X, FLASH_Y - CAM_Y, FLASH_CUTOUT_D / 2, 20));
  const geom = extrudeFlat(shape, 2.2);
  const mesh = new THREE.Mesh(buildNormalizedGeom(geom), mat);
  geom.dispose();
  return mesh;
}

// ============================================================================
// PART 5: V2 ERGONOMIC CHAMFERED SLIDER BUTTON + 10-TOOTH VERTICAL RACK
// ============================================================================
function buildSliderButtonMesh(mat: THREE.Material): THREE.Mesh {
  // Centered around scadPos = [27.5, -1.5, 1.3] inside the [-10.5 .. +7.5] slot:
  // Ergonomic thumb knob [8.0..13.8, -0.3..+8.8] with beveled top cap + grip grooves,
  // arm [3.5..8.0, 1.0..+7.0], vertical 10-tooth rack y = -6.0 .. +19.13 meshing POS_GEAR_DOWN [22.0, +5.5]
  const pitch = Math.PI * GEAR_MOD;
  const y0 = -6.0;
  const rackTop = y0 + 10 * pitch; // +19.133
  const kr = 1.6;
  const geoms: THREE.BufferGeometry[] = [];

  const shape = new THREE.Shape();
  shape.moveTo(3.5, 1.0);
  shape.lineTo(8.0, 1.0);
  shape.lineTo(8.0, 0.2);
  shape.lineTo(13.6 - kr, -0.2);
  shape.absarc(13.6 - kr, -0.2 + kr, kr, -Math.PI / 2, 0, false);
  shape.lineTo(13.6, 8.7 - kr);
  shape.absarc(13.6 - kr, 8.7 - kr, kr, 0, Math.PI / 2, false);
  shape.lineTo(8.0, 8.3);
  shape.lineTo(8.0, 7.0);
  shape.lineTo(3.5, 7.0);
  shape.lineTo(3.5, rackTop);
  shape.lineTo(0.5, rackTop);

  for (let i = 9; i >= 0; i--) {
    const cy = y0 + i * pitch + pitch / 2;
    const xTip = 0.5 - GEAR_MOD * 1.55;
    shape.lineTo(0.5, Math.min(rackTop, cy + GEAR_MOD * 0.84));
    shape.lineTo(xTip, cy + GEAR_MOD * 0.46);
    shape.lineTo(xTip, cy - GEAR_MOD * 0.46);
    shape.lineTo(0.5, Math.max(y0, cy - GEAR_MOD * 0.84));
  }

  shape.lineTo(0.5, y0);
  shape.lineTo(3.5, y0);
  shape.closePath();

  const bodyGeom = extrudeFlat(shape, GEAR_THICK);
  geoms.push(buildNormalizedGeom(bodyGeom));
  bodyGeom.dispose();

  // Tactile thumb grip ribs on outer +X edge (y = 2.4 & y = 6.1, protruding 0.35mm cleanly)
  for (const gy of [2.4, 6.1]) {
    const ridge = new THREE.BoxGeometry(0.42, 0.85, 1.6);
    ridge.translate(13.68, gy, 1.0);
    geoms.push(buildNormalizedGeom(ridge));
    ridge.dispose();
  }

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return new THREE.Mesh(merged || new THREE.BoxGeometry(1, 1, 1), mat);
}

// ============================================================================
// PART 6: V2 3-GEAR SET (Individual pivot meshes: Z=22 + Upper Z=12 + Lower Z=12)
// ============================================================================
function buildGearsMeshes(mat: THREE.Material): THREE.Mesh[] {
  const orientRot = new THREE.Matrix4().makeRotationY(Math.PI);
  const makeCenteredGearMesh = (
    teeth: number,
    phaseRotZ: number,
    scadXY: readonly [number, number],
    role: 'large' | 'up' | 'down'
  ) => {
    const raw = buildGearGeometry(teeth, GEAR_MOD, GEAR_THICK, 4.1);
    raw.rotateZ(phaseRotZ);
    const g = buildNormalizedGeom(raw);
    raw.dispose();
    g.applyMatrix4(orientRot);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();

    const mesh = new THREE.Mesh(g, mat);
    mesh.name = `gear_${role}`;
    mesh.position.set(-scadXY[0], scadXY[1] + CASE_H / 2, CASE_T / 2 - 1.3);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.partId = 'part_6_gears';
    mesh.userData.gearRole = role;
    mesh.userData.gearTeeth = teeth;
    return mesh;
  };

  return [
    makeCenteredGearMesh(Z_LARGE, 0, POS_GEAR_LARGE, 'large'),
    makeCenteredGearMesh(Z_SMALL, Math.PI / Z_SMALL, POS_GEAR_UP, 'up'),
    makeCenteredGearMesh(Z_SMALL, Math.PI / Z_SMALL, POS_GEAR_DOWN, 'down'),
  ];
}

// ============================================================================
// PART 7: V2 FLUSH-BACK KICKSTAND WITH FINGER PULL NOTCH & INNER RIBS
// ============================================================================
function buildKickstandMesh(mat: THREE.Material): THREE.Mesh {
  const geoms: THREE.BufferGeometry[] = [];
  const barW = 43.2; // Hairline 0.4mm seam inside 44x14mm back recess
  const barH = 13.2;
  const hw = barW / 2; // 21.6
  const hh = barH / 2; // 6.6
  const kr = 1.4;

  // Inner flush backing carrier (z = -0.35 .. +0.18) visible inside fingernail notch
  {
    const baseFace = ptsToShape(makeRoundedRectPts(barW, barH, kr, 0, 0, 4));
    const baseGeom = extrudeFlat(baseFace, 0.53);
    baseGeom.translate(0, 0, -0.35);
    geoms.push(buildNormalizedGeom(baseGeom));
    baseGeom.dispose();
  }

  // Outer flush face (z = -0.90 .. -0.32) with signature fingernail pull slot at free +X SCAD end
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

  // Inner grip ribs on pocket-facing side (z = +0.12 .. +0.90) visible when kickstand is opened
  for (let xx = -16.8; xx <= 16.9; xx += 2.4) {
    const rib = new THREE.BoxGeometry(1.25, 11.4, 0.8);
    rib.translate(xx, 0, 0.52);
    geoms.push(buildNormalizedGeom(rib));
    rib.dispose();
  }

  const pin = new THREE.CylinderGeometry(1.2, 1.2, 15.0, 16);
  pin.translate(-21.6, 0, 0);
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
  rootGroup.name = 'iPhone16RetroGearCaseV2';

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
      scadPos: [16.4, CAM_Y, 0.1] as const,
      explode: [0, 0, 26] as [number, number, number],
    },
    {
      id: 'part_3_inner_plate',
      meshes: [buildInnerPlateMesh(charcoalMat)],
      scadPos: [0, 0, 3.4] as const,
      explode: [0, 0, -28] as [number, number, number],
    },
    {
      id: 'part_4_camera_bezel',
      meshes: [buildCameraBezelMesh(orangeMat)],
      scadPos: [CAM_X, CAM_Y, 2.4] as const,
      explode: [0, 0, -44] as [number, number, number],
    },
    {
      id: 'part_5_slider_button',
      meshes: [buildSliderButtonMesh(orangeMat)],
      scadPos: [27.5, -1.5, 1.3] as const,
      explode: [-28, 0, 12] as [number, number, number],
    },
    {
      id: 'part_6_gears',
      meshes: buildGearsMeshes(orangeMat),
      scadPos: [0, 0, 1.3] as const,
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

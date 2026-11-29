import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  IPHONE_16_CASE_SPEC,
  IPHONE_CASE_KINEMATICS,
  buildIphone16CaseModel,
} from './iphoneCaseGeometry';
import { analyzeObject3DForPrint } from './printDiagnostics';
import { buildBinaryStlFromObject3D } from './stlExporter';
import { buildMultiColor3mfFromObject3D } from './threemfExporter';

test('iPhone 16 Retro Mechanical Gear Case V2 builds 7 watertight manifold parts, exact 1:1 Apple ADG clearances, and STL/3MF export', () => {
  const built = buildIphone16CaseModel({
    clearanceToleranceMm: 0.25,
    printSpeedMmPerSec: 120,
  });

  assert.equal(IPHONE_16_CASE_SPEC.modules.length, 7);
  for (const mod of IPHONE_16_CASE_SPEC.modules) {
    const grp = built.moduleGroups[mod.id];
    assert.ok(grp, `Missing module group ${mod.id}`);
    const diag = analyzeObject3DForPrint(grp, { checkManifold: true });
    assert.equal(diag.openEdges, 0, `${mod.id} must have 0 open edges`);
    assert.equal(diag.nonManifoldEdges, 0, `${mod.id} must have 0 non-manifold edges`);
    assert.equal(diag.isWatertight, true, `${mod.id} must be watertight manifold`);
  }

  assert.equal(built.moduleStats.part_1_main_case.widthMm, 76);
  assert.equal(built.moduleStats.part_1_main_case.heightMm, 152);
  assert.equal(built.moduleStats.part_1_main_case.depthMm, 13.6);
  assert.equal(built.moduleStats.part_2_shutter.widthMm, 46.9);
  assert.equal(built.moduleStats.part_3_inner_plate.widthMm, 67);
  assert.equal(built.moduleStats.part_4_camera_bezel.widthMm, 35.4);
  assert.equal(built.moduleStats.part_4_camera_bezel.heightMm, 40);
  assert.equal(built.moduleGroups.part_6_gears.children.length, 3, 'Expected 3 independent rotating gear meshes');
  assert.deepEqual(
    built.moduleGroups.part_6_gears.children.map((c) => c.userData.gearRole),
    ['large', 'up', 'down']
  );

  // 1:1 Apple ADG FULL-PERIMETER raycast audit with open shutter (SCAD -> Three.js transform)
  const checkBoxClear = (
    name: string,
    originPts: Array<[number, number, number]>,
    scadDir: [number, number, number],
    targets: THREE.Object3D[]
  ) => {
    const d = new THREE.Vector3(-scadDir[0], scadDir[1], -scadDir[2]).normalize();
    for (const pt of originPts) {
      const o = new THREE.Vector3(-pt[0], pt[1] + 76, 6.8 - pt[2]);
      const rc = new THREE.Raycaster(o, d, 0, 12);
      const hits = rc.intersectObjects(targets, true);
      assert.equal(hits.length, 0, `${name} obstructed at SCAD (${pt.join(', ')})`);
    }
  };

  const sideGrid = (x: number, y0: number, y1: number, z0: number, z1: number) => {
    const pts: Array<[number, number, number]> = [];
    for (const y of [y0, (y0 + y1) / 2, y1]) {
      for (const z of [z0, (z0 + z1) / 2, z1]) pts.push([x, y, z]);
    }
    return pts;
  };
  const botGrid = (x0: number, x1: number, z0: number, z1: number) => {
    const pts: Array<[number, number, number]> = [];
    for (const x of [x0, (x0 + x1) / 2, x1]) {
      for (const z of [z0, (z0 + z1) / 2, z1]) pts.push([x, -73, z]);
    }
    return pts;
  };
  const circleGrid = (cx: number, cy: number, r: number, z: number) => {
    const pts: Array<[number, number, number]> = [[cx, cy, z]];
    for (let a = 0; a < 8; a++) {
      pts.push([cx + r * Math.cos((a * Math.PI) / 4), cy + r * Math.sin((a * Math.PI) / 4), z]);
    }
    return pts;
  };

  built.moduleGroups.part_2_shutter.position.x -= IPHONE_CASE_KINEMATICS.shutterStrokeMm;
  built.rootGroup.updateMatrixWorld(true);
  const openCheckTargets = [
    built.moduleGroups.part_1_main_case,
    built.moduleGroups.part_2_shutter,
    built.moduleGroups.part_3_inner_plate,
    built.moduleGroups.part_4_camera_bezel,
  ];

  // Left flank (-X SCAD): Action 34.08, Vol+ 48.23, Vol- 62.43
  checkBoxClear('Action button', sideGrid(-35, 73.82 - 34.08 - 3.45, 73.82 - 34.08 + 3.45, 7.18, 9.84), [-1, 0, 0], openCheckTargets);
  checkBoxClear('Volume +', sideGrid(-35, 73.82 - 48.23 - 5.6, 73.82 - 48.23 + 5.6, 7.18, 9.84), [-1, 0, 0], openCheckTargets);
  checkBoxClear('Volume -', sideGrid(-35, 73.82 - 62.43 - 5.6, 73.82 - 62.43 + 5.6, 7.18, 9.84), [-1, 0, 0], openCheckTargets);
  // Right flank (+X SCAD): Power 55.33, Camera Control 96.23
  checkBoxClear('Side (Power) button', sideGrid(35, 73.82 - 55.33 - 8.85, 73.82 - 55.33 + 8.85, 7.18, 9.84), [1, 0, 0], openCheckTargets);
  checkBoxClear('Camera Control button', sideGrid(35, 73.82 - 96.23 - 8.55, 73.82 - 96.23 + 8.55, 6.99, 10.02), [1, 0, 0], openCheckTargets);
  // Bottom (-Y SCAD): USB-C stadium keepout, Bottom Mic 1, Bottom Speaker
  const usbcPillPts: Array<[number, number, number]> = [[0, -73, 8.5]];
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    const cx = Math.cos(ang) >= 0 ? 2.97 : -2.97;
    usbcPillPts.push([cx + 3.25 * Math.cos(ang), -73, 8.5 + 3.25 * Math.sin(ang)]);
  }
  checkBoxClear('USB-C Keepout (2x R3.25)', usbcPillPts, [0, -1, 0], openCheckTargets);
  checkBoxClear('Bottom Mic 1', botGrid(-16.74, -10.88, 7.83, 9.18), [0, -1, 0], openCheckTargets);
  checkBoxClear('Bottom Speaker', botGrid(10.88, 21.25, 7.83, 9.18), [0, -1, 0], openCheckTargets);
  // Rear Camera Plateau + Lenses + Flash
  checkBoxClear('Rear Camera 1 Ø16', circleGrid(22.19, 60.2, 8.0, 4.7), [0, 0, -1], openCheckTargets);
  checkBoxClear('Rear Camera 2 Ø16', circleGrid(22.19, 42.48, 8.0, 4.7), [0, 0, -1], openCheckTargets);
  checkBoxClear('Rear Plateau Pill', [[22.19, 69.8, 4.7], [22.19, 32.8, 4.7], [12.36, 51.34, 4.7], [32.02, 51.34, 4.7], [15.27, 51.34, 4.7]], [0, 0, -1], openCheckTargets);
  checkBoxClear('Rear Flash Ø6.28', circleGrid(5.8, 51.34, 3.14, 4.7), [0, 0, -1], openCheckTargets);

  built.moduleGroups.part_2_shutter.position.x += IPHONE_CASE_KINEMATICS.shutterStrokeMm;
  built.rootGroup.updateMatrixWorld(true);

  const mf = buildMultiColor3mfFromObject3D(built.rootGroup, {
    modelTitle: IPHONE_16_CASE_SPEC.titleRu,
  });
  assert.equal(mf.materialsUsed.length, 3, 'Expected 3 plastics: Desert Tan, Charcoal, Orange');
  const stlMain = buildBinaryStlFromObject3D(built.moduleGroups.part_1_main_case);
  assert.ok(stlMain.buffer.byteLength > 84);
});

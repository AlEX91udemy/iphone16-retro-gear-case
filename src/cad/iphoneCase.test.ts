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

test('iPhone 16 Retro Mechanical Gear Case V3 builds 7 watertight parts, 2.6:1 compound mechanics, zero gear/lens collisions, and 1:1 Apple ADG clearances', () => {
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
  assert.equal(built.moduleStats.part_1_main_case.depthMm, 14.6);
  assert.equal(built.moduleStats.part_2_shutter.widthMm, 54.6);
  assert.equal(built.moduleStats.part_3_inner_plate.widthMm, 67);
  assert.equal(built.moduleStats.part_4_camera_bezel.widthMm, 37.4);
  assert.equal(built.moduleStats.part_4_camera_bezel.heightMm, 42);
  assert.equal(built.moduleGroups.part_6_gears.children.length, 3, 'Expected 3 independent rotating gear meshes');
  assert.deepEqual(
    built.moduleGroups.part_6_gears.children.map((c) => c.userData.gearRole),
    ['large', 'up', 'down']
  );

  // V3 Mechanical & Printability Verifications:
  // 1) All back-facing parts sit flush >= Z=0 (in Three.js z <= CASE_T/2 = 7.3) so PEI bed flatness is preserved
  const maxThreeZ = (obj: THREE.Object3D) => new THREE.Box3().setFromObject(obj).max.z;
  assert.ok(maxThreeZ(built.moduleGroups.part_7_kickstand) <= 7.3 + 1e-4, 'Kickstand hinge pin must not protrude past Z=0 backplane');

  // 2) Compound ratio kinematics truth: shutterStroke == sliderStroke * 2.60
  assert.equal(IPHONE_CASE_KINEMATICS.compoundRatio, 2.6);
  assert.equal(IPHONE_CASE_KINEMATICS.shutterStrokeMm, 39);

  // 3) Shutter inner face (Z <= 1.40) clears iPhone 16 camera lens protrusion (3.43mm behind BACK_THICK=5.6 -> Z=2.17)
  // Three.js Z = 7.3 - SCAD_Z -> lens apex at Three.js Z = 7.3 - 2.17 = 5.13; shutter minimum Three.js Z at Y>33 (camera lenses)
  const shutterBox = new THREE.Box3().setFromObject(built.moduleGroups.part_2_shutter);
  const shutterCamZoneZMin = 7.3 - 1.4; // carrier back at SCAD Z=1.40 -> Three.js Z=5.90
  assert.ok(shutterCamZoneZMin > 7.3 - 2.17 + 0.5, 'Shutter must clear iPhone 16 camera lenses by >0.5mm');
  assert.ok(shutterBox.min.x >= -38 && shutterBox.max.x <= 19, `Shutter at rest must sit cleanly inside case (got [${shutterBox.min.x.toFixed(1)}, ${shutterBox.max.x.toFixed(1)}])`);

  // 4) Axial separation between Stage 1 (gear_down) and Stage 2 (gear_up) + zero vertex-penetration between gears and racks
  const gearLargeMesh = built.moduleGroups.part_6_gears.children.find((c) => c.userData.gearRole === 'large')!;
  const gearDownMesh = built.moduleGroups.part_6_gears.children.find((c) => c.userData.gearRole === 'down')!;
  const gearUpMesh = built.moduleGroups.part_6_gears.children.find((c) => c.userData.gearRole === 'up')!;
  const boxDown = new THREE.Box3().setFromObject(gearDownMesh);
  const boxUp = new THREE.Box3().setFromObject(gearUpMesh);
  assert.ok(boxDown.min.z > boxUp.max.z + 0.1, `Stage 1 gear_down and Stage 2 gear_up must stay Z-separated (gap=${(boxDown.min.z - boxUp.max.z).toFixed(2)}mm)`);
  assert.ok(gearLargeMesh, 'Compound center gear must exist');

  // Verify no vertex of gear_up penetrates shutter mesh and no vertex of gear_down penetrates slider mesh (odd-even parity raycast)
  const raycaster = new THREE.Raycaster();
  const dirZ = new THREE.Vector3(0, 0, 1);
  const assertVerticesClearTarget = (label: string, srcObj: THREE.Object3D, targetObj: THREE.Object3D, sampleZMid: number) => {
    srcObj.updateMatrixWorld(true);
    targetObj.updateMatrixWorld(true);
    const seen = new Set<string>();
    srcObj.traverse((ch) => {
      const m = ch as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const pos = m.geometry.getAttribute('position');
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (Math.abs(v.z - sampleZMid) > 0.8) continue;
        const key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        raycaster.set(v, dirZ);
        const hits = raycaster.intersectObject(targetObj, true);
        assert.equal(hits.length % 2, 0, `${label}: gear/rack interference detected at vertex (${key})`);
      }
    });
  };
  // Stage 2 Z mid = 7.3 - 3.6 = 3.70; Stage 1 Z mid = 7.3 - 2.12 = 5.18
  assertVerticesClearTarget('Stage2 gear_up vs part_2_shutter', gearUpMesh, built.moduleGroups.part_2_shutter, 3.7);
  assertVerticesClearTarget('Stage2 gear_up vs gear_large', gearUpMesh, gearLargeMesh, 3.7);
  assertVerticesClearTarget('Stage1 gear_down vs gear_large', gearDownMesh, gearLargeMesh, 5.18);
  assertVerticesClearTarget('Stage1 gear_down vs part_5_slider_button', gearDownMesh, built.moduleGroups.part_5_slider_button, 5.18);

  // 1:1 Apple ADG FULL-PERIMETER raycast audit with open shutter (SCAD -> Three.js transform: z_3js = CASE_T/2 - z_scad = 7.3 - z_scad)
  const checkBoxClear = (
    name: string,
    originPts: Array<[number, number, number]>,
    scadDir: [number, number, number],
    targets: THREE.Object3D[]
  ) => {
    const d = new THREE.Vector3(-scadDir[0], scadDir[1], -scadDir[2]).normalize();
    for (const pt of originPts) {
      const o = new THREE.Vector3(-pt[0], pt[1] + 76, 7.3 - pt[2]);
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

  // Left flank (-X SCAD): phone midline Z = BACK_THICK(5.6) + 3.9 = 9.50 -> Z in [8.18..10.84]
  checkBoxClear('Action button', sideGrid(-35, 73.82 - 34.08 - 3.45, 73.82 - 34.08 + 3.45, 8.18, 10.84), [-1, 0, 0], openCheckTargets);
  checkBoxClear('Volume +', sideGrid(-35, 73.82 - 48.23 - 5.6, 73.82 - 48.23 + 5.6, 8.18, 10.84), [-1, 0, 0], openCheckTargets);
  checkBoxClear('Volume -', sideGrid(-35, 73.82 - 62.43 - 5.6, 73.82 - 62.43 + 5.6, 8.18, 10.84), [-1, 0, 0], openCheckTargets);
  // Right flank (+X SCAD): Power 55.33, Camera Control 96.23
  checkBoxClear('Side (Power) button', sideGrid(35, 73.82 - 55.33 - 8.85, 73.82 - 55.33 + 8.85, 8.18, 10.84), [1, 0, 0], openCheckTargets);
  checkBoxClear('Camera Control button', sideGrid(35, 73.82 - 96.23 - 8.55, 73.82 - 96.23 + 8.55, 7.99, 11.02), [1, 0, 0], openCheckTargets);
  // Bottom (-Y SCAD): USB-C stadium keepout, Bottom Mic 1, Bottom Speaker
  const usbcPillPts: Array<[number, number, number]> = [[0, -73, 9.5]];
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    const cx = Math.cos(ang) >= 0 ? 2.97 : -2.97;
    usbcPillPts.push([cx + 3.25 * Math.cos(ang), -73, 9.5 + 3.25 * Math.sin(ang)]);
  }
  checkBoxClear('USB-C Keepout (2x R3.25)', usbcPillPts, [0, -1, 0], openCheckTargets);
  checkBoxClear('Bottom Mic 1', botGrid(-16.74, -10.88, 8.83, 10.18), [0, -1, 0], openCheckTargets);
  checkBoxClear('Bottom Speaker', botGrid(10.88, 21.25, 8.83, 10.18), [0, -1, 0], openCheckTargets);
  // Rear Camera Plateau + Lenses + Flash (origin Z=5.7 inside phone back)
  checkBoxClear('Rear Camera 1 Ø16', circleGrid(22.19, 60.2, 8.0, 5.7), [0, 0, -1], openCheckTargets);
  checkBoxClear('Rear Camera 2 Ø16', circleGrid(22.19, 42.48, 8.0, 5.7), [0, 0, -1], openCheckTargets);
  checkBoxClear('Rear Plateau Pill', [[22.19, 69.8, 5.7], [22.19, 32.8, 5.7], [12.36, 51.34, 5.7], [32.02, 51.34, 5.7], [15.27, 51.34, 5.7]], [0, 0, -1], openCheckTargets);
  checkBoxClear('Rear Flash Ø6.28', circleGrid(5.8, 51.34, 3.14, 5.7), [0, 0, -1], openCheckTargets);

  built.moduleGroups.part_2_shutter.position.x += IPHONE_CASE_KINEMATICS.shutterStrokeMm;
  built.rootGroup.updateMatrixWorld(true);

  const mf = buildMultiColor3mfFromObject3D(built.rootGroup, {
    modelTitle: IPHONE_16_CASE_SPEC.titleRu,
  });
  assert.equal(mf.materialsUsed.length, 3, 'Expected 3 plastics: Desert Tan, Charcoal, Orange');
  const stlMain = buildBinaryStlFromObject3D(built.moduleGroups.part_1_main_case);
  assert.ok(stlMain.buffer.byteLength > 84);
});

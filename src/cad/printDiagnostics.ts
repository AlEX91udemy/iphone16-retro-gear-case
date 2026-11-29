import * as THREE from 'three';
import { FILAMENT_PLASTIC_CATALOG, FilamentPlasticId } from './filamentPalette';
import { resolveMeshPlasticId } from './threemfExporter';

export type VirtualBedPreset = '256' | '180';

export interface PolymerDensitySpec {
  densityGcm3: number;
  label: string;
}

export const POLYMER_DENSITY_MAP: Array<{ match: RegExp; densityGcm3: number; label: string }> = [
  { match: /PETG-CF|ABS/i, densityGcm3: 1.29, label: 'PETG-CF (1.29 г/см³)' },
  { match: /PETG/i, densityGcm3: 1.27, label: 'PETG (1.27 г/см³)' },
  { match: /PLA/i, densityGcm3: 1.24, label: 'PLA (1.24 г/см³)' },
];

export function getPolymerDensityGcm3(plasticId: FilamentPlasticId): number {
  const spec = FILAMENT_PLASTIC_CATALOG[plasticId];
  const badge = spec?.polymerBadge ?? 'PLA';
  for (const row of POLYMER_DENSITY_MAP) {
    if (row.match.test(badge)) return row.densityGcm3;
  }
  return 1.24;
}

export interface MeshPrintDiagnostics {
  triangleCount: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  minZMm: number;
  maxZMm: number;
  /** Exact geometric mesh volume in cm³ (1000 mm³ = 1 cm³) */
  volumeCm3: number;
  /** Surface area in cm² */
  surfaceAreaCm2: number;
  /** Mass at 100% solid density (g) */
  solidMassGrams: number;
  /** Realistic slicer mass estimate (~22% gyroid infill + 3 walls) */
  estimatedFdmGrams: number;
  /** Overhang triangles tilted > 50° from vertical (not touching build plate) */
  overhangTriangles: number;
  overhangAreaMm2: number;
  overhangRatio: number;
  /** Bottom contact area resting flat on minZ bed plane (mm²) */
  bottomContactAreaMm2: number;
  flatBaseScore: number; // 0..1
  needsSupports: boolean;
  /** Manifold / boundary checks */
  openEdges: number;
  nonManifoldEdges: number;
  isWatertight: boolean;
  /** Primary plastic detected */
  primaryPlasticId: FilamentPlasticId;
  densityGcm3: number;
}

export interface PackedPlatePart {
  id: string;
  codeName: string;
  titleRu: string;
  plasticId: FilamentPlasticId;
  xMm: number;
  yMm: number;
  wMm: number;
  dMm: number;
  hMm: number;
  rotated90: boolean;
  laidFlat?: boolean;
  orientationLabelRu?: string;
  fitsBed: boolean;
  volumeCm3: number;
  estimatedFdmGrams: number;
  overhangRatio: number;
  isWatertight: boolean;
  needsSupports: boolean;
}

export interface VirtualPrintPlate {
  plateIndex: number; // 1-based
  bedSizeMm: number;
  parts: PackedPlatePart[];
  usedAreaRatio: number;
  totalGrams: number;
  maxHeightMm: number;
}

export interface VirtualPlatePackingResult {
  bedSizeMm: number;
  plates: VirtualPrintPlate[];
  totalPlates: number;
  oversizedPartIds: string[];
  allFitBed: boolean;
  totalSolidGrams: number;
  totalFdmGrams: number;
  totalVolumeCm3: number;
}

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _s0 = new THREE.Vector3();
const _s1 = new THREE.Vector3();
const _s2 = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _cross = new THREE.Vector3();

function toSlicerVec(src: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  return out.set(src.x, -src.z, src.y);
}

function quantKey(v: THREE.Vector3): string {
  return `${Math.round(v.x * 500)}_${Math.round(v.y * 500)}_${Math.round(v.z * 500)}`;
}

function makeEdgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export interface InspectObjectOptions {
  overhangThresholdDeg?: number;
  plasticOverrides?: Record<string, FilamentPlasticId>;
  defaultPlasticId?: FilamentPlasticId;
  infillRatio?: number;
  checkManifold?: boolean;
}

/**
 * Inspects any Three.js Object3D subtree for 3D-printing readiness:
 * signed mesh volume (cm³), polymer mass (g), overhang area (>50° from vertical),
 * flat-base bed contact, and watertightness / non-manifold edges.
 */
export function analyzeObject3DForPrint(
  rootObject: THREE.Object3D,
  options: InspectObjectOptions = {}
): MeshPrintDiagnostics {
  const overhangDeg = options.overhangThresholdDeg ?? 50;
  const sinThreshold = Math.sin((overhangDeg * Math.PI) / 180); // ~0.7660 for 50°
  const infillRatio = Math.max(0.08, Math.min(1, options.infillRatio ?? 0.22));
  const checkManifold = options.checkManifold ?? true;

  rootObject.updateWorldMatrix(true, true);

  let totalTriangles = 0;
  let totalVolumeMm3 = 0;
  let totalSurfaceMm2 = 0;
  let totalSolidGrams = 0;
  let openEdges = 0;
  let nonManifoldEdges = 0;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const plasticWeight = new Map<FilamentPlasticId, number>();

  interface TriSummary {
    nz: number;
    area: number;
    avgZ: number;
  }
  const triList: TriSummary[] = [];

  rootObject.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    if (obj.userData?.isLightBeam || obj.userData?.isCollisionBox || obj.userData?.isBedHelper) return;

    const geom = obj.geometry;
    if (!geom) return;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count < 3) return;

    const plasticId = resolveMeshPlasticId(
      obj,
      rootObject,
      options.defaultPlasticId ?? 'pla_white',
      options.plasticOverrides
    );
    const density = getPolymerDensityGcm3(plasticId);

    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
    const mw = obj.matrixWorld;

    let meshSignedVol6 = 0;
    let meshSurface = 0;
    const edgeCounts = checkManifold && triCount <= 35000 ? new Map<string, number>() : null;

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      _v0.fromBufferAttribute(posAttr, i0).applyMatrix4(mw);
      _v1.fromBufferAttribute(posAttr, i1).applyMatrix4(mw);
      _v2.fromBufferAttribute(posAttr, i2).applyMatrix4(mw);

      toSlicerVec(_v0, _s0);
      toSlicerVec(_v1, _s1);
      toSlicerVec(_v2, _s2);

      minX = Math.min(minX, _s0.x, _s1.x, _s2.x);
      minY = Math.min(minY, _s0.y, _s1.y, _s2.y);
      minZ = Math.min(minZ, _s0.z, _s1.z, _s2.z);
      maxX = Math.max(maxX, _s0.x, _s1.x, _s2.x);
      maxY = Math.max(maxY, _s0.y, _s1.y, _s2.y);
      maxZ = Math.max(maxZ, _s0.z, _s1.z, _s2.z);

      _e1.subVectors(_s1, _s0);
      _e2.subVectors(_s2, _s0);
      _cross.crossVectors(_e1, _e2);
      const area = _cross.length() * 0.5;
      if (area <= 1e-8) continue;

      const nz = _cross.z / (area * 2);
      const avgZ = (_s0.z + _s1.z + _s2.z) / 3;
      triList.push({ nz, area, avgZ });
      meshSurface += area;
      totalTriangles++;

      // Signed volume * 6 = dot(s0, cross(s1, s2))
      _cross.crossVectors(_s1, _s2);
      meshSignedVol6 += _s0.dot(_cross);

      if (edgeCounts) {
        const k0 = quantKey(_s0);
        const k1 = quantKey(_s1);
        const k2 = quantKey(_s2);
        if (k0 !== k1 && k1 !== k2 && k2 !== k0) {
          const e01 = makeEdgeKey(k0, k1);
          const e12 = makeEdgeKey(k1, k2);
          const e20 = makeEdgeKey(k2, k0);
          edgeCounts.set(e01, (edgeCounts.get(e01) ?? 0) + 1);
          edgeCounts.set(e12, (edgeCounts.get(e12) ?? 0) + 1);
          edgeCounts.set(e20, (edgeCounts.get(e20) ?? 0) + 1);
        }
      }
    }

    const absMeshVolMm3 = Math.abs(meshSignedVol6) / 6;
    totalVolumeMm3 += absMeshVolMm3;
    totalSurfaceMm2 += meshSurface;
    totalSolidGrams += (absMeshVolMm3 / 1000) * density;
    plasticWeight.set(plasticId, (plasticWeight.get(plasticId) ?? 0) + absMeshVolMm3);

    if (edgeCounts) {
      for (const cnt of edgeCounts.values()) {
        if (cnt === 1) openEdges++;
        else if (cnt > 2) nonManifoldEdges++;
      }
    }
  });

  if (totalTriangles === 0) {
    return {
      triangleCount: 0,
      widthMm: 0,
      depthMm: 0,
      heightMm: 0,
      minZMm: 0,
      maxZMm: 0,
      volumeCm3: 0,
      surfaceAreaCm2: 0,
      solidMassGrams: 0,
      estimatedFdmGrams: 0,
      overhangTriangles: 0,
      overhangAreaMm2: 0,
      overhangRatio: 0,
      bottomContactAreaMm2: 0,
      flatBaseScore: 0,
      needsSupports: false,
      openEdges: 0,
      nonManifoldEdges: 0,
      isWatertight: false,
      primaryPlasticId: options.defaultPlasticId ?? 'pla_white',
      densityGcm3: 1.24,
    };
  }

  let primaryPlasticId: FilamentPlasticId = options.defaultPlasticId ?? 'pla_white';
  let bestPlasticVol = -1;
  for (const [pid, vol] of plasticWeight.entries()) {
    if (vol > bestPlasticVol) {
      bestPlasticVol = vol;
      primaryPlasticId = pid;
    }
  }
  const densityGcm3 = getPolymerDensityGcm3(primaryPlasticId);

  let overhangTriangles = 0;
  let overhangAreaMm2 = 0;
  let bottomContactAreaMm2 = 0;
  const bedEps = 0.45;

  for (const tri of triList) {
    const onBed = tri.avgZ <= minZ + bedEps;
    if (onBed && tri.nz < -0.92) {
      bottomContactAreaMm2 += tri.area;
    } else if (!onBed && tri.nz < -sinThreshold) {
      overhangTriangles++;
      overhangAreaMm2 += tri.area;
    }
  }

  const widthMm = Math.max(0, maxX - minX);
  const depthMm = Math.max(0, maxY - minY);
  const heightMm = Math.max(0, maxZ - minZ);
  const volumeCm3 = totalVolumeMm3 / 1000;
  const surfaceAreaCm2 = totalSurfaceMm2 / 100;
  const overhangRatio = totalSurfaceMm2 > 0 ? overhangAreaMm2 / totalSurfaceMm2 : 0;

  // FDM mass estimate: perimeter shell thickness (~1.25mm effective solid skin) + interior infill
  const effectiveShellVolMm3 = Math.min(totalVolumeMm3, totalSurfaceMm2 * 1.15);
  const innerCoreVolMm3 = Math.max(0, totalVolumeMm3 - effectiveShellVolMm3);
  const effectiveFdmVolCm3 = (effectiveShellVolMm3 + innerCoreVolMm3 * infillRatio) / 1000;
  const avgDensity = volumeCm3 > 0 ? totalSolidGrams / volumeCm3 : densityGcm3;
  const estimatedFdmGrams = effectiveFdmVolCm3 * avgDensity;

  const footprintMm2 = Math.max(1, widthMm * depthMm);
  const flatBaseScore = Math.min(1, bottomContactAreaMm2 / (footprintMm2 * 0.15 + 25));
  const needsSupports = overhangAreaMm2 > 60 && overhangRatio > 0.035;

  return {
    triangleCount: totalTriangles,
    widthMm: Number(widthMm.toFixed(1)),
    depthMm: Number(depthMm.toFixed(1)),
    heightMm: Number(heightMm.toFixed(1)),
    minZMm: Number(minZ.toFixed(1)),
    maxZMm: Number(maxZ.toFixed(1)),
    volumeCm3: Number(volumeCm3.toFixed(2)),
    surfaceAreaCm2: Number(surfaceAreaCm2.toFixed(1)),
    solidMassGrams: Number(totalSolidGrams.toFixed(1)),
    estimatedFdmGrams: Number(estimatedFdmGrams.toFixed(1)),
    overhangTriangles,
    overhangAreaMm2: Number(overhangAreaMm2.toFixed(1)),
    overhangRatio: Number(overhangRatio.toFixed(4)),
    bottomContactAreaMm2: Number(bottomContactAreaMm2.toFixed(1)),
    flatBaseScore: Number(flatBaseScore.toFixed(2)),
    needsSupports,
    openEdges,
    nonManifoldEdges,
    isWatertight: openEdges === 0 && nonManifoldEdges === 0 && totalTriangles > 0,
    primaryPlasticId,
    densityGcm3,
  };
}

export interface PackableModuleInput {
  id: string;
  codeName: string;
  titleRu: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  plasticId: FilamentPlasticId;
  volumeCm3: number;
  estimatedFdmGrams: number;
  solidMassGrams?: number;
  overhangRatio: number;
  isWatertight: boolean;
  needsSupports: boolean;
}

/**
 * 2D shelf bin-packer for Bambu Studio build plates (256x256 or 180x180 mm)
 * supporting automatic 90° Z-axis rotation to maximize build-plate efficiency.
 */
export function packModulesOntoPlates(
  parts: PackableModuleInput[],
  bedSizeMm: number = 256,
  marginMm: number = 8,
  gapMm: number = 7
): VirtualPlatePackingResult {
  const usable = Math.max(40, bedSizeMm - marginMm * 2);

  interface Shelf {
    y: number;
    height: number;
    cursorX: number;
  }
  interface WorkingPlate {
    shelves: Shelf[];
    parts: PackedPlatePart[];
  }

  const sorted = [...parts].sort((a, b) => {
    const areaA = Math.max(a.widthMm, 1) * Math.max(a.depthMm, 1);
    const areaB = Math.max(b.widthMm, 1) * Math.max(b.depthMm, 1);
    return areaB - areaA;
  });

  const plates: WorkingPlate[] = [];
  const oversizedPartIds: string[] = [];

  for (const part of sorted) {
    const w0 = Math.max(4, part.widthMm);
    const d0 = Math.max(4, part.depthMm);
    const h0 = Math.max(4, part.heightMm);
    const uprightFits =
      ((w0 <= usable && d0 <= usable) || (d0 <= usable && w0 <= usable)) &&
      h0 <= bedSizeMm;
    const isSlenderWall = Math.min(w0, d0) <= 10 && h0 > Math.min(w0, d0) * 4;

    // Candidate orientations: upright first (unless slender thin wall/strip or upright doesn't fit bed)
    const rawOrientations: Array<{ w: number; d: number; h: number; laidFlat: boolean }> = [
      { w: w0, d: d0, h: h0, laidFlat: false },
      { w: w0, d: h0, h: d0, laidFlat: true },
      { w: d0, d: h0, h: w0, laidFlat: true },
    ];

    const candidates: Array<{ w: number; d: number; h: number; rotated: boolean; laidFlat: boolean }> = [];
    const pushIfFits = (o: { w: number; d: number; h: number; laidFlat: boolean }) => {
      if (o.h > bedSizeMm) return;
      if (o.w <= usable && o.d <= usable) {
        candidates.push({ w: o.w, d: o.d, h: o.h, rotated: false, laidFlat: o.laidFlat });
      }
      if (o.d <= usable && o.w <= usable && Math.abs(o.w - o.d) > 1) {
        candidates.push({ w: o.d, d: o.w, h: o.h, rotated: true, laidFlat: o.laidFlat });
      }
    };

    if (uprightFits && !isSlenderWall) {
      pushIfFits(rawOrientations[0]);
    } else {
      // Prefer flat orientations first for slender walls or parts exceeding upright Z bed limit
      const flatSorted = rawOrientations
        .filter((o) => o.laidFlat)
        .sort((a, b) => a.h - b.h);
      for (const fo of flatSorted) pushIfFits(fo);
      if (candidates.length === 0 && uprightFits) pushIfFits(rawOrientations[0]);
    }

    if (candidates.length === 0) {
      oversizedPartIds.push(part.id);
      plates.push({
        shelves: [],
        parts: [
          {
            id: part.id,
            codeName: part.codeName,
            titleRu: part.titleRu,
            plasticId: part.plasticId,
            xMm: Math.max(4, (bedSizeMm - w0) / 2),
            yMm: Math.max(4, (bedSizeMm - d0) / 2),
            wMm: w0,
            dMm: d0,
            hMm: h0,
            rotated90: false,
            laidFlat: false,
            orientationLabelRu: 'Не влезает в габарит стола — уменьшите высоту или разрежьте',
            fitsBed: false,
            volumeCm3: part.volumeCm3,
            estimatedFdmGrams: part.estimatedFdmGrams,
            overhangRatio: part.overhangRatio,
            isWatertight: part.isWatertight,
            needsSupports: part.needsSupports,
          },
        ],
      });
      continue;
    }

    const orientationLabel = (cand: { rotated: boolean; laidFlat: boolean }) =>
      cand.laidFlat
        ? 'Уложено плашмя на стол (снижение высоты Z и нависаний)'
        : cand.rotated
        ? 'Вертикально (поворот 90° по Z для плотной упаковки)'
        : 'Вертикально (штатная посадка на PEI)';

    let placed = false;
    for (const plate of plates) {
      if (plate.parts.some((p) => !p.fitsBed)) continue;
      for (const shelf of plate.shelves) {
        for (const cand of candidates) {
          if (cand.d <= shelf.height + 0.01 && shelf.cursorX + cand.w <= marginMm + usable + 0.01) {
            plate.parts.push({
              id: part.id,
              codeName: part.codeName,
              titleRu: part.titleRu,
              plasticId: part.plasticId,
              xMm: Number(shelf.cursorX.toFixed(1)),
              yMm: Number(shelf.y.toFixed(1)),
              wMm: Number(cand.w.toFixed(1)),
              dMm: Number(cand.d.toFixed(1)),
              hMm: Number(cand.h.toFixed(1)),
              rotated90: cand.rotated,
              laidFlat: cand.laidFlat,
              orientationLabelRu: orientationLabel(cand),
              fitsBed: true,
              volumeCm3: part.volumeCm3,
              estimatedFdmGrams: part.estimatedFdmGrams,
              overhangRatio: part.overhangRatio,
              isWatertight: part.isWatertight,
              needsSupports: part.needsSupports,
            });
            shelf.cursorX += cand.w + gapMm;
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (placed) break;

      // Try new shelf on this plate
      const nextY =
        plate.shelves.length === 0
          ? marginMm
          : plate.shelves[plate.shelves.length - 1].y + plate.shelves[plate.shelves.length - 1].height + gapMm;
      const bestForNewShelf = candidates.reduce((best, c) => (c.d < best.d ? c : best), candidates[0]);
      if (nextY + bestForNewShelf.d <= marginMm + usable + 0.01) {
        const shelf: Shelf = {
          y: nextY,
          height: bestForNewShelf.d,
          cursorX: marginMm + bestForNewShelf.w + gapMm,
        };
        plate.shelves.push(shelf);
        plate.parts.push({
          id: part.id,
          codeName: part.codeName,
          titleRu: part.titleRu,
          plasticId: part.plasticId,
          xMm: marginMm,
          yMm: Number(nextY.toFixed(1)),
          wMm: Number(bestForNewShelf.w.toFixed(1)),
          dMm: Number(bestForNewShelf.d.toFixed(1)),
          hMm: Number(bestForNewShelf.h.toFixed(1)),
          rotated90: bestForNewShelf.rotated,
          laidFlat: bestForNewShelf.laidFlat,
          orientationLabelRu: orientationLabel(bestForNewShelf),
          fitsBed: true,
          volumeCm3: part.volumeCm3,
          estimatedFdmGrams: part.estimatedFdmGrams,
          overhangRatio: part.overhangRatio,
          isWatertight: part.isWatertight,
          needsSupports: part.needsSupports,
        });
        placed = true;
        break;
      }
    }

    if (!placed) {
      const cand = candidates[0];
      const plate: WorkingPlate = {
        shelves: [{ y: marginMm, height: cand.d, cursorX: marginMm + cand.w + gapMm }],
        parts: [
          {
            id: part.id,
            codeName: part.codeName,
            titleRu: part.titleRu,
            plasticId: part.plasticId,
            xMm: marginMm,
            yMm: marginMm,
            wMm: Number(cand.w.toFixed(1)),
            dMm: Number(cand.d.toFixed(1)),
            hMm: Number(cand.h.toFixed(1)),
            rotated90: cand.rotated,
            laidFlat: cand.laidFlat,
            orientationLabelRu: orientationLabel(cand),
            fitsBed: true,
            volumeCm3: part.volumeCm3,
            estimatedFdmGrams: part.estimatedFdmGrams,
            overhangRatio: part.overhangRatio,
            isWatertight: part.isWatertight,
            needsSupports: part.needsSupports,
          },
        ],
      };
      plates.push(plate);
    }
  }

  let totalSolidGrams = 0;
  let totalFdmGrams = 0;
  let totalVolumeCm3 = 0;
  for (const p of parts) {
    totalSolidGrams += p.solidMassGrams ?? p.estimatedFdmGrams;
    totalFdmGrams += p.estimatedFdmGrams;
    totalVolumeCm3 += p.volumeCm3;
  }

  const finalPlates: VirtualPrintPlate[] = plates.map((pl, idx) => {
    const usedArea = pl.parts.reduce((acc, p) => acc + p.wMm * p.dMm, 0);
    const totalGrams = pl.parts.reduce((acc, p) => acc + p.estimatedFdmGrams, 0);
    const maxHeightMm = pl.parts.reduce((mx, p) => Math.max(mx, p.hMm), 0);
    return {
      plateIndex: idx + 1,
      bedSizeMm,
      parts: pl.parts,
      usedAreaRatio: Number(Math.min(1, usedArea / (bedSizeMm * bedSizeMm)).toFixed(3)),
      totalGrams: Number(totalGrams.toFixed(1)),
      maxHeightMm: Number(maxHeightMm.toFixed(1)),
    };
  });

  return {
    bedSizeMm,
    plates: finalPlates,
    totalPlates: finalPlates.length,
    oversizedPartIds,
    allFitBed: oversizedPartIds.length === 0,
    totalSolidGrams: Number(totalSolidGrams.toFixed(1)),
    totalFdmGrams: Number(totalFdmGrams.toFixed(1)),
    totalVolumeCm3: Number(totalVolumeCm3.toFixed(2)),
  };
}

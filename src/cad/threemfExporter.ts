import * as THREE from 'three';
import {
  FILAMENT_PLASTIC_CATALOG,
  FilamentPlasticId,
  FilamentPlasticSpec,
} from './filamentPalette';
import { StlExportStats } from './stlExporter';

export interface MultiColor3mfMaterialSummary {
  plasticId: FilamentPlasticId;
  spec: FilamentPlasticSpec;
  triangleCount: number;
  slotIndex: number;
}

export interface MultiColor3mfResult {
  buffer: ArrayBuffer;
  stats: StlExportStats;
  materialsUsed: MultiColor3mfMaterialSummary[];
}

export interface SplitPlasticStlPart {
  plasticId: FilamentPlasticId;
  spec: FilamentPlasticSpec;
  fileName: string;
  buffer: ArrayBuffer;
  stats: StlExportStats;
}

export interface MultiColorExportOptions {
  modelTitle?: string;
  scaleMultiplier?: number;
  centerOnBed?: boolean;
  defaultPlasticId?: FilamentPlasticId;
  plasticOverrides?: Record<string, FilamentPlasticId>;
}

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32Bytes(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeUtf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

export interface ZipFileEntryInput {
  name: string;
  data: Uint8Array;
}

/**
 * Pure TypeScript ZIP container writer (Store method 0 with IEEE 802.3 CRC32).
 * Compatible with Bambu Studio, OrcaSlicer, PrusaSlicer, Cura, Windows Explorer, and macOS Archive.
 */
export function buildZipArchive(entries: ZipFileEntryInput[]): ArrayBuffer {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name);
    const crc = crc32Bytes(entry.data);
    const size = entry.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(localHeader.buffer);
    ldv.setUint32(0, 0x04034b50, true); // Local file header signature
    ldv.setUint16(4, 20, true); // Version needed (2.0)
    ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    ldv.setUint16(8, 0, true); // Compression method: 0 (store)
    ldv.setUint16(10, 0, true); // Mod time
    ldv.setUint16(12, 0x5421, true); // Mod date
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, size, true);
    ldv.setUint32(22, size, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, entry.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true); // Central directory signature
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0x5421, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, size, true);
    cdv.setUint32(24, size, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, localOffset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    localOffset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, localOffset, true);
  edv.setUint16(20, 0, true);

  const totalLength = localOffset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let ptr = 0;
  for (const chunk of localChunks) {
    out.set(chunk, ptr);
    ptr += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, ptr);
    ptr += chunk.length;
  }
  out.set(eocd, ptr);
  return out.buffer;
}

function isHiddenHierarchy(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.hiddenBySplit === true) return true;
    if (cur === stopAt) break;
    cur = cur.parent;
  }
  return false;
}

function findAncestorPartKey(obj: THREE.Object3D, stopAt: THREE.Object3D): string | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (typeof cur.userData?.partId === 'string') return cur.userData.partId;
    if (typeof cur.userData?.moduleId === 'string') return cur.userData.moduleId;
    if (typeof cur.userData?.customElementId === 'string') return cur.userData.customElementId;
    if (cur === stopAt) break;
    cur = cur.parent;
  }
  return null;
}

const CATALOG_COLOR_ENTRIES = (Object.values(FILAMENT_PLASTIC_CATALOG) as FilamentPlasticSpec[]).map(
  (spec) => {
    const c = new THREE.Color(spec.hex);
    return { spec, r: c.r, g: c.g, b: c.b };
  }
);

function matchNearestPlasticFromColor(color: THREE.Color, isTransparent: boolean, isEmissive: boolean): FilamentPlasticId {
  if (isEmissive) return 'petg_opal';
  if (isTransparent) return 'petg_clear';
  let bestId: FilamentPlasticId = 'pla_white';
  let bestDist = Infinity;
  for (const item of CATALOG_COLOR_ENTRIES) {
    if (item.spec.id === 'petg_clear' || item.spec.id === 'petg_opal' || item.spec.id === 'petg_carbon') {
      continue;
    }
    const dr = color.r - item.r;
    const dg = color.g - item.g;
    const db = color.b - item.b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestId = item.spec.id;
    }
  }
  return bestId;
}

export function resolveMeshPlasticId(
  mesh: THREE.Mesh,
  rootObject: THREE.Object3D,
  defaultPlasticId: FilamentPlasticId = 'pla_white',
  overrides?: Record<string, FilamentPlasticId>
): FilamentPlasticId {
  const partKey = findAncestorPartKey(mesh, rootObject);
  if (partKey && overrides?.[partKey] && FILAMENT_PLASTIC_CATALOG[overrides[partKey]]) {
    return overrides[partKey];
  }
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const udPlastic = mat?.userData?.plasticId as FilamentPlasticId | undefined;
  if (udPlastic && FILAMENT_PLASTIC_CATALOG[udPlastic]) {
    return udPlastic;
  }
  if (mat && 'color' in mat && (mat as THREE.MeshStandardMaterial).color instanceof THREE.Color) {
    const std = mat as THREE.MeshStandardMaterial;
    const isEmissive = Boolean(std.emissive && std.emissive.getHex() > 0 && (std.emissiveIntensity ?? 0) > 0.25);
    const isTransparent = Boolean(std.transparent && (std.opacity ?? 1) < 0.85);
    return matchNearestPlasticFromColor(std.color, isTransparent, isEmissive);
  }
  return defaultPlasticId;
}

interface CollectedPlasticTriangles {
  triangles: {
    ax: number; ay: number; az: number;
    bx: number; by: number; bz: number;
    cx: number; cy: number; cz: number;
    plasticId: FilamentPlasticId;
  }[];
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  shiftX: number; shiftY: number; shiftZ: number;
}

function collectPrintableTrianglesByPlastic(
  rootObject: THREE.Object3D,
  options: MultiColorExportOptions
): CollectedPlasticTriangles {
  const {
    scaleMultiplier = 1,
    centerOnBed = true,
    defaultPlasticId = 'pla_white',
    plasticOverrides,
  } = options;
  const safeScale = Number.isFinite(scaleMultiplier) && scaleMultiplier > 0 ? scaleMultiplier : 1;

  rootObject.updateMatrixWorld(true);
  const triangles: CollectedPlasticTriangles['triangles'] = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  const updateBounds = (x: number, y: number, z: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  };

  rootObject.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    if (mesh.userData?.nonPrintable === true) return;
    if (isHiddenHierarchy(mesh, rootObject)) return;
    const geom = mesh.geometry;
    if (!geom || !geom.attributes.position) return;

    const plasticId = resolveMeshPlasticId(mesh, rootObject, defaultPlasticId, plasticOverrides);
    const posAttr = geom.attributes.position;
    const indexAttr = geom.index;
    const matrixWorld = mesh.matrixWorld;
    const isMirrored = matrixWorld.determinant() < 0;
    const count = indexAttr ? indexAttr.count : posAttr.count;

    for (let i = 0; i + 2 < count; i += 3) {
      const ia = indexAttr ? indexAttr.getX(i) : i;
      const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
      const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;

      vA.fromBufferAttribute(posAttr, ia).applyMatrix4(matrixWorld);
      vB.fromBufferAttribute(posAttr, isMirrored ? ic : ib).applyMatrix4(matrixWorld);
      vC.fromBufferAttribute(posAttr, isMirrored ? ib : ic).applyMatrix4(matrixWorld);

      // Right-handed Y-up -> Slicer Z-up
      const ax = vA.x * safeScale, ay = -vA.z * safeScale, az = vA.y * safeScale;
      const bx = vB.x * safeScale, by = -vB.z * safeScale, bz = vB.y * safeScale;
      const cx = vC.x * safeScale, cy = -vC.z * safeScale, cz = vC.y * safeScale;

      updateBounds(ax, ay, az);
      updateBounds(bx, by, bz);
      updateBounds(cx, cy, cz);
      triangles.push({ ax, ay, az, bx, by, bz, cx, cy, cz, plasticId });
    }
  });

  if (triangles.length === 0) {
    minX = minY = minZ = 0;
    maxX = maxY = maxZ = 0;
  }

  let shiftX = 0, shiftY = 0, shiftZ = 0;
  if (centerOnBed && triangles.length > 0) {
    shiftX = -(minX + maxX) * 0.5;
    shiftY = -(minY + maxY) * 0.5;
    shiftZ = -minZ;
    minX += shiftX; maxX += shiftX;
    minY += shiftY; maxY += shiftY;
    minZ += shiftZ; maxZ += shiftZ;
  }

  return { triangles, minX, minY, minZ, maxX, maxY, maxZ, shiftX, shiftY, shiftZ };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an official 3MF multi-material Archive (.3mf) for Bambu Studio / OrcaSlicer AMS
 * with `<basematerials>` mapped to exact `FILAMENT_PLASTIC_CATALOG` filament colors.
 */
export function buildMultiColor3mfFromObject3D(
  rootObject: THREE.Object3D,
  options: MultiColorExportOptions = {}
): MultiColor3mfResult {
  const { modelTitle = 'Belaya Bashnya Multi-Color AMS Model' } = options;
  const collected = collectPrintableTrianglesByPlastic(rootObject, options);

  // Deduplicate vertices with 1e-4 precision so slicer file stays lightweight and manifold
  const vertexMap = new Map<string, number>();
  const verticesXml: string[] = [];
  const addVertex = (x: number, y: number, z: number): number => {
    const sx = (x + collected.shiftX).toFixed(4);
    const sy = (y + collected.shiftY).toFixed(4);
    const sz = (z + collected.shiftZ).toFixed(4);
    const key = `${sx},${sy},${sz}`;
    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;
    const idx = vertexMap.size;
    vertexMap.set(key, idx);
    verticesXml.push(`<vertex x="${sx}" y="${sy}" z="${sz}"/>`);
    return idx;
  };

  const slotIndexMap = new Map<FilamentPlasticId, number>();
  const materialCounts = new Map<FilamentPlasticId, number>();
  const trianglesXml: string[] = [];

  for (const tri of collected.triangles) {
    let slotIdx = slotIndexMap.get(tri.plasticId);
    if (slotIdx === undefined) {
      slotIdx = slotIndexMap.size;
      slotIndexMap.set(tri.plasticId, slotIdx);
    }
    materialCounts.set(tri.plasticId, (materialCounts.get(tri.plasticId) ?? 0) + 1);
    const v1 = addVertex(tri.ax, tri.ay, tri.az);
    const v2 = addVertex(tri.bx, tri.by, tri.bz);
    const v3 = addVertex(tri.cx, tri.cy, tri.cz);
    trianglesXml.push(`<triangle v1="${v1}" v2="${v2}" v3="${v3}" pid="1" p1="${slotIdx}"/>`);
  }

  const materialsUsed: MultiColor3mfMaterialSummary[] = Array.from(slotIndexMap.entries()).map(
    ([plasticId, slotIndex]) => ({
      plasticId,
      spec: FILAMENT_PLASTIC_CATALOG[plasticId] || FILAMENT_PLASTIC_CATALOG.pla_white,
      triangleCount: materialCounts.get(plasticId) ?? 0,
      slotIndex,
    })
  );

  const baseMaterialsXml = materialsUsed
    .map(
      (m) =>
        `      <base name="${escapeXml(`${m.spec.polymerBadge} · ${m.spec.shortNameRu}`)}" displaycolor="${m.spec.hex}"/>`
    )
    .join('\n');

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="ru-RU" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${escapeXml(modelTitle)}</metadata>
  <metadata name="Application">Belaya Bashnya CAD Studio</metadata>
  <resources>
    <basematerials id="1">
${baseMaterialsXml}
    </basematerials>
    <object id="2" type="model" name="${escapeXml(modelTitle)}">
      <mesh>
        <vertices>
${verticesXml.join('\n')}
        </vertices>
        <triangles>
${trianglesXml.join('\n')}
        </triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="2"/>
  </build>
</model>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.openxmlformats.org/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

  const buffer = buildZipArchive([
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypesXml) },
    { name: '_rels/.rels', data: encodeUtf8(relsXml) },
    { name: '3D/3dmodel.model', data: encodeUtf8(modelXml) },
  ]);

  return {
    buffer,
    materialsUsed,
    stats: {
      byteLength: buffer.byteLength,
      triangleCount: collected.triangles.length,
      boundingBoxMm: {
        min: [
          Number(collected.minX.toFixed(2)),
          Number(collected.minY.toFixed(2)),
          Number(collected.minZ.toFixed(2)),
        ],
        max: [
          Number(collected.maxX.toFixed(2)),
          Number(collected.maxY.toFixed(2)),
          Number(collected.maxZ.toFixed(2)),
        ],
        size: [
          Number((collected.maxX - collected.minX).toFixed(2)),
          Number((collected.maxY - collected.minY).toFixed(2)),
          Number((collected.maxZ - collected.minZ).toFixed(2)),
        ],
      },
    },
  };
}

/**
 * Splits a multi-material 3D model into separate aligned Binary STL files (one per plastic color),
 * ready for manual filament swaps on a single-extruder printer or multi-part slicer import.
 */
export function buildSplitStlByPlasticFromObject3D(
  rootObject: THREE.Object3D,
  baseFilePrefix: string,
  options: MultiColorExportOptions = {}
): SplitPlasticStlPart[] {
  const collected = collectPrintableTrianglesByPlastic(rootObject, options);
  const byPlastic = new Map<FilamentPlasticId, CollectedPlasticTriangles['triangles']>();

  for (const tri of collected.triangles) {
    const arr = byPlastic.get(tri.plasticId);
    if (arr) arr.push(tri);
    else byPlastic.set(tri.plasticId, [tri]);
  }

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  const out: SplitPlasticStlPart[] = [];
  for (const [plasticId, tris] of byPlastic.entries()) {
    const spec = FILAMENT_PLASTIC_CATALOG[plasticId] || FILAMENT_PLASTIC_CATALOG.pla_white;
    const bufferLength = 84 + tris.length * 50;
    const arrayBuffer = new ArrayBuffer(bufferLength);
    const dv = new DataView(arrayBuffer);

    const headerLabel = `PLASTIC_${plasticId.toUpperCase()} (${spec.polymerBadge})`;
    for (let i = 0; i < 80; i++) {
      dv.setUint8(i, i < headerLabel.length ? headerLabel.charCodeAt(i) : 32);
    }
    dv.setUint32(80, tris.length, true);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let offset = 84;

    for (const t of tris) {
      const ax = t.ax + collected.shiftX, ay = t.ay + collected.shiftY, az = t.az + collected.shiftZ;
      const bx = t.bx + collected.shiftX, by = t.by + collected.shiftY, bz = t.bz + collected.shiftZ;
      const cx = t.cx + collected.shiftX, cy = t.cy + collected.shiftY, cz = t.cz + collected.shiftZ;

      minX = Math.min(minX, ax, bx, cx);
      minY = Math.min(minY, ay, by, cy);
      minZ = Math.min(minZ, az, bz, cz);
      maxX = Math.max(maxX, ax, bx, cx);
      maxY = Math.max(maxY, ay, by, cy);
      maxZ = Math.max(maxZ, az, bz, cz);

      vA.set(ax, ay, az);
      vB.set(bx, by, bz);
      vC.set(cx, cy, cz);
      cb.subVectors(vC, vB);
      ab.subVectors(vA, vB);
      cb.cross(ab).normalize();

      dv.setFloat32(offset, cb.x, true);
      dv.setFloat32(offset + 4, cb.y, true);
      dv.setFloat32(offset + 8, cb.z, true);
      dv.setFloat32(offset + 12, ax, true);
      dv.setFloat32(offset + 16, ay, true);
      dv.setFloat32(offset + 20, az, true);
      dv.setFloat32(offset + 24, bx, true);
      dv.setFloat32(offset + 28, by, true);
      dv.setFloat32(offset + 32, bz, true);
      dv.setFloat32(offset + 36, cx, true);
      dv.setFloat32(offset + 40, cy, true);
      dv.setFloat32(offset + 44, cz, true);
      dv.setUint16(offset + 48, 0, true);
      offset += 50;
    }

    const safePrefix = baseFilePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
    out.push({
      plasticId,
      spec,
      fileName: `${safePrefix}__${plasticId}.stl`,
      buffer: arrayBuffer,
      stats: {
        byteLength: bufferLength,
        triangleCount: tris.length,
        boundingBoxMm: {
          min: [Number(minX.toFixed(2)), Number(minY.toFixed(2)), Number(minZ.toFixed(2))],
          max: [Number(maxX.toFixed(2)), Number(maxY.toFixed(2)), Number(maxZ.toFixed(2))],
          size: [
            Number((maxX - minX).toFixed(2)),
            Number((maxY - minY).toFixed(2)),
            Number((maxZ - minZ).toFixed(2)),
          ],
        },
      },
    });
  }

  return out;
}

import * as THREE from 'three';

export interface StlExportStats {
  byteLength: number;
  triangleCount: number;
  boundingBoxMm: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
}

export interface StlExportOptions {
  format?: 'binary' | 'ascii';
  scaleMultiplier?: number;
  unitSystem?: 'mm' | 'cm';
  centerOnBed?: boolean;
  headerLabel?: string;
}

/**
 * Unified Binary/ASCII STL generator with scaling, unit selection (mm/cm), and bed-centering.
 */
export function buildStlFromObject3D(
  rootObject: THREE.Object3D,
  options: StlExportOptions = {}
): { data: ArrayBuffer | string; stats: StlExportStats; format: 'binary' | 'ascii' } {
  const format = options.format ?? 'binary';
  const unitFactor = options.unitSystem === 'cm' ? 0.1 : 1;
  const userScale = Math.max(0.05, Math.min(20, options.scaleMultiplier ?? 1));
  const totalScale = userScale * unitFactor;
  const headerLabel = options.headerLabel ?? 'BELAYA BASHNYA UZTM 1931 LAMP CAD';
  const centerOnBed = options.centerOnBed ?? false;

  rootObject.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  rootObject.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (mesh.userData?.nonPrintable === true) return;
      if (isHiddenBySplitHierarchy(mesh, rootObject)) return;
      meshes.push(mesh);
    }
  });

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  // First pass: collect triangles in Slicer Z-up coordinates so centerOnBed & bounds work accurately
  const triList: Array<[number, number, number, number, number, number, number, number, number]> = [];
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (const mesh of meshes) {
    const geom = mesh.geometry;
    if (!geom || !geom.attributes.position) continue;
    const posAttr = geom.attributes.position;
    const indexAttr = geom.index;
    const matrixWorld = mesh.matrixWorld;
    const isMirrored = matrixWorld.determinant() < 0;
    const count = indexAttr ? indexAttr.count : posAttr.count;

    for (let i = 0; i + 2 < count; i += 3) {
      const a = indexAttr ? indexAttr.getX(i) : i;
      const b = indexAttr ? indexAttr.getX(i + 1) : i + 1;
      const c = indexAttr ? indexAttr.getX(i + 2) : i + 2;

      vA.fromBufferAttribute(posAttr, a).applyMatrix4(matrixWorld);
      vB.fromBufferAttribute(posAttr, isMirrored ? c : b).applyMatrix4(matrixWorld);
      vC.fromBufferAttribute(posAttr, isMirrored ? b : c).applyMatrix4(matrixWorld);

      const ax = vA.x * totalScale;
      const ay = -vA.z * totalScale;
      const az = vA.y * totalScale;
      const bx = vB.x * totalScale;
      const by = -vB.z * totalScale;
      const bz = vB.y * totalScale;
      const cx = vC.x * totalScale;
      const cy = -vC.z * totalScale;
      const cz = vC.y * totalScale;

      triList.push([ax, ay, az, bx, by, bz, cx, cy, cz]);

      if (ax < minX) minX = ax;
      if (bx < minX) minX = bx;
      if (cx < minX) minX = cx;
      if (ax > maxX) maxX = ax;
      if (bx > maxX) maxX = bx;
      if (cx > maxX) maxX = cx;

      if (ay < minY) minY = ay;
      if (by < minY) minY = by;
      if (cy < minY) minY = cy;
      if (ay > maxY) maxY = ay;
      if (by > maxY) maxY = by;
      if (cy > maxY) maxY = cy;

      if (az < minZ) minZ = az;
      if (bz < minZ) minZ = bz;
      if (cz < minZ) minZ = cz;
      if (az > maxZ) maxZ = az;
      if (bz > maxZ) maxZ = bz;
      if (cz > maxZ) maxZ = cz;
    }
  }

  const totalTriangles = triList.length;
  if (totalTriangles === 0) {
    minX = minY = minZ = 0;
    maxX = maxY = maxZ = 0;
  }

  let shiftX = 0;
  let shiftY = 0;
  let shiftZ = 0;
  if (centerOnBed && totalTriangles > 0) {
    shiftX = -(minX + maxX) * 0.5;
    shiftY = -(minY + maxY) * 0.5;
    shiftZ = -minZ;
    minX += shiftX;
    maxX += shiftX;
    minY += shiftY;
    maxY += shiftY;
    minZ += shiftZ;
    maxZ += shiftZ;
  }

  const stats: StlExportStats = {
    byteLength: 0,
    triangleCount: totalTriangles,
    boundingBoxMm: {
      min: [Number(minX.toFixed(2)), Number(minY.toFixed(2)), Number(minZ.toFixed(2))],
      max: [Number(maxX.toFixed(2)), Number(maxY.toFixed(2)), Number(maxZ.toFixed(2))],
      size: [
        Number((maxX - minX).toFixed(2)),
        Number((maxY - minY).toFixed(2)),
        Number((maxZ - minZ).toFixed(2)),
      ],
    },
  };

  if (format === 'ascii') {
    const safeName = headerLabel.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'cad_model';
    const lines: string[] = [`solid ${safeName}`];
    for (let i = 0; i < totalTriangles; i++) {
      const t = triList[i];
      vA.set(t[0] + shiftX, t[1] + shiftY, t[2] + shiftZ);
      vB.set(t[3] + shiftX, t[4] + shiftY, t[5] + shiftZ);
      vC.set(t[6] + shiftX, t[7] + shiftY, t[8] + shiftZ);
      cb.subVectors(vC, vB);
      ab.subVectors(vA, vB);
      cb.cross(ab).normalize();
      lines.push(
        `  facet normal ${cb.x.toFixed(6)} ${cb.y.toFixed(6)} ${cb.z.toFixed(6)}`,
        '    outer loop',
        `      vertex ${vA.x.toFixed(4)} ${vA.y.toFixed(4)} ${vA.z.toFixed(4)}`,
        `      vertex ${vB.x.toFixed(4)} ${vB.y.toFixed(4)} ${vB.z.toFixed(4)}`,
        `      vertex ${vC.x.toFixed(4)} ${vC.y.toFixed(4)} ${vC.z.toFixed(4)}`,
        '    endloop',
        '  endfacet'
      );
    }
    lines.push(`endsolid ${safeName}`);
    const asciiText = lines.join('\n');
    stats.byteLength = asciiText.length;
    return { data: asciiText, stats, format: 'ascii' };
  }

  const bufferLength = 84 + totalTriangles * 50;
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const dataView = new DataView(arrayBuffer);

  const safeHeader = headerLabel.slice(0, 79);
  for (let i = 0; i < 80; i++) {
    dataView.setUint8(i, i < safeHeader.length ? safeHeader.charCodeAt(i) : 32);
  }
  dataView.setUint32(80, totalTriangles, true);

  let offset = 84;
  for (let i = 0; i < totalTriangles; i++) {
    const t = triList[i];
    vA.set(t[0] + shiftX, t[1] + shiftY, t[2] + shiftZ);
    vB.set(t[3] + shiftX, t[4] + shiftY, t[5] + shiftZ);
    vC.set(t[6] + shiftX, t[7] + shiftY, t[8] + shiftZ);
    cb.subVectors(vC, vB);
    ab.subVectors(vA, vB);
    cb.cross(ab).normalize();

    dataView.setFloat32(offset, cb.x, true);
    dataView.setFloat32(offset + 4, cb.y, true);
    dataView.setFloat32(offset + 8, cb.z, true);
    dataView.setFloat32(offset + 12, vA.x, true);
    dataView.setFloat32(offset + 16, vA.y, true);
    dataView.setFloat32(offset + 20, vA.z, true);
    dataView.setFloat32(offset + 24, vB.x, true);
    dataView.setFloat32(offset + 28, vB.y, true);
    dataView.setFloat32(offset + 32, vB.z, true);
    dataView.setFloat32(offset + 36, vC.x, true);
    dataView.setFloat32(offset + 40, vC.y, true);
    dataView.setFloat32(offset + 44, vC.z, true);
    dataView.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  stats.byteLength = bufferLength;
  return { data: arrayBuffer, stats, format: 'binary' };
}

function isHiddenBySplitHierarchy(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.hiddenBySplit === true) return true;
    if (cur === stopAt) break;
    cur = cur.parent;
  }
  return false;
}

/**
 * Generates a standard 80-byte + 4-byte count + N*50-byte Binary STL ArrayBuffer
 * from any Three.js Object3D or Group hierarchy.
 * Converts Three.js Y-up coordinates into standard 3D slicer Z-up coordinates (mm).
 */
export function buildBinaryStlFromObject3D(
  rootObject: THREE.Object3D,
  headerLabel = 'BELAYA BASHNYA UZTM 1931 LAMP CAD'
): { buffer: ArrayBuffer; stats: StlExportStats } {
  rootObject.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  rootObject.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      // Skip pure helper/glow sprites that are marked non-printable or split-hidden
      if (mesh.userData?.nonPrintable === true) return;
      if (isHiddenBySplitHierarchy(mesh, rootObject)) return;
      meshes.push(mesh);
    }
  });

  // First pass: count triangles
  let totalTriangles = 0;
  for (const mesh of meshes) {
    const geom = mesh.geometry;
    if (!geom || !geom.attributes.position) continue;
    const index = geom.index;
    const vertexCount = index ? index.count : geom.attributes.position.count;
    totalTriangles += Math.floor(vertexCount / 3);
  }

  const bufferLength = 84 + totalTriangles * 50;
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const dataView = new DataView(arrayBuffer);

  // Write 80-byte ASCII header
  const safeHeader = headerLabel.slice(0, 79);
  for (let i = 0; i < 80; i++) {
    dataView.setUint8(i, i < safeHeader.length ? safeHeader.charCodeAt(i) : 32);
  }

  // Write uint32 triangle count (little-endian)
  dataView.setUint32(80, totalTriangles, true);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  const updateBounds = (x: number, y: number, z: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  };

  // Convert Three.js Y-up (X right, Y up, Z front) to Slicer Z-up (X right, Y back, Z up)
  // Reflection-free right-handed rotation (+90 deg around X: x' = x, y' = -z, z' = y)
  const toSlicerCoords = (v: THREE.Vector3) => {
    const sx = v.x;
    const sy = -v.z;
    const sz = v.y;
    v.set(sx, sy, sz);
  };

  let offset = 84;

  for (const mesh of meshes) {
    const geom = mesh.geometry;
    if (!geom || !geom.attributes.position) continue;
    const posAttr = geom.attributes.position;
    const indexAttr = geom.index;
    const matrixWorld = mesh.matrixWorld;
    const isMirrored = matrixWorld.determinant() < 0;

    const count = indexAttr ? indexAttr.count : posAttr.count;

    for (let i = 0; i + 2 < count; i += 3) {
      const a = indexAttr ? indexAttr.getX(i) : i;
      const b = indexAttr ? indexAttr.getX(i + 1) : i + 1;
      const c = indexAttr ? indexAttr.getX(i + 2) : i + 2;

      vA.fromBufferAttribute(posAttr, a).applyMatrix4(matrixWorld);
      vB.fromBufferAttribute(posAttr, isMirrored ? c : b).applyMatrix4(matrixWorld);
      vC.fromBufferAttribute(posAttr, isMirrored ? b : c).applyMatrix4(matrixWorld);

      toSlicerCoords(vA);
      toSlicerCoords(vB);
      toSlicerCoords(vC);

      updateBounds(vA.x, vA.y, vA.z);
      updateBounds(vB.x, vB.y, vB.z);
      updateBounds(vC.x, vC.y, vC.z);

      cb.subVectors(vC, vB);
      ab.subVectors(vA, vB);
      cb.cross(ab).normalize();

      // Normal vector
      dataView.setFloat32(offset, cb.x, true);
      dataView.setFloat32(offset + 4, cb.y, true);
      dataView.setFloat32(offset + 8, cb.z, true);

      // Vertex 1
      dataView.setFloat32(offset + 12, vA.x, true);
      dataView.setFloat32(offset + 16, vA.y, true);
      dataView.setFloat32(offset + 20, vA.z, true);

      // Vertex 2
      dataView.setFloat32(offset + 24, vB.x, true);
      dataView.setFloat32(offset + 28, vB.y, true);
      dataView.setFloat32(offset + 32, vB.z, true);

      // Vertex 3
      dataView.setFloat32(offset + 36, vC.x, true);
      dataView.setFloat32(offset + 40, vC.y, true);
      dataView.setFloat32(offset + 44, vC.z, true);

      // Attribute byte count (uint16 = 0)
      dataView.setUint16(offset + 48, 0, true);
      offset += 50;
    }
  }

  if (totalTriangles === 0) {
    minX = minY = minZ = 0;
    maxX = maxY = maxZ = 0;
  }

  return {
    buffer: arrayBuffer,
    stats: {
      byteLength: bufferLength,
      triangleCount: totalTriangles,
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
  };
}

/**
 * Generates Wavefront OBJ text string from any Three.js Object3D hierarchy (in Z-up mm).
 */
export function buildObjFromObject3D(
  rootObject: THREE.Object3D,
  objectName = 'belaya_bashnya_lamp'
): string {
  rootObject.updateMatrixWorld(true);
  const lines: string[] = [
    `# Belaya Bashnya (White Tower of Uralmash 1929-1931) 3D-Printable Lamp`,
    `# Units: millimeters (Z-up)`,
    `o ${objectName}`,
  ];

  let vertexOffset = 1;
  const v = new THREE.Vector3();

  rootObject.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    if (mesh.userData?.nonPrintable === true) return;
    if (isHiddenBySplitHierarchy(mesh, rootObject)) return;
    const geom = mesh.geometry;
    if (!geom || !geom.attributes.position) return;

    const posAttr = geom.attributes.position;
    const indexAttr = geom.index;
    const matrixWorld = mesh.matrixWorld;

    lines.push(`g ${mesh.name || 'part'}`);

    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(matrixWorld);
      const sx = v.x.toFixed(3);
      const sy = (-v.z).toFixed(3);
      const sz = v.y.toFixed(3);
      lines.push(`v ${sx} ${sy} ${sz}`);
    }

    if (indexAttr) {
      for (let i = 0; i + 2 < indexAttr.count; i += 3) {
        const a = vertexOffset + indexAttr.getX(i);
        const b = vertexOffset + indexAttr.getX(i + 1);
        const c = vertexOffset + indexAttr.getX(i + 2);
        lines.push(`f ${a} ${b} ${c}`);
      }
    } else {
      for (let i = 0; i + 2 < posAttr.count; i += 3) {
        const a = vertexOffset + i;
        const b = vertexOffset + i + 1;
        const c = vertexOffset + i + 2;
        lines.push(`f ${a} ${b} ${c}`);
      }
    }

    vertexOffset += posAttr.count;
  });

  return lines.join('\n');
}

/**
 * Triggers a browser file download from an ArrayBuffer or string.
 */
export function triggerBrowserDownload(data: ArrayBuffer | string, fileName: string, mimeType: string): void {
  const blob =
    typeof data === 'string'
      ? new Blob([data], { type: mimeType })
      : new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

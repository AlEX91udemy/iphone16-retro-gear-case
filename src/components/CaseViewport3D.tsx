import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  IPHONE_CASE_KINEMATICS,
  buildIphone16CaseModel,
} from '../cad/iphoneCaseGeometry';
import type { GeneratedArchiveModel } from '../cad/constructivismArchive';

export type CameraPresetId =
  | 'hero'
  | 'back'
  | 'front'
  | 'slider_side'
  | 'buttons_side'
  | 'bottom';

export interface CaseViewport3DProps {
  clearanceToleranceMm: number;
  shutterOpen: number;
  explodedFactor: number;
  hiddenParts: ReadonlySet<string>;
  cameraPreset: { id: CameraPresetId; tick: number };
  onModelBuilt?: (model: GeneratedArchiveModel) => void;
}

export const CaseViewport3D: React.FC<CaseViewport3DProps> = ({
  clearanceToleranceMm,
  shutterOpen,
  explodedFactor,
  hiddenParts,
  cameraPreset,
  onModelBuilt,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    renderer: THREE.WebGLRenderer;
    model: GeneratedArchiveModel | null;
    restPositions: Map<string, THREE.Vector3>;
    onModelBuilt?: (model: GeneratedArchiveModel) => void;
  } | null>(null);

  useEffect(() => {
    if (sceneCtxRef.current) sceneCtxRef.current.onModelBuilt = onModelBuilt;
  }, [onModelBuilt]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141210');

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      2000
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 60;
    controls.maxDistance = 600;

    // Warm studio lighting matching Cassette Futurism / NASA-punk renders
    const hemi = new THREE.HemisphereLight('#f5f1e8', '#3c3630', 1.15);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff8eb', 1.85);
    key.position.set(-140, 190, 170);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#d8e6f8', 0.85);
    rim.position.set(160, 120, -140);
    scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(165, 165, 2, 64),
      new THREE.MeshStandardMaterial({ color: '#24211d', roughness: 0.9, metalness: 0.05 })
    );
    floor.position.y = -1.2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(280, 28, '#7f1d1d', '#3a352f');
    grid.position.y = -0.1;
    scene.add(grid);

    sceneCtxRef.current = {
      scene,
      camera,
      controls,
      renderer,
      model: null,
      restPositions: new Map(),
      onModelBuilt,
    };

    const applyPreset = (id: CameraPresetId) => {
      const midY = 76;
      const dist = 218;
      if (id === 'hero') {
        camera.position.set(-dist * 0.46, midY + dist * 0.24, dist * 0.86);
      } else if (id === 'back') {
        camera.position.set(0, midY, dist);
      } else if (id === 'front') {
        camera.position.set(-dist * 0.36, midY + dist * 0.14, -dist * 0.92);
      } else if (id === 'slider_side') {
        camera.position.set(-dist * 0.96, midY + 12, dist * 0.28);
      } else if (id === 'buttons_side') {
        camera.position.set(dist * 0.96, midY + 12, dist * 0.28);
      } else if (id === 'bottom') {
        camera.position.set(0, -155, 85);
      }
      controls.target.set(0, midY, 0);
      controls.update();
    };
    applyPreset('hero');

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  // Rebuild model when clearance tolerance changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    if (ctx.model) {
      ctx.scene.remove(ctx.model.rootGroup);
      ctx.model.rootGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
    }

    const built = buildIphone16CaseModel({
      clearanceToleranceMm,
      printSpeedMmPerSec: 120,
    });
    ctx.model = built;
    ctx.restPositions.clear();
    Object.entries(built.moduleGroups).forEach(([id, grp]) => {
      ctx.restPositions.set(id, grp.position.clone());
    });
    ctx.scene.add(built.rootGroup);
    ctx.onModelBuilt?.(built);
  }, [clearanceToleranceMm]);

  // Apply mechanism kinematics, exploded view, and per-part visibility
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    const model = ctx?.model;
    if (!ctx || !model) return;

    const mechT = THREE.MathUtils.clamp(shutterOpen, 0, 1);
    const thetaUp =
      (IPHONE_CASE_KINEMATICS.shutterStrokeMm * mechT) / IPHONE_CASE_KINEMATICS.rSmallMm;
    const thetaLarge = -thetaUp * IPHONE_CASE_KINEMATICS.gearRatioSmallToLarge;
    const thetaDown = -thetaLarge * IPHONE_CASE_KINEMATICS.gearRatioLargeToDown;

    Object.entries(model.moduleGroups).forEach(([partId, grp]) => {
      grp.visible = !hiddenParts.has(partId);

      const rest = ctx.restPositions.get(partId) || new THREE.Vector3();
      const explode = model.moduleOffsets[partId] || [0, 0, 0];
      const dx = partId === 'part_2_shutter' ? -IPHONE_CASE_KINEMATICS.shutterStrokeMm * mechT : 0;
      const dy = partId === 'part_5_slider_button' ? -IPHONE_CASE_KINEMATICS.sliderStrokeMm * mechT : 0;

      grp.position.set(
        rest.x + dx + explode[0] * explodedFactor,
        rest.y + dy + explode[1] * explodedFactor,
        rest.z + explode[2] * explodedFactor
      );

      if (partId === 'part_6_gears') {
        grp.children.forEach((child) => {
          const role = child.userData?.gearRole as 'large' | 'up' | 'down' | undefined;
          if (role === 'up') {
            child.rotation.z = thetaUp;
          } else if (role === 'large') {
            child.rotation.z = thetaLarge;
          } else if (role === 'down') {
            child.rotation.z = thetaDown;
          }
        });
      }
    });
  }, [shutterOpen, explodedFactor, hiddenParts, clearanceToleranceMm]);

  // Camera preset switcher
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const { camera, controls } = ctx;
    const midY = 76;
    const dist = 218;
    switch (cameraPreset.id) {
      case 'hero':
        camera.position.set(-dist * 0.46, midY + dist * 0.24, dist * 0.86);
        break;
      case 'back':
        camera.position.set(0, midY, dist);
        break;
      case 'front':
        camera.position.set(-dist * 0.36, midY + dist * 0.14, -dist * 0.92);
        break;
      case 'slider_side':
        camera.position.set(-dist * 0.96, midY + 12, dist * 0.28);
        break;
      case 'buttons_side':
        camera.position.set(dist * 0.96, midY + 12, dist * 0.28);
        break;
      case 'bottom':
        camera.position.set(0, -155, 85);
        break;
    }
    controls.target.set(0, midY, 0);
    controls.update();
  }, [cameraPreset]);

  return <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
};

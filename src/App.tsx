import React, { useEffect, useState } from 'react';
import {
  Camera,
  Download,
  Eye,
  EyeOff,
  Layers,
  Package,
  Pause,
  Play,
  Sliders,
} from 'lucide-react';
import { CaseViewport3D, type CameraPresetId } from './components/CaseViewport3D';
import {
  IPHONE_16_CASE_SPEC,
  IPHONE_CASE_KINEMATICS,
} from './cad/iphoneCaseGeometry';
import type { GeneratedArchiveModel } from './cad/constructivismArchive';
import { buildStlFromObject3D } from './cad/stlExporter';
import { buildMultiColor3mfFromObject3D } from './cad/threemfExporter';

function downloadBlob(data: ArrayBuffer | BlobPart, fileName: string, mime: string) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const CAMERA_BUTTONS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'hero', label: '3/4 Герой' },
  { id: 'back', label: 'Спинка (+Z)' },
  { id: 'front', label: 'Внутри (-Z)' },
  { id: 'slider_side', label: 'Ползунок' },
  { id: 'buttons_side', label: 'Кнопки' },
  { id: 'bottom', label: 'USB-C низ' },
];

export default function App() {
  const [toleranceMm, setToleranceMm] = useState(0.25);
  const [shutterOpen, setShutterOpen] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [explodedFactor, setExplodedFactor] = useState(0);
  const [hiddenParts, setHiddenParts] = useState<Set<string>>(() => new Set());
  const [cameraPreset, setCameraPreset] = useState<{ id: CameraPresetId; tick: number }>({
    id: 'hero',
    tick: 0,
  });
  const [model, setModel] = useState<GeneratedArchiveModel | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const phase = (now - t0) / 1400;
      setShutterOpen(0.5 - 0.5 * Math.cos(phase));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const togglePart = (id: string) => {
    setHiddenParts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportFullStl = () => {
    if (!model) return;
    const res = buildStlFromObject3D(model.rootGroup, {
      format: 'binary',
      headerLabel: 'IPHONE 16 RETRO GEAR CASE V2 APPLE ADG 1:1',
    });
    downloadBlob(res.data, 'iphone16_retro_gear_case_v2_full.stl', 'model/stl');
  };

  const handleExport3mf = () => {
    if (!model) return;
    const res = buildMultiColor3mfFromObject3D(model.rootGroup, {
      modelTitle: IPHONE_16_CASE_SPEC.titleRu,
    });
    downloadBlob(res.buffer, 'iphone16_retro_gear_case_v2.3mf', 'model/3mf');
  };

  const handleExportPartStl = (partId: string, fileName: string) => {
    const grp = model?.moduleGroups[partId];
    if (!grp) return;
    const res = buildStlFromObject3D(grp, {
      format: 'binary',
      centerOnBed: true,
      headerLabel: `IPHONE 16 CASE V2 - ${partId.toUpperCase()}`,
    });
    downloadBlob(res.data, fileName, 'model/stl');
  };

  const totalGrams = model
    ? Object.values(model.moduleStats).reduce((s, m) => s + m.estimatedGrams, 0)
    : 0;

  return (
    <div className="h-screen w-screen flex bg-stone-950 text-stone-100 overflow-hidden">
      {/* Left Engineering Sidebar */}
      <aside className="w-[340px] shrink-0 border-r border-stone-800/90 bg-stone-900/75 flex flex-col">
        <div className="px-4 py-3.5 border-b border-stone-800">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-orange-400">
              Apple ADG 1:1 · V3 · TPU 95A + PLA
            </span>
            <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
              Watertight · 7 det.
            </span>
          </div>
          <h1 className="text-base font-bold text-stone-100 mt-1">
            Чехол iPhone 16 — Механика V3
          </h1>
          <p className="text-xs text-stone-400 mt-0.5">
            {IPHONE_16_CASE_SPEC.realDimensionsRu}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Mechanism Slider */}
          <section className="rounded-lg border border-orange-500/30 bg-stone-950/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-orange-300 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                Ход шторки камеры
              </span>
              <span className="font-mono text-stone-300">
                {Math.round(shutterOpen * 100)}% (
                {(shutterOpen * IPHONE_CASE_KINEMATICS.shutterStrokeMm).toFixed(1)} мм)
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={shutterOpen}
              onChange={(e) => {
                setIsPlaying(false);
                setShutterOpen(Number(e.target.value));
              }}
              className="w-full accent-orange-500 cursor-pointer"
            />
            <div className="flex gap-1.5">
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setShutterOpen(0);
                }}
                className="flex-1 py-1 text-xs rounded bg-stone-800 hover:bg-stone-700 transition"
              >
                Закрыта (0%)
              </button>
              <button
                onClick={() => {
                  setIsPlaying(false);
                  setShutterOpen(1);
                }}
                className="flex-1 py-1 text-xs rounded bg-orange-600/80 hover:bg-orange-600 transition font-medium"
              >
                Открыта (100%)
              </button>
              <button
                onClick={() => setIsPlaying((p) => !p)}
                className="px-2.5 py-1 text-xs rounded bg-stone-800 hover:bg-stone-700 transition flex items-center gap-1"
              >
                {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                Ход
              </button>
            </div>
          </section>

          {/* Exploded View & Tolerance */}
          <section className="rounded-lg border border-stone-800 bg-stone-950/40 p-3 space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-stone-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-stone-400" />
                  Взрыв-схема (Разборка)
                </span>
                <span className="font-mono text-stone-400">{Math.round(explodedFactor * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explodedFactor}
                onChange={(e) => setExplodedFactor(Number(e.target.value))}
                className="w-full accent-stone-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-stone-300">Зазор печати (Tolerance)</span>
                <span className="font-mono text-stone-400">±{toleranceMm.toFixed(2)} мм</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.45}
                step={0.05}
                value={toleranceMm}
                onChange={(e) => setToleranceMm(Number(e.target.value))}
                className="w-full accent-stone-400 cursor-pointer"
              />
            </div>
          </section>

          {/* 7 Parts Inspector & Per-part STL */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-stone-400 px-0.5">
              <span className="font-medium uppercase tracking-wider text-[11px]">
                Детали сборки ({IPHONE_16_CASE_SPEC.modules.length})
              </span>
              <span className="font-mono">{totalGrams.toFixed(1)} г сумм.</span>
            </div>
            {IPHONE_16_CASE_SPEC.modules.map((mod) => {
              const st = model?.moduleStats[mod.id];
              const isHidden = hiddenParts.has(mod.id);
              return (
                <div
                  key={mod.id}
                  className="rounded-md border border-stone-800/80 bg-stone-950/50 px-2.5 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-stone-200 truncate">
                      {mod.codeName}: {mod.titleRu}
                    </div>
                    {st && (
                      <div className="text-[11px] font-mono text-stone-400">
                        {st.widthMm}×{st.heightMm}×{st.depthMm} мм · {st.estimatedGrams.toFixed(1)} г
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => togglePart(mod.id)}
                      title={isHidden ? 'Показать' : 'Скрыть'}
                      className="p-1.5 rounded bg-stone-800/80 hover:bg-stone-700 text-stone-300"
                    >
                      {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => handleExportPartStl(mod.id, mod.fileName)}
                      title={`Скачать ${mod.fileName}`}
                      className="p-1.5 rounded bg-stone-800/80 hover:bg-orange-600 text-stone-300 hover:text-white transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        </div>

        {/* Bottom Export Bar */}
        <div className="p-3 border-t border-stone-800 bg-stone-950/80 flex gap-2">
          <button
            onClick={handleExport3mf}
            className="flex-1 py-2 px-3 rounded-md bg-orange-600 hover:bg-orange-500 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <Package className="w-3.5 h-3.5" />
            Скачать 3MF (3 цвета)
          </button>
          <button
            onClick={handleExportFullStl}
            className="flex-1 py-2 px-3 rounded-md bg-stone-800 hover:bg-stone-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Полный STL
          </button>
        </div>
      </aside>

      {/* Main 3D Viewport */}
      <main className="flex-1 relative">
        <CaseViewport3D
          clearanceToleranceMm={toleranceMm}
          shutterOpen={shutterOpen}
          explodedFactor={explodedFactor}
          hiddenParts={hiddenParts}
          cameraPreset={cameraPreset}
          onModelBuilt={setModel}
        />

        {/* Camera Preset Bar */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-stone-900/90 border border-stone-700/80 backdrop-blur">
          <Camera className="w-3.5 h-3.5 text-stone-400 mr-1" />
          {CAMERA_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              onClick={() => setCameraPreset((p) => ({ id: btn.id, tick: p.tick + 1 }))}
              className={`px-2.5 py-1 rounded-full text-xs transition ${
                cameraPreset.id === btn.id
                  ? 'bg-orange-600 text-white font-medium'
                  : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}

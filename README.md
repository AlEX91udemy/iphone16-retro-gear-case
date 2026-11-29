# Чехол iPhone 16 V2 — Retro Mechanical Gear Case (Apple ADG 1:1)

Автономный 3D-CAD проект и генератор STL / 3MF для печати механического чехла для **iPhone 16** (7 деталей, 3 шестерни, 3 винта M2, 1:1 вырезы по официальной документации Apple Accessory Design Guidelines `iphone-16.pdf`, 2024-09-19).

## Состав сборки (7 герметичных деталей)

1. `part_1_main_case` (`pla_desert_tan`) — корпус с 45° фасками сзади и со стороны экрана, овальными вырезами кнопок и портов (Action, Vol+/Vol-, Power, Camera Control, USB-C, Mic, Speaker), окном «песочные часы» и глухим внутренним полом.
2. `part_2_shutter` (`pla_charcoal`) — S-образная выдвижная шторка с объёмными трапециевидными рёбрами хвата и 11-зубой рейкой (`ход 43.2 мм`).
3. `part_3_inner_plate` (`pla_charcoal`) — L-образная внутренняя прижимная пластина.
4. `part_4_camera_bezel` (`pla_safety_orange`) — рамка блока камер 1:1 (`20.4×37.8 мм` пилюля + `Ø7.2 мм` вспышка).
5. `part_5_slider_button` (`pla_safety_orange`) — боковая кнопка-ползунок с тактильными бороздками и вертикальной 10-зубой рейкой (`ход 8.5 мм`).
6. `part_6_gears` (`pla_safety_orange`) — кинематический блок из 3 шестерён (`Z=22`, `2×Z=12`, модуль `m=0.8`).
7. `part_7_kickstand` (`pla_desert_tan`) — потайная откидная подставка с рифлением внутри и выемкой под палец снаружи.

## Запуск одной командой

После клонирования проекта достаточно выполнить **одну команду**:

```bash
npm start
```

Скрипт [scripts/start.mjs](scripts/start.mjs) сам проверит и при необходимости установит зависимости (`npm install`), поднимет сервер Vite на `http://localhost:3001` и автоматически откроет 3D-студию в браузере.

На Windows также можно запустить двойным кликом [`start.bat`](start.bat) (или выполнить всё в одну строку после клонирования):

```bash
git clone https://github.com/AlEX91udemy/iphone16-retro-gear-case.git && cd iphone16-retro-gear-case && npm start
```

### Другие команды

```bash
npm run dev      # Запуск 3D-студии на http://localhost:3001 без автооткрытия браузера
npm run test     # Watertight-проверка 7 деталей + 12 лучевых проверок Apple ADG 1:1
npm run lint     # Проверка TypeScript (tsc --noEmit)
npm run build    # Production-сборка Vite
```

## Ключевые файлы для доработки

- `src/cad/iphoneCaseGeometry.ts` — вся 3D-геометрия, S-кривая шторки, фаски (`buildChamferedSlabGeom`), размеры Apple ADG 1:1 и кинематика.
- `src/cad/filamentPalette.ts` — цвета и параметры филаментов (`pla_desert_tan`, `pla_charcoal`, `pla_safety_orange`).
- `src/cad/iphoneCase.test.ts` — автотест герметичности (`openEdges === 0`) и 1:1 зазоров.

import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Path,
  PMREMGenerator,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { between, paintFelt, type FeltColors, type TableShape } from './feltTexture';

/**
 * Renders a casino table (glossy mahogany rail with chrome cup holders, printed felt, apron and
 * pedestal) into a canvas with three.js. The scene is drawn once per change (size, theme, felt
 * colour), never in a loop, so it costs nothing while the game is idle.
 *
 * World units are CSS pixels. The camera is orthographic and tilted so the top of the rail lands
 * exactly on the box the page reserves for the table; the apron and pedestal hang below it.
 */

export interface TableLook {
  felt: FeltColors;
  /** Darker, satin wood for the night theme. */
  night: boolean;
}

export interface TableLayout {
  /** Where to place the canvas relative to the table box's top-left corner (CSS px). */
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TableRenderer {
  update(width: number, height: number, look: TableLook, pixelRatio: number): TableLayout | null;
  dispose(): void;
}

export interface TableSceneOptions {
  shape: TableShape;
  /**
   * classic: tilted view, mahogany rail with chrome cup holders, printed seat numbers.
   * overhead: seen from above, black padded leather bumper and gold piping (blackjack always).
   */
  style?: TableStyle;
  seatAngles: readonly number[];
  /** false = no printed lettering on the cloth. */
  lettering?: boolean;
}

export type TableStyle = 'classic' | 'overhead';

/** Camera tilt: classic tables are seen at an angle, overhead ones from almost straight above. */
const ELEVATION_DEG: Record<TableStyle, number> = { classic: 52, overhead: 76 };
const OUTLINE_POINTS = 160;

type Outline = Vector2[]; // (x, z) pairs, z towards the viewer

interface Dims {
  /** Round tables: 2 = ellipse, higher = squarer "racetrack" poker table. */
  power: number;
  a: number; // outer half-width
  b: number; // outer half-depth (round) or full depth (half)
  zBack: number; // back edge for the half table
  /** Blackjack: the dealer's cut-out, a circle centred behind the back edge. */
  notchR: number;
  notchZ: number;
  /** Blackjack: rounding of the two back corners. */
  cornerR: number;
}

function outline(shape: TableShape, d: Dims, inset: number, backInset = inset): Outline {
  const pts: Outline = [];
  if (shape === 'round') {
    const a = d.a - inset;
    const b = d.b - inset;
    const e = 2 / d.power;
    for (let i = 0; i < OUTLINE_POINTS; i++) {
      const t = (i / OUTLINE_POINTS) * Math.PI * 2;
      const ct = Math.cos(t);
      const st = Math.sin(t);
      pts.push(new Vector2(a * Math.sign(ct) * Math.abs(ct) ** e, b * Math.sign(st) * Math.abs(st) ** e));
    }
    return pts;
  }
  // Kidney (blackjack) table: a big front arc, rounded back corners and the dealer's cut-out.
  const a = d.a - inset;
  const z0 = d.zBack + backInset;
  const depth = d.b - inset - backInset;
  const corner = Math.max(0, d.cornerR - inset * 0.5);
  // Front arc from the right back corner round to the left one (ellipse centred on the back edge).
  for (let i = 0; i <= OUTLINE_POINTS; i++) {
    const t = (i / OUTLINE_POINTS) * Math.PI;
    let x = a * Math.cos(t);
    let z = z0 + depth * Math.sin(t);
    // Pull the points near the back corners in a little so the corners are rounded.
    const fromCorner = Math.min(t, Math.PI - t) * depth;
    if (corner > 0 && fromCorner < corner) {
      const k = 1 - fromCorner / corner;
      x -= Math.sign(x) * corner * 0.3 * k * k;
      z += corner * 0.3 * k * k;
    }
    pts.push(new Vector2(x, z));
  }
  // Back edge from left to right, dipping round the dealer.
  const nr = d.notchR + inset;
  const steps = 64;
  for (let i = 1; i < steps; i++) {
    const x = -a + (2 * a * i) / steps;
    let z = z0;
    if (Math.abs(x) < nr) z = Math.max(z0, d.notchZ + Math.sqrt(nr * nr - x * x));
    // Rounded back corners.
    const edge = a - Math.abs(x);
    if (corner > 0 && edge < corner) z += corner * 0.3 * (1 - edge / corner) ** 2;
    pts.push(new Vector2(x, z));
  }
  return pts;
}

/** Point on a table outline in a seat direction (degrees, 90 = towards the viewer). */
function pointAt(shape: TableShape, d: Dims, inset: number, angleDeg: number, backInset = inset): Vector2 {
  const t = (angleDeg * Math.PI) / 180;
  if (shape === 'round') return new Vector2((d.a - inset) * Math.cos(t), (d.b - inset) * Math.sin(t));
  const z0 = d.zBack + backInset;
  return new Vector2((d.a - inset) * Math.cos(t), z0 + (d.b - inset - backInset) * Math.sin(t));
}

/** three.js shapes live in the XY plane; we lay them flat with y = -z (see rotateX below). */
function toShape(points: Outline, holes: Outline[] = []): Shape {
  const s = new Shape(points.map((p) => new Vector2(p.x, -p.y)));
  for (const hole of holes) s.holes.push(new Path(hole.map((p) => new Vector2(p.x, -p.y)).reverse()));
  return s;
}

function bounds(points: Outline) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.y);
    maxZ = Math.max(maxZ, p.y);
  }
  return { minX, maxX, minZ, maxZ };
}

export function createTableRenderer(canvas: HTMLCanvasElement, options: TableSceneOptions): TableRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmrem.dispose();

  const hemi = new HemisphereLight(0xffeedd, 0x140804, 0.35);
  const key = new DirectionalLight(0xffeedc, 1.1);
  key.position.set(-0.5, 1.6, 1.1);
  scene.add(hemi, key);

  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  let table: Group | null = null;
  const owned: Array<BufferGeometry | Material | Texture> = [];

  const clearTable = () => {
    if (table) scene.remove(table);
    for (const item of owned.splice(0)) item.dispose();
    table = null;
  };

  const track = <T extends BufferGeometry | Material | Texture>(item: T): T => {
    owned.push(item);
    return item;
  };

  return {
    update(width, height, look, pixelRatio) {
      if (width < 40 || height < 40) return null;
      clearTable();
      const { shape, seatAngles } = options;
      const style: TableStyle = shape === 'half' ? 'overhead' : (options.style ?? 'classic');
      const s = Math.sin((ELEVATION_DEG[style] * Math.PI) / 180);
      const c = Math.cos((ELEVATION_DEG[style] * Math.PI) / 180);

      // Size everything from the box: the back of the rail touches the top of the box and the
      // bottom of the apron at the front touches its bottom, so nothing spills onto the UI below.
      const roughSide = Math.min(width, height / s);
      const kidney = style === 'overhead';
      // Overhead tables get a fat padded leather bumper.
      const railW0 = kidney ? Math.max(14, Math.min(46, roughSide * 0.085)) : Math.max(12, Math.min(34, roughSide * 0.075));
      const apron0 = Math.max(12, Math.min(40, roughSide * 0.065));
      const depth = Math.max(40, (height - (railW0 * 0.5 * 2.1 + apron0) * c) / s);
      const notchR = Math.min(width * 0.1, depth * 0.14);
      const d: Dims =
        shape === 'round'
          ? { power: kidney ? 2.7 : 2, a: width / 2, b: depth / 2, zBack: 0, notchR: 0, notchZ: 0, cornerR: 0 }
          : {
              power: 2,
              a: width / 2,
              b: depth,
              zBack: -depth / 2,
              notchR,
              notchZ: -depth / 2 - notchR * 0.55,
              cornerR: 0,
            };
      const railW = railW0;
      const railH = railW * (kidney ? 0.6 : 0.5);
      const bevel = railW * (kidney ? 0.4 : 0.28);
      const apron = apron0;
      const backInset = railW;

      const group = new Group();
      table = group;

      // --- materials
      const wood = track(
        new MeshPhysicalMaterial({
          color: new Color(look.night ? '#2a0c07' : '#4d0d06'),
          roughness: look.night ? 0.6 : 0.5,
          clearcoat: 0.55,
          clearcoatRoughness: look.night ? 0.3 : 0.08,
          envMapIntensity: 0.16,
        }),
      );
      const apronWood = track(
        new MeshPhysicalMaterial({
          color: new Color(look.night ? '#1c0805' : '#350a05'),
          roughness: 0.55,
          clearcoat: 0.4,
          clearcoatRoughness: 0.12,
          envMapIntensity: 0.14,
        }),
      );
      const leather = track(
        new MeshPhysicalMaterial({
          color: new Color(look.night ? '#060607' : '#0b0c0e'),
          roughness: 0.66,
          clearcoat: 0.22,
          clearcoatRoughness: 0.45,
          envMapIntensity: 0.1,
        }),
      );
      const chrome = track(new MeshStandardMaterial({ color: 0xf2f4f7, metalness: 1, roughness: 0.16, envMapIntensity: 1.2 }));
      const cupInside = track(new MeshStandardMaterial({ color: 0x0c0d10, metalness: 0.6, roughness: 0.35, envMapIntensity: 0.4 }));

      // --- felt with the printed layout
      const feltInset = railW * 0.62;
      const feltOutline = outline(shape, d, feltInset);
      const fb = bounds(feltOutline);
      const fw = fb.maxX - fb.minX;
      const fd = fb.maxZ - fb.minZ;
      const texScale = Math.min(2.2, 2048 / Math.max(fw, fd));
      const texCanvas = document.createElement('canvas');
      texCanvas.width = Math.max(64, Math.round(fw * texScale));
      texCanvas.height = Math.max(64, Math.round(fd * texScale));
      const ctx = texCanvas.getContext('2d');
      if (ctx) {
        const toPx = (p: Vector2) => [(p.x - fb.minX) * texScale, (p.y - fb.minZ) * texScale] as const;
        // Just inside the padded bumper (its rounded edge reaches railW + bevel).
        const pipeInset = railW + bevel + Math.max(7, railW * 0.25);
        const pipe = kidney ? outline(shape, d, pipeInset).map(toPx) : undefined;
        // Overhead poker table: an inner betting line well inside the piping.
        const betLine =
          kidney && shape === 'round'
            ? outline(shape, d, pipeInset + Math.min(d.a, d.b) * 0.3).map(toPx)
            : undefined;
        paintFelt(ctx, {
          shape,
          style,
          colors: look.felt,
          seatAngles,
          width: texCanvas.width,
          height: texCanvas.height,
          ...(pipe ? { pipe } : {}),
          ...(betLine ? { betLine } : {}),
          ...(options.lettering === false ? { lettering: false } : {}),
        });
      }
      const feltTex = track(new CanvasTexture(texCanvas));
      feltTex.colorSpace = SRGBColorSpace;
      feltTex.anisotropy = 4;
      const feltGeo = track(new ShapeGeometry(toShape(feltOutline), 1));
      // UVs from the felt's bounding box (shape y = -z, and the texture's top row is the back).
      const pos = feltGeo.getAttribute('position');
      const uv = feltGeo.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = -pos.getY(i);
        uv.setXY(i, (x - fb.minX) / fw, 1 - (z - fb.minZ) / fd);
      }
      uv.needsUpdate = true;
      feltGeo.rotateX(-Math.PI / 2);
      // Unlit, so the printed colours look exactly like the chosen felt.
      const felt = new Mesh(feltGeo, track(new MeshBasicMaterial({ map: feltTex })));
      felt.position.y = 1;
      group.add(felt);

      // --- padded rail (outer outline with the felt cut out), rounded by the bevel
      const railOuter = outline(shape, d, bevel);
      const railInner = outline(shape, d, railW, backInset);
      const railGeo = track(
        new ExtrudeGeometry(toShape(railOuter, [railInner]), {
          depth: railH,
          bevelEnabled: true,
          bevelThickness: railH * 0.55,
          bevelSize: bevel,
          bevelSegments: 6,
          curveSegments: 4,
        }),
      );
      railGeo.rotateX(-Math.PI / 2);
      const rail = new Mesh(railGeo, kidney ? leather : wood);
      rail.position.y = railH * 0.55;
      group.add(rail);
      const railTop = railH * 2.1;

      // --- apron under the rail
      const apronGeo = track(
        new ExtrudeGeometry(toShape(outline(shape, d, bevel * 1.6)), {
          depth: apron,
          bevelEnabled: true,
          bevelThickness: 2,
          bevelSize: 2,
          bevelSegments: 2,
          curveSegments: 4,
        }),
      );
      apronGeo.rotateX(-Math.PI / 2);
      const apronMesh = new Mesh(apronGeo, apronWood);
      apronMesh.position.y = -apron - 2; // top of the apron (with its bevel) at y = 0, under the felt
      group.add(apronMesh);

      // --- chrome cup holders sunk into the rail, between the seats
      // (The blackjack bumper has no cup holders.)
      const cupAngles = kidney ? [] : between(seatAngles);
      const cupR = railW * 0.3;
      const ringGeo = track(new TorusGeometry(cupR, cupR * 0.2, 10, 28));
      ringGeo.rotateX(-Math.PI / 2);
      const holeGeo = track(new CircleGeometry(cupR, 24));
      holeGeo.rotateX(-Math.PI / 2);
      for (const angle of cupAngles) {
        const p = pointAt(shape, d, (railW + bevel) / 2, angle, (backInset + bevel) / 2);
        const ring = new Mesh(ringGeo, chrome);
        ring.position.set(p.x, railTop + 0.4, p.y);
        const hole = new Mesh(holeGeo, cupInside);
        hole.position.set(p.x, railTop + 0.15, p.y);
        group.add(ring, hole);
      }

      const centreZ = shape === 'round' ? 0 : d.zBack + d.b * 0.45;

      // --- soft contact shadow under the rail lip (drawn flat, no shadow maps needed)
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 128;
      shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d');
      if (sctx) {
        const g = sctx.createRadialGradient(64, 64, 10, 64, 64, 64);
        g.addColorStop(0, 'rgba(0,0,0,0.55)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, 128, 128);
      }
      const shadowTex = track(new CanvasTexture(shadowCanvas));
      const shadowGeo = track(new CircleGeometry(1, 48));
      shadowGeo.rotateX(-Math.PI / 2);
      const shadow = new Mesh(
        shadowGeo,
        track(new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 })),
      );
      shadow.scale.set(d.a * 1.05, 1, (shape === 'round' ? d.b : d.b / 2) * 1.05);
      shadow.position.set(0, -apron - 3, centreZ);
      shadow.renderOrder = -1;
      group.add(shadow);

      scene.add(group);

      // --- camera: tilted, orthographic, top of the rail framed on the box
      const marginX = bevel + 6;
      const marginTop = railH * 1.2 + 6;
      const marginBottom = 10;
      const halfH = height / 2;
      camera.left = -(width / 2 + marginX);
      camera.right = width / 2 + marginX;
      camera.top = halfH + marginTop;
      camera.bottom = -(halfH + marginBottom);
      // Aim between the rail top and the apron bottom so both edges sit on the box.
      const target = { x: 0, y: (railTop - apron) / 2, z: shape === 'round' ? 0 : d.zBack + depth / 2 };
      camera.position.set(target.x, target.y + 3000 * s, target.z + 3000 * c);
      camera.lookAt(target.x, target.y, target.z);
      camera.updateProjectionMatrix();

      const cw = width + marginX * 2;
      const ch = height + marginTop + marginBottom;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(cw, ch, false);
      renderer.render(scene, camera);

      return { left: -marginX, top: -marginTop, width: cw, height: ch };
    },
    dispose() {
      clearTable();
      envTarget.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

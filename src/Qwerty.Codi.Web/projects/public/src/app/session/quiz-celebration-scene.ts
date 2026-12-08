import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

interface BurstItem {
  mesh: import('three').Mesh;
  targetX: number;
  targetY: number;
  targetZ: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  phase: number;
  bobAmp: number;
}

const BURST_COLORS = [
  0xffcb3d, 0x7c5ce6, 0x22c55e, 0xff5d8f, 0x38bdf8, 0xfb923c, 0xfde047,
] as const;
const ANIMATION_DURATION_S = 4.8;
const STATIC_HERO_TIME_S = 1.15;

/**
 * Scena 3D celebrativa in Three.js per il quiz: la mascotte Codì esulta saltando sotto una
 * stella-trofeo dorata circondata da un anello orbitante e da una pioggia di stelle e gemme 3D.
 *
 * Puramente decorativa (`aria-hidden="true"`): rispetta `prefers-reduced-motion`, si sospende
 * fuori schermo e lascia visibile il fallback statico quando WebGL2 non è disponibile.
 */
@Component({
  selector: 'app-quiz-celebration-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scene-3d" aria-hidden="true">
      <div class="fallback" [class.hidden]="ready()">
        <div class="medal-fallback">
          <svg viewBox="0 0 64 64" width="44" height="44" focusable="false">
            <path
              d="M32 5l7.4 15 16.6 2.4-12 11.7 2.8 16.5L32 42.8 17.2 50.6 20 34.1 8 22.4 24.6 20z"
              fill="#fff7d1"
              stroke="#b87400"
              stroke-width="3"
              stroke-linejoin="round"
            />
            <path
              d="M32 14l4.1 8.3 9.2 1.3-6.6 6.5 1.6 9.1L32 34.9l-8.3 4.3 1.6-9.1-6.6-6.5 9.2-1.3z"
              fill="#ffcb3d"
            />
          </svg>
        </div>
      </div>
      <canvas #canvas [class.visible]="ready()"></canvas>
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      pointer-events: none;
    }
    .scene-3d {
      position: relative;
      width: 100%;
      max-width: 34rem;
      height: 230px;
      margin-inline: auto;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      opacity: 0;
      transition: opacity 220ms ease;
    }
    canvas.visible {
      opacity: 1;
    }
    .fallback {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
    }
    .medal-fallback {
      display: grid;
      place-items: center;
      width: 5.2rem;
      height: 5.2rem;
      border-radius: 50%;
      background: radial-gradient(circle at 32% 28%, #fff6c2, #ffca3a 58%, #e89900 100%);
      border: 4px solid #ffffff;
      box-shadow:
        0 8px 20px #d4880045,
        0 0 0 4px #ffe08a80;
    }
    .hidden {
      display: none;
    }
  `,
})
export class QuizCelebrationScene {
  readonly trigger = input(1);
  protected readonly ready = signal(false);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);
  private replay: (() => void) | null = null;

  constructor() {
    afterNextRender(() => void this.mount());

    effect(() => {
      const count = this.trigger();
      if (count > 0) {
        this.replay?.();
      }
    });
  }

  private async mount(): Promise<void> {
    if (
      typeof window.matchMedia !== 'function' ||
      typeof ResizeObserver === 'undefined' ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let cleanup = () => {
      /* Nessuna risorsa prima del renderer. */
    };
    this.destroyRef.onDestroy(() => {
      this.replay = null;
      cleanup();
    });

    try {
      const THREE = await import('three');
      if (this.destroyRef.destroyed) {
        return;
      }

      const canvas = this.canvas().nativeElement;
      if (!canvas.getContext('webgl2')) {
        return;
      }

      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      const geometries: import('three').BufferGeometry[] = [];
      const materials: import('three').Material[] = [];
      let resize: ResizeObserver | undefined = undefined;
      let observer: IntersectionObserver | undefined = undefined;
      let updateAnimation = () => {
        /* Scena non ancora inizializzata. */
      };

      cleanup = () => {
        renderer.setAnimationLoop(null);
        resize?.disconnect();
        observer?.disconnect();
        document.removeEventListener('visibilitychange', updateAnimation);
        motion.removeEventListener('change', updateAnimation);
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        renderer.dispose();
        renderer.forceContextLoss();
      };

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
      camera.position.set(0, 0.55, 6.4);
      camera.lookAt(0, 0.35, 0);

      // Illuminazione a tre punti più luce dorata dal trofeo.
      scene.add(new THREE.HemisphereLight(0xffffff, 0xc9b8f5, 2.5));
      const keyLight = new THREE.DirectionalLight(0xfffdf2, 2.8);
      keyLight.position.set(-3, 6, 6);
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0xa78bfa, 1.5);
      rimLight.position.set(4, 2, -4);
      scene.add(rimLight);
      const goldLight = new THREE.PointLight(0xffcb3d, 3.2, 12);
      goldLight.position.set(0, 1.6, 2.2);
      scene.add(goldLight);

      const addMesh = (
        geometry: import('three').BufferGeometry,
        material: import('three').Material,
        parent: import('three').Object3D,
      ) => {
        geometries.push(geometry);
        materials.push(material);
        const item = new THREE.Mesh(geometry, material);
        parent.add(item);
        return item;
      };

      const makeStandard = (
        color: number,
        options: {
          roughness?: number;
          metalness?: number;
          emissive?: number;
          emissiveIntensity?: number;
        } = {},
      ) =>
        new THREE.MeshStandardMaterial({
          color,
          roughness: options.roughness ?? 0.38,
          metalness: options.metalness ?? 0.08,
          emissive: options.emissive ?? 0x000000,
          emissiveIntensity: options.emissiveIntensity ?? 0,
        });

      const makeStarShape = (outer: number, inner: number) => {
        const shape = new THREE.Shape();
        for (let point = 0; point < 10; point += 1) {
          const angle = Math.PI / 2 + (point * Math.PI) / 5;
          const radius = point % 2 === 0 ? outer : inner;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          if (point === 0) shape.moveTo(x, y);
          else shape.lineTo(x, y);
        }
        shape.closePath();
        return shape;
      };

      // 1. Mascotte Codì 3D che esulta con le braccia alzate.
      const mascot = new THREE.Group();
      mascot.position.set(0, -0.45, 0);
      scene.add(mascot);

      addMesh(
        new THREE.BoxGeometry(1.45, 1.24, 0.96),
        makeStandard(0x7c5ce6, { roughness: 0.32 }),
        mascot,
      );
      addMesh(
        new THREE.BoxGeometry(1.18, 0.78, 0.12),
        makeStandard(0xf7f9ff, { roughness: 0.25 }),
        mascot,
      ).position.set(0, 0.08, 0.49);

      // Occhi felici a mezzaluna (^ ^) e sorriso raggiante.
      for (const side of [-1, 1]) {
        const eye = addMesh(
          new THREE.TorusGeometry(0.11, 0.032, 10, 16, Math.PI),
          makeStandard(0x1f2d47, { roughness: 0.3 }),
          mascot,
        );
        eye.position.set(side * 0.28, 0.2, 0.56);

        const cheek = addMesh(
          new THREE.SphereGeometry(0.08, 12, 10),
          makeStandard(0xff7aa2, { roughness: 0.45 }),
          mascot,
        );
        cheek.position.set(side * 0.41, 0.05, 0.54);

        const foot = addMesh(
          new THREE.BoxGeometry(0.36, 0.24, 0.52),
          makeStandard(0x34c79b, { roughness: 0.38 }),
          mascot,
        );
        foot.position.set(side * 0.42, -0.76, 0.12);
      }

      const smile = addMesh(
        new THREE.TorusGeometry(0.19, 0.038, 10, 20, Math.PI),
        makeStandard(0x1f2d47, { roughness: 0.3 }),
        mascot,
      );
      smile.position.set(0, -0.02, 0.56);
      smile.rotation.z = Math.PI;

      addMesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.34, 12),
        makeStandard(0x5a3cc4),
        mascot,
      ).position.set(0, 0.78, 0);

      addMesh(
        new THREE.SphereGeometry(0.15, 16, 12),
        makeStandard(0xffcb3d, {
          metalness: 0.45,
          roughness: 0.2,
          emissive: 0xd98a00,
          emissiveIntensity: 0.4,
        }),
        mascot,
      ).position.set(0, 1.0, 0);

      const leftArm = addMesh(
        new THREE.SphereGeometry(0.22, 16, 12),
        makeStandard(0x34c79b, { roughness: 0.35 }),
        mascot,
      );
      leftArm.position.set(-0.98, 0.52, 0.12);

      const rightArm = addMesh(
        new THREE.SphereGeometry(0.22, 16, 12),
        makeStandard(0x34c79b, { roughness: 0.35 }),
        mascot,
      );
      rightArm.position.set(0.98, 0.52, 0.12);

      // 2. Stella-trofeo dorata 3D e anello orbitante sopra la mascotte.
      const trophy = new THREE.Group();
      trophy.position.set(0, 1.48, 0.15);
      scene.add(trophy);

      const heroStarGeom = new THREE.ExtrudeGeometry(makeStarShape(0.62, 0.28), {
        depth: 0.16,
        bevelEnabled: true,
        bevelThickness: 0.055,
        bevelSize: 0.045,
        bevelSegments: 3,
      });
      heroStarGeom.center();
      const heroStar = addMesh(
        heroStarGeom,
        makeStandard(0xffcb3d, {
          metalness: 0.68,
          roughness: 0.18,
          emissive: 0x8a5200,
          emissiveIntensity: 0.28,
        }),
        trophy,
      );

      const halo = addMesh(
        new THREE.TorusGeometry(0.84, 0.042, 12, 48),
        makeStandard(0xffe066, {
          metalness: 0.6,
          roughness: 0.22,
          emissive: 0x996500,
          emissiveIntensity: 0.2,
        }),
        trophy,
      );
      halo.rotation.x = Math.PI / 2.6;

      // 3. Esplosione 3D di stelle, cristalli e coriandoli intorno alla scena.
      const burstGroup = new THREE.Group();
      scene.add(burstGroup);
      const miniStarShape = makeStarShape(0.22, 0.1);
      const burstItems: BurstItem[] = [];

      for (let i = 0; i < 28; i += 1) {
        const color = BURST_COLORS[i % BURST_COLORS.length]!;
        let geom: import('three').BufferGeometry;
        if (i % 3 === 0) {
          geom = new THREE.ExtrudeGeometry(miniStarShape, {
            depth: 0.06,
            bevelEnabled: false,
          });
          geom.center();
        } else if (i % 3 === 1) {
          geom = new THREE.OctahedronGeometry(0.15, 0);
        } else {
          geom = new THREE.BoxGeometry(0.26, 0.14, 0.028);
        }

        const itemMesh = addMesh(
          geom,
          makeStandard(color, {
            metalness: i % 3 === 1 ? 0.5 : 0.25,
            roughness: 0.25,
            emissive: color,
            emissiveIntensity: 0.12,
          }),
          burstGroup,
        );

        const goldenAngle = i * 2.39996;
        const ringRadius = 1.85 + (i % 4) * 0.55;
        const targetX = Math.cos(goldenAngle) * ringRadius * 1.35;
        const targetY = Math.sin(goldenAngle) * 1.35 + 0.45;
        const targetZ = Math.sin(i * 1.7) * 1.15 - 0.25;

        burstItems.push({
          mesh: itemMesh,
          targetX,
          targetY,
          targetZ,
          rotSpeedX: 1.4 + (i % 5) * 0.45,
          rotSpeedY: 1.8 + (i % 4) * 0.5,
          rotSpeedZ: 1.1 + (i % 3) * 0.4,
          phase: i * 0.65,
          bobAmp: 0.09 + (i % 3) * 0.04,
        });
      }

      const applyFrame = (elapsed: number) => {
        // Espansione morbida delle particelle 3D nei primi 0.85 s.
        const burstProgress = Math.min(1, elapsed / 0.85);
        const burstEase = 1 - Math.pow(1 - burstProgress, 3);

        // Salto e piroetta iniziale di Codì, poi rimbalzo gioioso.
        const spinProgress = Math.min(1, elapsed / 0.95);
        const spinEase = 1 - Math.pow(1 - spinProgress, 3);
        const jumpArc = Math.sin(spinProgress * Math.PI) * 0.55;
        mascot.position.y = -0.45 + jumpArc + Math.abs(Math.sin(elapsed * 4.2)) * 0.14;
        mascot.rotation.y = spinEase * Math.PI * 2 + Math.sin(elapsed * 2.2) * 0.18;
        mascot.rotation.z = Math.sin(elapsed * 4.2) * 0.07;

        // Braccia che esultano.
        leftArm.position.y = 0.52 + Math.sin(elapsed * 9) * 0.14;
        rightArm.position.y = 0.52 + Math.cos(elapsed * 9) * 0.14;

        // Trofeo stellare con pop elastico, rotazione e anello orbitante.
        const trophyPop = Math.min(1, elapsed / 0.55);
        const trophyScale = trophyPop < 1 ? 0.25 + 0.9 * Math.sin(trophyPop * (Math.PI / 1.65)) : 1;
        trophy.scale.setScalar(trophyScale);
        trophy.position.y = 1.48 + Math.sin(elapsed * 3.1) * 0.08;
        heroStar.rotation.y = elapsed * 1.9;
        halo.rotation.z = elapsed * 1.4;
        halo.rotation.y = Math.sin(elapsed * 1.2) * 0.35;

        // Luce dorata che pulsa dolcemente.
        goldLight.intensity = 2.9 + Math.sin(elapsed * 5) * 0.55;

        // Stelle, cristalli e coriandoli 3D in orbita.
        for (const item of burstItems) {
          item.mesh.position.set(
            item.targetX * burstEase,
            0.35 +
              (item.targetY - 0.35) * burstEase +
              Math.sin(elapsed * 2.6 + item.phase) * item.bobAmp,
            item.targetZ * burstEase,
          );
          item.mesh.rotation.x = elapsed * item.rotSpeedX;
          item.mesh.rotation.y = elapsed * item.rotSpeedY;
          item.mesh.rotation.z = elapsed * item.rotSpeedZ;
          const pulse = 0.7 + 0.35 * burstEase;
          item.mesh.scale.setScalar(pulse);
        }
      };

      let start: number | null = null;
      let finished = false;
      let visible = true;

      const renderFrame = (time: number) => {
        start ??= time;
        const elapsed = (time - start) / 1000;
        applyFrame(elapsed);
        renderer.render(scene, camera);
        if (elapsed >= ANIMATION_DURATION_S) {
          finished = true;
          renderer.setAnimationLoop(null);
        }
      };

      updateAnimation = () => {
        renderer.setAnimationLoop(null);
        if (motion.matches) {
          applyFrame(STATIC_HERO_TIME_S);
          renderer.render(scene, camera);
          return;
        }
        if (!document.hidden && visible && !finished) {
          renderer.setAnimationLoop(renderFrame);
        } else {
          applyFrame(finished ? ANIMATION_DURATION_S : STATIC_HERO_TIME_S);
          renderer.render(scene, camera);
        }
      };

      this.replay = () => {
        start = null;
        finished = false;
        updateAnimation();
      };

      resize = new ResizeObserver(() => {
        const { width, height } = canvas.getBoundingClientRect();
        if (width <= 0 || height <= 0) {
          return;
        }
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      });

      observer = new IntersectionObserver(([entry]) => {
        visible = entry?.isIntersecting ?? false;
        updateAnimation();
      });

      resize.observe(canvas);
      observer.observe(canvas);
      document.addEventListener('visibilitychange', updateAnimation);
      motion.addEventListener('change', updateAnimation);

      applyFrame(motion.matches ? STATIC_HERO_TIME_S : 0.05);
      const { width, height } = canvas.getBoundingClientRect();
      if (width > 0 && height > 0) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      renderer.render(scene, camera);
      this.ready.set(true);
      updateAnimation();
    } catch {
      cleanup();
      this.ready.set(false);
    }
  }
}

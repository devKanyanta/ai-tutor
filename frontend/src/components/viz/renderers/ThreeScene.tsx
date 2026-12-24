import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { RendererProps, ThreeConfig, VizAtom, VizBody, VizShape } from '../types';
import { elementColor, elementRadius, fill } from '../palette';

/**
 * 3D educational scenes via Three.js, built from declarative templates:
 *   molecule      — atoms (CPK-style colors) and bonds
 *   solar_system  — bodies orbiting a central star
 *   shapes        — labelled 3D geometry
 * The library loads lazily; drag to rotate, scroll/pinch to zoom. Every geometry, material and
 * the renderer itself are disposed on unmount so lessons never leak GPU resources.
 */

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const ThreeScene: React.FC<RendererProps> = ({ spec, expanded }) => {
  const config = spec.config as ThreeConfig;
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    setLoading(true);
    setFailed(false);

    import('three')
      .then((THREE) => {
        if (cancelled || !host.current) return;
        const width = container.clientWidth || 560;
        const height = Math.round(width * 0.6);

        const scene = new THREE.Scene();
        scene.background = new THREE.Color('#fffdf8');
        const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 500);
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        renderer.setSize(width, height);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = 'auto';
        renderer.domElement.style.borderRadius = '8px';
        renderer.domElement.style.touchAction = 'none';
        container.appendChild(renderer.domElement);

        scene.add(new THREE.AmbientLight(0xffffff, 0.85));
        const sun = new THREE.DirectionalLight(0xffffff, 1.4);
        sun.position.set(6, 10, 8);
        scene.add(sun);

        const group = new THREE.Group();
        scene.add(group);
        const geometries: { dispose: () => void }[] = [];
        const materials: { dispose: () => void }[] = [];
        const mesh = (geometry: any, color: string) => {
          const material = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.08 });
          geometries.push(geometry);
          materials.push(material);
          return new THREE.Mesh(geometry, material);
        };

        let radius = 10; // camera distance, set per template
        const orbiters: { pivot: InstanceType<typeof THREE.Group>; speed: number }[] = [];

        if (config.template === 'molecule') {
          const atoms: VizAtom[] = (config.atoms ?? []).slice(0, 60);
          const center = atoms.reduce((c, a) => [c[0] + num(a.x, 0), c[1] + num(a.y, 0), c[2] + num(a.z, 0)], [0, 0, 0]).map((v) => v / Math.max(1, atoms.length));
          let maxDist = 1;
          for (const atom of atoms) {
            const r = elementRadius(atom.element);
            const m = mesh(new THREE.SphereGeometry(r, 24, 18), elementColor(atom.element));
            m.position.set(num(atom.x, 0) - center[0], num(atom.y, 0) - center[1], num(atom.z, 0) - center[2]);
            maxDist = Math.max(maxDist, m.position.length() + r);
            group.add(m);
          }
          for (const [i, j] of config.bonds ?? []) {
            const a = atoms[i], b = atoms[j];
            if (!a || !b) continue;
            const start = new THREE.Vector3(num(a.x, 0) - center[0], num(a.y, 0) - center[1], num(a.z, 0) - center[2]);
            const end = new THREE.Vector3(num(b.x, 0) - center[0], num(b.y, 0) - center[1], num(b.z, 0) - center[2]);
            const dir = end.clone().sub(start);
            const length = dir.length();
            if (length < 1e-4) continue;
            const bond = mesh(new THREE.CylinderGeometry(0.09, 0.09, length, 10), '#8c919d');
            bond.position.copy(start.clone().add(end).multiplyScalar(0.5));
            bond.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
            group.add(bond);
          }
          radius = Math.max(5, maxDist * 3);
        } else if (config.template === 'solar_system') {
          const bodies: VizBody[] = (config.bodies ?? []).slice(0, 12);
          const star = bodies.find((b) => num(b.distance, 0) === 0) ?? { name: 'Star', radius: 2.4, color: 'amber' as const };
          const starMesh = mesh(new THREE.SphereGeometry(Math.max(0.4, num(star.radius, 2.4)), 28, 20), fill(star.color ?? 'amber'));
          group.add(starMesh);
          let maxOrbit = 4;
          for (const body of bodies) {
            const distance = num(body.distance, 0);
            if (distance <= 0) continue;
            maxOrbit = Math.max(maxOrbit, distance);
            const pivot = new THREE.Group();
            pivot.rotation.y = Math.random() * Math.PI * 2;
            group.add(pivot);
            const planet = mesh(new THREE.SphereGeometry(Math.max(0.2, num(body.radius, 0.8)), 22, 16), fill(body.color ?? 'blue'));
            planet.position.set(distance, 0, 0);
            pivot.add(planet);
            const ringGeometry = new THREE.RingGeometry(distance - 0.03, distance + 0.03, 72);
            const ringMaterial = new THREE.MeshBasicMaterial({ color: '#ddd7ca', side: THREE.DoubleSide });
            geometries.push(ringGeometry); materials.push(ringMaterial);
            const ring = new THREE.Mesh(ringGeometry, ringMaterial);
            ring.rotation.x = Math.PI / 2;
            group.add(ring);
            orbiters.push({ pivot, speed: num(body.speed, 1) * 0.4 });
          }
          radius = maxOrbit * 2.6;
          camera.position.y = radius * 0.45;
        } else {
          const shapes: VizShape[] = (config.shapes ?? []).slice(0, 12);
          let maxDist = 2;
          for (const shape of shapes) {
            const size = Math.max(0.1, num(shape.size, 1));
            let geometry;
            switch (shape.type) {
              case 'sphere': geometry = new THREE.SphereGeometry(size / 2, 26, 18); break;
              case 'cone': geometry = new THREE.ConeGeometry(size / 2, size, 26); break;
              case 'cylinder': geometry = new THREE.CylinderGeometry(size / 2, size / 2, size, 26); break;
              case 'pyramid': geometry = new THREE.ConeGeometry(size / 1.6, size, 4); break;
              case 'torus': geometry = new THREE.TorusGeometry(size / 2, size / 6, 14, 40); break;
              default: geometry = new THREE.BoxGeometry(size, size, size);
            }
            const m = mesh(geometry, fill(shape.color ?? 'teal'));
            const [x, y, z] = shape.position ?? [0, 0, 0];
            m.position.set(num(x, 0), num(y, 0), num(z, 0));
            maxDist = Math.max(maxDist, m.position.length() + size);
            group.add(m);
          }
          radius = Math.max(5, maxDist * 2.2);
        }

        // Minimal orbit control: drag to rotate, wheel/pinch to zoom. No AI input involved.
        let theta = Math.PI / 5, phi = Math.PI / 2.4, distance = radius;
        const applyCamera = () => {
          camera.position.set(
            distance * Math.sin(phi) * Math.sin(theta),
            distance * Math.cos(phi),
            distance * Math.sin(phi) * Math.cos(theta),
          );
          camera.lookAt(0, 0, 0);
        };
        applyCamera();

        let dragging = false, lastX = 0, lastY = 0;
        const el = renderer.domElement;
        const onDown = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); };
        const onMove = (e: PointerEvent) => {
          if (!dragging) return;
          theta -= (e.clientX - lastX) * 0.008;
          phi = Math.min(Math.PI - 0.15, Math.max(0.15, phi - (e.clientY - lastY) * 0.008));
          lastX = e.clientX; lastY = e.clientY;
          applyCamera();
        };
        const onUp = () => { dragging = false; };
        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          distance = Math.min(radius * 4, Math.max(radius * 0.3, distance * (1 + Math.sign(e.deltaY) * 0.08)));
          applyCamera();
        };
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onUp);
        el.addEventListener('wheel', onWheel, { passive: false });

        let raf = 0;
        let last = performance.now();
        const animate = (now: number) => {
          const h = Math.min(0.05, (now - last) / 1000);
          last = now;
          if (config.spin !== false && !dragging) group.rotation.y += h * 0.25;
          for (const { pivot, speed } of orbiters) pivot.rotation.y += h * speed;
          renderer.render(scene, camera);
          raf = requestAnimationFrame(animate);
        };
        raf = requestAnimationFrame(animate);
        setLoading(false);

        cleanup = () => {
          cancelAnimationFrame(raf);
          el.removeEventListener('pointerdown', onDown);
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onUp);
          el.removeEventListener('pointercancel', onUp);
          el.removeEventListener('wheel', onWheel);
          geometries.forEach((g) => g.dispose());
          materials.forEach((m) => m.dispose());
          renderer.dispose();
          el.remove();
        };
      })
      .catch((err) => {
        console.error('Three.js failed to load:', err);
        if (!cancelled) { setFailed(true); setLoading(false); }
      });

    return () => { cancelled = true; cleanup?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  if (failed) {
    return <p role="note" className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">The 3D view couldn’t be loaded on this device.</p>;
  }

  const legend = config.template === 'molecule'
    ? Array.from(new Set((config.atoms ?? []).map((a) => a.element)))
    : config.template === 'solar_system'
      ? (config.bodies ?? []).map((b) => b.name).filter((n): n is string => !!n)
      : (config.shapes ?? []).map((s) => s.label).filter((l): l is string => !!l);

  return (
    <div className="mx-auto w-full" style={{ maxWidth: expanded ? undefined : 640 }}>
      {loading && (
        <div className="flex h-40 items-center justify-center gap-2 text-sm text-ink-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Building the 3D view…
        </div>
      )}
      <div ref={host} aria-label={spec.title || '3D visualization'} />
      {legend.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {legend.slice(0, 14).map((item) => (
            <span key={item} className="rounded-full border border-ink-200 bg-ink-50 px-2 py-0.5 text-xs text-ink-700">
              {config.template === 'molecule' ? <><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: elementColor(item) }} />{item}</> : item}
            </span>
          ))}
        </div>
      )}
      <p className="mt-1.5 text-xs text-ink-400">Drag to rotate · scroll to zoom</p>
    </div>
  );
};

export default ThreeScene;

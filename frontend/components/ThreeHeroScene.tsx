import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export function ThreeHeroScene({ activePulse = false }: { activePulse?: boolean }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pulseRef = useRef(activePulse);
  pulseRef.current = activePulse;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 220;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 5.4);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(renderer.domElement);

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambient);

    const saffronLight = new THREE.PointLight(0xff6b1a, 4.5, 18);
    saffronLight.position.set(2.5, 2.2, 3);
    scene.add(saffronLight);

    const cyanLight = new THREE.PointLight(0x22d3ee, 3.5, 18);
    cyanLight.position.set(-2.5, -1.6, 2.5);
    scene.add(cyanLight);

    const group = new THREE.Group();
    scene.add(group);

    // Core glowing culinary orb (wireframe + solid metallic core)
    const coreGeo = new THREE.IcosahedronGeometry(0.92, 1);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff6b1a,
      emissive: 0x8a2c05,
      roughness: 0.25,
      metalness: 0.7,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    group.add(coreMesh);

    const wireGeo = new THREE.IcosahedronGeometry(1.14, 1);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.38,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    group.add(wireMesh);

    // Orbital gyroscopic delivery rings
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.68, 0.032, 16, 80),
      new THREE.MeshStandardMaterial({ color: 0xff8f3f, emissive: 0xff6b1a, emissiveIntensity: 0.55, metalness: 0.8, roughness: 0.2 })
    );
    ring1.rotation.x = Math.PI / 3;
    group.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, 0.022, 16, 90),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.5, metalness: 0.8, roughness: 0.2 })
    );
    ring2.rotation.y = Math.PI / 4;
    ring2.rotation.x = -Math.PI / 5;
    group.add(ring2);

    // Orbiting delivery nodes
    const satelliteGroup = new THREE.Group();
    const satGeo = new THREE.OctahedronGeometry(0.14, 0);
    const satMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.8 });
    for (let i = 0; i < 3; i++) {
      const sat = new THREE.Mesh(satGeo, satMat);
      const angle = (i * Math.PI * 2) / 3;
      sat.position.set(Math.cos(angle) * 2.05, Math.sin(angle) * 0.45, Math.sin(angle) * 2.05);
      satelliteGroup.add(sat);
    }
    group.add(satelliteGroup);

    // Floating particle field
    const particleCount = 120;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 8;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xffb36b, size: 0.045, transparent: true, opacity: 0.65 });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Mouse parallax
    let targetX = 0;
    let targetY = 0;
    const onPointerMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      targetX = nx * 0.35;
      targetY = -ny * 0.25;
    };
    window.addEventListener('mousemove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 220;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const animate = () => {
      const speed = pulseRef.current ? 2.4 : 1;
      if (!prefersReduced) {
        coreMesh.rotation.y += 0.008 * speed;
        coreMesh.rotation.x += 0.004 * speed;
        wireMesh.rotation.y -= 0.006 * speed;
        ring1.rotation.z += 0.011 * speed;
        ring2.rotation.z -= 0.009 * speed;
        satelliteGroup.rotation.y += 0.016 * speed;
        particles.rotation.y += 0.0015;
        group.rotation.y += (targetX - group.rotation.y) * 0.05;
        group.rotation.x += (targetY - group.rotation.x) * 0.05;
      }
      renderer.render(scene, camera);
      if (!prefersReduced) {
        rafId = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('resize', onResize);
      coreGeo.dispose();
      coreMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="h-full w-full min-h-[180px]" aria-label="3D Culinary Hologram" />;
}

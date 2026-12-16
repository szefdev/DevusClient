import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CosmeticItem, DevusAccount } from '../shared/types';

export type CharacterPose = 'idle' | 'walk' | 'showcase' | 'jump';

interface Props {
  skinPreset: DevusAccount['skinPreset'];
  skinAccentHex?: string;
  equipped: {
    capes?: CosmeticItem | null;
    hats?: CosmeticItem | null;
    auras?: CosmeticItem | null;
    wings?: CosmeticItem | null;
    particles?: CosmeticItem | null;
  };
  pose?: CharacterPose;
  height?: number | string;
  showPedestal?: boolean;
  cameraPreset?: 'front' | 'back' | 'quarter';
}

const SKIN_COLORS: Record<DevusAccount['skinPreset'], { skin: string; hair: string; suit: string; trim: string }> = {
  obsidian: { skin: '#e8c4a8', hair: '#160d24', suit: '#14111d', trim: '#8b5cf6' },
  amethyst: { skin: '#f1cfb6', hair: '#3b0764', suit: '#1f1235', trim: '#d946ef' },
  emerald: { skin: '#dfc0a5', hair: '#0f172a', suit: '#0f1f1c', trim: '#34d399' },
  classic: { skin: '#d9a47e', hair: '#452b17', suit: '#1e3a5f', trim: '#38bdf8' },
  custom: { skin: '#eccbb2', hair: '#1e1b4b', suit: '#18181b', trim: '#a855f7' },
};

// Reusable math helpers outside render loop (zero GC)
const _mat4 = new THREE.Matrix4();
const _vec3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

function createPixelCanvasTexture(
  w: number,
  h: number,
  drawer: (ctx: CanvasRenderingContext2D) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  drawer(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export const MinecraftCharacter3D: React.FC<Props> = ({
  skinPreset,
  skinAccentHex,
  equipped,
  pose = 'idle',
  height = 460,
  showPedestal = true,
  cameraPreset = 'quarter',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  // Mutable refs so cosmetic & pose updates never tear down WebGLRenderer
  const equippedRef = useRef(equipped);
  equippedRef.current = equipped;
  const poseRef = useRef<CharacterPose>(pose);
  poseRef.current = pose;
  const skinRef = useRef({ skinPreset, skinAccentHex });
  skinRef.current = { skinPreset, skinAccentHex };
  const rebuildCosmeticsRef = useRef<(() => void) | null>(null);
  const rebuildSkinRef = useRef<(() => void) | null>(null);
  const cameraTargetRef = useRef<THREE.Vector3 | null>(null);

  // Sync camera preset smoothly
  useEffect(() => {
    if (!cameraTargetRef.current) return;
    if (cameraPreset === 'back') cameraTargetRef.current.set(0.9, 1.45, -3.1);
    else if (cameraPreset === 'front') cameraTargetRef.current.set(0, 1.45, 3.2);
    else cameraTargetRef.current.set(2.1, 1.65, 2.7);
  }, [cameraPreset]);

  useEffect(() => {
    rebuildCosmeticsRef.current?.();
  }, [
    equipped.capes?.id,
    equipped.capes?.primaryColor,
    equipped.capes?.secondaryColor,
    equipped.capes?.accentColor,
    equipped.capes?.textureDataUrl,
    equipped.capes?.animated,
    equipped.hats?.id,
    equipped.hats?.subType,
    equipped.hats?.primaryColor,
    equipped.hats?.secondaryColor,
    equipped.hats?.accentColor,
    equipped.wings?.id,
    equipped.wings?.primaryColor,
    equipped.wings?.secondaryColor,
    equipped.wings?.accentColor,
    equipped.auras?.id,
    equipped.auras?.primaryColor,
    equipped.auras?.secondaryColor,
    equipped.particles?.id,
    equipped.particles?.primaryColor,
    equipped.particles?.secondaryColor,
  ]);

  useEffect(() => {
    rebuildSkinRef.current?.();
  }, [skinPreset, skinAccentHex]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 520;
    const h = container.clientHeight || 460;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090810);
    scene.fog = new THREE.FogExp2(0x090810, 0.075);

    const camera = new THREE.PerspectiveCamera(42, width / h, 0.1, 50);
    const desiredCamPos = new THREE.Vector3(2.1, 1.65, 2.7);
    cameraTargetRef.current = desiredCamPos;
    camera.position.copy(desiredCamPos);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglLost(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, h);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => setWebglLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Studio reflection environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // 3-Point Studio Lighting Rig (warm key + cool hemisphere fill + violet rim)
    const hemi = new THREE.HemisphereLight(0xc4b5fd, 0x11101b, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5eb, 1.75);
    keyLight.position.set(3.2, 5.5, 4.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.camera.left = -2.5;
    keyLight.shadow.camera.right = 2.5;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -1;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa855f7, 1.8);
    rimLight.position.set(-2.5, 3.0, -3.5);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.08, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.6;
    controls.maxDistance = 6.2;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.update();

    let userInteracting = false;
    controls.addEventListener('start', () => {
      userInteracting = true;
    });

    // Grounded Obsidian Pedestal + Contact Shadow
    const stageGroup = new THREE.Group();
    if (showPedestal) {
      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x12101c,
        roughness: 0.45,
        metalness: 0.65,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.22, 0.14, 32), baseMat);
      base.position.y = -0.07;
      base.receiveShadow = true;
      stageGroup.add(base);

      const trimRingMat = new THREE.MeshStandardMaterial({
        color: 0x9333ea,
        emissive: 0x7e22ce,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.85,
      });
      const trimRing = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.018, 12, 48), trimRingMat);
      trimRing.rotation.x = Math.PI / 2;
      trimRing.position.y = 0.002;
      stageGroup.add(trimRing);

      // Soft contact shadow disc
      const shadowTex = createPixelCanvasTexture(64, 64, (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
        g.addColorStop(0, 'rgba(0,0,0,0.68)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
      });
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 1.5),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0.004;
      stageGroup.add(shadowPlane);
    }
    scene.add(stageGroup);

    // Articulated Minecraft Character Hierarchy (1 unit = 16 Minecraft pixels; total height ~2.0 units)
    const characterRoot = new THREE.Group();
    scene.add(characterRoot);

    const legGeo = new THREE.BoxGeometry(0.25, 0.75, 0.25);
    const armGeo = new THREE.BoxGeometry(0.25, 0.75, 0.25);
    const torsoGeo = new THREE.BoxGeometry(0.5, 0.75, 0.25);
    const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);

    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.125, 0.75, 0);
    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.125, 0.75, 0);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0.75, 0);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.75, 0);
    torsoGroup.add(headPivot);

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.375, 0.68, 0);
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.375, 0.68, 0);
    torsoGroup.add(leftArmPivot);
    torsoGroup.add(rightArmPivot);

    characterRoot.add(leftLegPivot, rightLegPivot, torsoGroup);

    // Dynamic mesh containers
    const bodyMats: THREE.Material[] = [];
    const bodyTextures: THREE.Texture[] = [];

    let headMesh: THREE.Mesh;
    let torsoMesh: THREE.Mesh;
    let leftArmMesh: THREE.Mesh;
    let rightArmMesh: THREE.Mesh;
    let leftLegMesh: THREE.Mesh;
    let rightLegMesh: THREE.Mesh;

    const buildBody = () => {
      bodyMats.forEach((m) => m.dispose());
      bodyTextures.forEach((t) => t.dispose());
      bodyMats.length = 0;
      bodyTextures.length = 0;

      const pal = SKIN_COLORS[skinRef.current.skinPreset] || SKIN_COLORS.obsidian;
      const trim = skinRef.current.skinAccentHex || pal.trim;

      const faceTex = createPixelCanvasTexture(8, 8, (ctx) => {
        ctx.fillStyle = pal.skin;
        ctx.fillRect(0, 0, 8, 8);
        ctx.fillStyle = pal.hair;
        ctx.fillRect(0, 0, 8, 2);
        ctx.fillRect(0, 2, 1, 2);
        ctx.fillRect(7, 2, 1, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(1, 4, 1, 1);
        ctx.fillRect(6, 4, 1, 1);
        ctx.fillStyle = trim;
        ctx.fillRect(2, 4, 1, 1);
        ctx.fillRect(5, 4, 1, 1);
        ctx.fillStyle = '#8b5a3c';
        ctx.fillRect(3, 6, 2, 1);
      });
      bodyTextures.push(faceTex);

      const torsoTex = createPixelCanvasTexture(8, 12, (ctx) => {
        ctx.fillStyle = pal.suit;
        ctx.fillRect(0, 0, 8, 12);
        ctx.fillStyle = trim;
        ctx.fillRect(3, 2, 2, 7);
        ctx.fillStyle = '#ffffff44';
        ctx.fillRect(3, 3, 2, 2);
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 10, 8, 2);
      });
      bodyTextures.push(torsoTex);

      const headSideMat = new THREE.MeshStandardMaterial({ color: pal.hair, roughness: 0.72, metalness: 0.08 });
      const headFrontMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.75, metalness: 0.05 });
      const suitMat = new THREE.MeshStandardMaterial({ color: pal.suit, roughness: 0.65, metalness: 0.15 });
      const torsoFrontMat = new THREE.MeshStandardMaterial({ map: torsoTex, roughness: 0.55, metalness: 0.2 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: '#111118', roughness: 0.8, metalness: 0.1 });
      const gloveMat = new THREE.MeshStandardMaterial({ color: pal.skin, roughness: 0.75, metalness: 0.05 });

      bodyMats.push(headSideMat, headFrontMat, suitMat, torsoFrontMat, pantsMat, gloveMat);

      headPivot.remove(...headPivot.children.filter((c) => c.userData.isBodyPart));
      torsoGroup.remove(...torsoGroup.children.filter((c) => c.userData.isBodyPart));
      leftArmPivot.remove(...leftArmPivot.children.filter((c) => c.userData.isBodyPart));
      rightArmPivot.remove(...rightArmPivot.children.filter((c) => c.userData.isBodyPart));
      leftLegPivot.remove(...leftLegPivot.children.filter((c) => c.userData.isBodyPart));
      rightLegPivot.remove(...rightLegPivot.children.filter((c) => c.userData.isBodyPart));

      headMesh = new THREE.Mesh(headGeo, [headSideMat, headSideMat, headSideMat, headSideMat, headFrontMat, headSideMat]);
      headMesh.position.y = 0.25;
      headMesh.castShadow = true;
      headMesh.userData.isBodyPart = true;
      headPivot.add(headMesh);

      torsoMesh = new THREE.Mesh(torsoGeo, [suitMat, suitMat, suitMat, suitMat, torsoFrontMat, suitMat]);
      torsoMesh.position.y = 0.375;
      torsoMesh.castShadow = true;
      torsoMesh.userData.isBodyPart = true;
      torsoGroup.add(torsoMesh);

      leftArmMesh = new THREE.Mesh(armGeo, [suitMat, suitMat, suitMat, gloveMat, suitMat, suitMat]);
      leftArmMesh.position.y = -0.31;
      leftArmMesh.castShadow = true;
      leftArmMesh.userData.isBodyPart = true;
      leftArmPivot.add(leftArmMesh);

      rightArmMesh = new THREE.Mesh(armGeo, [suitMat, suitMat, suitMat, gloveMat, suitMat, suitMat]);
      rightArmMesh.position.y = -0.31;
      rightArmMesh.castShadow = true;
      rightArmMesh.userData.isBodyPart = true;
      rightArmPivot.add(rightArmMesh);

      leftLegMesh = new THREE.Mesh(legGeo, pantsMat);
      leftLegMesh.position.y = -0.375;
      leftLegMesh.castShadow = true;
      leftLegMesh.userData.isBodyPart = true;
      leftLegPivot.add(leftLegMesh);

      rightLegMesh = new THREE.Mesh(legGeo, pantsMat);
      rightLegMesh.position.y = -0.375;
      rightLegMesh.castShadow = true;
      rightLegMesh.userData.isBodyPart = true;
      rightLegPivot.add(rightLegMesh);
    };

    buildBody();
    rebuildSkinRef.current = buildBody;

    // Cosmetics Containers
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 0.72, -0.14);
    torsoGroup.add(capePivot);

    const hatContainer = new THREE.Group();
    hatContainer.position.set(0, 0.5, 0);
    headPivot.add(hatContainer);

    const wingsContainer = new THREE.Group();
    wingsContainer.position.set(0, 0.54, -0.15);
    torsoGroup.add(wingsContainer);

    const auraContainer = new THREE.Group();
    characterRoot.add(auraContainer);

    const particleCount = 36;
    const particleGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.5,
    });
    const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, particleCount);
    particleMesh.frustumCulled = false;
    characterRoot.add(particleMesh);

    const capeSegments: THREE.Mesh[] = [];
    let leftWingGroup: THREE.Group | null = null;
    let rightWingGroup: THREE.Group | null = null;
    let auraRingMesh: THREE.Mesh | null = null;
    let auraOrbitGroup: THREE.Group | null = null;
    const cosmeticDisposables: Array<{ dispose: () => void }> = [];

    const clearGroup = (grp: THREE.Group) => {
      while (grp.children.length > 0) {
        grp.remove(grp.children[0]);
      }
    };

    const buildCosmetics = () => {
      cosmeticDisposables.forEach((d) => d.dispose());
      cosmeticDisposables.length = 0;
      clearGroup(capePivot);
      clearGroup(hatContainer);
      clearGroup(wingsContainer);
      clearGroup(auraContainer);
      capeSegments.length = 0;
      leftWingGroup = null;
      rightWingGroup = null;
      auraRingMesh = null;
      auraOrbitGroup = null;

      const eq = equippedRef.current;

      // 1. CAPE (6 articulated cloth strips for fluid wave physics)
      if (eq.capes) {
        const capeItem = eq.capes;
        const capeTex = createPixelCanvasTexture(10, 16, (ctx) => {
          const grad = ctx.createLinearGradient(0, 0, 0, 16);
          grad.addColorStop(0, capeItem.primaryColor);
          grad.addColorStop(0.6, capeItem.secondaryColor);
          grad.addColorStop(1, capeItem.accentColor);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 10, 16);
          // Stylized Devus D rune emblem
          ctx.fillStyle = '#ffffffcc';
          ctx.fillRect(3, 4, 4, 1);
          ctx.fillRect(3, 5, 1, 5);
          ctx.fillRect(6, 5, 1, 5);
          ctx.fillRect(3, 10, 4, 1);
        });
        if (capeItem.textureDataUrl) {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = 64;
            c.height = 96;
            const ctx2 = c.getContext('2d');
            if (ctx2) {
              ctx2.drawImage(img, 0, 0, 64, 96);
              capeTex.image = c;
              capeTex.needsUpdate = true;
            }
          };
          img.src = capeItem.textureDataUrl;
        }
        cosmeticDisposables.push(capeTex);

        const capeMat = new THREE.MeshStandardMaterial({
          map: capeTex,
          roughness: 0.45,
          metalness: 0.15,
          side: THREE.DoubleSide,
        });
        cosmeticDisposables.push(capeMat);

        const segH = 0.16;
        const segGeo = new THREE.BoxGeometry(0.56, segH, 0.028);
        cosmeticDisposables.push(segGeo);

        let parentGroup: THREE.Object3D = capePivot;
        for (let i = 0; i < 6; i++) {
          const segPivot = new THREE.Group();
          segPivot.position.set(0, i === 0 ? -0.02 : -segH, 0);
          const segMesh = new THREE.Mesh(segGeo, capeMat);
          segMesh.position.y = -segH / 2;
          segMesh.castShadow = true;
          segPivot.add(segMesh);
          parentGroup.add(segPivot);
          capeSegments.push(segMesh);
          parentGroup = segPivot;
        }
      }

      // 2. HATS (Crown / Ears / Helmet)
      if (eq.hats) {
        const hat = eq.hats;
        const baseHatMat = new THREE.MeshStandardMaterial({
          color: hat.primaryColor,
          roughness: 0.25,
          metalness: 0.85,
        });
        const gemMat = new THREE.MeshStandardMaterial({
          color: hat.accentColor,
          emissive: hat.secondaryColor,
          emissiveIntensity: 1.25,
          roughness: 0.15,
          metalness: 0.35,
        });
        cosmeticDisposables.push(baseHatMat, gemMat);

        if (hat.subType.toLowerCase().includes('ear')) {
          const earGeo = new THREE.ConeGeometry(0.09, 0.24, 4);
          const innerGeo = new THREE.ConeGeometry(0.045, 0.16, 4);
          cosmeticDisposables.push(earGeo, innerGeo);
          [-0.17, 0.17].forEach((x, idx) => {
            const ear = new THREE.Mesh(earGeo, baseHatMat);
            ear.position.set(x, 0.1, 0);
            ear.rotation.z = idx === 0 ? 0.22 : -0.22;
            const inner = new THREE.Mesh(innerGeo, gemMat);
            inner.position.set(x, 0.09, 0.02);
            inner.rotation.z = idx === 0 ? 0.22 : -0.22;
            hatContainer.add(ear, inner);
          });
        } else {
          // Crown / Regal Circlet
          const bandGeo = new THREE.BoxGeometry(0.55, 0.08, 0.55);
          const spireGeo = new THREE.BoxGeometry(0.08, 0.16, 0.08);
          const gemGeo = new THREE.OctahedronGeometry(0.055, 0);
          cosmeticDisposables.push(bandGeo, spireGeo, gemGeo);
          const band = new THREE.Mesh(bandGeo, baseHatMat);
          band.position.y = 0.04;
          hatContainer.add(band);

          const corners: Array<[number, number]> = [
            [-0.22, -0.22],
            [0.22, -0.22],
            [-0.22, 0.22],
            [0.22, 0.22],
            [0, 0.24],
            [0, -0.24],
          ];
          corners.forEach(([cx, cz], idx) => {
            const spire = new THREE.Mesh(spireGeo, baseHatMat);
            spire.position.set(cx, 0.12, cz);
            hatContainer.add(spire);
            if (idx % 2 === 0) {
              const gem = new THREE.Mesh(gemGeo, gemMat);
              gem.position.set(cx, 0.22, cz);
              hatContainer.add(gem);
            }
          });
        }
      }

      // 3. WINGS (Articulated multi-strut crystalline / neon wings)
      if (eq.wings) {
        const w = eq.wings;
        const strutMat = new THREE.MeshStandardMaterial({
          color: w.primaryColor,
          roughness: 0.3,
          metalness: 0.85,
        });
        const bladeMat = new THREE.MeshStandardMaterial({
          color: w.secondaryColor,
          emissive: w.accentColor,
          emissiveIntensity: 0.85,
          roughness: 0.2,
          metalness: 0.35,
          transparent: true,
          opacity: 0.9,
        });
        cosmeticDisposables.push(strutMat, bladeMat);

        const buildSingleWing = (side: -1 | 1) => {
          const grp = new THREE.Group();
          grp.position.set(side * 0.14, 0, 0);
          const bladeGeo = new THREE.BoxGeometry(0.62, 0.12, 0.03);
          const tipGeo = new THREE.BoxGeometry(0.35, 0.08, 0.025);
          cosmeticDisposables.push(bladeGeo, tipGeo);

          for (let i = 0; i < 4; i++) {
            const blade = new THREE.Mesh(i < 2 ? bladeGeo : tipGeo, i % 2 === 0 ? bladeMat : strutMat);
            const lenScale = 1 - i * 0.16;
            blade.scale.x = lenScale;
            blade.position.set(side * (0.34 * lenScale), 0.18 - i * 0.14, -0.04 * i);
            blade.rotation.z = side * (0.35 - i * 0.18);
            blade.castShadow = true;
            grp.add(blade);
          }
          return grp;
        };

        leftWingGroup = buildSingleWing(-1);
        rightWingGroup = buildSingleWing(1);
        wingsContainer.add(leftWingGroup, rightWingGroup);
      }

      // 4. AURAS (Orbiting glowing energy ring + floating crystals)
      if (eq.auras) {
        const aura = eq.auras;
        const ringGeo = new THREE.TorusGeometry(0.82, 0.022, 10, 48);
        const ringMat = new THREE.MeshStandardMaterial({
          color: aura.primaryColor,
          emissive: aura.secondaryColor,
          emissiveIntensity: 1.4,
          roughness: 0.2,
          metalness: 0.4,
        });
        cosmeticDisposables.push(ringGeo, ringMat);
        auraRingMesh = new THREE.Mesh(ringGeo, ringMat);
        auraRingMesh.rotation.x = Math.PI / 2;
        auraRingMesh.position.y = 0.08;
        auraContainer.add(auraRingMesh);

        auraOrbitGroup = new THREE.Group();
        const orbGeo = new THREE.OctahedronGeometry(0.06, 0);
        const orbMat = new THREE.MeshStandardMaterial({
          color: aura.accentColor,
          emissive: aura.primaryColor,
          emissiveIntensity: 1.5,
          roughness: 0.15,
          metalness: 0.4,
        });
        cosmeticDisposables.push(orbGeo, orbMat);
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const orb = new THREE.Mesh(orbGeo, orbMat);
          orb.position.set(Math.cos(ang) * 0.85, 0.4 + (i % 2) * 0.45, Math.sin(ang) * 0.85);
          auraOrbitGroup.add(orb);
        }
        auraContainer.add(auraOrbitGroup);
      }

      // 5. PARTICLES
      if (eq.particles) {
        particleMesh.visible = true;
        particleMat.color.set(eq.particles.primaryColor);
        particleMat.emissive.set(eq.particles.secondaryColor);
      } else {
        particleMesh.visible = false;
      }
    };

    buildCosmetics();
    rebuildCosmeticsRef.current = buildCosmetics;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const activePose = poseRef.current;

      // Smooth scripted camera arrival until user orbits manually
      if (!userInteracting && cameraTargetRef.current) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraTargetRef.current.x, 4.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraTargetRef.current.y, 4.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraTargetRef.current.z, 4.5, delta);
      }

      // Character animation kinematics
      if (activePose === 'walk') {
        const swing = Math.sin(elapsed * 5.2) * 0.55;
        leftLegPivot.rotation.x = swing;
        rightLegPivot.rotation.x = -swing;
        leftArmPivot.rotation.x = -swing * 0.85;
        rightArmPivot.rotation.x = swing * 0.85;
        characterRoot.position.y = Math.abs(Math.sin(elapsed * 5.2)) * 0.05;
        characterRoot.rotation.y = THREE.MathUtils.damp(characterRoot.rotation.y, 0, 5, delta);
      } else if (activePose === 'jump') {
        const jumpArc = Math.max(0, Math.sin(elapsed * 3.8));
        characterRoot.position.y = jumpArc * 0.42;
        leftArmPivot.rotation.x = -jumpArc * 1.1;
        rightArmPivot.rotation.x = -jumpArc * 1.1;
        leftLegPivot.rotation.x = jumpArc * 0.35;
        rightLegPivot.rotation.x = -jumpArc * 0.25;
      } else if (activePose === 'showcase') {
        characterRoot.rotation.y += delta * 0.7;
        characterRoot.position.y = Math.sin(elapsed * 2) * 0.025;
        leftArmPivot.rotation.x = Math.sin(elapsed * 1.5) * 0.08;
        rightArmPivot.rotation.x = -Math.sin(elapsed * 1.5) * 0.08;
        leftLegPivot.rotation.x = 0;
        rightLegPivot.rotation.x = 0;
      } else {
        // Idle breathing
        characterRoot.position.y = 0;
        characterRoot.rotation.y = THREE.MathUtils.damp(characterRoot.rotation.y, 0, 4, delta);
        leftArmPivot.rotation.x = Math.sin(elapsed * 1.6) * 0.04;
        rightArmPivot.rotation.x = -Math.sin(elapsed * 1.6) * 0.04;
        leftArmPivot.rotation.z = 0.05 + Math.sin(elapsed * 1.4) * 0.02;
        rightArmPivot.rotation.z = -0.05 - Math.sin(elapsed * 1.4) * 0.02;
        leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, 0, 6, delta);
        rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, 0, 6, delta);
        headPivot.rotation.y = Math.sin(elapsed * 0.9) * 0.12;
      }

      // Cape cloth wave
      const capeSpeed = activePose === 'walk' ? 6.5 : 2.6;
      const baseTilt = activePose === 'walk' ? 0.38 : 0.12;
      capePivot.rotation.x = baseTilt + Math.sin(elapsed * capeSpeed) * 0.06;
      for (let i = 0; i < capeSegments.length; i++) {
        const parentPivot = capeSegments[i].parent;
        if (parentPivot && i > 0) {
          parentPivot.rotation.x = Math.sin(elapsed * capeSpeed - i * 0.55) * 0.075;
        }
      }

      // Wings flap
      if (leftWingGroup && rightWingGroup) {
        const flap = 0.25 + Math.sin(elapsed * 3.1) * 0.18;
        leftWingGroup.rotation.y = flap;
        rightWingGroup.rotation.y = -flap;
      }

      // Aura rotation
      if (auraRingMesh) {
        auraRingMesh.rotation.z = elapsed * 0.9;
      }
      if (auraOrbitGroup) {
        auraOrbitGroup.rotation.y = elapsed * 1.15;
        auraOrbitGroup.position.y = Math.sin(elapsed * 2.2) * 0.08;
      }

      // Instanced particles (zero allocations)
      if (particleMesh.visible) {
        for (let i = 0; i < particleCount; i++) {
          const t = (elapsed * 0.55 + i * 0.17) % 1;
          const angle = i * 1.3 + elapsed * 0.9;
          const radius = 0.58 + (i % 3) * 0.18;
          _vec3.set(Math.cos(angle) * radius, t * 2.15, Math.sin(angle) * radius);
          const s = Math.sin(t * Math.PI) * 0.85;
          _scale.set(s, s, s);
          _quat.setFromEuler(headPivot.rotation);
          _mat4.compose(_vec3, _quat, _scale);
          particleMesh.setMatrixAt(i, _mat4);
        }
        particleMesh.instanceMatrix.needsUpdate = true;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const nw = container.clientWidth || 520;
      const nh = container.clientHeight || 460;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      bodyMats.forEach((m) => m.dispose());
      bodyTextures.forEach((t) => t.dispose());
      cosmeticDisposables.forEach((d) => d.dispose());
      legGeo.dispose();
      armGeo.dispose();
      torsoGeo.dispose();
      headGeo.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [showPedestal]);

  return (
    <div
      className="relative w-full overflow-hidden rounded-xl border border-zinc-800 bg-[#090810]"
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
    >
      <div ref={mountRef} className="w-full h-full" />
      {webglLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/95 p-6 text-center">
          <p className="text-sm font-medium text-zinc-200">3D WebGL viewport suspended</p>
          <p className="mt-1 text-xs text-zinc-400">Cosmetic bindings remain synced via Devus API.</p>
        </div>
      )}
    </div>
  );
};

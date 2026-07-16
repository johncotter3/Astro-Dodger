import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screenToWorld } from './gameLogic.js';
import { AstroThreeRenderer } from './threeRenderer.js';

const webglHarness = vi.hoisted(() => ({ instances: [] }));

vi.mock('three', async (importOriginal) => {
  const original = await importOriginal();

  class WebGLRendererMock {
    constructor(options) {
      this.options = options;
      this.setPixelRatio = vi.fn();
      this.setSize = vi.fn();
      this.render = vi.fn();
      this.dispose = vi.fn();
      this.forceContextLoss = vi.fn();
      this.shadowMap = {};
      webglHarness.instances.push(this);
    }
  }

  return { ...original, WebGLRenderer: WebGLRendererMock };
});

function makeState() {
  return {
    t: 2,
    player: {
      x: 400,
      y: 430,
      vx: 450,
      dash: 0.2,
      boostInv: 0.3,
      inv: 3,
      specialCharge: 0.8,
    },
    meteors: [
      { kind: 'meteor', x: 120, y: 80, r: 19, rot: 0.6 },
      { kind: 'comet', x: 680, y: 140, r: 12, rot: 1.2 },
    ],
    orbs: [{ x: 220, y: 180, t: 0.5 }],
    powerUps: [{ x: 320, y: 240, t: 0.75 }],
    bullets: [
      { x: 420, y: 300, charged: false, charge: 0, pierce: 0 },
      { x: 460, y: 280, charged: true, charge: 0.8, pierce: 2 },
    ],
    parts: [{ x: 520, y: 360, t: 0.25, life: 1, color: '#66eeff' }],
    shake: 0.5,
  };
}

describe('AstroThreeRenderer', () => {
  beforeEach(() => {
    webglHarness.instances.length = 0;
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
  });

  it('builds the scene and configures capped and fallback pixel ratios', () => {
    const canvas = document.createElement('canvas');
    const renderer = new AstroThreeRenderer(canvas, 800, 500);
    const webgl = webglHarness.instances[0];

    expect(webgl.options).toEqual({ canvas, antialias: true, powerPreference: 'high-performance' });
    expect(webgl.setPixelRatio).toHaveBeenCalledWith(1.75);
    expect(webgl.setSize).toHaveBeenCalledWith(800, 500, false);
    expect(webgl.outputColorSpace).toBe(THREE.SRGBColorSpace);
    expect(webgl.toneMapping).toBe(THREE.ACESFilmicToneMapping);
    expect(webgl.toneMappingExposure).toBe(1.2);
    expect(webgl.shadowMap.enabled).toBe(false);
    expect(renderer.scene.background).toBeInstanceOf(THREE.Color);
    expect(renderer.scene.fog).toBeInstanceOf(THREE.FogExp2);
    expect(renderer.scene.children).toContain(renderer.ship);
    expect(renderer.ship.userData.engine).toBeDefined();
    expect(renderer.ship.userData.engineLight.intensity).toBe(2.4);
    expect(renderer.ship.userData.boostTrail.visible).toBe(false);
    expect(renderer.ship.userData.boostAura.visible).toBe(false);
    expect(renderer.ship.userData.chargeRing.visible).toBe(false);
    expect(renderer.ship.userData.shield.visible).toBe(false);

    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 0 });
    new AstroThreeRenderer(document.createElement('canvas'), 320, 480);
    expect(webglHarness.instances[1].setPixelRatio).toHaveBeenCalledWith(1);
  });

  it('resizes only when dimensions change', () => {
    const renderer = new AstroThreeRenderer(document.createElement('canvas'), 800, 500);
    const webgl = webglHarness.instances[0];
    const projection = vi.spyOn(renderer.camera, 'updateProjectionMatrix');

    renderer.resize(800, 500);
    expect(webgl.setSize).toHaveBeenCalledTimes(1);
    expect(projection).not.toHaveBeenCalled();

    renderer.resize(640, 640);
    expect(renderer.width).toBe(640);
    expect(renderer.height).toBe(640);
    expect(renderer.camera.aspect).toBe(1);
    expect(projection).toHaveBeenCalledOnce();
    expect(webgl.setSize).toHaveBeenLastCalledWith(640, 640, false);
  });

  it('creates, updates, reuses, and removes every gameplay object', () => {
    const renderer = new AstroThreeRenderer(document.createElement('canvas'), 800, 500);
    const state = makeState();

    renderer.render(state, 800, 500);

    expect(renderer.maps.meteors).toHaveLength(2);
    expect(renderer.maps.orbs).toHaveLength(1);
    expect(renderer.maps.powerUps).toHaveLength(1);
    expect(renderer.maps.bullets).toHaveLength(2);
    expect(renderer.maps.parts).toHaveLength(1);

    const playerWorld = screenToWorld(state.player.x, state.player.y, 800, 500);
    expect(renderer.ship.position.x).toBeCloseTo(playerWorld.x);
    expect(renderer.ship.position.z).toBeCloseTo(playerWorld.z);
    expect(renderer.ship.position.y).toBe(0.22);
    expect(renderer.ship.rotation.z).toBe(-0.35);
    expect(renderer.ship.rotation.x).toBe(-0.18);
    expect(renderer.ship.userData.engine.scale.x).toBe(1.7);
    expect(renderer.ship.userData.engine.material.color.getHex()).toBe(0xffb000);
    expect(renderer.ship.userData.engineLight.intensity).toBe(5.5);
    expect(renderer.ship.userData.engineLight.distance).toBe(7);
    expect(renderer.ship.userData.boostTrail.visible).toBe(true);
    expect(renderer.ship.userData.boostTrail.scale.x).not.toBe(1);
    expect(renderer.ship.userData.boostAura.visible).toBe(true);
    expect(renderer.ship.userData.boostAura.material.opacity).toBeCloseTo(0.18);
    expect(renderer.ship.userData.boostAura.rotation.x).toBeCloseTo(3.4);
    expect(renderer.ship.userData.chargeRing.visible).toBe(true);
    expect(renderer.ship.userData.chargeRing.material.opacity).toBeCloseTo(0.67);
    expect(renderer.ship.userData.chargeRing.scale.x).toBeCloseTo(1.09);
    expect(renderer.ship.userData.chargeRing.rotation.z).toBeCloseTo(-8.6);
    expect(renderer.ship.userData.shield.visible).toBe(true);
    expect(renderer.ship.userData.shield.rotation.y).toBe(1.6);

    const meteor = renderer.maps.meteors.get(state.meteors[0]);
    const comet = renderer.maps.meteors.get(state.meteors[1]);
    const normalBullet = renderer.maps.bullets.get(state.bullets[0]);
    const chargedBullet = renderer.maps.bullets.get(state.bullets[1]);
    const particle = renderer.maps.parts.get(state.parts[0]);
    expect(meteor.scale.x).toBe(1);
    expect(comet.children).toHaveLength(2);
    expect(particle.material.color.getHexString()).toBe('66eeff');
    expect(particle.material.opacity).toBe(0.75);
    expect(normalBullet.scale.x).toBe(1);
    expect(normalBullet.rotation.z).toBe(0);
    expect(normalBullet.userData.core.material.color.getHex()).toBe(0xfff2bd);
    expect(normalBullet.userData.halo.visible).toBe(false);
    expect(normalBullet.userData.pierceRing.visible).toBe(false);
    expect(chargedBullet.scale.x).toBeCloseTo(2.05);
    expect(chargedBullet.rotation.z).toBe(10);
    expect(chargedBullet.userData.core.material.color.getHex()).toBe(0xb7f7d1);
    expect(chargedBullet.userData.halo.visible).toBe(true);
    expect(chargedBullet.userData.halo.material.opacity).toBeCloseTo(0.5);
    expect(chargedBullet.userData.pierceRing.visible).toBe(true);
    expect(chargedBullet.userData.pierceRing.scale.x).toBeCloseTo(1.24);
    expect(chargedBullet.userData.pierceRing.rotation.z).toBe(-14);
    expect(renderer.camera.position.x).not.toBe(0);
    expect(webglHarness.instances[0].render).toHaveBeenCalledWith(renderer.scene, renderer.camera);

    const objects = Object.fromEntries(
      Object.entries(renderer.maps).map(([name, map]) => [name, [...map.values()]]),
    );
    state.player.vx = -450;
    state.player.dash = 0;
    state.player.boostInv = -0.5;
    state.player.inv = 0;
    state.player.specialCharge = -0.2;
    state.bullets[1].charge = 2;
    state.bullets[1].pierce = 7;
    state.shake = 0;
    renderer.render(state, 1024, 600);

    for (const [name, map] of Object.entries(renderer.maps)) {
      expect([...map.values()]).toEqual(objects[name]);
    }
    expect(renderer.ship.position.y).toBe(0);
    expect(renderer.ship.rotation.z).toBe(0.35);
    expect(renderer.ship.rotation.x).toBe(0);
    expect(renderer.ship.userData.engine.material.color.getHex()).toBe(0xff5b2e);
    expect(renderer.ship.userData.engineLight.intensity).toBe(2.4);
    expect(renderer.ship.userData.engineLight.distance).toBe(4);
    expect(renderer.ship.userData.boostTrail.visible).toBe(false);
    expect(renderer.ship.userData.boostAura.visible).toBe(false);
    expect(renderer.ship.userData.boostAura.material.opacity).toBe(0.12);
    expect(renderer.ship.userData.chargeRing.visible).toBe(false);
    expect(renderer.ship.userData.chargeRing.material.opacity).toBe(0.15);
    expect(renderer.ship.userData.chargeRing.scale.x).toBe(0.65);
    expect(renderer.ship.userData.shield.visible).toBe(false);
    expect(chargedBullet.scale.x).toBe(2.2);
    expect(chargedBullet.userData.halo.material.opacity).toBeCloseTo(0.58);
    expect(chargedBullet.userData.pierceRing.scale.x).toBeCloseTo(1.36);
    expect(renderer.camera.position.x).toBe(0);
    expect(renderer.camera.position.y).toBe(9.5);

    const disposedGeometry = vi.spyOn(meteor.children[0].geometry, 'dispose');
    const disposedMaterial = vi.spyOn(meteor.children[0].material, 'dispose');
    state.meteors = [];
    state.orbs = [];
    state.powerUps = [];
    state.bullets = [];
    state.parts = [];
    renderer.render(state, 1024, 600);
    expect(Object.values(renderer.maps).every((map) => map.size === 0)).toBe(true);
    expect(disposedGeometry).toHaveBeenCalledOnce();
    expect(disposedMaterial).toHaveBeenCalledOnce();
  });

  it('syncs custom objects, including material arrays, and disposes the full scene', () => {
    const renderer = new AstroThreeRenderer(document.createElement('canvas'), 800, 500);
    const stale = {};
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const materials = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
    const object = new THREE.Mesh(geometry, materials);
    const geometryDispose = vi.spyOn(geometry, 'dispose');
    const materialDisposes = materials.map((material) => vi.spyOn(material, 'dispose'));
    const map = new Map([[stale, object]]);
    renderer.scene.add(object);

    renderer.sync([], map, vi.fn(), vi.fn());
    expect(map).toHaveLength(0);
    expect(renderer.scene.children).not.toContain(object);
    expect(geometryDispose).toHaveBeenCalledOnce();
    materialDisposes.forEach((dispose) => expect(dispose).toHaveBeenCalledOnce());

    const liveGeometry = new THREE.SphereGeometry(1);
    const liveMaterial = new THREE.MeshBasicMaterial();
    const live = new THREE.Mesh(liveGeometry, liveMaterial);
    const liveGeometryDispose = vi.spyOn(liveGeometry, 'dispose');
    const liveMaterialDispose = vi.spyOn(liveMaterial, 'dispose');
    const arrayGeometry = new THREE.ConeGeometry(1, 1);
    const arrayMaterials = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
    const liveArray = new THREE.Mesh(arrayGeometry, arrayMaterials);
    const arrayGeometryDispose = vi.spyOn(arrayGeometry, 'dispose');
    const arrayMaterialDisposes = arrayMaterials.map((material) => vi.spyOn(material, 'dispose'));
    renderer.scene.add(live);
    renderer.scene.add(liveArray);
    renderer.dispose();

    expect(liveGeometryDispose).toHaveBeenCalledOnce();
    expect(liveMaterialDispose).toHaveBeenCalledOnce();
    expect(arrayGeometryDispose).toHaveBeenCalledOnce();
    arrayMaterialDisposes.forEach((dispose) => expect(dispose).toHaveBeenCalledOnce());
    expect(webglHarness.instances[0].dispose).toHaveBeenCalledOnce();
    expect(webglHarness.instances[0].forceContextLoss).toHaveBeenCalledOnce();
  });
});

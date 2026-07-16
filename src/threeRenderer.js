import * as THREE from "three";
import { screenToWorld } from "./gameLogic.js";

const PALETTE = {
  void: 0x050806,
  hull: 0xd9e0d1,
  mint: 0xb7f7d1,
  orange: 0xff5b2e,
  amber: 0xffb000,
  rust: 0x6f2618,
};

function createShip() {
  const group = new THREE.Group();

  const hull = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 1.35, 3),
    new THREE.MeshStandardMaterial({ color: PALETTE.hull, metalness: 0.78, roughness: 0.28 }),
  );
  hull.rotation.x = -Math.PI / 2;
  hull.position.z = -0.08;
  hull.castShadow = true;
  group.add(hull);

  const wingMaterial = new THREE.MeshStandardMaterial({ color: 0x26332d, metalness: 0.85, roughness: 0.36 });
  const wingGeometry = new THREE.BoxGeometry(1.25, 0.08, 0.38);
  const wings = new THREE.Mesh(wingGeometry, wingMaterial);
  wings.position.z = 0.22;
  wings.castShadow = true;
  group.add(wings);

  const engine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.22, 0.42, 12),
    new THREE.MeshBasicMaterial({ color: PALETTE.orange }),
  );
  engine.rotation.x = Math.PI / 2;
  engine.position.z = 0.72;
  group.add(engine);

  const engineLight = new THREE.PointLight(PALETTE.orange, 2.4, 4);
  engineLight.position.set(0, 0.12, 0.9);
  group.add(engineLight);

  const boostTrail = new THREE.Group();
  const boostFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 1.9, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: PALETTE.orange,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  boostFlame.rotation.x = Math.PI / 2;
  boostFlame.position.z = 1.62;
  boostTrail.add(boostFlame);
  const boostCore = new THREE.Mesh(
    new THREE.ConeGeometry(0.095, 1.25, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfff2bd,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  boostCore.rotation.x = Math.PI / 2;
  boostCore.position.z = 1.25;
  boostTrail.add(boostCore);
  boostTrail.visible = false;
  group.add(boostTrail);

  const boostAura = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.78, 1),
    new THREE.MeshBasicMaterial({
      color: PALETTE.orange,
      transparent: true,
      opacity: 0.18,
      wireframe: true,
      depthWrite: false,
    }),
  );
  boostAura.visible = false;
  group.add(boostAura);

  const chargeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.72, 0.035, 8, 32),
    new THREE.MeshBasicMaterial({
      color: PALETTE.mint,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
    }),
  );
  chargeRing.rotation.x = Math.PI / 2;
  chargeRing.visible = false;
  group.add(chargeRing);

  const shield = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.92, 2),
    new THREE.MeshBasicMaterial({ color: PALETTE.mint, transparent: true, opacity: 0.2, wireframe: true }),
  );
  shield.visible = false;
  group.add(shield);
  group.userData.engine = engine;
  group.userData.engineLight = engineLight;
  group.userData.boostTrail = boostTrail;
  group.userData.boostAura = boostAura;
  group.userData.chargeRing = chargeRing;
  group.userData.shield = shield;
  return group;
}

function disposeObject(object) {
  object.traverse((child) => {
    child.geometry?.dispose?.();
    if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
    else child.material?.dispose?.();
  });
}

function createMeteor(kind) {
  const group = new THREE.Group();
  const geometry = kind === "comet"
    ? new THREE.DodecahedronGeometry(0.42, 0)
    : new THREE.IcosahedronGeometry(0.58, 1);
  const body = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: kind === "comet" ? PALETTE.amber : PALETTE.rust,
      emissive: kind === "comet" ? 0x9c2b08 : 0x491208,
      emissiveIntensity: kind === "comet" ? 1.5 : 0.8,
      roughness: 0.92,
      metalness: 0.08,
      flatShading: true,
    }),
  );
  body.castShadow = true;
  group.add(body);

  if (kind === "comet") {
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 1.7, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: PALETTE.orange, transparent: true, opacity: 0.34, side: THREE.DoubleSide }),
    );
    tail.rotation.x = Math.PI;
    tail.position.z = -0.95;
    group.add(tail);
  }
  return group;
}

function createOrb() {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.07, 8, 20),
    new THREE.MeshStandardMaterial({ color: PALETTE.mint, emissive: PALETTE.mint, emissiveIntensity: 2.4, metalness: 0.2 }),
  ));
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  group.add(core);
  return group;
}

function createPowerUp() {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34),
    new THREE.MeshStandardMaterial({ color: PALETTE.amber, emissive: PALETTE.amber, emissiveIntensity: 1.5, wireframe: true }),
  ));
  group.add(new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.18),
    new THREE.MeshBasicMaterial({ color: 0xfff1bd }),
  ));
  return group;
}

function createBullet() {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.055, 0.48, 4, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff2bd }),
  );
  core.rotation.x = Math.PI / 2;
  group.add(core);

  const halo = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.11, 0.64, 4, 10),
    new THREE.MeshBasicMaterial({
      color: PALETTE.mint,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.visible = false;
  group.add(halo);

  const pierceRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.025, 6, 18),
    new THREE.MeshBasicMaterial({
      color: PALETTE.amber,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  pierceRing.visible = false;
  group.add(pierceRing);
  group.userData.core = core;
  group.userData.halo = halo;
  group.userData.pierceRing = pierceRing;
  return group;
}

function createParticle() {
  return new THREE.Mesh(
    new THREE.TetrahedronGeometry(0.075),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }),
  );
}

function createStarField() {
  const positions = [];
  for (let index = 0; index < 700; index += 1) {
    const angle = index * 2.399963;
    const radius = 8 + (index % 31) * 0.58;
    positions.push(Math.cos(angle) * radius, -2 - (index % 7) * 0.4, Math.sin(angle) * radius - 8);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color: 0xc8d7cc, size: 0.045, transparent: true, opacity: 0.78, sizeAttenuation: true }),
  );
}

export class AstroThreeRenderer {
  constructor(canvas, width, height) {
    this.width = width;
    this.height = height;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.void);
    this.scene.fog = new THREE.FogExp2(PALETTE.void, 0.036);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 80);
    this.camera.position.set(0, 9.5, 12.7);
    this.camera.lookAt(0, 0, -1.2);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.shadowMap.enabled = false;

    this.scene.add(new THREE.HemisphereLight(0xb7f7d1, 0x170805, 1.35));
    const keyLight = new THREE.DirectionalLight(PALETTE.orange, 3.2);
    keyLight.position.set(-4, 8, 3);
    keyLight.castShadow = true;
    this.scene.add(keyLight);

    const grid = new THREE.GridHelper(24, 24, PALETTE.orange, 0x25352d);
    grid.position.y = -0.72;
    grid.position.z = -1.5;
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
    this.scene.add(grid);
    this.scene.add(createStarField());

    this.ship = createShip();
    this.scene.add(this.ship);
    this.maps = {
      meteors: new Map(),
      orbs: new Map(),
      powerUps: new Map(),
      bullets: new Map(),
      parts: new Map(),
    };
  }

  resize(width, height) {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  sync(list, map, create, update) {
    const live = new Set(list);
    for (const [item, object] of map) {
      if (!live.has(item)) {
        this.scene.remove(object);
        disposeObject(object);
        map.delete(item);
      }
    }
    for (const item of list) {
      let object = map.get(item);
      if (!object) {
        object = create(item);
        map.set(item, object);
        this.scene.add(object);
      }
      update(object, item);
    }
  }

  render(state, width, height) {
    this.resize(width, height);
    const player = screenToWorld(state.player.x, state.player.y, this.width, this.height);
    this.ship.position.set(player.x, state.player.inv > 0 ? 0.22 : 0, player.z);
    this.ship.scale.setScalar(1.18);
    this.ship.rotation.z = THREE.MathUtils.clamp(-state.player.vx / 900, -0.35, 0.35);
    this.ship.rotation.x = state.player.dash > 0 ? -0.18 : 0;
    this.ship.userData.engine.scale.setScalar(state.player.dash > 0 ? 1.7 : 0.85 + Math.sin(state.t * 18) * 0.12);
    this.ship.userData.engine.material.color.setHex(state.player.dash > 0 ? PALETTE.amber : PALETTE.orange);
    this.ship.userData.engineLight.intensity = state.player.dash > 0 ? 5.5 : 2.4;
    this.ship.userData.engineLight.distance = state.player.dash > 0 ? 7 : 4;
    this.ship.userData.boostTrail.visible = state.player.dash > 0;
    this.ship.userData.boostTrail.scale.set(
      1 + Math.sin(state.t * 47) * 0.12,
      1,
      1.15 + Math.sin(state.t * 31) * 0.18,
    );
    this.ship.userData.boostAura.visible = state.player.boostInv > 0;
    this.ship.userData.boostAura.material.opacity = 0.12 + THREE.MathUtils.clamp(state.player.boostInv, 0, 1) * 0.2;
    this.ship.userData.boostAura.rotation.set(state.t * 1.7, -state.t * 2.3, state.t * 0.8);
    const specialCharge = THREE.MathUtils.clamp(state.player.specialCharge, 0, 1);
    this.ship.userData.chargeRing.visible = specialCharge > 0.01;
    this.ship.userData.chargeRing.material.opacity = 0.15 + specialCharge * 0.65;
    this.ship.userData.chargeRing.scale.setScalar(0.65 + specialCharge * 0.55);
    this.ship.userData.chargeRing.rotation.z = -state.t * (1.5 + specialCharge * 3.5);
    this.ship.userData.shield.visible = state.player.inv > 0;
    this.ship.userData.shield.rotation.y = state.t * 0.8;

    this.sync(state.meteors, this.maps.meteors, (item) => createMeteor(item.kind), (object, item) => {
      const position = screenToWorld(item.x, item.y, this.width, this.height);
      object.position.set(position.x, 0.42, position.z);
      object.rotation.set(item.rot * 0.7, item.rot, item.rot * 0.2);
      object.scale.setScalar(item.r / 19);
    });
    this.sync(state.orbs, this.maps.orbs, createOrb, (object, item) => {
      const position = screenToWorld(item.x, item.y, this.width, this.height);
      object.position.set(position.x, 0.12 + Math.sin(item.t * 6) * 0.16, position.z);
      object.rotation.y = item.t * 2.2;
    });
    this.sync(state.powerUps, this.maps.powerUps, createPowerUp, (object, item) => {
      const position = screenToWorld(item.x, item.y, this.width, this.height);
      object.position.set(position.x, 0.25, position.z);
      object.rotation.set(item.t, item.t * 1.7, 0);
    });
    this.sync(state.bullets, this.maps.bullets, createBullet, (object, item) => {
      const position = screenToWorld(item.x, item.y, this.width, this.height);
      object.position.set(position.x, 0.22, position.z);
      const charge = THREE.MathUtils.clamp(item.charge, 0, 1);
      object.scale.setScalar(item.charged ? 1.45 + charge * 0.75 : 1);
      object.rotation.z = item.charged ? state.t * 5 : 0;
      object.userData.core.material.color.setHex(item.charged ? PALETTE.mint : 0xfff2bd);
      object.userData.halo.visible = item.charged;
      object.userData.halo.material.opacity = 0.18 + charge * 0.4;
      object.userData.pierceRing.visible = item.pierce > 1;
      object.userData.pierceRing.scale.setScalar(1 + THREE.MathUtils.clamp(item.pierce, 0, 3) * 0.12);
      object.userData.pierceRing.rotation.z = -state.t * 7;
    });
    this.sync(state.parts, this.maps.parts, createParticle, (object, item) => {
      const position = screenToWorld(item.x, item.y, this.width, this.height);
      object.position.set(position.x, 0.25 + Math.sin(item.t * 12) * 0.25, position.z);
      object.material.color.set(item.color);
      object.material.opacity = Math.max(0, 1 - item.t / item.life);
      object.rotation.x += 0.08;
      object.rotation.y += 0.12;
    });

    const shake = state.shake > 0 ? Math.min(0.22, state.shake) : 0;
    this.camera.position.x = Math.sin(state.t * 41) * shake;
    this.camera.position.y = 9.5 + Math.cos(state.t * 37) * shake;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.scene.traverse((object) => {
      object.geometry?.dispose?.();
      if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
      else object.material?.dispose?.();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

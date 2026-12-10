// Three.js view of the pole, the Sun's direction, and the calculated shadow.
//
// Coordinate map, used everywhere a measurement is drawn:
//   +X  east
//   +Y  up
//   +Z  south, so north is −Z
// A shadow endpoint (east, north) is therefore the point (east, 0, −north).
// The Sun marker sits on a nearby dome in that same direction. Its distance
// is only for display; the direction is the measured altitude and azimuth.

import * as THREE from "three";
import { DATES } from "./config.js";

const SUN_DISTANCE = 3.55;
const CLEAR_COLOR = 0x0b1018;
const TRACK_COLOR = Object.fromEntries(DATES.map((date) => [date.id, date.color]));

const DEFAULT_PERSPECTIVE = { theta: Math.PI, phi: 0.92, radius: 9.2 };
const DEFAULT_OVERHEAD = { theta: 0, size: 5.4 };

function sunVector(altitudeDeg, azimuthDeg, distance) {
  const altitude = (altitudeDeg * Math.PI) / 180;
  const azimuth = (azimuthDeg * Math.PI) / 180;
  const horizontal = Math.cos(altitude);
  return new THREE.Vector3(
    horizontal * Math.sin(azimuth) * distance,
    Math.sin(altitude) * distance,
    -horizontal * Math.cos(azimuth) * distance
  );
}

function groundTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(256, 256, 20, 256, 256, 256);
  gradient.addColorStop(0, "#2a3646");
  gradient.addColorStop(0.38, "#182230");
  gradient.addColorStop(1, "#0c121a");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255, 248, 230, 1)");
  gradient.addColorStop(0.16, "rgba(255, 214, 140, 0.55)");
  gradient.addColorStop(0.42, "rgba(255, 186, 90, 0.16)");
  gradient.addColorStop(1, "rgba(255, 186, 90, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function labelTexture(text, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, 256, 256);
  context.fillStyle = color;
  context.font = "600 132px Inter, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 128, 136);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createRibbon(color, opacity) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  material.fog = false;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

function placeRibbon(mesh, east, north, y, halfWidth) {
  const x = east;
  const z = -north;
  const length = Math.hypot(x, z);
  if (length < 0.004) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  const px = (-z / length) * halfWidth;
  const pz = (x / length) * halfWidth;
  const tip = 0.18;
  const positions = mesh.geometry.attributes.position;
  positions.setXYZ(0, px, y, pz);
  positions.setXYZ(1, -px, y, -pz);
  positions.setXYZ(2, x + px * tip, y, z + pz * tip);
  positions.setXYZ(3, x - px * tip, y, z - pz * tip);
  positions.needsUpdate = true;
}

function createTrack(color, shadowY) {
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 28, 18),
    new THREE.MeshBasicMaterial({ color: 0xfff6e4 })
  );
  sun.material.fog = false;

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(),
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  glow.material.fog = false;
  glow.scale.set(2.15, 2.15, 1);

  const shadow = createRibbon(0x04060a, 0.72);
  const measure = createRibbon(color, 0.92);
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 16, 12),
    new THREE.MeshBasicMaterial({ color })
  );
  tip.material.fog = false;
  const path = new THREE.Group();

  sun.visible = false;
  glow.visible = false;
  tip.visible = false;

  return { color, shadowY, sun, glow, shadow, measure, tip, path };
}

function clearGroup(group) {
  for (const child of [...group.children]) {
    child.geometry?.dispose();
    child.material?.dispose();
    group.remove(child);
  }
}

export function createViewport(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(CLEAR_COLOR);
  scene.fog = new THREE.Fog(CLEAR_COLOR, 14, 32);

  const perspective = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  const overhead = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 80);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(CLEAR_COLOR, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.className = "scene-canvas";
  renderer.domElement.setAttribute("role", "img");
  renderer.domElement.setAttribute("aria-label", "One-meter pole, its shadow, and the direction of the Sun");
  container.prepend(renderer.domElement);

  const labelLayer = document.createElement("div");
  labelLayer.className = "shadow-labels";
  container.append(labelLayer);
  const labelNodes = new Map();

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(22, 72),
    new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const grid = new THREE.GridHelper(12, 12, 0x314050, 0x1c2633);
  grid.position.y = 0.008;
  const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
  gridMaterials.forEach((material) => {
    material.transparent = true;
    material.opacity = 0.4;
  });
  scene.add(grid);

  const ringRadius = 2.15;
  const ringPoints = [];
  for (let step = 0; step <= 128; step += 1) {
    const angle = (step / 128) * Math.PI * 2;
    ringPoints.push(new THREE.Vector3(Math.cos(angle) * ringRadius, 0.012, Math.sin(angle) * ringRadius));
  }
  const ring = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(ringPoints),
    new THREE.LineBasicMaterial({ color: 0x8d9aab, transparent: true, opacity: 0.7 })
  );
  ring.material.fog = false;
  scene.add(ring);

  const northTick = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.014, -ringRadius),
      new THREE.Vector3(0, 0.014, -ringRadius - 0.28)
    ]),
    new THREE.LineBasicMaterial({ color: 0xf0d7a4 })
  );
  northTick.material.fog = false;
  scene.add(northTick);

  const compass = new THREE.Group();
  scene.add(compass);
  const compassMarks = [
    ["N", 0, -ringRadius - 0.46, "#f0d7a4"],
    ["E", ringRadius + 0.46, 0, "#e4eaf2"],
    ["S", 0, ringRadius + 0.46, "#e4eaf2"],
    ["W", -ringRadius - 0.46, 0, "#e4eaf2"]
  ];

  function buildCompass() {
    clearGroup(compass);
    compassMarks.forEach(([text, x, z, color]) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: labelTexture(text, color),
        transparent: true,
        depthWrite: false
      }));
      sprite.material.fog = false;
      sprite.position.set(x, 0.12, z);
      sprite.scale.set(0.64, 0.64, 1);
      compass.add(sprite);
    });
  }
  buildCompass();
  if (document.fonts?.ready) document.fonts.ready.then(buildCompass);

  const poleMaterial = new THREE.MeshStandardMaterial({
    color: 0xf7f4ee,
    metalness: 0.42,
    roughness: 0.28,
    emissive: 0x3a3832,
    emissiveIntensity: 0.35
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 1, 40), poleMaterial);
  pole.position.y = 0.5;
  scene.add(pole);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 24, 16), poleMaterial);
  cap.position.y = 1.02;
  scene.add(cap);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.095, 0.018, 28),
    new THREE.MeshStandardMaterial({ color: 0x2c3440, metalness: 0.35, roughness: 0.6 })
  );
  base.position.y = 0.009;
  scene.add(base);

  scene.add(new THREE.HemisphereLight(0x9eb0c6, 0x1a1612, 1.05));
  scene.add(new THREE.AmbientLight(0xb7c0cc, 0.22));
  const sunLight = new THREE.DirectionalLight(0xffe2bf, 1.7);
  sunLight.position.set(4, 6, 3);
  sunLight.target.position.set(0, 0.4, 0);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const tracks = {
    nov8: createTrack(TRACK_COLOR.nov8, 0.02),
    nov22: createTrack(TRACK_COLOR.nov22, 0.03)
  };
  Object.values(tracks).forEach((track) => {
    scene.add(track.sun, track.glow, track.shadow, track.measure, track.tip, track.path);
  });

  const desired = {
    mode: "perspective",
    perspective: { ...DEFAULT_PERSPECTIVE },
    overhead: { ...DEFAULT_OVERHEAD }
  };
  const current = {
    perspective: { ...DEFAULT_PERSPECTIVE },
    overhead: { ...DEFAULT_OVERHEAD }
  };
  const lookTarget = new THREE.Vector3(0, 0.42, -0.35);
  const forward = new THREE.Vector3();

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    perspective.aspect = width / height;
    perspective.updateProjectionMatrix();
    updateOverheadFrustum();
  }

  function updateOverheadFrustum() {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    const halfHeight = current.overhead.size;
    const halfWidth = halfHeight * (width / height);
    overhead.left = -halfWidth;
    overhead.right = halfWidth;
    overhead.top = halfHeight;
    overhead.bottom = -halfHeight;
    overhead.updateProjectionMatrix();
  }

  function ease(from, to, amount) {
    return from + (to - from) * amount;
  }

  function updateCameras() {
    const perspectiveState = current.perspective;
    perspectiveState.theta = ease(perspectiveState.theta, desired.perspective.theta, 0.16);
    perspectiveState.phi = ease(perspectiveState.phi, desired.perspective.phi, 0.16);
    perspectiveState.radius = ease(perspectiveState.radius, desired.perspective.radius, 0.16);
    const sinPhi = Math.sin(perspectiveState.phi);
    perspective.position.set(
      lookTarget.x + perspectiveState.radius * sinPhi * Math.sin(perspectiveState.theta),
      lookTarget.y + perspectiveState.radius * Math.cos(perspectiveState.phi),
      lookTarget.z + perspectiveState.radius * sinPhi * Math.cos(perspectiveState.theta)
    );
    perspective.lookAt(lookTarget);

    const overheadState = current.overhead;
    overheadState.theta = ease(overheadState.theta, desired.overhead.theta, 0.16);
    overheadState.size = ease(overheadState.size, desired.overhead.size, 0.16);
    overhead.position.set(lookTarget.x, 16, lookTarget.z);
    overhead.up.set(Math.sin(overheadState.theta), 0, -Math.cos(overheadState.theta));
    overhead.lookAt(lookTarget);
    updateOverheadFrustum();
  }

  function activeCamera() {
    return desired.mode === "overhead" ? overhead : perspective;
  }

  function project(east, north, y) {
    const camera = activeCamera();
    camera.getWorldDirection(forward);
    const point = new THREE.Vector3(east, y, -north);
    if (point.clone().sub(camera.position).dot(forward) <= 0.05) return null;
    point.project(camera);
    return {
      x: (point.x * 0.5 + 0.5) * container.clientWidth,
      y: (-point.y * 0.5 + 0.5) * container.clientHeight
    };
  }

  function labelFor(id) {
    let node = labelNodes.get(id);
    if (!node) {
      node = document.createElement("div");
      node.className = "shadow-label";
      labelLayer.append(node);
      labelNodes.set(id, node);
    }
    return node;
  }

  function setMode(mode) {
    desired.mode = mode === "overhead" ? "overhead" : "perspective";
  }

  function zoomBy(factor) {
    if (desired.mode === "overhead") {
      desired.overhead.size = clampSize(desired.overhead.size * factor, 1.2, 8);
    } else {
      desired.perspective.radius = clampSize(desired.perspective.radius * factor, 2.5, 16);
    }
  }

  function resetCamera() {
    desired.perspective = { ...DEFAULT_PERSPECTIVE };
    desired.overhead = { ...DEFAULT_OVERHEAD };
  }

  function setTrajectories(paths) {
    Object.entries(tracks).forEach(([id, track]) => {
      clearGroup(track.path);
      (paths[id] || []).forEach((segment) => {
        const points = segment
          .filter((sample) => sample.altitude > 0)
          .map((sample) => sunVector(sample.altitude, sample.azimuth, SUN_DISTANCE));
        if (points.length < 2) return;
        const material = new THREE.LineBasicMaterial({
          color: track.color,
          transparent: true,
          opacity: 0.78
        });
        material.fog = false;
        track.path.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
      });
    });
  }

  function renderFrame(bodies) {
    updateCameras();
    let lightDirection = null;

    bodies.forEach((body) => {
      const track = tracks[body.id];
      if (!track) return;
      const showPath = body.showPath;
      track.path.visible = showPath;
      const showBody = body.visible && body.defined && body.altitude > 0;
      track.sun.visible = showBody;
      track.glow.visible = showBody;
      track.shadow.visible = showBody;
      track.measure.visible = showBody;
      track.tip.visible = showBody && body.length > 0.004;

      const label = labelFor(body.id);
      if (!showBody) {
        label.hidden = true;
        return;
      }

      const position = sunVector(body.altitude, body.azimuth, SUN_DISTANCE);
      track.sun.position.copy(position);
      track.glow.position.copy(position);
      if (!lightDirection) lightDirection = position;
      placeRibbon(track.shadow, body.east, body.north, track.shadowY, 0.11);
      placeRibbon(track.measure, body.east, body.north, track.shadowY + 0.008, 0.05);
      track.tip.position.set(body.east, track.shadowY + 0.02, -body.north);

      const anchor = project(body.east, body.north, 0.05);
      if (!anchor) {
        label.hidden = true;
        return;
      }
      label.hidden = false;
      label.textContent = body.label;
      label.style.color = track.color;
      label.style.left = `${anchor.x}px`;
      label.style.top = `${anchor.y}px`;
      label.style.transform = body.id === "nov22"
        ? "translate(-50%, 10px)"
        : "translate(-50%, calc(-100% - 8px))";
    });

    if (lightDirection) {
      sunLight.position.copy(lightDirection.clone().normalize().multiplyScalar(8));
      const altitude = Math.max(0, lightDirection.y / SUN_DISTANCE);
      sunLight.intensity = 0.35 + 1.45 * altitude;
    }

    renderer.render(scene, activeCamera());
  }

  const canvas = renderer.domElement;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.classList.add("is-dragging");
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    if (desired.mode === "overhead") {
      desired.overhead.theta -= dx * 0.005;
      desired.overhead.size = clampSize(desired.overhead.size * Math.exp(dy * 0.0035), 1.2, 8);
    } else {
      desired.perspective.theta -= dx * 0.005;
      desired.perspective.phi = clampSize(desired.perspective.phi - dy * 0.0035, 0.34, 1.28);
    }
  });
  function endDrag() {
    dragging = false;
    canvas.classList.remove("is-dragging");
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomBy(Math.exp(event.deltaY * 0.0015));
  }, { passive: false });

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(container);
  resize();

  return {
    setMode,
    zoomBy,
    resetCamera,
    setTrajectories,
    renderFrame,
    resize,
    mode: () => desired.mode
  };
}

function clampSize(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const VignetteGrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    uStrength: { value: 1.0 },
    uGrain: { value: 0.008 },
    uTime: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    void main() {
      vec4 col = texture2D(tDiffuse, vUv);
      vec2 uv = vUv - 0.5;
      float dist = length(uv * vec2(1.05, 1.15));
      float vig = mix(1.0, smoothstep(0.95, 0.28, dist) * 0.82 + 0.18, uStrength);
      col.rgb *= vig;
      float n = (hash(vUv * 1024.0 + fract(uTime) * 17.0) - 0.5) * uGrain * uStrength;
      col.rgb += n;
      gl_FragColor = col;
    }
  `,
};
import {
  NsakuraScreensaver,
  createPlasticGrainTexture,
  createStickyNoteTexture,
  createTravelStickerTexture,
  createPassportCoverTexture,
  createCorkboardTexture,
  createPrintArtwork1,
  createPrintArtwork2,
  createWallTexture,
  createWallClockTexture,
  createDeskCalendarTexture,
} from './textures.js';

function makeCanvasTex(canvas, { colorSpace = THREE.SRGBColorSpace, repeat = null } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

function fitToHeight(obj, targetHeight) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  const s = size.y > 0.0001 ? targetHeight / size.y : 1;
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
}

function groundObject(obj, supportY = 0) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  obj.position.y += supportY - box.min.y;
  obj.updateMatrixWorld(true);
  return box;
}

function enableShadows(root, cast = true, receive = true) {
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class DeskScene {
  constructor(container, { initialTheme, audio, onWakeRequested, onLampToggled, onReady }) {
    this.container = container;
    this.theme = initialTheme;
    this.audio = audio;
    this.onWakeRequested = onWakeRequested;
    this.onLampToggled = onLampToggled;
    this.onReady = onReady;

    this.mode = 'sleep'; // 'boot' | 'awake' | 'sleep'
    this.isNight = false;
    this.lampOn = true;

    // Camera animation state (tight 1:1 framing matching reference image, fixed Desk Mode — NO free orbit)
    this.sleepCamPos = new THREE.Vector3(0.0, 0.90, 3.74);
    this.sleepCamTarget = new THREE.Vector3(0.0, 0.52, -0.14);
    this.awakeCamPos = new THREE.Vector3(0.0, 0.64, 0.56);
    this.awakeCamTarget = new THREE.Vector3(0.0, 0.64, -0.25);
    this.camBlend = 0; // 1 = awake (zoomed into CRT), 0 = sleep (full desk)
    this.targetCamBlend = 0;

    // Raycasting & interactive handles
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.interactive = {
      screen: [],
      lamp: [],
      globe: [],
      dog: [],
    };
    this.hoveredTarget = null;

    // Globe & Lamp drag state
    this.globePivot = null;
    this.globeDragging = false;
    this.globeLastX = 0;
    this.globeVelY = 0;
    this.globeTickAccum = 0;

    this.lampGroup = null;
    this.lampBulbMesh = null;
    this.lampSpotTargetObj = null;
    this.lampDragging = false;
    this.lampDragMoved = false;
    this.lampStartX = 0;
    this.lampLastX = 0;

    // Animated refs
    this.dogMixer = null;
    this.dogActions = {};
    this.dogWagTimer = 0;
    this.clockHands = { hour: null, minute: null, second: null };
    this.lampBulbMats = [];
    this.lampSpot = null;
    this.crtPointLight = null;
    this.crtScreenMat = null;
    this.crtGlowTex = null;

    // Live nsakura cherry-blossom screensaver renderer on the 3D CRT monitor
    this.screensaver = new NsakuraScreensaver(256, 192);
    this.screensaver.setTheme(initialTheme);
    this.screensaverTex = makeCanvasTex(this.screensaver.canvas);
    this.screensaverTex.minFilter = THREE.NearestFilter;
    this.screensaverTex.magFilter = THREE.NearestFilter;
    this.screensaverTex.generateMipmaps = false;

    this._initRendererAndScene();
    this._buildRoomAndDesk();
    this._buildLighting();
    this._buildCorkboardAndFrames();
    this._buildPassportAndCoaster();
    this._buildContactShadows();
    this._bindEvents();

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.rafId = null;

    this.readyPromise = this._loadAllModels().then(() => {
      this._applyLightingTargets(true);
      this._applyThemeTo3D(this.theme);
      this.onReady?.();
    });

    this._startLoop();
  }

  _initRendererAndScene() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', 'Interactive 3D retro office desk');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe6d4b8);
    this.scene.fog = new THREE.FogExp2(0xe8d5b8, 0.042);

    // Subtle studio environment reflections for brass, glass & ABS sheen
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(35, w / h, 0.05, 35);
    this.camera.position.copy(this.sleepCamPos);
    this.camera.lookAt(this.sleepCamTarget);

    // Clean razor-sharp foreground rendering with subtle warm edge vignette (NO full-screen Bokeh blur!)
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.vignetteGrainPass = new ShaderPass(VignetteGrainShader);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.vignetteGrainPass);
    this.composer.addPass(this.outputPass);

    this.texLoader = new THREE.TextureLoader();
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./draco/');
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  _loadTex(url, colorSpace = THREE.SRGBColorSpace, repeat = null) {
    const t = this.texLoader.load(url);
    t.colorSpace = colorSpace;
    t.anisotropy = 8;
    if (repeat) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
    }
    return t;
  }

  _buildRoomAndDesk() {
    // Rich mahogany / rosewood desk top (PBR Poly Haven rosewood_veneer1)
    const woodDiff = this._loadTex('./textures/rosewood_veneer1/Diffuse.jpg', THREE.SRGBColorSpace, [2.6, 1.4]);
    const woodNor = this._loadTex('./textures/rosewood_veneer1/nor_gl.jpg', THREE.NoColorSpace, [2.6, 1.4]);
    const woodRough = this._loadTex('./textures/rosewood_veneer1/Rough.jpg', THREE.NoColorSpace, [2.6, 1.4]);

    const deskMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x5c2410), // deep rich mahogany matching reference 1:1
      map: woodDiff,
      normalMap: woodNor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: woodRough,
      roughness: 0.36,
      metalness: 0.06,
    });

    const deskGeo = new RoundedBoxGeometry(5.6, 0.14, 2.65, 4, 0.025);
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.position.set(0, -0.07, -0.02);
    desk.receiveShadow = true;
    desk.castShadow = true;
    this.scene.add(desk);

    // Front apron rail beneath desktop
    const apronMat = deskMat.clone();
    apronMat.color = new THREE.Color(0x5c301e);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.52, 2.1), apronMat);
    apron.position.set(0, -0.4, -0.08);
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Clean mahogany desk without big dark desk-mat slab (matching reference 1:1)

    // Sunlit warm olive-beige plaster back wall (baked subtle mottling + soft edge vignette, zero orange cast)
    const wallTex = makeCanvasTex(createWallTexture());
    this.wallMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xcabca2),
      map: wallTex,
      roughness: 0.94,
      metalness: 0.0,
    });

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(14, 7.5), this.wallMat);
    backWall.position.set(0, 2.2, -1.26);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    // Subtle side walls so fog/reflections wrap naturally
    const sideWallGeo = new THREE.PlaneGeometry(8, 7.5);
    const leftWall = new THREE.Mesh(sideWallGeo, this.wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-3.8, 2.2, 0.8);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, this.wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(3.8, 2.2, 0.8);
    rightWall.receiveShadow = true;
    this.scene.add(rightWall);
  }

  _buildLighting() {
    // Golden-hour sunlit Hemisphere fill (darker ambient so sunlight shadows hit with deep contrast!)
    this.hemiLight = new THREE.HemisphereLight(0xffd996, 0x1e0d04, 0.11);
    this.scene.add(this.hemiLight);

    // Primary golden-hour Directional sunlight from top-right casting crisp prop shadows & blind bands
    this.sunLight = new THREE.DirectionalLight(0xffb04a, 6.8);
    this.sunLight.position.set(4.2, 4.3, 3.1);
    this.sunLight.target.position.set(-0.25, 0.3, -0.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 12;
    this.sunLight.shadow.camera.left = -2.8;
    this.sunLight.shadow.camera.right = 2.8;
    this.sunLight.shadow.camera.top = 2.8;
    this.sunLight.shadow.camera.bottom = -1.8;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.008;
    this.sunLight.shadow.radius = 5.8;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool sky bounce fill from front-left (very low so shadow side stays moody & dark)
    this.fillLight = new THREE.DirectionalLight(0xd7e7ff, 0.03);
    this.fillLight.position.set(-3.2, 2.2, 2.8);
    this.scene.add(this.fillLight);

    // Physical window-blinds / slat gobo shadow caster (wide soft golden-hour bands)
    this.blindsGroup = new THREE.Group();
    const slatMat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
    const slatCount = 7;
    for (let i = 0; i < slatCount; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.145, 0.04), slatMat);
      slat.position.y = (i - (slatCount - 1) / 2) * 0.42;
      slat.rotation.x = 0.22;
      slat.castShadow = true;
      slat.receiveShadow = false;
      this.blindsGroup.add(slat);
    }
    // Vertical window mullion bar splitting the blind shadow authentically
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.6, 0.08), slatMat);
    mullion.position.set(-0.2, 0, 0.02);
    mullion.castShadow = true;
    this.blindsGroup.add(mullion);

    // Side window-frame wall blocker keeping direct sunrays off the window-side wall/left edge (ambient light only!)
    const windowSideWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.0, 0.08), slatMat);
    windowSideWall.position.set(-3.35, 0.2, 0.04);
    windowSideWall.castShadow = true;
    this.blindsGroup.add(windowSideWall);

    // Place gobo closer to sun so broad soft diagonal slats fall across wall & desk
    this.blindsGroup.position.set(2.65, 2.85, 1.85);
    this.blindsGroup.lookAt(this.sunLight.target.position);
    this.blindsGroup.rotateZ(-0.22);
    this.scene.add(this.blindsGroup);

    // Interactive Desk Lamp SpotLight (bright warm golden pool across left desk!)
    this.lampSpot = new THREE.SpotLight(0xffcb75, 28.0, 8.0, Math.PI * 0.42, 0.58, 1.2);
    this.lampSpot.position.set(-0.92, 0.78, 0.06);
    this.lampSpot.target.position.set(-1.04, 0.0, 0.34);
    this.lampSpot.castShadow = true;
    this.lampSpot.shadow.mapSize.set(1024, 1024);
    this.lampSpot.shadow.camera.near = 0.15;
    this.lampSpot.shadow.camera.far = 4.5;
    this.lampSpot.shadow.bias = -0.0003;
    this.lampSpot.shadow.normalBias = 0.01;
    this.lampSpot.shadow.radius = 2.8;
    this.scene.add(this.lampSpot);
    this.scene.add(this.lampSpot.target);

    // Local warm incandescent bulb bounce right inside the lamp shade mouth
    this.lampGlowLight = new THREE.PointLight(0xffd288, 3.0, 4.2, 1.4);
    this.lampGlowLight.position.set(-0.92, 0.62, 0.06);
    this.scene.add(this.lampGlowLight);

    // Wide soft warm bounce light merging the lamp pool into the center desk & background wall
    this.lampBounceLight = new THREE.PointLight(0xffcc7e, 2.4, 5.4, 1.35);
    this.lampBounceLight.position.set(-0.52, 0.56, -0.24);
    this.scene.add(this.lampBounceLight);

    // CRT Screen colored PointLight casting live phosphor glow onto keyboard & mouse
    this.crtPointLight = new THREE.PointLight(this.theme.crt.pointLight, 0.9, 3.2, 1.75);
    this.crtPointLight.position.set(-0.02, 0.56, 0.34);
    this.scene.add(this.crtPointLight);
  }

  _buildCorkboardAndFrames() {
    // Wide Center Corkboard with pre-blurred wood border so ONLY background wall is softly out of focus
    const boardGroup = new THREE.Group();
    const corkW = 2.28;
    const corkH = 1.06;

    const corkCanvas = createCorkboardTexture();
    const corkTex = makeCanvasTex(corkCanvas);
    const corkFace = new THREE.Mesh(
      new THREE.PlaneGeometry(corkW, corkH),
      new THREE.MeshStandardMaterial({ map: corkTex, roughness: 0.92, metalness: 0 })
    );
    corkFace.position.z = 0.015;
    corkFace.receiveShadow = true;
    boardGroup.add(corkFace);

    boardGroup.position.set(-0.06, 1.26, -1.24);
    this.scene.add(boardGroup);
  }

  _buildPassportAndCoaster() {
    // Square dark floppy-disk style coaster beneath the ceramic mug on right desk
    const coasterGroup = new THREE.Group();
    const coasterBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.014, 0.24, 2, 0.004),
      new THREE.MeshStandardMaterial({ color: 0x202736, roughness: 0.78, metalness: 0.06 })
    );
    coasterBase.position.y = 0.007;
    coasterBase.receiveShadow = true;
    coasterBase.castShadow = true;
    const coasterLabel = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.003, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.85 })
    );
    coasterLabel.position.set(0, 0.014, 0.04);
    coasterGroup.add(coasterBase, coasterLabel);
    coasterGroup.position.set(1.56, 0, 0.24);
    coasterGroup.rotation.y = 0.12;
    this.scene.add(coasterGroup);

    // Out-of-Office Navy Leather Passport lying near front-right
    const passGroup = new THREE.Group();
    const pages = new THREE.Mesh(
      new RoundedBoxGeometry(0.185, 0.018, 0.255, 2, 0.003),
      new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.9 })
    );
    pages.position.set(0.004, 0.009, 0);
    pages.castShadow = true;
    pages.receiveShadow = true;

    const coverTex = makeCanvasTex(createPassportCoverTexture());
    const navyMat = new THREE.MeshStandardMaterial({ color: 0x1b2b4a, roughness: 0.62, metalness: 0.06 });
    const coverTopMat = new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.56, metalness: 0.14 });
    const cover = new THREE.Mesh(new RoundedBoxGeometry(0.194, 0.006, 0.264, 2, 0.002), [
      navyMat,
      navyMat,
      coverTopMat,
      navyMat,
      navyMat,
      navyMat,
    ]);
    cover.position.y = 0.02;
    cover.castShadow = true;
    cover.receiveShadow = true;

    const bottomCover = new THREE.Mesh(new RoundedBoxGeometry(0.194, 0.005, 0.264, 2, 0.002), navyMat);
    bottomCover.position.y = 0.0025;
    bottomCover.receiveShadow = true;

    passGroup.add(bottomCover, pages, cover);
    passGroup.position.set(1.36, 0, 0.58);
    passGroup.rotation.y = 0.28;
    this.scene.add(passGroup);

    // Classic round dark sunglasses on left foreground (matching reference 1:1)
    const shades = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.35, metalness: 0.45 });
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.12, metalness: 0.2 });
    const rimGeo = new THREE.TorusGeometry(0.046, 0.006, 10, 24);
    const lensGeo = new THREE.CircleGeometry(0.044, 24);
    const leftRim = new THREE.Mesh(rimGeo, frameMat);
    leftRim.position.set(-0.056, 0.01, 0);
    leftRim.rotation.x = -Math.PI / 2;
    const rightRim = new THREE.Mesh(rimGeo, frameMat);
    rightRim.position.set(0.056, 0.01, 0);
    rightRim.rotation.x = -Math.PI / 2;
    const leftLens = new THREE.Mesh(lensGeo, lensMat);
    leftLens.position.set(-0.056, 0.011, 0);
    leftLens.rotation.x = -Math.PI / 2;
    const rightLens = new THREE.Mesh(lensGeo, lensMat);
    rightLens.position.set(0.056, 0.011, 0);
    rightLens.rotation.x = -Math.PI / 2;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.006, 0.006), frameMat);
    bridge.position.set(0, 0.012, -0.008);
    shades.add(leftRim, rightRim, leftLens, rightLens, bridge);
    shades.traverse((m) => (m.castShadow = true));
    shades.scale.setScalar(1.22);
    shades.position.set(-1.42, 0, 0.36);
    shades.rotation.y = 0.24;
    this.scene.add(shades);
  }

  _buildContactShadows() {
    // Soft ambient-occlusion contact shadows directly under every desk prop for grounded photorealism
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(6, 2, 0, 0.72)');
    g.addColorStop(0.5, 'rgba(10, 4, 0, 0.34)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = makeCanvasTex(c);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const addShadow = (x, z, w, d, rot = 0, opacity = 0.85) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat.clone());
      m.material.opacity = opacity;
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rot;
      m.position.set(x, 0.0025, z);
      this.scene.add(m);
    };
    addShadow(-0.02, -0.14, 1.48, 0.78, 0, 0.90); // Macintosh body
    addShadow(-0.02, 0.32, 1.18, 0.40, 0, 0.72);  // Keyboard
    addShadow(0.79, 0.28, 0.26, 0.34, 0, 0.65);   // Mouse
    addShadow(-1.18, -0.22, 0.78, 0.34, 0.14, 0.82); // Suitcase
    addShadow(-0.84, -0.18, 0.32, 0.32, 0, 0.76); // Lamp base
    addShadow(-1.26, 0.26, 0.34, 0.24, 0.24, 0.80);  // Desk flip calendar
    addShadow(-1.42, 0.36, 0.24, 0.12, 0.24, 0.60); // Sunglasses
    addShadow(-1.18, 0.48, 0.42, 0.08, 0, 0.52);  // Yellow pencil
    addShadow(0.92, -0.08, 0.42, 0.42, 0, 0.82);  // Globe pedestal
    addShadow(1.62, -0.42, 0.42, 0.42, 0, 0.85);  // Snake plant pot
    addShadow(1.56, 0.24, 0.36, 0.36, 0.12, 0.78); // Coaster & mug
    addShadow(1.36, 0.58, 0.32, 0.38, 0.28, 0.68); // Passport
  }

  async _loadAllModels() {
    const loadGltf = (url) =>
      new Promise((resolve, reject) => {
        this.gltfLoader.load(url, resolve, undefined, reject);
      });

    const results = await Promise.allSettled([
      loadGltf('./models/macintosh-classic.glb'),
      loadGltf('./models/ph/desk_lamp_arm_01/desk_lamp_arm_01.gltf'),
      loadGltf('./models/globe.glb'),
      loadGltf('./models/dachshund.glb'),
      loadGltf('./models/santa-hat.glb'),
      loadGltf('./models/ph/vintage_suitcase/vintage_suitcase.gltf'),
      loadGltf('./models/snake-plant.glb'),
      loadGltf('./models/colored-pencils.glb'),
      loadGltf('./models/pencil.glb'),
      loadGltf('./models/ph/wall_clock/wall_clock.gltf'),
      loadGltf('./models/ph/hanging_picture_frame_01/hanging_picture_frame_01.gltf'),
      loadGltf('./models/ph/hanging_picture_frame_02/hanging_picture_frame_02.gltf'),
    ]);

    const val = (i) => (results[i].status === 'fulfilled' ? results[i].value : null);

    if (val(0)) this._setupMacintosh(val(0).scene);
    if (val(1)) this._setupDeskLamp(val(1).scene);
    if (val(2)) this._setupGlobe(val(2).scene);
    this._setupDeskCalendar();
    if (val(5)) this._setupSuitcase(val(5).scene);
    if (val(6)) this._setupSnakePlant(val(6).scene);
    if (val(7)) this._setupPencilCup(val(7).scene);
    if (val(8)) this._setupYellowPencil(val(8).scene);
    if (val(9)) this._setupWallClock(val(9).scene);
    if (val(10)) this._setupFramedPrint(val(10).scene, 1);
    if (val(11)) this._setupFramedPrint(val(11).scene, 2);

    // Log any failed model silently for debug visibility
    results.forEach((r, idx) => {
      if (r.status === 'rejected') {
        console.warn('Model load failed index', idx, r.reason);
      }
    });
  }

  _setupMacintosh(root) {
    const grainTex = makeCanvasTex(createPlasticGrainTexture(), {
      colorSpace: THREE.NoColorSpace,
      repeat: [3, 3],
    });

    const macGroup = new THREE.Group();
    macGroup.add(root);

    // Normalize orientation & hero scale (~0.92m tall Macintosh Classic)
    fitToHeight(macGroup, 0.92);
    macGroup.updateMatrixWorld(true);
    const fullBox = new THREE.Box3().setFromObject(macGroup);
    const cx = (fullBox.min.x + fullBox.max.x) / 2;
    const cz = (fullBox.min.z + fullBox.max.z) / 2;
    macGroup.position.set(-0.02 - cx, 0, -0.06 - cz);
    groundObject(macGroup, 0);

    // Detect if screen faces +Z or -Z by checking keyboard position relative to monitor
    let monitorMesh = null;
    let kbMesh = null;
    let faceMesh = null;
    const tempBox = new THREE.Box3();
    const monitorCenter = new THREE.Vector3();
    const kbCenter = new THREE.Vector3();

    root.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const nm = (child.name || '').toLowerCase();
      if (nm.includes('monitor_and_body')) monitorMesh = child;
      if (nm.includes('keyboard')) kbMesh = child;
      if (nm === 'face' || (child.material && String(child.material.name).includes('screen'))) {
        if (!faceMesh) faceMesh = child;
      }
    });

    if (monitorMesh && kbMesh) {
      tempBox.setFromObject(monitorMesh).getCenter(monitorCenter);
      tempBox.setFromObject(kbMesh).getCenter(kbCenter);
      // If keyboard is behind monitor along -Z, rotate 180deg around Y so front faces +Z camera
      if (kbCenter.z < monitorCenter.z) {
        root.rotation.y += Math.PI;
        macGroup.updateMatrixWorld(true);
      }
    }

    // Hide low-poly GLB mesh faces so we keep GLTFLoader asset & replace with crisp 1:1 beveled Macintosh CRT shell
    root.visible = false;

    const beigeMat = new THREE.MeshStandardMaterial({
      color: 0xbcae93,
      bumpMap: grainTex,
      bumpScale: 0.0028,
      roughnessMap: grainTex,
      roughness: 0.56,
      metalness: 0.03,
    });
    const beigeDarkMat = new THREE.MeshStandardMaterial({
      color: 0x9c8e74,
      bumpMap: grainTex,
      bumpScale: 0.0024,
      roughness: 0.62,
      metalness: 0.03,
    });
    const keycapMat = new THREE.MeshStandardMaterial({
      color: 0xe3dac9,
      roughness: 0.48,
      metalness: 0.02,
    });

    const macHero = new THREE.Group();
    macHero.scale.set(1.12, 1.09, 1.06);

    // Main CRT monitor housing (1.02m W x 0.94m H x 0.52m D) with smooth bevels
    const monW = 1.02;
    const monH = 0.94;
    const monD = 0.52;
    const bodyMesh = new THREE.Mesh(new RoundedBoxGeometry(monW, monH, monD, 5, 0.028), beigeMat);
    bodyMesh.position.set(0, monH / 2 + 0.06, -0.14);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    macHero.add(bodyMesh);

    // Tapered pedestal base beneath monitor
    const baseMesh = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.075, 0.44, 3, 0.015), beigeDarkMat);
    baseMesh.position.set(0, 0.0375, -0.14);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    macHero.add(baseMesh);

    // Recessed CRT screen opening (upper 60% of monitor front)
    const scrW = 0.78;
    const scrH = 0.56;
    const scrX = 0;
    const scrY = 0.64;
    const scrZ = 0.125;

    const liveScreenGeo = new THREE.PlaneGeometry(scrW, scrH);
    const liveScreenMat = new THREE.MeshStandardMaterial({
      color: 0x161a20,
      map: this.screensaverTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.screensaverTex,
      emissiveIntensity: 0.96,
      roughness: 0.86,
      metalness: 0.0,
    });
    this.crtScreenMat = liveScreenMat;
    const liveScreen = new THREE.Mesh(liveScreenGeo, liveScreenMat);
    liveScreen.position.set(scrX, scrY, scrZ);
    macHero.add(liveScreen);
    this.interactive.screen.push(liveScreen, bodyMesh);

    // 4 Sloped cream-beige bezel walls framing the recessed CRT screen
    const bezelDepth = 0.045;
    const bezelThick = 0.04;
    const bTop = new THREE.Mesh(new RoundedBoxGeometry(scrW + bezelThick * 2, bezelThick, bezelDepth, 2, 0.008), beigeDarkMat);
    bTop.position.set(scrX, scrY + scrH / 2 + bezelThick / 2 - 0.004, scrZ + 0.004);
    bTop.rotation.x = 0.25;
    const bBot = new THREE.Mesh(new RoundedBoxGeometry(scrW + bezelThick * 2, bezelThick, bezelDepth, 2, 0.008), beigeMat);
    bBot.position.set(scrX, scrY - scrH / 2 - bezelThick / 2 + 0.004, scrZ + 0.004);
    bBot.rotation.x = -0.25;
    const bLeft = new THREE.Mesh(new RoundedBoxGeometry(bezelThick, scrH + bezelThick, bezelDepth, 2, 0.008), beigeDarkMat);
    bLeft.position.set(scrX - scrW / 2 - bezelThick / 2 + 0.004, scrY, scrZ + 0.004);
    bLeft.rotation.y = -0.25;
    const bRight = new THREE.Mesh(new RoundedBoxGeometry(bezelThick, scrH + bezelThick, bezelDepth, 2, 0.008), beigeDarkMat);
    bRight.position.set(scrX + scrW / 2 + bezelThick / 2 - 0.004, scrY, scrZ + 0.004);
    bRight.rotation.y = 0.25;
    macHero.add(bTop, bBot, bLeft, bRight);

    // Floppy drive slot + power LED on lower-right chin
    const floppySlot = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.016, 0.016),
      new THREE.MeshStandardMaterial({ color: 0x1e1d1a, roughness: 0.88 })
    );
    floppySlot.position.set(0.24, 0.16, 0.12);
    macHero.add(floppySlot);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x3ef06b,
      emissive: 0x3ef06b,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.010, 0.012), ledMat);
    led.position.set(0.41, 0.11, 0.12);
    macHero.add(led);
    this.crtLedMat = ledMat;

    // 5 crisp, readable angled CanvasTexture sticky notes across the warm beige lower chin
    const chinZ = 0.128;
    const notes = [
      { text: 'Out of\noffice!', bg: '#8ec7ff', acc: '#3c77b8', x: -0.37, y: 0.255, rz: 0.08, s: 0.088 },
      { text: 'AFK\n(on a beach)', bg: '#ff96b2', acc: '#c94c6e', x: -0.04, y: 0.245, rz: -0.07, s: 0.090 },
      { text: 'OOO', bg: '#7398ff', acc: '#3554b8', x: 0.14, y: 0.248, rz: 0.05, s: 0.078 },
      { text: 'BRB!', bg: '#ffe668', acc: '#c9a628', x: 0.35, y: 0.255, rz: -0.10, s: 0.092 },
      { text: 'DO NOT\nDISTURB', bg: '#f4efe6', acc: '#b83c32', x: -0.05, y: 0.122, rz: 0.02, s: 0.084 },
    ];
    notes.forEach((n) => {
      const tex = makeCanvasTex(createStickyNoteTexture(n.text, n.bg, n.acc));
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(n.s, n.s * 0.88),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, side: THREE.DoubleSide })
      );
      mesh.position.set(n.x, n.y, chinZ);
      mesh.rotation.z = n.rz;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      macHero.add(mesh);
    });

    // Subtle dark "OOO" debossed wordmark on lower-left beige chin
    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 256;
    badgeCanvas.height = 64;
    const bctx = badgeCanvas.getContext('2d');
    bctx.fillStyle = '#332f2a';
    bctx.font = 'bold 42px "Jersey 20", sans-serif';
    bctx.textBaseline = 'middle';
    bctx.fillText('OOO·OS', 16, 34);
    const badgeTex = makeCanvasTex(badgeCanvas);
    const badgeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.045),
      new THREE.MeshStandardMaterial({ map: badgeTex, transparent: true, roughness: 0.7 })
    );
    badgeMesh.position.set(-0.33, 0.138, chinZ);
    macHero.add(badgeMesh);

    // Custom retro 3D mechanical keyboard (dark switch plate + cream alphas + grey modifiers + red Esc!)
    const kbGroup = new THREE.Group();
    const kbCase = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.052, 0.34, 3, 0.012), beigeMat);
    kbCase.position.set(0, 0.026, 0.34);
    kbCase.rotation.x = 0.09;
    kbCase.castShadow = true;
    kbCase.receiveShadow = true;
    kbGroup.add(kbCase);

    const kbPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.99, 0.012, 0.285),
      new THREE.MeshStandardMaterial({ color: 0x26221f, roughness: 0.78, metalness: 0.14 })
    );
    kbPlate.position.set(0, 0.050, 0.34);
    kbPlate.rotation.x = 0.09;
    kbGroup.add(kbPlate);

    const modMat = new THREE.MeshStandardMaterial({ color: 0x8d887e, roughness: 0.50, metalness: 0.04 });
    const escMat = new THREE.MeshStandardMaterial({ color: 0xc94932, roughness: 0.44, metalness: 0.04 });
    const alphaGeos = [];
    const modGeos = [];
    const escGeos = [];

    for (let r = 0; r < 5; r++) {
      const cols = r === 4 ? 8 : 14;
      for (let c = 0; c < cols; c++) {
        const kw = r === 4 && c === 3 ? 0.30 : 0.056;
        const kx = r === 4 ? (c - 3.5) * 0.115 : (c - 6.5) * 0.068;
        const kz = 0.23 + r * 0.054;
        const ky = 0.062 - r * 0.0046;
        const kg = new RoundedBoxGeometry(kw, 0.028, 0.041, 2, 0.005);
        kg.rotateX(0.09);
        kg.translate(kx, ky, kz);

        if (r === 0 && c === 0) {
          escGeos.push(kg);
        } else if (c === 0 || c === cols - 1 || (r === 4 && c !== 3)) {
          modGeos.push(kg);
        } else {
          alphaGeos.push(kg);
        }
      }
    }
    const alphaMesh = new THREE.Mesh(mergeGeometries(alphaGeos, false), keycapMat);
    alphaMesh.castShadow = true;
    alphaMesh.receiveShadow = true;
    const modMesh = new THREE.Mesh(mergeGeometries(modGeos, false), modMat);
    modMesh.castShadow = true;
    modMesh.receiveShadow = true;
    const escMesh = new THREE.Mesh(mergeGeometries(escGeos, false), escMat);
    escMesh.castShadow = true;
    escMesh.receiveShadow = true;
    kbGroup.add(alphaMesh, modMesh, escMesh);
    macHero.add(kbGroup);

    // Smooth single-button rounded retro mouse on right
    const mouseGroup = new THREE.Group();
    const mouseBody = new THREE.Mesh(new RoundedBoxGeometry(0.145, 0.046, 0.21, 4, 0.018), beigeMat);
    mouseBody.position.set(0.74, 0.023, 0.36);
    mouseBody.castShadow = true;
    mouseBody.receiveShadow = true;
    const mouseBtn = new THREE.Mesh(new RoundedBoxGeometry(0.125, 0.016, 0.08, 2, 0.006), beigeDarkMat);
    mouseBtn.position.set(0.74, 0.046, 0.30);
    mouseGroup.add(mouseBody, mouseBtn);
    macHero.add(mouseGroup);
    this.interactive.screen.push(kbCase, mouseBody);

    // Smooth curved keyboard & mouse cables
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xd9d0be, roughness: 0.72 });
    const kbCable = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.28, 0.014, 0.20),
          new THREE.Vector3(-0.34, 0.012, 0.11),
          new THREE.Vector3(-0.20, 0.025, 0.05),
        ]),
        18,
        0.009,
        8,
        false
      ),
      cableMat
    );
    kbCable.castShadow = true;
    const mouseCable = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.74, 0.014, 0.26),
          new THREE.Vector3(0.66, 0.012, 0.12),
          new THREE.Vector3(0.36, 0.03, 0.04),
        ]),
        18,
        0.009,
        8,
        false
      ),
      cableMat
    );
    mouseCable.castShadow = true;
    macHero.add(kbCable, mouseCable);

    this.scene.add(macHero);

    // Position CRT PointLight right in front of the live screen to bathe the keyboard & mouse
    this.crtPointLight.position.set(scrX, scrY - 0.04, scrZ + 0.36);

    // Compute exact Awake (zoomed-in) camera framing locked tightly onto the CRT face
    this.awakeCamTarget.set(scrX, scrY, scrZ);
    this.awakeCamPos.set(scrX, scrY + 0.01, scrZ + scrH * 1.15);
  }

  _setupDeskLamp(root) {
    const lampGroup = new THREE.Group();
    lampGroup.add(root);
    fitToHeight(lampGroup, 0.94);

    // Rotate shade FORWARD-LEFT toward camera & dachshund (-sin(140°)=-0.64 X, -cos(140°)=+0.77 Z)
    lampGroup.rotation.y = Math.PI * 0.78;
    lampGroup.position.set(-0.84, 0, -0.18);
    groundObject(lampGroup, 0);

    // Solid brushed-silver circular desk base resting flush beneath the clamp arm (never floating!)
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.122, 0.018, 28),
      new THREE.MeshStandardMaterial({ color: 0xbac0c8, roughness: 0.28, metalness: 0.85 })
    );
    baseDisc.position.set(-0.84, 0.009, -0.18);
    baseDisc.castShadow = true;
    baseDisc.receiveShadow = true;
    this.scene.add(baseDisc);

    lampGroup.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const nextMats = mats.map((m) => {
        const mn = (m?.name || '').toLowerCase();
        if (mn.includes('light')) {
          const bulb = m.clone();
          bulb.color = new THREE.Color(0xfff1c9);
          bulb.emissive = new THREE.Color(0xffd27a);
          bulb.emissiveIntensity = 4.2;
          this.lampBulbMats.push(bulb);
          this.lampBulbMesh = child;
          return bulb;
        }
        // Silver articulated metal arm + matte black dome shade via local coordinate split
        const armMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.34,
          metalness: 0.82,
        });
        armMat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vLampPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampPos = position;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vLampPos;')
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              // Local dome shade sits around (-0.005, 0.69, -0.17); arm & clamp are brushed silver
              float isShade = smoothstep(-0.04, -0.10, vLampPos.z) * smoothstep(0.55, 0.62, vLampPos.y);
              vec3 silverMetal = vec3(0.76, 0.78, 0.81);
              vec3 blackShade = vec3(0.055, 0.06, 0.07);
              diffuseColor.rgb *= mix(silverMetal, blackShade, isShade);`
            )
            .replace(
              '#include <metalnessmap_fragment>',
              `#include <metalnessmap_fragment>
              float shadeMaskM = smoothstep(-0.04, -0.10, vLampPos.z) * smoothstep(0.55, 0.62, vLampPos.y);
              metalnessFactor = mix(0.86, 0.14, shadeMaskM);`
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
              float shadeMaskR = smoothstep(-0.04, -0.10, vLampPos.z) * smoothstep(0.55, 0.62, vLampPos.y);
              roughnessFactor = mix(0.26, 0.52, shadeMaskR);`
            );
        };
        return armMat;
      });
      child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
      this.interactive.lamp.push(child);
    });

    this.scene.add(lampGroup);

    // Exact local position of bulb mesh prim 1 (min=[-0.037,0.649,-0.212], max=[0.028,0.742,-0.141])
    // Attached directly to `root` so it moves & rotates 100% locked inside the black cone shade!
    const bulbSphereMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: new THREE.Color(0xffe8b0),
      emissiveIntensity: 5.5,
      roughness: 0.2,
    });
    const bulbSphere = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 16), bulbSphereMat);
    bulbSphere.position.set(-0.0047, 0.652, -0.177);
    root.add(bulbSphere);
    this.lampBulbMats.push(bulbSphereMat);
    this.lampBulbMesh = bulbSphere;

    const spotTargetWorld = new THREE.Vector3(-1.04, 0.0, 0.34);
    const spotTargetObj = new THREE.Object3D();
    spotTargetObj.position.copy(lampGroup.worldToLocal(spotTargetWorld));
    lampGroup.add(spotTargetObj);
    this.lampSpotTargetObj = spotTargetObj;
    this.lampGroup = lampGroup;

    this._syncLampSpotlight();
  }

  _syncLampSpotlight() {
    if (!this.lampGroup || !this.lampSpotTargetObj) return;
    this.lampGroup.updateMatrixWorld(true);
    this.lampSpotTargetObj.getWorldPosition(this.lampSpot.target.position);
    if (this.lampBulbMesh) {
      const bulbPos = new THREE.Vector3();
      this.lampBulbMesh.getWorldPosition(bulbPos);
      // Offset emitter slightly out the open bottom mouth of the cone shade so shade mesh never blocks the light rays!
      const dir = this.lampSpot.target.position.clone().sub(bulbPos).normalize();
      this.lampSpot.position.copy(bulbPos).addScaledVector(dir, 0.14);
      if (this.lampGlowLight) {
        this.lampGlowLight.position.copy(bulbPos).addScaledVector(dir, 0.06);
      }
    }
  }

  _setupGlobe(_root) {
    // Pure Three.js smaller classic globe on tall gleaming golden-brass meridian stand (matching reference 1:1)
    const globeGroup = new THREE.Group();
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a442,
      roughness: 0.24,
      metalness: 0.88,
    });

    // Turned circular brass pedestal base
    const basePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.135, 0.0),
      new THREE.Vector2(0.132, 0.016),
      new THREE.Vector2(0.105, 0.032),
      new THREE.Vector2(0.038, 0.052),
      new THREE.Vector2(0.022, 0.072),
      new THREE.Vector2(0.016, 0.185),
      new THREE.Vector2(0.0, 0.185),
    ];
    const standBase = new THREE.Mesh(new THREE.LatheGeometry(basePts, 32), brassMat);
    standBase.castShadow = true;
    standBase.receiveShadow = true;
    globeGroup.add(standBase);

    // Tilted holder (brass C-arm meridian arc + spinning Earth sphere)
    const sphereR = 0.235;
    const sphereCenterY = 0.425;
    const tiltGroup = new THREE.Group();
    tiltGroup.position.set(0, sphereCenterY, 0);
    tiltGroup.rotation.z = -0.36; // Classic 23° axial tilt

    // Half-arc brass meridian ring cradling the globe on its right/back side
    const arcGeo = new THREE.TorusGeometry(sphereR + 0.024, 0.011, 14, 48, Math.PI * 1.12);
    const meridianArc = new THREE.Mesh(arcGeo, brassMat);
    meridianArc.rotation.z = -Math.PI * 0.56;
    meridianArc.castShadow = true;
    meridianArc.receiveShadow = true;
    tiltGroup.add(meridianArc);

    // Top & bottom brass pole caps
    const capGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.022, 16);
    const topCap = new THREE.Mesh(capGeo, brassMat);
    topCap.position.y = sphereR + 0.018;
    const botCap = topCap.clone();
    botCap.position.y = -(sphereR + 0.018);
    tiltGroup.add(topCap, botCap);

    // Vibrant spinning Earth sphere catching golden-hour sunlight
    const earthDiff = this._loadTex('./textures/earth_atmos.jpg', THREE.SRGBColorSpace);
    const earthSpec = this._loadTex('./textures/earth_specular.jpg', THREE.NoColorSpace);
    const pivot = new THREE.Group();
    const cleanSphere = new THREE.Mesh(
      new THREE.SphereGeometry(sphereR, 48, 32),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: earthDiff,
        roughnessMap: earthSpec,
        roughness: 0.42,
        metalness: 0.05,
        emissiveMap: earthDiff,
        emissive: new THREE.Color(0x6da4cc),
        emissiveIntensity: 0.28,
      })
    );
    cleanSphere.castShadow = true;
    cleanSphere.receiveShadow = true;
    cleanSphere.rotation.y = 2.45;
    pivot.add(cleanSphere);
    tiltGroup.add(pivot);
    globeGroup.add(tiltGroup);

    globeGroup.position.set(0.92, 0, -0.08);
    this.scene.add(globeGroup);

    this.globePivot = pivot;
    this.globeSphere = cleanSphere;
    this.interactive.globe.push(cleanSphere, standBase, meridianArc);
  }

  _setupDeskCalendar() {
    // Pure Three.js A-frame retro desk flip calendar replacing the dog on the left foreground!
    const calGroup = new THREE.Group();
    const standMat = new THREE.MeshStandardMaterial({ color: 0x2c211a, roughness: 0.72, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd0a244, roughness: 0.28, metalness: 0.85 });
    const stackMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.88 });

    // Front & back angled tent stand boards resting flush on desk
    const boardW = 0.24;
    const boardH = 0.28;
    const frontBoard = new THREE.Mesh(new RoundedBoxGeometry(boardW, boardH, 0.012, 2, 0.003), standMat);
    frontBoard.position.set(0, 0.132, 0.044);
    frontBoard.rotation.x = -0.32;
    frontBoard.castShadow = true;
    frontBoard.receiveShadow = true;

    const backBoard = new THREE.Mesh(new RoundedBoxGeometry(boardW, boardH, 0.012, 2, 0.003), standMat);
    backBoard.position.set(0, 0.132, -0.044);
    backBoard.rotation.x = 0.32;
    backBoard.castShadow = true;
    backBoard.receiveShadow = true;

    // Thick cream paper stack mounted to front stand board
    const pageStack = new THREE.Mesh(new RoundedBoxGeometry(0.215, 0.248, 0.018, 2, 0.002), stackMat);
    pageStack.position.set(0, 0.135, 0.056);
    pageStack.rotation.x = -0.32;
    pageStack.castShadow = true;
    pageStack.receiveShadow = true;

    // Crisp live front calendar sheet CanvasTexture
    this.calendarDayOffset = 0;
    const calTex = makeCanvasTex(createDeskCalendarTexture());
    const faceMat = new THREE.MeshStandardMaterial({ map: calTex, roughness: 0.86, metalness: 0.0 });
    const faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.212, 0.245), faceMat);
    faceMesh.position.set(0, 0.138, 0.066);
    faceMesh.rotation.x = -0.32;
    faceMesh.receiveShadow = true;
    this.calendarFaceMat = faceMat;

    // 6 metallic brass spiral binding rings along the top ridge
    const ringGeo = new THREE.TorusGeometry(0.016, 0.0032, 10, 20);
    for (let i = 0; i < 6; i++) {
      const rx = -0.08 + i * 0.032;
      const ring = new THREE.Mesh(ringGeo, brassMat);
      ring.position.set(rx, 0.264, 0.0);
      ring.rotation.y = Math.PI / 2;
      ring.castShadow = true;
      calGroup.add(ring);
    }

    calGroup.add(frontBoard, backBoard, pageStack, faceMesh);
    calGroup.position.set(-1.26, 0, 0.26);
    calGroup.rotation.y = 0.26;
    groundObject(calGroup, 0);

    this.scene.add(calGroup);
    this.interactive.dog.push(frontBoard, backBoard, pageStack, faceMesh);
    this.calendarGroup = calGroup;
  }

  _setupSuitcase(root) {
    // Keep the vintage brown leather suitcase nicely proportioned on far-right desk
    const keep = new THREE.Group();
    const toRemove = [];
    root.traverse((child) => {
      if (child.isMesh) {
        if (child.name.includes('vintage_suitcase_02')) {
          toRemove.push(child);
        } else {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      }
    });
    toRemove.forEach((m) => m.parent?.remove(m));

    keep.add(root);
    // Tint leather warm saddle-cognac brown matching reference 1:1
    keep.traverse((c) => {
      if (c.isMesh && c.material) {
        c.material = c.material.clone();
        c.material.color = new THREE.Color(0xc97b42);
      }
    });
    fitToHeight(keep, 0.56);
    keep.position.set(-1.74, 0, -0.32);
    keep.rotation.y = 0.20;
    groundObject(keep, 0);

    // Attach crisp vintage travel stickers onto front leather face
    keep.updateMatrixWorld(true);
    const sBox = new THREE.Box3().setFromObject(keep);
    const sSize = new THREE.Vector3();
    const sCenter = new THREE.Vector3();
    sBox.getSize(sSize);
    sBox.getCenter(sCenter);

    const stickers = [
      { label: 'FRAGILE', sub: 'HANDLE WITH CARE', bg: '#d9483b', fg: '#fff8ef', style: 'pill', ox: -0.10, oy: 0.08, rz: -0.12 },
      { label: 'ALOHA', sub: 'GRAND HOTEL', bg: '#2f7a57', fg: '#f7f2e4', style: 'round', ox: 0.04, oy: -0.08, rz: 0.08 },
    ];
    stickers.forEach((st) => {
      const tex = makeCanvasTex(createTravelStickerTexture(st.label, st.sub, st.bg, st.fg, st.style));
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(0.16, 0.1),
        new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.65 })
      );
      decal.rotation.y = 0.22;
      decal.rotation.z = st.rz;
      decal.position.set(sCenter.x + st.ox, sCenter.y + st.oy, sBox.max.z + 0.008);
      this.scene.add(decal);
    });

    this.scene.add(keep);
  }

  _setupSnakePlant(root) {
    const plant = new THREE.Group();
    plant.add(root);
    enableShadows(plant, true, true);
    fitToHeight(plant, 0.74);
    plant.position.set(1.62, 0, -0.42);
    plant.rotation.y = -0.35;
    groundObject(plant, 0);
    // Tint lower pot area warm terracotta clay matching reference 1:1
    root.traverse((child) => {
      if (child.isMesh && child.material) {
        const mat = child.material.clone();
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPlantPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlantPos = position;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPlantPos;')
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              float isPot = 1.0 - smoothstep(0.18, 0.24, vPlantPos.y);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.27, 0.14), isPot * 0.85);`
            );
        };
        child.material = mat;
      }
    });
    this.scene.add(plant);
  }

  _setupPencilCup(root) {
    const cup = new THREE.Group();
    cup.add(root);
    enableShadows(cup, true, true);
    fitToHeight(cup, 0.28);
    // Rest flush atop the dark floppy-disk coaster on right desk (1.56, 0.015, 0.24)
    cup.position.set(1.56, 0, 0.24);
    groundObject(cup, 0.015);
    this.scene.add(cup);
  }

  _setupYellowPencil(root) {
    const pencil = new THREE.Group();
    pencil.add(root);
    enableShadows(pencil, true, true);
    pencil.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(pencil);
    const sz = new THREE.Vector3();
    b.getSize(sz);
    const longest = Math.max(sz.x, sz.y, sz.z);
    if (longest > 0) pencil.scale.multiplyScalar(0.34 / longest);
    pencil.position.set(-1.12, 0, 0.54);
    pencil.rotation.y = 0.14;
    groundObject(pencil, 0);
    this.scene.add(pencil);
  }

  _setupWallClock(_root) {
    // Pre-blurred soft-focus round wall clock matching the rest of the background DOF!
    const clockTex = makeCanvasTex(createWallClockTexture());
    const clockPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.32),
      new THREE.MeshStandardMaterial({
        map: clockTex,
        transparent: true,
        roughness: 0.9,
        metalness: 0.0,
        depthWrite: false,
      })
    );
    clockPlane.position.set(1.54, 1.56, -1.242);
    clockPlane.receiveShadow = true;
    this.scene.add(clockPlane);
  }

  _setupFramedPrint(_root, idx) {
    // Pre-blurred portrait print plane (frame baked into texture so ONLY background blurs, foreground stays razor sharp)
    const w = idx === 1 ? 0.45 : 0.40;
    const h = idx === 1 ? 0.60 : 0.54;
    const artCanvas = idx === 1 ? createPrintArtwork1() : createPrintArtwork2();
    const artTex = makeCanvasTex(artCanvas);
    const artPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.88, metalness: 0.0 })
    );
    artPlane.receiveShadow = true;
    artPlane.position.set(idx === 1 ? -1.64 : 1.54, idx === 1 ? 1.30 : 1.04, -1.245);
    this.scene.add(artPlane);
  }

  _updateWallClockHands() {
    const now = new Date();
    const s = now.getSeconds() + now.getMilliseconds() / 1000;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;
    if (this.clockHands.second) this.clockHands.second.rotation.z = -(s / 60) * Math.PI * 2;
    if (this.clockHands.minute) this.clockHands.minute.rotation.z = -(m / 60) * Math.PI * 2;
    if (this.clockHands.hour) this.clockHands.hour.rotation.z = -(h / 12) * Math.PI * 2;
  }

  setMode(mode) {
    this.mode = mode;
    this.targetCamBlend = mode === 'sleep' ? 0 : 1;
  }

  setTheme(theme) {
    this.theme = theme;
    this.screensaver.setTheme(theme);
    this._applyThemeTo3D(theme);
  }

  _applyThemeTo3D(theme) {
    if (this.crtPointLight) {
      this.crtPointLight.color.setHex(theme.crt.pointLight);
    }
    if (this.crtLedMat) {
      this.crtLedMat.color.setHex(theme.crt.pointLight);
      this.crtLedMat.emissive.setHex(theme.crt.pointLight);
    }
    this.screensaver.update(this.elapsed, 0.016, true);
    this.screensaverTex.needsUpdate = true;
  }

  setNight(isNight) {
    this.isNight = !!isNight;
    this._applyLightingTargets(false);
  }

  setLampOn(on) {
    this.lampOn = !!on;
    this._applyLightingTargets(false);
  }

  _applyLightingTargets(immediate = false) {
    // Match official website: blazing sunset key light + darker shadows & window-side shade!
    const targetSun = this.isNight ? 0.62 : 6.8;
    const targetHemi = this.isNight ? 0.12 : 0.11;
    const targetFill = this.isNight ? 0.05 : 0.03;
    const targetEnv = this.isNight ? 0.10 : 0.28;
    const targetLamp = this.lampOn ? (this.isNight ? 34.0 : 28.0) : 0.0;
    const targetLampGlow = this.lampOn ? (this.isNight ? 4.0 : 3.0) : 0.0;
    const targetLampBounce = this.lampOn ? (this.isNight ? 3.2 : 2.4) : 0.0;
    const targetCrt = this.isNight ? 2.6 : 0.9;
    const targetBulb = this.lampOn ? (this.isNight ? 8.5 : 7.5) : 0.0;
    const targetExposure = this.isNight ? 0.96 : 1.08;
    const targetBg = new THREE.Color(this.isNight ? 0x241c12 : 0xb39468);
    const targetWallTint = new THREE.Color(this.isNight ? 0x5c4a34 : 0xdec69e);

    this.lightTargets = {
      sun: targetSun,
      hemi: targetHemi,
      fill: targetFill,
      env: targetEnv,
      lamp: targetLamp,
      lampGlow: targetLampGlow,
      lampBounce: targetLampBounce,
      crt: targetCrt,
      bulb: targetBulb,
      exposure: targetExposure,
      bg: targetBg,
      wallTint: targetWallTint,
    };

    if (immediate) {
      this.sunLight.intensity = targetSun;
      this.hemiLight.intensity = targetHemi;
      this.fillLight.intensity = targetFill;
      this.scene.environmentIntensity = targetEnv;
      this.lampSpot.intensity = targetLamp;
      if (this.lampGlowLight) this.lampGlowLight.intensity = targetLampGlow;
      if (this.lampBounceLight) this.lampBounceLight.intensity = targetLampBounce;
      this.crtPointLight.intensity = targetCrt;
      this.lampBulbMats.forEach((m) => (m.emissiveIntensity = targetBulb));
      this.renderer.toneMappingExposure = targetExposure;
      this.scene.background.copy(targetBg);
      this.scene.fog.color.copy(targetBg);
      this.wallMat.color.copy(targetWallTint);
    }
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    const updateNdc = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const hitGroup = (list) => {
      if (!list.length) return false;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      return this.raycaster.intersectObjects(list, false).length > 0;
    };

    this._onPointerDown = (e) => {
      if (this.mode !== 'sleep' || e.button !== 0) return;
      updateNdc(e);
      if (hitGroup(this.interactive.globe)) {
        this.globeDragging = true;
        this.globeLastX = e.clientX;
        dom.setPointerCapture(e.pointerId);
        dom.style.cursor = 'grabbing';
        this.audio?.unlock();
        return;
      }
      if (hitGroup(this.interactive.lamp)) {
        this.lampDragging = true;
        this.lampDragMoved = false;
        this.lampStartX = e.clientX;
        this.lampLastX = e.clientX;
        dom.setPointerCapture(e.pointerId);
        dom.style.cursor = 'grabbing';
        this.audio?.unlock();
        return;
      }
      if (hitGroup(this.interactive.dog)) {
        this.calendarDayOffset = (this.calendarDayOffset || 0) + 1;
        const d = new Date();
        d.setDate(d.getDate() + this.calendarDayOffset);
        if (this.calendarFaceMat) {
          this.calendarFaceMat.map?.dispose();
          this.calendarFaceMat.map = makeCanvasTex(
            createDeskCalendarTexture(
              d.getDate(),
              d.toLocaleString('en-US', { month: 'short' }),
              d.toLocaleString('en-US', { weekday: 'long' })
            )
          );
          this.calendarFaceMat.needsUpdate = true;
        }
        this.audio?.playClick?.();
        return;
      }
      if (hitGroup(this.interactive.screen)) {
        this.onWakeRequested?.();
      }
    };

    this._onPointerMove = (e) => {
      if (this.mode !== 'sleep') {
        dom.style.cursor = 'default';
        return;
      }
      if (this.globeDragging && this.globePivot) {
        const dx = e.clientX - this.globeLastX;
        this.globeLastX = e.clientX;
        const deltaAngle = dx * 0.012;
        this.globePivot.rotation.y += deltaAngle;
        this.globeVelY = deltaAngle * 55;
        this.globeTickAccum += Math.abs(deltaAngle);
        if (this.globeTickAccum > 0.28) {
          this.globeTickAccum = 0;
          this.audio?.playGlobeTick();
        }
        return;
      }
      if (this.lampDragging && this.lampGroup) {
        const dx = e.clientX - this.lampLastX;
        this.lampLastX = e.clientX;
        if (Math.abs(e.clientX - this.lampStartX) > 4) {
          this.lampDragMoved = true;
        }
        if (this.lampDragMoved) {
          // Rotate lamp smoothly across the full front arc (left, straight forward at Math.PI, right) & sweep SpotLight!
          this.lampGroup.rotation.y = Math.max(0.45, Math.min(Math.PI * 1.65, this.lampGroup.rotation.y + dx * 0.01));
          this._syncLampSpotlight();
        }
        return;
      }
      updateNdc(e);
      if (hitGroup(this.interactive.globe)) {
        this.hoveredTarget = 'globe';
        dom.style.cursor = 'grab';
      } else if (hitGroup(this.interactive.lamp)) {
        this.hoveredTarget = 'lamp';
        dom.style.cursor = 'grab';
      } else if (hitGroup(this.interactive.dog)) {
        this.hoveredTarget = 'dog';
        dom.style.cursor = 'pointer';
      } else if (hitGroup(this.interactive.screen)) {
        this.hoveredTarget = 'screen';
        dom.style.cursor = 'pointer';
      } else {
        this.hoveredTarget = null;
        dom.style.cursor = 'default';
      }
    };

    this._onPointerUp = (e) => {
      if (this.globeDragging) {
        this.globeDragging = false;
        try {
          dom.releasePointerCapture(e.pointerId);
        } catch {}
        dom.style.cursor = 'grab';
      }
      if (this.lampDragging) {
        const wasClick = !this.lampDragMoved;
        this.lampDragging = false;
        try {
          dom.releasePointerCapture(e.pointerId);
        } catch {}
        dom.style.cursor = 'grab';
        if (wasClick) {
          this.lampOn = !this.lampOn;
          this._applyLightingTargets(false);
          this.audio?.playLampSwitch(this.lampOn);
          this.onLampToggled?.(this.lampOn);
        }
      }
    };

    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer?.setSize(w, h);
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
    dom.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('resize', this._onResize);
  }

  triggerDogWag() {
    if (!this.dogActions['wag-tail']) return;
    const wag = this.dogActions['wag-tail'];
    const idle = this.dogActions['idle'];
    wag.reset().fadeIn(0.2).play();
    idle?.fadeOut(0.2);
    this.dogWagTimer = 3.2;
  }

  _startLoop() {
    const tmpPos = new THREE.Vector3();
    const tmpTgt = new THREE.Vector3();

    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsed += dt;

      // Update live Bayer-dithered CRT screensaver texture
      if (this.screensaver.update(this.elapsed, dt)) {
        this.screensaverTex.needsUpdate = true;
      }

      // Smoothly interpolate camera between Sleep (desk) and Awake (CRT face) — deliberate ~1.05s transition
      if (Math.abs(this.camBlend - this.targetCamBlend) > 0.0005) {
        const speed = 0.95;
        if (this.camBlend < this.targetCamBlend) {
          this.camBlend = Math.min(this.targetCamBlend, this.camBlend + dt * speed);
        } else {
          this.camBlend = Math.max(this.targetCamBlend, this.camBlend - dt * speed);
        }
        const e = easeInOutCubic(this.camBlend);
        tmpPos.lerpVectors(this.sleepCamPos, this.awakeCamPos, e);
        tmpTgt.lerpVectors(this.sleepCamTarget, this.awakeCamTarget, e);
        this.camera.position.copy(tmpPos);
        this.camera.lookAt(tmpTgt);
      } else {
        const e = easeInOutCubic(this.camBlend);
        tmpPos.lerpVectors(this.sleepCamPos, this.awakeCamPos, e);
        tmpTgt.lerpVectors(this.sleepCamTarget, this.awakeCamTarget, e);
        this.camera.position.copy(tmpPos);
        this.camera.lookAt(tmpTgt);
      }

      // Globe rotational inertia / momentum decay
      if (this.globePivot && !this.globeDragging) {
        if (Math.abs(this.globeVelY) > 0.01) {
          this.globePivot.rotation.y += this.globeVelY * dt;
          this.globeVelY *= Math.pow(0.93, dt * 60);
        } else {
          this.globeVelY = 0;
        }
      }

      // Dachshund rigged animation update & wag-tail auto-return
      if (this.dogMixer) {
        this.dogMixer.update(dt);
        if (this.dogWagTimer > 0) {
          this.dogWagTimer -= dt;
          if (this.dogWagTimer <= 0 && this.dogActions['idle']) {
            this.dogActions['idle'].reset().fadeIn(0.3).play();
            this.dogActions['wag-tail']?.fadeOut(0.3);
          }
        }
      }

      // Smooth Day/Night & Lamp lighting fades
      if (this.lightTargets) {
        const k = Math.min(1, dt * 5.5);
        const t = this.lightTargets;
        this.sunLight.intensity += (t.sun - this.sunLight.intensity) * k;
        this.hemiLight.intensity += (t.hemi - this.hemiLight.intensity) * k;
        this.fillLight.intensity += (t.fill - this.fillLight.intensity) * k;
        this.scene.environmentIntensity += (t.env - this.scene.environmentIntensity) * k;
        this.lampSpot.intensity += (t.lamp - this.lampSpot.intensity) * k;
        if (this.lampGlowLight) this.lampGlowLight.intensity += (t.lampGlow - this.lampGlowLight.intensity) * k;
        if (this.lampBounceLight) this.lampBounceLight.intensity += (t.lampBounce - this.lampBounceLight.intensity) * k;
        this.crtPointLight.intensity += (t.crt - this.crtPointLight.intensity) * k;
        this.lampBulbMats.forEach((m) => (m.emissiveIntensity += (t.bulb - m.emissiveIntensity) * k));
        this.renderer.toneMappingExposure += (t.exposure - this.renderer.toneMappingExposure) * k;
        this.scene.background.lerp(t.bg, k);
        this.scene.fog.color.lerp(t.bg, k);
        this.wallMat.color.lerp(t.wallTint, k);
      }

      // Wall clock real-time hands
      this._updateWallClockHands();

      // Skip 3D WebGL render while opaque fullscreen Boot/Awake OS covers the viewport
      if (this.camBlend >= 0.999 && this.mode !== 'sleep') return;

      if (this.composer && this.vignetteGrainPass) {
        this.vignetteGrainPass.uniforms['uStrength'].value = 1 - this.camBlend;
        this.vignetteGrainPass.uniforms['uTime'].value = this.elapsed;
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };

    tick();
  }

  getDebugInfo() {
    return {
      mode: this.mode,
      camBlend: this.camBlend,
      isNight: this.isNight,
      lampOn: this.lampOn,
      theme: this.theme.id,
      globeRotY: this.globePivot?.rotation.y ?? 0,
      hasMac: this.interactive.screen.length > 0,
      hasLamp: this.interactive.lamp.length > 0,
      hasGlobe: this.interactive.globe.length > 0,
      hasDog: this.interactive.dog.length > 0,
    };
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}

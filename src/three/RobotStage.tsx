import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  computeCollisionConstrainedStep,
  computeL298NState,
  computeThetaControl,
  forwardDifferentialDrive,
  joystickToPwm,
  pwmToWheelOmega,
  ROBOT_PARAMS,
  degToRad,
} from '../sim/kinematics';
import {
  computeUltrasonicSensors,
  computeWallFollowerPwm,
  computeWaypointGuidanceWithAvoidance,
  createInitialWallFollowerPidState,
  createInitialWaypointAvoidanceState,
} from '../sim/sensors';
import {
  computeL298NFromArduinoPins,
  stepArduinoRuntime,
  type ArduinoPinSnapshot,
  type ArduinoRuntime,
  type SerialEntry,
} from '../sim/arduinoEngine';
import type { ArduinoPinoutConfig } from '../sim/arduinoSketches';
import type {
  ControlMode,
  L298NState,
  ObstacleBox,
  RobotPose,
  RobotTelemetry,
  TelemetrySample,
  ViewPreset,
  WallFollowerConfig,
  Waypoint,
} from '../sim/types';
import { buildRobotModel } from './buildRobotModel';
import {
  createArenaFloorTexture,
  createArenaLogoDecalTexture,
  createContactShadowTexture,
} from './textures';

export interface SimulationCommandRef {
  controlMode: ControlMode;
  joystickX: number;
  joystickY: number;
  maxPwm: number;
  targetSpeedFraction: number;
  targetThetaDeg: number;
  directPwmLeft: number;
  directPwmRight: number;
  useDirectPwm: boolean;
  isFloating: boolean;
  showTrajectory: boolean;
  showSensors: boolean;
  showObstacles: boolean;
  followRobot: boolean;
  waypoints: Waypoint[];
  waypointRunning: boolean;
  placingWaypoint: boolean;
  obstacles: ObstacleBox[];
  wallFollower: WallFollowerConfig;
  autoOrbit?: boolean;
  arduinoRuntime: ArduinoRuntime | null;
  arduinoRunning: boolean;
  arduinoPinout: ArduinoPinoutConfig;
}

export interface ArduinoUiStatus {
  phase: 'setup' | 'loop' | 'error' | 'stopped' | 'idle';
  elapsedMs: number;
  activeLine: number;
  pins: ArduinoPinSnapshot;
  serialLog: SerialEntry[];
  serialSeq: number;
  runtimeError: string | null;
}

export interface StageActions {
  setViewPreset: (preset: ViewPreset) => void;
  orbitBy: (dAzimuth: number, dPolar: number) => void;
  orbitStep: (dAzimuth: number, dPolar: number) => void;
  clearTrajectory: () => void;
  resetRobotPose: () => void;
  zeroOdometry: () => void;
}

interface RobotStageProps {
  simRef: React.MutableRefObject<SimulationCommandRef>;
  cubeElementsRef: React.MutableRefObject<Set<HTMLDivElement>>;
  actionsRef: React.MutableRefObject<StageActions | null>;
  onTelemetry: (telemetry: RobotTelemetry, sample: TelemetrySample | null) => void;
  onWaypointReached: (index: number, allDone: boolean) => void;
  onAddWaypointFromFloor: (x: number, y: number) => void;
  onArduinoStatus?: (status: ArduinoUiStatus) => void;
}

const MAX_TRAJ_POINTS = 3500;
const WORLD_SCALE = ROBOT_PARAMS.worldScale;

export const RobotStage: React.FC<RobotStageProps> = ({
  simRef,
  cubeElementsRef,
  actionsRef,
  onTelemetry,
  onWaypointReached,
  onAddWaypointFromFloor,
  onArduinoStatus,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({ onTelemetry, onWaypointReached, onAddWaypointFromFloor, onArduinoStatus });
  callbacksRef.current = { onTelemetry, onWaypointReached, onAddWaypointFromFloor, onArduinoStatus };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL Detection (per threejs & ultra-mode guidelines)
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.appendChild(renderer.domElement);

    // 2. Scene, Camera, Environment, Fog (Cyprox deep carbon)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05080b);
    scene.fog = new THREE.FogExp2(0x05080b, 0.014);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    camera.position.set(4.2, 3.6, 4.8);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environmentIntensity = 0.58;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3. 3-Point Studio Lighting Rig (warm key, cool hemi fill, emerald rim)
    const hemiLight = new THREE.HemisphereLight(0xa5f3fc, 0x0f1a18, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.65);
    keyLight.position.set(8, 14, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 40;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x10b981, 0.95);
    rimLight.position.set(-10, 6, -9);
    scene.add(rimLight);

    // 4. OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.2;
    controls.maxDistance = 36;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(0, 0.45, 0);

    // 5. Arena Floor, Perimeter Walls & Obstacles
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const arenaSize = ROBOT_PARAMS.arenaHalfSizeM * 2 * WORLD_SCALE; // 30 units
    const halfArenaUnits = arenaSize / 2; // 15 units

    const floorTex = createArenaFloorTexture(maxAniso);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.85,
      metalness: 0.12,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(arenaSize, arenaSize), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Subtle outer extension plane so horizon looks seamless
    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x05080b, roughness: 0.95, metalness: 0.05 }),
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.02;
    scene.add(outerFloor);

    // Center Arena Emblem: Bean Electronics logo decal + subtle tactical ring
    const logoDecalTex = createArenaLogoDecalTexture(maxAniso);
    const logoDecalGeo = new THREE.PlaneGeometry(6.8, 1.86);
    const logoDecalMat = new THREE.MeshStandardMaterial({
      map: logoDecalTex,
      transparent: true,
      opacity: 0.72,
      roughness: 0.88,
      metalness: 0.04,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const logoDecalMesh = new THREE.Mesh(logoDecalGeo, logoDecalMat);
    logoDecalMesh.rotation.x = -Math.PI / 2;
    logoDecalMesh.position.set(0, 0.008, 0);
    logoDecalMesh.receiveShadow = true;
    scene.add(logoDecalMesh);

    const centerRingGeo = new THREE.RingGeometry(3.65, 3.73, 72);
    const centerRingMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const centerRingMesh = new THREE.Mesh(centerRingGeo, centerRingMat);
    centerRingMesh.rotation.x = -Math.PI / 2;
    centerRingMesh.position.set(0, 0.006, 0);
    scene.add(centerRingMesh);

    // Origin axes marker on floor
    const originAxis = new THREE.AxesHelper(1.8);
    originAxis.position.set(0, 0.025, 0);
    scene.add(originAxis);

    // Perimeter boundary walls (low cyber-tactical bumper walls)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x0e181e, roughness: 0.55, metalness: 0.35 });
    const wallTrimMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const wallHeight = 1.1;
    const wallThick = 0.25;
    const wallConfigs: Array<[number, number, number, number]> = [
      [0, -halfArenaUnits - wallThick / 2, arenaSize + wallThick * 2, wallThick],
      [0, halfArenaUnits + wallThick / 2, arenaSize + wallThick * 2, wallThick],
      [-halfArenaUnits - wallThick / 2, 0, wallThick, arenaSize],
      [halfArenaUnits + wallThick / 2, 0, wallThick, arenaSize],
    ];
    for (const [wx, wz, ww, wd] of wallConfigs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, wallHeight, wd), wallMat);
      wall.position.set(wx, wallHeight / 2, wz);
      wall.receiveShadow = true;
      wall.castShadow = true;
      scene.add(wall);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.04, wd * 1.02), wallTrimMat);
      trim.position.set(wx, wallHeight + 0.02, wz);
      scene.add(trim);
    }

    // Obstacles group
    const obstaclesGroup = new THREE.Group();
    scene.add(obstaclesGroup);
    const obstacleMat = new THREE.MeshStandardMaterial({
      color: 0x122129,
      roughness: 0.45,
      metalness: 0.3,
    });
    const obstacleEdgeMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.58 });

    const syncObstacles = (obstacles: ObstacleBox[], visible: boolean) => {
      obstaclesGroup.visible = visible;
      if (obstaclesGroup.children.length !== obstacles.length * 2) {
        while (obstaclesGroup.children.length) {
          const child = obstaclesGroup.children.pop() as THREE.Mesh;
          child.geometry.dispose();
        }
        for (const box of obstacles) {
          const w = box.width * WORLD_SCALE;
          const h = box.height * WORLD_SCALE;
          const d = box.depth * WORLD_SCALE;
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), obstacleMat);
          mesh.position.set(box.x * WORLD_SCALE, h / 2, -box.y * WORLD_SCALE);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          obstaclesGroup.add(mesh);

          const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.03, d + 0.02), obstacleEdgeMat);
          cap.position.set(box.x * WORLD_SCALE, h + 0.015, -box.y * WORLD_SCALE);
          obstaclesGroup.add(cap);
        }
      }
    };

    // 6. Composite 3D Robot Model + Contact Shadow
    const robot = buildRobotModel(maxAniso);
    scene.add(robot.root);

    const shadowTex = createContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.015;
    scene.add(contactShadow);

    // Floating bench pedestal ring projected under robot during floating mode
    const floatRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.04, 48),
      new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }),
    );
    floatRing.rotation.x = -Math.PI / 2;
    floatRing.position.y = 0.02;
    floatRing.visible = false;
    scene.add(floatRing);

    // 7. Trajectory Polyline (Pre-allocated Float32Array)
    const trajPositions = new Float32Array(MAX_TRAJ_POINTS * 3);
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute('position', new THREE.BufferAttribute(trajPositions, 3));
    trajGeo.setDrawRange(0, 0);
    const trajMat = new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9 });
    const trajLine = new THREE.Line(trajGeo, trajMat);
    trajLine.frustumCulled = false;
    scene.add(trajLine);

    // Odometry Ghost Ring (shows where wheel encoders think the robot is)
    const odoMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.3, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
    );
    odoMarker.rotation.x = -Math.PI / 2;
    odoMarker.position.y = 0.022;
    scene.add(odoMarker);

    // 8. Waypoint Markers & Path Line (pre-allocated fixed buffer to avoid resizing warnings)
    const waypointGroup = new THREE.Group();
    scene.add(waypointGroup);
    const MAX_WP_POINTS = 64;
    const wpPathPositions = new Float32Array(MAX_WP_POINTS * 3);
    const wpPathGeo = new THREE.BufferGeometry();
    wpPathGeo.setAttribute('position', new THREE.BufferAttribute(wpPathPositions, 3));
    wpPathGeo.setDrawRange(0, 0);
    const wpPathMat = new THREE.LineDashedMaterial({
      color: 0x6366f1,
      dashSize: 0.28,
      gapSize: 0.16,
      transparent: true,
      opacity: 0.75,
    });
    const wpPathLine = new THREE.Line(wpPathGeo, wpPathMat);
    wpPathLine.frustumCulled = false;
    scene.add(wpPathLine);

    const createWaypointBadgeSprite = (indexNumber: number, borderColorHex: string): THREE.Sprite => {
      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 96;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 96, 96);
      // Outer dark badge with colored status border
      ctx.beginPath();
      ctx.arc(48, 48, 38, 0, Math.PI * 2);
      ctx.fillStyle = '#060A0D';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = borderColorHex;
      ctx.stroke();

      // Number label
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 40px "JetBrains Mono", "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(indexNumber), 48, 50);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(0.38, 0.38, 1);
      sprite.renderOrder = 5;
      return sprite;
    };

    let lastWpSignature = '';
    const syncWaypointsVisual = (waypoints: Waypoint[], activeIdx: number) => {
      const sig = waypoints.map((w) => `${w.id}:${w.x.toFixed(2)},${w.y.toFixed(2)},${w.reached}`).join('|') + `@${activeIdx}`;
      if (sig === lastWpSignature) return;
      lastWpSignature = sig;

      while (waypointGroup.children.length) {
        const obj = waypointGroup.children.pop()!;
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        } else if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      }

      const count = Math.min(waypoints.length, MAX_WP_POINTS);
      for (let idx = 0; idx < count; idx++) {
        const wp = waypoints[idx];
        const wx = wp.x * WORLD_SCALE;
        const wz = -wp.y * WORLD_SCALE;
        wpPathPositions[idx * 3] = wx;
        wpPathPositions[idx * 3 + 1] = 0.06;
        wpPathPositions[idx * 3 + 2] = wz;

        const color = wp.reached ? 0x10b981 : idx === activeIdx ? 0xfacc15 : 0x22d3ee;
        const colorCss = wp.reached ? '#10B981' : idx === activeIdx ? '#FACC15' : '#22D3EE';

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.18, 0.27, 24),
          new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(wx, 0.03, wz);
        waypointGroup.add(ring);

        const beacon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.028, 0.028, 0.38, 12),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
        );
        beacon.position.set(wx, 0.2, wz);
        waypointGroup.add(beacon);

        const badge = createWaypointBadgeSprite(idx + 1, colorCss);
        badge.position.set(wx, 0.56, wz);
        waypointGroup.add(badge);
      }

      wpPathGeo.attributes.position.needsUpdate = true;
      wpPathGeo.setDrawRange(0, count);
      if (count >= 2) {
        wpPathLine.computeLineDistances();
      }
      wpPathLine.visible = count >= 2;
    };

    // 9. Simulation Mutable State (no 60Hz React state updates!)
    let pose: RobotPose = { x: 0, y: 0, theta: 0 };
    let odometryPose: RobotPose = { x: 0, y: 0, theta: 0 };
    let wheelAngleLeft = 0;
    let wheelAngleRight = 0;
    let ticksLeft = 0;
    let ticksRight = 0;
    let prevTicksLeft = 0;
    let prevTicksRight = 0;
    let floatHeight = 0;
    let trajCount = 0;
    let lastTrajX = 0;
    let lastTrajY = 0;
    let activeWaypointIdx = 0;
    let waypointStatus: 'idle' | 'navigating' | 'completed' = 'idle';
    let simElapsed = 0;
    let lastHudEmit = 0;
    let lastSampleEmit = 0;

    // Camera transition state
    let camTransition: {
      active: boolean;
      targetOffset: THREE.Vector3;
      lookOffset: THREE.Vector3;
    } = {
      active: false,
      targetOffset: new THREE.Vector3(),
      lookOffset: new THREE.Vector3(),
    };

    const cancelCamTransition = () => {
      camTransition.active = false;
    };
    controls.addEventListener('start', cancelCamTransition);

    // Keyboard state on window (WASD + Arrow Keys)
    const keysDown = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        keysDown.add(e.code);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Click on floor to add Waypoint when placingWaypoint === true
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onCanvasPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onCanvasPointerUp = (e: PointerEvent) => {
      if (!simRef.current.placingWaypoint) return;
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(floorMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const simX = Math.round((pt.x / WORLD_SCALE) * 100) / 100;
        const simY = Math.round((-pt.z / WORLD_SCALE) * 100) / 100;
        callbacksRef.current.onAddWaypointFromFloor(simX, simY);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);

    // Expose imperative stage actions (ViewCube, clearTrajectory, reset)
    actionsRef.current = {
      setViewPreset: (preset: ViewPreset) => {
        const dist = 6.2;
        const offset = new THREE.Vector3();
        switch (preset) {
          case 'front':
            offset.set(dist, 0.75, 0);
            break;
          case 'back':
            offset.set(-dist, 0.75, 0);
            break;
          case 'left':
            offset.set(0, 0.75, -dist);
            break;
          case 'right':
            offset.set(0, 0.75, dist);
            break;
          case 'top':
            offset.set(0.01, dist * 1.35, 0.01);
            break;
          case 'bottom':
            offset.set(0.01, simRef.current.isFloating ? -dist * 0.85 : 0.38, 0.01);
            break;
          case 'iso':
          default:
            offset.set(4.2, 3.6, 4.8);
            break;
        }
        camTransition = {
          active: true,
          targetOffset: offset,
          lookOffset: new THREE.Vector3(0, 0.45, 0),
        };
      },
      orbitBy: (dAzimuth: number, dPolar: number) => {
        cancelCamTransition();
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += dAzimuth;
        const maxPhi = simRef.current.isFloating ? Math.PI * 0.96 : Math.PI * 0.488;
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + dPolar, 0.05, maxPhi);
        offset.setFromSpherical(spherical);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
      },
      orbitStep: (dAzimuth: number, dPolar: number) => {
        const baseOffset = camTransition.active
          ? camTransition.targetOffset.clone()
          : camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(baseOffset);
        spherical.theta += dAzimuth;
        const maxPhi = simRef.current.isFloating ? Math.PI * 0.96 : Math.PI * 0.488;
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + dPolar, 0.06, maxPhi);
        baseOffset.setFromSpherical(spherical);
        camTransition = {
          active: true,
          targetOffset: baseOffset,
          lookOffset: new THREE.Vector3(0, 0.45, 0),
        };
      },
      clearTrajectory: () => {
        trajCount = 0;
        trajGeo.setDrawRange(0, 0);
      },
      resetRobotPose: () => {
        pose = { x: 0, y: 0, theta: 0 };
        odometryPose = { x: 0, y: 0, theta: 0 };
        wheelAngleLeft = 0;
        wheelAngleRight = 0;
        ticksLeft = 0;
        ticksRight = 0;
        prevTicksLeft = 0;
        prevTicksRight = 0;
        activeWaypointIdx = 0;
        waypointStatus = 'idle';
        wallPidState = createInitialWallFollowerPidState();
        waypointAvoidState = createInitialWaypointAvoidanceState();
        trajCount = 0;
        trajGeo.setDrawRange(0, 0);
        lastTrajX = 0;
        lastTrajY = 0;
        controls.target.set(0, 0.45, 0);
      },
      zeroOdometry: () => {
        odometryPose = { ...pose };
      },
    };

    let wallPidState = createInitialWallFollowerPidState();
    let prevWallSide = simRef.current.wallFollower.side;
    let waypointAvoidState = createInitialWaypointAvoidanceState();

    // Pre-allocated scratch math objects (zero GC in loop)
    const _vecStart = new THREE.Vector3();
    const _vecEnd = new THREE.Vector3();
    const _vecDir = new THREE.Vector3();
    const _quatTemp = new THREE.Quaternion();
    const _camDesired = new THREE.Vector3();
    const _targetDesired = new THREE.Vector3();
    const _mat4Inv = new THREE.Matrix4();
    const _xAxis = new THREE.Vector3(1, 0, 0);

    const pushTrajectoryPoint = (x: number, y: number) => {
      if (trajCount >= MAX_TRAJ_POINTS) {
        // Shift buffer left by 10%
        const keep = Math.floor(MAX_TRAJ_POINTS * 0.9);
        trajPositions.copyWithin(0, (MAX_TRAJ_POINTS - keep) * 3, MAX_TRAJ_POINTS * 3);
        trajCount = keep;
      }
      const idx = trajCount * 3;
      trajPositions[idx] = x * WORLD_SCALE;
      trajPositions[idx + 1] = 0.035;
      trajPositions[idx + 2] = -y * WORLD_SCALE;
      trajCount += 1;
      trajGeo.attributes.position.needsUpdate = true;
      trajGeo.setDrawRange(0, trajCount);
    };

    // Seed initial trajectory point
    pushTrajectoryPoint(0, 0);

    // Resize observer
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // 10. Main Animation & Physics Loop
    let frameId = 0;
    let disposed = false;
    let prevTime = performance.now();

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

    const updateVectorArrow = (arrow: THREE.Group, vel: number, maxVel: number) => {
      const ratio = Math.min(1, Math.abs(vel) / Math.max(0.05, maxVel));
      if (ratio < 0.03) {
        arrow.visible = false;
        return;
      }
      arrow.visible = true;
      const len = 0.25 + ratio * 0.95;
      arrow.rotation.y = vel >= 0 ? 0 : Math.PI;
      const shaft = arrow.getObjectByName('shaft') as THREE.Mesh;
      const head = arrow.getObjectByName('head') as THREE.Mesh;
      if (shaft && head) {
        shaft.scale.set(1, len, 1);
        shaft.position.x = len / 2;
        head.position.x = len + 0.06;
      }
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      simElapsed += dt;

      const cmd = simRef.current;
      const activeObstacles = cmd.showObstacles ? cmd.obstacles : [];
      syncObstacles(cmd.obstacles, cmd.showObstacles);

      // Compute ultrasonic sensors for current pose
      const sensors = computeUltrasonicSensors(pose, activeObstacles, cmd.isFloating);

      // Determine PWM commands from active control mode + keyboard override
      let pwmLeft = 0;
      let pwmRight = 0;

      // Keyboard WASD / Arrows always available as instant manual override
      const kbY =
        (keysDown.has('KeyW') || keysDown.has('ArrowUp') ? 1 : 0) -
        (keysDown.has('KeyS') || keysDown.has('ArrowDown') ? 1 : 0);
      const kbX =
        (keysDown.has('KeyD') || keysDown.has('ArrowRight') ? 1 : 0) -
        (keysDown.has('KeyA') || keysDown.has('ArrowLeft') ? 1 : 0);

      let overrideL298n: L298NState | null = null;
      if (kbX !== 0 || kbY !== 0) {
        const res = joystickToPwm(kbX, kbY, cmd.maxPwm);
        pwmLeft = res.pwmLeft;
        pwmRight = res.pwmRight;
      } else if (cmd.controlMode === 'rnd') {
        const rt = cmd.arduinoRuntime;
        if (rt && cmd.arduinoRunning) {
          stepArduinoRuntime(rt, dt * 1000, {
            leftCm: sensors.left.distanceCm,
            frontCm: sensors.front.distanceCm,
            rightCm: sensors.right.distanceCm,
          });
        } else if (rt) {
          rt.txPulseMs = Math.max(0, rt.txPulseMs - dt * 1000);
          rt.rxPulseMs = Math.max(0, rt.rxPulseMs - dt * 1000);
        }
        if (rt && cmd.arduinoRunning) {
          overrideL298n = computeL298NFromArduinoPins(rt.pins, cmd.arduinoPinout);
          pwmLeft = overrideL298n.leftSignedPwm;
          pwmRight = overrideL298n.rightSignedPwm;
        } else {
          pwmLeft = 0;
          pwmRight = 0;
        }
      } else if (cmd.useDirectPwm) {
        pwmLeft = cmd.directPwmLeft;
        pwmRight = cmd.directPwmRight;
      } else if (cmd.controlMode === 'joystick') {
        const res = joystickToPwm(cmd.joystickX, cmd.joystickY, cmd.maxPwm);
        pwmLeft = res.pwmLeft;
        pwmRight = res.pwmRight;
      } else if (cmd.controlMode === 'theta') {
        const res = computeThetaControl(
          pose.theta,
          degToRad(cmd.targetThetaDeg),
          cmd.targetSpeedFraction,
          cmd.maxPwm,
        );
        pwmLeft = res.pwmLeft;
        pwmRight = res.pwmRight;
      } else if (cmd.controlMode === 'wall_follower') {
        if (cmd.wallFollower.side !== prevWallSide) {
          wallPidState = createInitialWallFollowerPidState();
          prevWallSide = cmd.wallFollower.side;
        }
        const res = computeWallFollowerPwm(sensors, cmd.maxPwm, cmd.wallFollower, wallPidState, dt);
        pwmLeft = res.pwmLeft;
        pwmRight = res.pwmRight;
      } else if (cmd.controlMode === 'waypoint') {
        // Sync active waypoint index with unreached items
        while (activeWaypointIdx < cmd.waypoints.length && cmd.waypoints[activeWaypointIdx].reached) {
          activeWaypointIdx++;
        }
        if (cmd.waypointRunning && activeWaypointIdx < cmd.waypoints.length) {
          waypointStatus = 'navigating';
          const targetWp = cmd.waypoints[activeWaypointIdx];
          const guidance = computeWaypointGuidanceWithAvoidance(
            odometryPose,
            targetWp,
            sensors,
            cmd.maxPwm,
            waypointAvoidState,
            dt,
          );
          if (guidance.arrived) {
            targetWp.reached = true;
            const finishedIdx = activeWaypointIdx;
            activeWaypointIdx += 1;
            const allDone = activeWaypointIdx >= cmd.waypoints.length;
            if (allDone) {
              waypointStatus = 'completed';
              waypointAvoidState = createInitialWaypointAvoidanceState();
            }
            callbacksRef.current.onWaypointReached(finishedIdx, allDone);
          } else {
            pwmLeft = guidance.pwmLeft;
            pwmRight = guidance.pwmRight;
          }
        } else {
          waypointAvoidState = createInitialWaypointAvoidanceState();
          if (cmd.waypoints.length > 0 && activeWaypointIdx >= cmd.waypoints.length) {
            waypointStatus = 'completed';
          } else {
            waypointStatus = 'idle';
          }
        }
      }

      const l298n = overrideL298n ?? computeL298NState(pwmLeft, pwmRight);
      const omegaLeft = pwmToWheelOmega(l298n.leftSignedPwm);
      const omegaRight = pwmToWheelOmega(l298n.rightSignedPwm);
      const fk = forwardDifferentialDrive(omegaLeft, omegaRight);

      // In Ground Mode, collision-constrained step prevents both pose and odometry from passing through walls!
      if (!cmd.isFloating) {
        const step = computeCollisionConstrainedStep(
          pose,
          odometryPose,
          omegaLeft,
          omegaRight,
          wheelAngleLeft,
          wheelAngleRight,
          ticksLeft,
          ticksRight,
          activeObstacles,
          dt,
        );
        pose = step.pose;
        odometryPose = step.odometryPose;
        wheelAngleLeft = step.wheelAngleLeft;
        wheelAngleRight = step.wheelAngleRight;
        ticksLeft = step.ticksLeft;
        ticksRight = step.ticksRight;
        prevTicksLeft = ticksLeft;
        prevTicksRight = ticksRight;

        if (Math.hypot(pose.x - lastTrajX, pose.y - lastTrajY) >= 0.022) {
          pushTrajectoryPoint(pose.x, pose.y);
          lastTrajX = pose.x;
          lastTrajY = pose.y;
        }
      } else {
        // Floating Lab: wheels spin freely in place while chassis stays suspended
        wheelAngleLeft += omegaLeft * dt;
        wheelAngleRight += omegaRight * dt;
        ticksLeft = Math.round((wheelAngleLeft / (2 * Math.PI)) * ROBOT_PARAMS.ticksPerRev);
        ticksRight = Math.round((wheelAngleRight / (2 * Math.PI)) * ROBOT_PARAMS.ticksPerRev);
        prevTicksLeft = ticksLeft;
        prevTicksRight = ticksRight;
      }

      controls.maxPolarAngle = cmd.isFloating ? Math.PI * 0.96 : Math.PI * 0.488;

      // Smoothly damp floating height
      const targetFloatY = cmd.isFloating ? 0.72 : 0.0;
      floatHeight = THREE.MathUtils.damp(floatHeight, targetFloatY, 8, dt);

      // Apply 3D transforms to robot
      const rx = pose.x * WORLD_SCALE;
      const rz = -pose.y * WORLD_SCALE;
      robot.root.position.set(rx, floatHeight, rz);
      robot.root.rotation.y = pose.theta;

      // Spin 5-spoke yellow wheels & optical encoder discs
      robot.leftWheel.rotation.z = -wheelAngleLeft;
      robot.rightWheel.rotation.z = -wheelAngleRight;
      robot.leftEncoder.rotation.z = -wheelAngleLeft;
      robot.rightEncoder.rotation.z = -wheelAngleRight;

      // Update L298N channel LEDs
      robot.l298nLedA.color.setHex(
        l298n.leftSignedPwm > 0 ? 0x22d3ee : l298n.leftSignedPwm < 0 ? 0xf59e0b : 0x1e293b,
      );
      robot.l298nLedB.color.setHex(
        l298n.rightSignedPwm > 0 ? 0x22d3ee : l298n.rightSignedPwm < 0 ? 0xf59e0b : 0x1e293b,
      );

      // Update Arduino Nano SMD LEDs (L/D13, TX, RX)
      const nanoRt = cmd.arduinoRuntime;
      if (nanoRt && cmd.controlMode === 'rnd') {
        robot.nanoLedL.color.setHex(nanoRt.pins.digital[cmd.arduinoPinout.LED_BUILTIN] ? 0xfacc15 : 0x334155);
        robot.nanoLedTx.color.setHex(nanoRt.txPulseMs > 0 ? 0xf59e0b : 0x334155);
        robot.nanoLedRx.color.setHex(nanoRt.rxPulseMs > 0 ? 0x22d3ee : 0x334155);
      } else {
        robot.nanoLedL.color.setHex(Math.abs(pwmLeft) > 0 || Math.abs(pwmRight) > 0 ? 0xfacc15 : 0x334155);
        robot.nanoLedTx.color.setHex(0x334155);
        robot.nanoLedRx.color.setHex(0x334155);
      }

      // Ground contact shadow & floating pedestal ring
      contactShadow.position.set(rx, 0.015, rz);
      contactShadowMat.opacity = Math.max(0.18, 0.55 - floatHeight * 0.42);
      const shadowScale = 1 + floatHeight * 0.35;
      contactShadow.scale.set(shadowScale, shadowScale, 1);
      floatRing.visible = floatHeight > 0.05;
      floatRing.position.set(rx, 0.02, rz);

      // Floating Mode wheel direction arcs & velocity vectors
      robot.floatingGroup.visible = cmd.isFloating || floatHeight > 0.12;
      if (robot.floatingGroup.visible) {
        robot.leftSpinArcFwd.visible = omegaLeft > 0.15;
        robot.leftSpinArcRev.visible = omegaLeft < -0.15;
        robot.rightSpinArcFwd.visible = omegaRight > 0.15;
        robot.rightSpinArcRev.visible = omegaRight < -0.15;

        updateVectorArrow(robot.leftVelArrow, fk.vLeft, 0.55);
        updateVectorArrow(robot.rightVelArrow, fk.vRight, 0.55);
        updateVectorArrow(robot.resultantVelArrow, fk.vLinear, 0.55);

        robot.angularArcGroup.visible = Math.abs(fk.omega) > 0.15;
        if (robot.angularArcGroup.visible) {
          robot.angularArcGroup.scale.x = fk.omega >= 0 ? 1 : -1;
          robot.angularArcGroup.rotation.z = Math.sin(simElapsed * 3) * 0.15;
        }
      }

      // Trajectory & Odometry Ghost Marker visibility
      trajLine.visible = cmd.showTrajectory;
      odoMarker.visible = !cmd.isFloating && cmd.showTrajectory;
      odoMarker.position.set(odometryPose.x * WORLD_SCALE, 0.022, -odometryPose.y * WORLD_SCALE);

      // Update Waypoints 3D visuals
      syncWaypointsVisual(cmd.waypoints, activeWaypointIdx);

      // Update HC-SR04 Ultrasonic Sensor Ray Beams
      const sensorMounts = [
        { key: 'left' as const, lx: 0.072, ly: 0.056, angle: 45, reading: sensors.left },
        { key: 'front' as const, lx: 0.098, ly: 0.0, angle: 0, reading: sensors.front },
        { key: 'right' as const, lx: 0.072, ly: -0.056, angle: -45, reading: sensors.right },
      ];
      for (const sm of sensorMounts) {
        const beam = robot.sensorBeams[sm.key];
        const visible = cmd.showSensors && !cmd.isFloating;
        beam.line.visible = visible;
        beam.cone.visible = visible;
        beam.hitDot.visible = visible && sm.reading.distanceCm < 248;

        if (visible) {
          const sx = sm.lx * WORLD_SCALE + Math.cos(degToRad(sm.angle)) * 0.12;
          const sz = -sm.ly * WORLD_SCALE - Math.sin(degToRad(sm.angle)) * 0.12;
          const sy = 0.78;
          const beamLen = Math.min(8, Math.max(0.2, (sm.reading.distanceCm / 100) * WORLD_SCALE - 0.12));

          _vecStart.set(sx, sy, sz);
          _vecDir.set(Math.cos(degToRad(sm.angle)), 0, -Math.sin(degToRad(sm.angle)));
          _vecEnd.copy(_vecStart).addScaledVector(_vecDir, beamLen);

          const posAttr = beam.line.geometry.attributes.position as THREE.BufferAttribute;
          posAttr.setXYZ(0, _vecStart.x, _vecStart.y, _vecStart.z);
          posAttr.setXYZ(1, _vecEnd.x, _vecEnd.y, _vecEnd.z);
          posAttr.needsUpdate = true;

          const beamColor = sm.reading.inAlert ? 0xf59e0b : 0x22d3ee;
          (beam.line.material as THREE.LineBasicMaterial).color.setHex(beamColor);
          (beam.cone.material as THREE.MeshBasicMaterial).color.setHex(beamColor);
          (beam.hitDot.material as THREE.MeshBasicMaterial).color.setHex(beamColor);

          beam.cone.position.copy(_vecStart).addScaledVector(_vecDir, beamLen * 0.5);
          _quatTemp.setFromUnitVectors(_xAxis, _vecDir);
          beam.cone.quaternion.copy(_quatTemp);
          beam.cone.scale.set(beamLen, 1 + beamLen * 0.08, 1 + beamLen * 0.08);

          beam.hitDot.position.copy(_vecEnd);
        }
      }

      // Smooth Camera Follow or ViewCube Preset Transition
      if (camTransition.active) {
        const anchorX = cmd.followRobot ? rx : controls.target.x;
        const anchorZ = cmd.followRobot ? rz : controls.target.z;
        _targetDesired.set(anchorX, camTransition.lookOffset.y + floatHeight * 0.4, anchorZ);
        _camDesired.copy(_targetDesired).add(camTransition.targetOffset);

        const alpha = isSoftwareGl ? 0.55 : 1 - Math.exp(-9 * dt);
        controls.target.lerp(_targetDesired, alpha);
        camera.position.lerp(_camDesired, alpha);

        if (camera.position.distanceTo(_camDesired) < 0.04) {
          camera.position.copy(_camDesired);
          controls.target.copy(_targetDesired);
          camTransition.active = false;
        }
      } else if (cmd.followRobot) {
        _targetDesired.set(rx, 0.45 + floatHeight * 0.4, rz);
        const deltaTarget = _targetDesired.clone().sub(controls.target);
        controls.target.addScaledVector(deltaTarget, 1 - Math.exp(-7 * dt));
        camera.position.addScaledVector(deltaTarget, 1 - Math.exp(-7 * dt));
      }

      if (cmd.autoOrbit && !camTransition.active) {
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += dt * 0.7;
        offset.setFromSpherical(spherical);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
      }

      controls.update();

      // Sync Autodesk ViewCube CSS 3D transform directly to camera orientation (proper det=+1 rotation, zero mirroring!)
      if (cubeElementsRef.current.size > 0) {
        camera.updateMatrixWorld();
        _mat4Inv.copy(camera.matrixWorldInverse);
        const e = _mat4Inv.elements;
        // Conjugation S * R_inv * S with S = diag(1, -1, 1) keeps det = +1 and upright unmirrored CSS faces
        const m = [
          e[0], -e[1], e[2], 0,
          -e[4], e[5], -e[6], 0,
          e[8], -e[9], e[10], 0,
          0, 0, 0, 1,
        ];
        const transformCss = `matrix3d(${m.join(',')})`;
        for (const el of cubeElementsRef.current) {
          if (el.isConnected) {
            el.style.transform = transformCss;
          }
        }
      }

      // Throttle React HUD telemetry emission to ~12 Hz (never 60Hz!)
      if (now - lastHudEmit >= 80) {
        lastHudEmit = now;
        const emitSample = now - lastSampleEmit >= 160;
        if (emitSample) lastSampleEmit = now;

        callbacksRef.current.onTelemetry(
          {
            pose,
            odometryPose,
            vLinear: fk.vLinear,
            omega: fk.omega,
            vLeft: fk.vLeft,
            vRight: fk.vRight,
            omegaLeft,
            omegaRight,
            wheelAngleLeft,
            wheelAngleRight,
            ticksLeft,
            ticksRight,
            l298n,
            sensors,
            waypointIndex: activeWaypointIdx,
            totalWaypoints: cmd.waypoints.length,
            waypointStatus,
            timestamp: now,
          },
          emitSample
            ? {
                t: Math.round(simElapsed * 10) / 10,
                vLinear: Math.round(fk.vLinear * 1000) / 1000,
                omega: Math.round(fk.omega * 100) / 100,
                pwmLeft: l298n.leftSignedPwm,
                pwmRight: l298n.rightSignedPwm,
                frontCm: sensors.front.distanceCm,
                leftCm: sensors.left.distanceCm,
                rightCm: sensors.right.distanceCm,
              }
            : null,
        );

        if (cmd.controlMode === 'rnd' && callbacksRef.current.onArduinoStatus) {
          const rt = cmd.arduinoRuntime;
          if (rt) {
            callbacksRef.current.onArduinoStatus({
              phase: rt.phase,
              elapsedMs: rt.elapsedMs,
              activeLine: rt.activeLine,
              pins: {
                modes: { ...rt.pins.modes },
                digital: { ...rt.pins.digital },
                pwm: { ...rt.pins.pwm },
              },
              serialLog: rt.serialLog.slice(),
              serialSeq: rt.serialSeq,
              runtimeError: rt.runtimeError,
            });
          }
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.removeEventListener('pointerup', onCanvasPointerUp);
      controls.removeEventListener('start', cancelCamTransition);
      controls.dispose();
      robot.dispose();
      floorTex.dispose();
      floorMat.dispose();
      logoDecalTex.dispose();
      logoDecalGeo.dispose();
      logoDecalMat.dispose();
      centerRingGeo.dispose();
      centerRingMat.dispose();
      shadowTex.dispose();
      contactShadowMat.dispose();
      trajGeo.dispose();
      trajMat.dispose();
      wpPathGeo.dispose();
      wpPathMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [actionsRef, cubeElementsRef, simRef]);

  return (
    <div
      ref={mountRef}
      data-testid="robot-3d-canvas"
      className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
    />
  );
};

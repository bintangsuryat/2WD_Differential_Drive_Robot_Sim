import * as THREE from 'three';
import { ROBOT_PARAMS, degToRad } from '../sim/kinematics';
import { SENSOR_MOUNTS } from '../sim/sensors';
import { createEncoderDiscTexture, createTireTreadTexture } from './textures';

export interface RobotVisualHandles {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftWheel: THREE.Group;
  rightWheel: THREE.Group;
  leftEncoder: THREE.Mesh;
  rightEncoder: THREE.Mesh;
  l298nLedA: THREE.MeshBasicMaterial;
  l298nLedB: THREE.MeshBasicMaterial;
  nanoLedL: THREE.MeshBasicMaterial;
  nanoLedTx: THREE.MeshBasicMaterial;
  nanoLedRx: THREE.MeshBasicMaterial;
  // Floating learning mode vectors & wheel rotation arcs
  floatingGroup: THREE.Group;
  leftSpinArcFwd: THREE.Group;
  leftSpinArcRev: THREE.Group;
  rightSpinArcFwd: THREE.Group;
  rightSpinArcRev: THREE.Group;
  leftVelArrow: THREE.Group;
  rightVelArrow: THREE.Group;
  resultantVelArrow: THREE.Group;
  angularArcGroup: THREE.Group;
  // Ultrasonic ray visualizers
  sensorBeams: {
    left: { line: THREE.Line; cone: THREE.Mesh; hitDot: THREE.Mesh };
    front: { line: THREE.Line; cone: THREE.Mesh; hitDot: THREE.Mesh };
    right: { line: THREE.Line; cone: THREE.Mesh; hitDot: THREE.Mesh };
  };
  dispose: () => void;
}

/**
 * Creates the black laser-cut acrylic deck shape with wheel cutouts and mounting holes,
 * matching the attached 2WD acrylic chassis reference photos.
 */
function createAcrylicDeckGeometry(thickness: number, includeCenterCutout: boolean): THREE.ExtrudeGeometry {
  const r = ROBOT_PARAMS.chassisRadiusM * ROBOT_PARAMS.worldScale; // 1.05
  // Wheel sits at x in [-0.325, +0.325] and |z| in [0.61, 0.87].
  // Leave generous >= 0.085 air-gap around wheel bay so acrylic plates NEVER rub the tire!
  const bayHalfX = 0.42;
  const bayInnerZ = 0.525;

  const shape = new THREE.Shape();
  // Shape is in XY, rotated X by -PI/2 so shape X -> +X (front) and shape Y -> -Z (left)
  const pts: THREE.Vector2[] = [];
  const segments = 96;
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    let px = Math.cos(angle) * r * 1.06;
    let py = Math.sin(angle) * r;

    // Deep recessed wheel bays on both sides with smooth corner fillet
    const absX = Math.abs(px);
    const absY = Math.abs(py);
    if (absX < bayHalfX && absY > bayInnerZ) {
      const edgeBlend = Math.min(1, (bayHalfX - absX) / 0.035);
      py = Math.sign(py) * (absY - (absY - bayInnerZ) * edgeBlend);
    }
    pts.push(new THREE.Vector2(px, py));
  }

  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }
  shape.closePath();

  // Rectangular central wire routing cutout & mounting slots
  if (includeCenterCutout) {
    const rectHole = new THREE.Path();
    rectHole.moveTo(-0.18, -0.14);
    rectHole.lineTo(0.18, -0.14);
    rectHole.lineTo(0.18, 0.14);
    rectHole.lineTo(-0.18, 0.14);
    rectHole.closePath();
    shape.holes.push(rectHole);
  }

  // Front/rear weight-relief & cable holes (clear of wheel bays & electronics)
  for (const hx of [0.56, -0.56]) {
    for (const hy of [-0.26, 0.26]) {
      const hole = new THREE.Path();
      hole.absarc(hx, hy, 0.052, 0, Math.PI * 2, false);
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 28,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Builds a realistic injection-molded yellow 5-spoke TT robot wheel + 3D chevron treaded rubber tire.
 */
function createYellowWheelAssembly(
  tireMat: THREE.Material,
  lugMat: THREE.Material,
  rimMat: THREE.Material,
  metalMat: THREE.Material,
  whiteHubMat: THREE.Material,
  sideSign: -1 | 1,
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const radius = ROBOT_PARAMS.wheelRadiusM * ROBOT_PARAMS.worldScale; // 0.325
  const carcassR = radius * 0.962; // 0.3126 tire carcass under 3D tread lugs
  const innerR = radius * 0.715; // 0.2324 open rim cavity
  const width = 0.26;
  const hw = width / 2; // 0.13

  // 1. Contoured hollow rubber tire carcass via LatheGeometry (curved sidewall + bead + crowned shoulder)
  const tireProfile = [
    new THREE.Vector2(innerR * 0.97, -hw * 0.84),
    new THREE.Vector2(innerR * 1.03, -hw * 0.95),
    new THREE.Vector2(radius * 0.88, -hw * 1.01),
    new THREE.Vector2(radius * 0.94, -hw * 0.95),
    new THREE.Vector2(carcassR, -hw * 0.82),
    new THREE.Vector2(carcassR, hw * 0.82),
    new THREE.Vector2(radius * 0.94, hw * 0.95),
    new THREE.Vector2(radius * 0.88, hw * 1.01),
    new THREE.Vector2(innerR * 1.03, hw * 0.95),
    new THREE.Vector2(innerR * 0.97, hw * 0.84),
    new THREE.Vector2(innerR * 0.97, -hw * 0.84),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 40);
  tireGeo.rotateX(Math.PI / 2); // Align axle along Z
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // 2. 3D Molded Chevron Rubber Tread Lugs around circumference (single InstancedMesh draw call)
  const numTreadSteps = 20;
  const lugGeo = new THREE.BoxGeometry(0.036, 0.015, hw * 0.66);
  const lugs = new THREE.InstancedMesh(lugGeo, lugMat, numTreadSteps * 2);
  lugs.castShadow = true;
  const dummy = new THREE.Object3D();
  const lugRadius = carcassR + 0.0055; // Peaks reach radius = 0.325 exactly
  let instIdx = 0;
  for (let i = 0; i < numTreadSteps; i++) {
    const theta = (i / numTreadSteps) * Math.PI * 2;
    const thetaRight = theta + 0.07;

    // Left chevron half
    dummy.position.set(Math.cos(theta) * lugRadius, Math.sin(theta) * lugRadius, -hw * 0.41);
    dummy.rotation.set(0, 0, theta + Math.PI / 2);
    dummy.rotateY(0.36);
    dummy.updateMatrix();
    lugs.setMatrixAt(instIdx++, dummy.matrix);

    // Right chevron half (staggered V-pattern)
    dummy.position.set(Math.cos(thetaRight) * lugRadius, Math.sin(thetaRight) * lugRadius, hw * 0.41);
    dummy.rotation.set(0, 0, thetaRight + Math.PI / 2);
    dummy.rotateY(-0.36);
    dummy.updateMatrix();
    lugs.setMatrixAt(instIdx++, dummy.matrix);
  }
  lugs.instanceMatrix.needsUpdate = true;
  wheelGroup.add(lugs);

  // 3. Injection-molded yellow outer rim barrel & stepped bead flanges (LatheGeometry)
  const rimProfile = [
    new THREE.Vector2(innerR * 0.90, -hw * 0.92),
    new THREE.Vector2(innerR * 1.01, -hw * 0.92),
    new THREE.Vector2(innerR * 1.01, -hw * 0.78),
    new THREE.Vector2(innerR * 0.94, -hw * 0.72),
    new THREE.Vector2(innerR * 0.94, hw * 0.72),
    new THREE.Vector2(innerR * 1.01, hw * 0.78),
    new THREE.Vector2(innerR * 1.01, hw * 0.92),
    new THREE.Vector2(innerR * 0.90, hw * 0.92),
    new THREE.Vector2(innerR * 0.88, hw * 0.75),
    new THREE.Vector2(innerR * 0.88, -hw * 0.75),
    new THREE.Vector2(innerR * 0.90, -hw * 0.92),
  ];
  const rimBarrelGeo = new THREE.LatheGeometry(rimProfile, 36);
  rimBarrelGeo.rotateX(Math.PI / 2);
  const rimBarrel = new THREE.Mesh(rimBarrelGeo, rimMat);
  rimBarrel.castShadow = true;
  wheelGroup.add(rimBarrel);

  // 4. Sculpted 5-Spoke Star Face (single beveled ExtrudeGeometry with 5 open rounded sector windows)
  const spokeShape = new THREE.Shape();
  spokeShape.absarc(0, 0, innerR * 0.92, 0, Math.PI * 2, false);
  const holeInner = 0.082;
  const holeOuter = innerR * 0.79;
  for (let i = 0; i < 5; i++) {
    const centerA = (i / 5) * Math.PI * 2;
    const halfSpanInner = 0.25;
    const halfSpanOuter = 0.42;
    const windowPath = new THREE.Path();
    windowPath.moveTo(Math.cos(centerA - halfSpanInner) * holeInner, Math.sin(centerA - halfSpanInner) * holeInner);
    windowPath.lineTo(Math.cos(centerA - halfSpanOuter) * holeOuter, Math.sin(centerA - halfSpanOuter) * holeOuter);
    windowPath.absarc(0, 0, holeOuter, centerA - halfSpanOuter, centerA + halfSpanOuter, false);
    windowPath.lineTo(Math.cos(centerA + halfSpanInner) * holeInner, Math.sin(centerA + halfSpanInner) * holeInner);
    windowPath.absarc(0, 0, holeInner, centerA + halfSpanInner, centerA - halfSpanInner, true);
    windowPath.closePath();
    spokeShape.holes.push(windowPath);
  }
  const spokePlateGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 16,
  });
  // Recessed deep-dish placement on the outward-facing side (sideSign)
  const spokePlate = new THREE.Mesh(spokePlateGeo, rimMat);
  spokePlate.position.z = sideSign > 0 ? hw * 0.16 : -hw * 0.16 - 0.036;
  spokePlate.castShadow = true;
  wheelGroup.add(spokePlate);

  // Central yellow hub boss + inner collar reaching toward TT gearbox
  const hubGeo = new THREE.CylinderGeometry(0.074, 0.078, width * 0.54, 22);
  hubGeo.rotateX(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, rimMat);
  hubMesh.position.z = sideSign * 0.008;
  hubMesh.castShadow = true;
  wheelGroup.add(hubMesh);

  // Inner TT shaft coupling sleeve extending slightly inward (-sideSign) toward gearbox
  const innerSleeveGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.08, 16);
  innerSleeveGeo.rotateX(Math.PI / 2);
  const innerSleeve = new THREE.Mesh(innerSleeveGeo, rimMat);
  innerSleeve.position.z = -sideSign * (hw * 0.65);
  wheelGroup.add(innerSleeve);

  // Recessed white nylon TT double-flat axle hub + steel center retaining screw on outer face
  const socketRimGeo = new THREE.TorusGeometry(0.042, 0.008, 8, 20);
  const socketRim = new THREE.Mesh(socketRimGeo, rimMat);
  socketRim.position.z = sideSign * (hw * 0.57);
  wheelGroup.add(socketRim);

  const flatShaftGeo = new THREE.BoxGeometry(0.024, 0.048, 0.03);
  const flatShaft = new THREE.Mesh(flatShaftGeo, whiteHubMat);
  flatShaft.position.z = sideSign * (hw * 0.53);
  wheelGroup.add(flatShaft);

  const axleScrewGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.026, 12);
  axleScrewGeo.rotateX(Math.PI / 2);
  const axleScrew = new THREE.Mesh(axleScrewGeo, metalMat);
  axleScrew.position.z = sideSign * (hw * 0.56);
  wheelGroup.add(axleScrew);

  return wheelGroup;
}

/**
 * Builds a yellow TT DC Gearmotor + brushed steel motor can + optical encoder disc.
 */
function createTTGearmotor(
  yellowMat: THREE.Material,
  metalMat: THREE.Material,
  darkPlasticMat: THREE.Material,
  encoderMat: THREE.Material,
  sideSign: -1 | 1,
): { group: THREE.Group; encoderDisc: THREE.Mesh } {
  const g = new THREE.Group();

  // Yellow plastic gearbox body
  const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.19), yellowMat);
  gearbox.position.set(-0.08, 0, 0);
  gearbox.castShadow = true;
  g.add(gearbox);

  // Output axle stub extending cleanly across chassis bay gap toward wheel inner sleeve
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.24, 12), darkPlasticMat);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, 0, sideSign * 0.13);
  g.add(shaft);

  // Rear cylindrical DC brushed motor body
  const motorCan = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.24, 18), metalMat);
  motorCan.rotation.z = Math.PI / 2;
  motorCan.position.set(-0.36, 0, 0);
  motorCan.castShadow = true;
  g.add(motorCan);

  // Translucent/black endcap + rear shaft
  const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.05, 16), darkPlasticMat);
  endCap.rotation.z = Math.PI / 2;
  endCap.position.set(-0.5, 0, 0);
  g.add(endCap);

  // Slotted Optical Encoder Disc on inner gearbox shaft
  const encoderGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.015, 24);
  encoderGeo.rotateX(Math.PI / 2);
  const encoderDisc = new THREE.Mesh(encoderGeo, encoderMat);
  encoderDisc.position.set(0, 0, -sideSign * 0.12);
  g.add(encoderDisc);

  // Optical U-slot sensor bracket
  const opto = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.05), darkPlasticMat);
  opto.position.set(0.08, 0.04, -sideSign * 0.12);
  g.add(opto);

  return { group: g, encoderDisc };
}

/**
 * Builds the pressed-steel ball caster (matching image_31ec511c.png).
 */
function createBallCaster(steelMat: THREE.Material, chromeBallMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  // Diamond mounting flange
  const flange = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.14), steelMat);
  flange.position.y = -0.01;
  g.add(flange);

  // Pressed steel dome cup
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.085, 0.11, 18), steelMat);
  cup.position.y = -0.07;
  g.add(cup);

  // Chrome steel bearing ball touching ground at bottom
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.058, 20, 16), chromeBallMat);
  ball.position.y = -0.145;
  ball.castShadow = true;
  g.add(ball);

  return g;
}

/**
 * Builds the L298N Dual H-Bridge Motor Driver board (matching image_b81b90f5.png).
 */
function createL298NModule(
  pcbRedMat: THREE.Material,
  heatsinkMat: THREE.Material,
  terminalBlueMat: THREE.Material,
  silverMat: THREE.Material,
  darkChipMat: THREE.Material,
): { group: THREE.Group; ledA: THREE.MeshBasicMaterial; ledB: THREE.MeshBasicMaterial } {
  const g = new THREE.Group();

  // Red PCB (43mm x 43mm -> ~0.43 x 0.43 scene units)
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.44), pcbRedMat);
  pcb.castShadow = true;
  g.add(pcb);

  // Tall black anodized finned heatsink at rear edge
  const hsBase = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.24), heatsinkMat);
  hsBase.position.set(-0.14, 0.13, 0);
  hsBase.castShadow = true;
  g.add(hsBase);

  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.018), heatsinkMat);
    fin.position.set(-0.17, 0.13, i * 0.048);
    g.add(fin);
  }

  // L298N IC package + silver tab bolted to heatsink
  const ic = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.15), darkChipMat);
  ic.position.set(-0.085, 0.1, 0);
  g.add(ic);

  // 3 Blue Screw Terminals (Left OUT1/2, Power 12V/GND/5V, Right OUT3/4)
  const termLeft = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.09), terminalBlueMat);
  termLeft.position.set(0.11, 0.055, -0.15);
  g.add(termLeft);

  const termRight = termLeft.clone();
  termRight.position.set(0.11, 0.055, 0.15);
  g.add(termRight);

  const termPower = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.14), terminalBlueMat);
  termPower.position.set(0.11, 0.055, 0);
  g.add(termPower);

  // 2 Silver Electrolytic Capacitors
  const capGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.085, 16);
  const cap1 = new THREE.Mesh(capGeo, silverMat);
  cap1.position.set(-0.01, 0.05, -0.075);
  g.add(cap1);

  const cap2 = cap1.clone();
  cap2.position.set(-0.01, 0.05, 0.075);
  g.add(cap2);

  // Logic pin header strip (ENA, IN1..IN4, ENB)
  const header = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.22), darkChipMat);
  header.position.set(0.19, 0.035, 0);
  g.add(header);

  // Power LED (static red) + Channel A & B PWM indicator LEDs
  const pwrLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
  );
  pwrLed.position.set(0.04, 0.018, 0.01);
  g.add(pwrLed);

  const ledA = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const ledAMesh = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), ledA);
  ledAMesh.position.set(0.04, 0.018, -0.11);
  g.add(ledAMesh);

  const ledB = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const ledBMesh = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), ledB);
  ledBMesh.position.set(0.04, 0.018, 0.11);
  g.add(ledBMesh);

  return { group: g, ledA, ledB };
}

/**
 * Builds a detailed Arduino Nano (ATmega328P) board (45mm x 18mm -> 0.45 x 0.18 scene units)
 * oriented sideways along Z so its 15-pin digital row faces the L298N logic header directly.
 */
function createArduinoNanoModule(
  pcbTealMat: THREE.Material,
  darkChipMat: THREE.Material,
  silverMat: THREE.Material,
  goldMat: THREE.Material,
  whiteButtonMat: THREE.Material,
): {
  group: THREE.Group;
  ledL: THREE.MeshBasicMaterial;
  ledTx: THREE.MeshBasicMaterial;
  ledRx: THREE.MeshBasicMaterial;
} {
  const g = new THREE.Group();

  // Classic Arduino teal PCB (width X = 0.19, length Z = 0.46)
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.018, 0.46), pcbTealMat);
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  g.add(pcb);

  // Subtle white silkscreen edge strip along both pin rows
  const silkMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.6 });
  for (const sx of [-0.072, 0.072]) {
    const silk = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.002, 0.4), silkMat);
    silk.position.set(sx, 0.01, 0.01);
    g.add(silk);
  }

  // Dual 15-pin male header strips + underlying female socket blocks
  const socketRailGeo = new THREE.BoxGeometry(0.026, 0.044, 0.39);
  const pinGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.022, 6);
  for (const sx of [-0.076, 0.076]) {
    const rail = new THREE.Mesh(socketRailGeo, darkChipMat);
    rail.position.set(sx, -0.025, 0.01);
    rail.castShadow = true;
    g.add(rail);

    for (let i = 0; i < 15; i++) {
      const pz = -0.165 + i * 0.025;
      const pin = new THREE.Mesh(pinGeo, goldMat);
      pin.position.set(sx, 0.016, pz);
      g.add(pin);
    }
  }

  // Mini-USB Type-B receptacle protruding cleanly from the -Z end
  const usbShell = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.048, 0.092), silverMat);
  usbShell.position.set(0, 0.028, -0.205);
  usbShell.castShadow = true;
  g.add(usbShell);

  const usbCavity = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.028, 0.014), darkChipMat);
  usbCavity.position.set(0, 0.028, -0.248);
  g.add(usbCavity);

  // ATmega328P TQFP-32 Microcontroller rotated 45° at center
  const leadFrame = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.008, 0.098), silverMat);
  leadFrame.position.set(0, 0.012, 0.015);
  leadFrame.rotation.y = Math.PI / 4;
  g.add(leadFrame);

  const mcu = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.016, 0.076), darkChipMat);
  mcu.position.set(0, 0.018, 0.015);
  mcu.rotation.y = Math.PI / 4;
  mcu.castShadow = true;
  g.add(mcu);

  // Tactile RESET push-button
  const rstBase = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.016, 0.036), silverMat);
  rstBase.position.set(0, 0.016, 0.125);
  g.add(rstBase);

  const rstCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.016, 12), whiteButtonMat);
  rstCap.position.set(0, 0.028, 0.125);
  g.add(rstCap);

  // 16MHz silver crystal resonator
  const crystal = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.014, 0.022), silverMat);
  crystal.position.set(-0.025, 0.015, -0.078);
  g.add(crystal);

  // ICSP 2x3 programming header pins at the +Z end
  for (let r = 0; r < 2; r++) {
    for (let c = -1; c <= 1; c++) {
      const icspPin = new THREE.Mesh(pinGeo, goldMat);
      icspPin.position.set(c * 0.024, 0.019, 0.18 + r * 0.024);
      g.add(icspPin);
    }
  }

  // 4 SMD Status LEDs: PWR (green static), TX (amber), RX (cyan), L / D13 (yellow)
  const smdGeo = new THREE.BoxGeometry(0.014, 0.008, 0.018);
  const pwrLed = new THREE.Mesh(smdGeo, new THREE.MeshBasicMaterial({ color: 0x10b981 }));
  pwrLed.position.set(-0.036, 0.013, -0.13);
  g.add(pwrLed);

  const ledL = new THREE.MeshBasicMaterial({ color: 0x334155 });
  const lMesh = new THREE.Mesh(smdGeo, ledL);
  lMesh.position.set(-0.012, 0.013, -0.13);
  g.add(lMesh);

  const ledTx = new THREE.MeshBasicMaterial({ color: 0x334155 });
  const txMesh = new THREE.Mesh(smdGeo, ledTx);
  txMesh.position.set(0.012, 0.013, -0.13);
  g.add(txMesh);

  const ledRx = new THREE.MeshBasicMaterial({ color: 0x334155 });
  const rxMesh = new THREE.Mesh(smdGeo, ledRx);
  rxMesh.position.set(0.036, 0.013, -0.13);
  g.add(rxMesh);

  return { group: g, ledL, ledTx, ledRx };
}

/**
 * Adds 6 realistic arched Dupont jumper wires linking Arduino Nano D5-D10 to L298N ENA,IN1-IN4,ENB.
 */
function createJumperHarness(
  nanoX: number,
  nanoY: number,
  l298nHeaderX: number,
  l298nHeaderY: number,
): { group: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const g = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // [nanoZ, l298nZ, hexColor, archHeight]
  const wires: Array<[number, number, number, number]> = [
    [-0.105, -0.092, 0xf97316, 0.095], // D5 -> ENA (Orange PWM)
    [-0.06, -0.055, 0xeab308, 0.08],   // D7 -> IN1 (Yellow)
    [-0.015, -0.018, 0x22c55e, 0.072], // D8 -> IN2 (Green)
    [0.03, 0.018, 0x3b82f6, 0.072],    // D9 -> IN3 (Blue)
    [0.075, 0.055, 0xa855f7, 0.08],    // D10 -> IN4 (Purple)
    [0.12, 0.092, 0x22d3ee, 0.095],    // D6 -> ENB (Cyan PWM)
  ];

  const dupontHousingGeo = new THREE.BoxGeometry(0.022, 0.036, 0.02);
  const dupontMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 });
  disposables.push(dupontHousingGeo, dupontMat);

  for (const [nz, lz, colorHex, arch] of wires) {
    const start = new THREE.Vector3(nanoX, nanoY + 0.028, nz);
    const mid = new THREE.Vector3(
      (nanoX + l298nHeaderX) * 0.5,
      Math.max(nanoY, l298nHeaderY) + arch,
      (nz + lz) * 0.5,
    );
    const end = new THREE.Vector3(l298nHeaderX, l298nHeaderY + 0.026, lz);
    const curve = new THREE.CatmullRomCurve3([start, mid, end]);
    const tubeGeo = new THREE.TubeGeometry(curve, 14, 0.0085, 6, false);
    const wireMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.05 });
    disposables.push(tubeGeo, wireMat);

    const mesh = new THREE.Mesh(tubeGeo, wireMat);
    mesh.castShadow = true;
    g.add(mesh);

    const plugA = new THREE.Mesh(dupontHousingGeo, dupontMat);
    plugA.position.set(nanoX, nanoY + 0.014, nz);
    g.add(plugA);

    const plugB = new THREE.Mesh(dupontHousingGeo, dupontMat);
    plugB.position.set(l298nHeaderX, l298nHeaderY + 0.014, lz);
    g.add(plugB);
  }

  return { group: g, disposables };
}

/**
 * Builds an HC-SR04 Ultrasonic Sensor (matching image_5521f042.png).
 */
function createHCSR04Module(
  pcbBlueMat: THREE.Material,
  aluminumMat: THREE.Material,
  darkMeshMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  // Blue HC-SR04 PCB (45mm wide x 20mm tall -> 0.44 x 0.20)
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.2, 0.44), pcbBlueMat);
  pcb.position.y = 0.11;
  pcb.castShadow = true;
  g.add(pcb);

  // Mounting bracket foot
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.22), darkMeshMat);
  bracket.position.set(-0.02, 0.012, 0);
  g.add(bracket);

  // Twin cylindrical ultrasonic transducer barrels (T & R) facing +X
  const barrelGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.12, 22);
  barrelGeo.rotateZ(Math.PI / 2);

  const innerGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.02, 18);
  innerGeo.rotateZ(Math.PI / 2);

  for (const zOff of [-0.125, 0.125]) {
    const barrel = new THREE.Mesh(barrelGeo, aluminumMat);
    barrel.position.set(0.065, 0.11, zOff);
    barrel.castShadow = true;
    g.add(barrel);

    const meshCap = new THREE.Mesh(innerGeo, darkMeshMat);
    meshCap.position.set(0.118, 0.11, zOff);
    g.add(meshCap);
  }

  return g;
}

/**
 * Builds a 3D curved wheel-rotation direction arc around a wheel for Floating Mode.
 */
function createSpinArcIndicator(colorHex: number, forward: boolean): THREE.Group {
  const g = new THREE.Group();
  const radius = 0.43;
  const startAngle = forward ? Math.PI * 0.72 : Math.PI * 0.28;
  const endAngle = forward ? Math.PI * 0.22 : Math.PI * 0.78;
  const steps = 16;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.lerp(startAngle, endAngle, i / steps);
    pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(curve, 16, 0.018, 8, false);
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
  const tube = new THREE.Mesh(tubeGeo, mat);
  g.add(tube);

  // Arrowhead cone at endAngle
  const tipPos = pts[pts.length - 1];
  const prevPos = pts[pts.length - 2];
  const dir = tipPos.clone().sub(prevPos).normalize();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 10), mat);
  cone.position.copy(tipPos);
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.add(cone);

  return g;
}

/**
 * Builds a straight 3D vector arrow along +X for wheel & resultant velocity visualization.
 */
function createVectorArrow(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 10), mat);
  shaft.rotation.z = -Math.PI / 2;
  shaft.position.x = 0.5;
  shaft.name = 'shaft';
  g.add(shaft);

  const head = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.14, 12), mat);
  head.rotation.z = -Math.PI / 2;
  head.position.x = 1.04;
  head.name = 'head';
  g.add(head);

  return g;
}

export function buildRobotModel(maxAnisotropy: number): RobotVisualHandles {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  // Materials — satin-matte charcoal black acrylic (avoids harsh mirror glare)
  const acrylicMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x181c24,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.32,
    }),
  );
  const nylonStandoffMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.05 }),
  );
  const yellowRimMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.34, metalness: 0.06 }),
  );
  const tireTex = track(createTireTreadTexture(maxAnisotropy));
  const tireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tireTex,
      bumpMap: tireTex,
      bumpScale: 0.018,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const lugMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.84,
      metalness: 0.03,
    }),
  );
  const encoderTex = track(createEncoderDiscTexture(maxAnisotropy));
  const encoderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: encoderTex,
      roughness: 0.55,
      metalness: 0.1,
      transparent: true,
    }),
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb8c4d4, roughness: 0.28, metalness: 0.86 }),
  );
  const chromeBallMat = track(
    new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.08, metalness: 0.96 }),
  );
  const darkPlasticMat = track(
    new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.65, metalness: 0.1 }),
  );
  const pcbRedMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc91d22, roughness: 0.36, metalness: 0.12 }),
  );
  const heatsinkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x151820, roughness: 0.32, metalness: 0.78 }),
  );
  const terminalBlueMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1b74e4, roughness: 0.38, metalness: 0.08 }),
  );
  const pcbBlueMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0b66a8, roughness: 0.36, metalness: 0.12 }),
  );
  const darkMeshMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.85, metalness: 0.2 }),
  );

  // 1. Bottom & Top Black Acrylic Decks
  const deckThick = 0.032;
  const bottomGeo = track(createAcrylicDeckGeometry(deckThick, false));
  const bottomDeck = new THREE.Mesh(bottomGeo, acrylicMat);
  bottomDeck.position.y = 0.205;
  bottomDeck.castShadow = true;
  bottomDeck.receiveShadow = true;
  bodyGroup.add(bottomDeck);

  const topGeo = track(createAcrylicDeckGeometry(deckThick, true));
  const topDeck = new THREE.Mesh(topGeo, acrylicMat);
  topDeck.position.y = 0.64;
  topDeck.castShadow = true;
  topDeck.receiveShadow = true;
  bodyGroup.add(topDeck);

  // 6 White Nylon Hex Standoffs connecting bottom and top decks (all clear of wheel bays!)
  const standoffGeo = track(new THREE.CylinderGeometry(0.03, 0.03, 0.41, 6));
  const screwGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 10));
  const standoffCoords: Array<[number, number]> = [
    [0.76, -0.44],
    [0.76, 0.44],
    [0.48, -0.68],
    [0.48, 0.68],
    [-0.66, -0.54],
    [-0.66, 0.54],
  ];
  for (const [sx, sz] of standoffCoords) {
    const post = new THREE.Mesh(standoffGeo, nylonStandoffMat);
    post.position.set(sx, 0.435, sz);
    post.castShadow = true;
    bodyGroup.add(post);

    const screw = new THREE.Mesh(screwGeo, darkPlasticMat);
    screw.position.set(sx, 0.68, sz);
    bodyGroup.add(screw);
  }

  // 2. Two Front & Rear Pressed-Steel Ball Casters under bottom deck (bottom touches y = 0)
  for (const cx of [0.76, -0.76]) {
    const caster = createBallCaster(steelMat, chromeBallMat);
    caster.position.set(cx, 0.203, 0);
    bodyGroup.add(caster);
  }

  // 3. Left (-Z) and Right (+Z) Yellow TT Gearmotors, T-Brackets, Encoders, and Yellow 5-Spoke Wheels
  const wheelY = ROBOT_PARAMS.wheelRadiusM * ROBOT_PARAMS.worldScale; // 0.325
  const halfTrack = (ROBOT_PARAMS.wheelBaseM / 2) * ROBOT_PARAMS.worldScale; // 0.74

  const leftMotor = createTTGearmotor(yellowRimMat, steelMat, darkPlasticMat, encoderMat, -1);
  leftMotor.group.position.set(0, wheelY, -0.42);
  bodyGroup.add(leftMotor.group);

  const rightMotor = createTTGearmotor(yellowRimMat, steelMat, darkPlasticMat, encoderMat, 1);
  rightMotor.group.position.set(0, wheelY, 0.42);
  bodyGroup.add(rightMotor.group);

  // Acrylic/nylon T-slot mounting brackets fastening TT gearmotors to bottom deck
  const motorBracketGeo = track(new THREE.BoxGeometry(0.16, 0.11, 0.025));
  for (const zSide of [-1, 1] as const) {
    const bracket = new THREE.Mesh(motorBracketGeo, acrylicMat);
    bracket.position.set(-0.08, 0.26, zSide * 0.32);
    bodyGroup.add(bracket);
  }

  const leftWheel = createYellowWheelAssembly(
    tireMat,
    lugMat,
    yellowRimMat,
    steelMat,
    nylonStandoffMat,
    -1,
  );
  leftWheel.position.set(0, wheelY, -halfTrack);
  bodyGroup.add(leftWheel);

  const rightWheel = createYellowWheelAssembly(
    tireMat,
    lugMat,
    yellowRimMat,
    steelMat,
    nylonStandoffMat,
    1,
  );
  rightWheel.position.set(0, wheelY, halfTrack);
  bodyGroup.add(rightWheel);

  // 4. Red L298N Dual H-Bridge Motor Driver on Top Deck (rear-center)
  const l298n = createL298NModule(pcbRedMat, heatsinkMat, terminalBlueMat, steelMat, darkPlasticMat);
  l298n.group.position.set(-0.28, 0.705, 0);
  bodyGroup.add(l298n.group);

  // Subtle brass standoffs under L298N
  const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xd4a638, metalness: 0.85, roughness: 0.3 }));
  const miniPostGeo = track(new THREE.CylinderGeometry(0.016, 0.016, 0.04, 6));
  for (const [lx, lz] of [
    [-0.1, -0.18],
    [-0.1, 0.18],
    [-0.46, -0.18],
    [-0.46, 0.18],
  ]) {
    const p = new THREE.Mesh(miniPostGeo, brassMat);
    p.position.set(lx, 0.685, lz);
    bodyGroup.add(p);
  }

  // 4b. Arduino Nano (ATmega328P) Microcontroller mounted ahead of L298N + Dupont jumper wires
  const nanoTealMat = track(
    new THREE.MeshStandardMaterial({ color: 0x007b82, roughness: 0.34, metalness: 0.14 }),
  );
  const arduinoNano = createArduinoNanoModule(
    nanoTealMat,
    darkPlasticMat,
    steelMat,
    brassMat,
    nylonStandoffMat,
  );
  arduinoNano.group.position.set(0.24, 0.722, 0);
  bodyGroup.add(arduinoNano.group);

  const jumperHarness = createJumperHarness(
    0.24 - 0.076, // Arduino Nano rear digital pin row (D5-D10)
    0.73,
    -0.28 + 0.19, // L298N front logic pin header (ENA, IN1..IN4, ENB)
    0.74,
  );
  jumperHarness.disposables.forEach((d) => disposables.push(d));
  bodyGroup.add(jumperHarness.group);

  // 5. 3x HC-SR04 Ultrasonic Sensors on Front Top Deck (Left +45°, Front 0°, Right -45°)
  const sensorGroup = new THREE.Group();
  bodyGroup.add(sensorGroup);
  for (const mount of SENSOR_MOUNTS) {
    const sensor = createHCSR04Module(pcbBlueMat, steelMat, darkMeshMat);
    sensor.position.set(
      mount.localX * ROBOT_PARAMS.worldScale,
      0.678,
      -mount.localY * ROBOT_PARAMS.worldScale,
    );
    sensor.rotation.y = degToRad(mount.mountAngleDeg);
    sensorGroup.add(sensor);
  }

  // Forward heading indicator arrow etched on front top deck (clear of Arduino Nano)
  const fwdArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.13, 3),
    new THREE.MeshBasicMaterial({ color: 0x10b981 }),
  );
  fwdArrow.rotation.z = -Math.PI / 2;
  fwdArrow.position.set(0.56, 0.68, 0);
  bodyGroup.add(fwdArrow);

  // 6. Floating Learning Mode Overlay Group (wheel spin arcs + velocity vectors)
  const floatingGroup = new THREE.Group();
  floatingGroup.visible = false;
  bodyGroup.add(floatingGroup);

  const leftSpinArcFwd = createSpinArcIndicator(0x22d3ee, true);
  leftSpinArcFwd.position.set(0, wheelY, -halfTrack - 0.18);
  floatingGroup.add(leftSpinArcFwd);

  const leftSpinArcRev = createSpinArcIndicator(0xf59e0b, false);
  leftSpinArcRev.position.set(0, wheelY, -halfTrack - 0.18);
  floatingGroup.add(leftSpinArcRev);

  const rightSpinArcFwd = createSpinArcIndicator(0x22d3ee, true);
  rightSpinArcFwd.position.set(0, wheelY, halfTrack + 0.18);
  floatingGroup.add(rightSpinArcFwd);

  const rightSpinArcRev = createSpinArcIndicator(0xf59e0b, false);
  rightSpinArcRev.position.set(0, wheelY, halfTrack + 0.18);
  floatingGroup.add(rightSpinArcRev);

  const leftVelArrow = createVectorArrow(0x22d3ee);
  leftVelArrow.position.set(0, wheelY, -halfTrack);
  floatingGroup.add(leftVelArrow);

  const rightVelArrow = createVectorArrow(0x22d3ee);
  rightVelArrow.position.set(0, wheelY, halfTrack);
  floatingGroup.add(rightVelArrow);

  const resultantVelArrow = createVectorArrow(0x10b981);
  resultantVelArrow.position.set(0, 0.98, 0);
  floatingGroup.add(resultantVelArrow);

  const angularArcGroup = createSpinArcIndicator(0xfacc15, true);
  angularArcGroup.rotation.x = Math.PI / 2;
  angularArcGroup.position.set(0, 0.98, 0);
  floatingGroup.add(angularArcGroup);

  // 7. HC-SR04 Ultrasonic Sensor Ray Beams (attached to bodyGroup in robot space, updated dynamically)
  const makeBeam = () => {
    const lineGeo = track(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0)]),
    );
    const lineMat = track(new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 }));
    const line = new THREE.Line(lineGeo, lineMat);

    const coneGeo = track(new THREE.ConeGeometry(0.08, 1, 16, 1, true));
    coneGeo.rotateZ(Math.PI / 2); // point tip toward -X, base toward +X -> we'll position mid
    const coneMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.075,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const cone = new THREE.Mesh(coneGeo, coneMat);

    const hitDot = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.055, 10, 10)),
      track(new THREE.MeshBasicMaterial({ color: 0x22d3ee })),
    );

    bodyGroup.add(line);
    bodyGroup.add(cone);
    bodyGroup.add(hitDot);
    return { line, cone, hitDot };
  };

  const sensorBeams = {
    left: makeBeam(),
    front: makeBeam(),
    right: makeBeam(),
  };

  return {
    root,
    bodyGroup,
    leftWheel,
    rightWheel,
    leftEncoder: leftMotor.encoderDisc,
    rightEncoder: rightMotor.encoderDisc,
    l298nLedA: l298n.ledA,
    l298nLedB: l298n.ledB,
    nanoLedL: arduinoNano.ledL,
    nanoLedTx: arduinoNano.ledTx,
    nanoLedRx: arduinoNano.ledRx,
    floatingGroup,
    leftSpinArcFwd,
    leftSpinArcRev,
    rightSpinArcFwd,
    rightSpinArcRev,
    leftVelArrow,
    rightVelArrow,
    resultantVelArrow,
    angularArcGroup,
    sensorBeams,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

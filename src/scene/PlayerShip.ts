import * as THREE from 'three';

export interface FlightInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  vertical: number; // -1..1
  roll: number; // -1..1
  yaw: number; // -1..1
  pitch: number; // -1..1
  boost: boolean;
  brake: boolean;
}

export class PlayerShip {
  readonly group = new THREE.Group();
  readonly visualRoot = new THREE.Group();
  readonly velocity = new THREE.Vector3();

  boostEnergy = 1.0; // 0..1
  isBoosting = false;
  isAutopilot = false;
  autopilotStatus = 'CRUISE STANDBY';

  private thrusterFlames: THREE.Mesh[] = [];
  private engineGlows: THREE.PointLight[] = [];
  private navLights: THREE.Mesh[] = [];
  private scanCone: THREE.Mesh;
  private bankVisualRoll = 0;
  private bankVisualPitch = 0;

  // Upgrade multipliers
  thrustMultiplier = 1.0;

  constructor() {
    this.group.add(this.visualRoot);
    this.scanCone = this.buildShipModel();
  }

  private buildShipModel(): THREE.Mesh {
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xdbe6f4,
      metalness: 0.72,
      roughness: 0.28
    });

    const darkAlloyMat = new THREE.MeshStandardMaterial({
      color: 0x1b2638,
      metalness: 0.85,
      roughness: 0.32
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.6,
      metalness: 0.3,
      roughness: 0.2
    });

    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x0b1d33,
      emissive: 0x0c3c5c,
      emissiveIntensity: 0.55,
      metalness: 0.95,
      roughness: 0.08
    });

    // Sleek central fuselage (pointing along -Z)
    const noseGeo = new THREE.ConeGeometry(0.65, 3.2, 6);
    noseGeo.rotateX(-Math.PI / 2);
    noseGeo.scale(1.15, 0.52, 1.0);
    const nose = new THREE.Mesh(noseGeo, hullMat);
    nose.position.set(0, 0, -2.0);
    this.visualRoot.add(nose);

    const midBodyGeo = new THREE.BoxGeometry(1.5, 0.62, 2.5);
    const midBody = new THREE.Mesh(midBodyGeo, hullMat);
    midBody.position.set(0, 0.02, 0.3);
    this.visualRoot.add(midBody);

    // Armored dorsal spine
    const spineGeo = new THREE.BoxGeometry(0.55, 0.28, 2.8);
    const spine = new THREE.Mesh(spineGeo, darkAlloyMat);
    spine.position.set(0, 0.34, 0.1);
    this.visualRoot.add(spine);

    // Cockpit glass canopy
    const canopyGeo = new THREE.SphereGeometry(0.52, 16, 12);
    canopyGeo.scale(0.85, 0.45, 2.0);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 0.36, -0.85);
    this.visualRoot.add(canopy);

    // Swept delta wings (left & right)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(3.4, 1.15);
    wingShape.lineTo(3.55, 1.6);
    wingShape.lineTo(0.85, 1.35);
    wingShape.lineTo(0, 0.95);
    wingShape.closePath();

    const wingExtrude = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2
    });
    wingExtrude.rotateX(Math.PI / 2);

    const rightWing = new THREE.Mesh(wingExtrude, hullMat);
    rightWing.position.set(0.55, 0.02, -0.35);
    this.visualRoot.add(rightWing);

    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    leftWing.position.x = -0.55;
    this.visualRoot.add(leftWing);

    // Wing glowing accent strips
    const stripGeo = new THREE.BoxGeometry(2.1, 0.05, 0.09);
    const rStrip = new THREE.Mesh(stripGeo, accentMat);
    rStrip.position.set(1.9, 0.09, 0.55);
    rStrip.rotation.y = -0.32;
    this.visualRoot.add(rStrip);

    const lStrip = rStrip.clone();
    lStrip.position.x = -1.9;
    lStrip.rotation.y = 0.32;
    this.visualRoot.add(lStrip);

    // Vertical tail stabilizers
    const finGeo = new THREE.BoxGeometry(0.08, 0.95, 1.2);
    const rFin = new THREE.Mesh(finGeo, darkAlloyMat);
    rFin.position.set(1.2, 0.42, 1.15);
    rFin.rotation.z = -0.38;
    this.visualRoot.add(rFin);

    const lFin = rFin.clone();
    lFin.position.x = -1.2;
    lFin.rotation.z = 0.38;
    this.visualRoot.add(lFin);

    // Twin Ion Engine Nacelles + Dynamic Flames
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const nacelleOffsets = [-0.62, 0.62];
    for (const xOff of nacelleOffsets) {
      const nacelle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.34, 1.5, 12).rotateX(Math.PI / 2),
        darkAlloyMat
      );
      nacelle.position.set(xOff, -0.02, 1.35);
      this.visualRoot.add(nacelle);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.045, 8, 18),
        accentMat
      );
      ring.position.set(xOff, -0.02, 2.08);
      this.visualRoot.add(ring);

      const flameGeo = new THREE.ConeGeometry(0.25, 2.6, 12);
      flameGeo.rotateX(Math.PI / 2);
      flameGeo.translate(0, 0, 1.3);
      const flame = new THREE.Mesh(flameGeo, flameMat.clone());
      flame.position.set(xOff, -0.02, 2.05);
      this.visualRoot.add(flame);
      this.thrusterFlames.push(flame);
    }

    // Engine illumination light
    const engineLight = new THREE.PointLight(0x38d9ff, 3.5, 18);
    engineLight.position.set(0, 0, 2.8);
    this.visualRoot.add(engineLight);
    this.engineGlows.push(engineLight);

    // Wingtip navigation beacons
    const beaconGeo = new THREE.SphereGeometry(0.085, 8, 8);
    const redBeacon = new THREE.Mesh(
      beaconGeo,
      new THREE.MeshBasicMaterial({ color: 0xff4d6d })
    );
    redBeacon.position.set(-4.0, 0.0, 1.05);
    this.visualRoot.add(redBeacon);

    const cyanBeacon = new THREE.Mesh(
      beaconGeo,
      new THREE.MeshBasicMaterial({ color: 0x4cc9f0 })
    );
    cyanBeacon.position.set(4.0, 0.0, 1.05);
    this.visualRoot.add(cyanBeacon);
    this.navLights.push(redBeacon, cyanBeacon);

    // Forward holographic scanner cone (visible during active scans)
    const coneGeo = new THREE.ConeGeometry(4.5, 26, 20, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    coneGeo.translate(0, 0, -16);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x38f2ff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const scanCone = new THREE.Mesh(coneGeo, coneMat);
    this.visualRoot.add(scanCone);
    return scanCone;
  }

  setScanConeIntensity(intensity: number): void {
    const mat = this.scanCone.material as THREE.MeshBasicMaterial;
    mat.opacity = Math.max(0, Math.min(0.24, intensity * 0.24));
    this.scanCone.visible = mat.opacity > 0.005;
  }

  setCockpitVisibility(isFirstPerson: boolean): void {
    this.visualRoot.visible = !isFirstPerson;
  }

  updateFlight(
    dt: number,
    input: FlightInput,
    autopilotTarget: { pos: THREE.Vector3; stopDist: number; name: string } | null,
    time: number
  ): number {
    const clampedDt = Math.min(dt, 0.05);
    const baseMaxSpeed = 140 * this.thrustMultiplier;
    const boostMaxSpeed = 340 * this.thrustMultiplier;

    if (this.isAutopilot && autopilotTarget) {
      const toTarget = new THREE.Vector3().subVectors(autopilotTarget.pos, this.group.position);
      const dist = toTarget.length();
      const desiredStop = autopilotTarget.stopDist;

      if (dist <= desiredStop * 1.08) {
        // Arrived gracefully in orbital range!
        this.isAutopilot = false;
        this.velocity.multiplyScalar(0.3);
        this.autopilotStatus = `ORBITAL APPROACH: ${autopilotTarget.name}`;
      } else {
        const dir = toTarget.clone().normalize();
        const targetQuat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, -1),
          dir
        );
        this.group.quaternion.slerp(targetQuat, Math.min(1, clampedDt * 3.6));

        const remaining = Math.max(0, dist - desiredStop);
        const cruiseSpeed = Math.min(720 * this.thrustMultiplier, Math.max(38, remaining * 1.15));
        const desiredVel = dir.multiplyScalar(cruiseSpeed);
        this.velocity.lerp(desiredVel, Math.min(1, clampedDt * 3.2));
        this.isBoosting = cruiseSpeed > baseMaxSpeed * 1.1;
        this.autopilotStatus = `PULSE CRUISE → ${autopilotTarget.name}`;
      }
    } else {
      this.isAutopilot = false;

      // Rotational controls (local pitch, yaw, roll)
      const turnRate = 1.65;
      const rollRate = 2.1;
      const qPitch = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0),
        input.pitch * turnRate * clampedDt
      );
      const qYaw = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        input.yaw * turnRate * clampedDt
      );
      const qRoll = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1),
        input.roll * rollRate * clampedDt
      );

      this.group.quaternion.multiply(qYaw).multiply(qPitch).multiply(qRoll).normalize();

      // Boost capacitor
      const wantsBoost = input.boost && input.forward > 0 && this.boostEnergy > 0.05;
      this.isBoosting = wantsBoost;
      if (wantsBoost) {
        this.boostEnergy = Math.max(0, this.boostEnergy - clampedDt * 0.26);
      } else {
        this.boostEnergy = Math.min(1, this.boostEnergy + clampedDt * 0.16);
      }

      const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.group.quaternion);
      const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(this.group.quaternion);
      const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);

      const accel = (wantsBoost ? 290 : 125) * this.thrustMultiplier;
      this.velocity.addScaledVector(forwardDir, input.forward * accel * clampedDt);
      this.velocity.addScaledVector(rightDir, input.strafe * 78 * this.thrustMultiplier * clampedDt);
      this.velocity.addScaledVector(upDir, input.vertical * 65 * this.thrustMultiplier * clampedDt);

      // Inertial damping / brake
      const damping = input.brake ? 0.86 : 0.986;
      this.velocity.multiplyScalar(Math.pow(damping, clampedDt * 60));

      const maxSpd = wantsBoost ? boostMaxSpeed : baseMaxSpeed;
      if (this.velocity.length() > maxSpd) {
        this.velocity.setLength(
          THREE.MathUtils.lerp(this.velocity.length(), maxSpd, clampedDt * 4.0)
        );
      }

      const speed = this.velocity.length();
      if (wantsBoost) {
        this.autopilotStatus = 'AFTERBURNER ENGAGED';
      } else if (input.brake) {
        this.autopilotStatus = 'INERTIAL DAMPERS ACTIVE';
      } else if (speed > 12) {
        this.autopilotStatus = 'IMPULSE FLIGHT';
      } else {
        this.autopilotStatus = 'CRUISE STANDBY';
      }

      // Expressive visual ship banking in third person
      const targetBankRoll = THREE.MathUtils.clamp(-input.yaw * 0.45 - input.strafe * 0.25, -0.55, 0.55);
      const targetBankPitch = THREE.MathUtils.clamp(input.pitch * 0.14, -0.2, 0.2);
      this.bankVisualRoll = THREE.MathUtils.lerp(this.bankVisualRoll, targetBankRoll, clampedDt * 5.5);
      this.bankVisualPitch = THREE.MathUtils.lerp(this.bankVisualPitch, targetBankPitch, clampedDt * 5.5);
      this.visualRoot.rotation.z = this.bankVisualRoll;
      this.visualRoot.rotation.x = this.bankVisualPitch;
    }

    // Integrate position
    this.group.position.addScaledVector(this.velocity, clampedDt);

    // Animate thruster plumes and navigation beacons
    const speed = this.velocity.length();
    const speedRatio = Math.min(1.6, speed / baseMaxSpeed);
    const flicker = 0.88 + 0.16 * Math.sin(time * 42.0);
    const flameScaleZ = (0.25 + speedRatio * 1.15 + (this.isBoosting ? 0.95 : 0)) * flicker;
    const flameColor = this.isBoosting ? 0x9ef0ff : 0x22d3ee;

    for (const flame of this.thrusterFlames) {
      flame.scale.set(
        this.isBoosting ? 1.32 : 0.95,
        this.isBoosting ? 1.32 : 0.95,
        flameScaleZ
      );
      const mat = flame.material as THREE.MeshBasicMaterial;
      mat.color.setHex(flameColor);
      mat.opacity = Math.min(1.0, 0.45 + speedRatio * 0.45);
    }

    for (const glow of this.engineGlows) {
      glow.intensity = 2.2 + speedRatio * 4.5 + (this.isBoosting ? 4.5 : 0);
    }

    const blink = Math.sin(time * 4.2) > 0.65 ? 1.35 : 0.45;
    for (const nav of this.navLights) {
      nav.scale.setScalar(blink);
    }

    return speed;
  }

  getSpeed(): number {
    return this.velocity.length();
  }

  resetAt(position: THREE.Vector3, lookAtTarget: THREE.Vector3): void {
    this.group.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.isAutopilot = false;
    this.isBoosting = false;
    this.group.lookAt(lookAtTarget);
    this.visualRoot.rotation.set(0, 0, 0);
  }
}

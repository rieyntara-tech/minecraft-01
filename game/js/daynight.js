// daynight.js — the rift's clock. By day the sun warms the voxels; at dusk it hands over to
// the moon, the sky goes deep blue, and gravity turns over with it.

const CYCLE_SECONDS = 240;
const NIGHT_START = 0.52;
const NIGHT_END = 0.97;

const DAY_SKY = new THREE.Color(0x8fcdf0);
const DUSK_SKY = new THREE.Color(0x3a4a78);
const NIGHT_SKY = new THREE.Color(0x080e22);
const DAY_FOG = new THREE.Color(0xa8d8ee);
const NIGHT_FOG = new THREE.Color(0x0a1228);

export class DayNight {
  constructor(scene) {
    this.scene = scene;
    this.time = 0.08;
    this.day = 1;
    this.isNight = false;
    this.cycle = CYCLE_SECONDS;

    this.hemi = new THREE.HemisphereLight(0xb8d9f0, 0x4a4636, 0.65);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x94a8c8, 0.45);
    scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xffe6b8, 1.15);
    this.sun.position.set(40, 90, 20);
    scene.add(this.sun);
    this.moon = new THREE.DirectionalLight(0x90b8ff, 0.0);
    this.moon.position.set(-40, 80, -20);
    scene.add(this.moon);

    // Visible sun and moon discs, outside the fog.
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(11, 32),
      new THREE.MeshBasicMaterial({ color: 0xfff3c8, fog: false, transparent: true, opacity: 0.95 }),
    );
    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(8, 32),
      new THREE.MeshBasicMaterial({ color: 0xd8e6ff, fog: false }),
    );
    scene.add(this.sunDisc);
    scene.add(this.moonDisc);

    // A thin shell of stars that only shows at night.
    const starCount = 700;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 380;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.stars = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({ color: 0xdfe9ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 }),
    );
    scene.add(this.stars);

    scene.fog = new THREE.Fog(DAY_FOG.getHex(), 45, 150);
    scene.background = DAY_SKY.clone();
    this.apply(0);
  }

  /** Set the clock directly (used by screenshots and respawns). */
  setTime(time) {
    this.time = ((time % 1) + 1) % 1;
    this.apply(0);
  }

  /** The time string for the HUD: dawn is 06:00. */
  clockText() {
    const minutes = Math.floor(((6 * 60 + this.time * 24 * 60) % 1440) / 10) * 10;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  phaseText() {
    return this.isNight ? 'NIGHT · GRAVITY FLIPPED' : 'DAY · GRAVITY NORMAL';
  }

  /** Advance the clock; returns true when day becomes night (or the reverse). */
  update(dt) {
    const before = this.isNight;
    this.time += dt / this.cycle;
    if (this.time >= 1) {
      this.time -= 1;
      this.day += 1;
    }
    this.apply(dt);
    return before !== this.isNight;
  }

  /** Recompute sky, lights and the night rule from this.time. */
  apply(dt) {
    const angle = this.time * Math.PI * 2;
    const elevation = Math.sin(angle);
    const night = this.time >= NIGHT_START || this.time < 0.015;
    this.isNight = night;

    const dayness = Math.max(0, Math.min(1, (elevation + 0.12) / 0.5));
    const dusk = Math.max(0, 1 - Math.abs(elevation) * 3.2);
    const sky = new THREE.Color().copy(NIGHT_SKY).lerp(DAY_SKY, dayness).lerp(DUSK_SKY, dusk * 0.35);
    const fog = new THREE.Color().copy(NIGHT_FOG).lerp(DAY_FOG, dayness).lerp(DUSK_SKY, dusk * 0.25);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(fog);
    this.scene.fog.near = night ? 30 : 45;
    this.scene.fog.far = night ? 145 : 160;

    const sunDir = new THREE.Vector3(Math.cos(angle) * 0.8, elevation, Math.sin(angle) * 0.55).normalize();
    this.sun.position.copy(sunDir).multiplyScalar(140);
    this.sun.intensity = Math.max(0, elevation) * 1.25;
    this.sun.color.setHex(dusk > 0.5 ? 0xffc08a : 0xffe6b8);
    this.moon.position.copy(sunDir).multiplyScalar(-140);
    this.moon.intensity = night ? 0.5 : 0;
    this.hemi.intensity = night ? 0.22 : 0.55 + dayness * 0.2;
    this.hemi.color.setHex(night ? 0x6f8fc8 : 0xb8d9f0);
    this.ambient.intensity = night ? 0.18 : 0.35 + dayness * 0.15;
    this.ambient.color.setHex(night ? 0x4f6f9f : 0x94a8c8);

    this.sunDisc.position.copy(sunDir).multiplyScalar(300);
    this.sunDisc.lookAt(0, 0, 0);
    this.sunDisc.visible = !night && elevation > -0.15;
    this.moonDisc.position.copy(sunDir).multiplyScalar(-300);
    this.moonDisc.lookAt(0, 0, 0);
    this.moonDisc.visible = night;
    this.stars.material.opacity = night ? 0.9 : 0;
  }
}

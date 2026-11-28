// player.js — first-person movement, AABB/voxel collision and the night's upside-down gravity.
// Gravity points down by day and up by night; jumping always pushes against it.

const HALF_WIDTH = 0.3;
const BODY_HEIGHT = 1.8;
const EYE_HEIGHT = 1.62;
const WALK_SPEED = 5.3;
const SPRINT_SPEED = 8.2;
const GRAVITY = 24;
const JUMP_SPEED = 7.8;
const LOOK_SPEED = 0.0022;

export class Player {
  constructor(world, camera) {
    this.world = world;
    this.camera = camera;
    this.position = new THREE.Vector3(world.spawn.x + 0.5, world.spawn.y, world.spawn.z + 0.5);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.gravityDir = -1;
    this.eyeHeight = EYE_HEIGHT;
    this.camera.rotation.order = 'YXZ';
  }

  /** The camera-space forward direction, flattened onto the XZ plane. */
  forward() {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  /** Where the crosshair points in world space. */
  lookDirection() {
    const dir = new THREE.Vector3(0, 0, -1);
    dir.applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    return dir;
  }

  eyePosition() {
    return new THREE.Vector3(this.position.x, this.position.y + this.eyeHeight, this.position.z);
  }

  /** Center-relative positions that would overlap a solid voxel. */
  collides(px, py, pz) {
    const minX = Math.floor(px - HALF_WIDTH + 0.001);
    const maxX = Math.floor(px + HALF_WIDTH - 0.001);
    const minY = Math.floor(py + 0.001);
    const maxY = Math.floor(py + BODY_HEIGHT - 0.001);
    const minZ = Math.floor(pz - HALF_WIDTH + 0.001);
    const maxZ = Math.floor(pz + HALF_WIDTH - 0.001);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (this.world.collidesAt(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  respawn() {
    this.position.set(this.world.spawn.x + 0.5, this.world.spawn.y, this.world.spawn.z + 0.5);
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
  }

  update(dt, input, gravityDir) {
    this.gravityDir = gravityDir;

    // Mouse look.
    const mouse = input.takeMouse();
    this.yaw -= mouse.dx * LOOK_SPEED;
    this.pitch = Math.max(-1.54, Math.min(1.54, this.pitch - mouse.dy * LOOK_SPEED));

    // Horizontal movement relative to the camera's yaw.
    const axes = input.axes();
    const speed = input.down('ShiftLeft') || input.down('ShiftRight') ? SPRINT_SPEED : WALK_SPEED;
    const fwd = this.forward();
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const desired = new THREE.Vector3();
    desired.addScaledVector(fwd, axes.y);
    desired.addScaledVector(right, axes.x);
    if (desired.lengthSq() > 1) desired.normalize();
    desired.multiplyScalar(speed);
    const blend = this.onGround ? 16 : 6;
    this.velocity.x += (desired.x - this.velocity.x) * Math.min(1, blend * dt);
    this.velocity.z += (desired.z - this.velocity.z) * Math.min(1, blend * dt);

    // Gravity, and the jump that always pushes against it.
    if (this.onGround && input.down('Space')) {
      this.velocity.y = -gravityDir * JUMP_SPEED;
      this.onGround = false;
    }
    this.velocity.y += gravityDir * GRAVITY * dt;
    if (this.onGround && this.velocity.y * gravityDir > 0) this.velocity.y = 0;

    const wasFalling = this.velocity.y * gravityDir > 0;
    this.onGround = false;

    // Axis-separated movement, backing out of collisions a sliver at a time.
    const moveAxis = (axis, amount) => {
      if (amount === 0) return false;
      const before = this.position[axis];
      const step = Math.sign(amount) * Math.min(Math.abs(amount), 0.18);
      let moved = 0;
      let blocked = false;
      while (Math.abs(moved) < Math.abs(amount) - 1e-9) {
        const nudge = Math.sign(amount) * Math.min(0.06, Math.abs(amount) - Math.abs(moved));
        const px = axis === 'x' ? before + moved + nudge : this.position.x;
        const py = axis === 'y' ? before + moved + nudge : this.position.y;
        const pz = axis === 'z' ? before + moved + nudge : this.position.z;
        if (this.collides(px, py, pz)) {
          blocked = true;
          break;
        }
        moved += nudge;
      }
      this.position[axis] = before + moved;
      return blocked;
    };

    if (moveAxis('x', this.velocity.x * dt)) this.velocity.x = 0;
    if (moveAxis('z', this.velocity.z * dt)) this.velocity.z = 0;
    const hitY = moveAxis('y', this.velocity.y * dt);
    if (hitY) {
      if (wasFalling) {
        this.onGround = true;
        this.velocity.y = 0;
      } else {
        this.velocity.y = 0;
      }
    }

    // Keep the player inside the rift walls even if a corner is clipped.
    this.position.x = Math.max(HALF_WIDTH, Math.min(this.world.size - HALF_WIDTH, this.position.x));
    this.position.z = Math.max(HALF_WIDTH, Math.min(this.world.size - HALF_WIDTH, this.position.z));

    this.syncCamera();
  }

  /** Place the camera from the player's current pose (also used by screenshot staging). */
  syncCamera() {
    this.camera.position.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}

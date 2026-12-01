/** Where the crowd and traffic live when the camera is not following the player. */
import type * as THREE from 'three';

/**
 * Ground point the camera looks at, 12–70 m out (straight ahead 35 m when looking at the sky): where the title
 * flyover and photo mode want people.
 */
export function crowdFocus(cam: THREE.Camera, heightAt: (x: number, z: number) => number, out: THREE.Vector3, tmp: THREE.Vector3): THREE.Vector3 {
  cam.getWorldDirection(tmp);
  const p = cam.position;
  const above = p.y - heightAt(p.x, p.z);
  const hl = Math.hypot(tmp.x, tmp.z) || 1;
  let d = tmp.y < -0.02 ? (above / -tmp.y) * hl : 35;
  d = Math.min(70, Math.max(12, d));
  out.set(p.x + (tmp.x / hl) * d, 0, p.z + (tmp.z / hl) * d);
  out.y = heightAt(out.x, out.z);
  return out;
}

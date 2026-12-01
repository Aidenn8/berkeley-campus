/**
 * BatchedMesh uploads kept out of the render passes.
 *
 * A BatchedMesh rewrites its draw list (and re-uploads it as a texture) while it is being drawn: in the shadow
 * pass and again in the main pass when per-object culling or sorting is on, and whenever its visibility
 * changed. On tile-based GPUs (Apple silicon, phones) a texture upload in the middle of a pass ends that pass:
 * the whole multisampled colour and depth target goes out to memory and is read back in, about 2 ms a frame
 * at 2x on an M2. Meshes set up with `prepareBatched` and flushed with `uploadBatched` in the frame's update
 * (after their visibility or colours changed) upload nothing mid-pass.
 */
import type * as THREE from 'three';

interface BatchedInternals {
  _visibilityChanged: boolean;
  _updateDrawParameters(camera: THREE.Camera, geometry: THREE.BufferGeometry, material: THREE.Material): void;
  _indirectTexture: THREE.DataTexture | null;
  _colorsTexture: THREE.DataTexture | null;
  _matricesTexture: THREE.DataTexture | null;
}

/** No per-object culling or sorting: the draw list then changes only when visibility does. */
export function prepareBatched(mesh: THREE.BatchedMesh): void {
  mesh.perObjectFrustumCulled = false;
  mesh.sortObjects = false;
}

/**
 * Rebuilds the draw list if visibility changed and uploads the draw list, colours and matrices if they
 * changed, now (call from the frame's update, before rendering). Cheap when nothing changed.
 */
export function uploadBatched(renderer: THREE.WebGLRenderer, mesh: THREE.BatchedMesh, camera: THREE.Camera): void {
  const m = mesh as unknown as BatchedInternals;
  if (m._visibilityChanged && typeof m._updateDrawParameters === 'function') {
    m._updateDrawParameters(camera, mesh.geometry, (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material);
  }
  for (const t of [m._indirectTexture, m._colorsTexture, m._matricesTexture]) {
    // initTexture uploads only when the texture's version moved on since its last upload.
    if (t) renderer.initTexture(t);
  }
}

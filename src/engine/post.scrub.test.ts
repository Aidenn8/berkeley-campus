import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BLOOM_SCRUB_TO, scrubBloomInput } from './post';

describe('bloom NaN scrub', () => {
  it('patches the installed three.js bright-pass shader', () => {
    const bloom = new UnrealBloomPass(new THREE.Vector2(64, 64), 0.3, 0.5, 1);
    expect(scrubBloomInput(bloom)).toBe(true);
    expect(bloom.materialHighPassFilter.fragmentShader).toContain(BLOOM_SCRUB_TO);
    bloom.dispose();
  });
});

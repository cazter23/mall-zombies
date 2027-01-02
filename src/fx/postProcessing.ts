// =============================================================================
// POST-PROCESSING PIPELINE
// Wraps the two-pass render (world scene + depth-cleared first-person viewmodel)
// in a Single-Resolve MSAA HalfFloat EffectComposer:
//   1. World RenderPass: on High, draws into a dedicated MSAA sceneTarget (samples = cfg.msaaSamples,
//      stencilBuffer for zombieRim) and resolves ONCE into the composer's non-MSAA readBuffer (samples = 0).
//      On Low (or Off + VHS), draws directly into readBuffer (samples = 0).
//   2. UnrealBloomPass (High only; world emissives only; runs on samples = 0)
//   3. Viewmodel RenderPass (depth cleared on readBuffer so the gun never clips walls and muzzle flash never blooms)
//   4. Fused FinalPass (Grade + VHS + CinemaLens + ACES Filmic Tone Mapping + Linear-to-sRGB in one shader)
//   5. FXAAPass (Low only; lightweight anti-aliasing when MSAA is off)
// QUALITY (setQuality, Settings > Video > Visual effects):
//   high  everything above (the default)
//   low   no bloom, no lens pass, no MSAA: world + gun + fused final pass + FXAA
//   off   no composer at all: the world and the gun are drawn straight to the screen (the cheapest path); a zone grade
//         keeps only its exposure there. With the VHS filter on, Off draws like Low instead (the filter needs the composer)
// Automatically tracks renderer.getPixelRatio() and canvas dimensions so Video settings
// ("Render resolution" slider and Low/Medium/High presets) work seamlessly.
// =============================================================================

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { atmosphere } from '../config/environment.ts';
import { look } from '../config/look.ts';

export type PostProcessingQuality = 'high' | 'low' | 'off';

export interface PostProcessingGrade {
  exposure?: number;
  tint: readonly [number, number, number];
  saturation: number;
  contrast: number;
  vignette?: number;
}

export interface PostProcessingViewmodel {
  scene: THREE.Scene;
  camera: THREE.Camera;
}

export interface PostProcessingOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  viewmodel: PostProcessingViewmodel;
}

export interface PostProcessingRenderOptions {
  showViewmodel?: boolean;
  speedAmount?: number;
  grade?: PostProcessingGrade | null;
}

export interface PassView<U extends Record<string, THREE.IUniform>> {
  enabled: boolean;
  uniforms: U;
}

export interface PostProcessingPipeline {
  composer: EffectComposer;
  sceneTarget: THREE.WebGLRenderTarget;
  bloomPass: UnrealBloomPass;
  finalPass: ShaderPass;
  lensPass: PassView<{
    aberration: THREE.IUniform<number>;
    vignetteStrength: THREE.IUniform<number>;
    vignetteSoftness: THREE.IUniform<number>;
  }>;
  gradePass: PassView<{
    tint: THREE.IUniform<THREE.Vector3>;
    saturation: THREE.IUniform<number>;
    contrast: THREE.IUniform<number>;
  }>;
  vhsPass: PassView<{
    time: THREE.IUniform<number>;
    strength: THREE.IUniform<number>;
    resolution: THREE.IUniform<THREE.Vector2>;
    scanlines: THREE.IUniform<number>;
    bleed: THREE.IUniform<number>;
    wobble: THREE.IUniform<number>;
    grain: THREE.IUniform<number>;
    desaturate: THREE.IUniform<number>;
    band: THREE.IUniform<THREE.Vector4>;
  }>;
  setQuality(next: PostProcessingQuality): void;
  readonly quality: PostProcessingQuality;
  readonly usesComposer: boolean;
  readonly worldTarget: THREE.WebGLRenderTarget | null;
  render(options?: PostProcessingRenderOptions): void;
  dispose(): void;
}

interface PostProcessingConfig {
  exposure: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  aberrationBase: number;
  aberrationSprintBoost: number;
  vignetteStrength: number;
  vignetteSoftness: number;
  msaaSamples?: number;
}

// Fused final post-processing shader: combines Zone Grade + VHS filter + Cinema Lens (edge chromatic aberration &
// vignette) + ACES Filmic Tone Mapping + Linear-to-sRGB transfer into a single full-screen pass. Inactive stages
// skip cleanly via uniform flags so nothing recompiles when crossing zones, sprinting, or toggling settings.
const FinalPostShader = {
  name: 'FinalPostShader',
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1 },
    // Grade
    uGradeEnabled: { value: 0 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    // VHS
    uVhsEnabled: { value: 0 },
    uVhsTime: { value: 0 },
    uVhsStrength: { value: 0 },
    uResolution: { value: new THREE.Vector2(800, 600) },
    uVhsScanlines: { value: 0 },
    uVhsBleed: { value: 0 },
    uVhsWobble: { value: 0 },
    uVhsGrain: { value: 0 },
    uVhsDesaturate: { value: 0 },
    uVhsBand: { value: new THREE.Vector4(0, 0, 0, 0) }, // height, speed, shift, streaks
    // Cinema lens
    uLensEnabled: { value: 1 },
    uAberration: { value: 0.0008 },
    uVignetteStrength: { value: 0.22 },
    uVignetteSoftness: { value: 0.55 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uGradeEnabled;
    uniform vec3 uTint;
    uniform float uSaturation;
    uniform float uContrast;

    uniform float uVhsEnabled;
    uniform float uVhsTime;
    uniform float uVhsStrength;
    uniform vec2 uResolution;
    uniform float uVhsScanlines;
    uniform float uVhsBleed;
    uniform float uVhsWobble;
    uniform float uVhsGrain;
    uniform float uVhsDesaturate;
    uniform vec4 uVhsBand;

    uniform float uLensEnabled;
    uniform float uAberration;
    uniform float uVignetteStrength;
    uniform float uVignetteSoftness;

    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    // Exact Three.js ACESFilmicToneMapping + sRGBTransferOETF, self-contained so it compiles cleanly whether
    // finalPass draws to screen (High / Off+VHS) or to a HalfFloat render target (Medium before FXAA).
    vec3 mallAcesToneMap(vec3 color, float exposure) {
      const mat3 ACESInputMat = mat3(
        vec3(0.59719, 0.07600, 0.02840),
        vec3(0.35458, 0.90834, 0.13383),
        vec3(0.04823, 0.01566, 0.83777)
      );
      const mat3 ACESOutputMat = mat3(
        vec3( 1.60475, -0.10208, -0.00327),
        vec3(-0.53108,  1.10813, -0.07276),
        vec3(-0.07367, -0.00605,  1.07602)
      );
      color *= exposure / 0.6;
      color = ACESInputMat * color;
      vec3 a = color * (color + 0.0245786) - 0.000090537;
      vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
      color = ACESOutputMat * (a / b);
      return clamp(color, 0.0, 1.0);
    }

    vec4 mallLinearToSRGB(vec4 value) {
      return vec4(
        mix(
          pow(value.rgb, vec3(0.41666)) * 1.055 - vec3(0.055),
          value.rgb * 12.92,
          vec3(lessThanEqual(value.rgb, vec3(0.0031308)))
        ),
        value.a
      );
    }

    vec3 applyGrade(vec3 rgb) {
      if (uGradeEnabled < 0.5) return rgb;
      vec3 c = max(rgb * uTint, vec3(0.0));
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(luma), c, uSaturation), vec3(0.0));
      vec3 safe = max(c, vec3(0.0001));
      c = 0.18 * pow(safe / 0.18, vec3(uContrast));
      return min(c, vec3(12.0));
    }

    void main() {
      vec3 color;
      float alpha;

      if (uVhsEnabled > 0.5 && uVhsStrength > 0.0) {
        vec2 uv = vUv;
        // The tracking band rolls down the screen; inside it the picture tears sideways and streaks.
        float bandY = 1.0 - fract(uVhsTime * uVhsBand.y);
        float inBand = 1.0 - smoothstep(0.0, uVhsBand.x, abs(uv.y - bandY));
        float line = floor(uv.y * uResolution.y);
        uv.x += sin(uv.y * 40.0 + uVhsTime * 1.7) * uVhsWobble * uVhsStrength;
        uv.x += (hash(vec2(line, floor(uVhsTime * 30.0))) - 0.5) * uVhsBand.z * inBand * uVhsStrength;

        vec2 offset = vUv - vec2(0.5);
        vec2 lensShift = uLensEnabled > 0.5 ? offset * (dot(offset, offset) * 2.2) * uAberration : vec2(0.0);
        // Colour bleed: red and blue smeared to either side of the brightness.
        float b = uVhsBleed * uVhsStrength;
        vec4 center = texture2D(tDiffuse, uv);
        color.r = (applyGrade(texture2D(tDiffuse, uv + lensShift + vec2(b, 0.0)).rgb).r +
                   applyGrade(texture2D(tDiffuse, uv + lensShift + vec2(b * 2.0, 0.0)).rgb).r) * 0.5;
        color.g = applyGrade(center.rgb).g;
        color.b = (applyGrade(texture2D(tDiffuse, uv - lensShift - vec2(b, 0.0)).rgb).b +
                   applyGrade(texture2D(tDiffuse, uv - lensShift - vec2(b * 2.0, 0.0)).rgb).b) * 0.5;
        alpha = center.a;

        float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(color, vec3(luma), uVhsDesaturate * uVhsStrength);
        // Scanlines (one dark line every 2 screen pixels), grain, and the band's streaks.
        float scan = 0.5 + 0.5 * cos(vUv.y * uResolution.y * 3.14159265);
        color *= 1.0 - uVhsScanlines * uVhsStrength * scan;
        float n = hash(vUv * uResolution + fract(uVhsTime) * 100.0) - 0.5;
        color += n * uVhsGrain * uVhsStrength * (0.4 + luma);
        color += inBand * uVhsBand.w * uVhsStrength * step(0.985, hash(vec2(floor(vUv.x * uResolution.x * 0.25), line + floor(uVhsTime * 24.0))));
        color = max(color, vec3(0.0));

        if (uLensEnabled > 0.5) {
          float vig = 1.0 - smoothstep(0.8 - uVignetteSoftness, 0.8, length(offset));
          color = mix(color * (1.0 - uVignetteStrength), color, vig);
        }
      } else if (uLensEnabled > 0.5) {
        vec2 offset = vUv - vec2(0.5);
        float distSq = dot(offset, offset);
        // Radial chromatic aberration only near the outer screen edges (center crosshair is 100% untouched)
        vec2 shift = offset * (distSq * 2.2) * uAberration;
        vec4 center = texture2D(tDiffuse, vUv);
        if (uAberration > 0.0) {
          color.r = applyGrade(texture2D(tDiffuse, vUv + shift).rgb).r;
          color.g = applyGrade(center.rgb).g;
          color.b = applyGrade(texture2D(tDiffuse, vUv - shift).rgb).b;
        } else {
          color = applyGrade(center.rgb);
        }
        alpha = center.a;

        // Subtle corner vignette
        float vig = 1.0 - smoothstep(0.8 - uVignetteSoftness, 0.8, length(offset));
        color = mix(color * (1.0 - uVignetteStrength), color, vig);
      } else {
        vec4 center = texture2D(tDiffuse, vUv);
        color = applyGrade(center.rgb);
        alpha = center.a;
      }

      color = mallAcesToneMap(color, uExposure);
      gl_FragColor = mallLinearToSRGB(vec4(color, alpha));
    }
  `,
};

/** How strong the VHS filter is for a setting value ('off' | 'subtle' | 'full'). */
export function vhsStrength(mode: string = look.runtime.vhs): number {
  return (look.vhs.strength as Record<string, number | undefined>)[mode] ?? 0;
}

export function createPostProcessing({ renderer, scene, camera, viewmodel }: PostProcessingOptions): PostProcessingPipeline {
  const cfg: PostProcessingConfig = atmosphere.postProcessing ?? {
    exposure: 1.06,
    bloomStrength: 0.25,
    bloomRadius: 0.35,
    bloomThreshold: 0.9,
    aberrationBase: 0.0008,
    aberrationSprintBoost: 0.0018,
    vignetteStrength: 0.22,
    vignetteSoftness: 0.55,
    msaaSamples: 2,
  };

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.exposure;

  let lastWidth = Math.max(1, window.innerWidth);
  let lastHeight = Math.max(1, window.innerHeight);
  let lastPixelRatio = renderer.getPixelRatio();
  const highSamples = cfg.msaaSamples ?? 2;

  const pixelW = Math.max(1, Math.floor(lastWidth * lastPixelRatio));
  const pixelH = Math.max(1, Math.floor(lastHeight * lastPixelRatio));

  // Dedicated MSAA target for the initial world render on High only (stencilBuffer kept for zombieRim straggler outlines).
  // The composer's own ping-pong buffers stay at samples: 0 so post-processing never pays redundant MSAA resolves.
  const sceneTarget = new THREE.WebGLRenderTarget(pixelW, pixelH, {
    type: THREE.HalfFloatType,
    samples: highSamples,
    stencilBuffer: true,
  });
  sceneTarget.texture.name = 'PostProcessing.sceneMSAA';

  const renderTarget = new THREE.WebGLRenderTarget(pixelW, pixelH, {
    type: THREE.HalfFloatType,
    samples: 0,
    stencilBuffer: true,
  });

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(lastPixelRatio);
  composer.setSize(lastWidth, lastHeight);

  // One-shot resolve blit from MSAA sceneTarget.texture into the composer's non-MSAA readBuffer.
  const resolveUniforms = THREE.UniformsUtils.clone(CopyShader.uniforms);
  const resolveMaterial = new THREE.ShaderMaterial({
    name: 'SceneResolveCopy',
    uniforms: resolveUniforms,
    vertexShader: CopyShader.vertexShader,
    fragmentShader: CopyShader.fragmentShader,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const resolveQuad = new FullScreenQuad(resolveMaterial);

  let quality: PostProcessingQuality = 'high';

  const worldPass = new RenderPass(scene, camera);
  worldPass.render = (r: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) => {
    const oldAutoClear = r.autoClear;
    r.autoClear = false;
    const useMsaa = quality === 'high' && sceneTarget.samples > 0 && !worldPass.renderToScreen;
    if (useMsaa) {
      r.setRenderTarget(sceneTarget);
      r.clear(r.autoClearColor, r.autoClearDepth, r.autoClearStencil);
      r.render(scene, camera);
      // Switching to readBuffer triggers Three.js's single gl.blitFramebuffer resolve of sceneTarget -> sceneTarget.texture.
      resolveUniforms.tDiffuse.value = sceneTarget.texture;
      r.setRenderTarget(readBuffer);
      resolveQuad.render(r);
    } else {
      r.setRenderTarget(worldPass.renderToScreen ? null : readBuffer);
      r.clear(r.autoClearColor, r.autoClearDepth, r.autoClearStencil);
      r.render(scene, camera);
    }
    r.autoClear = oldAutoClear;
  };
  composer.addPass(worldPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(lastWidth, lastHeight),
    cfg.bloomStrength,
    cfg.bloomRadius,
    cfg.bloomThreshold,
  );
  composer.addPass(bloomPass);

  // Composite the first-person gun after bloom. Its muzzle flash is centimetres from the camera;
  // blooming that sprite turns a local burst into a full-screen white flash.
  const viewmodelPass = new RenderPass(viewmodel.scene, viewmodel.camera);
  viewmodelPass.clear = false;
  viewmodelPass.render = (r: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) => {
    const oldAutoClear = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(viewmodelPass.renderToScreen ? null : readBuffer);
    r.clearDepth();
    r.render(viewmodel.scene, viewmodel.camera);
    r.autoClear = oldAutoClear;
  };
  composer.addPass(viewmodelPass);

  const finalPass = new ShaderPass(FinalPostShader);
  const fu = finalPass.uniforms as {
    uExposure: THREE.IUniform<number>;
    uGradeEnabled: THREE.IUniform<number>;
    uTint: THREE.IUniform<THREE.Vector3>;
    uSaturation: THREE.IUniform<number>;
    uContrast: THREE.IUniform<number>;
    uVhsEnabled: THREE.IUniform<number>;
    uVhsTime: THREE.IUniform<number>;
    uVhsStrength: THREE.IUniform<number>;
    uResolution: THREE.IUniform<THREE.Vector2>;
    uVhsScanlines: THREE.IUniform<number>;
    uVhsBleed: THREE.IUniform<number>;
    uVhsWobble: THREE.IUniform<number>;
    uVhsGrain: THREE.IUniform<number>;
    uVhsDesaturate: THREE.IUniform<number>;
    uVhsBand: THREE.IUniform<THREE.Vector4>;
    uLensEnabled: THREE.IUniform<number>;
    uAberration: THREE.IUniform<number>;
    uVignetteStrength: THREE.IUniform<number>;
    uVignetteSoftness: THREE.IUniform<number>;
  };
  fu.uAberration.value = cfg.aberrationBase;
  fu.uVignetteStrength.value = cfg.vignetteStrength;
  fu.uVignetteSoftness.value = cfg.vignetteSoftness;
  composer.addPass(finalPass);

  // Thin compatibility views over the fused final pass's uniforms so callers and tests inspecting gradePass /
  // vhsPass / lensPass keep working without paying extra full-screen passes.
  const gradePass = {
    get enabled() { return fu.uGradeEnabled.value > 0.5; },
    set enabled(v: boolean) { fu.uGradeEnabled.value = v ? 1 : 0; },
    uniforms: { tint: fu.uTint, saturation: fu.uSaturation, contrast: fu.uContrast },
  };
  const vhsPass = {
    get enabled() { return fu.uVhsEnabled.value > 0.5; },
    set enabled(v: boolean) { fu.uVhsEnabled.value = v ? 1 : 0; },
    uniforms: {
      time: fu.uVhsTime,
      strength: fu.uVhsStrength,
      resolution: fu.uResolution,
      scanlines: fu.uVhsScanlines,
      bleed: fu.uVhsBleed,
      wobble: fu.uVhsWobble,
      grain: fu.uVhsGrain,
      desaturate: fu.uVhsDesaturate,
      band: fu.uVhsBand,
    },
  };
  const lensPass = {
    get enabled() { return fu.uLensEnabled.value > 0.5; },
    set enabled(v: boolean) { fu.uLensEnabled.value = v ? 1 : 0; },
    uniforms: {
      aberration: fu.uAberration,
      vignetteStrength: fu.uVignetteStrength,
      vignetteSoftness: fu.uVignetteSoftness,
    },
  };

  // Lightweight FXAA fallback only on Low (where MSAA is disabled). Kept permanently in the pass list so switching never rebuilds.
  const fxaaPass = new ShaderPass(FXAAShader);
  fxaaPass.uniforms.resolution.value.set(1 / pixelW, 1 / pixelH);
  fxaaPass.enabled = false;
  composer.addPass(fxaaPass);

  // High / low / off (see the header). Switching only flips flags and sceneTarget's MSAA sample count, so it is safe mid-run.
  function setQuality(next: PostProcessingQuality): void {
    if (!['high', 'low', 'off'].includes(next)) throw new Error(`postProcessing: unknown quality "${next}"`);
    if (next === quality) return;
    quality = next;
    bloomPass.enabled = next === 'high';
    lensPass.enabled = next === 'high';
    fxaaPass.enabled = next === 'low';
    const samples = next === 'high' ? highSamples : 0;
    if (sceneTarget.samples !== samples) {
      sceneTarget.samples = samples;
      sceneTarget.dispose(); // (frees MSAA storage on Low/Off; re-allocated on next High render)
    }
  }

  function syncSize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = renderer.getPixelRatio();
    if (width !== lastWidth || height !== lastHeight || dpr !== lastPixelRatio) {
      lastWidth = width;
      lastHeight = height;
      lastPixelRatio = dpr;
      const pw = Math.max(1, Math.floor(width * dpr));
      const ph = Math.max(1, Math.floor(height * dpr));
      sceneTarget.setSize(pw, ph);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      fxaaPass.uniforms.resolution.value.set(1 / pw, 1 / ph);
    }
  }

  return {
    composer,
    sceneTarget,
    bloomPass,
    finalPass,
    lensPass,
    setQuality,
    get quality() {
      return quality;
    },
    /** Is the frame drawn through the composer's buffers (true) or straight to the screen (false: Off, no VHS filter)? */
    get usesComposer() {
      return !(quality === 'off' && vhsStrength() === 0);
    },
    /** The active render target the world scene draws into (null when drawing straight to screen). */
    get worldTarget() {
      if (quality === 'off' && vhsStrength() === 0) return null;
      return quality === 'high' && sceneTarget.samples > 0 ? sceneTarget : composer.renderTarget1;
    },
    gradePass,
    vhsPass,
    /** grade: { exposure, tint, saturation, contrast } (fx/zoneGrading.ts), or null for none. */
    render({ showViewmodel = true, speedAmount = 0, grade = null }: PostProcessingRenderOptions = {}) {
      renderer.toneMappingExposure = cfg.exposure * (grade?.exposure ?? 1);
      const vhs = vhsStrength();
      if (quality === 'off' && vhs === 0) {
        // No composer: the world, then (depth cleared so the gun never clips walls) the gun, straight to the screen.
        renderer.setRenderTarget(null);
        renderer.clear();
        renderer.render(scene, camera);
        if (showViewmodel) {
          renderer.clearDepth();
          renderer.render(viewmodel.scene, viewmodel.camera);
        }
        return;
      }
      syncSize();
      viewmodelPass.enabled = showViewmodel;
      fu.uExposure.value = renderer.toneMappingExposure;
      vhsPass.enabled = vhs > 0;
      if (vhs > 0) {
        const u = vhsPass.uniforms;
        const V = look.vhs;
        u.strength.value = vhs;
        u.time.value = performance.now() / 1000;
        u.resolution.value.set(lastWidth * lastPixelRatio, lastHeight * lastPixelRatio);
        u.scanlines.value = V.scanlines;
        u.bleed.value = V.bleed;
        u.wobble.value = V.wobble;
        u.grain.value = V.grain;
        u.desaturate.value = V.desaturate;
        u.band.value.set(V.trackingBand.height, V.trackingBand.speed, V.trackingBand.shift, V.trackingBand.streaks);
      } else {
        fu.uVhsStrength.value = 0;
      }
      const neutral = !grade || (grade.saturation === 1 && grade.contrast === 1 && grade.tint.every((t) => t === 1));
      gradePass.enabled = !neutral;
      if (!neutral) {
        gradePass.uniforms.tint.value.fromArray(grade.tint);
        gradePass.uniforms.saturation.value = grade.saturation;
        gradePass.uniforms.contrast.value = grade.contrast;
      }
      lensPass.uniforms.aberration.value = cfg.aberrationBase + cfg.aberrationSprintBoost * speedAmount;
      lensPass.uniforms.vignetteStrength.value = Math.min(0.9, cfg.vignetteStrength + (grade?.vignette ?? 0));
      composer.render();
    },
    dispose() {
      resolveQuad.dispose();
      resolveMaterial.dispose();
      sceneTarget.dispose();
      composer.dispose();
      renderTarget.dispose();
    },
  };
}

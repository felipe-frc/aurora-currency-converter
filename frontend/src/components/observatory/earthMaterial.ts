import { ShaderMaterial, TextureLoader, type WebGLRenderer } from "three";

/** NASA Blue Marble topography and Black Marble VIIRS radiance, both equirectangular.
 * UVs come from the native globe, independent of the cartographic overlays. */
export function earthMaterial(renderer: WebGLRenderer, host: HTMLElement) {
  const high = window.innerWidth >= 1200 && renderer.capabilities.maxTextureSize >= 4096 &&
    (navigator.hardwareConcurrency || 4) >= 6 && ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) >= 4;
  const width = high ? 4096 : 2048;
  const loader = new TextureLoader();
  const uniforms = {
    terrain: { value: loader.load(`/earth/terrain-${width}.webp`, () => {
      uniforms.hasLand.value = true;
      host.dataset.terrain = String(width);
    }) },
    lights: { value: loader.load(`/earth/lights-${width}.webp`, () => {
      uniforms.hasLights.value = true;
      host.dataset.lights = String(width);
    }) },
    hasLand: { value: false }, hasLights: { value: false },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 n;
      varying vec3 eye;
      void main() {
        vUv = uv;
        n = normalMatrix * normal;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform sampler2D terrain, lights;
      uniform bool hasLand, hasLights;
      varying vec2 vUv;
      varying vec3 n, eye;
      void main() {
        vec3 normal = normalize(n);
        vec3 sun = normalize(vec3(.81, .74, .04));
        float illumination = dot(normal, sun);
        float day = smoothstep(-.38, .71, illumination);
        vec3 albedo = hasLand ? texture2D(terrain, vUv).rgb : vec3(.02,.07,.13);
        float sea = smoothstep(.018, .105, albedo.b - albedo.r);
        vec3 ocean = vec3(.023,.061,.115) + albedo * vec3(.11,.21,.31);
        vec3 surface = mix(albedo * vec3(.84,.92,1.), ocean, sea);
        vec3 color = surface * mix(.54,1.18,day) + vec3(.008,.019,.041);
        float radiance = hasLights ? texture2D(lights, vUv).r : 0.;
        color += vec3(1.,.71,.29) * pow(max(0.,radiance-.018),.78) * (2.0 - .8*day);
        float rim = 1. - max(0.,dot(normal,normalize(eye)));
        color += vec3(.19,.56,1.) * pow(rim,3.) * (.42+.68*day);
        color += vec3(1.,.67,.32) * pow(max(illumination,0.),16.) * (rim + .1);
        gl_FragColor = vec4(pow(max(color,vec3(0.)),vec3(2.2)),1.);
        #include <colorspace_fragment>
      }`,
  });
  material.addEventListener("dispose", () => {
    uniforms.terrain.value.dispose();
    uniforms.lights.value.dispose();
  });
  return material;
}

export const VIGNETTE_TONEMAP_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    exposure: { value: 1.08 },
    vignetteStrength: { value: 0.42 },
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
    uniform float exposure;
    uniform float vignetteStrength;
    varying vec2 vUv;

    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 value) {
      return mix(
        value * 12.92,
        1.055 * pow(max(value, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
        step(vec3(0.0031308), value)
      );
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = texel.rgb * exposure;
      color = acesFilm(color);

      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      float vig = smoothstep(0.92, 0.28, dist);
      color *= mix(1.0 - vignetteStrength, 1.0, vig);

      gl_FragColor = vec4(linearToSRGB(color), texel.a);
    }
  `,
};
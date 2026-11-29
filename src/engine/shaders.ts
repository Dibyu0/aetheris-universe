import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm(vec3 p) {
  float f = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    f += amp * snoise(p);
    p *= 2.04;
    amp *= 0.5;
  }
  return f;
}

float ridged(vec3 p) {
  float f = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(snoise(p));
    f += amp * n * n;
    p *= 2.1;
    amp *= 0.5;
  }
  return f;
}
`;

export function createNebulaSkyboxMaterial(
  primary: [number, number, number],
  secondary: [number, number, number],
  accent: [number, number, number],
  seed: number,
  density: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Vector3(...primary) },
      uSecondary: { value: new THREE.Vector3(...secondary) },
      uAccent: { value: new THREE.Vector3(...accent) },
      uSeed: { value: (seed % 1000) * 0.137 },
      uDensity: { value: density }
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uAccent;
      uniform float uSeed;
      uniform float uDensity;
      varying vec3 vDir;
      ${NOISE_GLSL}

      void main() {
        vec3 d = normalize(vDir);
        vec3 p = d * 2.1 + vec3(uSeed, uSeed * 0.43, -uSeed * 0.71);

        // Domain warped volumetric nebula filaments
        vec3 warp = vec3(
          fbm(p + vec3(0.0, uTime * 0.004, 0.0)),
          fbm(p + vec3(4.2, -2.1, uTime * 0.003)),
          fbm(p + vec3(-3.1, 5.7, 1.3))
        );

        float n1 = fbm(p + warp * 1.15);
        float n2 = fbm(p * 1.9 - warp * 0.8 + vec3(7.3));
        float filament = ridged(p * 2.4 + warp * 0.9);

        // Galactic plane dust band
        float band = exp(-abs(d.y + warp.y * 0.22) * 3.8);
        float cloud = smoothstep(-0.18, 0.72, n1 * 0.65 + n2 * 0.45) * (0.42 + band * 0.85) * uDensity;
        float coreGlow = smoothstep(0.32, 0.95, filament) * band * 0.7;

        vec3 baseVoid = vec3(0.006, 0.009, 0.018);
        vec3 col = baseVoid;
        col += uPrimary * cloud * 0.92;
        col += uSecondary * smoothstep(-0.05, 0.8, n2) * (0.35 + band * 0.55) * 0.85;
        col += uAccent * pow(max(0.0, coreGlow), 1.45) * 0.95;

        // Subtle dark absorption dust lanes along galactic equator
        float dust = smoothstep(0.15, 0.65, fbm(p * 3.8 + warp * 0.5)) * exp(-abs(d.y) * 9.0);
        col *= (1.0 - dust * 0.55);

        // Distant micro-star shimmer baked into skybox
        vec3 cell = floor(d * 240.0);
        float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
        if (h > 0.9965) {
          float twinkle = 0.65 + 0.35 * sin(uTime * (2.0 + fract(h * 13.7) * 4.0) + h * 100.0);
          vec3 starCol = mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.88, 0.72), fract(h * 91.3));
          col += starCol * twinkle * 0.85;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

export function createStarMaterial(
  colorA: [number, number, number],
  colorB: [number, number, number],
  isPulsar: boolean
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Vector3(...colorA) },
      uColorB: { value: new THREE.Vector3(...colorB) },
      uPulsar: { value: isPulsar ? 1.0 : 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vPos;
      varying vec3 vViewDir;
      void main() {
        vPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uPulsar;
      varying vec3 vNormal;
      varying vec3 vPos;
      varying vec3 vViewDir;
      ${NOISE_GLSL}

      void main() {
        float speed = mix(0.22, 0.85, uPulsar);
        vec3 p = vPos * mix(3.8, 6.5, uPulsar);
        float n1 = fbm(p + vec3(uTime * speed, -uTime * speed * 0.6, uTime * 0.14));
        float n2 = ridged(p * 1.8 - vec3(0.0, uTime * speed * 0.8, 0.0));
        float plasma = clamp(n1 * 0.55 + n2 * 0.65, 0.0, 1.0);

        float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 2.2);
        vec3 col = mix(uColorB, uColorA, plasma);
        col = mix(col, vec3(1.0, 0.99, 0.96), pow(plasma, 2.4) * 0.72);
        col += uColorA * fresnel * 1.35;

        // HDR brightness for UnrealBloomPass
        float pulse = 1.0 + uPulsar * 0.35 * sin(uTime * 14.0);
        gl_FragColor = vec4(col * 1.55 * pulse, 1.0);
      }
    `
  });
}

export function createBlackHoleCoreMaterial(
  colorA: [number, number, number],
  colorB: [number, number, number]
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Vector3(...colorA) },
      uColorB: { value: new THREE.Vector3(...colorB) }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float ndv = max(dot(normalize(vNormal), normalize(vViewDir)), 0.0);
        // Pitch-black abyssal event horizon with razor-sharp glowing photon ring
        float photonRing = pow(1.0 - ndv, 7.5);
        float outerLensing = pow(1.0 - ndv, 4.2) * 0.25;
        vec3 ringCol = mix(uColorB, uColorA, 0.72 + 0.28 * sin(uTime * 2.2));
        vec3 col = ringCol * (photonRing * 3.4 + outerLensing);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

export function createAccretionDiskMaterial(
  colorA: [number, number, number],
  colorB: [number, number, number]
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Vector3(...colorA) },
      uColorB: { value: new THREE.Vector3(...colorB) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      ${NOISE_GLSL}

      void main() {
        float r = length(vLocalPos.xy);
        // Ring geometry radial normalized 0..1 from inner to outer
        float innerR = 1.05;
        float outerR = 4.6;
        float t = clamp((r - innerR) / (outerR - innerR), 0.0, 1.0);
        if (t <= 0.0 || t >= 1.0) discard;

        float angle = atan(vLocalPos.y, vLocalPos.x);
        float spin = angle + uTime * (1.8 / (0.35 + t)) - t * 6.5;

        vec3 p = vec3(cos(spin) * 2.2, sin(spin) * 2.2, t * 5.0 - uTime * 0.35);
        float swirl = fbm(p) * 0.5 + 0.5;
        float streaks = ridged(vec3(cos(spin * 2.0) * 1.5, sin(spin * 2.0) * 1.5, t * 9.0));

        // Relativistic Doppler beaming (one side hotter/brighter)
        float doppler = 0.72 + 0.45 * cos(angle + 0.6);

        float edgeFade = smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.18, t);
        float innerHeat = pow(1.0 - t, 2.2);

        vec3 hotWhite = vec3(1.0, 0.94, 0.82);
        vec3 col = mix(uColorB, uColorA, clamp(swirl * 0.75 + streaks * 0.45, 0.0, 1.0));
        col = mix(col, hotWhite, innerHeat * 0.72);
        col *= doppler * (0.78 + innerHeat * 1.15);

        float alpha = edgeFade * clamp(0.28 + swirl * 0.6 + streaks * 0.35, 0.0, 1.0);
        gl_FragColor = vec4(col * alpha * 0.95, alpha);
      }
    `
  });
}

export function createPlanetMaterial(params: {
  biomeId: number;
  seed: number;
  colorA: [number, number, number];
  colorB: [number, number, number];
  colorC: [number, number, number];
  atmoColor: [number, number, number];
  hasNightLights: boolean;
  nightLightColor: [number, number, number];
  starPos: THREE.Vector3;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBiome: { value: params.biomeId },
      uSeed: { value: (params.seed % 1000) * 0.173 },
      uColorA: { value: new THREE.Vector3(...params.colorA) },
      uColorB: { value: new THREE.Vector3(...params.colorB) },
      uColorC: { value: new THREE.Vector3(...params.colorC) },
      uAtmoColor: { value: new THREE.Vector3(...params.atmoColor) },
      uHasNightLights: { value: params.hasNightLights ? 1.0 : 0.0 },
      uNightColor: { value: new THREE.Vector3(...params.nightLightColor) },
      uStarPos: { value: params.starPos.clone() }
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBiome;
      uniform float uSeed;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorC;
      uniform vec3 uAtmoColor;
      uniform float uHasNightLights;
      uniform vec3 uNightColor;
      uniform vec3 uStarPos;

      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}

      void main() {
        vec3 n = normalize(vObjPos);
        vec3 p = n * 2.7 + vec3(uSeed, uSeed * 0.71, -uSeed * 0.37);
        vec3 lightDir = normalize(uStarPos - vWorldPos);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);

        float ndl = dot(vWorldNormal, lightDir);
        float diffuse = smoothstep(-0.18, 0.85, ndl);
        float nightMask = smoothstep(0.12, -0.22, ndl);

        vec3 albedo = uColorB;
        float specMask = 0.08;
        float emissive = 0.0;
        vec3 emissiveCol = vec3(0.0);

        if (uBiome > 5.5 && uBiome < 6.5) {
          // GAS GIANT (6): supersonic zonal bands + turbulent eddies
          float warp = fbm(p * 1.4 + vec3(uTime * 0.015, 0.0, 0.0)) * 0.45;
          float bandVal = sin((n.y + warp * 0.42) * 18.0 + fbm(p * 3.0) * 1.6) * 0.5 + 0.5;
          float storm = smoothstep(0.45, 0.88, fbm(p * 3.5 + vec3(warp)));
          albedo = mix(uColorA, uColorB, bandVal);
          albedo = mix(albedo, uColorC, storm * 0.65);
          specMask = 0.14;
        } else if (uBiome > 1.5 && uBiome < 2.5) {
          // VOLCANIC (2): basalt crust + glowing magma veins
          float crust = fbm(p * 1.4);
          float crack = ridged(p * 2.6 + vec3(0.0, uTime * 0.01, 0.0));
          float lava = smoothstep(0.68, 0.92, crack);
          albedo = mix(uColorA, uColorB, smoothstep(-0.3, 0.5, crust));
          emissive = lava * 1.9;
          emissiveCol = uColorC * (0.9 + 0.25 * sin(uTime * 2.5 + crack * 8.0));
          specMask = 0.22;
        } else if (uBiome > 7.5) {
          // SHATTERED RELIC (8): dark fractured rock + glowing cyan core rifts
          float rock = fbm(p * 1.8);
          float fracture = ridged(p * 3.1);
          float rift = smoothstep(0.73, 0.93, fracture);
          albedo = mix(uColorA, uColorB, smoothstep(-0.4, 0.6, rock));
          emissive = rift * 2.1;
          emissiveCol = uColorC;
          specMask = 0.28;
        } else if (uBiome > 6.5 && uBiome < 7.5) {
          // CRYSTALLINE (7): faceted luminous ridges
          float facet = ridged(p * 3.4);
          float base = fbm(p * 1.6);
          albedo = mix(uColorA, uColorB, smoothstep(-0.3, 0.5, base));
          albedo = mix(albedo, uColorC, smoothstep(0.55, 0.92, facet));
          specMask = 0.85;
          emissive = smoothstep(0.75, 0.96, facet) * 0.65;
          emissiveCol = uColorC;
        } else {
          // TERRAN (0), OCEANIC (1), CRYO (3), ARID (4), TOXIC (5)
          float elev = fbm(p * 1.35) + ridged(p * 2.8) * 0.35;
          float waterLevel = (uBiome < 0.5) ? 0.14 : (uBiome < 1.5 ? 0.42 : -0.25);

          if (elev < waterLevel) {
            float depth = clamp((waterLevel - elev) * 2.4, 0.0, 1.0);
            albedo = mix(uColorA * 1.35, uColorA * 0.45, depth);
            specMask = 0.88;
          } else {
            float landT = clamp((elev - waterLevel) * 1.6, 0.0, 1.0);
            albedo = mix(uColorB, uColorC, smoothstep(0.38, 0.9, landT));
            // Polar ice caps for terran/oceanic/cryo
            float polar = smoothstep(0.72, 0.92, abs(n.y) + fbm(p * 4.0) * 0.14);
            if (uBiome < 1.5 || (uBiome > 2.5 && uBiome < 3.5)) {
              albedo = mix(albedo, vec3(0.92, 0.96, 1.0), polar * 0.88);
            }
            specMask = (uBiome > 2.5 && uBiome < 3.5) ? 0.52 : 0.12;
          }

          // Bioluminescent or city lights on the night hemisphere
          if (uHasNightLights > 0.5 && elev > waterLevel && elev < waterLevel + 0.38) {
            float cluster = snoise(p * 9.5) * snoise(p * 22.0);
            float lights = smoothstep(0.32, 0.68, cluster) * nightMask;
            emissive += lights * 1.45;
            emissiveCol = uNightColor;
          }
        }

        // Specular highlight
        vec3 halfVec = normalize(lightDir + viewDir);
        float spec = pow(max(dot(vWorldNormal, halfVec), 0.0), 34.0) * specMask * max(0.0, ndl);

        // Atmospheric Fresnel rim on sunlit side
        float fresnel = pow(1.0 - max(dot(vWorldNormal, viewDir), 0.0), 3.0);
        vec3 rim = uAtmoColor * fresnel * (0.28 + 0.85 * max(0.0, ndl + 0.25));

        // Ambient nebula bounce so dark side has cinematic silhouette
        vec3 ambient = albedo * (vec3(0.035, 0.05, 0.08) + uAtmoColor * 0.04);
        vec3 lit = albedo * diffuse * 1.18 + vec3(1.0, 0.97, 0.92) * spec + rim + ambient + emissiveCol * emissive;

        gl_FragColor = vec4(lit, 1.0);
      }
    `
  });
}

export function createCloudMaterial(
  cloudColor: [number, number, number],
  seed: number,
  starPos: THREE.Vector3
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: (seed % 1000) * 0.29 },
      uColor: { value: new THREE.Vector3(...cloudColor) },
      uStarPos: { value: starPos.clone() }
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vObjPos = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform vec3 uColor;
      uniform vec3 uStarPos;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}

      void main() {
        vec3 p = vObjPos * 3.1 + vec3(uTime * 0.014, 0.0, -uTime * 0.008) + vec3(uSeed);
        float c = fbm(p + fbm(p * 1.8) * 0.45);
        float alpha = smoothstep(0.08, 0.62, c) * 0.62;
        if (alpha < 0.02) discard;
        vec3 lightDir = normalize(uStarPos - vWorldPos);
        float lit = smoothstep(-0.2, 0.7, dot(vWorldNormal, lightDir));
        vec3 col = uColor * (0.08 + lit * 0.98);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

export function createAtmosphereMaterial(
  color: [number, number, number],
  density: number,
  starPos: THREE.Vector3
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Vector3(...color) },
      uDensity: { value: density },
      uStarPos: { value: starPos.clone() }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uDensity;
      uniform vec3 uStarPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 lightDir = normalize(uStarPos - vWorldPos);
        float rim = pow(clamp(0.68 - dot(vWorldNormal, -viewDir), 0.0, 1.0), 2.8);
        float sunSide = smoothstep(-0.35, 0.75, dot(vWorldNormal, lightDir));
        float intensity = rim * (0.22 + sunSide * 0.95) * uDensity;
        gl_FragColor = vec4(uColor * intensity * 1.4, intensity);
      }
    `
  });
}

export function createPlanetRingMaterial(
  innerR: number,
  outerR: number,
  colorA: [number, number, number],
  colorB: [number, number, number],
  planetRadius: number,
  starPos: THREE.Vector3
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uInner: { value: innerR },
      uOuter: { value: outerR },
      uColorA: { value: new THREE.Vector3(...colorA) },
      uColorB: { value: new THREE.Vector3(...colorB) },
      uPlanetRadius: { value: planetRadius },
      uPlanetCenter: { value: new THREE.Vector3() },
      uStarPos: { value: starPos.clone() }
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uInner;
      uniform float uOuter;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uPlanetRadius;
      uniform vec3 uPlanetCenter;
      uniform vec3 uStarPos;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        float r = length(vLocalPos.xy);
        float t = (r - uInner) / (uOuter - uInner);
        if (t < 0.0 || t > 1.0) discard;

        // Concentric ice/dust bands + Cassini-like gaps
        float b1 = sin(t * 42.0) * 0.5 + 0.5;
        float b2 = sin(t * 115.0 + 1.7) * 0.5 + 0.5;
        float gap = smoothstep(0.03, 0.08, abs(t - 0.58)) * smoothstep(0.015, 0.04, abs(t - 0.28));
        float edge = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.9, t);

        // Real-time spherical planet shadow projected onto ring
        vec3 toLight = normalize(uStarPos - vWorldPos);
        vec3 rel = vWorldPos - uPlanetCenter;
        float proj = dot(rel, toLight);
        float shadow = 1.0;
        if (proj < 0.0) {
          float perpDist = length(rel - toLight * proj);
          shadow = smoothstep(uPlanetRadius * 0.94, uPlanetRadius * 1.06, perpDist);
        }

        vec3 col = mix(uColorB, uColorA, b1 * 0.65 + b2 * 0.35);
        col *= (0.14 + 0.92 * shadow);
        float alpha = edge * gap * (0.3 + 0.52 * b1) * (0.65 + 0.35 * b2);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

export function createWarpTunnelMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      ${NOISE_GLSL}

      void main() {
        if (uIntensity <= 0.005) discard;
        float angle = vUv.x * 6.2831853;
        vec3 p = vec3(cos(angle) * 4.5, sin(angle) * 4.5, vUv.y * 8.0 - uTime * 11.0);
        float streak1 = pow(max(0.0, snoise(p)), 2.5);
        float streak2 = pow(max(0.0, snoise(p * 2.2 + vec3(0.0, 0.0, -uTime * 15.0))), 3.0);

        float endFade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        vec3 cyan = vec3(0.2, 0.85, 1.0);
        vec3 violet = vec3(0.68, 0.28, 1.0);
        vec3 white = vec3(0.95, 0.98, 1.0);

        vec3 col = mix(violet, cyan, streak1) * 1.4 + white * streak2 * 2.2;
        float alpha = endFade * (streak1 * 0.75 + streak2 * 1.1 + 0.14) * uIntensity;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `
  });
}

export function createWormholeMaterial(colorHexA: string, colorHexB: string): THREE.ShaderMaterial {
  const cA = new THREE.Color(colorHexA);
  const cB = new THREE.Color(colorHexB);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Vector3(cA.r, cA.g, cA.b) },
      uColorB: { value: new THREE.Vector3(cB.r, cB.g, cB.b) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      ${NOISE_GLSL}

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float r = length(centered);
        if (r > 1.0) discard;

        float angle = atan(centered.y, centered.x);
        float spiral = angle + 4.5 / (r + 0.25) - uTime * 2.4;
        float n = fbm(vec3(cos(spiral) * 2.0, sin(spiral) * 2.0, r * 4.0 - uTime * 1.2)) * 0.5 + 0.5;

        float rim = exp(-pow((r - 0.76) * 7.5, 2.0));
        float throat = smoothstep(0.18, 0.55, r);
        float outerFade = smoothstep(1.0, 0.78, r);

        vec3 col = mix(uColorA, uColorB, n) * (0.7 + rim * 2.4);
        col += vec3(0.95, 0.98, 1.0) * rim * 0.8;
        float alpha = outerFade * (throat * (0.4 + n * 0.5) + rim * 0.95);
        gl_FragColor = vec4(col * alpha * 1.35, alpha);
      }
    `
  });
}

export function createScannerWaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: { value: 0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        vPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 2.2);
        float grid = abs(sin(vPos.y * 28.0)) * abs(sin(atan(vPos.z, vPos.x) * 24.0));
        float lines = smoothstep(0.85, 0.99, 1.0 - grid);
        float fade = (1.0 - uProgress) * smoothstep(0.0, 0.1, uProgress);
        vec3 col = vec3(0.22, 0.92, 1.0) * (fresnel * 1.4 + lines * 0.45);
        gl_FragColor = vec4(col * fade, fade * (fresnel * 0.75 + lines * 0.25));
      }
    `
  });
}

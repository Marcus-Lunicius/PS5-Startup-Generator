const canvas = document.getElementById("glcanvas");
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });

if (!gl) {
  alert("WebGL2 is required for this tool.");
}

const vsSource = `#version 300 es
in vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const fsSource = `#version 300 es
precision highp float;

out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform vec3 u_primaryColor;
uniform vec3 u_accentColor;
uniform float u_particleCount;
uniform float u_turbulence;
uniform float u_speed;
uniform float u_bloom;
uniform float u_chromatic;
uniform float u_duration;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec3 renderScene(vec2 uv, float t, float fade) {
  vec3 col = vec3(0.008, 0.012, 0.028) * fade;

  // Volumetric undulating ribbons
  for (float i = 0.0; i < 5.0; i++) {
    float layer = i / 5.0;
    float wave = sin(uv.x * (1.8 + layer) * u_turbulence + t * (0.7 + layer * 0.25) + i * 1.4);
    wave += 0.4 * noise(vec2(uv.x * 2.0 + t * 0.4, i * 3.1));
    float dist = abs(uv.y - wave * 0.32 * (1.0 - layer * 0.3));
    float ribbon = smoothstep(0.28, 0.0, dist) * (0.35 + 0.65 * layer);
    float core = pow(max(0.0, 1.0 - dist * 6.5), 3.0);

    vec3 waveCol = mix(u_primaryColor, u_accentColor, pow(layer, 1.8));
    col += waveCol * ribbon * 0.55 * u_bloom;
    col += u_accentColor * core * 0.45 * u_bloom;
  }

  // Bokeh depth-of-field dust motes
  for (float j = 0.0; j < 80.0; j++) {
    if (j >= u_particleCount) break;
    float seed = j * 19.37;
    vec2 pos = vec2(
      fract(hash(vec2(seed, 1.0)) + t * (0.04 + 0.06 * hash(vec2(seed, 2.0)))) * 3.2 - 1.6,
      fract(hash(vec2(seed, 3.0)) + sin(t * 0.3 + seed) * 0.08) * 2.0 - 1.0
    );
    float depth = hash(vec2(seed, 4.0));
    float radius = mix(0.004, 0.038, pow(depth, 2.2));
    float d = length(uv - pos);
    float bokeh = smoothstep(radius, radius * (0.35 + 0.5 * depth), d);
    vec3 pCol = mix(u_primaryColor * 1.6, u_accentColor, hash(vec2(seed, 5.0)));
    col += pCol * bokeh * mix(0.9, 0.18, depth) * u_bloom;
  }

  return col * fade;
}

void main() {
  vec2 norm = gl_FragCoord.xy / u_resolution.xy;
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / u_resolution.y;

  float t = u_time * u_speed;
  float progress = clamp(u_time / max(u_duration, 1.0), 0.0, 1.0);
  float fade = smoothstep(0.0, 0.15, progress) * smoothstep(1.0, 0.85, progress);

  // Chromatic dispersion toward screen edges
  vec2 offset = (norm - 0.5) * u_chromatic * length(uv);
  float r = renderScene(uv + offset, t, fade).r;
  float g = renderScene(uv, t, fade).g;
  float b = renderScene(uv - offset, t, fade).b;

  // Subtle vignette & ACES-like tone compression
  vec3 finalCol = vec3(r, g, b);
  finalCol *= 1.0 - 0.35 * dot(uv * 0.55, uv * 0.55);
  finalCol = finalCol / (1.0 + finalCol * 0.45);

  fragColor = vec4(pow(finalCol, vec3(0.92)), 1.0);
}`;

function compileShader(type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  return s;
}

const program = gl.createProgram();
gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vsSource));
gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fsSource));
gl.linkProgram(program);
gl.useProgram(program);

const buffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.bufferData(
  gl.ARRAY_BUFFER,
  new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
  gl.STATIC_DRAW
);

const posLoc = gl.getAttribLocation(program, "a_position");
gl.enableVertexAttribArray(posLoc);
gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

const uniforms = {
  resolution: gl.getUniformLocation(program, "u_resolution"),
  time: gl.getUniformLocation(program, "u_time"),
  primaryColor: gl.getUniformLocation(program, "u_primaryColor"),
  accentColor: gl.getUniformLocation(program, "u_accentColor"),
  particleCount: gl.getUniformLocation(program, "u_particleCount"),
  turbulence: gl.getUniformLocation(program, "u_turbulence"),
  speed: gl.getUniformLocation(program, "u_speed"),
  bloom: gl.getUniformLocation(program, "u_bloom"),
  chromatic: gl.getUniformLocation(program, "u_chromatic"),
  duration: gl.getUniformLocation(program, "u_duration"),
};

function hexToRgb(hex) {
  const num = parseInt(hex.slice(1), 16);
  return [(num >> 16 & 255) / 255, (num >> 8 & 255) / 255, (num & 255) / 255];
}

// Bind range readout labels
["particleCount", "turbulence", "speed", "bloom", "chromatic", "duration"].forEach((id) => {
  const input = document.getElementById("u_" + id);
  const label = document.getElementById("val_" + id);
  input.addEventListener("input", () => (label.textContent = input.value));
});

window.shaderState = {
  startTime: performance.now(),
  isExporting: false,
};

function renderLoop(now) {
  const duration = parseFloat(document.getElementById("u_duration").value);
  let elapsed = (now - window.shaderState.startTime) / 1000.0;

  if (!window.shaderState.isExporting) {
    elapsed = elapsed % duration;
  }

  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
  gl.uniform1f(uniforms.time, elapsed);
  gl.uniform3fv(uniforms.primaryColor, hexToRgb(document.getElementById("u_primaryColor").value));
  gl.uniform3fv(uniforms.accentColor, hexToRgb(document.getElementById("u_accentColor").value));
  gl.uniform1f(uniforms.particleCount, parseFloat(document.getElementById("u_particleCount").value));
  gl.uniform1f(uniforms.turbulence, parseFloat(document.getElementById("u_turbulence").value));
  gl.uniform1f(uniforms.speed, parseFloat(document.getElementById("u_speed").value));
  gl.uniform1f(uniforms.bloom, parseFloat(document.getElementById("u_bloom").value));
  gl.uniform1f(uniforms.chromatic, parseFloat(document.getElementById("u_chromatic").value));
  gl.uniform1f(uniforms.duration, duration);

  gl.drawArrays(gl.TRIANGLES, 0, 6);
  requestAnimationFrame(renderLoop);
}

requestAnimationFrame(renderLoop);

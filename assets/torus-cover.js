(() => {
  const canvas = document.querySelector("[data-torus-cover]");
  if (!canvas) return;

  const cover = canvas.closest(".hero");
  const mobileLayout = window.matchMedia("(max-width: 760px)");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl || typeof torusTransportPaths === "undefined") {
    cover.setAttribute("data-cover-unavailable", "");
    return;
  }

  const tau = 2 * Math.PI;
  const paths = torusTransportPaths;
  const lastKnot = paths[0].length / 2 - 1;
  const transferTime = 6.4;
  const endpointHold = 1.2;

  const vertexSource = `
    attribute vec3 sample;
    uniform vec2 pitch;
    uniform vec2 roll;
    uniform vec2 scale;
    uniform vec2 center;
    uniform float lift;
    uniform float pointSize;
    varying vec3 normal;
    varying float value;
    const float viewAzimuth = 0.49;

    vec3 orient(vec3 p) {
      p.yz = mat2(pitch.x, pitch.y, -pitch.y, pitch.x) * p.yz;
      p.xy = mat2(roll.x, roll.y, -roll.y, roll.x) * p.xy;
      return p;
    }

    void main() {
      float u = sample.x + viewAzimuth;
      float v = sample.y;
      float radius = 0.58 + lift;
      float ring = 1.54 + radius * cos(v);
      vec3 point = orient(vec3(ring * cos(u), radius * sin(v), ring * sin(u)));
      float perspective = 1.0 - 0.115 * point.z;
      gl_Position = vec4(center * perspective + scale * point.xy, -0.24 * point.z, perspective);
      gl_PointSize = pointSize / perspective;
      normal = orient(vec3(cos(v) * cos(u), sin(v), cos(v) * sin(u)));
      value = sample.z;
    }
  `;

  const fragmentSource = `
    precision mediump float;
    uniform float pass;
    varying vec3 normal;
    varying float value;

    void main() {
      vec3 n = normalize(normal);
      float light = max(0.0, dot(n, normalize(vec3(-0.46, 0.67, 0.59))));
      float rim = pow(1.0 - abs(n.z), 2.0);
      if (pass < 0.5) {
        vec3 shade = vec3(0.018, 0.037, 0.086);
        shade += vec3(0.025, 0.087, 0.15) * light;
        shade += vec3(0.012, 0.038, 0.08) * rim;
        gl_FragColor = vec4(shade, 1.0);
        return;
      }

      float r = length(gl_PointCoord - 0.5) * 2.0;
      float edge = 1.0 - smoothstep(0.55, 1.0, r);
      if (pass < 1.5) {
        vec3 blue = mix(vec3(0.16, 0.38, 0.66), vec3(0.43, 0.78, 1.0), light);
        gl_FragColor = vec4(blue, edge * (0.32 + 0.53 * light + 0.12 * rim));
      } else if (pass < 2.5) {
        gl_FragColor = vec4(0.31, 0.72, 0.96, edge * 0.44);
      } else if (pass < 4.5) {
        vec3 tint = mix(vec3(0.32, 0.60, 1.0), vec3(0.36, 0.91, 0.88), value);
        float halo = exp(-4.8 * r * r) * (1.0 - smoothstep(0.82, 1.0, r));
        float opacity = pass < 3.5 ? halo * 0.49 : edge * 0.58;
        gl_FragColor = vec4(tint, opacity);
      } else if (pass < 5.5) {
        gl_FragColor = vec4(0.70, 0.93, 1.0, edge * 0.91);
      } else {
        gl_FragColor = vec4(0.20, 0.65, 1.0, edge * 0.30);
      }
    }
  `;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  function arrayBuffer(values) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
    return { buffer, count: values.length / 3 };
  }

  function createScene() {
    const vertex = compileShader(gl.VERTEX_SHADER, vertexSource);
    const fragment = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    gl.useProgram(program);

    const majorSteps = 144;
    const minorSteps = 44;
    const samples = [];
    const triangles = [];
    for (let major = 0; major < majorSteps; major++) {
      const u = major * tau / majorSteps;
      const nextMajor = (major + 1) % majorSteps;
      for (let minor = 0; minor < minorSteps; minor++) {
        const v = minor * tau / minorSteps;
        const nextMinor = (minor + 1) % minorSteps;
        samples.push(u, v, 0);
        const a = major * minorSteps + minor;
        const b = nextMajor * minorSteps + minor;
        const c = nextMajor * minorSteps + nextMinor;
        const d = major * minorSteps + nextMinor;
        triangles.push(a, b, c, a, c, d);
      }
    }
    const torus = arrayBuffer(samples);
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);

    const endpointSamples = [];
    const guidePaths = new Map();
    const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
    for (const path of paths) {
      const firstU = path[0];
      const firstV = path[1];
      const lastU = path[lastKnot * 2];
      const lastV = path[lastKnot * 2 + 1];
      endpointSamples.push(firstU, firstV, 0, lastU, lastV, 1);

      // Use the path closest to the two Gaussian centers as a guide for
      // each direction around the torus. All particles use their own paths.
      const direction = Math.sign(lastU - firstU);
      const offset = Math.hypot(wrap(firstU), wrap(firstV), wrap(lastU - Math.PI), wrap(lastV));
      if (!guidePaths.has(direction) || offset < guidePaths.get(direction).offset) {
        guidePaths.set(direction, { path, offset });
      }
    }
    const guide = [];
    for (const { path } of guidePaths.values()) {
      for (let knot = 1; knot < lastKnot; knot++) {
        guide.push(path[2 * knot], path[2 * knot + 1], 0);
      }
    }
    const movingVertices = new Float32Array(paths.length * 3);
    const movingBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, movingBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, movingVertices.byteLength, gl.DYNAMIC_DRAW);

    const attribute = gl.getAttribLocation(program, "sample");
    const uniformNames = ["pitch", "roll", "scale", "center", "lift", "pointSize", "pass"];
    const uniforms = Object.fromEntries(uniformNames.map(name => [name, gl.getUniformLocation(program, name)]));
    gl.enableVertexAttribArray(attribute);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    return {
      attribute, uniforms, torus, triangleCount: triangles.length,
      guide: arrayBuffer(guide),
      endpointSamples: arrayBuffer(endpointSamples),
      endpointCenters: arrayBuffer([0, 0, 0, Math.PI, 0, 1]),
      movingParticles: { buffer: movingBuffer, count: paths.length },
      movingVertices,
    };
  }

  let scene = null;
  let width = 0;
  let height = 0;
  let density = 1;
  let elapsed = 0;
  let lastTime;
  let frameId = 0;

  function render() {
    const { attribute, uniforms } = scene;
    const compact = mobileLayout.matches;
    const size = Math.min(height * (compact ? 0.228 : 0.195), width * 0.215);
    const tilt = 0.72 + 0.11 * Math.sin(elapsed * tau / 14);
    const turn = -0.33 + elapsed * tau / 28;
    const legDuration = transferTime + endpointHold;
    const cycleTime = elapsed % (2 * legDuration);
    const forward = cycleTime < legDuration;
    const legProgress = Math.max(0, (cycleTime % legDuration - endpointHold) / transferTime);
    const progress = forward ? legProgress : 1 - legProgress;
    const knotTime = progress * lastKnot;
    const knot = Math.min(Math.floor(knotTime), lastKnot - 1);
    const fraction = knotTime - knot;
    const { movingParticles, movingVertices } = scene;
    const previous = 2 * knot;
    const next = previous + 2;
    for (let index = 0; index < paths.length; index++) {
      const path = paths[index];
      movingVertices[3 * index] = path[previous] + (path[next] - path[previous]) * fraction;
      movingVertices[3 * index + 1] = path[previous + 1] + (path[next + 1] - path[previous + 1]) * fraction;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, movingParticles.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, movingVertices);

    gl.uniform2f(uniforms.pitch, Math.cos(tilt), Math.sin(tilt));
    gl.uniform2f(uniforms.roll, Math.cos(turn), Math.sin(turn));
    gl.uniform2f(uniforms.scale, 2 * size / width, 2 * size / height);
    gl.uniform2f(uniforms.center, compact ? 0 : 0.48, compact ? 0.075 : 0.02);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    function draw(model, pass, lift, pointSize) {
      gl.bindBuffer(gl.ARRAY_BUFFER, model.buffer);
      gl.vertexAttribPointer(attribute, 3, gl.FLOAT, false, 0, 0);
      gl.uniform1f(uniforms.pass, pass);
      gl.uniform1f(uniforms.lift, lift);
      gl.uniform1f(uniforms.pointSize, pointSize * density);
      if (pass === 0) gl.drawElements(gl.TRIANGLES, scene.triangleCount, gl.UNSIGNED_SHORT, 0);
      else gl.drawArrays(gl.POINTS, 0, model.count);
    }

    gl.disable(gl.BLEND);
    draw(scene.torus, 0, 0, 1);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    draw(scene.torus, 1, 0.004, compact ? 1.36 : 2.15);
    draw(scene.guide, 2, 0.018, compact ? 1.8 : 2.7);
    gl.depthFunc(gl.GREATER);
    draw(movingParticles, 6, 0.022, compact ? 1.8 : 2.7);
    gl.disable(gl.DEPTH_TEST);
    draw(scene.endpointCenters, 3, 0.026, compact ? 38 : 72);
    draw(scene.endpointSamples, 4, 0.022, compact ? 1.7 : 2.55);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    draw(movingParticles, 5, 0.022, compact ? 2.1 : 3.15);
    gl.depthMask(true);
  }

  function resize() {
    if (!scene || gl.isContextLost()) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    const nextDensity = Math.min(window.devicePixelRatio || 1, 1.75);
    if (width === bounds.width && height === bounds.height && density === nextDensity) return;
    width = bounds.width;
    height = bounds.height;
    density = nextDensity;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    gl.viewport(0, 0, canvas.width, canvas.height);
    render();
    canvas.setAttribute("data-rendered", "");
  }

  function stop() {
    if (frameId) window.cancelAnimationFrame(frameId);
    frameId = 0;
    lastTime = undefined;
  }

  function tick(time) {
    if (!lastTime) lastTime = time;
    elapsed += Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    render();
    frameId = window.requestAnimationFrame(tick);
  }

  function syncPlayback() {
    if (scene && cover.hasAttribute("data-cover-running")) {
      if (!frameId) frameId = window.requestAnimationFrame(tick);
    } else {
      stop();
    }
  }

  function initialize() {
    scene = createScene();
    cover.toggleAttribute("data-cover-unavailable", !scene);
    width = 0;
    resize();
    syncPlayback();
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stop();
    scene = null;
    canvas.removeAttribute("data-rendered");
    cover.setAttribute("data-cover-unavailable", "");
  });
  canvas.addEventListener("webglcontextrestored", initialize);
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);

  new MutationObserver(syncPlayback).observe(cover, {
    attributes: true,
    attributeFilter: ["data-cover-running"],
  });
  initialize();
})();

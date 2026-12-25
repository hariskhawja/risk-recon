// A small, repeatable illustration of the fitted model, independent of the
// benchmark runs. Generate the sample once, then move the camera and lights.
(() => {
  const canvas = document.querySelector('.hero canvas');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const days = 252;
  const count = 96;
  const cycle = 12000;
  const tau = Math.PI * 2;

  // Mean daily returns from analysis/exports/model.json, in model.js ETF order.
  // Precompute the equal-weight portfolio's mean and wᵀL for r = μ + Lz.
  const means = [0.0003341353764022696, 0.0004987242305232667, 0.0007568664546952938,
    0.0005758456744269758, 0.00013848883532415892];
  const mean = means.reduce((sum, value) => sum + value, 0) / means.length;
  const loadings = factor.map((_, i) =>
    factor.reduce((sum, row) => sum + (row[i] ?? 0), 0) / factor.length
  );

  let seed = 42;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function normal() {
    return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(tau * random());
  }

  // Time runs along x. A separate depth lane per scenario lets all paths
  // share one origin without using their outcomes to arrange them.
  const paths = Array.from({ length: count }, (_, index) => {
    const lane = index / (count - 1) * 2 - 1;
    let wealth = 1;
    const points = [];
    for (let day = 0; day <= days; day++) {
      if (day) {
        let daily = mean;
        for (const loading of loadings) daily += loading * normal();
        wealth *= 1 + daily;
      }
      const t = day / days;
      points.push({
        x: t * 606 - 303,
        y: (1 - wealth) * 410,
        z: lane * 280 * t,
      });
    }
    return { points, lane, offset: random(), bright: index % 9 === 3 };
  });

  // Each static vertex holds position, opacity, point size, day and wave offset.
  // Upload the geometry once. Only the small array of moving lights changes.
  function createRenderer(gl) {
    const program = gl.createProgram();
    function attach(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }

    attach(gl.VERTEX_SHADER, `
      attribute vec3 position;
      attribute vec4 style;
      uniform vec4 rotation;
      uniform float phase;
      varying vec4 color;
      varying float glow;

      void main() {
        vec2 horizontal = mat2(rotation.y, -rotation.x, rotation.x, rotation.y) * position.xz;
        float depth = horizontal.y * rotation.w - position.y * rotation.z;
        float y = position.y * rotation.w + horizontal.y * rotation.z;
        vec2 screen = vec2(450., 309.) + vec2(horizontal.x, y) * 1300. / (1300. - depth);
        gl_Position = vec4(screen / vec2(450., -280.) + vec2(-1., 1.), 0., 1.);
        gl_PointSize = max(1., style.y);
        glow = step(5., style.y);
        color = vec4(1., .84, .55, style.x);
        if (style.z >= 0.) {
          float t = fract(phase + style.w);
          float distance = t * 252. - style.z;
          float trail = smoothstep(-1., 1., distance) * (1. - smoothstep(20., 31., distance));
          trail *= smoothstep(0., .1, min(t, 1. - t));
          float light = max(trail, step(.45, style.x));
          color = vec4(mix(vec3(.86, .65, .34), vec3(1., .88, .64), light),
                       mix(style.x, .84, trail));
        }
      }
    `);
    attach(gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying vec4 color;
      varying float glow;

      void main() {
        gl_FragColor = color;
        if (glow > 0.) {
          float radius = length(gl_PointCoord - .5) * 2.;
          gl_FragColor.a *= exp(-5. * radius);
        }
      }
    `);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    const position = gl.getAttribLocation(program, 'position');
    const style = gl.getAttribLocation(program, 'style');
    const rotation = gl.getUniformLocation(program, 'rotation');
    const phase = gl.getUniformLocation(program, 'phase');
    gl.enableVertexAttribArray(position);
    gl.enableVertexAttribArray(style);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const vertices = [];
    const indices = [];
    for (let i = -7; i <= 7; i++) {
      for (const side of [-1, 1]) vertices.push(i * 45, 114, side * 280, .1, 0, -1, 0);
      for (const side of [-1, 1]) vertices.push(side * 315, 114, i * 40, .1, 0, -1, 0);
    }
    for (let i = 0; i < vertices.length / 7; i++) indices.push(i);
    for (const { points, lane, offset, bright } of paths) {
      const opacity = (.8 + lane * .2) * (bright ? .89 : .23);
      const start = vertices.length / 7;
      points.forEach(({ x, y, z }, day) => {
        vertices.push(x, y, z, opacity, 0, day, offset * .32);
        if (day) indices.push(start + day - 1, start + day);
      });
    }

    const dots = vertices.length / 7;
    for (let i = 0; i < 900; i++) {
      vertices.push(random() * 810 - 405, random() * 400 - 248, random() * 580 - 290,
        .35, random() ** 2 * 1.6 + .35, -1, 0);
    }
    for (const { points } of paths) {
      const { x, y, z } = points[days];
      vertices.push(x, y, z, .68, 2.4, -1, 0);
    }
    vertices.push(-303, 0, 0, .9, 88, -1, 0, -303, 0, 0, 1, 24, -1, 0);
    const dotCount = vertices.length / 7 - dots;

    function bind(buffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(style, 4, gl.FLOAT, false, 28, 12);
    }
    const scene = gl.createBuffer();
    bind(scene);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    const lights = gl.createBuffer();
    const tips = new Float32Array(count * 7);
    bind(lights);
    gl.bufferData(gl.ARRAY_BUFFER, tips.byteLength, gl.DYNAMIC_DRAW);

    return function draw(time) {
      const yaw = .35 + .2 * Math.sin(time * tau);
      const pitch = .39 + .1 * Math.cos(time * tau);
      gl.uniform4f(rotation, Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch));
      gl.uniform1f(phase, time);
      gl.clear(gl.COLOR_BUFFER_BIT);
      bind(scene);
      gl.drawElements(gl.LINES, indices.length, gl.UNSIGNED_SHORT, 0);
      gl.drawArrays(gl.POINTS, dots, dotCount);

      for (let i = 0; i < count; i++) {
        const { points, offset, bright, lane } = paths[i];
        const t = (time + offset * .32) % 1;
        const day = t * days;
        const head = Math.floor(day);
        const a = points[head], b = points[head + 1];
        const k = i * 7;
        tips[k] = a.x + (b.x - a.x) * (day - head);
        tips[k + 1] = a.y + (b.y - a.y) * (day - head);
        tips[k + 2] = a.z + (b.z - a.z) * (day - head);
        tips[k + 3] = Math.min(1, 10 * t, 10 * (1 - t)) * (.8 + lane * .2);
        tips[k + 4] = bright ? 30 : 16;
        tips[k + 5] = -1;
      }
      bind(lights);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, tips);
      gl.drawArrays(gl.POINTS, 0, count);
    };
  }

  // Keep the same paths visible on browsers without GPU rendering.
  function stillImage() {
    const ctx = canvas.getContext('2d');
    ctx.lineJoin = 'round';
    for (const { points, bright } of paths) {
      ctx.beginPath();
      for (const { x, y, z } of points) {
        const depth = .94 * z - .34 * x;
        const scale = 1300 / (1300 - .92 * depth + .38 * y);
        ctx.lineTo(450 + (.94 * x + .34 * z) * scale, 309 + (.92 * y + .38 * depth) * scale);
      }
      ctx.strokeStyle = bright ? '#ffe1a2bf' : '#d9a55738';
      ctx.stroke();
    }
  }

  // Fixed logical resolution keeps line weights stable on high-DPI displays.
  canvas.width = 900;
  canvas.height = 560;
  const gl = canvas.getContext('webgl', { antialias: true, depth: false });
  if (!gl) return stillImage();
  let draw = createRenderer(gl);
  let elapsed = cycle * .47;
  let previous = null;
  let frame;
  let visible = false;

  function animate(now) {
    if (previous !== null) elapsed = (elapsed + now - previous) % cycle;
    previous = now;
    draw(elapsed / cycle);
    frame = requestAnimationFrame(animate);
  }

  function updatePlayback() {
    cancelAnimationFrame(frame);
    previous = null;
    if (visible && !document.hidden && !gl.isContextLost()) {
      if (reduced.matches) draw(elapsed / cycle);
      else frame = requestAnimationFrame(animate);
    }
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    cancelAnimationFrame(frame);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = createRenderer(gl);
    updatePlayback();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updatePlayback();
  }).observe(canvas);
  document.addEventListener('visibilitychange', updatePlayback);
  reduced.addEventListener('change', updatePlayback);
})();

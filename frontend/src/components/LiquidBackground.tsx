import { useEffect, useRef } from "react";

interface LiquidBackgroundProps {
  className?: string;
}

const VERTEX_SHADER_SOURCE = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER_SOURCE = `
  precision highp float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform float u_dpr;
  uniform vec2 u_mouse;
  uniform vec2 u_mouseVel;
  uniform float u_mouseActive;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amp * noise(p);
      p = rot * p * 2.02 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 frag = gl_FragCoord.xy;
    float minDim = max(1.0, min(u_resolution.x, u_resolution.y));

    // Very subtle parallax shift opposite to cursor direction
    vec2 parallax = (u_mouse - 0.5) * -0.012 * u_mouseActive;
    vec2 p = ((frag - 0.5 * u_resolution) / minDim) * 1.42 + parallax;

    // Cursor position in the same coordinate frame
    vec2 mouseFrag = u_mouse * u_resolution;
    vec2 m = ((mouseFrag - 0.5 * u_resolution) / minDim) * 1.42 + parallax;

    // Soft ~300px influence radius with gentle falloff
    float radiusPx = 300.0 * max(1.0, u_dpr);
    float pxDist = length(frag - mouseFrag);
    float falloff = exp(-(pxDist * pxDist) / (2.0 * radiusPx * radiusPx * 0.45)) * u_mouseActive;

    vec2 delta = p - m;
    float dist = length(delta) + 0.0001;
    vec2 dir = delta / dist;
    vec2 tangent = vec2(-dir.y, dir.x);

    // Gentle liquid swirl + ink drag around the cursor (restrained, not flashy)
    float swirlDir = sign(u_mouseVel.x * 1.1 + u_mouseVel.y + 0.001);
    vec2 cursorWarp =
      tangent * falloff * (0.21 + 0.08 * swirlDir)
      - dir * falloff * 0.07
      + u_mouseVel * falloff * 0.72;

    vec2 warpedP = p + cursorWarp;
    float t = u_time;

    // Slow domain-warped fractal noise for tranquil dark marble flow
    vec2 q = vec2(
      fbm(warpedP + vec2(0.0, 0.0) + vec2(t * 0.07, -t * 0.05)),
      fbm(warpedP + vec2(5.2, 1.3) + vec2(-t * 0.06, t * 0.07))
    );

    vec2 r = vec2(
      fbm(warpedP + 2.9 * q + vec2(1.7, 9.2) + vec2(t * 0.08, t * 0.04) + cursorWarp * 0.48),
      fbm(warpedP + 2.9 * q + vec2(8.3, 2.8) + vec2(-t * 0.07, -t * 0.05) - cursorWarp * 0.36)
    );

    float f = fbm(warpedP + 3.2 * r + cursorWarp * 0.25);

    // Subdued vein ridges matched to web app #0B0F1A -> #111827 -> #3B82F6
    float vein = smoothstep(0.24, 0.88, f);
    float crest = pow(clamp(1.0 - abs(f - 0.54) * 3.8, 0.0, 1.0), 2.5);
    float fineHighlight = pow(clamp(dot(q, r) * 0.48 + crest * 0.65, 0.0, 1.0), 3.6);

    vec3 cObsidian = vec3(0.024, 0.035, 0.067);   // #060911
    vec3 cAppBase = vec3(0.043, 0.059, 0.102);    // #0B0F1A (app background)
    vec3 cDeepBlue = vec3(0.075, 0.145, 0.290);   // #13254A (muted cobalt)
    vec3 cAppBlue = vec3(0.231, 0.510, 0.965);    // #3B82F6 (app accent blue, used sparingly)

    vec3 col = mix(cObsidian, cAppBase, smoothstep(0.08, 0.62, f + length(q) * 0.18));
    col = mix(col, cDeepBlue, smoothstep(0.28, 0.84, crest * 0.72 + vein * 0.46) * 0.78);
    col = mix(col, cAppBlue, clamp(fineHighlight * 0.28 + falloff * crest * 0.12, 0.0, 0.34));

    // Calm outer vignette keeping brightness restrained
    vec2 uvCentered = (frag / u_resolution) - 0.5;
    float vignette = 1.0 - smoothstep(0.32, 0.95, length(uvCentered * vec2(1.05, 1.15)));
    col *= mix(0.55, 0.94, vignette);

    // Subtle film grain
    float grain = (hash12(frag + fract(t * 4.7) * 256.0) - 0.5) * 0.022;
    col = clamp(col + grain, 0.0, 1.0);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function draw2DFallback(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  mouseX: number,
  mouseY: number,
  mouseActive: number
) {
  const px = (mouseX - 0.5) * -9 * mouseActive;
  const py = (mouseY - 0.5) * -9 * mouseActive;

  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, "#060911");
  baseGrad.addColorStop(0.55, "#0B0F1A");
  baseGrad.addColorStop(1, "#060911");
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  const cursorPxX = mouseX * width;
  const cursorPxY = mouseY * height;

  const blobs = [
    {
      x: width * (0.28 + Math.sin(time * 0.14) * 0.06) + px,
      y: height * (0.34 + Math.cos(time * 0.12) * 0.07) + py,
      r: Math.max(width, height) * 0.42,
      color: "rgba(19, 37, 74, 0.58)",
      attract: 0.12,
    },
    {
      x: width * (0.72 + Math.cos(time * 0.11) * 0.07) + px,
      y: height * (0.64 + Math.sin(time * 0.13) * 0.06) + py,
      r: Math.max(width, height) * 0.38,
      color: "rgba(34, 74, 148, 0.24)",
      attract: 0.2,
    },
    {
      x: width * (0.52 + Math.sin(time * 0.17 + 1.4) * 0.08) + px,
      y: height * (0.46 + Math.cos(time * 0.15 + 0.8) * 0.08) + py,
      r: Math.max(width, height) * 0.32,
      color: "rgba(59, 130, 246, 0.14)",
      attract: 0.26,
    },
    {
      x: cursorPxX + px,
      y: cursorPxY + py,
      r: 300,
      color: `rgba(59, 130, 246, ${0.09 * mouseActive})`,
      attract: 1,
    },
  ];

  ctx.globalCompositeOperation = "screen";
  for (const blob of blobs) {
    const bx = blob.attract === 1
      ? blob.x
      : blob.x + (cursorPxX - blob.x) * blob.attract * mouseActive;
    const by = blob.attract === 1
      ? blob.y
      : blob.y + (cursorPxY - blob.y) * blob.attract * mouseActive;

    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, blob.r);
    grad.addColorStop(0, blob.color);
    grad.addColorStop(0.55, blob.color.replace(/[\d.]+\)$/, "0.04)"));
    grad.addColorStop(1, "rgba(6, 9, 17, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, blob.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}

export function LiquidBackground({ className = "" }: LiquidBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;

    let rafId = 0;
    let isDisposed = false;
    let isHidden = document.hidden;

    // Smoothed cursor & inertia state (normalized 0..1 screen coords, top-left origin)
    let targetMouseX = 0.5;
    let targetMouseY = 0.5;
    let currentMouseX = 0.5;
    let currentMouseY = 0.5;
    let velX = 0;
    let velY = 0;
    let targetActive = 0;
    let currentActive = 0;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.75);

    // Attempt WebGL first
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });

    let program: WebGLProgram | null = null;
    let positionBuffer: WebGLBuffer | null = null;
    let uResolution: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uDpr: WebGLUniformLocation | null = null;
    let uMouse: WebGLUniformLocation | null = null;
    let uMouseVel: WebGLUniformLocation | null = null;
    let uMouseActive: WebGLUniformLocation | null = null;
    let ctx2d: CanvasRenderingContext2D | null = null;

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
      if (vs && fs) {
        program = gl.createProgram();
        if (program) {
          gl.attachShader(program, vs);
          gl.attachShader(program, fs);
          gl.linkProgram(program);
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            program = null;
          }
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }

      if (program) {
        gl.useProgram(program);
        positionBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
          gl.STATIC_DRAW
        );
        const posLoc = gl.getAttribLocation(program, "a_position");
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

        uResolution = gl.getUniformLocation(program, "u_resolution");
        uTime = gl.getUniformLocation(program, "u_time");
        uDpr = gl.getUniformLocation(program, "u_dpr");
        uMouse = gl.getUniformLocation(program, "u_mouse");
        uMouseVel = gl.getUniformLocation(program, "u_mouseVel");
        uMouseActive = gl.getUniformLocation(program, "u_mouseActive");
      }
    }

    if (!program) {
      ctx2d = canvas.getContext("2d", { alpha: false });
    }

    const resize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, program ? 1.75 : 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      if (gl && program) {
        gl.viewport(0, 0, canvas.width, canvas.height);
      } else if (ctx2d) {
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const renderFrame = (simTime: number) => {
      if (gl && program) {
        gl.useProgram(program);
        gl.uniform2f(uResolution, canvas.width, canvas.height);
        gl.uniform1f(uTime, simTime);
        gl.uniform1f(uDpr, dpr);
        // Flip Y for WebGL bottom-left origin
        gl.uniform2f(uMouse, currentMouseX, 1.0 - currentMouseY);
        gl.uniform2f(uMouseVel, velX, -velY);
        gl.uniform1f(uMouseActive, currentActive);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else if (ctx2d) {
        draw2DFallback(
          ctx2d,
          width,
          height,
          simTime,
          currentMouseX,
          currentMouseY,
          currentActive
        );
      }
    };

    let simTime = 3.8;
    let lastTimestamp = performance.now();

    const tick = (now: number) => {
      if (isDisposed || isHidden || reducedMotion) return;

      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      // Slow, tranquil ambient drift even when cursor is idle
      simTime += rawDt * 0.16;

      // Smooth, relaxed inertia / lag toward cursor target
      const followRate = 1.0 - Math.exp(-rawDt * 3.8);
      const activeRate = 1.0 - Math.exp(-rawDt * 3.0);

      const prevX = currentMouseX;
      const prevY = currentMouseY;
      currentMouseX += (targetMouseX - currentMouseX) * followRate;
      currentMouseY += (targetMouseY - currentMouseY) * followRate;
      currentActive += (targetActive - currentActive) * activeRate;

      // Gentle directional velocity wake that settles slowly
      const instantVx = currentMouseX - prevX;
      const instantVy = currentMouseY - prevY;
      const velDecay = Math.exp(-rawDt * 3.8);
      velX = velX * velDecay + instantVx * 1.4;
      velY = velY * velDecay + instantVy * 1.4;

      renderFrame(simTime);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoopIfNeeded = () => {
      window.cancelAnimationFrame(rafId);
      if (reducedMotion) {
        currentActive = 0;
        velX = 0;
        velY = 0;
        renderFrame(3.8);
        return;
      }
      if (!isHidden) {
        lastTimestamp = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const updatePointer = (clientX: number, clientY: number) => {
      if (reducedMotion) return;
      targetMouseX = Math.min(1, Math.max(0, clientX / Math.max(1, width)));
      targetMouseY = Math.min(1, Math.max(0, clientY / Math.max(1, height)));
      targetActive = 1;
    };

    const handlePointerMove = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
    };

    const handlePointerLeave = () => {
      targetActive = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        updatePointer(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const handleTouchEnd = () => {
      targetActive = 0;
    };

    const handleVisibilityChange = () => {
      isHidden = document.hidden;
      if (!isHidden && !reducedMotion) {
        lastTimestamp = performance.now();
        rafId = window.requestAnimationFrame(tick);
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startLoopIfNeeded();
    };

    const handleResize = () => {
      resize();
      if (reducedMotion) {
        renderFrame(3.8);
      }
    };

    resize();
    startLoopIfNeeded();

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("mouseleave", handlePointerLeave);
    window.addEventListener("touchstart", handleTouchMove, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      isDisposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handlePointerLeave);
      window.removeEventListener("touchstart", handleTouchMove);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionQuery.removeEventListener("change", handleMotionChange);

      if (gl) {
        if (positionBuffer) gl.deleteBuffer(positionBuffer);
        if (program) gl.deleteProgram(program);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`fixed inset-0 h-full w-full pointer-events-none select-none ${className}`}
    />
  );
}

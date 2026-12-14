"use client";

import { useEffect, useRef } from "react";
import { hasFastWebGL } from "@/lib/gpu";
import { cssRgb, subscribeTheme } from "@/lib/theme";

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

/**
 * Purple pixel "terrain": cells made of horizontal slats, denser at the bottom,
 * slowly drifting noise, random flicker and a glow that follows the cursor.
 */
const FRAG = `#version 300 es
precision highp float;
uniform float uTime;
uniform vec2 uRes;    // canvas size in px
uniform vec2 uMouse;  // px, y up
uniform float uPower; // 0..1: how much the cursor glow shows (eased in/out on the JS side)
uniform float uRadius; // glow radius in px
uniform vec3 uInk, uDeep, uViolet, uBright; // theme colors (lib/theme.ts)
out vec4 outColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
  return v;
}

void main() {
  float cell = 18.0;
  vec2 px = gl_FragCoord.xy;
  vec2 id = floor(px / cell);
  vec2 f = fract(px / cell);
  vec2 center = (id + 0.5) * cell;
  float y = center.y / uRes.y; // 0 bottom .. 1 top

  // Terrain: drifting noise must beat a threshold that rises with height.
  float n = fbm(id * 0.075 + vec2(uTime * 0.05, uTime * 0.015));
  float m = length(uMouse - center);
  float near = uPower * exp(-m * m / (2.0 * uRadius * uRadius));
  float threshold = mix(0.22, 0.85, pow(y, 0.8)) - near * 0.45;
  float on = smoothstep(threshold, threshold + 0.06, n);

  // Flicker a few cells off/on.
  float flick = step(0.975, hash(id + floor(uTime * 6.0)));
  on *= 1.0 - flick * 0.8;

  // Cell shape: square with a gap, filled with 3 horizontal slats.
  vec2 sq = step(vec2(0.1), f) * step(f, vec2(0.9));
  float slats = step(0.35, fract(f.y * 3.0));
  float shape = sq.x * sq.y * slats;

  float level = clamp((n - threshold) * 2.5 + near * 0.6, 0.0, 1.0);
  vec3 col = mix(uDeep, uViolet, level);
  col = mix(col, uBright, near * 0.8);

  outColor = vec4(mix(uInk, col, on * shape), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
  return s;
}

export default function PixelField({ className = "" }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cvs = canvas.current;
    if (!cvs || !hasFastWebGL()) return; // software WebGL would stall the page
    const gl = cvs.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) return;

    let program: WebGLProgram;
    try {
      program = gl.createProgram()!;
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
    } catch {
      return; // leave the plain background
    }
    gl.useProgram(program);

    // Full-screen triangle.
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(program, "uTime");
    const uRes = gl.getUniformLocation(program, "uRes");
    const uMouse = gl.getUniformLocation(program, "uMouse");
    const uPower = gl.getUniformLocation(program, "uPower");
    const uRadius = gl.getUniformLocation(program, "uRadius");
    const uColors = (["uInk", "uDeep", "uViolet", "uBright"] as const).map((n) => gl.getUniformLocation(program, n));
    let palette: [number, number, number][] = [];
    const readPalette = () => {
      palette = ["--color-ink", "--color-violet-deep", "--color-violet", "--color-violet-bright"].map(cssRgb);
      if (reduce) draw(0);
    };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    // Glow position (px, y up) and strength; t* are the targets the pointer sets.
    const mouse = { x: 0, y: 0, tx: 0, ty: 0, power: 0, tpower: 0 };
    /** Distance (CSS px) the pointer must travel into the canvas before the glow is at full strength. */
    const EDGE = 70;
    let raf = 0;
    let visible = false;
    const start = performance.now();

    const resize = () => {
      const r = cvs.getBoundingClientRect();
      cvs.width = Math.max(1, Math.round(r.width * dpr));
      cvs.height = Math.max(1, Math.round(r.height * dpr));
      gl.viewport(0, 0, cvs.width, cvs.height);
      if (reduce) draw(0);
    };

    const draw = (t: number) => {
      // Ease the glow toward the pointer, and fade it in/out instead of switching it.
      if (mouse.power < 0.01 && mouse.tpower > 0) {
        mouse.x = mouse.tx; // appear where the pointer is, not where it left
        mouse.y = mouse.ty;
      } else {
        mouse.x += (mouse.tx - mouse.x) * 0.12;
        mouse.y += (mouse.ty - mouse.y) * 0.12;
      }
      mouse.power += (mouse.tpower - mouse.power) * 0.08;
      gl.uniform1f(uTime, t);
      gl.uniform2f(uRes, cvs.width, cvs.height);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uPower, mouse.power);
      gl.uniform1f(uRadius, 95 * dpr);
      palette.forEach((c, i) => gl.uniform3f(uColors[i], c[0], c[1], c[2]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (visible) draw((performance.now() - start) / 1000);
    };

    const onMove = (e: PointerEvent) => {
      const r = cvs.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      // Only react once the pointer is really over the terrain (not above it),
      // ramping up over the first EDGE px so it doesn't fire the moment you get near.
      const inside = x >= 0 && y >= 0 && x <= r.width && y <= r.height;
      mouse.tpower = inside ? Math.min(1, y / EDGE) : 0;
      if (inside) {
        mouse.tx = x * dpr;
        mouse.ty = (r.height - y) * dpr;
      }
    };

    readPalette();
    const stopTheme = subscribeTheme(readPalette);
    const ro = new ResizeObserver(resize);
    ro.observe(cvs);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cvs);
    const onLeave = () => (mouse.tpower = 0);
    window.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    if (!reduce) raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      stopTheme();
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className={`block ${className}`}
      // CSS fallback (no WebGL / software rendering): purple pixel grid fading upward.
      style={{
        backgroundImage:
          "linear-gradient(to top, color-mix(in oklab, var(--color-violet) 55%, transparent), transparent 85%), radial-gradient(var(--color-ink) 30%, transparent 31%)",
        backgroundSize: "100% 100%, 18px 18px",
      }}
    />
  );
}

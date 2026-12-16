/**
 * 雨窗背景 sense.rain-glass（移植自 Kokonut UI Rain Glass Background，MIT，作者 @dorianbaffier）：
 * 隔着下雨的玻璃看一张图。水滴聚拢、变重后流下，每一滴都是一枚小透镜；按住拖动可擦去雾气。
 * - WebGL2 画玻璃：场景图（雾里模糊、擦过处清晰）+ 水滴法线图（折射与高光）+ 细雾珠；
 * - 水滴在 2D 画布上模拟，每帧盖章成法线图上传；雾气图记录擦过与流过的痕迹，慢慢重新起雾；
 * - 只填满父元素，不带标题与正文，内容由使用方叠在上面；
 * - 离开视口或标签页隐藏时停止；系统要求减少动效时只画静止的一帧；不支持 WebGL2 时只显示场景图。
 * 这是实时特效：自己计时、用随机数，不按外部时钟求值。逐帧渲染（录制）要换成按时间与种子求值的版本。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "../core/cn"
import type { RainGlassProps } from "./rain-glass.schema"

/** 水滴图按 3/4 尺寸画，雾气图按 1/2 */
const WATER_SCALE = 0.75
const FOG_SCALE = 0.5
/** 玻璃上同时最多的水滴数 */
const MAX_DROPS = 140
/** 半径达到这么大（CSS 像素）就开始往下流 */
const RUN_AT = 7.5
/** 擦过的地方重新起雾所需的秒数 */
const FOG_BACK = 9
const FOG_STEP = 0.25
/** 雾气遮住景的程度，0～1 */
const FOG_AMOUNT = 0.6
const WIPE_WIDTH = 64

const VERTEX = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene;
uniform sampler2D uWater;
uniform sampler2D uClear;
uniform vec4 uCover;
uniform vec2 uRes;
uniform vec3 uFog;
uniform float uFogAmount;

vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

float mist(vec2 px, out vec2 normal) {
  vec2 cell = floor(px / 7.0);
  if (hash(cell + 7.7).x > 0.55) {
    normal = vec2(0.0);
    return 0.0;
  }
  vec2 h = hash(cell);
  vec2 center = (cell + 0.2 + 0.6 * h) * 7.0;
  float r = 0.6 + 1.7 * pow(hash(cell + 3.1).x, 3.0);
  vec2 d = (px - center) / r;
  normal = d;
  return sqrt(max(0.0, 1.0 - dot(d, d)));
}

vec3 scene(vec2 uv, float lod) {
  return textureLod(uScene, uv * uCover.xy + uCover.zw, lod).rgb;
}

float shine(vec2 n, float thick) {
  vec3 l = normalize(vec3(-0.45, 0.55, 0.7));
  return pow(max(dot(normalize(vec3(n.x, -n.y, thick + 0.15)), l), 0.0), 36.0);
}

void main() {
  vec2 uv = vUv;
  vec4 w = texture(uWater, uv);
  vec2 n = w.rg * 2.0 - 1.0;
  float thick = w.b;
  float clear = texture(uClear, uv).r;

  vec3 soft = mix(scene(uv, 5.0), uFog, uFogAmount);
  vec3 glass = mix(soft, scene(uv, 0.6), clear);

  vec2 aspect = vec2(uRes.y / uRes.x, 1.0);
  vec2 bent = uv + vec2(-n.x, n.y) * aspect * 0.07 * (0.5 + thick);
  vec3 drop = mix(scene(bent, 0.4), soft, 0.18);
  drop *= mix(0.8, 1.05, smoothstep(0.0, 0.6, thick));
  drop += shine(n, thick) * 0.55;
  float a = smoothstep(0.02, 0.18, thick);
  vec3 col = mix(glass, drop, a);

  vec2 mn;
  float m = mist(vec2(uv.x, 1.0 - uv.y) * uRes, mn) * (1.0 - clear);
  vec3 bead = mix(glass, scene(uv - mn * 0.004, 1.0), 0.5);
  bead = bead * mix(0.92, 1.06, m) + shine(mn, m) * 0.35;
  col = mix(col, bead, smoothstep(0.05, 0.4, m) * (1.0 - a) * 0.75);

  o = vec4(col, 1.0);
}`

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/** 任意 CSS 颜色（含 oklch）→ 0～1 的 RGB：画进一个像素再读出 */
function toRgb(color: string, probe: CanvasRenderingContext2D): [number, number, number] {
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data
  return [r / 255, g / 255, b / 255]
}

/** 一滴水的法线图：红绿为表面倾斜，蓝为水的厚度；画一次，每滴盖章 */
function dropSprite() {
  const size = 64
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) return canvas
  const image = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) / size) * 2 - 1
      const dy = ((y + 0.5) / size) * 2 - 1
      const d = Math.hypot(dx, dy)
      const i = (y * size + x) * 4
      const edge = Math.min(1, Math.max(0, (1 - d) / 0.12))
      image.data[i] = 128 + dx * 127
      image.data[i + 1] = 128 + dy * 127
      image.data[i + 2] = Math.sqrt(Math.max(0, 1 - d * d)) * 255
      image.data[i + 3] = edge * 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

interface Drop {
  x: number
  y: number
  r: number
  vy: number
  /** 流动时的横向漂移，路径不是直线 */
  drift: number
  /** 自上次留下小水珠后流过的距离 */
  trail: number
}

interface Pane {
  resize: (w: number, h: number, cssW: number, cssH: number) => void
  setScene: (image: HTMLImageElement, cssW: number, cssH: number) => void
  setCover: (cssW: number, cssH: number) => void
  setFog: (rgb: [number, number, number], amount: number) => void
  upload: (water: HTMLCanvasElement, clear: HTMLCanvasElement) => void
  draw: () => void
  destroy: () => void
}

function texture(gl: WebGL2RenderingContext, unit: number) {
  const tex = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([128, 128, 0, 255])
  )
  return tex
}

function createPane(gl: WebGL2RenderingContext): Pane | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!(vertex && fragment && program)) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.bindAttribLocation(program, 0, "aPos")
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  const at = (name: string) => gl.getUniformLocation(program, name)

  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  const sceneTex = texture(gl, 0)
  const waterTex = texture(gl, 1)
  const clearTex = texture(gl, 2)
  let imageAspect = 1

  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL 的 useProgram，不是 React hook
  gl.useProgram(program)
  gl.uniform1i(at("uScene"), 0)
  gl.uniform1i(at("uWater"), 1)
  gl.uniform1i(at("uClear"), 2)
  gl.uniform4f(at("uCover"), 1, 1, 0, 0)

  // 场景图铺满玻璃，同 object-fit: cover
  const setCover = (cssW: number, cssH: number) => {
    const ratio = cssW / cssH / imageAspect
    const sx = ratio > 1 ? 1 : ratio
    const sy = ratio > 1 ? 1 / ratio : 1
    gl.uniform4f(at("uCover"), sx, sy, 0.5 - sx / 2, 0.5 - sy / 2)
  }

  return {
    resize: (w, h, cssW, cssH) => {
      gl.viewport(0, 0, w, h)
      gl.uniform2f(at("uRes"), cssW, cssH)
    },
    setScene: (image, cssW, cssH) => {
      imageAspect = image.naturalWidth / image.naturalHeight
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, sceneTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      setCover(cssW, cssH)
    },
    setCover,
    setFog: (rgb, amount) => {
      gl.uniform3f(at("uFog"), rgb[0], rgb[1], rgb[2])
      gl.uniform1f(at("uFogAmount"), amount)
    },
    upload: (water, clear) => {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, waterTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, water)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, clearTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, clear)
    },
    draw: () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4),
    destroy: () => {
      gl.deleteTexture(sceneTex)
      gl.deleteTexture(waterTex)
      gl.deleteTexture(clearTex)
      gl.deleteBuffer(quad)
      gl.deleteProgram(program)
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
    }
  }
}

function rainDrop(width: number, height: number): Drop {
  return {
    x: Math.random() * width,
    y: Math.random() * height * 0.95,
    r: 2.5 + Math.random() ** 2 * 6,
    vy: 0,
    drift: (Math.random() - 0.5) * 0.6,
    trail: 0
  }
}

/** 流动的水滴吞并路上碰到的水滴 */
function swallow(d: Drop, drops: Drop[]) {
  for (const other of drops) {
    if (other === d || other.r <= 0) continue
    const reach = (d.r + other.r) * 0.8
    if (
      Math.abs(other.x - d.x) < reach &&
      Math.abs(other.y - d.y) < reach &&
      Math.hypot(other.x - d.x, other.y - d.y) < reach
    ) {
      d.r = Math.min(16, Math.hypot(d.r, other.r * 0.9))
      other.r = 0
    }
  }
}

/** 推进水滴：重的往下流，留下痕迹与小水珠，吞并别的水滴 */
function stepDrops(drops: Drop[], dt: number, height: number, clear: CanvasRenderingContext2D) {
  const fresh: Drop[] = []
  for (const d of drops) {
    if (d.r < RUN_AT) continue
    // 越重流得越快；摩擦让它走走停停
    const pull = 140 + d.r * 22
    d.vy += (pull - d.vy) * Math.min(1, dt * (Math.random() < 0.06 ? 0.4 : 3))
    const dy = d.vy * dt
    d.y += dy
    d.x += d.drift * dy * 0.25 + (Math.random() - 0.5) * 0.4
    d.trail += dy
    // 流过的地方擦出一道细线
    clear.beginPath()
    clear.arc(d.x * FOG_SCALE, d.y * FOG_SCALE, d.r * 0.7 * FOG_SCALE, 0, 7)
    clear.fill()
    if (d.trail > d.r * 3) {
      d.trail = -Math.random() * d.r * 4
      d.r *= 0.985
      fresh.push({
        x: d.x + (Math.random() - 0.5) * 2,
        y: d.y - d.r * 1.2,
        r: d.r * (0.14 + Math.random() * 0.14),
        vy: 0,
        drift: 0,
        trail: 0
      })
    }
    swallow(d, drops)
    if (d.y - d.r > height) d.r = 0
  }
  return fresh
}

/** 把每滴水盖章到水滴图 */
function paintWater(
  ctx: CanvasRenderingContext2D,
  drops: Drop[],
  sprite: HTMLCanvasElement,
  width: number,
  height: number
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = "rgb(128, 128, 0)"
  ctx.fillRect(0, 0, width * WATER_SCALE, height * WATER_SCALE)
  ctx.setTransform(WATER_SCALE, 0, 0, WATER_SCALE, 0, 0)
  for (const d of drops) {
    // 流动的水滴拉成泪滴形
    const tall = d.vy > 20 ? 1.25 : 1
    ctx.drawImage(sprite, d.x - d.r, d.y - d.r * tall, d.r * 2, d.r * 2 * tall)
  }
}

export function RainGlass({
  src,
  rain = 0.6,
  fog = "#14181b",
  interactive = true,
  className
}: RainGlassProps & { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [webgl, setWebgl] = useState(true)

  useEffect(() => {
    const root = rootRef.current
    const canvas = canvasRef.current
    const gl = canvas?.getContext("webgl2", { alpha: false, antialias: false, depth: false })
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    const pane = gl ? createPane(gl) : null
    const waterCanvas = document.createElement("canvas")
    const clearCanvas = document.createElement("canvas")
    const water = waterCanvas.getContext("2d")
    const clear = clearCanvas.getContext("2d")
    if (!(root && canvas && probe && pane && water && clear)) {
      setWebgl(false)
      return
    }
    setWebgl(true)
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const sprite = dropSprite()
    let drops: Drop[] = []
    let width = 0
    let height = 0
    let raf = 0
    let last = 0
    let visible = true
    let spawn = 0
    let fogClock = 0
    const hand = { down: false, x: 0, y: 0 }
    pane.setFog(toRgb(fog, probe), FOG_AMOUNT)

    const render = () => {
      paintWater(water, drops, sprite, width, height)
      pane.upload(waterCanvas, clearCanvas)
      pane.draw()
    }

    // 画布按父元素在屏幕上的实际大小建，舞台缩放后清晰度不变
    const build = () => {
      const rect = root.getBoundingClientRect()
      const resized = Math.abs(rect.width - width) > 1 || Math.abs(rect.height - height) > 1
      width = rect.width
      height = rect.height
      if (width < 2 || height < 2) return
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      pane.resize(canvas.width, canvas.height, width, height)
      pane.setCover(width, height)
      waterCanvas.width = Math.round(width * WATER_SCALE)
      waterCanvas.height = Math.round(height * WATER_SCALE)
      clearCanvas.width = Math.round(width * FOG_SCALE)
      clearCanvas.height = Math.round(height * FOG_SCALE)
      clear.fillStyle = "black"
      clear.fillRect(0, 0, clearCanvas.width, clearCanvas.height)
      if (resized || drops.length === 0) {
        drops = []
        const settled = Math.round(20 + rain * 40)
        for (let i = 0; i < settled; i++) {
          const d = rainDrop(width, height)
          d.r = Math.min(d.r, RUN_AT - 0.5)
          drops.push(d)
        }
      }
      render()
    }

    const frame = (now: number) => {
      raf = 0
      if (!visible) return
      const dt = Math.min((now - (last || now - 16)) / 1000, 1 / 20)
      last = now
      // 新的雨滴落下；满了就让某一滴变重
      spawn += dt * (4 + rain * 22)
      while (spawn > 1) {
        spawn -= 1
        if (drops.length < MAX_DROPS) drops.push(rainDrop(width, height))
        else {
          const d = drops[Math.floor(Math.random() * drops.length)]
          if (d) d.r = Math.min(14, d.r + 1.2)
        }
      }
      const fresh = stepDrops(drops, dt, height, clear)
      drops = drops.filter((d) => d.r > 0.6).concat(fresh)
      // 擦过的地方慢慢重新起雾；分步加深，避免 8 位雾气图停在浅灰
      fogClock += dt
      if (fogClock > FOG_STEP) {
        clear.fillStyle = `rgba(0, 0, 0, ${(fogClock / FOG_BACK) * 2.4})`
        clear.fillRect(0, 0, clearCanvas.width, clearCanvas.height)
        clear.fillStyle = "white"
        fogClock = 0
      }
      render()
      raf = requestAnimationFrame(frame)
    }
    const start = () => {
      if (!raf && visible && !reduceMotion) {
        last = 0
        raf = requestAnimationFrame(frame)
      }
    }

    build()
    canvas.style.opacity = "1"
    start()

    const image = new Image()
    image.crossOrigin = "anonymous"
    image.decoding = "async"
    image.onload = () => {
      pane.setScene(image, width, height)
      if (reduceMotion) render()
    }
    image.src = src

    const resizeObserver = new ResizeObserver(() => build())
    resizeObserver.observe(root)
    let onScreen = true
    const intersection = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true
      visible = onScreen && document.visibilityState === "visible"
      start()
    })
    intersection.observe(root)
    const onVisibility = () => {
      visible = onScreen && document.visibilityState === "visible"
      start()
    }
    document.addEventListener("visibilitychange", onVisibility)

    const local = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    // 拖动像用手掌擦玻璃：雾气和下面的水滴一起擦掉
    const wipe = (x: number, y: number) => {
      clear.strokeStyle = "white"
      clear.lineCap = "round"
      clear.lineWidth = WIPE_WIDTH * FOG_SCALE
      clear.filter = "blur(3px)"
      clear.beginPath()
      clear.moveTo(hand.x * FOG_SCALE, hand.y * FOG_SCALE)
      clear.lineTo(x * FOG_SCALE, y * FOG_SCALE)
      clear.stroke()
      clear.filter = "none"
      const reach = WIPE_WIDTH / 2
      for (const d of drops) {
        if (Math.hypot(d.x - x, d.y - y) < reach + d.r * 0.5) d.r = 0
      }
      hand.x = x
      hand.y = y
      if (reduceMotion) render()
    }
    const onDown = (event: PointerEvent) => {
      if ((event.target as HTMLElement).closest("a, button, input, textarea")) return
      const p = local(event)
      hand.down = true
      hand.x = p.x
      hand.y = p.y
      wipe(p.x, p.y)
    }
    const onMove = (event: PointerEvent) => {
      if (!hand.down) return
      const p = local(event)
      wipe(p.x, p.y)
    }
    const onUp = () => {
      hand.down = false
    }
    if (interactive) {
      root.addEventListener("pointerdown", onDown)
      root.addEventListener("pointermove", onMove)
      window.addEventListener("pointerup", onUp)
      window.addEventListener("pointercancel", onUp)
    }

    return () => {
      cancelAnimationFrame(raf)
      image.onload = null
      resizeObserver.disconnect()
      intersection.disconnect()
      document.removeEventListener("visibilitychange", onVisibility)
      root.removeEventListener("pointerdown", onDown)
      root.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
      pane.destroy()
    }
  }, [src, rain, fog, interactive])

  return (
    <div
      ref={rootRef}
      className={cn("relative h-full w-full touch-pan-y select-none overflow-hidden", className)}
      style={{ background: fog }}
    >
      {webgl ? (
        <canvas
          ref={canvasRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0 transition-opacity duration-700 ease-out"
        />
      ) : (
        // 不支持 WebGL2：只显示场景图
        <div
          aria-hidden
          className="absolute inset-0 bg-center bg-cover opacity-60"
          style={{ backgroundImage: `url(${JSON.stringify(src)})` }}
        />
      )}
    </div>
  )
}

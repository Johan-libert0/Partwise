import type { CSSProperties, JSX } from 'react'

export type Shader = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }
/** Paints the part of the frame that starts at `origin`, in pixels from the lower left. */
export type Paint = (gl: WebGL2RenderingContext, shader: Shader, origin: [number, number], light: boolean, wide?: number, high?: number) => void
export const link: (gl: WebGL2RenderingContext) => Shader | null
export default function LineWaves(props: {
  color1?: string; color2?: string; color3?: string; colorCycleSpeed?: number; speed?: number; lineCount?: number; lineWidth?: number; glow?: number
  brightness?: number; highlight?: number; highlightWidth?: number; warpIntensity?: number; warpScale?: number; rotation?: number; edgeFade?: number
  enableMouseInteraction?: boolean; mouseInfluence?: number; clickRipple?: boolean; intro?: boolean; lightMode?: boolean; opacity?: number
  maxDevicePixelRatio?: number; className?: string; style?: CSSProperties; onDraw?: (canvas: HTMLCanvasElement, paint: Paint) => void
}): JSX.Element

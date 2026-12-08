// Type tối thiểu cho imagetracerjs 1.2.6 (thư viện không kèm type).
// Chỉ khai các API mà app dùng: imagedataToTracedata + svgpathstring.
declare module 'imagetracerjs' {
  export interface ImageDataLike {
    width: number
    height: number
    data: Uint8ClampedArray
  }

  export interface TracePaletteColor {
    r: number
    g: number
    b: number
    a: number
  }

  export interface TraceSegment {
    type: string
    x1: number
    y1: number
    x2: number
    y2: number
    x3?: number
    y3?: number
  }

  export interface TracePath {
    segments: TraceSegment[]
    boundingbox: number[]
    holechildren: number[]
    isholepath: boolean
  }

  export interface Tracedata {
    layers: TracePath[][]
    palette: TracePaletteColor[]
    width: number
    height: number
  }

  export interface ImageTracerOptions {
    [key: string]: number | string | boolean | undefined
  }

  export interface ImageTracerApi {
    imagedataToTracedata: (imgd: ImageDataLike, options?: ImageTracerOptions) => Tracedata
    svgpathstring: (tracedata: Tracedata, lnum: number, pathnum: number, options?: ImageTracerOptions) => string
    getsvgstring: (tracedata: Tracedata, options?: ImageTracerOptions) => string
  }

  const ImageTracer: ImageTracerApi
  export default ImageTracer
  export const imagedataToTracedata: ImageTracerApi['imagedataToTracedata']
  export const svgpathstring: ImageTracerApi['svgpathstring']
  export const getsvgstring: ImageTracerApi['getsvgstring']
}

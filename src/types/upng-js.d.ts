declare module 'upng-js' {
  interface DecodedPng {
    width: number;
    height: number;
    depth: number;
    ctype: number;
    frames: unknown[];
    tabs: Record<string, unknown>;
    data: Uint8Array;
  }
  const UPNG: {
    decode(buffer: ArrayBuffer | Uint8Array): DecodedPng;
    toRGBA8(img: DecodedPng): ArrayBuffer[];
    encode(
      buffers: ArrayBuffer[],
      width: number,
      height: number,
      colors?: number
    ): ArrayBuffer;
  };
  export default UPNG;
}

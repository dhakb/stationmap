export {}

declare global {
  interface Window {
    stationmapElectron?: { platform: NodeJS.Platform }
  }
}

const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('stationmapElectron', {
  platform: process.platform,
})

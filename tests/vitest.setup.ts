function createCanvasContext(): CanvasRenderingContext2D {
  const context = {
    canvas: document.createElement('canvas'),
    fillStyle: '#000000',
    font: '10px sans-serif',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    lineWidth: 1,
    strokeStyle: '#000000',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    clearRect: function () {},
    drawImage: function () {},
    fillRect: function () {},
    fillText: function () {},
    getImageData: function () {
      return { data: new Uint8ClampedArray(0) } as ImageData
    },
    measureText: function (text: string) {
      return { width: text.length * 8 } as TextMetrics
    },
    restore: function () {},
    save: function () {},
    scale: function () {},
    setLineDash: function () {},
    stroke: function () {},
    strokeRect: function () {},
    translate: function () {},
  }

  return context as unknown as CanvasRenderingContext2D
}

if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = function (contextId: string) {
    if (contextId === '2d') {
      return createCanvasContext()
    }

    return null
  } as typeof HTMLCanvasElement.prototype.getContext

  HTMLCanvasElement.prototype.toDataURL = function () {
    return 'data:image/png;base64,'
  }
}

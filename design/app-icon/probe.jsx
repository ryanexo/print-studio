// Coordinate-system probe for Illustrator scripting on this machine (ASCII only).
var OUT = 'C:/Users/leven/addons/dev/project/ryan-printer/design/app-icon/'
var R = ''
function pr(s) {
  R += s + '\n'
}
function solidRGB(r, g, b) {
  var c = new RGBColor()
  c.red = r
  c.green = g
  c.blue = b
  return c
}

var doc = app.documents.add(DocumentColorSpace.RGB, 1024, 1024)
pr('ver=' + app.version)
pr('cs=' + doc.coordinateSystem)
try {
  doc.coordinateSystem = CoordinateSystem.ARTBOARDCOORDINATESYSTEM
  pr('cs-set=ok')
} catch (e0) {
  pr('cs-set=ERR ' + e0.message)
}
pr('cs2=' + doc.coordinateSystem)
pr('abr=' + doc.artboards[0].artboardRect.join(','))
pr('ruler=' + doc.rulerOrigin.join(','))

var layer = doc.activeLayer

var r1 = layer.pathItems.roundedRectangle(0, 0, 100, 100, 10, 10)
pr('r1.gb=' + r1.geometricBounds.join(',') + ' pos=' + r1.position.join(','))
r1.position = [200, 300]
pr('r1.gb2=' + r1.geometricBounds.join(',') + ' pos2=' + r1.position.join(','))
r1.remove()

var e1 = layer.pathItems.ellipse(500, 500, 40, 40)
pr('e1.gb=' + e1.geometricBounds.join(','))
e1.remove()

var tf = layer.textFrames.add()
tf.contents = 'P'
tf.textRange.characterAttributes.size = 600
pr('tf.gb=' + tf.geometricBounds.join(',') + ' pos=' + tf.position.join(','))
var og = tf.createOutline()
pr(
  'og.gb=' +
    og.geometricBounds.join(',') +
    ' items=' +
    og.pageItems.length +
    ' paths=' +
    og.pathItems.length +
    ' compounds=' +
    og.compoundPathItems.length,
)
og.remove()

// Marker squares placed via position property (assumed y-down top-left).
mk(0, 0, solidRGB(255, 0, 0)) // red    TL
mk(944, 0, solidRGB(0, 255, 0)) // green  TR
mk(0, 944, solidRGB(0, 0, 255)) // blue   BL
mk(944, 944, solidRGB(255, 255, 0)) // yellow BR
function mk(x, y, col) {
  var m = layer.pathItems.roundedRectangle(0, 0, 80, 80, 0, 0)
  m.fillColor = col
  m.stroked = false
  m.position = [x, y]
}

var opt = new ImageCaptureOptions()
opt.resolution = 72
opt.antiAliasing = true
opt.matte = false
doc.imageCapture(
  new File(OUT + 'probe1.png'),
  doc.artboards[0].artboardRect,
  opt,
)
try {
  doc.imageCapture(new File(OUT + 'probe2.png'), [0, 0, 1024, 1024], opt)
  pr('cap2=ok')
} catch (e2) {
  pr('cap2=ERR ' + e2.message)
}

doc.close(SaveOptions.DONOTSAVECHANGES)
pr('done')
R

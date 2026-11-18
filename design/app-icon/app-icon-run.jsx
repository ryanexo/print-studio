// Ryan Printer app icon builder - Illustrator ExtendScript (ES3 only)
// Blue gradient tile + layered stack sheets + yellow diagonal stripes + white "P"
// ASCII-only comments for safe encoding through COM DoJavaScriptFile.

var ICON_OUT_DIR =
  'C:/Users/leven/addons/dev/project/ryan-printer/design/app-icon'
var ICON_PREVIEW = ICON_OUT_DIR + '/app-icon-preview.png'
var ICON_AI = ICON_OUT_DIR + '/app-icon.ai'
var ICON_SIZE = 1024

var COL_BLUE_TOP = [46, 134, 255] // #2E86FF
var COL_BLUE_BOT = [13, 92, 196] // #0D5CC4
var COL_BLUE_DEEP = [9, 62, 147] // #093E93
var COL_YELLOW = [255, 228, 77] // #FFE44D
var COL_WHITE = [255, 255, 255]

function iconRgb(arr) {
  var c = new RGBColor()
  c.red = arr[0]
  c.green = arr[1]
  c.blue = arr[2]
  return c
}

function iconGradient(doc, top, bottom, angle) {
  var g = doc.gradients.add()
  g.type = GradientType.LINEAR
  var stops = g.gradientStops
  var n = stops.length
  for (var i = 0; i < n; i++) {
    var t = i / (n - 1)
    stops[i].position = t * 100
    stops[i].color = iconRgb([
      top[0] + (bottom[0] - top[0]) * t,
      top[1] + (bottom[1] - top[1]) * t,
      top[2] + (bottom[2] - top[2]) * t,
    ])
  }
  g.angle = angle
  var gc = new GradientColor()
  gc.gradient = g
  return gc
}

function iconCloseOld() {
  for (var i = app.documents.length - 1; i >= 0; i--) {
    if (app.documents[i].name.indexOf('app-icon') === 0) {
      app.documents[i].close(SaveOptions.DONOTSAVECHANGES)
    }
  }
}

function iconPickFont() {
  var prefs = ['SegoeUI-Black', 'Arial-Black', 'SegoeUI-Bold']
  for (var p = 0; p < prefs.length; p++) {
    for (var i = 0; i < app.textFonts.length; i++) {
      if (app.textFonts[i].name == prefs[p]) return app.textFonts[i]
    }
  }
  return null
}

function iconBuild(keepOpen) {
  iconCloseOld()
  new Folder(ICON_OUT_DIR).create()

  var doc = app.documents.add(DocumentColorSpace.RGB, ICON_SIZE, ICON_SIZE)
  var layer = doc.activeLayer
  layer.name = 'icon'

  // 1. Base tile: full-bleed rounded square, blue gradient
  var base = layer.pathItems.roundedRectangle(
    0,
    0,
    ICON_SIZE,
    ICON_SIZE,
    232,
    232,
  )
  base.name = 'bg-tile'
  base.filled = true
  base.stroked = false
  base.fillColor = iconGradient(doc, COL_BLUE_TOP, COL_BLUE_BOT, 60)

  // 2. Stacked sheets (cascade toward bottom-right)
  function sheet(top, left, color, opacity) {
    var s = layer.pathItems.roundedRectangle(top, left, 640, 640, 144, 144)
    s.filled = true
    s.stroked = false
    s.fillColor = color
    s.opacity = opacity
    return s
  }
  sheet(248, 256, iconRgb(COL_BLUE_DEEP), 80) // backmost, deep blue
  sheet(184, 192, iconRgb(COL_WHITE), 8) // middle sheet
  sheet(120, 128, iconRgb(COL_WHITE), 14) // front sheet, holds the P

  // 3. Yellow diagonal stripes, clipped to the base tile
  var grp = layer.groupItems.add()
  grp.name = 'deco-stripes'
  function bar(cx, cy, w, len, opacity) {
    var b = layer.pathItems.roundedRectangle(
      cy - len / 2,
      cx - w / 2,
      w,
      len,
      w / 2,
      w / 2,
    )
    b.filled = true
    b.stroked = false
    b.fillColor = iconRgb(COL_YELLOW)
    b.opacity = opacity
    b.rotate(-45, true, true, true, true, Transformation.CENTER)
    b.move(grp, ElementPlacement.PLACEATEND)
  }
  bar(48, 728, 46, 820, 45)
  bar(150, 830, 46, 820, 100)
  bar(252, 932, 46, 820, 100)
  var clip = base.duplicate()
  clip.name = 'deco-clip'
  clip.move(grp, ElementPlacement.PLACEATBEGINNING)
  clip.clipping = true
  grp.clipped = true

  // 4. Letter P (outlined text), white
  var font = iconPickFont()
  var tf = layer.textFrames.add()
  tf.contents = 'P'
  tf.textRange.characterAttributes.size = 600
  if (font) tf.textRange.characterAttributes.textFont = font
  var og = tf.createOutline()
  for (var i = 0; i < og.pathItems.length; i++) {
    og.pathItems[i].filled = true
    og.pathItems[i].stroked = false
    og.pathItems[i].fillColor = iconRgb(COL_WHITE)
  }
  var gb = og.geometricBounds
  var targetH = 430
  var scalePct = (targetH / (gb[3] - gb[1])) * 100
  og.resize(
    scalePct,
    scalePct,
    true,
    true,
    true,
    true,
    true,
    Transformation.CENTER,
  )
  gb = og.geometricBounds
  og.translate(446 - (gb[0] + gb[2]) / 2, 430 - (gb[1] + gb[3]) / 2)
  og.name = 'letter-p'

  // 5. Accent dot (echo of the logo's blinking cursor dot)
  var dot = layer.pathItems.ellipse(199, 629, 52, 52)
  dot.filled = true
  dot.stroked = false
  dot.fillColor = iconRgb(COL_YELLOW)
  dot.name = 'accent-dot'

  // 6. Export preview PNG
  var opt = new ImageCaptureOptions()
  opt.resolution = 96
  opt.antiAliasing = true
  opt.matte = false
  doc.imageCapture(new File(ICON_PREVIEW), doc.artboards[0].artboardRect, opt)

  try {
    app.executeMenuCommand('fitin')
  } catch (e1) {}

  if (keepOpen) {
    doc.saveAs(new File(ICON_AI))
  } else {
    doc.close(SaveOptions.DONOTSAVECHANGES)
  }
}

var ICON_STATUS = 'OK'
try {
  iconBuild(false)
} catch (e) {
  ICON_STATUS = 'ERR: ' + e.message + ' (line ' + e.line + ')'
}
ICON_STATUS

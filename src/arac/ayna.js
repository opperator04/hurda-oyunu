import * as THREE from 'three'

const order = ['ic', 'sol', 'ic', 'sag']
const widths = { dusuk: 384, orta: 640, yuksek: 1024 }
const worldUp = new THREE.Vector3(0, 1, 0)

function mirror(fov, aspect, width) {
  const eye = new THREE.PerspectiveCamera(fov, aspect, 0.3, 900)
  const target = new THREE.WebGLRenderTarget(width, width / aspect, {
    type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping
  })
  // Üçgenlerin yönünü korumak için yalnız dokuyu çevir.
  target.texture.repeat.x = -1
  target.texture.offset.x = 1
  target.texture.updateMatrix()
  return { eye, target }
}

export function createMirrors({ renderer, scene, camera }) {
  const mirrors = {
    ic: mirror(16, 4, widths.yuksek),
    sol: mirror(24, 1.6, widths.yuksek / 2),
    sag: mirror(24, 1.6, widths.yuksek / 2)
  }
  const textures = {
    ic: mirrors.ic.target.texture, sol: mirrors.sol.target.texture, sag: mirrors.sag.target.texture
  }
  const hidden = new Array(3), stats = {}
  let count = 0, next = 0, quality = 'yuksek', skip = false

  function setQuality(q) {
    if (q === quality || !Object.hasOwn(widths, q)) return
    quality = q
    skip = q === 'dusuk'
    const width = widths[q]
    mirrors.ic.target.setSize(width, width / 4)
    mirrors.sol.target.setSize(width / 2, width / 3.2)
    mirrors.sag.target.setSize(width / 2, width / 3.2)
  }

  function hideGlass(object) {
    if (object.userData.mirror === true) {
      hidden[count++] = object
      object.visible = false
    }
  }

  function update(view, { active, pose }) {
    if (!active || !pose) return
    if (skip) {
      skip = false
      return
    }
    skip = quality === 'dusuk'
    const name = order[next]
    next = (next + 1) % order.length
    const { eye, target } = mirrors[name]
    const p = pose[name]
    if (!p) return
    eye.position.copy(p.position)
    eye.up.copy(pose.up ?? worldUp)
    eye.lookAt(p.target)
    eye.layers.mask = camera.layers.mask

    const previous = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace?.(), mip = renderer.getActiveMipmapLevel?.()
    const { toneMapping, autoClear, shadowMap, info } = renderer
    const { autoUpdate, needsUpdate } = shadowMap
    const { autoReset } = info
    Object.assign(stats, info.render)
    try {
      scene.traverseVisible(hideGlass)
      renderer.toneMapping = THREE.NoToneMapping
      renderer.autoClear = true
      // Ana geçiş için bekleyen gölge güncellemesini tüketme.
      shadowMap.autoUpdate = shadowMap.needsUpdate = false
      info.autoReset = false
      renderer.setRenderTarget(target)
      renderer.render(scene, eye)
    } finally {
      while (count) {
        hidden[--count].visible = true
        hidden[count] = null
      }
      renderer.toneMapping = toneMapping
      renderer.autoClear = autoClear
      shadowMap.autoUpdate = autoUpdate
      shadowMap.needsUpdate = needsUpdate
      info.autoReset = autoReset
      if (info.render) Object.assign(info.render, stats)
      renderer.setRenderTarget(previous, face, mip)
    }
  }

  function dispose() {
    for (const name in mirrors) mirrors[name].target.dispose()
  }

  return { textures, update, setQuality, dispose }
}

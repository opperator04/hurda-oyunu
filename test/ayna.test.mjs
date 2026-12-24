import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createMirrors } from '../src/arac/ayna.js'

function setup() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  const pose = {}, passes = []
  const renderer = {
    target: null, face: 0, mip: 0, autoClear: false, toneMapping: THREE.AgXToneMapping,
    shadowMap: { enabled: true, autoUpdate: true, needsUpdate: true },
    info: {
      autoReset: false, reset() { assert.fail('Sayaçlar sıfırlanmamalı') },
      render: { frame: 41, calls: 6, triangles: 81, points: 2, lines: 3 }
    },
    getRenderTarget() { return this.target },
    getActiveCubeFace() { return this.face },
    getActiveMipmapLevel() { return this.mip },
    setRenderTarget(target, face = 0, mip = 0) {
      this.target = target
      this.face = face
      this.mip = mip
    },
    render(world, eye) {
      assert.equal(world, scene)
      assert.notEqual(eye, camera)
      assert.equal(this.toneMapping, THREE.NoToneMapping)
      assert.equal(this.autoClear, true)
      assert.deepEqual(this.shadowMap, { enabled: true, autoUpdate: false, needsUpdate: false })
      assert.equal(this.info.autoReset, false)
      for (const key in this.info.render) this.info.render[key]++
      const name = Object.keys(textures).find(key => textures[key] === this.target.texture)
      const { position, target } = pose[name]
      assert.deepEqual(eye.position, position)
      assert.deepEqual(eye.up, pose.up ?? new THREE.Vector3(0, 1, 0))
      const direction = target.clone().sub(position).normalize()
      assert.ok(eye.getWorldDirection(new THREE.Vector3()).distanceTo(direction) < 1e-6)
      assert.equal(eye.fov, name === 'ic' ? 16 : 24)
      assert.equal(eye.aspect, name === 'ic' ? 4 : 1.6)
      assert.equal(eye.near, 0.3)
      assert.equal(eye.far, 900)
      assert.ok(eye.projectionMatrix.elements[0] > 0)
      passes.push(name)
    }
  }
  const mirrors = createMirrors({ renderer, scene, camera })
  const { textures } = mirrors
  for (const [name, x] of [['ic', 0], ['sol', -1], ['sag', 1]]) {
    pose[name] = { position: new THREE.Vector3(x, 1.2, 4), target: new THREE.Vector3(x * 4, 1, 14) }
  }
  const step = (active = true) => mirrors.update(null, { active, pose })
  return { scene, renderer, passes, mirrors, pose, step }
}

test('Yalnız sürücü görünümünde, her çağrıda sıradaki tek aynayı çizer', () => {
  const { passes, pose, step } = setup()
  pose.up = new THREE.Vector3(0.6, 0.8, 0)
  for (const name of ['ic', 'sol', 'ic', 'sag', 'ic']) {
    const before = passes.length
    step(false)
    assert.equal(passes.length, before)
    step()
    assert.equal(passes.length, before + 1)
    assert.equal(passes.at(-1), name)
    delete pose.up
    pose.ic.position.z++
  }
})

test('Kalite değişiminde HDR dokuları korur, yalnız U eksenini ters çevirir', () => {
  const { mirrors, passes, step } = setup()
  const originals = { ...mirrors.textures }
  assert.equal(new Set(Object.values(originals)).size, 3)
  for (const [q, w, h, sw, sh] of [
    ['dusuk', 384, 96, 192, 120], ['orta', 640, 160, 320, 200], ['yuksek', 1024, 256, 512, 320]
  ]) {
    mirrors.setQuality(q)
    for (const name of ['ic', 'sol', 'sag']) {
      const tex = mirrors.textures[name]
      assert.equal(tex, originals[name])
      assert.ok(tex.isTexture && tex.isRenderTargetTexture)
      assert.equal(tex.type, THREE.HalfFloatType)
      assert.equal(tex.wrapS, THREE.RepeatWrapping)
      assert.equal(tex.repeat.x, -1)
      assert.equal(tex.offset.x, 1)
      assert.deepEqual(tex.transformUv(new THREE.Vector2(0.25, 0.5)).toArray(), [0.75, 0.5])
      assert.deepEqual([tex.image.width, tex.image.height], name === 'ic' ? [w, h] : [sw, sh])
    }
    passes.length = 0
    for (let i = 0; i < 4; i++) {
      if (q === 'dusuk') {
        step()
        assert.equal(passes.length, i)
        step(false)
      }
      step()
      assert.equal(passes.length, i + 1)
    }
    assert.deepEqual(passes, ['ic', 'sol', 'ic', 'sag'])
  }
  const disposed = new Set()
  for (const tex of Object.values(originals)) {
    tex.renderTarget.addEventListener('dispose', e => disposed.add(e.target))
  }
  mirrors.dispose()
  assert.equal(disposed.size, 3)
})

test('Çizim hata verse bile camları, gölgeleri, hedefi ve sayaçları geri yükler', () => {
  const { scene, renderer, step } = setup()
  const car = new THREE.Group()
  scene.add(car)
  const glass = new THREE.Object3D(), hidden = new THREE.Object3D()
  glass.userData.mirror = hidden.userData.mirror = true
  hidden.visible = false
  car.add(glass, hidden)
  const render = renderer.render
  const previous = new THREE.WebGLCubeRenderTarget(64)
  renderer.setRenderTarget(previous, 3, 1)
  for (const fail of [false, true]) {
    renderer.info.autoReset = fail
    renderer.shadowMap.autoUpdate = !fail
    const stats = { ...renderer.info.render }
    renderer.render = function (world, eye) {
      render.call(this, world, eye)
      assert.equal(glass.visible, false)
      assert.equal(hidden.visible, false)
      assert.equal(car.visible, true)
      if (fail) throw new Error('çizim hatası')
    }
    if (fail) assert.throws(step, /çizim hatası/)
    else step()
    assert.equal(glass.visible, true)
    assert.equal(hidden.visible, false)
    assert.equal(renderer.getRenderTarget(), previous)
    assert.equal(renderer.face, 3)
    assert.equal(renderer.mip, 1)
    assert.equal(renderer.toneMapping, THREE.AgXToneMapping)
    assert.equal(renderer.autoClear, false)
    assert.deepEqual(renderer.shadowMap, { enabled: true, autoUpdate: !fail, needsUpdate: true })
    assert.equal(renderer.info.autoReset, fail)
    assert.deepEqual(renderer.info.render, stats)
  }
})

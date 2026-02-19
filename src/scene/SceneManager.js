import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';

/** Names that indicate additive (overlay) clips, or name patterns like *_pose */
const ADDITIVE_NAME_PATTERNS = /_pose$|^agree$|^headShake$/i;

/** Default Mixamo hip bone name */
const MIXAMO_HIP = 'mixamorigHips';

/**
 * Per-bone translation retargeting modes (Unreal-style).
 * - Animation: use animation translation as-is
 * - Skeleton: use target bind pose (ignore animation translation)
 * - AnimationScaled: scale animation translation by bone length ratio
 */
const BONE_TRANSLATION_MODE = {
  Animation: 'Animation',
  Skeleton: 'Skeleton',
  AnimationScaled: 'AnimationScaled',
};

/** Bones that use AnimationScaled (pelvis) - proportional height. Others use Skeleton. */
const ANIMATION_SCALED_BONES = new Set([
  'mixamorigHips',
  'Hips',
  'hips',
  'pelvis',
  'Pelvis',
]);

const _rotSource = new THREE.Matrix4();
const _rotTarget = new THREE.Matrix4();

/**
 * Computes per-bone rotation offsets from bind pose by comparing source and target
 * skeletons. Returns a map of targetBoneName -> Matrix4 (rotation only) such that
 * when retarget applies source pose, multiplying by this offset aligns the result
 * with the target's bind orientation.
 */
function computeLocalOffsetsFromBindPose(sourceSkeleton, targetSkeleton, getBoneName) {
  sourceSkeleton.pose();
  targetSkeleton.pose();
  const getRoot = (obj) => {
    let r = obj;
    while (r.parent) r = r.parent;
    return r;
  };
  const sourceRoot = sourceSkeleton.bones[0] ? getRoot(sourceSkeleton.bones[0]) : null;
  const targetRoot = targetSkeleton.bones[0] ? getRoot(targetSkeleton.bones[0]) : null;
  if (sourceRoot) sourceRoot.updateMatrixWorld(true);
  if (targetRoot) targetRoot.updateMatrixWorld(true);

  const offsets = {};
  for (const targetBone of targetSkeleton.bones) {
    const sourceName = getBoneName(targetBone);
    const sourceBone = sourceSkeleton.getBoneByName(sourceName);
    if (!sourceBone) continue;

    _rotSource.copy(sourceBone.matrixWorld).setPosition(0, 0, 0);
    _rotTarget.copy(targetBone.matrixWorld).setPosition(0, 0, 0);
    const offset = _rotSource.clone().invert().multiply(_rotTarget);
    offsets[targetBone.name] = offset;
  }
  return offsets;
}

/** Explicit bone name mapping for Mixamo retargeting (from three.js example). */
const MIXAMO_NAMES = {
  mixamorigHips: 'mixamorigHips',
  mixamorigSpine: 'mixamorigSpine',
  mixamorigSpine2: 'mixamorigSpine2',
  mixamorigHead: 'mixamorigHead',
  mixamorigLeftShoulder: 'mixamorigLeftShoulder',
  mixamorigRightShoulder: 'mixamorigRightShoulder',
  mixamorigLeftArm: 'mixamorigLeftArm',
  mixamorigRightArm: 'mixamorigRightArm',
  mixamorigLeftForeArm: 'mixamorigLeftForeArm',
  mixamorigRightForeArm: 'mixamorigRightForeArm',
  mixamorigLeftHand: 'mixamorigLeftHand',
  mixamorigRightHand: 'mixamorigRightHand',
  mixamorigLeftUpLeg: 'mixamorigLeftUpLeg',
  mixamorigRightUpLeg: 'mixamorigRightUpLeg',
  mixamorigLeftLeg: 'mixamorigLeftLeg',
  mixamorigRightLeg: 'mixamorigRightLeg',
  mixamorigLeftFoot: 'mixamorigLeftFoot',
  mixamorigRightFoot: 'mixamorigRightFoot',
  mixamorigLeftToeBase: 'mixamorigLeftToeBase',
  mixamorigRightToeBase: 'mixamorigRightToeBase',
};

/**
 * Humanoid bone names (ReadyPlayer, VRM, Unity) mapped to Mixamo source names.
 * Enables retargeting Mixamo FBX onto non-Mixamo characters.
 */
const HUMANOID_TO_MIXAMO = {
  Hips: 'mixamorigHips',
  hips: 'mixamorigHips',
  Spine: 'mixamorigSpine',
  spine: 'mixamorigSpine',
  Chest: 'mixamorigSpine2',
  chest: 'mixamorigSpine2',
  UpperChest: 'mixamorigSpine2',
  upperChest: 'mixamorigSpine2',
  Spine1: 'mixamorigSpine2',
  spine1: 'mixamorigSpine2',
  Neck: 'mixamorigHead',
  neck: 'mixamorigHead',
  Head: 'mixamorigHead',
  head: 'mixamorigHead',
  LeftShoulder: 'mixamorigLeftShoulder',
  leftShoulder: 'mixamorigLeftShoulder',
  RightShoulder: 'mixamorigRightShoulder',
  rightShoulder: 'mixamorigRightShoulder',
  LeftUpperArm: 'mixamorigLeftArm',
  leftUpperArm: 'mixamorigLeftArm',
  RightUpperArm: 'mixamorigRightArm',
  rightUpperArm: 'mixamorigRightArm',
  LeftLowerArm: 'mixamorigLeftForeArm',
  leftLowerArm: 'mixamorigLeftForeArm',
  RightLowerArm: 'mixamorigRightForeArm',
  rightLowerArm: 'mixamorigRightForeArm',
  LeftHand: 'mixamorigLeftHand',
  leftHand: 'mixamorigLeftHand',
  RightHand: 'mixamorigRightHand',
  rightHand: 'mixamorigRightHand',
  LeftUpperLeg: 'mixamorigLeftUpLeg',
  leftUpperLeg: 'mixamorigLeftUpLeg',
  RightUpperLeg: 'mixamorigRightUpLeg',
  rightUpperLeg: 'mixamorigRightUpLeg',
  LeftLowerLeg: 'mixamorigLeftLeg',
  leftLowerLeg: 'mixamorigLeftLeg',
  RightLowerLeg: 'mixamorigRightLeg',
  rightLowerLeg: 'mixamorigRightLeg',
  LeftFoot: 'mixamorigLeftFoot',
  leftFoot: 'mixamorigLeftFoot',
  RightFoot: 'mixamorigRightFoot',
  rightFoot: 'mixamorigRightFoot',
  LeftToes: 'mixamorigLeftToeBase',
  leftToes: 'mixamorigLeftToeBase',
  RightToes: 'mixamorigRightToeBase',
  rightToes: 'mixamorigRightToeBase',
  LeftArm: 'mixamorigLeftArm',
  RightArm: 'mixamorigRightArm',
  LeftLeg: 'mixamorigLeftLeg',
  RightLeg: 'mixamorigRightLeg',
};

function isAdditiveClip(name) {
  return ADDITIVE_NAME_PATTERNS.test(name);
}

function findSkinnedMesh(object) {
  let result = null;
  object.traverse((child) => {
    if (child.isSkinnedMesh && child.skeleton && !result) {
      result = child;
    }
  });
  return result;
}

/**
 * Removes FBX joint visualization (NURBS circles/spheres). These are static and
 * don't track the skeleton; removing them leaves only the animated character mesh.
 */
function removeJointVisualization(model, skinnedMesh) {
  const toRemove = [];
  model.traverse((obj) => {
    if (obj === skinnedMesh) return;
    if (obj.isBone) return;
    if (obj.isMesh && !obj.isSkinnedMesh) toRemove.push(obj);
    if (obj.isLine || obj.isLineSegments || obj.isPoints) toRemove.push(obj);
  });
  for (const obj of toRemove) obj.removeFromParent();
  const allNode = model.getObjectByName('all');
  if (allNode) allNode.removeFromParent();
  for (const child of model.children.slice()) {
    const hasSkinnedMeshOrBone = (o) => {
      let found = false;
      o.traverse((c) => {
        if (c === skinnedMesh || c.isBone) found = true;
      });
      return found;
    };
    if (!hasSkinnedMeshOrBone(child)) model.remove(child);
  }
}

/**
 * Returns bone names in hierarchy order with depth for display.
 * @param {THREE.Skeleton} skeleton
 * @returns {{ name: string, depth: number }[]}
 */
function getBoneHierarchy(skeleton) {
  if (!skeleton?.bones?.length) return [];
  const bones = skeleton.bones;
  const result = [];

  function visit(bone, depth) {
    result.push({ name: bone.name || '(unnamed)', depth });
    for (const child of bone.children) {
      if (child.isBone) visit(child, depth + 1);
    }
  }

  for (const bone of bones) {
    if (!bone.parent?.isBone) visit(bone, 0);
  }
  return result;
}

function getBoneDepth(bone) {
  let d = 0;
  let p = bone.parent;
  while (p?.isBone) {
    d++;
    p = p.parent;
  }
  return d;
}

/**
 * Picks the canonical bone when duplicates exist: the one shallowest in the
 * hierarchy (fewest bone ancestors). Tie-break by skeleton.bones index.
 */
function pickCanonicalBone(duplicates, bones) {
  return duplicates.reduce((a, b) => {
    const da = getBoneDepth(a);
    const db = getBoneDepth(b);
    if (da !== db) return da < db ? a : b;
    return bones.indexOf(a) <= bones.indexOf(b) ? a : b;
  });
}

/**
 * Collects all bones in the skeleton hierarchy (roots + descendants).
 * Uses hierarchy traversal so we find bones even if not in skeleton.bones.
 */
function getBonesInSkeletonHierarchy(skeleton) {
  const bones = skeleton.bones;
  const result = [];
  const seen = new Set();

  function visit(bone) {
    if (!bone?.isBone || seen.has(bone)) return;
    seen.add(bone);
    result.push(bone);
    for (const child of bone.children) {
      if (child.isBone) visit(child);
    }
  }

  for (const bone of bones) {
    if (!bone.parent?.isBone) visit(bone);
  }
  return result;
}

/**
 * Removes duplicate bones from a single skeleton. Keeps the shallowest
 * occurrence per name, reparents children, updates skin indices.
 */
function removeDuplicateBonesFromSkeleton(skin) {
  if (!skin?.skeleton) return;
  const skeleton = skin.skeleton;
  const bones = skeleton.bones;
  const hierarchyBones = getBonesInSkeletonHierarchy(skeleton);

  const byName = new Map();
  for (const b of hierarchyBones) {
    if (!b?.name) continue;
    let list = byName.get(b.name);
    if (!list) {
      list = [];
      byName.set(b.name, list);
    }
    list.push(b);
  }

  const toRemove = [];
  for (const [name, list] of byName) {
    if (list.length < 2) continue;
    const canonical = pickCanonicalBone(list, bones);
    for (const bone of list) {
      if (bone !== canonical) toRemove.push({ bone, canonical });
    }
  }

  const _v = new THREE.Vector3();
  const _m = new THREE.Matrix4();

  for (const { bone, canonical } of toRemove) {
    for (const child of bone.children.slice()) {
      if (child.isBone) canonical.add(child);
    }
    if (bone.parent) bone.parent.remove(bone);

    const idx = bones.indexOf(bone);
    if (idx < 0) continue;

    const canonicalIdx = bones.indexOf(canonical);
    const boneInverses = skeleton.boneInverses;
    const invRemoved = boneInverses[idx].clone();
    const invCanonical = boneInverses[canonicalIdx].clone();
    _m.copy(invCanonical).invert().multiply(invRemoved);

    if (skin.geometry) {
      const posAttr = skin.geometry.getAttribute('position');
      const skinIndexAttr = skin.geometry.getAttribute('skinIndex');
      if (posAttr && skinIndexAttr) {
        const posArr = posAttr.array;
        const idxArr = skinIndexAttr.array;
        const itemSize = skinIndexAttr.itemSize || 4;
        const vertCount = posAttr.count;
        for (let v = 0; v < vertCount; v++) {
          let influenced = false;
          for (let j = 0; j < itemSize; j++) {
            if (idxArr[v * itemSize + j] === idx) influenced = true;
          }
          if (influenced) {
            _v.fromArray(posArr, v * 3).applyMatrix4(_m);
            _v.toArray(posArr, v * 3);
          }
        }
        posAttr.needsUpdate = true;
      }
      if (skinIndexAttr) {
        const arr = skinIndexAttr.array;
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i];
          if (v === idx) arr[i] = canonicalIdx;
          else if (v > idx) arr[i] = v - 1;
        }
        skinIndexAttr.needsUpdate = true;
      }
    }

    bones.splice(idx, 1);
    boneInverses.splice(idx, 1);
    skeleton.init();
  }
}

/**
 * Removes duplicate bones from FBX/GLB model. Processes every skinned mesh.
 */
function removeDuplicateBones(fbxModel) {
  fbxModel.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.skeleton) {
      removeDuplicateBonesFromSkeleton(obj);
    }
  });
}


function detectSourceHip(skeleton) {
  const bones = skeleton.bones;
  let fallback = null;
  for (const bone of bones) {
    if (!bone.name.toLowerCase().includes('hip')) continue;
    if (bone.name === MIXAMO_HIP) return bone.name;
    fallback = fallback ?? bone.name;
  }
  return fallback ?? MIXAMO_HIP;
}

function findTargetHipBone(targetBones, sourceHipName, getBoneName) {
  for (const bone of targetBones) {
    if (getBoneName(bone) === sourceHipName) return bone;
  }
  return null;
}

/**
 * Samples the model's bounding box min Y (floor contact) when playing a clip at the given time.
 * Uses actual geometry - works for any model regardless of rig or proportions.
 */
function sampleFloorContactY(modelRoot, clip, time) {
  const tempMixer = new THREE.AnimationMixer(modelRoot);
  const action = tempMixer.clipAction(clip);
  action.play();
  tempMixer.update(time);
  modelRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(modelRoot);
  tempMixer.uncacheClip(clip);
  return box.min.y;
}

/**
 * Returns the minimum floor contact Y over the clip.
 * Dense sampling (~30 samples/sec) to catch the true lowest point.
 */
function sampleMinFloorContactY(modelRoot, clip) {
  if (clip.duration <= 0) return 0;
  const numSamples = Math.max(24, Math.ceil(clip.duration * 30));
  let minY = Infinity;
  for (let i = 0; i <= numSamples; i++) {
    const t = (i / numSamples) * clip.duration;
    const y = sampleFloorContactY(modelRoot, clip, t);
    if (y < minY) minY = y;
  }
  return minY === Infinity ? 0 : minY;
}

/**
 * Computes the world-space Y offset needed so the character's feet stay at reference height.
 * Uses bounding box (floor contact) - model-agnostic, works with any rig or proportions.
 */
function computeFloorOffset(modelRoot, clip) {
  const referenceY = sampleFloorContactY(modelRoot, clip, 0);
  const minY = sampleMinFloorContactY(modelRoot, clip);
  return referenceY - minY;
}

/**
 * Gets bone segment length for scale ratio.
 * Uses distance from bone to spine child (or first child) in bind pose.
 */
function getBoneSegmentLength(skeleton, boneName, spineChildName) {
  const bone = skeleton.getBoneByName(boneName);
  if (!bone) return 1;
  let child = spineChildName ? skeleton.getBoneByName(spineChildName) : null;
  if (!child && bone.children.length > 0) child = bone.children[0];
  if (!child) return 1;
  return child.position.length() || 1;
}

/**
 * Extracts bone name from track path ".bones[Name].position" or "path.bones[Name].position".
 */
function getBoneNameFromTrackPath(trackName) {
  const m = trackName.match(/\.bones\[([^\]]+)\]/);
  return m ? m[1] : null;
}

/**
 * Applies per-bone translation modes (Unreal-style) to a retargeted clip.
 * - AnimationScaled: scale position by target/source bone length ratio (pelvis)
 * - Skeleton: replace with target bind pose
 */
function applyPerBoneTranslationModes(clip, targetSkeleton, sourceSkeleton) {
  if (!targetSkeleton || !sourceSkeleton) return clip;
  const spineNames = ['mixamorigSpine', 'mixamorigSpine1', 'Spine', 'spine'];

  const newTracks = clip.tracks.map((track) => {
    if (!(track instanceof THREE.VectorKeyframeTrack) || !track.name.includes('.bones[')) {
      return track;
    }
    const boneName = getBoneNameFromTrackPath(track.name);
    if (!boneName) return track;

    const mode = ANIMATION_SCALED_BONES.has(boneName)
      ? BONE_TRANSLATION_MODE.AnimationScaled
      : BONE_TRANSLATION_MODE.Skeleton;

    if (mode === BONE_TRANSLATION_MODE.Skeleton) {
      const targetBone = targetSkeleton.getBoneByName(boneName);
      if (!targetBone) return track;
      targetSkeleton.pose();
      targetBone.updateMatrixWorld(true);
      const bindPos = targetBone.position.clone();
      const times = [0, Math.max(clip.duration, 0.02)];
      const values = new Float32Array([
        bindPos.x,
        bindPos.y,
        bindPos.z,
        bindPos.x,
        bindPos.y,
        bindPos.z,
      ]);
      return new THREE.VectorKeyframeTrack(track.name, times, values);
    }

    if (mode === BONE_TRANSLATION_MODE.AnimationScaled) {
      const spineChild = spineNames.find((n) => sourceSkeleton.getBoneByName(n)) || spineNames[0];
      const sourceLen = getBoneSegmentLength(sourceSkeleton, boneName, spineChild);
      const targetLen = getBoneSegmentLength(targetSkeleton, boneName, spineChild);
      const ratio = targetLen / sourceLen;
      if (Math.abs(ratio - 1) < 0.001) return track;
      const newValues = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i++) {
        newValues[i] = track.values[i] * ratio;
      }
      return new THREE.VectorKeyframeTrack(track.name, track.times, newValues);
    }

    return track;
  });

  return new THREE.AnimationClip(clip.name, clip.duration, newTracks);
}

/**
 * Adds a root position track to the clip to raise the character by worldOffsetY.
 * The track animates the mixer root's position to (0, worldOffsetY, 0).
 * Baked into the clip so exports work in any scene.
 */
function addRootPositionTrack(clip, worldOffsetY) {
  if (Math.abs(worldOffsetY) < 1e-6) return clip;
  const times = [0, Math.max(clip.duration, 0.02)];
  const values = new Float32Array([0, worldOffsetY, 0, 0, worldOffsetY, 0]);
  const positionTrack = new THREE.VectorKeyframeTrack('.position', times, values);
  const newTracks = [...clip.tracks, positionTrack];
  return new THREE.AnimationClip(clip.name, clip.duration, newTracks);
}

function sanitizeRetargetedClipName(rawName, index) {
  const generic = /^(mixamo\.com|take\s*0*\d+)$/i;
  if (generic.test(rawName?.trim())) {
    return `Retargeted ${index + 1}`;
  }
  return rawName || `Retargeted ${index + 1}`;
}

/**
 * Returns the path from root to skinnedMesh for PropertyBinding.
 * Retargeted clips use ".bones[BoneName]" which expects the mixer root to have a skeleton.
 * The mixer root is the model (Group), so we must rewrite paths to point at the SkinnedMesh.
 */
function getPathToSkinnedMesh(root, skinnedMesh) {
  const parts = [];
  let current = skinnedMesh;
  while (current && current !== root) {
    parts.unshift(current.name || current.uuid);
    current = current.parent;
  }
  return parts.length > 0 ? parts.join('/') : skinnedMesh.name || skinnedMesh.uuid || 'SkinnedMesh';
}

/**
 * Rewrites retargeted clip tracks so they resolve correctly when the mixer root is the model.
 * Converts ".bones[BoneName].position" to "PathToSkin.bones[BoneName].position".
 */
function rewriteClipTracksForMixerRoot(clip, pathToSkinnedMesh) {
  if (!pathToSkinnedMesh) return clip;
  const prefix = pathToSkinnedMesh + '.';
  const newTracks = clip.tracks.map((track) => {
    if (!track.name.startsWith('.bones[')) return track;
    const newPath = prefix + track.name.slice(1);
    if (track instanceof THREE.VectorKeyframeTrack) {
      return new THREE.VectorKeyframeTrack(newPath, track.times, track.values);
    }
    if (track instanceof THREE.QuaternionKeyframeTrack) {
      return new THREE.QuaternionKeyframeTrack(newPath, track.times, track.values);
    }
    return track;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, newTracks);
}

/**
 * Manages Three.js scene, GLB loading, and animation playback.
 * Uses crossfade between base actions and additive blending for overlay clips.
 */
export class SceneManager {
  constructor(container) {
    this.container = container;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.model = null;
    this.modelContainer = null;
    this.mixer = null;
    this.sourceModel = null;
    this.sourceContainer = null;
    this.sourceMixer = null;
    this.skeletonView = 'target';
    this.selectedBoneName = null;
    this.transformControls = null;
    this.clock = new THREE.Clock();
    this.animationStates = [];
    this.additiveStates = [];
    this.currentIndex = 0;
    this.currentAction = null;
    this.currentStateElapsed = 0;
    this.isPlaying = false;
    this.onStateChange = null;
    this.minDisplayDurationSeconds = 1;
    this.crossFadeDuration = 0.35;
    this.singleStateLoop = false;
    this.onLoopModeChange = null;
    this.pedestalHeight = 0.4;
  }

  init() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xe8c9a0, 30, 80);

    this.addSkybox();

    this.modelContainer = new THREE.Group();
    this.modelContainer.position.set(-1.2, 0.4, 0);
    this.scene.add(this.modelContainer);

    this.sourceContainer = new THREE.Group();
    this.sourceContainer.position.set(1.2, 0.4, 0);
    this.scene.add(this.sourceContainer);

    this.addPedestal();

    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
    this.camera.position.set(0, 1.6, 4);
    this.camera.lookAt(0, 1, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    const resolution = new THREE.Vector2(width, height);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.outlinePass = new OutlinePass(resolution, this.scene, this.camera);
    this.outlinePass.visibleEdgeColor.set(0xff69b4);
    this.outlinePass.hiddenEdgeColor.set(0xff1493);
    this.outlinePass.edgeGlow = 0.2;
    this.outlinePass.edgeThickness = 2;
    this.composer.addPass(this.outlinePass);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 10;
    this.controls.target.set(0, 1, 0);

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setMode('translate');
    this.transformControls.setSize(1.2);
    this.transformControls.addEventListener('dragging-changed', (e) => {
      this.controls.enabled = !e.value;
    });
    this.scene.add(this.transformControls.getHelper());

    this.addLights();

    window.addEventListener('resize', () => this.handleResize());

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  addSkybox() {
    const sky = new Sky();
    sky.scale.setScalar(10000);
    this.scene.add(sky);

    const sunPosition = new THREE.Vector3();
    const phi = THREE.MathUtils.degToRad(88);
    const theta = THREE.MathUtils.degToRad(135);
    sunPosition.setFromSphericalCoords(1, phi, theta);
    sky.material.uniforms.sunPosition.value.copy(sunPosition);
    sky.material.uniforms.turbidity.value = 4;
    sky.material.uniforms.rayleigh.value = 1.5;
    sky.material.uniforms.mieCoefficient.value = 0.008;
  }

  createPedestalMesh() {
    const radius = 0.8;
    const height = 0.4;
    const geometry = new THREE.CylinderGeometry(radius * 1.1, radius * 1.25, height, 24);
    const material = new THREE.MeshStandardMaterial({
      color: 0x9a7b5a,
      roughness: 0.65,
      metalness: 0.08,
    });
    const pedestal = new THREE.Mesh(geometry, material);
    pedestal.position.y = -height / 2;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    return pedestal;
  }

  addPedestal() {
    this.characterPedestal = this.createPedestalMesh();
    this.modelContainer.add(this.characterPedestal);

    this.sourcePedestal = this.createPedestalMesh();
    this.sourceContainer.add(this.sourcePedestal);

    const groundGeometry = new THREE.CircleGeometry(8, 32);
    const groundMaterial = new THREE.MeshStandardMaterial({
      color: 0xc4a574,
      roughness: 0.9,
      metalness: 0,
    });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  addLights() {
    const ambient = new THREE.AmbientLight(0xffeedd, 0.4);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight(0xfff5e6, 1.1);
    key.position.set(2, 4, 5);
    key.castShadow = true;
    key.shadow.mapSize.width = 2048;
    key.shadow.mapSize.height = 2048;
    key.shadow.bias = -0.0001;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 20;
    key.shadow.camera.left = -5;
    key.shadow.camera.right = 5;
    key.shadow.camera.top = 5;
    key.shadow.camera.bottom = -5;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xffcc99, 0.35);
    fill.position.set(-3, 2, -2);
    this.scene.add(fill);
  }

  handleResize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.outlinePass.resolution.set(width, height);
  }

  loadGLB(file) {
    return new Promise((resolve, reject) => {
      this.clearModel();

      const loader = new GLTFLoader();
      const reader = new FileReader();

      reader.onload = (event) => {
        const arrayBuffer = event.target.result;
        loader.parse(arrayBuffer, '', (gltf) => {
          this.setupModel(gltf);
          resolve(this.getLoadResult());
        }, reject);
      };

      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsArrayBuffer(file);
    });
  }

  loadGLBFromUrl(url) {
    return new Promise((resolve, reject) => {
      this.clearModel();

      const loader = new GLTFLoader();
      loader.load(url, (gltf) => {
        this.setupModel(gltf);
        resolve(this.getLoadResult());
      }, undefined, reject);
    });
  }

  loadFBX(file) {
    return new Promise((resolve, reject) => {
      const loader = new FBXLoader();
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const fbx = loader.parse(event.target.result, '');
          resolve(fbx);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsArrayBuffer(file);
    });
  }

  retargetAnimations(fbxModel) {
    if (!this.model) {
      throw new Error('Import a character (GLB) first');
    }
    const targetSkin = findSkinnedMesh(this.model);
    if (!targetSkin) {
      throw new Error('Character has no skinned mesh. Use a rigged GLB character.');
    }
    if (!fbxModel.animations || fbxModel.animations.length === 0) {
      throw new Error('FBX file has no animations');
    }
    fbxModel.scale.setScalar(0.01);
    fbxModel.updateMatrixWorld(true);

    const sourceSkin = findSkinnedMesh(fbxModel);
    if (!sourceSkin) {
      throw new Error('FBX has no skinned mesh. Use a rigged Mixamo FBX.');
    }
    removeDuplicateBones(fbxModel);
    fbxModel.skeleton = sourceSkin.skeleton;
    const sourceHip = detectSourceHip(sourceSkin.skeleton);

    const targetHipBone = findTargetHipBone(
      targetSkin.skeleton.bones,
      sourceHip,
      (bone) => {
        const name = bone.name;
        if (sourceSkin.skeleton.getBoneByName(name)) return name;
        return name.startsWith('mixamorig') ? name : 'mixamorig' + name;
      }
    );

    this.model.updateMatrixWorld(true);

    const retargetScale = 1 / this.model.scale.y;
    const boneNames = { ...MIXAMO_NAMES, ...HUMANOID_TO_MIXAMO };
    const localOffsets = computeLocalOffsetsFromBindPose(
      sourceSkin.skeleton,
      targetSkin.skeleton,
      (targetBone) => boneNames[targetBone.name] ?? targetBone.name
    );
    const retargetOptions = {
      hip: sourceHip,
      scale: retargetScale,
      useFirstFramePosition: false,
      hipInfluence: new THREE.Vector3(1, 1, 1),
      localOffsets,
      names: boneNames,
    };

    const pathToSkin = getPathToSkinnedMesh(this.model, targetSkin);
    const retargetedClips = [];
    const minDuration = 0.02;
    for (let i = 0; i < fbxModel.animations.length; i++) {
      targetSkin.skeleton.pose();
      this.model.updateMatrixWorld(true);

      const clip = fbxModel.animations[i];
      if (clip.duration <= 0 || !clip.tracks?.length) continue;

      const safeDuration = Math.max(clip.duration, minDuration);
      const trackCount = Math.max(...clip.tracks.map((t) => t.times.length), 1);
      const defaultFps = trackCount / clip.duration;
      const minFpsForTwoFrames = 2 / safeDuration;
      const safeFps = Math.max(defaultFps || 30, minFpsForTwoFrames);

      let retargeted = SkeletonUtils.retargetClip(
        targetSkin,
        fbxModel,
        clip,
        { ...retargetOptions, fps: safeFps }
      );
      retargeted = rewriteClipTracksForMixerRoot(retargeted, pathToSkin);
      retargeted = applyPerBoneTranslationModes(
        retargeted,
        targetSkin.skeleton,
        sourceSkin.skeleton
      );

      const worldOffsetY = computeFloorOffset(this.model, retargeted);

      retargeted = addRootPositionTrack(retargeted, worldOffsetY);
      retargeted.name = sanitizeRetargetedClipName(clip.name, i);
      if (retargeted.tracks.length > 0) {
        retargetedClips.push(retargeted);
      }
    }

    targetSkin.skeleton.pose();
    this.model.updateMatrixWorld(true);
    this.setSourceModel(fbxModel);
    return retargetedClips;
  }

  /**
   * Appends animation clips to the current character. Keeps existing animations.
   * Retargeted clips have floor offset baked into the root position track.
   */
  addClips(clips) {
    if (!this.model) {
      throw new Error('Import a character (GLB) first');
    }
    if (!this.mixer) {
      this.mixer = new THREE.AnimationMixer(this.model);
    }
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.animationStates.push({ name: clip.name, clip, action });
    }
    return this.getLoadResult();
  }

  /**
   * Retargets animations from a GLB model to the current character.
   */
  retargetAnimationsFromGLB(gltf) {
    if (!this.model) {
      throw new Error('Import a character (GLB) first');
    }
    const targetSkin = findSkinnedMesh(this.model);
    if (!targetSkin) {
      throw new Error('Character has no skinned mesh.');
    }
    const sourceModel = gltf.scene;
    const sourceSkin = findSkinnedMesh(sourceModel);
    if (!sourceSkin) {
      throw new Error('Animation GLB has no skinned mesh.');
    }
    if (!gltf.animations || gltf.animations.length === 0) {
      throw new Error('GLB file has no animations');
    }

    removeDuplicateBones(sourceModel);
    sourceModel.skeleton = sourceSkin.skeleton;
    sourceModel.updateMatrixWorld(true);

    const sourceHip = detectSourceHip(sourceSkin.skeleton);
    const targetHipBone = findTargetHipBone(
      targetSkin.skeleton.bones,
      sourceHip,
      (bone) => {
        const name = bone.name;
        if (sourceSkin.skeleton.getBoneByName(name)) return name;
        return name.startsWith('mixamorig') ? name : 'mixamorig' + name;
      }
    );

    const boneNames = { ...MIXAMO_NAMES, ...HUMANOID_TO_MIXAMO };
    const localOffsets = computeLocalOffsetsFromBindPose(
      sourceSkin.skeleton,
      targetSkin.skeleton,
      (targetBone) => boneNames[targetBone.name] ?? targetBone.name
    );

    const targetScale = this.model.scale.y;
    const retargetScale = Math.abs(targetScale) > 1e-6 ? 1 / targetScale : 1;

    const pathToSkin = getPathToSkinnedMesh(this.model, targetSkin);
    this.model.updateMatrixWorld(true);

    const retargetOptions = {
      hip: sourceHip,
      scale: retargetScale,
      useFirstFramePosition: false,
      hipInfluence: new THREE.Vector3(1, 1, 1),
      localOffsets,
      names: boneNames,
    };

    const retargetedClips = [];
    const minDuration = 0.02;

    for (let i = 0; i < gltf.animations.length; i++) {
      const clip = gltf.animations[i];
      if (isAdditiveClip(clip.name)) continue;
      if (clip.duration <= 0 || !clip.tracks?.length) continue;

      targetSkin.skeleton.pose();
      this.model.updateMatrixWorld(true);

      const safeDuration = Math.max(clip.duration, minDuration);
      const trackCount = Math.max(...clip.tracks.map((t) => t.times.length), 1);
      const defaultFps = trackCount / clip.duration;
      const safeFps = Math.max(defaultFps || 30, 2 / safeDuration);

      let retargeted = SkeletonUtils.retargetClip(
        targetSkin,
        sourceModel,
        clip,
        { ...retargetOptions, fps: safeFps }
      );

      retargeted = rewriteClipTracksForMixerRoot(retargeted, pathToSkin);
      retargeted = applyPerBoneTranslationModes(
        retargeted,
        targetSkin.skeleton,
        sourceSkin.skeleton
      );

      const worldOffsetY = computeFloorOffset(this.model, retargeted);

      retargeted = addRootPositionTrack(retargeted, worldOffsetY);
      retargeted.name = clip.name || `Retargeted ${i + 1}`;
      if (retargeted.tracks.length > 0) {
        retargetedClips.push(retargeted);
      }
    }

    targetSkin.skeleton.pose();
    this.model.updateMatrixWorld(true);
    return retargetedClips;
  }

  /**
   * Parses a GLB/GLTF file and adds its animations to the current character.
   * Retargets when the GLB is a different character (e.g. Michelle → Soldier).
   */
  addAnimationsFromGLB(file) {
    return new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      const reader = new FileReader();
      reader.onload = (event) => {
        loader.parse(event.target.result, '', (gltf) => {
          if (!gltf.animations || gltf.animations.length === 0) {
            reject(new Error('GLB file has no animations'));
            return;
          }
          const baseClips = gltf.animations.filter((c) => !isAdditiveClip(c.name));
          if (baseClips.length === 0) {
            resolve(this.getLoadResult());
            return;
          }
          this.clearSourceModel();
          const retargetedClips = this.retargetAnimationsFromGLB(gltf);
          if (retargetedClips.length > 0) {
            resolve(this.addClips(retargetedClips));
          } else {
            resolve(this.getLoadResult());
          }
        }, reject);
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsArrayBuffer(file);
    });
  }

  /**
   * Exports the character model and its animations to a GLB file.
   * @returns {Promise<ArrayBuffer>} The GLB binary data.
   * @throws {Error} If no character is loaded.
   */
  exportToGLB() {
    if (!this.model) {
      throw new Error('Import a character first before exporting');
    }
    const clips = this.animationStates.map((s) => s.clip);
    const clone = SkeletonUtils.clone(this.model);
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.setScalar(1);
    clone.updateMatrixWorld(true);
    const tempScene = new THREE.Scene();
    tempScene.add(clone);
    const exporter = new GLTFExporter();
    const options = {
      binary: true,
      animations: clips,
      onlyVisible: false,
    };
    return exporter.parseAsync(tempScene, options);
  }

  getLoadResult() {
    return {
      animations: this.animationStates.map((s) => s.name),
      additiveAnimations: this.additiveStates.map((s) => s.name),
      model: this.model,
    };
  }

  clearModel() {
    this.clearSelectedBone();
    if (this.model && this.modelContainer) {
      this.modelContainer.remove(this.model);
      this.model = null;
    }
    this.clearSourceModel();
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.animationStates = [];
    this.additiveStates = [];
    this.currentIndex = 0;
    this.currentAction = null;
    this.currentStateElapsed = 0;
    this.isPlaying = false;
    this.singleStateLoop = false;
  }

  setSourceModel(fbxModel) {
    this.clearSourceModel();
    if (!fbxModel) return;
    const sourceSkin = findSkinnedMesh(fbxModel);
    if (!sourceSkin) return;

    fbxModel.scale.setScalar(0.01);
    fbxModel.position.set(0, 0, 0);
    fbxModel.updateMatrixWorld(true);

    removeJointVisualization(fbxModel, sourceSkin);

    fbxModel.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    const box = new THREE.Box3().setFromObject(fbxModel);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    fbxModel.position.sub(center);
    fbxModel.position.y -= box.min.y;
    if (maxDim > 0) {
      const scale = 1.8 / maxDim;
      fbxModel.scale.multiplyScalar(scale);
    }
    fbxModel.position.y = 0;
    fbxModel.updateMatrixWorld(true);

    this.sourceModel = fbxModel;
    this.sourceContainer.add(fbxModel);
    if (fbxModel.animations?.length > 0) {
      this.sourceMixer = new THREE.AnimationMixer(fbxModel);
      const action = this.sourceMixer.clipAction(fbxModel.animations[0]);
      action.play();
    }

    this.applySkeletonView();
  }

  clearSourceModel() {
    if (this.sourceModel && this.sourceContainer) {
      this.sourceContainer.remove(this.sourceModel);
      this.sourceModel = null;
    }
    if (this.sourceMixer) {
      this.sourceMixer.stopAllAction();
      this.sourceMixer = null;
    }
    this.skeletonView = 'target';
    this.applySkeletonView();
  }

  setSkeletonView(mode) {
    this.skeletonView = mode;
    this.applySkeletonView();
    if (this.selectedBoneName) {
      this.setSelectedBone(this.selectedBoneName);
    }
  }

  applySkeletonView() {
    const hasSource = !!this.sourceModel;
    this.modelContainer.visible = true;
    this.sourceContainer.visible = hasSource;
    this.modelContainer.position.x = hasSource ? -1.2 : 0;
    this.sourceContainer.position.x = 1.2;
    this.updateOutlineSelection();
  }

  updateOutlineSelection() {
    if (!this.outlinePass) return;
    const selected = [];
    const root =
      this.skeletonView === 'source' && this.sourceModel
        ? this.sourceContainer
        : this.modelContainer;
    root.traverse((obj) => {
      if (obj === this.characterPedestal || obj === this.sourcePedestal) return;
      if (obj.isMesh || obj.isSkinnedMesh) selected.push(obj);
    });
    this.outlinePass.selectedObjects = selected;
  }

  hasSourceSkeleton() {
    return !!this.sourceModel;
  }

  /**
   * Returns bone names in hierarchy for the given view.
   * @param {'target'|'source'} mode
   * @returns {{ name: string, depth: number }[]}
   */
  getBoneHierarchyForView(mode) {
    if (mode === 'source' && this.sourceModel) {
      const skin = findSkinnedMesh(this.sourceModel);
      return skin?.skeleton ? getBoneHierarchy(skin.skeleton) : [];
    }
    if (this.model) {
      const skin = findSkinnedMesh(this.model);
      return skin?.skeleton ? getBoneHierarchy(skin.skeleton) : [];
    }
    return [];
  }

  /**
   * Returns the bone object for the given name in the current view.
   * @param {string} boneName
   * @returns {THREE.Bone|null}
   */
  getBoneForView(boneName) {
    const mode = this.skeletonView || 'target';
    if (mode === 'source' && this.sourceModel) {
      const skin = findSkinnedMesh(this.sourceModel);
      return skin?.skeleton?.getBoneByName(boneName) ?? null;
    }
    if (this.model) {
      const skin = findSkinnedMesh(this.model);
      return skin?.skeleton?.getBoneByName(boneName) ?? null;
    }
    return null;
  }

  /**
   * Selects a bone and shows the transform gizmo on it.
   * @param {string|null} boneName
   */
  setSelectedBone(boneName) {
    this.selectedBoneName = boneName;
    if (!this.transformControls) return;
    if (!boneName) {
      this.transformControls.detach();
      this.transformControls.visible = false;
      return;
    }
    const bone = this.getBoneForView(boneName);
    if (bone) {
      const root = this.skeletonView === 'source' ? this.sourceModel : this.model;
      if (root) root.updateMatrixWorld(true);
      this.transformControls.setSize(1.2);
      this.transformControls.attach(bone);
      this.transformControls.visible = true;
    } else {
      this.transformControls.detach();
      this.transformControls.visible = false;
    }
  }

  clearSelectedBone() {
    this.setSelectedBone(null);
  }

  setupModel(gltf) {
    this.model = gltf.scene;
    this.model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
      if (child.isLine || child.isLineSegments || child.isPoints) child.visible = false;
    });
    const allNode = this.model.getObjectByName('all');
    if (allNode) allNode.visible = false;

    const box = new THREE.Box3().setFromObject(this.model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    this.model.position.sub(center);
    this.model.position.y -= box.min.y;
    if (maxDim > 0) {
      const scale = 1.8 / maxDim;
      this.model.scale.setScalar(scale);
    }
    const pedestalHeight = 0.4;
    this.pedestalHeight = pedestalHeight;
    this.model.position.y = 0;

    this.modelContainer.add(this.model);
    this.applySkeletonView();

    if (gltf.animations && gltf.animations.length > 0) {
      if (!this.mixer) {
        this.mixer = new THREE.AnimationMixer(this.model);
      }
      const baseClips = [];
      const additiveClips = [];

      for (const clip of gltf.animations) {
        if (isAdditiveClip(clip.name)) {
          additiveClips.push(clip);
        } else {
          baseClips.push(clip);
        }
      }

      if (baseClips.length === 0) {
        baseClips.push(...additiveClips);
        additiveClips.length = 0;
      }

      for (const clip of baseClips) {
        const action = this.mixer.clipAction(clip);
        action.enabled = true;
        this.animationStates.push({ name: clip.name, clip, action });
      }

      for (const clip of additiveClips) {
        let processedClip = clip;
        THREE.AnimationUtils.makeClipAdditive(processedClip);
        if (clip.name.endsWith('_pose')) {
          processedClip = THREE.AnimationUtils.subclip(processedClip, clip.name, 2, 3, 30);
        }
        const action = this.mixer.clipAction(processedClip);
        action.enabled = true;
        action.setEffectiveWeight(0);
        action.setEffectiveTimeScale(1);
        action.play();
        this.additiveStates.push({ name: clip.name, action });
      }
    }
  }

  setAnimationOrder(orderedNames) {
    const nameToState = new Map(this.animationStates.map((s) => [s.name, s]));
    const ordered = orderedNames
      .map((name) => nameToState.get(name))
      .filter(Boolean);
    if (ordered.length === 0) return;
    const currentName = this.animationStates[this.currentIndex]?.name;
    this.animationStates = ordered;
    const newIndex = ordered.findIndex((s) => s.name === currentName);
    this.currentIndex = newIndex >= 0 ? newIndex : 0;
  }

  setAdditiveWeight(name, weight) {
    const state = this.additiveStates.find((s) => s.name === name);
    if (state) {
      state.action.setEffectiveWeight(weight);
    }
  }

  getAnimationOrder() {
    return this.animationStates.map((s) => s.name);
  }

  play() {
    this.singleStateLoop = false;
    this.onLoopModeChange?.(false);
    this.isPlaying = true;
    this.currentIndex = 0;
    this.playCurrent();
  }

  loopState(index) {
    if (index < 0 || index >= this.animationStates.length) return;
    this.singleStateLoop = true;
    this.onLoopModeChange?.(true);
    this.isPlaying = true;
    const alreadyOnState = this.currentIndex === index && this.currentAction;
    this.currentIndex = index;
    if (alreadyOnState) {
      this.currentAction?.setLoop(THREE.LoopRepeat, Infinity);
    } else {
      this.playCurrent();
    }
  }

  resumeSequence() {
    this.play();
  }

  pause() {
    this.isPlaying = false;
  }

  executeCrossFade(startAction, endAction, duration) {
    if (endAction) {
      endAction.reset();
      endAction.setEffectiveTimeScale(1);
      endAction.play();
      if (startAction) {
        startAction.crossFadeTo(endAction, duration, false);
      } else {
        endAction.setEffectiveWeight(1);
      }
    } else {
      startAction?.fadeOut(duration);
    }
  }

  playCurrent() {
    if (!this.mixer || this.animationStates.length === 0) return;

    const state = this.animationStates[this.currentIndex];
    if (!state) return;

    const hasRootPositionTrack = state.clip?.tracks?.some(
      (t) => t.name === '.position' || t.name.endsWith('.position')
    );
    if (this.model && !hasRootPositionTrack) {
      this.model.position.set(0, 0, 0);
    }

    this.currentStateElapsed = 0;
    const nextAction = state.action;
    const clipDuration = state.clip.duration;
    const useMinDuration = clipDuration < this.minDisplayDurationSeconds;
    const forceLoop = this.singleStateLoop;

    if (forceLoop || useMinDuration) {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
    } else {
      nextAction.clampWhenFinished = true;
      nextAction.setLoop(THREE.LoopOnce, 1);
    }

    this.executeCrossFade(this.currentAction, nextAction, this.crossFadeDuration);
    this.currentAction = nextAction;

    this.onStateChange?.({
      index: this.currentIndex,
      name: state.name,
      total: this.animationStates.length,
    });
  }

  update(delta) {
    if (this.mixer && this.isPlaying) {
      this.mixer.update(delta);

      if (this.currentAction && !this.singleStateLoop) {
        const state = this.animationStates[this.currentIndex];
        const clipDuration = state?.clip?.duration ?? 0;
        const useMinDuration = clipDuration < this.minDisplayDurationSeconds;

        this.currentStateElapsed += delta;

        const shouldAdvance = useMinDuration
          ? this.currentStateElapsed >= this.minDisplayDurationSeconds
          : !this.currentAction.isRunning();

        if (shouldAdvance) {
          this.currentIndex = (this.currentIndex + 1) % this.animationStates.length;
          this.playCurrent();
        }
      }
    }
    if (this.sourceMixer && this.isPlaying) {
      this.sourceMixer.update(delta);
    }

    this.controls?.update();
    this.composer.render();
  }

  animate() {
    const delta = this.clock.getDelta();
    this.update(delta);
    requestAnimationFrame(() => this.animate());
  }
}

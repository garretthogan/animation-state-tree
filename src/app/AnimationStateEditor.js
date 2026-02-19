import { SceneManager } from '../scene/SceneManager.js';
import { NodeTreeView } from '../components/NodeTreeView.js';

/**
 * Main editor: GLB import, Three.js viewer, and animation state tree.
 */
export class AnimationStateEditor {
  constructor(rootEl) {
    this.root = rootEl;
    this.sceneManager = null;
    this.nodeTree = null;
    this.setupDOM();
  }

  setupDOM() {
    this.root.innerHTML = `
      <header class="editor-header">
        <h1 class="editor-title">Animation State Tree</h1>
        <div class="editor-actions">
          <label class="file-input-label">
            <input type="file" id="character-input" accept=".glb,.gltf" aria-label="Import character (GLB/GLTF)" />
            <span class="btn btn-primary">Import Character</span>
          </label>
          <label class="file-input-label">
            <input type="file" id="animation-input" accept=".fbx,.glb,.gltf" aria-label="Import animation (FBX or GLB)" />
            <span class="btn btn-secondary">Import Animation</span>
          </label>
          <button type="button" id="btn-play" class="btn btn-secondary" disabled aria-label="Play animation sequence">
            Play
          </button>
          <button type="button" id="btn-pause" class="btn btn-secondary" disabled aria-label="Pause animation sequence">
            Pause
          </button>
          <button type="button" id="btn-export" class="btn btn-secondary" disabled aria-label="Export character and animations to GLB">
            Export GLB
          </button>
        </div>
      </header>

      <div class="editor-body">
        <aside class="sidebar">
          <h2 class="sidebar-title">Animation order</h2>
          <p class="sidebar-hint">Import Character (GLB), then Import Animation (FBX or GLB) to add animations. FBX are retargeted from Mixamo. GLB animations are merged directly. Drag to reorder. Click a node to loop.</p>
          <div id="node-tree-container" class="node-tree-container"></div>
          <div id="additive-panel" class="additive-panel" hidden>
            <h3 class="additive-title">Additive layers</h3>
            <p class="additive-hint">Blend overlays on top of the base animation.</p>
            <div id="additive-sliders" class="additive-sliders"></div>
          </div>
        </aside>

        <main class="viewer">
          <div id="three-container" class="three-container"></div>
          <div id="viewer-empty" class="viewer-empty">
            <p>Import a character (GLB) to start</p>
          </div>
        </main>

        <div class="skeleton-panel-wrap" id="skeleton-panel-wrap">
          <div class="skeleton-panel-resize" id="skeleton-panel-resize" aria-label="Resize bones panel"></div>
          <aside class="skeleton-panel" id="skeleton-panel">
          <h2 class="skeleton-panel-title">Bones</h2>
          <p class="skeleton-panel-hint">Switch between character and animation source bone lists.</p>
          <div class="skeleton-tabs" role="tablist" aria-label="Bone list source">
            <button type="button" class="skeleton-tab active" role="tab" aria-selected="true" data-skeleton="target" aria-label="Character bones">
              Character
            </button>
            <button type="button" class="skeleton-tab" role="tab" aria-selected="false" data-skeleton="source" aria-label="Animation source bones" disabled>
              Animation source
            </button>
          </div>
          <ul class="bone-list" id="bone-list" role="list"></ul>
        </aside>
        </div>
      </div>

      <div id="error-banner" class="error-banner" role="alert" hidden>
        <span id="error-message"></span>
        <button type="button" id="error-dismiss" aria-label="Dismiss error">Dismiss</button>
      </div>
    `;

    const threeContainer = this.root.querySelector('#three-container');
    const nodeTreeContainer = this.root.querySelector('#node-tree-container');
    const characterInput = this.root.querySelector('#character-input');
    const animationInput = this.root.querySelector('#animation-input');
    const btnPlay = this.root.querySelector('#btn-play');
    const btnPause = this.root.querySelector('#btn-pause');
    const btnExport = this.root.querySelector('#btn-export');
    const viewerEmpty = this.root.querySelector('#viewer-empty');
    const errorBanner = this.root.querySelector('#error-banner');
    const errorMessage = this.root.querySelector('#error-message');
    const errorDismiss = this.root.querySelector('#error-dismiss');

    this.sceneManager = new SceneManager(threeContainer);
    this.sceneManager.init();

    this.nodeTree = new NodeTreeView(nodeTreeContainer, {
      onReorder: (order) => this.sceneManager.setAnimationOrder(order),
      onActiveChange: () => {},
      onNodeClick: (index) => this.sceneManager.loopState(index),
    });

    this.sceneManager.onStateChange = (state) => {
      this.nodeTree.setActiveIndex(state.index);
    };

    this.sceneManager.onLoopModeChange = (singleStateLoop) => {
      this.updatePlayButtonLabel(singleStateLoop);
    };

    characterInput.addEventListener('change', (e) => this.handleCharacterSelect(e));
    animationInput.addEventListener('change', (e) => this.handleAnimationSelect(e));
    btnPlay.addEventListener('click', () => this.handlePlay());
    btnPause.addEventListener('click', () => this.handlePause());
    btnExport.addEventListener('click', () => this.handleExport());
    errorDismiss.addEventListener('click', () => this.hideError());

    this.btnPlay = btnPlay;
    this.btnPause = btnPause;
    this.btnExport = btnExport;
    this.viewerEmpty = viewerEmpty;
    this.additivePanel = this.root.querySelector('#additive-panel');
    this.additiveSliders = this.root.querySelector('#additive-sliders');
    this.skeletonPanel = this.root.querySelector('#skeleton-panel');
    this.skeletonPanelWrap = this.root.querySelector('#skeleton-panel-wrap');
    this.skeletonPanelResize = this.root.querySelector('#skeleton-panel-resize');
    this.skeletonTabs = this.root.querySelectorAll('.skeleton-tab');
    this.boneListEl = this.root.querySelector('#bone-list');
    this.setupSkeletonTabs();
    this.setupSkeletonPanelResize();
    this.loadDefaultGLB();
    this.errorBanner = errorBanner;
    this.errorMessage = errorMessage;
  }

  async loadDefaultGLB() {
    try {
      const result = await this.sceneManager.loadGLBFromUrl('/Xbot.glb');
      this.applyLoadResult(result);
    } catch {
      // Fallback: leave empty state if default GLB is missing or invalid
    }
  }

  applyLoadResult(result) {
    const { animations, additiveAnimations } = result;
    this.nodeTree.setNodes(animations);
    const hasCharacter = !!this.sceneManager.model;
    this.btnExport.disabled = !hasCharacter;
    if (animations.length > 0) {
      this.nodeTree.setActiveIndex(0);
      this.btnPlay.disabled = false;
      this.btnPause.disabled = false;
      this.viewerEmpty.hidden = true;
      this.sceneManager.play();
    } else {
      this.viewerEmpty.hidden = true;
      this.btnPlay.disabled = true;
      this.btnPause.disabled = true;
    }
    this.renderAdditivePanel(additiveAnimations || []);
    this.updateSkeletonTabs();
    this.renderBoneList();
  }

  setupSkeletonTabs() {
    this.skeletonTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const mode = tab.dataset.skeleton;
        if (!mode || tab.disabled) return;
        this.skeletonTabs.forEach((t) => {
          t.classList.toggle('active', t === tab);
          t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        });
        this.sceneManager.setSkeletonView(mode);
        this.renderBoneList();
      });
    });
  }

  setupSkeletonPanelResize() {
    const HANDLE_WIDTH = 6;
    const MIN_WIDTH = 160;
    const MAX_WIDTH = 480;
    const DEFAULT_WIDTH = 280;

    const wrap = this.skeletonPanelWrap;
    const handle = this.skeletonPanelResize;
    if (!wrap || !handle) return;

    let startX = 0;
    let startWidth = 0;

    const onMouseDown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      startX = e.clientX;
      startWidth = wrap.offsetWidth;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
      handle.setAttribute('aria-pressed', 'true');
    };

    const setWrapWidth = (w) => {
      wrap.style.flex = `0 0 ${w}px`;
      wrap.style.minWidth = `${w}px`;
      wrap.style.width = `${w}px`;
    };

    const onMouseMove = (e) => {
      const deltaX = startX - e.clientX;
      const newWidth = Math.min(MAX_WIDTH + HANDLE_WIDTH, Math.max(MIN_WIDTH + HANDLE_WIDTH, startWidth + deltaX));
      setWrapWidth(newWidth);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      handle.setAttribute('aria-pressed', 'false');
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    handle.addEventListener('mousedown', onMouseDown);
    setWrapWidth(DEFAULT_WIDTH + HANDLE_WIDTH);
  }

  renderBoneList() {
    if (!this.boneListEl) return;
    const mode = this.sceneManager.skeletonView || 'target';
    const hierarchy = this.sceneManager.getBoneHierarchyForView(mode);
    const selectedName = this.sceneManager.selectedBoneName;
    this.boneListEl.innerHTML = '';
    for (const { name, depth } of hierarchy) {
      const li = document.createElement('li');
      li.className = 'bone-list-item';
      li.classList.toggle('selected', name === selectedName);
      li.style.paddingLeft = `${depth * 12 + 4}px`;
      li.textContent = name;
      li.dataset.boneName = name;
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      li.setAttribute('aria-pressed', name === selectedName ? 'true' : 'false');
      li.addEventListener('click', () => this.handleBoneSelect(name));
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.handleBoneSelect(name);
        }
      });
      this.boneListEl.appendChild(li);
    }
  }

  handleBoneSelect(boneName) {
    const current = this.sceneManager.selectedBoneName;
    const next = current === boneName ? null : boneName;
    this.sceneManager.setSelectedBone(next);
    this.renderBoneList();
  }

  updateSkeletonTabs() {
    const hasSource = this.sceneManager.hasSourceSkeleton();
    const currentView = this.sceneManager.skeletonView || 'target';
    this.skeletonTabs.forEach((tab) => {
      const mode = tab.dataset.skeleton;
      if (mode === 'source') tab.disabled = !hasSource;
      tab.classList.toggle('active', mode === currentView);
      tab.setAttribute('aria-selected', mode === currentView ? 'true' : 'false');
    });
    this.renderBoneList();
  }

  renderAdditivePanel(additiveNames) {
    this.additiveSliders.innerHTML = '';
    if (additiveNames.length === 0) {
      this.additivePanel.hidden = true;
      return;
    }
    this.additivePanel.hidden = false;
    for (const name of additiveNames) {
      const row = document.createElement('div');
      row.className = 'additive-row';
      const label = document.createElement('label');
      label.textContent = name;
      label.htmlFor = `additive-${name}`;
      const input = document.createElement('input');
      input.type = 'range';
      input.id = `additive-${name}`;
      input.min = '0';
      input.max = '1';
      input.step = '0.01';
      input.value = '0';
      input.setAttribute('aria-label', `Weight for ${name}`);
      input.addEventListener('input', () => {
        this.sceneManager.setAdditiveWeight(name, parseFloat(input.value));
      });
      row.appendChild(label);
      row.appendChild(input);
      this.additiveSliders.appendChild(row);
    }
  }

  async handleCharacterSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    this.hideError();

    try {
      const result = await this.sceneManager.loadGLB(file);
      this.applyLoadResult(result);
    } catch (err) {
      this.showError('Could not load character. Ensure it is a valid GLB or GLTF.');
    }

    e.target.value = '';
  }

  async handleAnimationSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    this.hideError();

    try {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      let result;

      if (ext === 'fbx') {
        const fbxModel = await this.sceneManager.loadFBX(file);
        const clips = this.sceneManager.retargetAnimations(fbxModel);
        result = this.sceneManager.addClips(clips);
        this.updateSkeletonTabs();
      } else if (ext === 'glb' || ext === 'gltf') {
        result = await this.sceneManager.addAnimationsFromGLB(file);
        this.updateSkeletonTabs();
      } else {
        this.showError('Use .fbx, .glb, or .gltf for animations.');
        e.target.value = '';
        return;
      }

      this.nodeTree.setNodes(result.animations);
      this.nodeTree.setActiveIndex(0);
      this.btnPlay.disabled = false;
      this.btnPause.disabled = false;
      this.viewerEmpty.hidden = true;
      this.sceneManager.play();
    } catch (err) {
      this.showError(
        err.message || 'Could not add animations. Import a character first; for FBX use Mixamo with skin.'
      );
    }

    e.target.value = '';
  }

  handlePlay() {
    if (this.sceneManager.singleStateLoop) {
      this.sceneManager.resumeSequence();
    } else {
      this.sceneManager.play();
    }
  }

  updatePlayButtonLabel(singleStateLoop) {
    this.btnPlay.textContent = singleStateLoop ? 'Resume sequence' : 'Play';
    this.btnPlay.setAttribute('aria-label', singleStateLoop ? 'Resume sequential playback' : 'Play animation sequence');
  }

  handlePause() {
    this.sceneManager.pause();
  }

  async handleExport() {
    this.hideError();
    try {
      const glb = await this.sceneManager.exportToGLB();
      const blob = new Blob([glb], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'character-with-animations.glb';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      this.showError(err.message || 'Could not export. Ensure a character is loaded.');
    }
  }

  showError(message) {
    this.errorMessage.textContent = message;
    this.errorBanner.hidden = false;
  }

  hideError() {
    this.errorBanner.hidden = true;
  }
}

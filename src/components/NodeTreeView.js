/**
 * Renders a node tree showing animation execution order.
 * Supports drag-and-drop reordering with visual feedback.
 */
export class NodeTreeView {
  constructor(container, options = {}) {
    this.container = container;
    this.nodes = [];
    this.activeIndex = -1;
    this.onReorder = options.onReorder || (() => {});
    this.onActiveChange = options.onActiveChange || (() => {});
    this.onNodeClick = options.onNodeClick || (() => {});
    this.draggedNode = null;
    this.dragOverNode = null;
    this.render();
  }

  setNodes(names) {
    this.nodes = names.map((name) => ({ name, id: `${name}-${Date.now()}` }));
    this.render();
  }

  setActiveIndex(index) {
    if (this.activeIndex === index) return;
    this.activeIndex = index;
    this.render();
    this.onActiveChange(index);
  }

  getOrder() {
    return this.nodes.map((n) => n.name);
  }

  render() {
    this.container.innerHTML = '';
    this.container.className = 'node-tree';

    if (this.nodes.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'node-tree-empty';
      empty.textContent = 'Load a GLB file to see animation states';
      this.container.appendChild(empty);
      return;
    }

    const list = document.createElement('ol');
    list.className = 'node-tree-list';
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', 'Animation state order');

    this.nodes.forEach((node, index) => {
      const item = this.createNodeItem(node, index);
      list.appendChild(item);
    });

    this.container.appendChild(list);
  }

  createNodeItem(node, index) {
    const li = document.createElement('li');
    li.className = 'node-tree-item';
    li.dataset.index = String(index);
    li.setAttribute('draggable', 'true');
    li.setAttribute('tabindex', '0');
    li.setAttribute('aria-label', `Animation ${index + 1}: ${node.name}. Drag to reorder.`);

    if (index === this.activeIndex) {
      li.classList.add('active');
    }

    const content = document.createElement('div');
    content.className = 'node-item-content';

    const grip = document.createElement('span');
    grip.className = 'node-grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.innerHTML = '⋮⋮';

    const label = document.createElement('span');
    label.className = 'node-label';
    label.textContent = node.name;

    content.appendChild(grip);
    content.appendChild(label);
    li.appendChild(content);

    if (index < this.nodes.length - 1) {
      const connector = this.createConnector();
      li.appendChild(connector);
    }

    li.addEventListener('dragstart', (e) => this.handleDragStart(e, index));
    li.addEventListener('dragend', (e) => this.handleDragEnd(e));
    li.addEventListener('dragover', (e) => this.handleDragOver(e, index));
    li.addEventListener('drop', (e) => this.handleDrop(e, index));
    li.addEventListener('click', () => {
      this.setActiveIndex(index);
      this.onNodeClick(index);
    });
    li.addEventListener('keydown', (e) => this.handleKeydown(e, index));

    return li;
  }

  createConnector() {
    const div = document.createElement('div');
    div.className = 'node-connector';
    div.setAttribute('aria-hidden', 'true');
    div.innerHTML = '↓';
    return div;
  }

  handleDragStart(e, index) {
    this.draggedNode = index;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
    e.currentTarget.classList.add('dragging');
  }

  handleDragEnd(e) {
    e.currentTarget.classList.remove('dragging');
    this.container.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
    this.draggedNode = null;
    this.dragOverNode = null;
  }

  handleDragOver(e, index) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (this.draggedNode === null || this.draggedNode === index) return;

    this.container.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
    const item = this.container.querySelector(`[data-index="${index}"]`);
    if (item) item.classList.add('drop-target');
    this.dragOverNode = index;
  }

  handleDrop(e, toIndex) {
    e.preventDefault();
    const fromIndex = this.draggedNode;
    if (fromIndex === null || fromIndex === toIndex) return;

    const reordered = [...this.nodes];
    const [removed] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, removed);

    this.nodes = reordered;
    this.onReorder(this.getOrder());

    if (this.activeIndex === fromIndex) {
      this.activeIndex = toIndex;
    } else if (fromIndex < this.activeIndex && toIndex >= this.activeIndex) {
      this.activeIndex = Math.max(0, this.activeIndex - 1);
    } else if (fromIndex > this.activeIndex && toIndex <= this.activeIndex) {
      this.activeIndex = Math.min(this.nodes.length - 1, this.activeIndex + 1);
    }

    this.render();
    this.container.querySelector(`[data-index="${this.activeIndex}"]`)?.classList.add('active');
  }

  handleKeydown(e, index) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.setActiveIndex(index);
    }
    if (e.key === 'ArrowDown' && index < this.nodes.length - 1) {
      e.preventDefault();
      this.moveNode(index, index + 1);
    }
    if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      this.moveNode(index, index - 1);
    }
  }

  moveNode(fromIndex, toIndex) {
    const reordered = [...this.nodes];
    const [removed] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, removed);
    this.nodes = reordered;
    this.onReorder(this.getOrder());
    this.activeIndex = this.activeIndex === fromIndex ? toIndex : this.activeIndex;
    this.render();
  }
}

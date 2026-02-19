import './design-system.css';
import './style.css';
import { AnimationStateEditor } from './app/AnimationStateEditor.js';

const app = document.querySelector('#app');
const editor = new AnimationStateEditor(app);

import './style.css';
import { Game } from './game/Game';

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('space-canvas') as HTMLCanvasElement;
  new Game(canvas);
});

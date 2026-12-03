// input.js — keyboard and mouse, both first-class. Arrows or WASD drive;
// the mouse steers toward the pointer while the button is held for throttle.
// One job: turn whatever the player is doing into a drive object.

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false, seen: false };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'handbrake',
  };

  function onKeyDown(e) {
    const action = KEYMAP[e.code];
    if (action) {
      keys.add(action);
      e.preventDefault();
    }
    if (e.code === 'KeyR') keys.add('restart');
    if (e.code === 'Enter') keys.add('confirm');
  }
  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (action) keys.delete(action);
  }
  function onMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    mouse.seen = true;
  }
  function onMouseDown(e) {
    mouse.down = true;
    onMouseMove(e);
  }
  function onMouseUp() {
    mouse.down = false;
  }
  function onBlur() {
    keys.clear();
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  /** True once, then cleared — for restart / confirm taps. */
  function consume(action) {
    if (keys.has(action)) {
      keys.delete(action);
      return true;
    }
    return false;
  }

  /**
   * The drive for this frame. Keyboard wins when it is being used; otherwise
   * the mouse drives: hold the button for throttle, and the car steers toward
   * where the pointer sits relative to the middle of the screen.
   */
  function readDrive(viewWidth) {
    const kbSteer = (keys.has('left') ? -1 : 0) + (keys.has('right') ? 1 : 0);
    const kbThrottle = keys.has('up') ? 1 : 0;
    const kbBrake = keys.has('down') ? 1 : 0;
    if (kbSteer !== 0 || kbThrottle !== 0 || kbBrake !== 0) {
      return {
        steer: kbSteer,
        throttle: kbThrottle,
        brake: kbBrake,
        handbrake: keys.has('handbrake'),
        source: 'keys',
      };
    }
    if (mouse.seen) {
      const centre = viewWidth / 2;
      const steer = Math.max(-1, Math.min(1, (mouse.x - centre) / (viewWidth * 0.28)));
      return {
        steer,
        throttle: mouse.down ? 1 : 0,
        brake: 0,
        handbrake: false,
        source: 'mouse',
      };
    }
    return { steer: 0, throttle: 0, brake: 0, handbrake: false, source: 'none' };
  }

  return { readDrive, consume, keys, mouse };
}

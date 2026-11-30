var VIH_LAYOUT = (function () {
  'use strict';

  function movable(element, handle, key) {
    let position;
    let pointer;
    let dragged = false;
    try { position = JSON.parse(localStorage.getItem(key)); } catch { /* Start at the CSS default. */ }

    function save() {
      try { localStorage.setItem(key, JSON.stringify(position)); } catch { /* The current position still works. */ }
    }

    function place(left, top) {
      const viewport = document.documentElement;
      const maxX = Math.max(0, viewport.clientWidth - element.offsetWidth);
      const maxY = Math.max(0, viewport.clientHeight - element.offsetHeight);
      position = { left: Math.max(0, Math.min(maxX, left)), top: Math.max(0, Math.min(maxY, top)) };
      Object.assign(element.style, { left: `${position.left}px`, top: `${position.top}px`, right: 'auto', bottom: 'auto' });
    }

    function restore() {
      if (!element.hidden && Number.isFinite(position?.left) && Number.isFinite(position.top)) place(position.left, position.top);
    }

    handle.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || (handle !== element && event.target.closest('button, a, input'))) return;
      const rect = element.getBoundingClientRect();
      dragged = false;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', (event) => {
      if (pointer?.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      dragged = true;
      place(pointer.left + dx, pointer.top + dy);
    });
    const end = (event) => {
      if (pointer?.id !== event.pointerId) return;
      pointer = null;
      if (dragged) save();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('click', (event) => {
      if (!dragged || event.detail === 0) return;
      dragged = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    handle.addEventListener('keydown', (event) => {
      const direction = { ArrowUp: [0, -16], ArrowDown: [0, 16], ArrowLeft: [-16, 0], ArrowRight: [16, 0] }[event.key];
      if (!direction || event.target !== handle) return;
      event.preventDefault();
      const { left, top } = element.getBoundingClientRect();
      place(left + direction[0], top + direction[1]);
      save();
    });
    window.addEventListener('resize', restore);
    return { restore, place, save };
  }

  function resizable(element, handles, key, position) {
    let size;
    let pointer;
    try { size = JSON.parse(localStorage.getItem(key)); } catch { /* Start at the CSS default. */ }

    function save() {
      try {
        if (size) localStorage.setItem(key, JSON.stringify(size));
        else localStorage.removeItem(key);
      } catch { /* The current size still works. */ }
      position.save();
    }

    function restore() {
      if (Number.isFinite(size?.width) && size.width > 0 && Number.isFinite(size?.height) && size.height > 0) {
        element.style.setProperty('--vih-panel-width', `${size.width}px`);
        element.style.setProperty('--vih-panel-height', `${size.height}px`);
      } else {
        element.style.removeProperty('--vih-panel-width');
        element.style.removeProperty('--vih-panel-height');
      }
    }

    function resize(rect, side, dx, dy) {
      const viewport = document.documentElement;
      size = {
        width: Math.round(Math.min(viewport.clientWidth - 8, Math.max(320, rect.width + side * dx))),
        height: Math.round(Math.min(viewport.clientHeight - 8, Math.max(240, rect.height + dy))),
      };
      restore();
      position.place(side < 0 ? rect.right - element.offsetWidth : rect.left, rect.top);
    }

    for (const handle of handles) {
      const side = handle.dataset.vihResize === 'left' ? -1 : 1;
      handle.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, rect: element.getBoundingClientRect() };
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', (event) => {
        if (pointer?.id !== event.pointerId) return;
        const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
        if (!dx && !dy && !pointer.changed) return;
        pointer.changed = true;
        resize(pointer.rect, side, dx, dy);
      });
      const end = (event) => {
        if (pointer?.id !== event.pointerId) return;
        if (pointer.changed) save();
        pointer = null;
      };
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
      handle.addEventListener('lostpointercapture', end);
      handle.addEventListener('keydown', (event) => {
        const step = { ArrowUp: [0, -16], ArrowDown: [0, 16], ArrowLeft: [-16, 0], ArrowRight: [16, 0] }[event.key];
        if (!step && event.key !== 'Home') return;
        event.preventDefault();
        if (step) resize(element.getBoundingClientRect(), side, ...step);
        else { size = null; restore(); position.restore(); }
        save();
      });
    }
    restore();
  }

  return { movable, resizable };
})();

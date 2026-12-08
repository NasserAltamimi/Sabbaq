                                               

export function observePlanCards(
  root             ,
  visited             ,
  emit                                          ,
) {
  const visible = new Map                                                                                                      ();
  let focused                         ;
  let timers           = [];
  let scrolled = false;
  let frame = 0;
  let pointerX                    ;

  function focusedCard() {
    const viewport = root.getBoundingClientRect();
    const center = (viewport.top + viewport.bottom) / 2;
    let best                         ;
    let nearest = viewport.height * 0.31;
    for (const card of visible.keys()) {
      const box = card.getBoundingClientRect();
      const coverage = Math.min(box.bottom, viewport.bottom) - Math.max(box.top, viewport.top);
      const across = pointerX === undefined ? 0 : Math.max(box.left - pointerX, pointerX - box.right, 0);
      const distance = Math.abs((box.top + box.bottom) / 2 - center) + across * 0.35;
      if (coverage >= box.height * 0.65 && distance < nearest) {
        nearest = distance;
        best = card;
      }
    }
    return best;
  }

  function updateFocus() {
    frame = 0;
    const candidate = scrolled && !document.hidden ? focusedCard() : undefined;
    if (candidate === focused) return;
    timers.forEach(clearTimeout);
    timers = [];
    focused = candidate;
    if (!candidate) return;
    const entry = visible.get(candidate) ;
    const started = performance.now();
    const context = { plan_id: entry.id, list_position: entry.position, exposure_id: entry.exposure };
    for (const delay of [1500, 4000]) {
      timers.push(window.setTimeout(() => {
        if (document.hidden || focusedCard() !== candidate) return;
        if (!entry.qualified) {
          if (visited.has(entry.id)) emit("plan_card_revisited", context);
          visited.add(entry.id);
          entry.qualified = true;
        }
        emit("plan_card_dwell", { ...context, seconds: Math.round((performance.now() - started) / 100) / 10 });
      }, delay));
    }
  }

  const schedule = () => { if (!frame) frame = requestAnimationFrame(updateFocus); };
  const onScroll = () => { scrolled = true; schedule(); };
  const onPointer = (event            ) => { pointerX = event.clientX; schedule(); };
  const onLeave = () => { pointerX = undefined; schedule(); };
  function endExposure(card             ) {
    const entry = visible.get(card);
    if (!entry) return;
    visible.delete(card);
    emit("plan_card_view_ended", {
      plan_id: entry.id,
      list_position: entry.position,
      exposure_id: entry.exposure,
      seconds: Math.round((performance.now() - entry.started) / 100) / 10,
    });
  }

  const observer = new IntersectionObserver(entries => {
    for (const observation of entries) {
      const card = observation.target               ;
      if (observation.intersectionRatio < 0.65) {
        endExposure(card);
      } else if (!visible.has(card)) {
        const entry = {
          id: card.dataset.value , position: Number(card.dataset.pos),
          started: performance.now(), exposure: crypto.randomUUID(), qualified: false,
        };
        visible.set(card, entry);
        emit("plan_impression", { plan_id: entry.id, list_position: entry.position, exposure_id: entry.exposure });
      }
    }
    schedule();
  }, { root, threshold: 0.65 });

  root.querySelectorAll             (".plan").forEach(card => observer.observe(card));
  root.addEventListener("scroll", onScroll, { passive: true });
  root.addEventListener("wheel", onPointer, { passive: true });
  root.addEventListener("pointermove", onPointer, { passive: true });
  root.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", schedule);
  return () => {
    root.removeEventListener("scroll", onScroll);
    root.removeEventListener("wheel", onPointer);
    root.removeEventListener("pointermove", onPointer);
    root.removeEventListener("pointerleave", onLeave);
    document.removeEventListener("visibilitychange", schedule);
    observer.disconnect();
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    for (const card of visible.keys()) endExposure(card);
  };
}

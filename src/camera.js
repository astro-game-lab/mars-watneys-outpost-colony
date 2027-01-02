export function camera(map, select) {
  // Keep the origin in screen pixels. A resized dock changes the crop,
  // never the camera. Re-evaluate bounds only on a pan or window resize.
  const phone = () => innerWidth <= 700;
  let scale = 1;
  const guides = map.parentElement.querySelector("#guides");
  const cardWidth = () => Math.min(336, Math.max(280, innerWidth - 24));
  const cardCenter = () => bounds.x + 14 + cardWidth()/2;
  const extra=()=>Math.max(0,(guides?.children.length??2)-2)*(cardWidth()+14);
  const centers=()=>{
    if(document.body.hasAttribute("data-discovery")&&bounds.guides&&guides?.children.length){
      const width=cardWidth(),pitch=width+42,left=bounds.guides.left-42-width/2,right=bounds.guides.right+42+width/2;
      const labels=[...guides.children].map(c=>c.getAttribute("aria-label"));
      return labels.map(k=>k==="Building costs"?left-(labels.includes("Development")?pitch:0):k==="Development"?left:k==="Mission progress"?right:right+(labels.includes("Mission progress")?pitch:0));
    }
    if(bounds.guides && guides?.children.length>=3) {
      const gap=42, width=cardWidth(), half=width/2;
      const development=bounds.guides.left-gap-half;
      return [development-width-gap-(guides.children.length>=4?width+gap:0),bounds.guides.right+gap+half,development,development-width-gap];
    }
    return [-cardCenter()-extra(),cardCenter(),-cardCenter(),-cardCenter()-cardWidth()-14];
  };
  let origin,
    viewport,
    bounds = { x: 605, y: 560 };
  function pan(dx = 0, dy = 0) {
    const { width: w, height: h, left, top } = map.getBoundingClientRect();
    if (!w || !h) return;
    if (!phone()) scale = 1;
    const size = [innerWidth, innerHeight, scale].join("/");
    const cx = left + w / 2,
      cy = top + h / 2;
    if (!origin) origin = { x: cx, y: cy };
    if (viewport !== size || dx || dy) {
      const clamp = (v, center, limit) =>
        center + Math.max(-limit, Math.min(limit, v - center));
      if (dx || viewport !== size)
        origin.x = clamp(
          origin.x - dx,
          cx,
          Math.max(scale === 1 ? 0 : w * 0.1, (Math.max(...centers().map(Math.abs)) + cardWidth()/2 + 16) * scale - w / 2),
        );
      if (dy || viewport !== size)
        origin.y = clamp(
          origin.y - dy,
          cy,
          Math.max(scale === 1 ? 0 : h * 0.1, Math.max(bounds.y,
            !phone() && bounds.guides ? (guides?.children[2]?.offsetHeight??0)/2+24 : 0) * scale - h / 2),
        );
    }
    viewport = size;
    const box = [left - origin.x, top - origin.y, w, h]
      .map((v) => v / scale)
      .join(" ");
    if (map.getAttribute("viewBox") !== box) map.setAttribute("viewBox", box);
    // The SVG viewBox and both HTML references share one world transform.
    if (guides) {
      guides.style.transform = `translate(${origin.x-left}px,${origin.y-top}px) scale(${scale})`;
      guides.style.setProperty("--card-x",cardCenter()+"px");
      const [cost,mission,development,hauler]=centers();
      guides.style.setProperty("--cost-x",cost+"px");
      guides.style.setProperty("--mission-x",mission+"px");
      guides.style.setProperty("--development-x",development+"px");
      guides.style.setProperty("--hauler-x",hauler+"px");
      const progressIndex=[...guides.children].findIndex(c=>c.getAttribute("aria-label")==="Mission progress");
      if(progressIndex>=0)guides.style.setProperty("--discovery-progress-x",centers()[progressIndex]+"px");
      guides.style.setProperty("--card-w",cardWidth()+"px");
      guides.style.setProperty("--card-h",Math.max(108,Math.min(550,(h-16)/scale))+"px");
      guides.style.setProperty("--dev-card-h",Math.max(108,Math.min(740,(h-16)/scale))+"px");
    }
    const style = map.parentElement.style,
      offset = -top + "px";
    if (style.getPropertyValue("--crop-top") !== offset)
      style.setProperty("--crop-top", offset);
  }
  // The view crops after dock changes. Observing that same flex region
  // queued another layout pass for every live render, even on the next frame.
  const resize = () => pan();
  window.addEventListener("resize", resize);
  window.visualViewport?.addEventListener("resize", resize);
  pan();
  // Only contacts starting on the map participate. A second contact
  // cancels the tap even if neither finger moves.
  const touches = new Map();
  let drag, pinch;
  function distance() {
    const [a, b] = touches.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
  // Touch focus may arrive after pointerup in WebKit. Only keyboard
  // navigation should scroll a focused marker into view.
  let tappedChit;
  document.addEventListener("keydown", () => { tappedChit = null; }, true);
  map.onpointerdown = (e) => {
    tappedChit = e.target.closest("[data-chit]");
    if (e.pointerType === "touch") {
      touches.set(e.pointerId, e);
      map.setPointerCapture(e.pointerId);
      if (touches.size > 1) {
        drag = null;
        pinch = phone() && touches.size === 2 ? distance() : null;
        return;
      }
    }
    if (!e.isPrimary || e.button !== 0) return;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      rate: e.target.closest(".rate"),
      el: e.target.closest("[data-chit],[data-id]"),
    };
    if (e.pointerType !== "touch") map.setPointerCapture(e.pointerId);
  };
  map.onpointermove = (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
    if (pinch && touches.size === 2 && phone()) {
      const delta = distance() - pinch;
      if (Math.abs(delta) < 18) return;
      pinch = null;
      const next = delta < 0 ? 0.4 : 1;
      if (next === scale) return;
      const [a, b] = touches.values();
      const x = (a.clientX + b.clientX) / 2,
        y = (a.clientY + b.clientY) / 2;
      origin.x = x + ((origin.x - x) * next) / scale;
      origin.y = y + ((origin.y - y) * next) / scale;
      scale = next;
      pan();
      return;
    }
    if (drag?.id !== e.pointerId) return;
    const dx = drag.x - e.clientX,
      dy = drag.y - e.clientY;
    if (!drag.moved && Math.hypot(dx, dy) < 7) return;
    drag.moved = true;
    pan(dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  map.onpointerup = (e) => {
    if (touches.delete(e.pointerId)) pinch = null;
    if (drag?.id !== e.pointerId) return;
    map.onpointermove(e);
    if (!drag.moved && !drag.rate) select(drag.el);
    drag = null;
  };
  map.onpointercancel = map.onlostpointercapture = (e) => {
    if (touches.delete(e.pointerId)) pinch = null;
    if (drag?.id === e.pointerId) drag = null;
  };
  map.addEventListener("focusin", (e) => {
    if (drag || touches.size || e.target === map || e.target === tappedChit) return;
    const a = e.target.getBoundingClientRect(),
      b = map.getBoundingClientRect();
    if (
      a.left < b.left ||
      a.right > b.right ||
      a.top < b.top ||
      a.bottom > b.bottom - 60
    )
      pan(
        a.left + a.width / 2 - b.left - b.width / 2,
        a.top + a.height / 2 - b.top - b.height / 2,
      );
  });
  map.onkeydown = (e) => {
    const delta = {
      ArrowUp: [0, -80],
      ArrowDown: [0, 80],
      ArrowLeft: [-80, 0],
      ArrowRight: [80, 0],
    }[e.key];
    if (delta) pan(...delta);
    else if (["Enter", " "].includes(e.key))
      select(e.target.closest("[data-chit],[data-id]"));
    else return;
    e.preventDefault();
  };

  // A phone-sized reference leaves very little terrain exposed. Let users
  // drag back from its heading or swipe sideways across its scrollable body.
  let cardDrag;
  guides?.addEventListener("pointerdown",e=>{
    if(!e.isPrimary || e.button!==0 || e.target.closest("button")) return;
    const copy=e.target.closest(".guide-copy");
    cardDrag={id:e.pointerId, x:e.clientX, y:e.clientY, horizontal:!!copy && (phone() || copy.scrollHeight>copy.clientHeight)};
    guides.setPointerCapture(e.pointerId);
  });
  guides?.addEventListener("pointermove",e=>{
    if(e.pointerId!==cardDrag?.id) return;
    const dx=cardDrag.x-e.clientX, dy=cardDrag.horizontal?0:cardDrag.y-e.clientY;
    if(!cardDrag.moved && Math.hypot(dx,dy)<7)return;
    cardDrag.moved=true;
    pan(dx,dy);
    cardDrag.x=e.clientX;
    cardDrag.y=e.clientY;
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"])
    guides?.addEventListener(event,e=>{if(e.pointerId===cardDrag?.id)cardDrag=null});
  function visit(index) {
    const b=map.getBoundingClientRect();
    const card=guides?.children[index];
    const centerY=index===2 && !phone()
      ? Math.max(b.top+b.height/2,b.top+12+(card?.offsetHeight??0)*scale/2)
      : b.top+b.height/2;
    pan(origin.x-b.left-b.width/2+centers()[index]*scale,
        origin.y-centerY);
  }
  guides?.addEventListener("focusin", e => {
    if (!e.target.matches(":focus-visible")) return;
    const card=e.target.closest(".guide"), a=card.getBoundingClientRect(), b=map.getBoundingClientRect();
    if(a.left<b.left || a.right>b.right || a.top<b.top || a.bottom>b.bottom)
      visit([...guides.children].indexOf(card));
  });
  function crop(reset = true, nextBounds) {
    if (nextBounds) bounds = nextBounds;
    if (!reset) return pan();
    scale = 1;
    touches.clear();
    cardDrag = drag = pinch = null;
    origin = viewport = null;
    pan();
  }
  crop.visit=visit;
  return crop;
}

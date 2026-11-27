const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const motionEase = "cubic-bezier(.21,.65,.21,1)";

function setUpHeroMotion() {
  const hero = document.querySelector(".hero");
  const art = hero.querySelector(".hero-art");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const intro = [];
  let mouseX = 0, mouseY = 0, x = 0, y = 0, scroll = 0, frame = 0;

  function draw() {
    frame = 0;
    const progress = reducedMotion.matches ? 0 : Math.max(0, Math.min(1, scroll / hero.offsetHeight));
    const drift = hero.offsetWidth <= 650 ? 24 : 75;
    x += (mouseX - x) * .16;
    y += (mouseY - y) * .16;
    hero.style.setProperty("--hero-x", (reducedMotion.matches ? 0 : x) + "px");
    hero.style.setProperty("--hero-y", (reducedMotion.matches ? 0 : y + progress * drift) + "px");
    hero.style.setProperty("--hero-zoom", reducedMotion.matches ? 1 : 1.035 + progress * .11);
    hero.style.setProperty("--hero-copy-y", (-progress * 34) + "px");
    if (Math.abs(x - mouseX) + Math.abs(y - mouseY) > .18) frame = requestAnimationFrame(draw);
  }

  function queueDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function clearPointer() {
    mouseX = mouseY = 0;
    queueDraw();
  }

  addEventListener("scroll", () => {
    scroll = scrollY;
    queueDraw();
  }, {passive: true});
  addEventListener("resize", queueDraw, {passive: true});
  hero.addEventListener("pointermove", (event) => {
    if (!finePointer.matches || reducedMotion.matches || event.pointerType !== "mouse") return;
    const bounds = hero.getBoundingClientRect();
    mouseX = (event.clientX / bounds.width - .5) * 24;
    mouseY = ((event.clientY - bounds.top) / bounds.height - .5) * 22;
    queueDraw();
  }, {passive: true});
  hero.addEventListener("pointerleave", clearPointer);
  reducedMotion.addEventListener("change", () => {
    for (const animation of intro) animation.cancel();
    clearPointer();
  });
  scroll = scrollY;
  draw();
  if (reducedMotion.matches) return;

  intro.push(art.animate([{opacity: .42}, {opacity: 1}], {duration: 1000, easing: motionEase}));
  const elements = hero.querySelectorAll(".hero-main .eyebrow, .hero-line, .hero-summary, .hero-main .actions");
  elements.forEach((element, index) => {
    intro.push(element.animate(
      [{transform: "translateY(24px)", opacity: .2}, {transform: "translateY(0)", opacity: 1}],
      {duration: 680, delay: 55 * index, easing: motionEase, fill: "backwards"}
    ));
  });
}

function setUpScrollReveals() {
  const active = new Set();
  const observer = new IntersectionObserver((entries) => {
    const entering = entries.filter((entry) => entry.isIntersecting);
    entering.forEach(({target}, index) => {
      observer.unobserve(target);
      if (reducedMotion.matches || target.matches(":focus-within")) return;
      const animation = target.animate(
        [{opacity: .24, transform: "translateY(28px)"}, {opacity: 1, transform: "translateY(0)"}],
        {duration: 640, delay: Math.min(index, 3) * 76, easing: motionEase, fill: "backwards"}
      );
      active.add(animation);
      animation.onfinish = animation.oncancel = () => active.delete(animation);
    });
  }, {threshold: .13});
  for (const section of document.querySelectorAll("[data-reveal]")) observer.observe(section);
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) {
      for (const animation of active) animation.cancel();
    }
  });
}

function setUpProjectReel() {
  const dialog = document.querySelector("#project-reel");
  const opener = document.querySelector("#open-reel");
  if (typeof dialog.showModal !== "function") return;
  const scenes = [...dialog.querySelectorAll("[data-reel-scene]")];
  const chapters = [...dialog.querySelectorAll(".reel-chapter")];
  const playButton = dialog.querySelector("#reel-play");
  const status = dialog.querySelector("#reel-status");
  const canvas = dialog.querySelector("#reel-chart");
  const duration = 6500;
  let current = 0, elapsed = 0, playing = false, frame = 0, startedAt = 0, report;
  let sceneAnimation;

  function drawChart() {
    if (report && dialog.open && current === 1) {
      drawForecast(canvas, report.last_holdout_days, "forecast_kwh");
    }
  }

  function paintProgress() {
    const fill = reducedMotion.matches ? 1 : Math.max(.07, elapsed / duration);
    chapters[current].style.setProperty("--chapter-fill", fill);
  }

  function paintChapters() {
    chapters.forEach((button, index) => {
      button.style.setProperty("--chapter-fill", index < current ? 1 : 0);
      if (index === current) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
    paintProgress();
  }

  function show(index, announce = false) {
    current = (index + scenes.length) % scenes.length;
    elapsed = 0;
    startedAt = performance.now();
    scenes.forEach((scene, position) => { scene.hidden = position !== current; });
    paintChapters();
    const scene = scenes[current];
    if (announce) status.textContent = scene.querySelector("h3").textContent;
    sceneAnimation?.cancel();
    if (!reducedMotion.matches) {
      sceneAnimation = scene.animate(
        [{opacity: .48, transform: "translateY(10px) scale(.99)"}, {opacity: 1, transform: "none"}],
        {duration: 470, easing: motionEase}
      );
    }
    drawChart();
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(frame);
    playButton.textContent = "Play";
  }

  function tick(time) {
    if (!playing) return;
    elapsed = Math.max(0, Math.min(duration, time - startedAt));
    if (elapsed === duration && current < scenes.length - 1) show(current + 1);
    else paintProgress();
    if (elapsed === duration) pause();
    if (playing) frame = requestAnimationFrame(tick);
  }

  function play() {
    if (playing) return;
    if (elapsed >= duration) show(0, true);
    playing = true;
    startedAt = performance.now() - elapsed;
    playButton.textContent = "Pause";
    frame = requestAnimationFrame(tick);
  }

  async function prepareVisuals() {
    if (report) return;
    try {
      report = await asset("energy-report.json");
      drawChart();
    } catch {
      canvas.hidden = true;
    }
  }

  opener.hidden = false;
  opener.addEventListener("click", () => {
    dialog.showModal();
    document.documentElement.classList.add("reel-opened");
    status.textContent = "";
    show(0);
    prepareVisuals();
    if (!reducedMotion.matches) play();
  });
  dialog.querySelector("#close-reel").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    pause();
    sceneAnimation?.cancel();
    document.documentElement.classList.remove("reel-opened");
    opener.focus();
  });
  dialog.querySelector("#reel-previous").addEventListener("click", () => show(current - 1, true));
  dialog.querySelector("#reel-next").addEventListener("click", () => show(current + 1, true));
  playButton.addEventListener("click", () => playing ? pause() : play());
  chapters.forEach((chapter, index) => chapter.addEventListener("click", () => show(index, true)));
  dialog.addEventListener("keydown", (event) => {
    if (!event.repeat && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      show(current + (event.key === "ArrowRight" ? 1 : -1), true);
    }
  });
  new ResizeObserver(drawChart).observe(canvas);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && dialog.open) pause();
  });
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) {
      pause();
      sceneAnimation?.cancel();
      paintChapters();
    }
  });
}

setUpHeroMotion();
setUpScrollReveals();
setUpProjectReel();

/**
 * Enhance the static screenshots, guided tour, and two film links in index.html.
 * Native links remain usable without JavaScript. The viewer requests a film only on activation.
 */
const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const followsLink = event => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

function gallery() {
  const themes = all(".choices a");
  const [dark, light] = all(".modes button");
  const screenshot = one(".screen img");
  const caption = one("#appearance");
  let theme = themes[0];
  let preferLight = false;

  function show() {
    const isLight = preferLight && !!theme.dataset.light;
    const file = isLight ? theme.dataset.light : theme.getAttribute("href");
    const appearance = isLight ? "Light" : "Dark";
    const name = theme.textContent;
    const title = name + " · " + appearance;
    themes.forEach(link => {
      if (link === theme) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    dark.setAttribute("aria-pressed", String(!isLight));
    light.setAttribute("aria-pressed", String(isLight));
    light.disabled = !theme.dataset.light;
    light.title = light.disabled ? "The stock screenshot is available in dark mode only" : "";
    screenshot.src = file;
    caption.textContent = title;
    for (const link of all(".board [data-image]")) {
      link.href = file;
      link.dataset.image = title;
    }
  }

  themes.forEach(link => link.addEventListener("click", event => {
    if (!followsLink(event)) return;
    event.preventDefault();
    theme = link;
    show();
  }));
  dark.addEventListener("click", () => { preferLight = false; show(); });
  light.addEventListener("click", () => { preferLight = true; show(); });
  one(".modes").hidden = false;
}

// Narrow layouts show each screenshot directly under its description.
function walkthrough() {
  const wide = matchMedia("(min-width: 56rem)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const toggle = one("#tour-toggle");
  const steps = one(".steps");
  const headings = all(".steps h3");
  const shots = all(".steps .step-shot");
  const stepDuration = 5000;
  const visibleFraction = 0.3;
  let current = 0;
  let inView = false;
  let hovering = false;
  let paused = false;
  let timer;

  function select(index) {
    current = index;
    headings.forEach((heading, i) => {
      heading.firstElementChild.setAttribute("aria-pressed", String(i === current));
      shots[i].inert = i !== current;
    });
  }

  // A temporary interruption gives the current step a full five seconds on return.
  function schedule() {
    clearTimeout(timer);
    toggle.hidden = !wide.matches || reduced.matches;
    if (toggle.hidden || paused || hovering || !inView || document.hidden || one("dialog[open]")) return;
    timer = setTimeout(() => {
      select((current + 1) % headings.length);
      schedule();
    }, stepDuration);
  }

  function setPaused(value) {
    paused = value;
    toggle.textContent = paused ? "Resume tour" : "Pause tour";
    schedule();
  }

  function layout() {
    steps.classList.toggle("interactive", wide.matches);
    headings.forEach((heading, i) => {
      const label = heading.textContent;
      if (!wide.matches) {
        heading.textContent = label;
        shots[i].inert = false;
        return;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => select(i));
      heading.replaceChildren(button);
    });
    if (wide.matches) select(current);
    schedule();
  }

  // Only Resume restarts the tour once someone chooses or focuses a step.
  function pauseForInteraction() {
    if (wide.matches && !paused) setPaused(true);
  }
  steps.addEventListener("focusin", pauseForInteraction);
  steps.addEventListener("click", pauseForInteraction);
  toggle.addEventListener("click", () => setPaused(!paused));
  steps.addEventListener("pointerenter", event => {
    if (event.pointerType === "touch") return;
    hovering = true;
    schedule();
  });
  steps.addEventListener("pointerleave", event => {
    if (event.pointerType === "touch") return;
    hovering = false;
    schedule();
  });

  const observer = new IntersectionObserver(entries => {
    inView = entries.at(-1).intersectionRatio >= visibleFraction;
    schedule();
  }, { threshold: visibleFraction });
  observer.observe(steps);
  document.addEventListener("visibilitychange", schedule);
  one("dialog").addEventListener("toggle", schedule);
  reduced.addEventListener("change", schedule);
  wide.addEventListener("change", layout);
  layout();
}

function mediaViewer() {
  const dialog = one("dialog");
  if (!dialog.showModal) return;
  const viewer = one("#viewer");
  const zoom = one("#zoom");

  function toggleZoom(event) {
    const image = viewer.querySelector("img");
    if (!image) return;
    const fromImage = event?.target === image;
    const x = fromImage ? event.offsetX / image.width : .5;
    const y = fromImage ? event.offsetY / image.height : .5;
    const zoomed = viewer.classList.toggle("zoomed");
    zoom.textContent = zoomed ? "Zoom out" : "Zoom in";
    viewer.tabIndex = zoomed ? 0 : -1;
    viewer.scrollLeft = event ? image.width * x - viewer.clientWidth / 2 : 0;
    viewer.scrollTop = event ? image.height * y - viewer.clientHeight / 2 : 0;
  }

  function fallback(link) {
    const notice = document.createElement("p");
    const original = document.createElement("a");
    original.href = link.href;
    original.textContent = "Open the file directly";
    notice.append("This preview couldn’t load. ", original);
    viewer.replaceChildren(notice);
    zoom.hidden = true;
  }

  function open(link) {
    const film = link.dataset.film;
    const isBoard = !!link.closest(".board");
    const media = document.createElement(film ? "video" : "img");
    one("#media-title").textContent = film || link.dataset.image;
    zoom.hidden = !!film;
    if (film) {
      media.controls = true;
      media.playsInline = true;
      const poster = one(`.films a[href="${link.getAttribute("href")}"] img`);
      if (poster) media.poster = poster.src;
      media.setAttribute("aria-label", film);
      const captions = document.createElement("track");
      captions.kind = "captions";
      captions.label = "English";
      captions.srclang = "en";
      captions.src = link.href.replace(/\.mp4$/, ".vtt");
      media.append(captions);
    } else {
      const original = link.querySelector("img") || one(".screen img");
      media.alt = original.alt;
      media.classList.toggle("large-board", isBoard);
      media.width = original.naturalWidth || original.width;
      media.height = original.naturalHeight || original.height;
      media.addEventListener("click", toggleZoom);
    }
    media.addEventListener("error", () => {
      if (viewer.contains(media)) fallback(link);
    }, { once: true });
    viewer.replaceChildren(media);
    media.src = link.href;
    dialog.showModal();
    if (isBoard && matchMedia("(max-width: 44rem)").matches) toggleZoom();
    if (film) media.play().catch(() => { /* Native controls remain available if playback needs another gesture. */ });
  }

  for (const link of all("[data-film], [data-image]")) {
    link.addEventListener("click", event => {
      if (!followsLink(event)) return;
      event.preventDefault();
      open(link);
    });
  }
  zoom.addEventListener("click", toggleZoom);
  one("#close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    const video = viewer.querySelector("video");
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    viewer.replaceChildren();
    viewer.classList.remove("zoomed");
    viewer.removeAttribute("tabindex");
    zoom.textContent = "Zoom in";
  });
}

gallery();
walkthrough();
mediaViewer();

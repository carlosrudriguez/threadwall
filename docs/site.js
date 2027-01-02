/**
 * Enhance the guided tour, task explorer, downloads, screenshot links, and film links in index.html.
 * Native links remain usable without JavaScript. The viewer requests a film only on activation.
 */
const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const followsLink = event => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

// Narrow layouts show each screenshot directly under its description.
function walkthrough() {
  const wide = matchMedia("(min-width: 56rem)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const toggle = one("#tour-toggle");
  const steps = one(".steps");
  const headings = all(".steps h4");
  const shots = all(".steps .step-shot");
  const stepDuration = 5000;
  const visibleFraction = 0.3;
  let current = 0;
  let inView = false;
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
    if (toggle.hidden || paused || !inView || document.hidden || one("dialog[open]")) return;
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
      button.addEventListener("click", () => {
        select(i);
        setPaused(true);
      });
      heading.replaceChildren(button);
    });
    if (wide.matches) select(current);
    schedule();
  }

  // Keep keyboard focus stable without pausing when the page scrolls under a pointer.
  steps.addEventListener("focusin", event => {
    if (wide.matches && !paused && event.target.matches(":focus-visible")) setPaused(true);
  });
  toggle.addEventListener("click", () => setPaused(!paused));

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

// One topic shows at a time. Its address, the finder, and the complete list all lead to the same place.
function featureExplorer() {
  const explorer = one(".explorer");
  const stage = one(".stage");
  const input = one("#find-control");
  const status = one("#find-status");
  const results = one(".finder ul");
  const complete = one(".complete");
  const visibleResults = 6;
  const entries = all(".facts dt").map(term => {
    const row = term.parentElement;
    const topic = row.closest(".topic");
    const title = topic.querySelector("h3").firstChild.data.trim();
    const name = term.firstChild.data.trim();
    const words = [name, row.textContent, title, topic.closest(".goal").ariaLabel].join(" ").toLowerCase();
    return { row, name, title, words };
  });

  function inStage(link) {
    const target = link.hash && document.getElementById(link.hash.slice(1));
    return target && stage.contains(target) ? target : null;
  }

  function show(target) {
    const topic = target.closest(".topic") || target.querySelector(".topic");
    const goal = topic.closest(".goal");
    for (const part of all(".goal, .topic")) part.classList.toggle("on", part === goal || part === topic);
    for (const link of all(".goals a, .topics a")) {
      if ([goal.id, topic.id].includes(link.hash.slice(1))) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    one(".found")?.classList.remove("found");
    if (!target.matches(".facts div")) return;
    target.classList.add("found");
    target.tabIndex = -1;
    const more = target.closest("details");
    if (more) more.open = true;
  }

  // Chosen controls and the next topic take focus. A tab keeps it, so the arrow keys carry on from there.
  function follow(link, target) {
    show(target);
    history.replaceState(null, "", link.hash);
    const isControl = target.matches(".facts div");
    if (isControl) target.focus({ preventScroll: true });
    else if (link.matches(".onward")) target.querySelector("h3").focus({ preventScroll: true });
    const place = isControl ? target : stage;
    const head = one(".masthead").offsetHeight;
    const { top, bottom } = place.getBoundingClientRect();
    if (top < head || (isControl ? bottom > innerHeight : top > innerHeight / 2)) {
      place.scrollIntoView({ block: isControl ? "center" : "start" });
    }
  }

  function resultLink({ row, name, title }, withTopic) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = "#" + row.id;
    link.append(name);
    if (withTopic) link.append(Object.assign(document.createElement("span"), { textContent: title }));
    item.append(link);
    return item;
  }

  function search() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const rank = entry => words.every(word => entry.name.toLowerCase().includes(word)) ? 0 : 1;
    const found = words.length ? entries.filter(entry => words.every(word => entry.words.includes(word))) : [];
    found.sort((a, b) => rank(a) - rank(b));
    results.replaceChildren(...found.slice(0, visibleResults).map(entry => resultLink(entry, true)));
    const hidden = found.length - visibleResults;
    if (!words.length) status.textContent = "";
    else if (!found.length) status.textContent = "No matches. Try another word, or browse the full list below.";
    else status.textContent = `${found.length} ${found.length === 1 ? "match" : "matches"}` + (hidden > 0 ? `, first ${visibleResults} shown` : "");
  }

  function listEverything() {
    const groups = all(".goal").flatMap(goal => {
      const heading = Object.assign(document.createElement("p"), { textContent: goal.ariaLabel });
      const list = document.createElement("ul");
      list.append(...entries.filter(entry => goal.contains(entry.row)).map(entry => resultLink(entry, false)));
      return [heading, list];
    });
    complete.lastElementChild.replaceChildren(...groups);
  }

  document.addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    const target = link && followsLink(event) && inStage(link);
    if (!target) return;
    if (!one("#features").contains(link)) return show(target);
    event.preventDefault();
    follow(link, target);
  });
  for (const list of all(".goals, .topics")) {
    list.addEventListener("keydown", event => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      const links = [...list.children];
      links.at((links.indexOf(document.activeElement) + step) % links.length).focus();
    });
  }
  input.addEventListener("input", search);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") results.querySelector("a")?.click();
    if (event.key !== "Escape") return;
    input.value = "";
    search();
  });
  complete.addEventListener("toggle", listEverything, { once: true });
  // Show the topic before the browser looks for it. It restores the position itself on Back and Forward.
  window.navigation?.addEventListener("navigate", event => {
    const target = event.hashChange && event.navigationType !== "traverse" && inStage(new URL(event.destination.url));
    if (target) show(target);
  });
  addEventListener("hashchange", () => {
    const target = inStage(location);
    if (target) show(target);
  });

  show(inStage(location) || one(".goal"));
  explorer.classList.add("live");
  one(".finder").hidden = complete.hidden = false;
}

// The main buttons fetch the ZIP for the visitor's system, then show the steps. Without a match they lead to the list.
function downloads() {
  const platform = (navigator.userAgentData?.platform || navigator.platform || "").toLowerCase();
  const handheld = /iphone|ipad|android/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && platform.startsWith("mac");
  const file = !handheld && all(".downloads a").find(link => platform.startsWith(link.dataset.os.slice(0, 3).toLowerCase()));
  if (!file) return;
  file.classList.add("yours");
  for (const button of all("[data-download]")) {
    button.href = file.href;
    button.textContent = "Download for " + file.dataset.os;
    button.addEventListener("click", () => setTimeout(() => one("#setup").scrollIntoView()));
  }
}

function mediaViewer() {
  const dialog = one("dialog");
  if (!dialog.showModal) return;
  const viewer = one("#viewer");
  const zoom = one("#zoom");
  let opener;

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

  function clear() {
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
  }

  function englishTrack(kind, label, src) {
    const track = Object.assign(document.createElement("track"), { kind, label, srclang: "en", src });
    // Captions start at the top, in the band that with-captions adds above the picture.
    track.addEventListener("load", () => { for (const cue of track.track.cues) cue.line = 0; });
    return track;
  }

  function open(link) {
    clear();
    opener = link;
    const film = link.dataset.film;
    const isBoard = link.hasAttribute("data-board");
    const media = document.createElement(film ? "video" : "img");
    one("#media-title").textContent = film || link.dataset.image;
    zoom.hidden = !!film;
    if (film) {
      media.controls = true;
      media.playsInline = true;
      // Chapter links share the poster and notes of their film.
      const { poster, notes } = link.closest("[data-poster]").dataset;
      media.poster = poster;
      media.setAttribute("aria-label", film);
      media.append(englishTrack("captions", "English", link.href.replace(/\.mp4(#.*)?$/, ".vtt")));
      if (notes) media.append(englishTrack("subtitles", "English · Control notes", notes));
      media.textTracks.addEventListener("change", () => {
        media.classList.toggle("with-captions", [...media.textTracks].some(track => track.mode === "showing"));
      });
    } else {
      const original = link.querySelector("img");
      media.alt = original?.alt || link.dataset.alt || link.dataset.image;
      media.classList.toggle("large-board", isBoard);
      if (original) {
        media.width = original.naturalWidth || original.width;
        media.height = original.naturalHeight || original.height;
      }
      media.addEventListener("click", toggleZoom);
    }
    media.addEventListener("error", () => {
      if (viewer.contains(media)) fallback(link);
    }, { once: true });
    viewer.append(media);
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
  // The close event arrives late, so a reopened viewer must keep its new media.
  // Safari does not focus a link that is clicked, so it has nothing to return to. No ring, as after any click.
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clear();
    if (document.activeElement !== opener) opener.focus({ preventScroll: true, focusVisible: false });
  });
}

// The page is much shorter once its parts are set up, so a linked section has moved. Go to it again.
// After a reload, or on a return from another page, the browser restores the position itself.
function followAddress() {
  const returning = ["reload", "back_forward"].includes(performance.getEntriesByType("navigation")[0]?.type);
  if (!returning) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

walkthrough();
featureExplorer();
downloads();
mediaViewer();
addEventListener("DOMContentLoaded", followAddress);

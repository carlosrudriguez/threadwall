/**
 * Enhance the theme deck in index.html: bring a window to the front and drag its dark and light divider.
 * Each window holds two screenshots of one theme. Without this script the deck shows Terminal in front.
 */
{
  const deck = document.querySelector(".deck");
  const windows = [...deck.querySelectorAll("figure")];
  const names = [...document.querySelectorAll(".choices button")];
  const enlarge = [...document.querySelectorAll(".expand")];

  // The front window is the only one that can be read, dragged, or enlarged.
  function show(index) {
    deck.dataset.current = index;
    windows.forEach((item, i) => {
      item.dataset.pos = i - index;
      item.classList.remove("adjusted");
      item.querySelector(".shots").inert = i !== index;
      item.querySelector(".bring").hidden = i === index;
    });
    names.forEach((name, i) => name.setAttribute("aria-pressed", String(i === index)));
    enlarge.forEach((link, i) => {
      const shot = windows[index].querySelectorAll("img")[i];
      link.href = shot.getAttribute("src");
      link.dataset.image = names[index].textContent + " · " + (i ? "Light" : "Dark");
      link.dataset.alt = shot.alt;
    });
  }

  windows.forEach((item, i) => {
    const divider = item.querySelector("input");
    // A moved divider is followed at once. Only a change of window animates the light side.
    divider.addEventListener("input", () => {
      item.classList.add("adjusted");
      item.style.setProperty("--split", divider.value + "%");
    });
    divider.hidden = false;
    item.querySelector(".bring").addEventListener("click", () => {
      show(i);
      divider.focus({ preventScroll: true });
    });
  });
  names.forEach((name, i) => name.addEventListener("click", () => show(i)));
  document.querySelector(".choices").hidden = false;
  show(0);

  // The pictures are large. Fetch and decode them all as the deck comes near, so the first swap can animate.
  new IntersectionObserver((entries, observer) => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    for (const shot of deck.querySelectorAll("img")) {
      shot.loading = "eager";
      shot.decode().catch(() => { /* A picture that fails keeps its alt text. */ });
    }
  }, { rootMargin: "100% 0px" }).observe(deck);
}

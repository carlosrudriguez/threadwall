/**
 * Run the live board in the hero of index.html: fictional threads cross the four columns on a loop.
 * The columns and the card template are in the page, and hero.css draws them. Nothing here reads real data.
 */
{
  const board = document.querySelector(".demo");
  const template = document.querySelector("#demo-card");
  const toggle = document.querySelector("#demo-toggle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const lists = Object.fromEntries([...board.querySelectorAll("[data-list]")].map(list => [list.dataset.list, list]));
  const pause = 1900;
  const travel = 650;
  const glance = 600;
  let paused = false;
  let inView = false;
  let step = 0;
  let timer;

  const thread = (project, title, progress, ask, question, resume, ran) => ({ project, title, progress, ask, question, resume, ran });
  const threads = [
    thread("api", "Add rate limit headers", "Reading the gateway middleware.", "Input", "Which name should the header use?", "Returning the remaining quota.", "13m 0s"),
    thread("cli", "Document CLI flag defaults", "Regenerating the command reference.", "Input", "Include the hidden flags?", "Writing the defaults table.", "4m 0s"),
    thread("cli", "Quote Windows paths", "Exercising paths that contain spaces.", "Approval", "Approve running the Windows job?", "Fixing the quoting in the launcher.", "5m 0s"),
    thread("cli", "Fix keyboard focus in prompts", "Testing focus in select menus.", "Input", "Should Escape clear the prompt?", "Covering the confirm prompts.", "9m 0s"),
    thread("api", "Add cursor pagination", "Testing empty and single-page results.", "Input", "Keep the old page parameter?", "Updating the API reference.", "28m 0s"),
    thread("web", "Fix keyboard focus order", "Playwright is checking the settings page.", "Approval", "Approve the snapshot updates?", "Recording the new snapshots.", "15m 0s"),
    thread("api", "Run the orders migration", "Checking the lock budget on staging.", "Approval", "Approve the migration on staging?", "Applying the migration in batches.", "12m 0s"),
    thread("api", "Rotate the CI signing key", "Listing the jobs that sign releases.", "Approval", "Approve access to the CI secrets?", "Signing the release candidate again.", "7m 0s"),
    thread("api", "Refresh tokens in the background", "Covering two tabs that refresh at once.", "Approval", "Approve the session schema change?", "Migrating the session table.", "19m 0s"),
    thread("web", "Profile list rendering", "Recording render times for a thousand rows.", "Input", "Virtualise the list, or paginate it?", "Virtualising the result rows.", "11m 0s"),
    thread("web", "Deduplicate request cancellation", "Tracing the search requests.", "Approval", "Approve the new fetch wrapper?", "Replacing the old cancellation helper.", "13m 0s"),
    thread("cli", "Retry failed calls", "Measuring three and five retries.", "Input", "Retry three or five times?", "Setting the limit in the client.", "6m 0s"),
    thread("web", "Simplify shortcut bindings", "Measuring conflicts between keyboard maps.", "Input", "Drop the legacy bindings?", "Merging the two keyboard maps.", "8m 0s"),
    thread("api", "Test stream reconnection", "Resuming from the last acknowledged event.", "Approval", "Approve the canary rollout?", "Comparing reconnect counts.", "10m 0s"),
  ];
  // Where each thread starts. The last two wait off the board and enter To do as others leave Settled.
  const start = ["todo", "todo", "todo", "working", "working", "working", "needs", "needs", "fresh", "settled", "settled", "settled"];
  const answered = new Set([threads[4]]);
  const waiting = threads.slice(start.length);
  const cards = new Map();

  // A card says what its column needs: a wait in To do, progress in Working, a question or a result in Review.
  function dress(card, item, state) {
    const [status, note] = {
      todo: ["1m", "Not started"],
      working: ["Working " + (answered.has(item) ? parseInt(item.ran) - 2 : 2) + "m", answered.has(item) ? item.resume : item.progress],
      needs: [item.ask, item.question],
      fresh: ["Done", "Ran " + item.ran],
      settled: ["now", "Ran " + item.ran],
    }[state];
    card.dataset.state = state;
    if (state === "needs") card.dataset.ask = item.ask;
    else delete card.dataset.ask;
    card.querySelector(".status").textContent = status;
    card.querySelector(".card-note").textContent = note;
  }

  function create(item, state) {
    const card = template.content.firstElementChild.cloneNode(true);
    card.dataset.project = item.project;
    card.querySelector(".project").textContent = { api: "Orchard API", cli: "Orchard CLI", web: "Orchard Web" }[item.project];
    card.querySelector(".card-title").textContent = item.title;
    cards.set(card, item);
    dress(card, item, state);
    return card;
  }

  function count() {
    for (const lane of board.querySelectorAll(".lane")) lane.querySelector("[data-count]").textContent = lane.querySelectorAll(".card").length;
    for (const group of board.querySelectorAll(".group")) {
      const size = lists[group.dataset.group].children.length;
      group.hidden = !size;
      group.lastElementChild.textContent = size;
    }
  }

  // Measure, change, then slide every part from where it was. A part with no earlier box fades in.
  function shift(change) {
    const parts = () => [...board.querySelectorAll(".card, .group")];
    const before = new Map(parts().map(part => [part, part.getBoundingClientRect()]));
    change();
    count();
    for (const part of parts()) {
      const from = before.get(part);
      const to = part.getBoundingClientRect();
      if (!to.width) continue;
      if (!from?.width) part.animate([{ opacity: 0 }, { opacity: 1 }], travel);
      else if (from.x !== to.x || from.y !== to.y) {
        part.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: "none" }], { duration: travel, easing: "cubic-bezier(.3,.7,.2,1)" });
      }
    }
  }

  function send(card, state) {
    card.classList.add("moving");
    setTimeout(() => card.classList.remove("moving", "answered"), travel);
    shift(() => {
      dress(card, cards.get(card), state);
      lists[state].prepend(card);
    });
  }

  // One thread's journey, one move at a time: start, ask, answer, resume, finish, settle, and make room.
  // A move may return how long the next one should wait.
  const moves = [
    () => lists.todo.lastElementChild && send(lists.todo.lastElementChild, "working"),
    finishRun,
    () => {
      const card = lists.needs.lastElementChild;
      if (!card) return;
      card.classList.add("answered");
      answered.add(cards.get(card));
      return glance;
    },
    () => lists.needs.querySelector(".answered") && send(lists.needs.querySelector(".answered"), "working"),
    finishRun,
    () => lists.fresh.lastElementChild && send(lists.fresh.lastElementChild, "settled"),
    () => {
      const old = lists.settled.lastElementChild;
      if (!old) return;
      const item = cards.get(old);
      answered.delete(item);
      waiting.push(item);
      shift(() => {
        old.remove();
        lists.todo.prepend(create(waiting.shift(), "todo"));
      });
    },
  ];

  function finishRun() {
    const card = lists.working.lastElementChild;
    if (card) send(card, answered.has(cards.get(card)) ? "fresh" : "needs");
  }

  function schedule(wait = pause) {
    clearTimeout(timer);
    toggle.hidden = reduced.matches;
    board.classList.toggle("paused", paused);
    if (paused || !inView || document.hidden || reduced.matches) return;
    timer = setTimeout(() => {
      const next = moves[step++ % moves.length]();
      schedule(Number(next) || pause);
    }, wait);
  }

  start.forEach((state, i) => lists[state].append(create(threads[i], state)));
  count();
  toggle.addEventListener("click", () => {
    paused = !paused;
    toggle.textContent = paused ? "Play demo" : "Pause demo";
    schedule();
  });
  new IntersectionObserver(entries => {
    inView = entries.at(-1).isIntersecting;
    schedule();
  }).observe(board);
  document.addEventListener("visibilitychange", () => schedule());
  reduced.addEventListener("change", () => schedule());
}

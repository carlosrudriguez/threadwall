/**
 * Board controls use the host's button, popup and keyboard navigation primitives.
 * Project selection uses scoped identifiers even when display names coincide.
 * Menu buttons name themselves buttons, as themes style those and not T3's menu triggers.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowDownUp, Check, ChevronDown, Columns3, Folder, ListFilter, Plus, Route, Search, X, RotateCcw } from "lucide-react";
import { Button } from "../components/ui/button";
import { ButtonGroup, ButtonGroupSeparator } from "../components/ui/group";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../components/ui/input-group";
import { Menu, MenuCheckboxItem, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../components/ui/menu";
import { ESCAPE_LAYER_SELECTOR, TYPE_TO_FOCUS_EDITABLE_SELECTOR } from "../components/chat/composerFocusRedirect";
import { useStableCallback } from "../hooks/useStableCallback";
import { useNextThread } from "./Integration";
import { defaults, filterKeys, filters, matches, nextReview, outstanding, sorts, suggestProject, type Card, type Filter, type View } from "./model";

type Project = { id: string; name: string };
type Props = {
  projects: Project[];
  view: View;
  change: (next: Partial<View>) => void;
  active: boolean;
  /** The card of the conversation that covers the board. */
  openId: string | null;
  /** The quick filter, project and search that narrow the queue, by name. Empty without any. */
  narrowed: string;
  clear: () => void;
  cards: Card[];
  review: Card[];
  filter: Filter | null;
  choose: (filter: Filter | null) => void;
  open: (id: string) => void;
  query: string;
  search: (text: string) => void;
  /** Chooses the map's orchestrator. Set while the map is on screen, which hides what only the columns use. */
  picker: ReactNode;
  /** Switches between the columns and the map. Unset without an orchestrator. */
  turn: (() => void) | undefined;
};

function ProjectMenu({ projects, current, choose, children }: {
  projects: Project[]; current?: string; choose: (id: string) => void; children: ReactNode;
}) {
  return (
    <Menu>
      {children}
      <MenuPopup align={current === undefined ? "end" : "start"} className="max-w-72">
        {projects.map(p => <MenuItem key={p.id} onClick={() => choose(p.id)}>
          <span className="min-w-0 flex-1 whitespace-normal break-all" title={p.name}>{p.name}</span>
          {p.id === current && <Check />}
        </MenuItem>)}
      </MenuPopup>
    </Menu>
  );
}

export function NewThread({ projects, current, create }: {
  projects: Project[]; current: string; create: (id?: string) => void;
}) {
  const label = <><Plus aria-hidden /><span className="kb-new-label">New thread</span></>;
  if (!projects.length) return <Button disabled size="sm" title="Add a project to start a thread">{label}</Button>;
  if (current || projects.length === 1) {
    return <Button size="sm" onClick={() => create(current || projects[0]?.id)}>{label}</Button>;
  }
  return <ProjectMenu projects={projects} choose={create}>
    <MenuTrigger render={<Button data-slot="button" size="sm" />}>{label}<ChevronDown aria-hidden /></MenuTrigger>
  </ProjectMenu>;
}

/** Starts a thread from To do. It names the project first, and the arrow offers the others. */
export function PlanThread({ projects, current, create, cards }: {
  projects: Project[]; current: string; create: (id: string) => void; cards: Card[];
}) {
  const project = projects.find(p => p.id === current) ?? suggestProject(cards, projects);
  if (!project) return null;
  return (
    <ButtonGroup className="kb-plan" aria-label="Plan a thread">
      <Button variant="outline" size="sm" className="kb-start" title={project.name} onClick={() => create(project.id)}>
        <Plus aria-hidden /><span className="truncate">New thread <span className="kb-in">in</span> {project.name}</span>
      </Button>
      {!current && projects.length > 1 && <>
        <ButtonGroupSeparator />
        <ProjectMenu projects={projects} choose={create}>
          <MenuTrigger render={<Button data-slot="button" variant="outline" size="icon-sm" />} aria-label="New thread in another project">
            <ChevronDown aria-hidden />
          </MenuTrigger>
        </ProjectMenu>
      </>}
    </ButtonGroup>
  );
}

export function Toolbar({ projects, view, change, query, search, active, cards, filter, choose, review, open, openId, narrowed, clear, picker, turn }: Props) {
  const visited = useRef(new Set<string>());
  useEffect(() => { visited.current.clear(); }, [filter, query, view.project]);
  const waiting = outstanding(review, openId).length;
  const available = waiting > 0;
  const next = useStableCallback(() => {
    const target = nextReview(review, visited.current, openId);
    if (!target) return;
    open(target.id);
  });
  // A conversation goes on with this same cycle. Lent before paint, so its count never lags behind the page.
  const covered = openId !== null;
  const widen = useStableCallback(clear);
  useLayoutEffect(() => {
    if (!covered) return;
    useNextThread.setState({ waiting, narrowed, open: next, clear: widen }, true);
    return () => useNextThread.setState(null, true);
  }, [covered, waiting, narrowed, next, widen]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.keyCode === 229 ||
          event.metaKey || event.ctrlKey || event.altKey ||
          !(event.target instanceof HTMLElement) || event.target.closest(TYPE_TO_FOCUS_EDITABLE_SELECTOR) ||
          (event.target !== document.body && !event.target.closest(".kb-root")) ||
          document.querySelector(ESCAPE_LAYER_SELECTOR)) return;
      if (event.key === "/" && input.current) {
        event.preventDefault();
        input.current.focus();
        input.current.select();
      } else if (!event.shiftKey && event.key.toLowerCase() === "n" && available) {
        event.preventDefault();
        next();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, available, next]);
  const all = { id: "", name: "All projects" };
  const selected = projects.find(p => p.id === view.project) ?? all;
  const onwards = <Button className="kb-next" size="compact" variant="outline" disabled={!available}
    aria-keyshortcuts="N" title="Open next request or unread result (N)" onClick={next}>
    Next thread <kbd>N</kbd>
  </Button>;
  const Turn = picker ? Columns3 : Route;
  const turner = turn && <Button className="kb-turn" variant="outline" size="sm" onClick={turn}>
    <Turn aria-hidden /><span>{picker ? "Columns" : "Map"}</span>
  </Button>;
  // Both views share one row, so the button that switches them keeps focus.
  return (
    <div className="kb-tools">
      {picker ? <>
        {picker}
        {/* The columns keep their filters, and Next thread follows them here too. */}
        {narrowed && <Button className="kb-narrowed" variant="ghost-muted" size="compact" aria-label={`Clear filters: ${narrowed}`} onClick={clear}>
          <ListFilter aria-hidden /><span>{narrowed}</span><X aria-hidden />
        </Button>}
      </> : <>
        <InputGroup className="kb-search">
          <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
          <InputGroupInput size="sm" aria-label="Search threads" ref={input} aria-keyshortcuts="/" placeholder="Search threads  /" value={query}
            onChange={e => search(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Escape" && query) { e.stopPropagation(); search(""); }
            }} />
          {query && <InputGroupAddon align="inline-end">
            <Button variant="ghost-muted" size="icon-xs" aria-label="Clear search"
              onClick={() => { search(""); input.current?.focus(); }}><X /></Button>
          </InputGroupAddon>}
        </InputGroup>
        <div className="kb-filters" role="group" aria-label="Quick filters">
          {filterKeys.map(key => {
            const count = cards.filter(card => matches(card, key)).length;
            return <Button key={key} variant={filter === key ? "outline" : "ghost-muted"} size="compact"
              aria-pressed={filter === key} onClick={() => choose(filter === key ? null : key)}>
              {filters[key]} <span className="kb-count">{count}</span>
            </Button>;
          })}
        </div>
        <ProjectMenu projects={[all, ...projects]} current={selected.id} choose={project => change({ project })}>
          <MenuTrigger render={<Button data-slot="button" variant="outline" size="sm" />} className="kb-project">
            <Folder aria-hidden /><span className="truncate">{selected.name}</span><ChevronDown aria-hidden />
          </MenuTrigger>
        </ProjectMenu>
        <Menu>
          <MenuTrigger render={<Button data-slot="button" variant="outline" size="sm" />} aria-label={"Sort threads, " + sorts[view.sort]}>
            <ArrowDownUp aria-hidden /><span className="kb-sort-label">{sorts[view.sort]}</span>
          </MenuTrigger>
          <MenuPopup align="end">
            {(Object.keys(sorts) as (keyof typeof sorts)[]).map(sort =>
              <MenuItem key={sort} onClick={() => change({ sort })}>
                <span className="flex-1">{sorts[sort]}</span>{sort === view.sort && <Check />}
              </MenuItem>)}
          </MenuPopup>
        </Menu>
        <Menu>
          <MenuTrigger render={<Button data-slot="button" variant="outline" size="sm" />} aria-label="Board options">
            <ListFilter aria-hidden /><span className="kb-sort-label">View</span>
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuCheckboxItem checked={view.focus} onCheckedChange={focus => change({ focus })}>
              Working and review only
            </MenuCheckboxItem>
            <MenuCheckboxItem checked={view.byProject} onCheckedChange={byProject => change({ byProject })}>
              Group by project
            </MenuCheckboxItem>
            <MenuCheckboxItem checked={view.compact} onCheckedChange={compact => change({ compact })}>
              Compact cards
            </MenuCheckboxItem>
            <MenuSeparator />
            <MenuItem onClick={() => change({ order: [], ranks: {}, placements: {}, sort: defaults.sort })}>
              <RotateCcw />Restore automatic placement
            </MenuItem>
          </MenuPopup>
        </Menu>
      </>}
      {turner}{onwards}
    </div>
  );
}

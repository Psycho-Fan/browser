<script lang="ts">
  import { untrack } from "svelte";
  import { Add01Icon, ArrowDown01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
  import { tabs } from "$domain/tabs";
  import { favicons } from "$domain/favicons";
  import { preferences } from "$domain/preferences";
  import * as tabDrag from "$session/tab-drag.svelte";
  import * as m from "$shared/i18n/messages";
  import CaptureControl from "$shared/ui/CaptureControl";
  import { fullscreen } from "$shared/lib/fullscreen.svelte";
  import { IS_WINDOWS } from "$shared/platform";
  import { ListMotion } from "$shared/lib/list-motion";
  import { commands } from "$shared/ipc/bindings";
  import IconButton from "$shared/ui/IconButton";
  import AudioControl from "$shared/ui/AudioControl";
  import FavIcon from "$shared/ui/FavIcon";
  import Icon from "$shared/ui/Icon";
  import { closeOnMiddleClick } from "../lib/middle-click";
  import type { SidebarTabEntry, SidebarTree } from "../lib/sidebar-model";
  import { stripInsertion } from "../lib/strip-order";
  import { tabFallbackIcon } from "../lib/tab-icon";

  let {
    tree,
    stripIds,
    onSelect,
  }: {
    tree: SidebarTree;
    stripIds: ReadonlySet<string>;
    onSelect: (id: string) => void;
  } = $props();
  const entries = $derived(
    [...tree.favorites, ...tree.pinned, ...tree.today].filter((entry) => entry.kind === "tab"),
  );
  // Keep the native presentation marker for dormant Essentials, but reserve
  // strip space only for manually pinned tabs and open pages.
  function dormant(entry: SidebarTabEntry) {
    const { tab, node } = entry;
    return (
      node.section === "favorites" &&
      tab.id !== tabs.activeId() &&
      !tab.loading &&
      !tab.capture &&
      !tab.audio &&
      tab.zoom == null
    );
  }
  const height = $derived(preferences.value("ui.tab-height"));
  const preferredWidth = $derived(
    entries.reduce((sum, entry) => {
      if (dormant(entry)) return sum;
      return sum + (entry.node.section === "today" || entry.tab.capture ? 228 : 36);
    }, 0),
  );
  const movable = $derived([...stripIds]);
  const shape = $derived(JSON.stringify(entries.map((entry) => entry.tab.id)));
  const dragOrder = $derived(JSON.stringify(movable));
  const motion = new ListMotion({ enter: () => "grow" });
  let list = $state<HTMLUListElement>();
  let press: { pointer: number; x: number; id: string; shape: string } | undefined;
  let suppressClick = false;
  let mark = $state<{ id: string; after: boolean }>();

  $effect.pre(() => {
    void shape;
    untrack(() => motion.capture(list));
  });
  $effect(() => {
    void shape;
    // FLIP reads row geometry. An activation only needs to reveal the active
    // tab, since it does not change the order captured by the pre-effect.
    untrack(() => motion.play(list));
  });
  $effect(() => {
    void shape;
    const active = tabs.activeId();
    untrack(() => {
      if (active)
        list?.querySelector('[aria-current="page"]')?.scrollIntoView({
          block: "nearest",
          inline: "nearest",
        });
    });
  });

  function down(event: PointerEvent, id: string) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    if (!stripIds.has(id) || !(event.currentTarget instanceof HTMLButtonElement)) return;
    press = { pointer: event.pointerId, x: event.clientX, id, shape: dragOrder };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      cancel();
    }
  }

  function move(event: PointerEvent) {
    if (!press || event.pointerId !== press.pointer) return;
    if (!suppressClick && Math.abs(event.clientX - press.x) < 5) return;
    suppressClick = true;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-strip-id]");
    const id = row?.getAttribute("data-strip-id");
    if (
      !row ||
      !id ||
      !list?.contains(row) ||
      !stripIds.has(id) ||
      dragOrder !== press.shape
    ) {
      mark = undefined;
      return;
    }
    const rect = row.getBoundingClientRect();
    const right = event.clientX > rect.left + rect.width / 2;
    const after = getComputedStyle(row).direction === "rtl" ? !right : right;
    if (mark?.id !== id || mark.after !== after) mark = { id, after };
  }

  function cancel() {
    press = undefined;
    mark = undefined;
  }

  function up(event: PointerEvent) {
    if (!press || event.pointerId !== press.pointer) return;
    move(event);
    if (mark) {
      const before = stripInsertion(movable, press.id, mark.id, mark.after);
      if (before !== undefined) void tabDrag.move(press.id, false, before);
    }
    cancel();
  }

  // Arrow keys explore the strip without navigating. Enter and Space keep
  // their native button behavior, and modified shortcuts belong to the host.
  function focusTab(event: KeyboardEvent) {
    if (
      !list ||
      event.defaultPrevented ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
    )
      return;
    const buttons = [
      ...list.querySelectorAll<HTMLButtonElement>("li:not([hidden]) button.select"),
    ];
    const current = buttons.findIndex((button) => button === event.currentTarget);
    if (current < 0) return;
    const rtl = getComputedStyle(list).direction === "rtl";
    const step = (event.key === "ArrowRight") !== rtl ? 1 : -1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : (current + step + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next]?.focus();
  }

  function scroll(event: WheelEvent) {
    if (!list || event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return;
    if (list.scrollWidth <= list.clientWidth) return;
    event.preventDefault();
    const direction = getComputedStyle(list).direction === "rtl" ? -1 : 1;
    list.scrollLeft += direction * event.deltaY * (event.deltaMode === 0 ? 1 : 32);
  }
</script>

<!-- The strip owns all rows. Only ordinary root tabs accept reorder drops. -->
<div
  class="strip"
  class:windows={IS_WINDOWS && !fullscreen()}
  style:--tab-height={height === "28" || height === "36" ? height + "px" : "32px"}
  data-tauri-drag-region
>
  <IconButton
    icon={ArrowDown01Icon}
    label={m.open_tabs()}
    haspopup
    onclick={() => void commands.tabSwitcherOpen().catch(() => false)}
  />
  <ul
    bind:this={list}
    style:flex-basis={preferredWidth + "px"}
    aria-label={m.open_tabs()}
    onwheel={scroll}
    data-tauri-drag-region
  >
    {#each entries as entry (entry.tab.id)}
      {@const tab = entry.tab}
      {@const active = tabs.activeId() === tab.id}
      {@const kept = entry.node.section !== "today"}
      {@const title = tab.title || m.untitled_tab()}
      <li
        hidden={dormant(entry)}
        data-strip-id={tab.id}
        data-plate
        data-zephium-tab-id={tab.id}
        data-zephium-tab-url={tab.url ?? ""}
        data-zephium-projection-revision={tab.projection_revision}
        data-motion-key={`strip:${tab.id}`}
        data-audio-host
        data-strip-capture={tab.capture ? "" : undefined}
        class:active
        class:kept={kept && !tab.capture}
        class:grouped={entry.depth > 0 || tabs.inSplit(tab.id)}
        class:before={mark?.id === tab.id && !mark.after}
        class:after={mark?.id === tab.id && mark.after}
      >
        <button
          type="button"
          class="select"
          {title}
          aria-label={title}
          aria-current={active ? "page" : undefined}
          onkeydown={focusTab}
          onpointerdown={(event) => down(event, tab.id)}
          onpointermove={move}
          onpointerup={up}
          onlostpointercapture={cancel}
          onpointercancel={cancel}
          onclick={(event) => {
            if (!suppressClick || event.detail === 0) onSelect(tab.id);
            suppressClick = false;
          }}
          oncontextmenu={(event) => {
            event.preventDefault();
            cancel();
            tabs.openTabMenu(tab.id, event.clientX, event.clientY);
          }}
          {...!tabs.loneNewTab(tab.id) ? closeOnMiddleClick(() => tabs.close(tab.id)) : {}}
        >
          <FavIcon
            image={favicons.image(tab.icon)}
            tone={favicons.tone(tab.icon)}
            loading={tab.loading}
            size={16}
            lit={active}
            fallback={tabFallbackIcon(tab.content)}
            notched={!!tab.audio}
          />
          <bdi class:sr-only={kept} data-zephium-tab-label>{tab.title}</bdi>
          {#if !tab.title && !kept}<span>{m.untitled_tab()}</span>{/if}
        </button>
        {#if tab.capture}
          <CaptureControl
            site={tab.url ?? tab.title}
            capture={tab.capture}
            onOpen={(x, y) => tabs.openMediaMenu(tab.id, x, y)}
          />
        {/if}
        {#if tab.audio}
          <AudioControl
            audio={tab.audio}
            size={16}
            offset={8}
            onToggle={(muted) => void tabs.setMuted(tab.id, muted)}
          />
        {/if}
        {#if !kept && !tabs.loneNewTab(tab.id)}
          <button
            type="button"
            class="close"
            class:always={preferences.value("tabs.close-button") === "always"}
            aria-label={m.close_named_tab({ title })}
            title={m.close_tab()}
            onclick={() => tabs.close(tab.id)}
          >
            <Icon icon={Cancel01Icon} size={12} />
          </button>
        {/if}
      </li>
    {/each}
  </ul>
  <button
    type="button"
    class="add"
    title={m.new_tab()}
    aria-label={m.new_tab()}
    onclick={tabs.open}
  >
    <Icon icon={Add01Icon} size={16} />
  </button>
</div>

<style>
  .strip,
  ul,
  li,
  button {
    display: flex;
    align-items: center;
    min-inline-size: 0;
  }

  li[hidden] {
    display: none;
  }

  .strip {
    block-size: 40px;
    padding-inline: 6px 24px;
    gap: 4px;
  }

  .windows:dir(ltr) {
    padding-inline-end: 152px;
  }

  .windows:dir(rtl) {
    padding-inline-start: 152px;
  }

  ul {
    flex: 0 1 auto;
    align-self: end;
    gap: 4px;
    padding-inline: 2px;
    margin: 0;
    overflow-x: auto;
    scrollbar-width: none;
    list-style: none;
  }

  li {
    position: relative;
    flex: 1 1 224px;
    max-inline-size: 224px;
    min-inline-size: 84px;
    overflow: visible;
    block-size: var(--tab-height);
    border-radius: var(--radius-row);
    color: var(--color-label-secondary);
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  li[data-strip-capture] {
    min-inline-size: 112px;
  }

  .kept {
    flex: 0 0 32px;
    min-inline-size: 32px;
  }

  .add {
    flex: 0 0 32px;
    block-size: 32px;
  }

  .close {
    flex: 0 0 22px;
    block-size: 22px;
    margin-inline-end: 4px;
    transition: opacity var(--motion-fast) var(--ease-out);
  }

  li:hover,
  .add:hover,
  .close:hover {
    background: var(--row-hover);
  }

  .grouped {
    box-shadow: inset 0 2px var(--color-accent);
  }

  li.active {
    background: var(--toolbar-surface, var(--row-active));
    border-end-start-radius: 0;
    border-end-end-radius: 0;
    color: inherit;
  }

  .active .select::after {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 8px;
    block-size: 2px;
    background: color-mix(in srgb, var(--color-accent) 48%, var(--color-tint-lavender));
    border-radius: var(--radius-capsule);
    content: "";
    pointer-events: none;
  }

  .before::before,
  .after::after {
    position: absolute;
    inset-block: 4px;
    inline-size: 2px;
    background: var(--color-accent);
    content: "";
    pointer-events: none;
  }

  .before::before {
    inset-inline-start: -3px;
  }

  .after::after {
    inset-inline-end: -3px;
  }

  button {
    justify-content: center;
    border: 0;
    background: transparent;
    border-radius: var(--radius-row);
    padding: 0;
    color: inherit;
  }

  .select {
    flex: 1;
    justify-content: flex-start;
    gap: 8px;
    padding-inline: 8px;
    block-size: 100%;
    touch-action: pan-y;
  }

  bdi {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--text-body);
  }

  li:not(:hover, :focus-within, .active) .close:not(.always) {
    opacity: 0;
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    li,
    .close {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    li.active {
      outline: 1px solid Highlight;
    }
  }
</style>

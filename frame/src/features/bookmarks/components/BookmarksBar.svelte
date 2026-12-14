<script lang="ts">
  import { onMount, untrack } from "svelte";
  import {
    ArrowDown01Icon,
    ArrowLeft01Icon,
    Bookmark02Icon,
    Folder01Icon,
    Globe02Icon,
  } from "@hugeicons/core-free-icons";
  import { preferences } from "$domain/preferences";
  import { favicons } from "$domain/favicons";
  import { settle } from "$domain/operations";
  import { tabs } from "$domain/tabs";
  import { uiCommands } from "$domain/ui-commands";
  import { commands, type BookmarkView } from "$shared/ipc/bindings";
  import * as m from "$shared/i18n/messages";
  import FavIcon from "$shared/ui/FavIcon";
  import Icon from "$shared/ui/Icon";
  import { BookmarksSession, claimBookmarkMenu, observeBookmarkWrites } from "../lib/bookmarks-session.svelte";

  // The host keys this view by profile. A stale completion cannot navigate
  // or replace the next profile's folder.
  let { profile, manage }: { profile: string; manage: () => void } = $props();
  const session = new BookmarksSession(untrack(() => profile));
  const lifetime = new AbortController();
  let failed = $state(false);
  let pending = $state(false);
  const limit = 40;
  let rowWidth = $state(0);
  let linkWidth = $state(0);
  const overflow = $derived(session.items.length > limit || (rowWidth > 0 && linkWidth > rowWidth));
  let dragging: { item: BookmarkView; x: number; pointer: number; rows: BookmarkView[] } | null = null;
  let slot = $state<number | null>(null);
  let suppress = false;
  let saving = false;
  let takeMenu: (() => boolean) | undefined;
  let target: BookmarkView | null = null;
  let editing = $state.raw<BookmarkView | null>(null);
  let removing = $state.raw<BookmarkView | null>(null);

  function press(event: PointerEvent, item: BookmarkView) {
    if (!event.isPrimary || event.button !== 0) return;
    suppress = false;
    if (!(event.currentTarget instanceof HTMLButtonElement)) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      cancel();
      return;
    }
    dragging = { item, x: event.clientX, pointer: event.pointerId, rows: session.items };
  }

  function move(event: PointerEvent) {
    if (!dragging || event.pointerId !== dragging.pointer) return;
    if (!suppress && Math.abs(event.clientX - dragging.x) < 5) return;
    suppress = true;
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-bookmark]");
    slot = null;
    if (!button || session.items !== dragging.rows) return;
    const index = session.items.findIndex((row) => row.id === button.getAttribute("data-bookmark"));
    if (index < 0) return;
    const rect = button.getBoundingClientRect();
    const right = event.clientX > rect.left + rect.width / 2;
    slot = index + Number(getComputedStyle(button).direction === "rtl" ? !right : right);
  }

  function cancel() {
    dragging = null;
    slot = null;
  }

  async function write(change: () => Promise<unknown>) {
    if (pending || session.loading || tabs.profile()?.id !== profile || lifetime.signal.aborted) return;
    pending = true;
    saving = true;
    try {
      await change();
    } catch {
      failed = true;
    } finally {
      pending = false;
      saving = false;
    }
  }

  function release(event: PointerEvent) {
    if (!dragging || dragging.pointer !== event.pointerId) return;
    move(event);
    const at = slot;
    const id = dragging.item.id;
    cancel();
    if (at !== null) void write(() => session.reorder(id, at));
  }

  function menu(event: MouseEvent, item: BookmarkView) {
    event.preventDefault();
    takeMenu = claimBookmarkMenu();
    target = item;
    void commands.bookmarkMenuPopup(event.clientX, event.clientY, !item.url).catch(() => {
      target = null;
    });
  }

  function choose(action: string) {
    const item = target;
    target = null;
    if (!takeMenu?.() || !item || !session.items.includes(item)) return;
    if (action === "open" || action === "openNewTab") void activate(item, action === "openNewTab");
    if (action === "copyLink" && item.url)
      void navigator.clipboard.writeText(item.url).catch(() => (failed = true));
    if (action === "rename") editing = item;
    if (action === "remove" || action === "removeFolder") removing = item;
  }

  function focusName(node: HTMLInputElement) {
    node.focus();
    node.select();
  }
  let previousCommand = untrack(() => uiCommands.uiCommand().seq);

  onMount(() => {
    const stop = observeBookmarkWrites((owner) => {
      if (profile === owner && !saving) session.invalidate();
    });
    void session.open(null);
    return () => {
      stop();
      session.stop();
      lifetime.abort();
    };
  });

  $effect(() => {
    const command = uiCommands.uiCommand();
    if (command.seq === previousCommand) return;
    previousCommand = command.seq;
    if (command.id.startsWith("bookmark.menu."))
      untrack(() => choose(command.id.slice("bookmark.menu.".length)));
    if (command.id.startsWith("bookmark.added=")) untrack(() => session.invalidate());
  });

  async function activate(item: BookmarkView, newTab: boolean) {
    if (pending || tabs.profile()?.id !== profile || lifetime.signal.aborted) return;
    failed = false;
    if (item.url === null) {
      await session.open(item.id);
      return;
    }
    pending = true;
    try {
      const result = await settle(commands.browserOpenUrl(item.url, newTab), 5000, lifetime.signal);
      failed = result.outcome === "failed" || result.outcome === "rejected";
    } catch {
      failed = true;
    } finally {
      pending = false;
    }
  }
</script>

<nav bind:clientWidth={rowWidth} aria-label={m.bookmark_bar()} aria-busy={session.loading}>
  <div class="scroll-links">
    <div class="links" bind:clientWidth={linkWidth}>
      <button type="button" title={m.tool_bookmarks()} aria-label={m.tool_bookmarks()} onclick={manage}>
        <Icon icon={Bookmark02Icon} size={15} />
      </button>
      {#if session.folder !== null}
        <button
          type="button"
          title={m.bookmarks_back()}
          aria-label={m.bookmarks_back()}
          onclick={() => void session.open(session.path.at(-2)?.id ?? null)}
        >
          <Icon icon={ArrowLeft01Icon} size={14} />
          <span>{session.path.at(-1)?.title}</span>
        </button>
      {/if}
      {#if failed}<span role="alert">{m.browser_nav_failed()}</span>{/if}
      {#if session.error}
        <button type="button" onclick={() => void session.open(session.folder)}>
          {m.bookmarks_unavailable()} · {m.surface_retry()}
        </button>
      {:else if session.empty}
        <span>{session.folder ? m.bookmarks_folder_empty() : m.bookmarks_empty()}</span>
      {:else}
        {#each session.items.slice(0, limit) as item, index (item.id)}
          {#if editing === item}
            <input
              value={item.title}
              maxlength={512}
              aria-label={m.bookmarks_rename()}
              {@attach focusName}
              onblur={() => (editing = null)}
              onkeydown={(event) => {
                if (event.isComposing) return;
                if (event.key === "Escape") editing = null;
                if (event.key !== "Enter") return;
                const name = event.currentTarget.value.trim();
                editing = null;
                if (name && name !== item.title) void write(() => session.rename(item.id, name));
              }}
            />
          {:else if removing === item}
            <button
              type="button"
              onclick={() => {
                removing = null;
                void write(() => session.remove(item.id));
              }}
            >
              {item.children ? m.bookmarks_delete_items({ count: item.children }) : m.bookmarks_remove()}
              <span dir="auto">{item.title}</span>
            </button>
            <button type="button" onclick={() => (removing = null)}>{m.action_cancel()}</button>
          {:else}
            <button
              data-bookmark={item.id}
              class:before={slot === index}
              class:after={slot === index + 1 && index + 1 === Math.min(limit, session.items.length)}
              onpointerdown={(event) => press(event, item)}
              onpointermove={move}
              onpointerup={release}
              onpointercancel={cancel}
              onlostpointercapture={cancel}
              oncontextmenu={(event) => menu(event, item)}
              type="button"
              title={item.title || item.url || m.bookmarks_location()}
              disabled={session.loading || pending}
              onclick={(event) => {
                if (!suppress || !event.detail) void activate(item, event.ctrlKey || event.metaKey);
                suppress = false;
              }}
              onauxclick={(event) => {
                if (event.button !== 1 || item.url === null) return;
                event.preventDefault();
                void activate(item, true);
              }}
            >
              {#if item.url === null}
                <Icon icon={Folder01Icon} size={14} />
              {:else}
                {@const mark = favicons.mark(item.icon, item.url)}
                <FavIcon
                  image={mark?.image ?? null}
                  tone={mark?.tone}
                  size={14}
                  lit
                  fallback={Globe02Icon}
                />
              {/if}
              <span class:sr-only={!!item.url && preferences.value("ui.bookmark-icons") === "true"} dir="auto">{item.title || item.url || m.bookmarks_location()}</span>
            </button>
          {/if}
        {/each}
      {/if}
    </div>
  </div>
  {#if overflow}
    <button
      type="button"
      class="overflow-menu"
      title={m.tool_bookmarks()}
      aria-label={m.tool_bookmarks()}
      onclick={manage}
    >
      <Icon icon={ArrowDown01Icon} size={15} />
      {#if session.items.length > limit}+{session.items.length - limit}{/if}
    </button>
  {/if}
</nav>

<style>
  nav,
  .links,
  button {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  nav {
    block-size: 28px;
    min-inline-size: 0;
    color: var(--color-label-secondary);
    font-size: var(--text-label);
    white-space: nowrap;
  }

  .scroll-links {
    min-inline-size: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .links {
    inline-size: max-content;
  }

  .overflow-menu {
    margin-inline-start: auto;
  }

  button {
    flex: none;
    block-size: 24px;
    padding-inline: 8px;
    border: 0;
    border-radius: var(--radius-control-compact);
    background: transparent;
    color: inherit;
    transition: background-color var(--motion-fast) var(--ease-out);
  }

  .before {
    border-inline-start: 2px solid var(--color-accent);
  }

  .after {
    border-inline-end: 2px solid var(--color-accent);
  }

  button:hover {
    background: var(--row-hover);
  }

  span {
    max-inline-size: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  [role="alert"] {
    flex: none;
    max-inline-size: none;
  }
</style>

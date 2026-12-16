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
  import { holdChromeModal } from "$domain/surface";
  import { tabs } from "$domain/tabs";
  import { uiCommands } from "$domain/ui-commands";
  import { commands, type BookmarkView } from "$shared/ipc/bindings";
  import * as m from "$shared/i18n/messages";
  import FavIcon from "$shared/ui/FavIcon";
  import Icon from "$shared/ui/Icon";
  import {
    BookmarksSession,
    claimBookmarkMenu,
    observeBookmarkWrites,
  } from "../lib/bookmarks-session.svelte";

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
  let bar = $state<HTMLElement>();
  let popup = $state<HTMLDialogElement>();
  let menu = $state.raw<{
    anchor: DOMRect;
    folder: string | null;
    first: number;
    tab: ReturnType<typeof tabs.activeId>;
  } | null>(null);
  let nested = $state.raw<BookmarksSession | null>(null);
  const menuIsCurrent = $derived(
    menu !== null && tabs.activeId() === menu.tab && tabs.profile()?.id === profile,
  );
  const menuRows = $derived(nested ? nested.items : menu ? session.items.slice(menu.first) : []);

  function dismiss() {
    menu = null;
    nested?.stop();
    nested = null;
  }

  function showMenu(button: HTMLElement, folder: string | null) {
    if (!bar || pending || tabs.profile()?.id !== profile) return;
    const anchor = button.getBoundingClientRect();
    let first = 0;
    if (folder === null) {
      // Only measure on demand. A partially clipped link also belongs here.
      const bounds = bar.getBoundingClientRect();
      const links = Array.from(bar.querySelectorAll<HTMLElement>("[data-bookmark]"));
      first = links.findIndex((link) => {
        const rect = link.getBoundingClientRect();
        return rect.left < bounds.left - 0.5 || rect.right > bounds.right + 0.5;
      });
      if (first < 0) first = links.length;
    } else {
      nested = new BookmarksSession(profile);
      void nested.open(folder);
    }
    menu = { anchor, folder, first, tab: tabs.activeId() };
  }

  $effect(() => {
    const dialog = popup;
    const current = menu;
    if (!dialog || !current) return;
    if (!menuIsCurrent) {
      dismiss();
      return;
    }
    const release = holdChromeModal();
    try {
      dialog.showModal();
    } catch {
      release();
      dismiss();
      failed = true;
      return;
    }
    const end = getComputedStyle(dialog).direction === "rtl";
    const left = end ? current.anchor.right - dialog.offsetWidth : current.anchor.left;
    dialog.style.left =
      Math.max(4, Math.min(left, window.innerWidth - dialog.offsetWidth - 4)) + "px";
    dialog.style.top = current.anchor.bottom + 3 + "px";
    dialog.style.maxHeight = Math.max(60, window.innerHeight - current.anchor.bottom - 12) + "px";
    dialog.addEventListener("keydown", menuKeys);
    window.addEventListener("resize", dismiss);
    return () => {
      dialog.removeEventListener("keydown", menuKeys);
      window.removeEventListener("resize", dismiss);
      dialog.close();
      release();
    };
  });

  function chooseMenuItem(item: BookmarkView, background = false) {
    if (item.url === null) {
      nested ??= new BookmarksSession(profile);
      void nested.open(item.id);
      return;
    }
    dismiss();
    void activate(item, background);
  }

  function menuKeys(event: KeyboardEvent) {
    if (!popup || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(popup.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if (!buttons.length) return;
    event.preventDefault();
    const at = buttons.findIndex((button) => button === document.activeElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : event.key === "ArrowUp"
            ? at <= 0
              ? buttons.length - 1
              : at - 1
            : (at + 1) % buttons.length;
    buttons[next]?.focus();
  }
  let dragging: { item: BookmarkView; x: number; pointer: number; rows: BookmarkView[] } | null =
    null;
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
    const button = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest("[data-bookmark]");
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
    if (pending || session.loading || tabs.profile()?.id !== profile || lifetime.signal.aborted)
      return;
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

  function contextMenu(event: MouseEvent, item: BookmarkView) {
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
      nested?.stop();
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
  <div class="scroll-links" bind:this={bar}>
    <div class="links" bind:clientWidth={linkWidth}>
      <button
        type="button"
        title={m.tool_bookmarks()}
        aria-label={m.tool_bookmarks()}
        onclick={manage}
      >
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
              {item.children
                ? m.bookmarks_delete_items({ count: item.children })
                : m.bookmarks_remove()}
              <span dir="auto">{item.title}</span>
            </button>
            <button type="button" onclick={() => (removing = null)}>{m.action_cancel()}</button>
          {:else}
            <button
              data-bookmark={item.id}
              class:before={slot === index}
              class:after={slot === index + 1 &&
                index + 1 === Math.min(limit, session.items.length)}
              onpointerdown={(event) => press(event, item)}
              onpointermove={move}
              onpointerup={release}
              onpointercancel={cancel}
              onlostpointercapture={cancel}
              oncontextmenu={(event) => contextMenu(event, item)}
              type="button"
              title={item.title || item.url || m.bookmarks_location()}
              disabled={session.loading || pending}
              onclick={(event) => {
                if (!suppress || !event.detail) {
                  if (item.url === null) showMenu(event.currentTarget, item.id);
                  else void activate(item, event.ctrlKey || event.metaKey);
                }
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
              <span
                class:sr-only={!!item.url && preferences.value("ui.bookmark-icons") === "true"}
                dir="auto">{item.title || item.url || m.bookmarks_location()}</span
              >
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
      aria-haspopup="dialog"
      aria-expanded={menu?.folder === null}
      onclick={(event) => showMenu(event.currentTarget, null)}
    >
      <Icon icon={ArrowDown01Icon} size={15} />
      {#if session.items.length > limit}+{session.items.length - limit}{/if}
    </button>
  {/if}
</nav>

{#if menu}
  <dialog
    bind:this={popup}
    aria-label={m.bookmark_bar()}
    oncancel={dismiss}
    onpointerdown={(event) => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      )
        dismiss();
    }}
  >
    {#if nested && !nested.loading && nested.folder !== menu.folder}
      <button
        type="button"
        onclick={() => {
          const parent = nested?.path.at(-2)?.id;
          if (parent) void nested?.open(parent);
          else {
            nested?.stop();
            nested = null;
          }
        }}
      >
        <Icon icon={ArrowLeft01Icon} size={15} />
        {m.bookmarks_back()}
      </button>
    {/if}
    {#if nested?.loading}
      <p role="status">{m.surface_loading()}</p>
    {:else if nested?.error}
      <p role="alert">{m.bookmarks_unavailable()}</p>
    {:else}
      {#each menuRows as item (item.id)}
        <button
          type="button"
          title={item.title || item.url || m.bookmarks_location()}
          onclick={(event) => chooseMenuItem(item, event.ctrlKey || event.metaKey)}
          onauxclick={(event) => {
            if (event.button !== 1 || item.url === null) return;
            event.preventDefault();
            chooseMenuItem(item, true);
          }}
        >
          {#if item.url === null}
            <Icon icon={Folder01Icon} size={16} />
          {:else}
            {@const mark = favicons.mark(item.icon, item.url)}
            <FavIcon
              image={mark?.image ?? null}
              tone={mark?.tone}
              size={16}
              lit
              fallback={Globe02Icon}
            />
          {/if}
          <span dir="auto">{item.title || item.url || m.bookmarks_location()}</span>
          {#if item.url === null}<b aria-hidden="true">›</b>{/if}
        </button>
      {:else}
        <p>{m.bookmarks_folder_empty()}</p>
      {/each}
    {/if}
    <button
      class="manage"
      type="button"
      onclick={() => {
        dismiss();
        manage();
      }}
    >
      <Icon icon={Bookmark02Icon} size={15} />
      {m.tool_bookmarks()}
    </button>
  </dialog>
{/if}

<style>
  dialog {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 5px;
    inline-size: min(320px, calc(100vw - 12px));
    overflow: auto;
    overscroll-behavior: contain;
    background: var(--color-chrome);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--content-radius);
    box-shadow: var(--shadow-overlay);
    font-size: var(--text-label);
  }

  dialog::backdrop {
    background: transparent;
  }

  dialog b:dir(rtl) {
    transform: scaleX(-1);
  }

  dialog p {
    padding: 8px;
    color: var(--color-label-secondary);
  }

  .manage {
    margin-block-start: 4px;
    border-block-start: 1px solid var(--color-border);
  }

  @media (prefers-reduced-motion: no-preference) {
    dialog[open] {
      animation: reveal-bookmarks 130ms var(--ease-out);
    }
  }

  @keyframes reveal-bookmarks {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }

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
    gap: 2px;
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

  dialog button {
    inline-size: 100%;
    block-size: 31px;
    gap: 10px;
    text-align: start;
    content-visibility: auto;
    contain-intrinsic-block-size: 31px;
  }

  .links button {
    border-radius: var(--radius-capsule);
    block-size: 26px;
    padding-inline: 8px;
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

  dialog span {
    flex: 1;
    max-inline-size: none;
    white-space: nowrap;
  }

  [role="alert"] {
    flex: none;
    max-inline-size: none;
  }
</style>

<script lang="ts">
  import { ArrowLeft02Icon, PuzzleIcon } from "@hugeicons/core-free-icons";
  import { onMount } from "svelte";
  import { surface as browser } from "$domain/surface";
  import { webext } from "$domain/webext";
  import { settle } from "$domain/operations";
  import Button from "$shared/ui/Button";
  import SearchField from "$shared/ui/SearchField";
  import { commands } from "$shared/ipc/bindings";
  import { IS_WINDOWS } from "$shared/platform";
  import EmptyState from "$shared/ui/EmptyState";
  import Icon from "$shared/ui/Icon";
  import IconButton from "$shared/ui/IconButton";
  import Menu from "$shared/ui/Menu";
  import * as m from "$shared/i18n/messages";
  import { extensionSearch, matchesExtensionState } from "../lib/filter";
  import { catalog, storeListing } from "../lib/catalog";
  import CatalogCard from "./CatalogCard.svelte";
  import ExtensionRow from "./ExtensionRow.svelte";

  let extensions = $derived(webext.list());
  let failure = $derived(webext.error());
  let installedIds = $derived(new Set(extensions.map((extension) => extension.id)));

  onMount(() => void webext.refresh());

  let query = $state("");
  let filter = $state("all");
  let navigationFailed = $state(false);
  const filters = [
    { value: "all", label: m.webext_filter_all() },
    { value: "installed", label: m.webext_installed() },
    { value: "enabled", label: m.webext_filter_enabled() },
    { value: "disabled", label: m.webext_filter_disabled() },
    { value: "attention", label: m.webext_filter_attention() },
  ];
  const matches = $derived(extensionSearch(query));
  const visible = $derived(
    extensions.filter(
      (item) =>
        matchesExtensionState(item, filter) && matches(item.name, item.id, item.description),
    ),
  );
  const groups = $derived(
    filter === "all"
      ? catalog
          .map((group) => ({
            ...group,
            entries: group.entries.filter((item) =>
              matches(group.title(), item.name, item.id, item.blurb()),
            ),
          }))
          .filter((group) => group.entries.length)
      : [],
  );

  async function openInTab(url: string) {
    navigationFailed = false;
    try {
      const result = await settle(commands.browserOpenUrl(url, true));
      navigationFailed = result.outcome === "failed" || result.outcome === "rejected";
    } catch {
      navigationFailed = true;
    }
  }
</script>

<section class="library-shell">
  <header class="internal-toolbar">
    <IconButton
      icon={ArrowLeft02Icon}
      label={m.settings_back()}
      onclick={() => void browser.close()}
    /><span class="toolbar-current">{m.webext_page_title()}</span>
    <span class="spacer"></span>
    <Menu
      label={m.webext_install_file()}
      triggerClass="toolbar-action"
      align="end"
      entries={[
        { kind: "item", id: "package", label: m.webext_install_package() },
        { kind: "item", id: "folder", label: m.webext_install_folder() },
      ]}
      onselect={(id) => void webext.chooseFile(id === "folder")}
    >
      {#snippet trigger()}{m.webext_install_file()}{/snippet}
    </Menu>
    <button
      type="button"
      class="toolbar-action"
      onclick={() => void openInTab("https://chromewebstore.google.com/")}
      >{m.webext_open_store()}</button
    >
  </header>

  <div class="content">
    {#if failure !== null}
      <p class="failure" role="alert">{failure}</p>
    {/if}

    {#if webext.needsRefresh()}
      <div class="failure" role="alert">
        {m.webext_registry_issue()}
        <Button size="compact" variant="ghost" onclick={() => void webext.refresh()}>
          {m.webext_retry()}
        </Button>
      </div>
    {/if}
    {#if navigationFailed}<p class="failure" role="alert">{m.browser_nav_failed()}</p>{/if}
    <div class="filters">
      <SearchField
        label={m.webext_search()}
        placeholder={m.webext_search()}
        inputProps={{ maxlength: 160 }}
        bind:value={query}
      />
      <select aria-label={m.webext_filter()} bind:value={filter}>
        {#each filters as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    </div>

    {#if extensions.length === 0 && !query.trim() && filter === "all"}
      <div class="empty">
        <EmptyState title={m.webext_empty_title()} description={m.webext_empty_help()}>
          {#snippet icon()}<Icon icon={PuzzleIcon} size={28} />{/snippet}
        </EmptyState>
      </div>
    {:else if visible.length > 0}
      <h2 class="heading">
        {m.webext_installed()} <span class="count">{visible.length}</span>
      </h2>
      <ul class="group">
        {#each visible as extension (extension.install_id)}
          <ExtensionRow {extension} />
        {/each}
      </ul>
    {:else if groups.length === 0}
      <p class="note" role="status">{m.webext_no_results()}</p>
    {/if}

    {#if groups.length > 0}
      <h2 class="heading">{IS_WINDOWS ? m.webext_page_title() : m.webext_recommended()}</h2>
    {/if}
    {#each groups as group (group.title)}
      <h3 class="group-title">{group.title()}</h3>
      <ul class="catalog">
        {#each group.entries as entry (entry.id)}
          <CatalogCard
            {entry}
            installed={installedIds.has(entry.id)}
            onget={() => void openInTab(storeListing(entry.id))}
          />
        {/each}
      </ul>
    {/each}

    <p class="note">{m.webext_blocker_note()}</p>
  </div>
</section>

<style>
  .filters select {
    min-inline-size: 0;
    max-inline-size: 48%;
    block-size: 28px;
    padding-inline: 8px;
    border-radius: var(--radius-control-compact);
    background-color: var(--color-fill);
    color: var(--color-text);
    font-size: var(--text-label);
  }

  .filters {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .filters :global(.ui-search) {
    flex: 1 1 200px;
    min-inline-size: 0;
  }

  .spacer {
    flex: 1;
  }

  .internal-toolbar :global(.toolbar-action) {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding-inline: 10px;
    border: 0;
    border-radius: var(--radius-control-compact);
    background: none;
    font: inherit;
    color: var(--color-muted);
    cursor: pointer;
    transition:
      background-color var(--motion-instant) var(--ease-smooth),
      color var(--motion-instant) var(--ease-smooth);
  }

  .internal-toolbar :global(.toolbar-action:hover),
  .internal-toolbar :global(.toolbar-action[data-state="open"]) {
    background: var(--row-active);
    color: var(--color-text);
  }

  /* The same reading column as History, so the destinations line up. */
  .content {
    --library-gutter: clamp(16px, 4vw, 48px);
    --library-column: 720px;

    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-inline: max(var(--library-gutter), calc((100% - var(--library-column)) / 2));
    padding-block: 8px 32px;
  }

  .failure {
    margin: 0 0 12px;
    font-size: var(--text-label);
    color: var(--color-danger);
  }

  .heading {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    margin: 18px 0 8px;
    padding-inline: 10px;
    font-size: var(--text-label);
    font-weight: 550;
    letter-spacing: 0.01em;
    color: var(--color-muted);
  }

  .heading:first-child,
  .failure + .heading {
    margin-block-start: 4px;
  }

  .count {
    font-weight: 400;
    color: var(--color-faint);
  }

  .group {
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-panel);
    background: var(--color-raised);
  }

  .catalog {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .group-title {
    margin: 14px 0 6px;
    padding-inline: 10px;
    font-size: var(--text-label);
    font-weight: 450;
    color: var(--color-faint);
  }

  .heading + .group-title {
    margin-block-start: 0;
  }

  .note {
    margin: 18px 0 0;
    padding-inline: 10px;
    font-size: var(--text-label);
    line-height: 1.45;
    color: var(--color-faint);
  }

  .empty {
    padding-block: 12px;
  }
</style>

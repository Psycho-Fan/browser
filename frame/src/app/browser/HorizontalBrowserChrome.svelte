<script lang="ts">
  import type { Snippet } from "svelte";
  import { IS_MAC } from "$shared/platform";
  import { fullscreen } from "$shared/lib/fullscreen.svelte";

  let {
    strip,
    navigation,
    bookmarks,
    children,
  }: {
    strip: Snippet;
    navigation: Snippet;
    bookmarks?: Snippet | undefined;
    children: Snippet;
  } = $props();
</script>

<div class="stage-column" data-browser-chrome="horizontal">
  <div class="top-rows" class:with-bookmarks={!!bookmarks} class:lights={IS_MAC && !fullscreen()}>
    {@render strip()}
    {@render navigation()}
    {#if bookmarks}{@render bookmarks()}{/if}
  </div>
  {@render children()}
</div>

<style>
  .stage-column {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-inline-size: 0;
    min-block-size: 0;
    background: var(--color-chrome);
  }

  /* Keep these logical tracks aligned with TopBars::compute. No outer gutter. */
  .top-rows {
    --toolbar-surface: color-mix(in srgb, var(--color-chrome) 93%, var(--color-text));

    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 40px 44px;
    flex: none;
    background: var(--color-chrome);
  }

  .with-bookmarks {
    grid-template-rows: 40px 44px 32px;
  }

  .lights :global(.strip) {
    padding-left: var(--traffic-light-inset);
  }

  .top-rows > :global(.browser-toolbar),
  .top-rows > :global(.bookmark-slot) {
    padding-inline: 8px;
    background: var(--toolbar-surface);
  }

  .stage-column > :global(main) {
    flex: 1;
    min-block-size: 0;
    padding-inline-start: 0;
  }

  .stage-column > :global(main) > :global(.content-pane) {
    border-radius: 0;
  }
</style>

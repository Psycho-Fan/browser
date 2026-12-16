<script lang="ts">
  import type { Snippet } from "svelte";
  import { IS_MAC } from "$shared/platform";
  import { fullscreen } from "$shared/lib/fullscreen.svelte";
  import { isHidden } from "$session/sidebar-mode.svelte";

  let {
    sidebar,
    navigation,
    bookmarks,
    children,
  }: {
    sidebar: Snippet;
    navigation?: Snippet | undefined;
    bookmarks?: Snippet | undefined;
    children: Snippet;
  } = $props();
</script>

{@render sidebar()}
<div
  class="stage-column"
  data-browser-chrome="vertical"
  class:lights={IS_MAC && !fullscreen() && isHidden()}
>
  {@render navigation?.()}
  {@render bookmarks?.()}
  {@render children()}
</div>

<style>
  .stage-column {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .lights > :global(.browser-toolbar:first-child) {
    padding-left: var(--traffic-light-inset);
  }

  .stage-column > :global(main) {
    flex: 1;
    min-height: 0;
  }
</style>

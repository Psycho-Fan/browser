<script lang="ts">
  import type { ToolHostProps } from "$session/tool-drafts.svelte";
  import { surface } from "$domain/surface";
  import { loadDownloadsList } from "$features/downloads";
  import ToolFrame from "../ToolFrame.svelte";
  import LazyView from "$shared/ui/LazyView";
  import * as m from "$shared/i18n/messages";
  let viewProps: ToolHostProps = $props();

  async function expand() {
    const outcome = await surface.open("downloads");
    if (outcome !== "rejected" && outcome !== "failed") viewProps.onclose();
  }
</script>

<ToolFrame {...viewProps} caption={false} onexpand={() => void expand()}
  ><LazyView
    loader={loadDownloadsList}
    loadingLabel={m.download_loading()}
    failureLabel={m.surface_render_failed()}
    retryLabel={m.surface_retry()}
    >{#snippet children(DownloadsList)}<DownloadsList
        profile={viewProps.profile}
      />{/snippet}</LazyView
  ></ToolFrame
>

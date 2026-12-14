<script lang="ts">
  import * as m from "$shared/i18n/messages";
  import {
    ArrowLeft02Icon,
    ArrowRight02Icon,
    Cancel01Icon,
    EllipsisIcon,
    Home01Icon,
    Refresh01Icon,
  } from "@hugeicons/core-free-icons";
  import { tabs } from "$domain/tabs";
  import { settle } from "$domain/operations";
  import * as notices from "$session/notice.svelte";
  import { preferences } from "$domain/preferences";
  import { commands } from "$shared/ipc/bindings";
  import IconButton from "$shared/ui/IconButton";
  import type { Snippet } from "svelte";

  let { children, available = 0 }: { children?: Snippet; available?: number } = $props();

  let active = $derived(tabs.activeTab());
  let headerWidth = $state(0);
  let showHome = $derived(
    children ? headerWidth >= 640 : available >= 220 && preferences.value("tabs.home") !== "",
  );
  let pending = $state<"nav.home" | "nav.stop" | null>(null);

  async function navigate(event: MouseEvent, command: "nav.home" | "nav.stop") {
    const button = event.currentTarget;
    if (pending || !(button instanceof HTMLButtonElement)) return;
    const tab = tabs.activeId();
    const profile = tabs.profile()?.id;
    pending = command;
    let failed = false;
    try {
      const { outcome } = await settle(commands.runCommand(command));
      failed = outcome === "failed" || outcome === "rejected";
    } catch {
      failed = true;
    } finally {
      pending = null;
    }
    if (!button.isConnected || tab !== tabs.activeId() || profile !== tabs.profile()?.id) return;
    if (failed) notices.show(command === "nav.home" ? m.browser_nav_failed() : m.stop_failed());
  }

  async function openBrowserMenu(event: MouseEvent) {
    const button = event.currentTarget;
    if (!(button instanceof HTMLButtonElement)) return;
    const rect = button.getBoundingClientRect();
    const opened = await commands.profileMenuPopup(rect.left, rect.bottom).catch(() => false);
    if (!opened && button.isConnected) notices.show(m.browser_nav_failed());
  }

  // Back and Forward hold the pages behind and ahead; a held press or a right
  // click lists them in a native menu.
  function openHistoryMenu(forward: boolean, anchor: DOMRect) {
    const id = tabs.activeId();
    if (id) void commands.historyMenuPopup(id, forward, anchor.left, anchor.bottom);
  }
</script>

{#snippet navigation()}
  <div
    class="flex shrink-0 items-center gap-0.5"
    role="group"
    aria-label={m.ui_navigation()}
  >
    <IconButton
      icon={ArrowLeft02Icon}
      label={m.ui_back()}
      shape="rounded"
      buttonSize={28}
      size={16}
      disabled={active?.can_go_back !== true}
      onclick={tabs.backActive}
      onmenu={(anchor) => openHistoryMenu(false, anchor)}
    />
    <IconButton
      icon={ArrowRight02Icon}
      label={m.ui_forward()}
      shape="rounded"
      buttonSize={28}
      size={16}
      disabled={active?.can_go_forward !== true}
      onclick={tabs.forwardActive}
      onmenu={(anchor) => openHistoryMenu(true, anchor)}
    />
    <IconButton
      icon={active?.loading ? Cancel01Icon : Refresh01Icon}
      label={active?.loading ? m.native_stop_loading() : m.ui_reload()}
      shape="rounded"
      buttonSize={28}
      size={16}
      disabled={active === undefined || pending === "nav.home"}
      pending={pending === "nav.stop"}
      onclick={(event) => {
        if (active?.loading) void navigate(event, "nav.stop");
        else tabs.reloadActive();
      }}
    />
    {#if showHome}<IconButton
        icon={Home01Icon}
        label={m.command_nav_home()}
        buttonSize={28}
        size={16}
        disabled={pending === "nav.stop"}
        pending={pending === "nav.home"}
        onclick={(event) => void navigate(event, "nav.home")}
      />{/if}
  </div>
{/snippet}

{#if children}
  <header
    class="flex min-w-0 items-center gap-1"
    bind:clientWidth={headerWidth}
    aria-label={m.ui_navigation()}
    data-tauri-drag-region
  >
    {@render navigation()}
    {@render children()}
    <IconButton
      icon={EllipsisIcon}
      label={m.browser_menu_profile({ profile: tabs.profile()?.name ?? "Zephium" })}
      buttonSize={28}
      haspopup
      onclick={(event) => void openBrowserMenu(event)}
    />
  </header>
{:else}
  {@render navigation()}
{/if}

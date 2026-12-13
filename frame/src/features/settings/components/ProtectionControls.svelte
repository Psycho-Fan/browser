<script lang="ts">
  import * as m from "$shared/i18n/messages";
  import { onMount } from "svelte";
  import { blocker } from "$domain/blocker";
  import SettingsGroup from "$shared/ui/SettingsGroup";
  import SettingsRow from "$shared/ui/SettingsRow";
  import Switch from "$shared/ui/Switch";
  import Button from "$shared/ui/Button";

  let status = $derived(blocker.status());
  let busy = $state(false);
  let message = $state("");
  let standing = $derived(
    status.protection === "pending"
      ? m.settings_protection_starting()
      : status.protection === "active"
        ? m.settings_protection_active()
        : status.protection === "disabled"
          ? m.settings_protection_off()
          : m.settings_protection_attention(),
  );
  // Package freshness and active protection are independent. Never infer
  // that filtering is live from a successful download.
  let source = $derived.by(() => {
    switch (status.source_phase) {
      case "refreshing":
        return m.settings_protection_updating();
      case "failed":
        return m.settings_protection_source_failed();
      case "clock_unsafe":
        return m.settings_protection_source_clock();
      case "storage_unavailable":
        return m.settings_protection_source_storage();
      case "not_configured":
      case "durable_activation_unsupported":
        return m.settings_protection_source_unavailable();
    }
    if (status.source_activation_pending) return m.settings_protection_source_pending();
    if (status.source_phase === "stale" || status.source_refresh_due)
      return m.settings_protection_source_due();
    if (status.source_phase === "fresh" && status.source_package_stale === false)
      return m.settings_protection_source_fresh();
    return "";
  });
  onMount(() => {
    void blocker.refresh();
  });
  async function change(action: () => Promise<blocker.BlockerMutationResult>) {
    if (busy) return;
    busy = true;
    message = "";
    try {
      const result = await action();
      if (result.state === "pending") message = m.settings_protection_change_pending();
      else if (
        result.state !== "processed" ||
        !["applied", "no_op"].includes(result.disposition.outcome)
      )
        message = m.settings_protection_change_failed();
    } catch {
      message = m.settings_protection_change_failed();
    } finally {
      busy = false;
    }
  }
</script>

<SettingsGroup title={m.settings_protection()} description={m.settings_protection_help()}>
  <SettingsRow
    title={m.settings_protection_enabled()}
    description={standing}
    settingId="privacy.blocking"
  >
    <Switch
      label={m.settings_protection_enabled()}
      labelHidden
      checked={status.desired_enabled === true}
      disabled={busy ||
        status.preference !== "authoritative" ||
        status.protection === "pending" ||
        (status.desired_enabled !== true && !status.can_enable)}
      onchange={(enabled) => void change(() => blocker.setEnabled(enabled))}
    />
  </SettingsRow>
  <SettingsRow
    title={m.settings_protection_lists()}
    description={[m.settings_protection_lists_help(), source].filter(Boolean).join(" ")}
  >
    <Button
      disabled={busy || !status.can_refresh_sources || status.source_phase === "refreshing"}
      onclick={() => void change(blocker.refreshSources)}
      >{status.source_phase === "refreshing"
        ? m.settings_protection_updating()
        : m.settings_protection_check_updates()}</Button
    >
  </SettingsRow>
  {#if status.retryable && status.desired_generation}
    <SettingsRow
      title={m.settings_protection_retry()}
      description={m.settings_protection_retry_help()}
      ><Button
        disabled={busy}
        onclick={() => {
          if (status.desired_generation)
            void change(() => blocker.retry(status.desired_generation!));
        }}>{m.settings_protection_retry_action()}</Button
      ></SettingsRow
    >
  {/if}
  {#if message}<p class="feedback" role="status">{message}</p>{/if}
</SettingsGroup>

<style>
  .feedback {
    margin: 12px 18px;
    color: var(--color-muted);
    font-size: var(--text-body);
  }
</style>

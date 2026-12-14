<script lang="ts">
  import AddressField from "../components/AddressField.svelte";

  let {
    compact = false,
    sidebarVisible = true,
    toolbar = false,
  }: { compact?: boolean; sidebarVisible?: boolean; toolbar?: boolean } = $props();
</script>

<AddressField {toolbar} {compact} {sidebarVisible}>
  {#snippet trailing(page)}
    <output data-trailing>{JSON.stringify(page)}</output>
  {/snippet}
</AddressField>

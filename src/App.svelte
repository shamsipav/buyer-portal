<script lang="ts">
  import { onDestroy } from 'svelte'
  import { scenarios, type Scenario } from './order'
  import { parseLink, localView, readOrder, type OrderView } from './client'
  import Dashboard from './Dashboard.svelte'

  let access = $state.raw(parseLink(location.hash))
  let view = $state.raw<OrderView | null>(null)
  let offline = $state(false)
  let loading = $state(false)
  let request: AbortController | undefined

  async function load(scenario: Scenario) {
    request?.abort()
    view = access ? null : localView(scenario)
    loading = false
    if (!access && import.meta.env.VITE_USE_API !== 'true') return
    const controller = new AbortController()
    request = controller
    loading = true
    try {
      const next = await readOrder(scenario, access, controller.signal)
      if (controller.signal.aborted) return
      view = next
      offline = false
    } catch {
      if (!controller.signal.aborted) offline = true
    } finally {
      if (!controller.signal.aborted) loading = false
    }
  }

  function openLink() {
    access = parseLink(location.hash)
    offline = false
    load(scenarios[1])
  }
  load(scenarios[1])
  onDestroy(() => request?.abort())
</script>

<svelte:window onhashchange={openLink} />
{#if view}
  <Dashboard {view} {access} {load} {offline} {loading} />
{:else}
  <main class="gate card" aria-live="polite">
    {#if loading}
      <h1>Загружаем заявку…</h1>
    {:else}
      <h1>Заявка недоступна</h1>
      <p>Проверьте персональную ссылку или повторите попытку позже.</p>
      <button class="primary" onclick={() => load(scenarios[1])}>Повторить</button>
    {/if}
  </main>
{/if}
